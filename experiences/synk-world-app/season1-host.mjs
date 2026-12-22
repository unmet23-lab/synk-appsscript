// 나의 서울 드라마 2화부터 8화의 저장 통로(장 261215-LIFE-seoul-drama-ep2-play 「누가 언제 2화를 여나」, 「이번 판에서 이룬 것」, 「저장한 뒤」,
// 장 261217-LIFE-seoul-drama-ep3-play 「누가 언제 3화를 여나」, 「저장」, 장 261219-LIFE-seoul-drama-ep4-5-play 「통로와 저장」, 장 261220-LIFE-seoul-drama-ep6-8-play 「통로와 저장」).
// 4화와 5화는 3화의 짜임 그대로이고, 5화 통로에만 합격, 방 초대, 방 첫 대화, 멤버 색을 적는 문 넷이 더 있다(오화문).
// 6화 통로에는 그날 밤의 방을 적는 문(roomDone)이 있고(7화와 8화는 방이 오가지만 이어지는 장면이 아니라 적지 않는다), 5화부터는 고친 대사를 적는 문(ownLine)이 있다. 8화에는 새 문이 없고 여는 답에 멤버 색이 더 온다(끝의 보상).
// 부모 창(app-shell.mjs, seoul-entry.mjs)이 하나 만들어 들고 쓴다. 내 길의 화 칸 값(cell)과 재생기가 부르는 화마다의 통로(story)를 낸다.
// 화마다 다른 것은 EPISODES 한 곳에 있다. 이어 하기 자리는 화와 상관없이 한 칸이다. 이미 마친 화를 다시 하는 판은 자리에 아직 마치지 않은 다른 화의 판이 있으면
// 그 자리를 덮지 않고 그 창에서만 든다(3화를 하던 중에 2화를 다시 해도 3화의 이어 하기가 남는다).
//
// 값은 모두 생활 기록의 시즌 1 칸에 있고(season1-store.mjs), 차례와 거절은 진도 기록 모듈이 정한다(experiences/drama/s1/진도기록.mjs). 여기는 셋을 맡는다.
//   든 것      이번 판에서 이룬 것은 서버에서 받은 기록에서 볼 때까지 들고 있는다. 두 곳의 기록이 갈려 다른 쪽을 고르면 이 기기에만 적힌 것이 함께 사라지기 때문이다.
//              고르기 창에서 고를 때(resolve)는 고르지 않은 쪽에만 있던 시즌 1의 사실과 든 것을 고른 기록에 더해, 고른 값을 적는 그 한 번의 쓰기에 함께 싣는다(combine).
//              어디서 온 사실이든 한 규칙(join)으로 더하고, 비어 있는 것만 적는다(fill). 이미 있는 값은 그대로 둔다. 기록을 다시 세운 뒤(settle)에도 남은 것을 같은 규칙으로 적는다.
//              3화부터의 처음 연 때는 한번 생긴 사실이라 고른 쪽과 상관없이 이른 쪽으로 당겨 적고, 처음 마친 때는 계정에 먼저 닿은 값이 남아 다시 바뀌지 않는다(고르기도 계정 쪽 값을 따른다).
//              서버가 확인해 준 마친 때가 정본이라, 이 기기에서 마쳤지만 계정에 먼저 닿지 못한 마친 때는 들고 있지도 적지도 않는다.
//              갈렸거나 저장 공간이 없어 기록에 적지 못하면 계정별로 이 기기에 적어 두고, 창을 닫았다 열어도 이어서 적는다(keep, take). 계정이 바뀌면 이 창의 것은 버린다.
//   맞추기     보낼 목록을 보내고 서버 기록을 다시 받는다. 받은 기록이 이 창의 기록과 다를 때만 같은 통로로 다시 세운다. 끊긴 동안에는 세우지 않는다.
//   결과 넷    지원서와 화 마침은 「서버에서 받은 기록에 이번 값이 있나」로만 가린다. 보낼 목록이 비었는지로 보지 않는다(다른 창의 쓰기로 언제든 다시 찬다).
//   셈         3화부터 처음 마친 것은 이 기기에 셈 표시(그 기기의 처음 마친 때 후보들)를 남기고, 서버가 확인해 준 계정의 마친 때가 후보에 있는 것을 볼 때 한 번 센다(watch, 셸의 상태 알림마다 saw).
// 생활 기록(life.progress)과 통로(life.port)는 다시 세울 때마다 바뀌므로 붙잡아 두지 않고 쓸 때마다 읽는다.
import {createSeason1Store,readSeason1,readOver,mergeArrival,ep1WrapAt} from './season1-store.mjs';
import {createLifeProgress,LIFE_PROGRESS_KEY} from './life-progress.mjs';
import {PROGRESS_FIELDS,readArrival} from './seoul-record.mjs';
import {keep4ReadState} from './keep4/keep4-host.mjs';
import {화열수있나,화열기,처음연때당기기,꿈바꾸기,지원서내기,화마침,처음마친때맞추기,적기,진도칸읽기,부스고정,일화마침,합격,합격다리,방초대열기,방장면마침,처음합류때맞추기,합류비우기,멤버색고르기,오화다음,고친대사고르기,내길이름} from '../drama/s1/진도기록.mjs';

// 화마다 다른 것: 장면 수, 지원서를 내는 장면과 첫 오디션 장면(없으면 null), 처음 마쳐 저장됐을 때 보내는 방문 셈(없으면 null),
// 판의 꿈을 첫 오디션의 꿈으로 고르나(firstDream). 3화에는 지원서와 오디션이 없고, 처음 마친 것을 world_ep3_done으로 한 번 센다(3화 장 「저장」).
// 3화의 꿈은 첫 오디션의 꿈이고(3화 장 「정해진 결정과 어긋나는 곳」 2번), 4화부터의 꿈은 지금 꿈(합격 뒤에는 door)이다(계약 3절 「학생 칸」).
const EPISODES=Object.freeze({
 s1e02:Object.freeze({scenes:5,apply:2,audition:3,done:null,firstDream:false}),
 s1e03:Object.freeze({scenes:5,apply:null,audition:null,done:'world_ep3_done',firstDream:true}),
 s1e04:Object.freeze({scenes:6,apply:null,audition:null,done:'world_ep4_done',firstDream:false}),
 s1e05:Object.freeze({scenes:8,apply:null,audition:null,done:'world_ep5_done',firstDream:false}),
 s1e06:Object.freeze({scenes:8,apply:null,audition:null,done:'world_ep6_done',firstDream:false}),
 s1e07:Object.freeze({scenes:8,apply:null,audition:null,done:'world_ep7_done',firstDream:false}),
 s1e08:Object.freeze({scenes:9,apply:null,audition:null,done:'world_ep8_done',firstDream:false}),
});
const JOIN_EP='s1e05';   // 그룹 합류(합격, 방 초대, 방 첫 대화, 멤버 색)가 있는 화
// 5화 그날 밤의 방(대본 experiences/drama/s1/ep05.mjs 촬영일 8, 계약 3절 roomDone). 진도 기록의 방장면마침이 읽는 꼴만 옮겼다:
// 방 줄의 꼴(글)과 id를 대본 차례로, 학생 줄은 대사(말)와 학생 칸(문, addr)마다 {호칭} 자리에 들어갈 첫 받는 말.
// 공개판이 대본(70KB)과 판정기(480KB)를 싣지 않게 통로가 이 표만 든다. 대본, 판정기의 칸 펼치기(expandCallCell)와 같은지는 qa/season1-host-ep45.test.mjs가 모든 칸으로 본다.
const ADDR_CALL=Object.freeze({언니:'언니',형:'형',선배:'선배'}),SENIOR_CALL=Object.freeze({언니:'선배님',형:'선배님',선배:'선배님'});
const ROOM5=Object.freeze({방장면:Object.freeze({id:'s1e05.room'}),줄:Object.freeze([
 {글:'방알림',id:'s1e05-r1'},{글:'공지',id:'s1e05-r2'},{글:'방',id:'s1e05-r3'},
 {누가:'학생',방:true,id:'s1e05-8',말:'{호칭}, 잘 부탁드려요! 내일 3시에 갈게요.',호칭:{idol:ADDR_CALL,actor:SENIOR_CALL}},
 {글:'방',id:'s1e05-r4'},{글:'방',id:'s1e05-r5'},
 {누가:'학생',방:true,id:'s1e05-9',말:'좋아, 우리 말 놓자!',호칭:null},
 {글:'방',id:'s1e05-r6'},{글:'카드',id:'s1e05-r7'},{글:'방',id:'s1e05-r8'},
 {누가:'학생',방:true,id:'s1e05-10',말:'{호칭}, 내일 대본 제대로 읽어 올게요.',호칭:{idol:ADDR_CALL,actor:ADDR_CALL}},
 {글:'방',id:'s1e05-r9'},{글:'방',id:'s1e05-r10'},
 {누가:'학생',방:true,id:'s1e05-11',말:'{호칭}, 좋아요. 내일 연습 끝나고 같이 맞춰 볼까요?',호칭:{idol:ADDR_CALL,actor:ADDR_CALL}},
 {글:'방',id:'s1e05-r11'},
].map(line=>Object.freeze(line)))});
// 6화 그날 밤의 방(대본 experiences/drama/s1/ep06.mjs 촬영일 6). 지문 줄(r0)은 방 줄이 아니라 넣지 않는다. 대본과 같은지는 qa/season1-host-ep6.test.mjs가 본다.
const ROOM6=Object.freeze({방장면:Object.freeze({id:'s1e06.room'}),줄:Object.freeze([
 {글:'방',id:'s1e06-r1'},
 {누가:'학생',방:true,id:'s1e06-10',말:'지금 기숙사야. 방금 바다에서 돌아왔어.',호칭:null},
 {글:'방',id:'s1e06-r2'},
 {누가:'학생',방:true,id:'s1e06-11',말:'{호칭}, 네, 먹었어요. 다 같이 먹고 왔어요.',호칭:{idol:ADDR_CALL,actor:ADDR_CALL}},
 {글:'방',id:'s1e06-r3'},{글:'카드',id:'s1e06-r4'},{글:'방',id:'s1e06-r5'},
].map(line=>Object.freeze(line)))});
const ROOMS=Object.freeze({s1e05:ROOM5,s1e06:ROOM6});   // 방 장면이 있는 화와 그 방의 줄
// 5화의 방은 합격과 한 벌(join)로 다니고, 6화부터의 방은 그 장면을 마친 때 하나로 다닌다(nights). 기록에서 그 때를 읽는다.
const NIGHT_EPS=Object.freeze(Object.keys(ROOMS).filter(ep=>ep!=='s1e05'));
const perNight=fn=>Object.fromEntries(NIGHT_EPS.map(ep=>[ep,fn(ep)]));
const nightsIn=record=>{const {roomScenes}=진도칸읽기(record);return perNight(ep=>roomScenes[ROOMS[ep].방장면.id]??null);};
/** 5화와 6화 방의 학생 줄을 학생 칸(door, addr)으로 펼친 모범 대사. 받아 적은 답이 아니다(장 「5화가 흐르는 차례」). 칸이 없으면 던진다. */
export function roomModel(line,{door,addr}={}){
 if(typeof line?.말!=='string')throw new TypeError(`방에 없는 학생 줄: ${line?.id}`);
 if(!line.말.includes('{호칭}'))return line.말;
 const call=line.호칭?.[door]?.[addr];
 if(typeof call!=='string')throw new TypeError(`방의 부르는 말 칸이 없다: ${line.id} ${door} ${addr}`);
 return line.말.split('{호칭}').join(call);
}
export {ROOM5,ROOM6};
const OWN_EPS=new Set(['s1e05','s1e06','s1e07','s1e08']);   // 고친 대사(ownLine)를 묻고 다시 부르는 화. 5화에서 고르고 6화부터 다시 부른다
const NOW_DREAM=new Set(['s1e04','s1e05','s1e06','s1e07','s1e08']);   // 판을 이어 할 때도 지금 꿈으로 흐르는 화
const FIRST_EP='s1e02',EPS=Object.freeze(Object.keys(EPISODES)),KNOWN=new Set(EPS),WAIT_MS=8000,SAID_MAX=200;
const perEp=fn=>Object.fromEntries(EPS.map(ep=>[ep,fn(ep)]));   // 화마다 하나씩 둔 값({s1e02, s1e03})
const SAID_KEY='synk.world.season1.said.v1',KEPT_KEY='synk.world.season1.kept.v2:';   // 뒤의 것에는 계정 이름과 칸 이름이 붙는다
// 이 기기에 적어 두는 칸의 판. 2판은 2화만 알던 판이 적은 것(처음 연 때와 마친 때가 2화 값 하나씩)이고, 3판부터 화마다 둔다.
// 판을 올려 두면 열려 있던 옛 창은 새 칸을 읽지도 지우지도 않는다(옛 창이 새 칸을 지우고 2화 값만 다시 적으면 3화의 것을 잃는다).
// 4판은 4화와 5화를 아는 판이다. 꼴은 3판과 같아 3판 칸도 읽는다(3화까지만 아는 옛 창이 4판 칸을 읽고 지우면 4화와 5화의 것을 잃으므로 판을 올렸다).
// 5판은 6화를, 6판은 7화를, 7판은 8화를 아는 판이다(같은 까닭). 화를 하나 더 알게 될 때마다 올린다.
const KEPT_VERSION=7,KEPT_READ=new Set([2,3,4,5,6,KEPT_VERSION]);
const DROPPED_KEY='synk.world.season1.dropped.v1:';   // 계정 이름이 붙는다. 고르기에서 놓은 판의 시작 때(새 판부터 마흔)
const SEEN_KEY='synk.world.season1.seen.v1:',SEEN_MORE_KEY='synk.world.season1.seen.more.v1:';         // 계정 이름이 붙는다. 서버가 확인해 준 3화부터의 처음 연 때와 마친 때(본 사실)
const MARK_KEY='synk.world.season1.mark.v1:';         // 계정 이름과 화가 붙는다. 이 기기가 처음 마친 화의 마친 때 후보들(셈 표시). 셈의 결정(셌음, 버림)은 끝에 ':end'를 붙인 열쇠에 둔다
const DREAMS=new Set(['idol','actor']),CARD=new Set(['card','left']);
// 기록의 상태(keep4ReadState)와 생활 기록이 던진 오류를 화면이 아는 까닭 이름으로 옮긴다.
const WAITS={loading:'불러오는중',conflict:'고를것있음',unreadable:'읽지못함'};
const THROWN={LIFE_PROGRESS_REJECTED:'고를것있음',REVISION_CONFLICT:'고를것있음',LIFE_PROGRESS_LOADING:'불러오는중',LIFE_PROGRESS_UNREADABLE:'읽지못함'};
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const time=value=>Number.isSafeInteger(value)&&value>=0;
const changed=()=>Object.assign(Error('로그인한 계정이 바뀌었어요.'),{code:'ACCOUNT_CHANGED'});
const refused=reason=>Object.assign(Error(`시즌 1 기록을 적지 못했어요: ${reason}`),{code:'SEASON1_REFUSED',reason});
const reasonOf=error=>error?.reason??THROWN[error?.code]??'저장못함';
const foldFailed=()=>Object.assign(Error('두 기록을 합치지 못해 고르지 않았어요. 잠시 뒤 다시 골라 주세요.'),{code:'SEASON1_FOLD_FAILED'});
const OPENS=new Set(['1화안마침','불러오는중','고를것있음','읽지못함']);   // 2화를 열지 못한 까닭으로 화면이 아는 이름. 그 밖은 모두 「저장못함」이다
const OPENS_LATER=new Set(['앞화안마침','불러오는중','고를것있음','읽지못함']);   // 3화부터. 1화를 마치지 않았으면 앞 화를 마치지 않은 것으로 답한다
// 두 기록이 같은가. 같은 값이라도 적은 쪽에 따라 띄어쓰기가 다를 수 있어 글을 풀어서 견준다.
const sameRecord=(server,text)=>JSON.stringify(server)===JSON.stringify(JSON.parse(text));
const earliest=(...times)=>{const some=times.filter(time);return some.length?Math.min(...some):null;};
const before=(a,b)=>time(a)&&time(b)&&a<b;   // 두 때가 다 있고 앞의 것이 이르다
const sameApplication=(a,b)=>!!a&&!!b&&a.team===b.team&&a.addr===b.addr;   // 낸 지원서의 정본은 team과 addr다. call은 옛 판의 부스가 바꿀 수 있다
// 지원서의 앞섬: 계정에 저장된 것, 이 기기의 기록(보낼 목록)에 적힌 것, 이 창에서 내고 아직 저장하지 못한 것 차례다. 먼저 낸 지원서가 남는다는 이야기의 규칙(apply)과 같다.
const rank=a=>!a?-1:a.from==='server'?2:a.stored?1:0;

// 기록 한 벌을 시즌 1의 눈으로 읽는다. 이 창의 기록과 서버에서 받은 기록을 같은 눈으로 견주려고 한곳에 둔다.
// ep1At은 1화를 처음 마친 때다. 서울행 장면에는 다시 마친 나중 때가 있을 수 있어 시즌 1 칸의 때가 먼저다.
// run은 이어 하기 자리 한 칸이고 어느 화의 판인지 적혀 있다(runOf로 그 화의 것만 본다). opened와 doneAt은 화마다 처음 연 때와 마친 때다.
function look(arrival,season1,dropped=[]){
 const season=readSeason1(season1),record=mergeArrival(readArrival(arrival)??readArrival({version:1}),season1),{team,addr,epOpen,epDone}=진도칸읽기(record);
 const application=team?{call:부스고정(record),team,addr}:null;
 // 2화 자리가 지원서 없이 3번 뒤에, 첫 오디션 없이 4번 뒤에 멈췄으면 깨진 기록이다. 빠진 것이 남는 장면(2번, 3번)부터 연다. 그대로 이어지면 5번 끝에서 빠진 채로 마친다.
 const slot=season.run,shape=KNOWN.has(slot?.ep)?EPISODES[slot.ep]:null;
 const open=!!shape&&slot.day<=shape.scenes&&!overOf(season.runsOver,slot,ep=>epDone[ep])&&!season.runsDropped.includes(slot.at)&&!dropped.includes(slot.at),saved=open?slot:null;
 const last=!shape?.apply?shape?.scenes:!application?shape.apply:season.firstAudition===null?shape.audition:shape.scenes,run=saved&&saved.day>last?{...saved,day:last}:saved;
 return {record,season,run,application,ep1:일화마침(record),ep1At:season.ep1DoneAt??ep1WrapAt(record),opened:perEp(ep=>epOpen[ep]??null),doneAt:perEp(ep=>epDone[ep]??null),first:season.firstAudition,card:CARD.has(record.stage)};
}
/** 그 화의 이어 하기 자리. 자리에 다른 화의 판이 있으면 null이다. */
const runOf=(view,ep)=>view?.run?.ep===ep?view.run:null;
// 판이 끝났나. 끝낸 판 목록(runsOver)은 판의 시작 때만 담는 2화 짜임이라 어느 화의 판이 끝났는지 적히지 않는다. 3화부터의 판은 마쳐야 끝나고,
// 처음 마칠 때는 마친 때를 끝낸 판과 같은 쓰기에 적는다. 그래서 그 화를 마친 때가 어디에도 없으면 그 화의 판은 아직 끝나지 않았고, 같은 때에 시작한
// 다른 화의 판이 끝나도 그 자리를 가리지 않는다(store4 검수 GC3). 2화의 판과 이미 마친 화를 다시 하는 판은 전처럼 시작 때로 가린다. doneOf는 화마다 아는 마친 때다
const overOf=(runsOver,run,doneOf)=>!!run&&runsOver.includes(run.at)&&!(KNOWN.has(run.ep)&&run.ep!==FIRST_EP&&!time(doneOf(run.ep)));
// 같은 판인가. 판은 화와 시작 때로 알아본다(2화만 있던 때는 모든 판이 2화라 시작 때만 봐도 같았다). 다른 기기에서 천분의 1초까지 같은 때에 시작한 다른 화의 판을 같은 판으로 보지 않는다
const sameRun=(a,b)=>!!a&&!!b&&a.ep===b.ep&&a.at===b.at;

export function createSeason1Host({
 life,                  // createLifeSession 결과
 open:isOpen=()=>false, // 그 화를 학생에게 여나(화 이름 's1e02', 's1e03'을 받는다)
 guest=null,            // createGuestSeason1 결과
 now=Date.now,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),
 send=()=>{},           // 방문 셈('world_apply_submit', 'world_ep3_done')
 choose=()=>false,      // 같은 패널을 고르기 창으로 바꾼다. 고를 것이 없으면 거짓
 toRoad=()=>{},         // 화 창과 앞 서울행 틀을 치우고 저장된 내 길을 새로 연다
 leave=()=>{},          // 화 창만 닫는다. 뒤의 내 길이 그대로 깨어난다
 rebuilt=()=>{},        // 통로가 기록을 다시 세웠다(life.remount). 홈과 학교를 새 기록으로 그리는 일은 셸이 맡는다
 device=null,           // 말한 줄 셈과 기록에 적지 못한 것을 두는 localStorage 꼴
}={}){
 const store=createSeason1Store({progress:()=>life.progress});
 const owner=()=>life.owner??null;
 const tell=(fn,...args)=>{try{return fn(...args);}catch(error){console.warn('Season 1 shell callback failed',error?.message);return undefined;}};

 /* ── 읽기 ── */
 const statusOf=port=>{try{return port?.status()??null;}catch{return null;}};
 // 로그인 확인이 어긋나 통로가 멎으면 생활 기록은 「받지 않은 기록이 있음」으로 보이지만 고를 것은 없다. 읽지 못함으로 보고, 다음에 맞출 때 계정 기록을 다시 연다(ready).
 const alive=port=>{const status=statusOf(port);return !!status&&status.phase!=='stopped'&&status.code!=='PLAY_SESSION_ENDED';};
 const readState=()=>owner()===null?'loading':life.port&&!alive(life.port)?'unreadable':keep4ReadState(life.progress,owner(),{loading:life.loading===true});
 const blocked=()=>WAITS[readState()]??null;
 // 이 창의 기록을 시즌 1의 눈으로 읽는다. 이 기기에서 놓은 판은 열린 판으로 내지 않는다(내 길의 「이어 하기」와 여는 자리).
 const mine=()=>{const who=owner();return look(life.progress.arrival(),life.progress.season1(),who&&who!=='guest'?droppedOf(who):[]);};
 const seen=()=>{try{return mine();}catch{return null;}};   // 읽지 못하는 때에는 null
 const version=()=>{try{return life.progress?.revision()??null;}catch{return null;}};
 const lookAt=raw=>object(raw)?look(raw.arrival,raw.season1):null;
 // 서버가 확인해 준 기록. 받은 적이 없거나 계정 통로가 없으면 null이다.
 function confirmed(){let raw=null;try{raw=life.port?.peek()??null;}catch{}return lookAt(raw);}

 /* ── 든 것 ── */
 // ep1은 때, opened와 done은 화마다의 때({s1e02, s1e03}), first는 첫 오디션, run은 하던 판의 자리(어느 화의 판인지 적혀 있다),
 // over는 끝낸 판들의 시작 때다(고른 기록에 남은 그 판의 자리를 비우고, 끝낸 판을 되살리지 않는다).
 // application은 지원서 세 값에 둘을 더한 것이다. from은 어디서 보았나('server'는 고르지 않은 쪽인 계정에 저장돼 있던 기록, 'here'는 그 밖), counted는 이미 셌거나 전부터 있던 지원서인가.
 // join은 5화의 합류 기록(합격한 문, 첫 오디션 문, 방 초대와 방 첫 대화의 때, 멤버 색)이다. 이것이 없으면 5화 마침도 적을 수 없다(오화다음).
 // made는 학생증이다. 1화를 마친 그 판에서 서울행 틀이 저장하려던 값이며, 고른 기록에 학생증이 없을 때만 쓴다. keys는 이 기기에 적어 둔 칸 가운데 이 창이 읽었거나 적은 것의 열쇠다.
 let held=null,gathered=null;
 const hold=who=>held?.who===who?held:(held={who,ep1:null,made:null,opened:perEp(()=>null),application:null,first:null,done:perEp(()=>null),run:null,over:[],dropped:[],join:null,nights:perNight(()=>null),keys:new Set()});
 const empty=h=>!h.over.length&&!h.dropped.length&&['ep1','made','application','first','run','join'].every(item=>h[item]===null)&&EPS.every(ep=>h.opened[ep]===null&&h.done[ep]===null)&&NIGHT_EPS.every(ep=>h.nights[ep]===null);
 const copyOf=h=>({...h,opened:{...h.opened},done:{...h.done},nights:{...h.nights},over:[...h.over],dropped:[...h.dropped],alt:[...(h.alt??[])],keys:new Set(h.keys)});   // 더하기(join)와 채우기(fill)는 칸을 갈아 끼우기만 하므로 이 사본으로 든 것이 바뀌지 않는다
 let submitted=null;   // 이 창에서 처음 낸 지원서 {who, application, counted}. 고른 기록에 다시 적어도 세는 것은 한 번이다
 const known=(who,application)=>submitted?.who===who&&sameApplication(submitted.application,application);
 let saving=0;         // 지원서나 마침을 저장하는 중. 그동안 다른 길은 셈을 보내지 않는다
 let finished=null;    // 끝까지 한 판의 객석 수 {who, ep, at, lines}
 let latest=null;      // 가장 새로 낸 통로. 저장을 기다리는 사이 창을 닫고 다시 열었으면, 앞 통로의 늦은 결과가 새 창을 고르기 창으로 바꾸지 않는다

 const collect=who=>{
  if(gathered?.who!==who){let base=null;try{base=life.progress?.arrival()??null;}catch{}gathered={who,base,patch:{}};}
  return gathered;
 };
 // 이번 판의 서울행 값 한 벌. 이번 판에서 새 학생증을 받았으면 이번 판의 값만, 전에 받은 학생증으로 이어 온 판이면 그 위에 더한 값이다. 진도 칸은 넣지 않는다.
 function madeHere(run){
  if(!run)return null;
  const again=time(run.patch.issuedAt)&&CARD.has(run.base?.stage),value=readArrival({...(again?null:run.base),...run.patch,version:1});
  if(!CARD.has(value.stage))return null;
  const {version,updatedAt,...student}=value;for(const field of PROGRESS_FIELDS)delete student[field];
  return student;
 }
 // 사실 한 벌을 든 것에 더한다. 이 창의 기록이든, 고르지 않은 쪽이든, 이 기기에 적어 둔 칸이든 이 규칙 하나로 더한다.
 //   때는 이른 쪽이다(3화부터의 마친 때는 적을 기록에 마친 때가 없을 때만 쓴다. fill). 끝낸 판은 합치고(새 판부터 마흔), 학생증은 먼저 든 것이다.
 //   하던 판은 같은 판이면 더 나아간 쪽, 다른 판이면 먼저 든 것이다. 고른 기록에 다른 판이 있으면 적을 때 놓는다(fill).
 //   끝낸 판은 어디서 왔든 더한다. 든 판이 끝낸 판이거나 이 기기에서 놓은 판이면 놓고, 다른 쪽의 열린 판을 받는다.
 //   지원서는 앞서는 쪽이 이긴다(rank): 계정에 저장된 것, 이 기기의 기록에 적힌 것, 이 창에서 내고 아직 저장하지 못한 것 차례다. 고른 기록에 지원서가 있으면 적을 때 그것이 이긴다(fill).
 function join(h,facts){
  h.ep1=earliest(h.ep1,facts.ep1);h.opened=perEp(ep=>earliest(h.opened[ep],facts.opened?.[ep]));
  const five=tie({join:h.join,done:h.done[JOIN_EP]},{join:facts.join??null,done:facts.done?.[JOIN_EP]??null});
  h.join=five.join;h.done=perEp(ep=>ep===JOIN_EP?five.done:earliest(h.done[ep],facts.done?.[ep]));
  h.nights=perNight(ep=>earliest(h.nights[ep],facts.nights?.[ep]??null));
  if(facts.first&&!(h.first?.at<=facts.first.at))h.first=facts.first;
  if(facts.made)h.made??=facts.made;
  h.over=readOver([...h.over,...facts.over]);h.dropped=readOver([...h.dropped,...(facts.dropped??[])].filter(at=>!h.withdrawn?.has(at)));   // 계정 기록에 적힌 놓은 판은 고른 글에도 남긴다(뒤집은 앞 고르기가 놓은 것은 빼고)
  const dropped=droppedOf(h.who),gone=run=>overOf(h.over,run,ep=>h.done[ep])||h.dropped.includes(run.at)||dropped.includes(run.at);   // 마친 때는 위에서 합쳤다
  if(h.run&&gone(h.run))h.run=null;
  const run=facts.run&&!gone(facts.run)?facts.run:null;
  if(run&&(!h.run||(sameRun(h.run,run)&&h.run.day<run.day)))h.run=run;
  else if(run&&h.run&&!sameRun(h.run,run))h.alt=[...(h.alt??[]),run];
  const next=facts.application;
  if(next&&rank(next)>rank(h.application))h.application=next;
  // 닫힌 창이 내고 아직 세지 못한 지원서다(이 기기에 적어 둔 칸에서 왔다). 기록에 닿으면 이 창이 한 번 센다
  if(next?.counted===false&&!submitted&&sameApplication(h.application,next))submitted={who:h.who,application:next,counted:false};
 }
 // 기록 한 벌(look의 값)에 있는 시즌 1의 사실. 기록에 있는 지원서는 전부터 있던 것이라 다시 적어도 세지 않는다.
 const factsOf=(who,saved,from)=>({ep1:saved.ep1At,made:saved.card?{who,base:null,patch:saved.record}:null,opened:saved.opened,done:saved.doneAt,first:saved.first,run:saved.run,over:saved.season.runsOver,dropped:saved.season.runsDropped,join:joinIn(saved.record),nights:nightsIn(saved.record),application:saved.application&&{...saved.application,from,counted:true,stored:true}});
 // 그 기록에 있는 시즌 1의 사실을 든다. 이 창의 기록이면 이번 판이 딛고 선 것이고(고른 기록에 지원서가 없으면 2화 마침을, 2화 마침이 없으면 3화를 적을 수 없다), 고르지 않은 쪽의 기록이면 그쪽에만 있던 것이다.
 function remember(h,other=null,from='here'){const saved=other??seen();if(!saved)return;if(!other)part(h,saved);join(h,factsOf(h.who,saved,from));}
 // 같은 문의 합류 기록 둘을 더한다: 문과 첫 문과 색은 앞의 것, 때는 이른 쪽이다(기록마다 초대, 첫 대화, 마침 차례라 이른 쪽끼리 모아도 차례가 그대로다). 문이 다르면 앞의 것이다.
 const meld=(a,b)=>!b?.door?a??null:!a?.door?b:a.door!==b.door?a:{door:a.door,first:a.first??b.first,invite:earliest(a.invite,b.invite),talk:earliest(a.talk,b.talk),color:a.color??b.color};
 // 합류 기록과 5화 마침은 한 벌이다({join, done}). 같은 문이면 더하고, 문이 다르면 마친 쪽이 이긴다(둘 다 마쳤거나 둘 다 마치지 않았으면 앞의 것이다). 마친 때만 다른 문의 기록으로 옮겨 가지 않는다
 const tie=(a,b)=>!a.join?.door||!b.join?.door||a.join.door===b.join.door?{join:meld(a.join,b.join),done:earliest(a.done,b.done)}:a.done===null&&b.done!==null?b:a;
 const full=join=>!!join?.door&&join.invite!==null&&join.talk!==null&&(join.door!=='idol'||join.color!==null);   // 5화를 마칠 수 있는 합류 기록인가(오화다음)
 // 이 창의 기록이나 계정에 다른 문이 적혀 있으면 든 합류 기록과 5화 마침은 갈 곳이 없어 놓는다. 다만 이쪽만 마쳤으면 들고 있다가 채울 때 그 한 벌로 바꾼다(joinBack)
 function part(h,saved){const {door}=joinIn(saved.record);if(door&&h.join?.door&&h.join.door!==door&&(saved.doneAt[JOIN_EP]!==null||h.done[JOIN_EP]===null)){h.join=null;h.done={...h.done,[JOIN_EP]:null};}}
 // 서버에서 받은 기록에서 본 것은 놓는다. 갈렸거나 보낼 것이 남은 동안에는 고르기에서 그 기록이 다시 바뀔 수 있어 들고 있는다.
 function release(h){
  const server=confirmed(),status=statusOf(life.port);
  if(owner()!==h.who||!server||status?.phase!=='synced'||status.pending||status.rejected)return;   // 그새 계정이 바뀌었으면 받은 기록은 다른 계정의 것이다
  note(h.who,server);
  if(server.season.ep1DoneAt!==null)h.ep1=null;
  if(server.card||!madeHere(h.made))h.made=null;
  // 서버에 연 때와 마친 때가 있으면 놓는다. 3화부터의 연 때는 든 때가 서버의 것보다 이르면 이른 쪽으로 당겨 적도록 들고 있는다(fill).
  // 마친 때는 계정에 먼저 닿은 값이 남으므로 서버에 있으면 든 때가 더 일러도 놓는다
  const early=(ep,mine,theirs)=>LATER.includes(ep)&&before(mine,theirs);
  h.opened=perEp(ep=>server.opened[ep]!==null&&!early(ep,h.opened[ep],server.opened[ep])?null:h.opened[ep]);
  if(sameApplication(server.application,h.application))h.application=null;
  if(server.first!==null)h.first=null;
  const theirs=joinIn(server.record);part(h,server);
  h.done=perEp(ep=>server.doneAt[ep]!==null?null:h.done[ep]);
  // 합류 기록은 5화를 마친 때와 한 벌이라 마친 때가 서버에 닿은 뒤에 함께 놓는다(문 없는 마친 때를 들고 있지 않는다)
  if(h.done[JOIN_EP]===null&&h.join?.door===theirs.door&&['invite','talk'].every(key=>h.join[key]===null||(theirs[key]!==null&&!before(h.join[key],theirs[key])))&&(h.join.color===null||theirs.color!==null))h.join=null;
  const nights=nightsIn(server.record);h.nights=perNight(ep=>nights[ep]!==null?null:h.nights[ep]);
  if(h.run&&sameRun(server.season.run,h.run)&&server.season.run.day>=h.run.day)h.run=null;
  h.over=h.over.filter(at=>!server.season.runsOver.includes(at)&&fits(server.season.runsOver,at));
  h.dropped=h.dropped.filter(at=>!server.season.runsDropped.includes(at)&&fits(server.season.runsDropped,at));
  if(h.run&&(overOf(server.season.runsOver,h.run,ep=>server.doneAt[ep]??h.done[ep])||server.season.runsDropped.includes(h.run.at)||droppedOf(h.who).includes(h.run.at)))h.run=null;   // 다른 곳에서 끝냈거나 놓은 판
 }
 // 기록에 적지 못한 것은 계정별로 이 기기에 적어 둔다. 적을 때마다 든 것 한 벌을 새 열쇠에 통째로 적고, 적은 칸은 고치지 않는다. 읽을 때는 그 계정의 칸을 모두 든 것에 더한다(take).
 // 지우는 것은 이 창이 읽었거나 적은 칸뿐이다. 창 사이의 localStorage는 늦게 보일 수 있어 한 칸을 함께 고쳐 쓰면 한쪽이 사라지는데, 칸마다 열쇠가 다르면 다른 창이 그사이 새로 적은 칸은 지워지지 않는다.
 const keptPrefix=who=>`${KEPT_KEY}${encodeURIComponent(who)}:`;
 const newKey=who=>keptPrefix(who)+(globalThis.crypto?.randomUUID?.()??`${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
 function keptKeys(who){
  const prefix=keptPrefix(who),keys=[];
  try{for(let index=0;index<(device?.length??0);index++){const key=device.key(index);if(key?.startsWith(prefix))keys.push(key);}}catch{/* 읽지 못하면 없는 것으로 본다 */}
  return keys;
 }
 // 적어 둔 칸 하나를 사실 한 벌로 읽는다. 깨진 칸은 null이고, 칸 안의 깨진 값은 그 값만 없는 것으로 읽는다.
 // 2판 칸은 2화만 알던 판이 적은 것이라 처음 연 때와 마친 때를 2화의 것으로 읽는다. 3판 칸은 화마다 적혀 있다.
 function factsIn(who,text){
  let value=null;try{value=JSON.parse(text);}catch{}
  if(!object(value)||!KEPT_READ.has(value.version))return null;
  const times=raw=>value.version===2?perEp(ep=>ep===FIRST_EP&&time(raw)?raw:null):perEp(ep=>object(raw)&&time(raw[ep])?raw[ep]:null);
  const season=readSeason1({ep1DoneAt:value.ep1,run:value.run,runsOver:value.over,runsDropped:value.dropped,firstAudition:value.first}),student=object(value.made)?madeHere({base:null,patch:value.made}):null,a=value.application;
  const application=object(a)&&typeof a.team==='string'&&typeof a.call==='string'&&(typeof a.addr==='string'||a.addr===null)?{call:a.call,team:a.team,addr:a.addr,from:a.from==='server'?'server':'here',counted:a.counted!==false,stored:a.stored===true}:null;
  return {ep1:season.ep1DoneAt,made:student&&{who,base:null,patch:student},opened:times(value.opened),done:times(value.done),first:season.firstAudition,run:season.run,over:season.runsOver,dropped:season.runsDropped,join:joinSeen(value.join),nights:perNight(ep=>object(value.nights)&&time(value.nights[ep])?value.nights[ep]:null),application};
 }
 // 본 사실. 서버가 확인해 준 3화부터의 처음 연 때와 마친 때를 계정마다 이 기기에 남긴다(note). 서버 기록을 볼 때마다 남기므로 3화를 하지 않고 읽기만 한 기기도 남긴다.
 // 한번 생기면 사라지지 않는 사실이라, 2화만 아는 옛 창이 갈린 기록에서 「이 기기」를 골라 그것 없는 기록으로 계정을 덮어도 이 기기로 돌아오면 채울 때 되살린다(fill).
 // 적을 마친 때가 본 것과 다르면 본 것으로 되돌린다. 늦으면 지워진 뒤 다른 곳에서 다시 마친 것이고, 이르면 이 기기에서 마쳤지만 계정에 먼저 닿지 못한 마친 때다.
 // 처음 마친 때가 바뀌는 단 하나의 경우이고, 되살려도 세지 않는다.
 // 2화의 것은 옛 창도 합치므로 두지 않는다. 되살릴 것은 든 것에 넣지 않고, 채울 기록에서 그 화를 열 수 있을 때(앞 화를 마쳤다)만 적어 되살림 때문에 다른 쓰기가 막히지 않게 한다.
 const LATER=EPS.filter(ep=>ep!==FIRST_EP);
 // 칸은 둘이다. 앞 칸(SEEN_KEY)은 5화까지만 아는 옛 창도 제 화만 담아 통째로 다시 쓰므로, 6화부터의 것은 옛 창이 모르는 뒤 칸(SEEN_MORE_KEY)에 둔다
 // (아직 닫지 않은 옛 창이 5화의 때를 새로 보고 앞 칸을 다시 써도 6화의 본 사실은 남는다).
 const SEEN_EPS=new Set(['s1e03','s1e04','s1e05']);
 const seenKey=who=>SEEN_KEY+encodeURIComponent(who),moreKey=who=>SEEN_MORE_KEY+encodeURIComponent(who);
 function seenOf(who){
  const read=key=>{try{return JSON.parse(device?.getItem(key)||'null');}catch{return null;/* 깨진 값은 없는 것으로 읽는다 */}};
  const value=read(seenKey(who)),more=read(moreKey(who));
  const pick=name=>perEp(ep=>{const map=LATER.includes(ep)?(SEEN_EPS.has(ep)?value:more)?.[name]:null;return object(map)&&time(map[ep])?map[ep]:null;});
  // rest는 이 판이 모르는 화의 때다. 더 새 판의 창이 적은 것을 이 창이 다시 쓰며 지우지 않게 그대로 되적는다(note)
  const rest=name=>Object.fromEntries(Object.entries(object(more?.[name])?more[name]:{}).filter(([ep,at])=>!KNOWN.has(ep)&&time(at)));
  // 6화부터의 방을 지난 때도 본 사실이다. 화를 마치지 않고 닫은 학생의 방 줄이 옛 창의 덮어쓰기로 사라져도 이 기기로 돌아오면 채울 때 되살린다
  const night=perNight(ep=>object(more?.nights)&&time(more.nights[ep])?more.nights[ep]:null);
  return {opened:pick('opened'),done:pick('done'),nights:night,join:joinSeen(value?.join),rest:{opened:rest('opened'),done:rest('done'),nights:rest('nights')}};
 }
 // 5화의 합격, 방 초대, 방 첫 대화, 멤버 색도 본 사실에 든다. 문과 색은 처음 본 값, 때는 이른 값이다. 이 넷이 없으면 5화 마침도 되살릴 수 없다(오화다음).
 // 계정의 문이 다르게 바뀌어 있으면(다른 문으로 간 기기를 골랐다) 합류 기록과 5화 마침 모두 그 기록의 것으로 새로 든다. 다만 본 것만 마쳤으면(옛 창이 마친 기록을 덮었다) 본 것을 둔다(tie)
 const joinSeen=raw=>{const v=object(raw)?raw:{},door=value=>DREAMS.has(value)?value:null,at=value=>time(value)?value:null;
  return {door:door(v.door),first:door(v.first),invite:at(v.invite),talk:at(v.talk),color:typeof v.color==='string'?v.color:null};};
 const joinIn=record=>{const s=진도칸읽기(record);return {door:s.door,first:s.auditionDoor,invite:s.roomInvite,talk:s.roomScenes[ROOM5.방장면.id]??null,color:s.memberColor};};
 // 서버가 확인해 준 기록을 본다: 셈 표시와 견주고(watch), 본 사실을 남긴다. 지금 로그인한 계정의 것만 본다(그새 계정이 바뀌었으면 받은 기록은 다른 계정의 것이다)
 function note(who,server){
  if(!server||!who||who==='guest'||owner()!==who)return;
  watch(who,server);
  const was=seenOf(who),later=fn=>perEp(ep=>LATER.includes(ep)?fn(ep):null);
  const had={join:was.join,done:was.done[JOIN_EP]},now={join:joinIn(server.record),done:server.doneAt[JOIN_EP]},five=now.join.door&&now.join.door!==had.join.door?tie(now,had):tie(had,now),join=five.join;
  const opened=later(ep=>earliest(was.opened[ep],server.opened[ep])),done=later(ep=>ep===JOIN_EP?five.done:earliest(was.done[ep],server.doneAt[ep]));
  const there=nightsIn(server.record),nights=perNight(ep=>earliest(was.nights[ep],there[ep]));
  if(EPS.every(ep=>opened[ep]===was.opened[ep]&&done[ep]===was.done[ep])&&NIGHT_EPS.every(ep=>nights[ep]===was.nights[ep])&&Object.keys(join).every(key=>join[key]===was.join[key]))return;
  const part=(map,old)=>Object.fromEntries(Object.entries(map).filter(([ep])=>LATER.includes(ep)&&SEEN_EPS.has(ep)===old));
  for(const [key,what] of [[moreKey(who),{version:1,opened:{...was.rest.opened,...part(opened,false)},done:{...was.rest.done,...part(done,false)},nights:{...was.rest.nights,...nights}}],[seenKey(who),{version:1,opened:part(opened,true),done:part(done,true),join}]])try{device?.setItem(key,JSON.stringify(what));}catch{/* 다음에 다시 적는다 */}
 }
 const noteNow=who=>note(who,confirmed());   // 든 것이 없어도 서버가 확인해 준 기록을 볼 때마다 남긴다
 /* ── 셈 표시 ── 3화부터 처음 마친 것을 world_ep3_done으로 한 번 센다. 처음 마친 때는 계정에 먼저 닿은 값이 남고 바뀌지 않으므로(fill, resolve),
    「서버가 확인해 준 계정의 마친 때가 이 기기가 처음 마친 때인가」의 답은 언제 보아도 같다. 셈은 그 답만 본다(이 창의 기록, 보낼 목록, 고른 쪽은 보지 않는다).
    처음 마칠 때 계정과 화마다 {at:[마친 때], state:'wait'}을 이 기기에 적어 두어 같은 기기의 어느 창이든 보고(markFirst), 서버가 확인해 준 기록을 볼 때마다 견준다(watch).
    셈 전인 동안 같은 기기에서 또 처음 마친 때(다른 탭이 마쳤거나, 저장하지 못하고 닫은 판을 다시 끝냈다)는 후보로 더한다. 어느 후보의 쓰기가 먼저 닿든 이 기기의 처음 마침이다.
    확인된 때가 후보에 있으면 「셌음」을 먼저 적고 한 번 보내며, 없으면 버린다(다른 곳의 마침이 먼저 닿았다). 보는 자리는 저장한 뒤, 여는 자리, settle, recheck, 고르기,
    그리고 셸이 생활 기록 통로의 상태가 바뀔 때마다 부르는 saw다. 보내는 셈에는 이름, 팀, 때를 싣지 않는다.
    결정(셌음, 버림)은 후보와 다른 열쇠(':end')에 적고 어느 창이든 결정을 먼저 본다. 같은 기기의 다른 창이 늦게 본 후보를 다시 적어도 결정을 되돌리지 못한다(store4-b 검수 GA3).
    「버림」은 그 결정을 내린 창이 본 후보에만 걸린다. 이 창에만 둔 후보 가운데 그 결정이 보지 못한 것은 이 창이 계속 견주어, 확인된 때와 같으면 한 번 센다(store4-c 검수 GA1).
    후보를 더하거나 거두다 기기에 적지 못하면(저장 공간이 참) 기기의 후보는 그대로 두고 이 창이 더한 후보만 이 창에 둔다. 다른 창은 기기의 후보로 계속 센다(GA2).
    결정을 기기에 적지 못하면 후보를 지워 자리를 내고 한 번 더 적어 보며, 그래도 못 적으면 결정을 이 창에 두고 기기에 후보가 남지 않았을 때만 보낸다. */
 const END_STATES=new Set(['counted','gone']),WAIT_STATES=new Set(['wait']),MARK_MAX=40;   // 후보는 마흔까지 둔다
 const markKey=(who,ep)=>MARK_KEY+encodeURIComponent(who)+':'+ep,endKey=(who,ep)=>markKey(who,ep)+':end';
 const extraHere=new Map(),endHere=new Map(),hereKey=(who,ep)=>JSON.stringify([who,ep]);   // 기기에 적지 못한 후보(이 창이 더한 것만)와 결정. [계정, 화]의 글을 열쇠로 둔다
 function readMark(key,states){
  let value=null;try{value=JSON.parse(device?.getItem(key)||'null');}catch{/* 깨진 값은 없는 것으로 읽는다 */}
  const at=object(value)&&Array.isArray(value.at)?[...new Set(value.at.filter(time))].slice(0,MARK_MAX):[];
  return at.length&&states.has(value.state)?{at,state:value.state}:null;
 }
 const endOf=(who,ep)=>readMark(endKey(who,ep),END_STATES)??endHere.get(hereKey(who,ep))??null;   // 기기에 적힌 결정이 먼저다
 const sharedOf=(who,ep)=>readMark(markKey(who,ep),WAIT_STATES)?.at??[];
 // 이 화의 표시: 결정이 있으면 그것이고, 없으면 기기의 후보와 이 창에만 둔 후보를 합친 「셈 전」이다.
 // 「셌음」은 기기의 마지막 결정이다. 「버림」은 그 결정을 내린 창이 본 후보에만 걸리므로, 이 창에만 둔 후보 가운데 그 결정이 보지 못한 것은
 // 아직 셈 전이다(기기에 적지 못한 이 창의 마침이 계정에 먼저 닿았는데 다른 창이 먼저 확인을 보고 버린 경우, store4-c 검수 GA1)
 function markOf(who,ep){
  const end=endOf(who,ep),extra=extraHere.get(hereKey(who,ep))??[];
  if(end){const left=end.state==='gone'?extra.filter(at=>!end.at.includes(at)):[];return left.length?{at:left.slice(0,MARK_MAX),state:'wait'}:end;}
  const at=[...new Set([...sharedOf(who,ep),...extra])].slice(0,MARK_MAX);
  return at.length?{at,state:'wait'}:null;
 }
 // 후보를 기기에 적는다(이 창에만 둔 후보도 함께 적는다). 적지 못하면 거짓이고, 기기의 후보는 건드리지 않는다
 function putWait(who,ep,at){
  try{device.setItem(markKey(who,ep),JSON.stringify({at,state:'wait'}));extraHere.delete(hereKey(who,ep));return true;}catch{return false;}
 }
 // 결정을 적는다. 적지 못하면 후보를 지워 자리를 내고 한 번 더 적는다. 그래도 못 적으면 이 창에 둔다.
 // 결정이 기기에 남았거나 기기에 셈 전 후보가 남지 않았으면 참이다(어느 쪽이든 다른 창이 그 후보로 다시 세지 않는다)
 function decide(who,ep,mark){
  const key=hereKey(who,ep),put=()=>{try{device.setItem(endKey(who,ep),JSON.stringify(mark));return true;}catch{return false;}};
  extraHere.delete(key);
  let kept=put();
  try{device?.removeItem(markKey(who,ep));}catch{/* 지우지 못하면 아래에서 본다 */}
  if(!kept)kept=put();
  if(kept)endHere.delete(key);else endHere.set(key,mark);
  return kept||!sharedOf(who,ep).length;
 }
 // 처음 마친 화의 표시. 셈 전 후보가 있으면(같은 기기의 다른 창이 먼저 마쳤거나, 저장하지 못한 채 닫았다) 이 때를 후보로 더하고, 이미 셌거나 버린 결정이 있으면 새로 만들지 않는다
 function markFirst(who,ep,at){
  if(!EPISODES[ep].done||endOf(who,ep))return;   // 결정이 있으면 이 창에 남은 후보가 있어도 새로 만들지 않는다(기기 후보 칸에 옮기면 결정에 가려 사라진다)
  const list=markOf(who,ep)?.at??[];if(list.includes(at)||list.length>=MARK_MAX)return;
  if(!putWait(who,ep,[...list,at])){const key=hereKey(who,ep);extraHere.set(key,[...(extraHere.get(key)??[]),at]);}
 }
 // 적지 못한 채 놓은 마친 때를 후보에서 거둔다(남은 후보가 없으면 기기의 후보를 지운다). 그 판을 다시 끝낼 때 새로 정한 때로 다시 표시한다(open).
 // 기기에서 거두지 못하면 그 때는 기기에 남는다(계정에 닿지 않은 때라 세지 않는다)
 function unmark(who,ep,at){
  const key=hereKey(who,ep),extra=extraHere.get(key)??[];
  if(extra.includes(at)){const rest=extra.filter(value=>value!==at);if(rest.length)extraHere.set(key,rest);else extraHere.delete(key);return;}
  if(endOf(who,ep))return;
  const shared=sharedOf(who,ep);if(!shared.includes(at))return;
  const left=[...shared.filter(value=>value!==at),...extra];
  if(left.length){putWait(who,ep,left);return;}
  try{device?.removeItem(markKey(who,ep));}catch{/* 남은 때는 계정에 닿지 않아 세지 않는다 */}
 }
 // 서버가 확인해 준 기록(look의 값)을 셈 표시와 견준다. 마친 때가 후보에 있으면 「셌음」을 먼저 적고 한 번 보내며, 없으면 표시를 버린다. 아직 마친 때가 없으면 둔다.
 // 지금 로그인한 계정의 표시만 견준다(다른 계정의 표시는 그 계정으로 돌아와 볼 때 센다. 그새 계정이 바뀌었으면 받은 기록은 다른 계정의 것이라 아무것도 바꾸지 않는다)
 function watch(who,server){
  if(!server||!who||who==='guest'||owner()!==who)return;
  for(const ep of LATER){
   const mark=markOf(who,ep),at=server.doneAt[ep];
   if(mark?.state!=='wait'||at===null)continue;
   if(!mark.at.includes(at))decide(who,ep,{at:mark.at,state:'gone'});
   else if(decide(who,ep,{at:[at],state:'counted'}))tell(send,EPISODES[ep].done);
  }
 }
 // 그 기록(look의 값)에 되살릴 본 사실. 그 화를 열 수 있는 기록에서 낸다. 연 때는 기록에 없거나 기록의 것보다 이를 때만 낸다.
 // 마친 때는 남길 값(keep, 주지 않으면 기록의 것)에 견주어 없거나 본 것과 다르면 본 것(서버가 확인해 준 처음 값)을 낸다. 남길 값이 늦으면 지워진 뒤 다른 곳에서 다시 마친 것이고,
 // 이르면 이 기기에서 마쳤지만 계정에 먼저 닿지 못한 마친 때다
 function restoreFor(who,view,keep=view?.doneAt,door=view?joinIn(view.record).door:null){
  const facts=seenOf(who),usable=ep=>LATER.includes(ep)&&!!view&&화열수있나(view.record,ep).ok,kept=ep=>keep?.[ep]??null;
  const same=ep=>ep!==JOIN_EP||!door||!facts.join.door||door===facts.join.door;   // 다른 문으로 마친 5화의 때는 이 기록의 것이 아니다
  return {opened:perEp(ep=>usable(ep)&&facts.opened[ep]!==null&&(view.opened[ep]===null||before(facts.opened[ep],view.opened[ep]))?facts.opened[ep]:null),
   done:perEp(ep=>usable(ep)&&same(ep)&&facts.done[ep]!==null&&facts.done[ep]!==kept(ep)?facts.done[ep]:null)};
 }
 // 되살릴 5화의 합류 기록. 본 사실과 든 것(held) 가운데 이 기록의 문과 같은 것만 쓴다. 기록에 문이 없으면 마친 쪽, 본 것, 든 것 차례다. 합격하면 꿈이 잠기므로(꿈바꾸기) 기록의 지금 꿈이
 // 그 문과 달라도 문을 따른다. 이 기록은 마치지 않았는데 다른 문으로 이미 마친 한 벌만 있으면 마친 쪽이 이긴다(clear: 이 기록의 합류를 비우고 그 한 벌을 적는다).
 // 이 기록에서 차례대로 적을 수 있고 빠진 것이나 이른 때가 있을 때만 낸다. 방 초대와 방 첫 대화의 때는 이른 쪽이라 어느 기록과 섞여도 초대, 첫 대화, 마침 차례다
 function joinBack(who,view,held=null){
  if(!view||!화열수있나(view.record,JOIN_EP).ok||!진도칸읽기(view.record).team)return null;
  const now=joinIn(view.record),facts=seenOf(who),known=[{join:facts.join,done:facts.done[JOIN_EP]},{join:held?.join??null,done:held?.done[JOIN_EP]??null}].filter(one=>one.join?.door);
  const ended=known.filter(one=>one.done!==null&&full(one.join)),clear=!!now.door&&view.doneAt[JOIN_EP]===null&&ended.length>0&&!ended.some(one=>one.join.door===now.door),here=clear?joinSeen(null):now;
  if(here.door&&!here.first)return null;
  const sum=known.filter(one=>!here.door||one.join.door===here.door).reduce(tie,{join:here,done:null}).join,door=sum.door;
  if(!door)return null;
  const talk=sum.invite===null?null:sum.talk,color=talk!==null&&door==='idol'?here.color??진도칸읽기({...view.record,memberColor:sum.color}).memberColor:null,want={door,first:sum.first??door,invite:sum.invite,talk,color};
  return Object.keys(want).some(key=>want[key]!==null&&want[key]!==here[key])?{...want,clear}:null;
 }
 // 되살릴 6화부터의 방: 본 적이 있는데 이 기록에 방 줄이 없고, 5화의 방과 그 화를 열 수 있는 기록일 때만 낸다(차례에 맞지 않는 쓰기로 다른 쓰기가 막히지 않게)
 const nightBack=(who,record)=>{const was=seenOf(who).nights,now=nightsIn(record);return perNight(ep=>was[ep]!==null&&now[ep]===null&&joinIn(record).talk!==null&&화열수있나(record,ep).ok?was[ep]:null);};
 const restoring=(who,view)=>{const back=restoreFor(who,view);return LATER.some(ep=>back.opened[ep]!==null||back.done[ep]!==null)||joinBack(who,view)!==null||(!!view&&NIGHT_EPS.some(ep=>nightBack(who,view.record)[ep]!==null));};
 const lacking=who=>restoring(who,seen());
 function take(h){
  for(const key of keptKeys(h.who)){
   if(h.keys.has(key))continue;
   let text=null;try{text=device.getItem(key);}catch{/* 못 읽은 칸은 다음에 다시 읽는다 */}
   const facts=typeof text==='string'?factsIn(h.who,text):null;
   if(facts){join(h,facts);h.keys.add(key);}
  }
 }
 function forget(h){for(const key of h.keys)try{device?.removeItem(key);}catch{/* 다음에 다시 지운다 */}h.keys.clear();}
 function keep(h){
  if(!device)return;
  const {application}=h,key=newKey(h.who);
  const entry={version:KEPT_VERSION,ep1:h.ep1,made:madeHere(h.made),opened:{...h.opened},done:{...h.done},first:h.first,run:h.run,over:h.over,dropped:h.dropped,join:h.join,nights:{...h.nights},
   application:application&&{call:application.call,team:application.team,addr:application.addr,from:application.from,stored:application.stored===true,counted:application.counted||(known(h.who,application)&&submitted.counted)}};
  try{device.setItem(key,JSON.stringify(entry));}catch{return;}   // 저장 공간이 없으면 이 창이 떠 있는 동안만 든다. 앞서 적은 칸도 그대로 둔다
  forget(h);h.keys.add(key);   // 새 칸에 든 것이 모두 있으니 이 창이 읽었거나 적은 칸은 지운다
 }
 const carries=who=>held?.who===who||keptKeys(who).length>0||lacking(who);
 // 기록의 끝낸 판 목록에 더해도 마흔 개 안에 남는 시작 때인가. 밀려날 것은 적어도 남지 않으므로 든 것에서 놓는다.
 const fits=(runsOver,at)=>readOver([...runsOver,at]).includes(at);
 // 고르기에서 놓은 판. 계정 기록에는 적지 않고(「계정」을 고르기만 해도 계정 기록이 바뀌어 다른 기기의 다음 저장이 까닭 없이 갈린다) 이 기기에 둔다.
 // 같은 기기의 어느 창이든 그 판을 들거나, 자리에서 읽거나, 내 길에 내지 않는다. 놓은 판을 든 다른 기기는 그 판의 쓰기가 아직 서버에 닿지 않았으므로(닿았으면 놓았다) 스스로 갈려 고른다.
 const droppedOf=who=>{try{return readOver(JSON.parse(device?.getItem(DROPPED_KEY+encodeURIComponent(who))||'[]'));}catch{return [];}};
 const undrop=(who,starts)=>{if(!starts?.length)return;try{device?.setItem(DROPPED_KEY+encodeURIComponent(who),JSON.stringify(droppedOf(who).filter(at=>!starts.includes(at))));}catch{/* 다음 고르기가 다시 셈한다 */}};
 let pendingDecision=null;   // 보내지 못한 고르기가 정한 것 {who, before(그 고르기 앞의 든 것), dropped(이 기기에 놓은 판)}
 const drop=(who,starts)=>{try{device?.setItem(DROPPED_KEY+encodeURIComponent(who),JSON.stringify(readOver([...starts,...droppedOf(who)])));}catch{/* 적지 못하면 이 창의 든 것에서만 놓는다 */}};

 /* ── 적기 ── */
 // 적을 곳. 기본은 이 창의 생활 기록(live)이고, 고르는 순간에는 고른 기록 글을 연 메모리 위의 생활 기록이다(fillText).
 const live={progress:()=>life.progress,store,guard(){const why=blocked();if(why)throw refused(why);}};
 const lookIn=target=>{const progress=target.progress(),who=owner();return look(progress.arrival(),progress.season1(),who&&who!=='guest'?droppedOf(who):[]);};
 const peekIn=target=>{try{return lookIn(target);}catch{return null;}};   // 읽지 못하는 때에는 null
 function seat(patch,target=live){
  for(let turn=0;turn<2;turn++)if(target.store.자리적기(patch,target.store.판()))return;
  throw refused('저장충돌');
 }
 // 학생증과 1화 마침을 한 번의 저장에 적는다. 1화를 다시 마친 학생의 장면 기록에는 나중 때가 있으므로, 처음 마친 때를 같은 저장에 적어야 그 때가 남는다. 기록에 마친 때가 있으면 그대로 둔다.
 function enrol(arrival,at,target=live){
  const first=at!==null&&lookIn(target).ep1At===null;
  if(arrival||first)target.progress().setSeason1({arrival,season1:first?{ep1DoneAt:at}:null});
 }
 // 하던 판의 자리. 끝낸 판이 남아 있으면 비우고(곧바로 다시 하던 중이면 그 판의 자리로), 자리가 없으면 이번 자리를, 같은 판이면 더 나아간 쪽을 두고, 다른 판이면 건드리지 않는다(undefined).
 // 끝낸 판(runsOver)과 이 기기에서 놓은 판은 시작 때로만 가린다(3화부터 마친 때가 없는 판은 끝낸 판으로 치지 않는다, overOf). 이 창이 하던 판이라도 다른 곳에서 끝냈거나 놓았으면 되살리지 않고, 저장된 자리에 있으면 비운다.
 // 묵은 기록이 덮어 지운 판이면 되살린다. 이 판이 모르는 화(4화부터)의 자리는 건드리지 않는다.
 function seatOf(h,{season,doneAt}){
  const over=[...season.runsOver,...h.over],dropped=new Set([...season.runsDropped,...h.dropped,...droppedOf(h.who)]),gone=run=>overOf(over,run,ep=>h.done[ep]??doneAt?.[ep])||dropped.has(run.at);
  const saved=season.run,run=h.run&&!gone(h.run)?h.run:null;
  if(KNOWN.has(saved?.ep)&&gone(saved))return run;
  if(!saved)return run??undefined;
  // 다른 기기가 적은 다른 화의 판이 자리에 있으면, 여는 자리와 고르기의 규칙처럼 아직 마치지 않은 화의 판이 이미 마친 화를 다시 하던 판을 이긴다
  // (이 기기에서 못 적은 8화의 이어 하기가, 다른 기기에서 7화를 다시 하던 자리에 밀려 처음부터가 되지 않게 한다)
  const finished=ep=>time(h.done[ep]??doneAt?.[ep]);
  if(run&&KNOWN.has(saved.ep)&&saved.ep!==run.ep&&!finished(run.ep)&&finished(saved.ep))return run;
  return run&&KNOWN.has(saved.ep)&&sameRun(saved,run)&&saved.day<run.day?{...saved,day:run.day}:undefined;
 }
 // 든 것 가운데 지금 기록에 비어 있는 것만 차례로 적는다. 막히면 까닭을 던지고, 못 적은 것은 든 채로 남는다.
 function fill(h,target=live){
  if(owner()!==h.who)throw changed();
  if(empty(h)&&!restoring(h.who,peekIn(target)))return;
  target.guard();
  if(!lookIn(target).card){const student=madeHere(h.made);if(student)enrol(student,h.ep1,target);}
  const saved=lookIn(target);let next={};
  // 자리의 문에 적을 것은 모아 두었다가 모듈이 적기 바로 앞과 맨 끝에서 한 번에 적는다. 1화 마침과 첫 오디션이 이미 있으면 그대로 두는 일은 그 문이 한다.
  const write=()=>{if(Object.keys(next).length)seat(next,target);next={};};
  const module=(work,...args)=>{write();const result=적기(target.store,work,...args);if(!result.ok)throw refused(result.까닭);return result;};
  if(h.ep1!==null)next.ep1DoneAt=earliest(h.ep1,saved.ep1At);   // 고른 옛 기록에 시즌 1 칸 없이 마침 장면만 있어도 그 이른 때가 남는다
  // 3화부터: 처음 연 때는 든 때와 되살릴 본 사실(채울 기록에서 그 화를 열 수 있을 때만) 가운데 이른 쪽을 적고, 기록에 있는 때보다 이르면 당긴다.
  // 처음 마친 때는 계정에 먼저 닿은 값이 남는다. 기록에 마친 때가 있으면 든 때가 더 일러도 두고(든 것에서는 release가 놓는다), 없을 때만 든 때를 적는다(화마침).
  // 고르는 중이면(fillText) 고르기가 정한 값(target.done: 계정 쪽 기록의 것, 없으면 든 것과 고른 글 가운데 이른 값)으로 적거나 맞춘다(처음마친때맞추기).
  // 되살릴 본 사실은 남길 값이 없거나 그와 다를 때 적는다(서버가 전에 확인해 준 처음 값으로 되돌린다). 되살려도 세지 않는다.
  // 연 때는 마친 때보다 늦지 않게, 마친 때보다 먼저 적는다(기기 시계가 뒤로 갔거나 기기 칸에 연 때가 빠졌어도 마친 때가 연 때보다 앞서지 않는다). 적을 때마다 지금 기록을 다시 읽는다.
  const later=ep=>{
   const now=lookIn(target),join=ep===JOIN_EP?joinBack(h.who,now,h):null,door=join?.door??joinIn(now.record).door;
   const at=now.doneAt[ep],mine=ep!==JOIN_EP||!door||!h.join?.door||h.join.door===door?h.done[ep]:null;   // 다른 문으로 마친 5화의 때는 이 기록의 것이 아니다
   const keep=target.done?(ep===JOIN_EP?target.five(door):target.done[ep]??null):(at??mine);
   const back=restoreFor(h.who,now,{[ep]:keep},door),done=back.done[ep]??keep,open=earliest(h.opened[ep],back.opened[ep],done);
   if(open!==null&&now.opened[ep]===null)module(화열기,ep,{때:open});
   else if(before(open,now.opened[ep]))module(처음연때당기기,ep,{때:open});
   // 5화 마침은 합격부터 멤버 색까지 적힌 기록에만 적는다(진도 기록의 5화 차례). 갈린 기록에서 그것 없는 쪽을 골랐고 되살릴 것도 없으면 마친 때를 적지 못하므로
   // 적지 않고 든 채로 둔다(거절로 던지면 뒤의 자리와 다른 화 쓰기까지 막힌다). 그 학생은 5화를 다시 하고, 다시 마칠 때 든 때로 적는다
   // 전에 계정에서 보았거나 들고 있는 합류 기록이 빠졌으면(4화와 5화를 모르는 옛 창이 덮었거나, 고르지 않은 쪽에만 있다) 5화 마침보다 먼저 차례대로 되살린다
   if(join){
    if(join.clear)module(합류비우기);
    if((join.clear||!joinIn(now.record).door)&&now.record.dream!==join.door)module(꿈바꾸기,join.door);
    module(합격,{첫판:join.first});
    if(join.invite!==null)module(방초대열기,{때:join.invite});
    if(join.talk!==null)module(방장면마침,ROOM5,{모범대사:line=>roomModel(line,진도칸읽기(lookIn(target).record)),때:join.talk});
    module(처음합류때맞추기,{방초대:join.invite,방첫대화:join.talk});
    if(join.color!==null)module(멤버색고르기,join.color);
   }
   const ready=ep!==JOIN_EP||오화다음(lookIn(target).record)==='마침';
   // 6화의 방: 든 때(갈린 기록의 다른 쪽에서 마친 방)가 있고 이 기록에 방 줄이 없으면 그때로 적는다. 화를 마치지 않았어도 방을 지난 사실과 줄이 남는다.
   // 마침은 방 줄을 요구하고(진도 기록), 마침을 적으려 한다는 것이 방을 지났다는 사실이라 든 때가 없으면 마친 때로 먼저 적는다. 방의 때는 마친 때보다 늦지 않다
   if(NIGHT_EPS.includes(ep)&&nightsIn(lookIn(target).record)[ep]===null){
    const gone=at??done,here=lookIn(target).record,night=earliest(earliest(h.nights[ep],nightBack(h.who,here)[ep]),gone);
    if(night!==null&&(gone!==null||(화열수있나(here,ep).ok&&lookIn(target).opened[ep]!==null)))module(방장면마침,ROOMS[ep],{모범대사:line=>roomModel(line,진도칸읽기(here)),때:night});
   }
   if(done!==null&&at===null){if(ready)module(화마침,ep,{때:done});}   // 연 때를 적어도 마친 때는 그대로다
   else if(done!==null&&done!==at)module(처음마친때맞추기,ep,{때:done});
  };
  // 화 차례대로 적는다: 2화를 연 때, 지원서와 첫 오디션, 2화 마침, 그다음 3화를 연 때와 3화 마침(3화는 2화 마침 뒤에만 열리고 마친다).
  // 2화는 1화와 2화의 저장 값과 흐름을 그대로 두는 장의 조건대로 비어 있는 것만 적는다.
  for(const ep of EPS){
   if(LATER.includes(ep)){later(ep);continue;}
   if(h.opened[ep]!==null&&saved.opened[ep]===null)module(화열기,ep,{때:h.opened[ep]});
   if(ep===FIRST_EP){
    if(h.application){
     if(saved.application)h.application={...saved.application,from:'here',counted:true,stored:true};   // 고른 기록에 있는 지원서가 이긴다(다른 곳에서 먼저 냈거나 고른 쪽에 있던 것이다)
     else{const sent=module(지원서내기,{call:h.application.call,picked:h.application.team});if(sent.처음&&!h.application.counted&&!known(h.who,sent.값))submitted={who:h.who,application:sent.값,counted:false};}
    }
    if(h.first)next.firstAudition=h.first;
   }
   if(h.done[ep]!==null&&saved.doneAt[ep]===null)module(화마침,ep,{때:h.done[ep]});
  }
  const here=lookIn(target),sat=here.season.run;
  // 든 판과 기록의 자리에 있는 판이 다르면, 이 기기의 다른 칸에서 읽은 같은 판의 더 나아간 장면을 든다(자리의 판이 남으므로 그 나아간 장면도 남아야 한다)
  // 든 판이 그 자리를 이기면(아직 마치지 않은 화의 판이 다시 하던 판을 이긴다) 든 판을 바꾸지 않는다
  const ahead=sat&&!(h.run&&sameRun(h.run,sat))&&seatOf(h,here)===undefined?(h.alt??[]).filter(run=>sameRun(run,sat)&&run.day>sat.day).reduce((best,run)=>best&&best.day>=run.day?best:run,null):null;if(ahead)h.run=ahead;
  const run=seatOf(h,here),over=h.over.filter(at=>!here.season.runsOver.includes(at)&&fits(here.season.runsOver,at));
  if(run!==undefined)next.run=run;
  else if(h.run&&here.season.run&&!sameRun(here.season.run,h.run))h.run=null;   // 고른 기록에 다른 판이 있으면 그 판이 이긴다. 든 판은 놓아, 그 판이 다른 곳에서 끝난 뒤에 되살아나지 않게 한다
  if(h.run&&(overOf(here.season.runsOver,h.run,ep=>here.doneAt[ep]??h.done[ep])||here.season.runsDropped.includes(h.run.at)||droppedOf(h.who).includes(h.run.at)))h.run=null;   // 끝났거나 놓은 판은 든 것에서도 놓는다
  const dropped=h.dropped.filter(at=>!here.season.runsDropped.includes(at)&&fits(here.season.runsDropped,at));if(dropped.length)next.runsDropped=dropped;
  h.dropped=h.dropped.filter(at=>fits(here.season.runsDropped,at));
  h.over=h.over.filter(at=>fits(here.season.runsOver,at));
  if(over.length)next.runsOver=over;
  write();
 }
 // 고른 기록 글에 든 것을 채운 글. 그 글을 메모리 위의 생활 기록(계정 꼴)으로 열어 fill을 그대로 돌리므로 진도 모듈의 쓰기 규칙이 같다. 채운 것이 없으면 받은 글 그대로다.
 // 3화부터의 처음 마친 때는 고르기가 정한 값(expect.done, 되살릴 본 사실이 있으면 그것)으로 적는다.
 // 채우다 막혀도 그때까지 채운 글을 낸다(남은 것은 든 것에 있어 기록을 다시 세운 뒤 채운다). 다만 고르지 않은 쪽에 있던 지원서나 1화 마침이 그 글에 없으면
 // 그 글로 덮는 쓰기가 그것을 지우므로 던져서 고르기를 멈춘다.
 const apart=(a,b)=>{const mine=a&&joinIn(a.record).door,theirs=b&&joinIn(b.record).door;return !!mine&&!!theirs&&mine!==theirs;};   // 서로 다른 문으로 합격한 두 기록인가
 function fillText(h,text,other=null,otherFrom='here',expect={}){
  const memory=new Map(typeof text==='string'?[[LIFE_PROGRESS_KEY,text]]:[]);
  const storage={getItem:key=>memory.get(key)??null,setItem(key,value){memory.set(key,String(value));},removeItem(key){memory.delete(key);}};
  const progress=createLifeProgress({storage,owner:h.who,mode:'account',now});
  const before=memory.get(LIFE_PROGRESS_KEY);
  try{fill(h,{progress:()=>progress,store:createSeason1Store({progress:()=>progress}),guard(){},done:expect.done,five:expect.five});}catch(error){if(error?.code==='ACCOUNT_CHANGED')throw error;console.warn('Season 1 fold stopped',error?.message);}   // 그새 계정이 바뀌었으면 고르지 않는다
  const after=memory.get(LIFE_PROGRESS_KEY),result=after===before?text:after??null;
  let made=null,was=null;try{made=lookAt(JSON.parse(result));}catch{}try{was=lookAt(JSON.parse(text));}catch{}
  // 고른 쪽에 지원서가 없었으면 고르지 않은 쪽에 적혀 있던 지원서가 바뀌지 않고 남아야 한다. 든 것에 그보다 앞서는 지원서가 있을 때만 그것이다.
  const theirs=other?.application?{...other.application,from:otherFrom,stored:true}:null,want=theirs&&!was?.application?(rank(h.application)>rank(theirs)?h.application:theirs):null;
  // 학생증, 1화 마침, 첫 오디션, 화마다 연 때와 마친 때도 같다. 고르지 않은 쪽에 있고 고른 쪽에 없던 것이 합친 글에 없으면 그 글로 덮는 쓰기가 그것을 지운다.
  const missing=(key,ep=null)=>{const at=view=>ep?view?.[key]?.[ep]:view?.[key];return at(other)!=null&&at(was)==null&&at(made)==null;};
  // 5화의 합격, 방 초대, 방 첫 대화, 멤버 색도 같다(든 것에서 채웠어야 한다). 다만 두 쪽이 서로 다른 문으로 합격했으면 학생이 고른 문이나 이미 마친 문의 한 벌이 남는다(배우 문에는 멤버 색이 없다)
  const joinedOf=view=>{if(!view)return [];const s=진도칸읽기(view.record);return [s.door,s.roomInvite,s.roomScenes[ROOM5.방장면.id]??null,s.memberColor];};
  const joinLost=!!other&&!apart(was,other)&&!apart(made,other)&&joinedOf(other).some((value,index)=>value!=null&&joinedOf(was)[index]==null&&joinedOf(made)[index]==null);
  // 6화부터의 방도 같다. 그 화를 열 수 있는 글인데 다른 쪽에 있던 방이 빠졌으면 던진다
  const nightsOf=view=>view?nightsIn(view.record):perNight(()=>null),nightLost=!!other&&!!made&&NIGHT_EPS.some(ep=>nightsOf(other)[ep]!==null&&nightsOf(was)[ep]===null&&nightsOf(made)[ep]===null&&화열수있나(made.record,ep).ok);
  const lost=other&&(['ep1At','first'].some(key=>missing(key))||EPS.some(ep=>missing('opened',ep)||missing('doneAt',ep))||joinLost||nightLost);
  if(other&&((want&&!sameApplication(made?.application,want))||lost||(other.card&&!was?.card&&!made?.card)))throw foldFailed();
  // 남길 판의 자리, 끝낸 판, 놓은 판도 합친 글에 있어야 한다(자리 쓰기가 크기 제한 등으로 막혀 판이 빠진 글로 계정을 덮지 않게)
  const season=made?.season;
  if(expect.run&&made?.run?.at!==expect.run.at&&!(season?.runsOver.includes(expect.run.at)))throw foldFailed();
  if(h.over.some(at=>fits(was?.season.runsOver??[],at)&&!season?.runsOver.includes(at))||h.dropped.some(at=>fits(was?.season.runsDropped??[],at)&&!season?.runsDropped.includes(at)))throw foldFailed();
  // 3화부터의 처음 마친 때는 고르기가 정한 값(되살릴 본 사실이 있으면 그것)이 합친 글에 있어야 한다. 다른 마친 때가 남았거나 그 화를 열 수 있는 글인데 빠졌으면
  // 그 글로 덮는 쓰기가 계정의 처음 마친 때를 바꾸므로 던진다(그 화를 열 수 없는 글에는 적을 수 없으니 든 것에 남겨 다음에 적는다)
  if(expect.done)for(const ep of LATER){
   const goal=ep===JOIN_EP?made&&expect.five(joinIn(made.record).door):expect.done[ep],want=(made&&restoreFor(h.who,made,{...expect.done,[ep]:goal}).done[ep])??goal??null,got=made?.doneAt[ep]??null;
   const writable=!!made&&화열수있나(made.record,ep).ok&&(ep!==JOIN_EP||오화다음(made.record)==='마침');   // 5화 마침은 합격부터 멤버 색까지 있는 글에만 적는다(fill)
   if(time(want)&&got!==want&&(got!==null||!made||writable))throw foldFailed();
  }
  return result;
 }
 // 적어 본다. 적혔으면 null, 막혔으면 까닭 이름이다. 막히면 든 것을 이 기기에 적어 둔다. 계정이 바뀌었으면 던진다.
 function attempt(h){
  take(h);
  try{fill(h);forget(h);return null;}
  catch(error){
   if(owner()!==h.who)throw changed();
   if(!error?.code)console.warn('Season 1 save failed',error?.message);
   keep(h);return reasonOf(error);
  }
 }
 // 처음 낸 지원서를 한 번 센다. 남은 기록에 다른 지원서가 있으면 세지 않고 잊는다. 이름, 팀, 부르는 말은 싣지 않는다.
 function count(saved){
  if(!submitted||submitted.counted||submitted.who!==owner()||!saved)return;
  if(!sameApplication(saved,submitted.application)){submitted=null;return;}
  submitted.counted=true;tell(send,'world_apply_submit');
 }
 // 다음 기회: 본 것은 놓고 못 적은 것을 다시 적는다. 서버가 확인해 준 기록은 부르는 쪽(settle, recheck)이 먼저 본다.
 function resume(h){
  release(h);const why=attempt(h);
  if(why===null&&!saving)count(seen()?.application);
  return why;
 }

 /* ── 맞추기 ── */
 const stay=who=>{if(owner()!==who)throw changed();};
 const timer=()=>Promise.resolve(wait(WAIT_MS)).then(()=>true);
 // 기다린 일이 끝났으면 거짓, 먼저 시간이 다 됐으면 참이다. 늦게 온 실패도 여기서 받아 둔다.
 const late=(work,limit)=>Promise.race([Promise.resolve(work).then(()=>false,()=>false),limit]);
 // 기록을 세우는 중이면 기다리고, 통로가 멎었거나 계정 기록을 열지 못해 이 기기 기록으로 떨어져 있으면 계정 기록을 다시 연다(떨어진 기록에 적은 값은 계정에 닿지 않는다).
 async function ready(who,limit){
  const built=async()=>{for(let turn=0;life.loading&&turn<5;turn++)if(await late(life.ready,limit))return false;stay(who);return true;};
  const standing=()=>!life.loading&&alive(life.port)&&!!life.progress;
  if(!await built())return false;
  if(standing())return true;
  if(await late(life.reload(),limit)||!await built())return false;      // 다시 여는 사이 셸이 한 번 더 세우면 그것까지 기다린다
  return standing();
 }
 async function align(who,limit){
  for(let turn=0;turn<3;turn++){
   if(!await ready(who,limit))return;
   const port=life.port;let answered=false;
   if(await late(port.retry().then(()=>{answered=true;}),limit))return;
   stay(who);
   if(life.port!==port)continue;                                        // 그사이 기록이 다시 섰다
   const status=statusOf(port);
   if(!answered||!status||status.rejected||status.phase==='conflict')return;   // 끊김, 갈림, 받지 않음: 지금 기록을 그대로 둔다
   if(status.pending)continue;                                          // 다른 창의 쓰기가 또 들어왔다
   let behind=false;try{const server=port.peek();behind=server!==null&&!sameRecord(server,life.progress.savedText());}catch{}
   if(!behind)return;
   if(tell(()=>life.remount(life.epoch))!==false){tell(rebuilt);return;}        // 거짓이면 그사이 기록이 다시 섰다. 새로 선 기록을 기다렸다 처음부터 다시 본다
  }
 }

 /* ── 저장한 뒤 ── */
 // goal.ep는 그 판의 화다. 그 화를 연 때가 있어야 하고, 마침이면 그 화의 마친 때가 있어야 한다.
 // 끝낸 판은 기록의 끝낸 판 목록에 있다. 목록이 그 판보다 늦게 시작한 판 마흔 개로 차 들 수 없으면, 자리에 그 판이 없는 것으로 본다.
 const ended=(now,start)=>now.season.runsOver.includes(start)||(!fits(now.season.runsOver,start)&&now.season.run?.at!==start);
 const meets=(now,goal)=>now.ep1&&now.opened[goal.ep]!==null&&(!goal.application||sameApplication(now.application,goal.application))
  &&(!goal.first||now.first!==null)&&(!goal.done||now.doneAt[goal.ep]!==null)&&(goal.over===undefined||ended(now,goal.over));
 // 장의 결과 표. 위에서부터 보아 처음 맞는 하나다.
 function judge(goal){
  const server=confirmed(),state=readState(),here=seen();
  if(server&&meets(server,goal))return 'account';
  if(state==='conflict'||(server?.application&&goal.application&&!sameApplication(server.application,goal.application)))return 'choose';
  if(state!=='ready'||!here||!meets(here,goal))return 'failed';
  return 'device';
 }
 // 지원서와 화 마침이 함께 쓰는 길: 적고, 맞추고, 막혔거나 다시 선 기록에 빈 것을 마저 적고, 표대로 답한다.
 async function deliver(h,goalOf,shown){
  saving++;
  try{
   const limit=timer(),who=h.who;
   attempt(h);
   await align(who,limit);stay(who);
   const before=version(),why=attempt(h);
   if(why===null&&version()!==before){await align(who,limit);stay(who);}
   const goal=goalOf(),result=judge(goal);release(h);
   if(result==='account'||result==='device')count(goal.application);
   noteNow(who);   // 계정이 이 기기가 처음 마친 때를 확인했으면 여기서 센다. 이 기기에 저장함이면 다음에 볼 때(상태 알림, 다시 맞추기, 여는 자리) 센다
   // 고를 것이 없다(다른 창에서 이미 골랐거나, 다른 기기에서 낸 지원서가 먼저 있다). 지금 기록의 내 길을 연다.
   if(result==='choose'&&shown()&&tell(choose)!==true){count(seen()?.application);tell(toRoad);}
   return {result,...(result==='failed'?{reason:why??'저장못함'}:{})};
  }finally{saving--;}
 }

 /* ── 말한 줄 셈 ── 쉬었다 와도 앞 장면의 팬이 빠지지 않게 하던 판의 시작 때와 함께 이 기기에 둔다. 다른 판이면 비우고 새로 센다. 못 적어도 이야기는 막지 않는다.
    화마다 칸을 나눈다. 3화를 하던 중에 끝낸 2화를 다시 해도(그 판은 그 창에서만 든다) 3화의 셈이 남는다. 2화의 칸은 앞 판과 같은 열쇠라 이 기기에 남은 셈을 그대로 읽는다. */
 const tallies=new Map();   // 화마다 {who, at, said}
 const saidKey=(who,ep)=>`${SAID_KEY}:${encodeURIComponent(who)}${ep===FIRST_EP?'':`:${ep}`}`;   // 계정마다 따로 둔다. 같은 기기의 다른 계정이 다른 판을 해도 덮이지 않는다
 const spoken=value=>Number.isSafeInteger(value)&&value>0?value:0;
 // 읽을 때마다 이 기기의 셈을 다시 읽어 장면마다 큰 쪽을 둔다. 같은 기기의 다른 창이 같은 판을 이어 하며 센 줄도 빠지지 않는다.
 function tallyOf(who,ep,at,scenes){
  let tally=tallies.get(ep);
  if(!(tally?.who===who&&tally.at===at))tallies.set(ep,tally={who,at,said:{}});
  let saved=null;try{saved=JSON.parse(device?.getItem(saidKey(who,ep))||'null');}catch{}
  if(object(saved)&&saved.at===at&&object(saved.said))for(let scene=1;scene<scenes;scene++){const lines=spoken(saved.said[scene]);if(lines>(tally.said[scene]??0))tally.said[scene]=lines;}
  return tally;
 }
 function say(who,ep,at,scene,lines,scenes){
  const now=tallyOf(who,ep,at,scenes);if(spoken(lines)<=(now.said[scene]??0))return;
  now.said[scene]=spoken(lines);try{device?.setItem(saidKey(who,ep),JSON.stringify({at:now.at,said:now.said}));}catch{}
 }

 /* ── 재생기의 통로 ── 화마다 하나씩 낸다(기본은 2화). 만든 때의 주인에게 묶인다. 같은 계정의 새 로그인에는 그대로 이어 적는다.
    3화의 통로에는 지원서(apply)가 없다. open이 답하는 지원서는 2화에서 낸 것이고, 3화의 꿈은 2화 첫 오디션의 꿈(없으면 지금 꿈)이다(3화 장 「정해진 결정과 어긋나는 곳」 2번). */
 function story(ep=FIRST_EP){
  if(!KNOWN.has(ep))throw new TypeError(`시즌 1 통로가 모르는 화예요: ${ep}`);
  const shape=EPISODES[ep],opens=ep===FIRST_EP?OPENS:OPENS_LATER,who=owner(),ticket=latest={};let playing=null,apart=false;finished=null;   // apart: 자리를 덮지 않고 이 창에서만 든 다시 하는 판
  const check=()=>stay(who),shown=()=>latest===ticket;
  const advance=(h,day)=>{if(playing&&playing.day<day){playing={...playing,day};if(!apart)h.run=playing;}};
  const doors={
   async open(){
    check();finished=null;
    if(who===null||who==='guest')return {ok:false,reason:'읽지못함'};
    await align(who,timer());check();
    const h=hold(who),no=why=>({ok:false,reason:opens.has(why)?why:ep!==FIRST_EP&&why==='1화안마침'?'앞화안마침':'저장못함'});
    try{
     let why=blocked();if(why)return no(why);
     take(h);release(h);remember(h);
     const before=mine(),at=now(),was=runOf(before,ep);
     if(h.ep1===null)return no(화열수있나(before.record,ep).까닭);
     // 끝냈지만 마침을 적지 못해 자리에 남은 판은 마지막 장면부터 다시 연다(그 자리에 머물고, 닫았다 열면 마지막 장면부터). 적지 못한 마침도 함께 놓아
     // 마친 때만 적히고 같은 판이 다시 열리는 일이 없게 한다. 다시 끝낼 때 새로 정한 마친 때로 함께 적고, 놓은 마친 때의 셈 표시도 거둬 새로 한다.
     if(was&&overOf(h.over,was,ep=>h.done[ep]??before.doneAt[ep])){h.over=h.over.filter(start=>start!==was.at);if(before.doneAt[ep]===null){unmark(who,ep,h.done[ep]);h.done={...h.done,[ep]:null};}}
     // 3화부터는 앞 화를 마친 기록에서만 연다. 앞 화의 마침을 들고만 있으면(적지 못한 채 닫았다) 그것을 먼저 적고 다시 본다.
     // 열지 못하면 아무것도 적지 않고, 처음 연 때를 들지도 않는다
     if(ep!==FIRST_EP){
      const prev=EPS[EPS.indexOf(ep)-1];let gate=화열수있나(before.record,ep);
      if(!gate.ok&&h.done[prev]!==null&&before.doneAt[prev]===null){why=attempt(h);if(why)return no(why);gate=화열수있나(mine().record,ep);}
      if(!gate.ok)return no(gate.까닭);
     }
     h.opened={...h.opened,[ep]:h.opened[ep]??at};
     why=attempt(h);if(why)return no(why);                               // 1화 마침, 화열기, 앞서 못 적은 것
     const saved=mine(),{door}=진도칸읽기(saved.record),own=runOf(saved,ep),run=own??{ep,day:1,dream:(shape.firstDream?saved.first?.dream:door)??saved.record.dream??'idol',again:saved.doneAt[ep]!==null,at};
     // 이미 마친 화를 다시 하는 새 판은, 자리에 아직 마치지 않은 다른 화의 판이 있으면 그 자리를 덮지 않고 이 창에서만 든다.
     // 3화를 하던 중에 2화를 다시 해도 3화의 이어 하기가 남는다. 다시 하던 판은 닫으면 다음에 처음부터다.
     apart=!own&&run.again&&!!saved.run&&saved.doneAt[saved.run.ep]===null;
     if(!apart){seat({run});h.run=run;}
     playing=run;
     if(!saving)count(saved.application);noteNow(who);   // 맞추며 계정이 이 기기가 처음 마친 때를 확인했으면 여기서 센다(다시 하던 판 도중 닫아도 빠지지 않는다)
     const {record,application,doneAt}=saved;
     // door는 5화 합격으로 적힌 문('idol'|'actor', 그 전에는 null)이다. 재생기는 합격 뒤 학생 칸과 꿈 갈래를 이것으로 고른다(계약 3절)
     // 4화와 5화는 지금 꿈으로 흐른다(계약 2절). 하던 판을 닫고 꿈을 바꿨으면 이어 할 때 바꾼 꿈으로 답한다. 2화와 3화는 판을 시작할 때의 꿈 그대로다
     const dream=NOW_DREAM.has(ep)?door??record.dream??run.dream:run.dream;
     // road는 8화를 마친 기록에만 있다. 재생기 끝 단추가 돌아갈 화면의 이름을 부른다(그 전의 이름은 door로 안다)
     return {ok:true,run:{scene:run.day,dream,again:run.again},student:{name:record.name,nameEn:record.nameEn,from:record.from},call:application?.call??record.call,application,door,done:doneAt[ep]!==null,
      ...(OWN_EPS.has(ep)?{ownLine:진도칸읽기(record).ownLine}:{}),...(ep===EPS.at(-1)?{memberColor:진도칸읽기(record).memberColor}:{}),...(내길이름(record)==='내 일정'?{road:'내 일정'}:{})};
    }catch(error){
     check();if(!error?.code)console.warn('Season 1 open failed',error?.message);
     return no(reasonOf(error));
    }
   },
   async sceneEnd({scene,dream=null,said=0}={}){
    check();
    if(!playing||!Number.isSafeInteger(scene)||scene<1||scene>=shape.scenes)return {ok:false};
    const h=hold(who),past=playing.day>scene;
    remember(h);say(who,ep,playing.at,scene,said,shape.scenes);
    if(scene===shape.audition)h.first??={dream:DREAMS.has(dream)?dream:playing.dream,at:now()};
    advance(h,scene+1);
    if(life.loading)await late(life.ready,timer());
    check();return {ok:attempt(h)===null||past};
   },
  };
  const apply={
   async apply({call='',picked=null}={}){
    check();
    if(!playing)return {result:'failed',reason:'저장못함'};
    const chosen=지원서내기({scenes:[{id:'s1e01.wrap',at:0}]},{call,picked});   // 낼 수 있는 고름인지와 세 값은 모듈이 정한다
    if(!chosen.ok)return {result:'failed',reason:chosen.까닭};
    const h=hold(who);remember(h);
    // 이미 낸 지원서가 있으면 그것이 남는다. 이 창의 기록에 있거나, 고르지 않은 쪽 기록(계정이나 이 기기의 보낼 목록)에 적혀 있어 들고 있는 것이다
    const before=seen()?.application??(rank(h.application)>0?h.application:null),application=before?{call:before.call,team:before.team,addr:before.addr}:chosen.값;
    if(!before)h.application={...application,from:'here',counted:false,stored:false};
    advance(h,shape.apply+1);
    const answer=await deliver(h,()=>({ep,application}),shown);
    return answer.result==='account'||answer.result==='device'?{...answer,application:seen()?.application??application}:answer;
   },
  };
  // 5화 통로에만 있는 문 넷(장 261219-LIFE-seoul-drama-ep4-5-play 「통로와 저장」, 계약 3절). 진도 기록의 5화 차례(합격, 방초대, 방첫대화, 멤버색)를
  // 이 창의 기록에 적기로 바로 적는다. 서버까지 확인하고 말하는 것은 화 마침 하나라 맞추기를 기다리지 않는다(적은 값은 보낼 목록으로 계정에 간다).
  // 모두 같은 값을 다시 부르면 적힌 그대로 되고(진도 기록의 빈 patch), 막히면 {ok:false, reason}이다(reason은 진도 기록의 까닭 이름이나 저장충돌, 저장못함,
  // 기록을 읽는 중이면 불러오는중, 고를것있음, 읽지못함). 사건(방초대, 방첫대화)은 화열기처럼 기록의 보낼사건에 함께 저장된다.
  // args는 쓰기 함수의 기록 뒤 인자를 돌려주는 함수다(기록을 읽다 던져도 같은 자리에서 받는다).
  const join=(work,args)=>{
   check();
   if(!playing)return {ok:false,reason:'저장못함'};
   try{
    const why=blocked();if(why)return {ok:false,reason:why};
    const result=적기(live.store,work,...args());
    if(result.ok)remember(hold(who));   // 끊긴 채 적은 것을 옛 창이 덮어도 이 창이 다시 맞출 때 되살린다
    return result.ok?{ok:true,record:result.기록}:{ok:false,reason:result.까닭};
   }catch(error){check();if(!error?.code)console.warn('Season 1 join failed',error?.message);return {ok:false,reason:reasonOf(error)};}
  };
  const joinDoors={
   // 합격 전화. 첫판은 2화 첫 오디션의 꿈이고 없으면 지금 꿈이다(장 「정해진 결정과 어긋나는 곳」 2번). 1급 합격 기록이 있으면 모듈이 그것을 쓴다.
   async pass(){
    const result=join(합격,()=>{const saved=mine(),first=saved.first?.dream;return [{첫판:DREAMS.has(first)?first:DREAMS.has(saved.record.dream)?saved.record.dream:'idol'}];});
    return result.ok?{ok:true,door:진도칸읽기(result.record).door,bridge:합격다리(result.record)}:result;
   },
   async roomInvite(){const result=join(방초대열기,()=>[{때:now()}]);return result.ok?{ok:true}:result;},
   async memberColor(id){const result=join(멤버색고르기,()=>[id]);return result.ok?{ok:true}:result;},
  };
  // 방 장면이 있는 화(5화, 6화)의 문. 방 장면을 마칠 때 부른다. 학생 줄의 값은 통로가 기록의 학생 칸(door, addr)으로 대본에서 펼친 모범 대사다. 재생기가 넘긴 model은 쓰지 않는다
  // (받아 적은 답이나 다른 칸의 글이 방 목록에 들어가지 않게, 장 「한계 잣대」 1번).
  const roomDoor={
   async roomDone(_answer={}){
    const result=join(방장면마침,()=>[ROOMS[ep],{모범대사:line=>roomModel(line,진도칸읽기(live.store.읽기())),때:now()}]);
    return result.ok?{ok:true}:result;
   },
  };
  // 5화부터의 문: 고친 대사의 줄 id 하나를 적는다(장 261220 「고친 대사 칸」). 잃어도 다시 물을 수 있는 값이라 든 것에 넣지 않고, 막히면 까닭만 답한다(재생기는 이야기를 이어 간다)
  const ownDoor={async ownLine(id){const result=join(고친대사고르기,()=>[id]);return result.ok?{ok:true}:result;}};
  const NEED={합격:'합격없음',방초대:'초대없음',방첫대화:'첫대화없음',멤버색:'멤버색없음'};
  const rest={
   async finish({t2=false,tr=false}={}){
    check();
    if(!playing)return {result:'failed',reason:'저장못함'};
    // 5화는 합격부터 멤버 색까지 적힌 뒤에만 마친다(진도 기록의 5화 차례). 모자라면 마친 때를 정하지도 들지도 않고 그 까닭으로 답한다
    if(ep===JOIN_EP){let next=null;try{next=오화다음(mine().record);}catch{/* 읽지 못하면 아래 저장이 까닭을 낸다 */}if(NEED[next])return {result:'failed',reason:NEED[next]};}
    const h=hold(who),{at}=playing;
    const n=Object.values(tallyOf(who,ep,at,shape.scenes).said).reduce((sum,lines)=>sum+lines,0);
    finished={who,ep,at,lines:{n:Math.min(n,SAID_MAX),t2:t2===true,tr:tr===true}};
    remember(h);
    // 처음 마치는 판이면 이 창이 마친 때를 정하고 이 기기의 셈 표시에 남긴다(셈 전 표시가 있으면 후보로 더하고, 후보의 때가 계정에 먼저 닿은 것을 볼 때 센다). 다시 마친 판은 기록의 앞 때가 들려 있어 그대로 두고 표시를 만들지 않는다
    if(h.done[ep]===null){h.done={...h.done,[ep]:now()};markFirst(who,ep,h.done[ep]);}
    // 이 판의 시작 때는 끝낸 판 목록이 이보다 늦게 시작한 판 마흔 개로 차 있어도 든 것에 남겨, 적을 때 자리를 비운다(목록에는 들지 못한다)
    h.run=null;h.over=[at,...h.over.filter(start=>start!==at)];
    return deliver(h,()=>(shape.apply?{ep,application:seen()?.application??h.application,first:true,done:true,over:at}:{ep,done:true,over:at}),shown);
   },
   road(){check();tell(leave);},
  };
  return Object.freeze({version:1,ep,...doors,...(shape.apply?apply:{}),...(ep===JOIN_EP?joinDoors:{}),...(ROOMS[ep]?roomDoor:{}),...(OWN_EPS.has(ep)?ownDoor:{}),...rest});
 }

 /* ── 부모 창이 부르는 것 ── */
 // 내 길의 화 칸. 손님에게는 2화부터 로그인이 필요하다. 3화 칸은 손님에게 지금처럼 「곧 열려요」라서, 계정의 잠김과 가르게 까닭에 손님을 적는다.
 function cell({keep=false,ep=FIRST_EP,road=false}={}){
  if(!KNOWN.has(ep)||!isOpen(ep))return null;
  const value=(state,scene=null,reason=null)=>({state,scene,reason});
  if(owner()==='guest')return ep===FIRST_EP?value(guest?.done()?'login':'locked'):value('locked',null,'손님');
  const why=blocked(),now=why?null:seen();
  if(!now)return value('wait',null,why??'읽지못함');
  if(!화열수있나(now.record,ep).ok)return value('locked');
  if(keep)return value('saved');
  const run=runOf(now,ep);
  if(run)return {...value('continue',run.day),...(road&&now.doneAt[ep]!==null?{again:true}:{})};   // 내 길에는 이미 마친 화를 다시 하는 중인지도 알린다(지난 장면을 다시 잠그지 않게)
  return value(now.doneAt[ep]===null?'start':'done');
 }
 return Object.freeze({
  cell,story,
  begin(){gathered=null;},
  gather(patch){const who=owner();if(who&&who!=='guest'&&object(patch))Object.assign(collect(who).patch,JSON.parse(JSON.stringify(patch)));},
  ep1Done(){
   const who=owner();
   if(who==='guest'){guest?.mark();return;}
   if(!who)return;
   const h=hold(who);h.ep1??=seen()?.ep1At??now();h.made=collect(who);
   try{attempt(h);}catch{/* 그새 계정이 바뀌었다. 든 것은 새 계정에 쓰이지 않는다 */}
  },
  // 고르기 창에서 고른 쪽을 이 계정의 기록으로 정한다. 시즌 1의 사실(1화 마침, 학생증, 지원서, 첫 오디션, 화마다 연 때와 마친 때, 하던 판)은 고르지 않은 쪽에만 있어도 잃지 않는다:
  // 통로가 서버 기록을 새로 받은 뒤 아무것도 적거나 지우기 전에 고른 글과 고르지 않은 쪽 글을 넘기면(combine), 고르지 않은 쪽의 사실과 든 것을 고른 글에 채운 글 한 벌을 돌려준다.
  // 통로는 고른 값 대신 그 글을 한 번에 적으므로, 고르는 사이 창을 닫아도 그 쓰기는 보낼 목록에 남고 다른 기기가 그사이 계정을 바꿨으면 다시 고르게 된다.
  // 하던 판은 하나만 남는다(아직 마치지 않은 화의 판이 이미 마친 화를 다시 하던 판보다 앞서고, 그다음은 고른 기록의 열린 판, 든 판, 고르지 않은 쪽의 판 차례). 남지 않은 열린 판은 모두 이 기기의 놓은 판으로 적어,
  // 이 기기의 어느 창도 다시 들지 않는다. 고른 뒤 다른 곳에서 남은 판을 끝내도 놓은 판이 되살아나지 않는다.
  // 「이 기기」를 고르면 고르지 않은 쪽은 계정에 저장돼 있던 기록이다.
  async resolve(choice,{all=false}={}){
   const who=owner(),from=choice==='local'?'server':'here';
   const read=text=>{if(typeof text!=='string')return null;try{return lookAt(JSON.parse(text));}catch{return null;}};   // 읽지 못하는 기록에서는 들 것이 없다
   let decided=null,applied=false;
   const combine=(chosenText,otherText)=>{
    if(!who||who==='guest'||owner()!==who)return chosenText;
    // 든 것의 사본으로 셈한다. 고른 값이 보낼 목록에 적히지 못하면 든 것은 그대로 남아 반대쪽을 골라도 쓰인다.
    // 보내지 못한 앞 고르기가 있으면(통로가 아직 그 쓰기를 든다) 그 고르기 앞의 든 것에서 다시 셈하고 그 고르기가 이 기기에 놓은 판도 거둔다(마지막 고름만 남는다)
    const prev=pendingDecision?.who===who&&life.port?.choosing?.()?pendingDecision:null;if(prev)undrop(who,prev.dropped);
    const base=prev?prev.before:hold(who),before=copyOf(base);
    const h=copyOf(base),other=read(otherText),chosen=read(chosenText),withdrawn=new Set(prev?.accountDropped??[]);h.withdrawn=withdrawn;
    h.over=readOver([...h.over,...(chosen?.season.runsOver??[]),...(other?.season.runsOver??[])]);h.dropped=readOver([...h.dropped,...(chosen?.season.runsDropped??[]),...(other?.season.runsDropped??[])].filter(at=>!withdrawn.has(at)));
    for(const key of keptKeys(who)){let text=null;try{text=device.getItem(key);}catch{}const facts=typeof text==='string'?factsIn(who,text):null;if(facts){h.over=readOver([...h.over,...facts.over]);h.dropped=readOver([...h.dropped,...(facts.dropped??[])]);}}   // 이 기기 칸들의 끝낸 판과 놓은 판도 먼저 더한다
    const doneOf=ep=>[chosen?.doneAt[ep],other?.doneAt[ep],h.done[ep]].find(time)??null;   // 고른 쪽, 다른 쪽, 든 것 가운데 아는 마친 때
    if(h.run&&(overOf(h.over,h.run,doneOf)||h.dropped.includes(h.run.at)||droppedOf(who).includes(h.run.at)))h.run=null;
    take(h);if(other)remember(h,other,from);if(chosen)part(h,chosen);   // 고른 기록의 문과 다른 문의 합류 기록과 5화 마침은 놓는다(그쪽만 마쳤으면 둔다)
    // 끝냈거나 이 기기에서 앞서 놓은 판은 열린 판으로 치지 않는다(고른 쪽과 든 것의 끝낸 판, 놓은 판 목록을 모두 본다).
    // 남길 판은 여는 자리의 규칙과 같이 아직 마치지 않은 화의 판이 이미 마친 화를 다시 하던 판보다 앞서고, 그다음은 고른 기록의 판, 든 판, 고르지 않은 쪽의 판 차례다.
    const over=[...(chosen?.season.runsOver??[]),...h.over],stop=new Set([...h.dropped,...droppedOf(who)]),dropped=[];
    const doneEp=ep=>doneOf(ep)!==null;
    const runs=[chosen?.run,h.run,other?.run].map(run=>run&&!overOf(over,run,doneOf)&&!stop.has(run.at)?run:null),kept=runs.find(run=>run&&!doneEp(run.ep))??runs.find(Boolean)??null;
    for(const run of runs)if(run&&run.at!==kept.at&&!dropped.includes(run.at))dropped.push(run.at);
    // 「이 기기」를 고를 때 계정 쪽의 판을 놓거나, 고른 기록의 자리에 있던 판을 놓으면 그 판은 다른 기기에도 있을 수 있어 고른 글에 함께 적는다
    // (남길 판을 그 자리에 앉히므로 이 고르기는 어차피 계정 기록을 바꾼다). 남길 판은 적지 않는다.
    const accountDropped=[...new Set([choice==='local'?runs[2]:null,runs[0]].filter(run=>run&&run.at!==kept?.at).map(run=>run.at))];
    if(accountDropped.length)h.dropped=readOver([...accountDropped,...h.dropped]);
    // 남은 판의 자리는 같은 판(화와 시작 때가 같은) 후보 가운데 가장 나아간 장면이다. 고른 기록의 자리보다 나아간 것이 없으면 그 자리는 그대로 두고, 다른 쪽 판이 남으면 그 판을 적는다.
    const far=kept?[...runs,...(h.alt??[])].filter(run=>sameRun(run,kept)).reduce((best,run)=>run.day>best.day?run:best):null;
    h.run=!kept?null:kept===runs[0]?(far.day>kept.day?far:null):far;
    // 계정 쪽 기록(「이 기기」면 고르지 않은 쪽, 「계정」이면 고른 쪽)은 서버가 준 기록이라 본 사실로 남기고 셈 표시와 견준다(후보에 있으면 세고 없으면 버린다).
    // 3화부터의 처음 마친 때는 계정 쪽 기록에 있으면 그 값이 남는다(「이 기기」를 골라도 같다). 없으면 든 것과 고른 글 가운데 이른 값을 적고, 그 쓰기가 계정에 처음 닿는 마침이다.
    // 계정 쪽 기록이나 본 사실에 마친 때가 있는 화는 그 값이 정본이다. 든 것(이 고르기 앞의 것도)이 다른 마친 때를 들고 있으면 이 기기에서 진 값이라 정본으로 바꿔 둔다.
    // 그대로 두면 고른 쓰기가 닿기 전에 옛 창이 3화를 지운 뒤 다시 고르거나 채울 때 그 값을 적는다
    const account=choice==='local'?other:chosen;note(who,account);
    // 5화의 마친 때는 그것을 적은 문과 짝이다: 계정이 마쳤으면 계정의 문, 아니면 본 사실의 문. 같은 문으로 합격한 것끼리만 바꿔 둔다
    const facts=seenOf(who),fixed=facts.done,door=account?.doneAt[JOIN_EP]?joinIn(account.record).door:facts.join.door;
    const ties=(one,ep)=>ep!==JOIN_EP||!one.join?.door||!door||one.join.door===door;
    for(const ep of LATER){const at=account?.doneAt[ep]??fixed[ep];if(!time(at))continue;if(time(h.done[ep])&&ties(h,ep))h.done={...h.done,[ep]:at};if(time(before.done[ep])&&ties(before,ep))before.done={...before.done,[ep]:at};}
    const done=perEp(ep=>LATER.includes(ep)&&ep!==JOIN_EP?account?.doneAt[ep]??earliest(h.done[ep],chosen?.doneAt[ep]):null);
    // 5화를 마친 때는 남는 문이 정해진 뒤 그 문의 것으로 고른다: 계정 쪽 기록, 든 것과 고른 글 가운데 이른 값 차례
    const five=end=>{const of=view=>view&&end&&joinIn(view.record).door===end?view.doneAt[JOIN_EP]:null;return of(account)??earliest(h.join?.door&&h.join.door!==end?null:h.done[JOIN_EP],of(chosen));};
    const text=fillText(h,chosenText,other,from,{run:kept,done,five});decided={h,dropped,before,accountDropped};
    return text;
   };
   // 고른 값이 보낼 목록에 적힌 바로 그때(같은 순간이라 창을 닫아도 둘이 함께 남는다) 셈한 것을 이 창이 든 것으로 삼아 이 기기에 다시 적고, 놓은 판을 이 기기에 적는다.
   const stored=()=>{
    applied=true;
    if(!decided||owner()!==who)return;
    const h=Object.assign(hold(who),decided.h);if(empty(h))forget(h);else keep(h);
    pendingDecision={who,before:decided.before,dropped:decided.dropped,accountDropped:decided.accountDropped};
    if(decided.dropped.length)drop(who,decided.dropped);
   };
   // 고른 값이 보낼 목록에 적힌 뒤에 난 오류(보내기 끊김, 새 갈림)에는 applied를 단다. 고른 것은 이미 이 기기의 기록이라 셸은 그때도 기록을 다시 세운다.
   try{return await life.port.resolve(choice,{combine,stored,all});}
   catch(error){if(applied&&error&&typeof error==='object')try{error.applied=true;}catch{/* 얼린 오류는 그대로 던진다 */}throw error;}
  },
  // 셸이 생활 기록 통로의 상태가 바뀔 때마다 부른다(app-shell onStatus). 서버가 확인해 준 기록을 본다(note): 셈 표시와 견주고 본 사실을 남긴다.
  // 보낼 목록이 8초를 넘겨 닿았거나 같은 기기의 다른 창이 올렸어도, 다시 맞추거나 열지 않고 그 답이 온 자리에서 세고, 곧바로 창을 닫아도 본 사실이 남는다
  saw(){const who=owner();if(who&&who!=='guest')noteNow(who);},
  // 기록을 다시 세울 때와 내 길을 다시 볼 때 서버가 확인해 준 기록을 본 사실로 남긴 뒤(든 것이 없어도), 든 것이나 되살릴 것이 있으면 적는다
  async settle(){const who=owner();if(who&&who!=='guest')noteNow(who);return {ok:!who||who==='guest'||!carries(who)||resume(hold(who))===null};},
  async recheck(options){
   const who=owner();
   if(isOpen(options?.ep??FIRST_EP)&&who&&who!=='guest')try{await align(who,timer());stay(who);noteNow(who);if(carries(who))resume(hold(who));}catch{/* 그새 계정이 바뀌었다(기다린 뒤에는 계정을 다시 본다) */}
   return cell(options);
  },
  moveGuest({arrival=null}={}){
   const who=owner();if(!who||who==='guest'||blocked())return {ok:false};
   const at=earliest(guest?.done()?ep1WrapAt(guest.merge(readArrival({version:1}))):null,ep1WrapAt(readArrival(arrival)));
   try{
    enrol(arrival,at);
    if(at===null)return {ok:true};
    const h=hold(who);h.ep1??=at;if(arrival)h.made??={who,base:null,patch:JSON.parse(JSON.stringify(arrival))};   // 바로 갈려 학생증 없는 쪽을 골라도 옮긴 학생증이 남는다
    return {ok:true};
   }catch{return {ok:false};}
  },
  // 그 판이 이 창의 기록에서 끝나 있을 때만 낸다. 저장하지 못한 채 닫았으면 아직 앉히지 않는다. 화를 주면 그 화의 판일 때만 낸다.
  lines(ep=null){const saved=finished?.who===owner()&&(ep===null||finished.ep===ep)?seen():null;return saved&&saved.doneAt[finished.ep]!==null&&ended(saved,finished.at)?{...finished.lines}:null;},
  drop(){held=gathered=submitted=finished=null;tallies.clear();},
 });
}
