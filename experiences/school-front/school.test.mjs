import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {existsSync,readFileSync,readdirSync,statSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {BANK_FILE,DREAM_SCENES,FORBIDDEN,bodyProblem,buildBank,bankCurrent,bankText,readSources,reviewProblem,tagProblem} from '../../tools/build-school-topik4.mjs';
import {contentHash} from '../topik-items/validate.mjs';
import * as P from './school-people-lines.mjs';
import * as D from './school-data.mjs';
import * as T from './school-topik4.mjs';
import * as F from './school-flow.mjs';
import {TEXT_TABLES} from '../seoul-arrival/strings.mjs';
import {HOST_METHODS,adaptFrontHost,normalizeState,safeState,wrapHost} from './school-host.mjs';
import {createDevHost} from './dev-host.mjs';

const here=dirname(fileURLToPath(import.meta.url)),read=name=>readFileSync(join(here,name),'utf8');
const require=createRequire(import.meta.url);
const bank=JSON.parse(readFileSync(BANK_FILE,'utf8'));
const NOW=Date.parse('2026-12-04T03:00:00Z'),DAY=86400000,TZ=540,TODAY='2026-12-04';
const ARR={stage:'left',scenes:['s1e01.gate']},ALL={stage:'left',scenes:[1,2,3,4,5,6,7,8].map(n=>`s1e0${n}.end`)};
const base={tzOffset:TZ,readState:'ready',seenPlaces:['union','cafe','library','stage','board','office','gate','classroom']};
const plan=(over={})=>({selected:{id:'x',route:'lesson',label:'카페에서 하는 말'},reason:'까닭',reasons:[],labels:{s:'-는지'},focusSkillId:'s',...over});
const say=(over={})=>P.selectSchoolSpeech({now:NOW,arrival:ARR,plan:null,...over,facts:{...base,...over.facts}});
const memory=()=>{const m=new Map();return {m,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};

// ── A. 문항 은행 ──
test('은행: 파일이 원본과 같고 67문형 · 134문항 · 문형마다 둘 이상',()=>{
 assert.ok(bankCurrent());
 assert.equal(bank.forms.length,67);assert.equal(bank.items.length,134);
 for(const f of bank.forms)assert.ok(f.itemIds.length>=2,f.id);
 assert.equal(new Set(bank.forms.flatMap(f=>f.itemIds)).size,134);
 assert.deepEqual(T.CATEGORIES.map(c=>bank.forms.filter(f=>f.category===c.id).length),[13,17,11,26]);
 const src=readSources();
 assert.deepEqual(new Set(bank.forms.map(f=>f.id)),new Set(src.grammar.points.filter(p=>p[3]===4).map(p=>p[0])));
 for(const it of bank.items)assert.equal(src.tags[`topik-items.${it.id}.v${it.rev}`].units[0],`ko.grammar.${it.grammarId}`);
});
test('은행: 공개 칸만 있고 검수 기록 · 모델 이름 · 금지 표현이 없다',()=>{
 const fields=['id','rev','grammarId','section','officialType','difficulty','passage','script','question','choices','answer','explanation','choiceNotes'];
 for(const it of bank.items){assert.deepEqual(Object.keys(it),fields);assert.equal(it.choices.length,4);assert.equal(it.choiceNotes.length,4);assert.deepEqual(Object.keys(it.explanation),['ko','en','mn']);}
 const raw=readFileSync(BANK_FILE,'utf8');
 assert.doesNotMatch(raw,FORBIDDEN);
});
test('은행: 같은 입력이면 같은 바이트이고, 모자라거나 안 통과한 문항이 있으면 멈춘다',()=>{
 assert.equal(bankText(buildBank()),bankText(buildBank()));
 const src=readSources();
 const cut=structuredClone(src);cut.batches['tii-g4-a'].items[0].reviewStatus='draft';
 assert.throws(()=>buildBank(cut),/통과 문항/);
 const moved=structuredClone(src),first=moved.batches['tii-g4-a'].items[0];moved.tags[`topik-items.${first.id}.v${first.rev}`].units=['ko.grammar.S415'];
 assert.throws(()=>buildBank(moved),/문형 표\(S415 -고도\)가 해설과 달라요/);
 const stale=structuredClone(src);stale.batches['tii-g4-b'].items[0].rev+=1;
 assert.throws(()=>buildBank(stale),/문형 표가 없어요/);
});
test('은행: 꿈 장면 ④~⑦의 열여섯 문형에 두 꿈의 말이 세 언어로 붙는다',()=>{
 // ⑦은 무대 인사에 맞는 입말 넷(S429 -을수록 · S465 -을 뻔하다 · S453 -나 싶다 · S459 -어서인지, TOPIK 4급 설계 5-1절 · WORLD 그룹 합류 설계 5절)
 const want={formal:['S466','S436','S426','S446'],schedule:['S454','S451','S420','S424'],interview:['S408','S428','S449','S462'],stage:['S429','S465','S453','S459']};
 assert.deepEqual(Object.fromEntries(bank.scenes.map(s=>[s.id,s.forms])),want);
 assert.equal(bank.forms.filter(f=>f.dream).length,16);
 for(const f of bank.forms.filter(f=>f.dream))for(const side of ['idol','actor'])for(const lang of ['ko','en','mn'])assert.ok(f.dream[side][lang]);
});
test('그룹 합류: ⑦에서 푼 글말 셋은 꿈 장면에 묶이지 않고, ④⑤⑥의 묶음은 그대로이며, 한 문형은 한 장면에만 묶인다',()=>{
 for(const id of ['S411','S416','S442']){const f=bank.forms.find(x=>x.id===id);assert.equal(f.dream,null,id);assert.ok(!bank.scenes.some(s=>s.forms.includes(id)),id);}
 const scene=id=>bank.scenes.find(s=>s.id===id).forms;
 assert.deepEqual([scene('formal'),scene('schedule'),scene('interview')],[['S466','S436','S426','S446'],['S454','S451','S420','S424'],['S408','S428','S449','S462']]);
 const bound=bank.scenes.flatMap(s=>s.forms);assert.equal(bound.length,16);assert.equal(new Set(bound).size,16);
 for(const s of bank.scenes)for(const id of s.forms)assert.equal(bank.forms.find(f=>f.id===id).dream.scene,s.id,id);
 // 원본 표에서도 같은 문형이 두 장면에 들어가지 않는다(은행은 먼저 찾은 장면만 싣기 때문에 원본을 본다).
 const src=DREAM_SCENES.flatMap(s=>Object.keys(s.forms));assert.equal(new Set(src).size,src.length);
});
test('그룹 합류: ④⑤⑥은 두 꿈이 같은 장면 글을 쓰고, ⑦은 가을 축제 무대와 1화 상영 뒤 인사다',()=>{
 const s=id=>bank.scenes.find(x=>x.id===id);
 for(const id of ['formal','schedule','interview'])assert.deepEqual(s(id).idol,s(id).actor,id);
 assert.match(s('formal').idol.ko,/축제 위원장 저녁 자리/);assert.match(s('schedule').idol.ko,/위원회가 보낸 촬영 일정 초안이 오전 수업과 겹치는/);assert.match(s('interview').idol.ko,/학교 방송국 라디오 부스/);
 assert.match(s('stage').idol.ko,/가을 축제 첫 무대와 1화 상영 뒤/);assert.match(s('stage').actor.ko,/1화 상영 뒤에 무대 인사/);
 // ⑤에는 꿈판 줄이 없어 두 꿈의 예문도 같다. ④⑥은 꿈마다 맡은 일(새 멤버와 주연 · 주연)이 다른 말만 따로 적는다.
 for(const id of s('schedule').forms){const d=bank.forms.find(f=>f.id===id).dream;assert.deepEqual(d.idol,d.actor,id);}
 // 무대 인사는 입말이다(WORLD 그룹 합류 설계 3-9 쓰는 법 2): 합쇼체로 끝나지 않고 글말 문형을 넣지 않는다.
 for(const id of s('stage').forms)for(const side of ['idol','actor']){const ko=bank.forms.find(f=>f.id===id).dream[side].ko;assert.doesNotMatch(ko,/니다[.!?]?$|으로서|로서|고자|따름/,`${id} ${side}`);}
 assert.equal(bank.forms.find(f=>f.id==='S453').dream.idol.ko,'처음엔 제가 이 무대에 서도 되나 싶었어요.');
});
test('그룹 합류: 꿈 장면 글과 예문, 꿈 방의 공고 말에 남은 옛 설정 낱말이 없다(세 언어, 뜻으로도)',()=>{
 const OLD={ko:/쇼케이스|영화제|시사회|티저|수민|계약|정산|출연료|숙소/,en:/showcase|premiere|film festival|teaser|sumin|contract|settlement|appearance fee|dorm|lodging/i,mn:/шоу|нээлт|наадам|тизер|сумин|гэрээ|тооцоо|хөлс|дотуур байр/i};
 const texts=[...bank.scenes.flatMap(s=>[s.title,s.idol,s.actor]),...bank.forms.filter(f=>f.dream).flatMap(f=>[f.dream.idol,f.dream.actor])];
 for(const dream of ['idol','actor']){const it=D.roomOf('stage',dream).items.find(x=>x.key==='stage-0');texts.push(it.say,it.before);}
 assert.equal(texts.length,4*3+16*2+4);
 for(const text of texts)for(const lang of ['ko','en','mn'])assert.doesNotMatch(text[lang],OLD[lang],`${lang}: ${text[lang]}`);
});

// ── B. 사람 말 ──
test('A 줄: 계획의 까닭 값 열셋이 세 언어 · 세 눈높이로 모두 나온다',()=>{
 const cases={resume:plan({reasons:['progress.resume']}),'review-due':plan({reasons:['review.due']}),retry:plan({reasons:['activity.retry']}),supported:plan({reasons:['activity.assisted']}),review:plan({reasons:['practice.review']}),recent:plan({reasons:['practice.recent-independent']}),
  homework:plan({reasons:['practice.unseen','plan.homework']}),recheck:plan({reasons:['plan.recheck']}),exam:plan({reasons:['exam.form']}),interest:plan({reasons:['goal.declared','interest.declared']}),prerequisite:plan({reasons:['progress.prerequisite']}),next:plan({reasons:['progress.next']}),none:plan({selected:null})};
 assert.deepEqual(Object.keys(cases),[...P.A_KINDS]);
 for(const [kind,value] of Object.entries(cases))for(const lang of P.LANGS)for(const level of P.LEVELS){
  const line=P.seohaALine(value,{lang,level});
  assert.equal(line.kind,kind);assert.ok(line.ko&&line.en&&line.mn);assert.doesNotMatch(line.ko+line.en+line.mn,/[{}]/);
  assert.equal(line.show,lang==='ko'?'ko':level==='word'?'tr-first':level==='normal'?'tap':'ko-first');
  assert.equal(line.action,kind==='none'?null:value.selected);
 }
 assert.equal(P.seohaALine(plan({reasons:['practice.unseen']})).kind,'next');
 assert.equal(P.seohaALine(plan({reasons:['goal.declared'],state:'practice'})).kind,'retry');
});
test('A 줄: 계획 코드가 쓰는 까닭 값이 표에 빠짐없이 있다(새 값이 생기면 떨어진다)',()=>{
 const known=new Set(P.REASON_KIND.map(([code])=>code));
 const src=read('../synk-world-app/world-learning-plan.mjs')+read('../../atlas/learning.js');
 const codes=[...new Set([...src.matchAll(/'((?:progress|plan|exam|interest|review|activity|practice|goal|history)\.[a-z-]+)'/g)].map(m=>m[1]))];
 for(const code of ['progress.resume','progress.prerequisite','progress.next','plan.homework','plan.recheck','exam.form','interest.declared','review.due','goal.declared','practice.unseen'])assert.ok(codes.includes(code),code);
 assert.deepEqual(codes.filter(code=>!known.has(code)&&!/^practice\.(presented|delivery|helped|attempted)$/.test(code)),[]);
 for(const state of ['practice','supported','review','recent-independent','checking'])assert.ok(known.has(`practice.${state}`),state);
});
test('A 줄: PC 창의 말하기 · 드라마와 사흘 안 고른 말은 기본 말로, 조사는 받침에 맞는다',()=>{
 for(const route of ['speaking','drama']){const p=plan({selected:{route,label:'말하기'},reasons:['progress.next']});assert.equal(P.seohaALine(p,{native:true}).kind,'none');assert.equal(P.seohaALine(p).kind,'next');}
 assert.equal(P.seohaALine(plan({reasons:['review.due']}),{unchosenDays:3}).kind,'none');
 assert.match(P.seohaALine(plan({reasons:['plan.homework'],labels:{s:'낱말 뜻'}})).ko,/‘낱말 뜻’이에요/);
 assert.match(P.seohaALine(plan({reasons:['plan.homework']})).ko,/‘-는지’예요/);
});
test('만나기 전 사람은 말하지 않는다(자리는 그대로)',()=>{
 for(const id of P.PEOPLE_ORDER)assert.equal(P.metPerson(id,{stage:'prologue',scenes:[]}),false);
 assert.deepEqual(P.metPeople(ARR),['seoha','moon','imo','jiho','taeo']);
 assert.equal(say({surface:'room',npcId:'harin',facts:{room:'stage',firstVisit:true}}).status,'unmet');
 assert.equal(say({surface:'room',npcId:'harin',arrival:ALL,facts:{room:'stage',firstVisit:true}}).status,'ready');
 assert.equal(say({surface:'room',npcId:'park',facts:{room:'office',seenPlaces:[]}}).status,'unmet');
 assert.equal(say({surface:'room',npcId:'park',facts:{room:'office',firstVisit:true}}).line.ko,'국제처 담당 박입니다. 서류 일은 여기서 봐 드립니다.');
});
// 2화부터는 장면 이름이 scenes에 남지 않는다. 학교는 진도 기록의 epDone(화를 마친 때)으로 2화를 본 것을 안다.
const DONE2={...ARR,epDone:{s1e02:NOW}};
test('2화 마침: 마친 때(epDone.s1e02)가 있으면 하린을 만나고, 하린과 지호가 2화 뒤의 줄을 말한다',()=>{
 for(const at of [0,1,NOW,Number.MAX_SAFE_INTEGER]){
  const arrival={...ARR,epDone:{s1e02:at}};
  assert.equal(P.sawEpisode(arrival,2),true,String(at));assert.deepEqual(P.metPeople(arrival),['seoha','moon','imo','jiho','harin','taeo'],String(at));
  assert.equal(P.sawEpisode(arrival,3),false,'다른 화까지 본 것으로 치지 않는다');
 }
 // 처음 들어가면 자리 소개, 다시 들어가면 2화 뒤의 한 줄이다. 지호의 게시판에는 이제 공고가 아니라 결과가 붙어 있다.
 const first=say({arrival:DONE2,surface:'room',npcId:'harin',facts:{room:'stage',firstVisit:true}}),again=say({arrival:DONE2,surface:'room',npcId:'harin',facts:{room:'stage'}}),board=say({arrival:DONE2,surface:'room',npcId:'jiho',facts:{room:'board'}});
 assert.deepEqual([first,again,board].map(s=>[s.status,s.moment,s.line.ko]),[['ready','W7','말하기는 여기서 해. 아무 데나 앉아.'],['ready','W8','웬일로 내가 먼저 왔네.'],['ready','W8','오디션 결과는 일주일 동안 붙어 있습니다.']]);
 assert.equal(say({arrival:DONE2,surface:'room',npcId:'jiho',level:'word',facts:{room:'board'}}).line.ko,'오디션 결과');
 for(const s of [first,again,board])for(const lang of ['en','mn'])assert.ok(s.line[lang],`${s.moment} ${lang}`);
 // 장면 이름으로 아는 길도 그대로다.
 assert.deepEqual(P.metPeople({...ARR,scenes:['s1e01.gate','s1e02.fair']}),P.metPeople(DONE2));
});
test('2화 마침: 마치지 않은 학생에게는 하린이 나오지 않고, 고르는 말이 전과 같다',()=>{
 const people=P.metPeople(ARR),rows=arrival=>P.PEOPLE_ORDER.flatMap(npcId=>['room','people'].flatMap(surface=>[true,false].map(firstVisit=>say({arrival,surface,npcId,facts:{room:P.SCHOOL_PEOPLE[npcId].room,firstVisit}}))));
 const want=rows(ARR);assert.ok(!people.includes('harin'));
 const values=[undefined,null,true,false,'1',String(NOW),-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1,[],{}].map(at=>({s1e02:at}));
 const shapes=[undefined,null,[],'s1e02',7,true,{},{s1e2:NOW},{'s1e02.5':NOW},{'s1e02.end':NOW},{S1E02:NOW},{' s1e02':NOW},{after8:NOW},[['s1e02',NOW]]];
 for(const epDone of [...values,...shapes]){const arrival={...ARR,epDone},tag=JSON.stringify(epDone);assert.equal(P.sawEpisode(arrival,2),false,tag);assert.deepEqual(P.metPeople(arrival),people,tag);assert.deepEqual(rows(arrival),want,tag);}
 // 2화를 열기만 했거나 하는 중인 기록(epOpen · run)은 아직 마친 것이 아니다.
 assert.deepEqual(rows({...ARR,epOpen:{s1e02:NOW},run:{ep:'s1e02',day:4,at:NOW},epDone:{}}),want);
});
test('학교 다리: epDone은 회차 이름이고 값이 시각인 칸만 남기고, 다른 칸의 모양은 그대로다',()=>{
 const of=arrival=>normalizeState({arrival}).arrival;
 assert.deepEqual(of({stage:'left',scenes:['s1e01.wrap'],epDone:{s1e02:NOW,s1e03:0,s1e04:'1',s1e05:null,s1e06:-1,s1e07:1.5,s1e8:NOW,after8:NOW}}).epDone,{s1e02:NOW,s1e03:0});
 for(const epDone of [undefined,null,[],'s1e02',7,true,{},[['s1e02',NOW]]])assert.deepEqual(of({stage:'left',scenes:[],epDone}).epDone,{},JSON.stringify(epDone));
 const {epDone,...rest}=of({stage:'left',scenes:[{id:'s1e01.wrap',at:1}],dream:'actor',dreamLocked:true,epDone:{s1e02:NOW}});
 assert.deepEqual(epDone,{s1e02:NOW});assert.deepEqual(rest,{stage:'left',scenes:[{id:'s1e01.wrap',at:1}],dream:'actor',dreamLocked:true});
 assert.deepEqual(normalizeState(null).arrival,{stage:'prologue',scenes:[],epDone:{},dream:'idol',dreamLocked:false});
});
test('knowledge: 이모는 TOPIK 재확인을 모르고 국제처 담당자는 학습 기록을 하나도 모른다',()=>{
 const facts={followups:[{id:'ko2.reading',window:'d7',status:'due',available:true,route:'practice'}],dueCount:4,studyTimes:[NOW]},resume=plan({resume:{route:'lesson',lessonId:'l1'}});
 assert.equal(say({surface:'room',npcId:'imo',facts}).line,null);
 const imo=say({surface:'room',npcId:'imo',plan:resume,facts});
 assert.equal(imo.moment,'W9');assert.equal(imo.rejected.find(r=>r.id.startsWith('W11')).reason,'npc-unaware');
 const park=say({surface:'room',npcId:'park',plan:resume,facts:{...facts,examDate:'2026-12-10'}});
 assert.equal(park.moment,'W12');assert.equal(park.rejected.length,3);for(const r of park.rejected)assert.equal(r.reason,'npc-unaware');
 assert.equal(say({surface:'room',npcId:'park',plan:resume,facts}).line,null);
 for(const type of P.LEARNING_FACTS)assert.ok(!P.SCHOOL_PEOPLE.park.knows.includes(type),type);
 for(const id of ['imo','jiho','harin','taeo','park'])assert.ok(!P.SCHOOL_PEOPLE[id].knows.includes('due'),id);
 assert.equal(say({surface:'room',npcId:'moon',facts}).moment,'W11');
});
test('B 줄: 근거가 있을 때만 나오고 종류와 때가 맞는다',()=>{
 const prev=(kind,date='2026-12-03')=>({days:{previous:{date,items:[{title:'어디에 있어요?',expressionId:'e.where',kind}]}}});
 for(const [kind,word] of [['independent','혼자'],['assisted','도움'],['guided','도움'],['retry','다시 보기로']]){const s=say({facts:prev(kind)});assert.equal(s.moment,'W2');assert.match(s.line.ko,new RegExp(word));assert.match(s.line.ko,/어제/);}
 assert.match(say({facts:prev('retry','2026-12-01')}).line.ko,/지난번/);
 assert.equal(say({facts:{...prev('retry'),studyTimes:[NOW]}}).moment,'A');
 assert.equal(say({facts:{studyTimes:[NOW-4*DAY]}}).moment,'W3');assert.equal(say({facts:{studyTimes:[NOW-2*DAY]}}).moment,'A');
 const solo={days:{today:{count:1,items:[{title:'어디에 있어요?',expressionId:'e.where',kind:'independent'}]},previous:prev('retry').days.previous}};
 assert.equal(say({facts:solo}).moment,'W4');
 const guided=structuredClone(solo);guided.days.today.items[0].guidedAt=1;assert.equal(say({facts:guided}).moment,'A');
 const bad=structuredClone(solo);bad.days.today.items[0].expressionId=bad.days.previous.items[0].expressionId='한글 id';assert.equal(say({facts:bad}).moment,'A');
 const re=(targetAt,window='d7')=>({followups:[{id:'k',window,status:'observed',outcome:'independent-correct',label:'-는지',targetAt}],studyTimes:[NOW]});
 assert.match(say({facts:re(NOW)}).line.ko,/일주일쯤 전/);assert.match(say({facts:re(NOW,'d1')}).line.ko,/며칠 전/);assert.match(say({facts:re(NOW,'d30')}).line.ko,/한 달쯤 전/);
 assert.equal(say({facts:re(NOW+DAY)}).moment,'A');
 assert.equal(say({facts:{days:{today:{closed:true,count:1}}}}).moment,'W6');
 assert.equal(say().moment,'A');
});
test('때 낱말은 기기 날로 센다(자정 앞뒤)',()=>{
 const previous={date:'2026-12-03',items:[{title:'물',kind:'retry'}]},late=Date.parse('2026-12-03T14:59:00Z'),after=Date.parse('2026-12-03T15:01:00Z');
 assert.equal(P.dayKey(late,TZ),'2026-12-03');assert.equal(P.dayKey(after,TZ),'2026-12-04');
 assert.equal(say({now:late,facts:{days:{previous}}}).moment,'A');assert.match(say({now:after,facts:{days:{previous}}}).line.ko,/어제/);
});
test('C 줄: 자리 안에서만, W9 · W10은 사람 벽에서도, W11 · W12는 하루 예산 하나',()=>{
 const resume=plan({resume:{route:'lesson',lessonId:'l1',startedAt:NOW-60000}}),quiet={receipts:[{npcId:'imo',semanticKey:'w8',sourceIds:['scene.s1e01.union'],day:TODAY}]};
 assert.equal(say({surface:'room',npcId:'imo',plan:resume}).line.ko,'아까 하던 거 그대로 있어.');
 assert.equal(say({surface:'room',npcId:'imo',plan:plan({resume:{route:'lesson',lessonId:'l1',startedAt:NOW-3600000}})}).line.ko,'하던 거 그대로 있어.');
 assert.equal(say({surface:'room',npcId:'imo',plan:plan({resume:{route:'review'}})}).line,null);
 assert.equal(say({surface:'people',npcId:'jiho',facts:{dueCount:3}}).line.ko,'다시 볼 말 셋이에요.');
 assert.equal(say({surface:'people',npcId:'jiho',facts:{dueCount:'3'}}).line,null);
 const due={followups:[{id:'k',window:'d7',status:'due',available:true,route:'practice'}]};
 assert.equal(say({surface:'people',npcId:'moon',facts:due}).line,null);
 assert.equal(say({surface:'room',npcId:'moon',facts:{followups:[{...due.followups[0],available:false}]}}).line,null);
 assert.equal(say({surface:'room',npcId:'moon',facts:due,receipts:[{npcId:'park',semanticKey:'w12',sourceIds:['exam.x'],day:TODAY}]}).line,null);
 assert.ok(!['W9','W10','W11'].includes(say({facts:{...due,dueCount:3},plan:resume}).moment));
 const after=say({facts:{examDate:'2026-12-02'}});assert.equal(after.moment,'W12');assert.equal(after.line.ko,'시험 어땠어요?');assert.equal(after.answers.length,3);
 assert.equal(say({surface:'room',npcId:'imo',facts:{room:'union'}}).moment,'W8');
 assert.equal(say({surface:'room',npcId:'imo',plan:resume,facts:{room:'union'},...quiet}).moment,'W9');
 assert.equal(say({surface:'room',npcId:'jiho',facts:{room:'board'}}).line,null,'2화를 안 봤으면 오디션 공고를 말하지 않는다');
});
test('끄기 · 그만 · 주인 바뀜 · 읽기 실패 · 공지 날 · 엔진 오류',()=>{
 const p=plan({reasons:['review.due']});
 const off=say({plan:p,peopleEnabled:false});assert.equal(off.status,'off');assert.equal(off.line,null);assert.equal(off.reason,'까닭');assert.equal(off.action,p.selected);
 const facts={days:{previous:{date:'2026-12-03',items:[{title:'물',kind:'retry'}]}}};
 assert.equal(say({plan:p,facts,mutedMoments:['W2']}).moment,'A');assert.equal(say({plan:p,facts,mutedMoments:['W2','A']}).line,null);
 assert.equal(say({plan:p,facts:{owner:'a',expectedOwner:'b'}}).status,'unavailable');
 for(const readState of ['unreadable','conflict'])assert.equal(say({plan:p,facts:{readState}}).line,null);
 assert.equal(say({plan:p,facts:{dDay:true}}).speaker,'jiho');
 assert.equal(say({plan:p,facts,engine:{TrailLife:{summarize(){throw Error('x');}},VellumLife:{}}}).moment,'A');
});
test('한 번만 말하는 줄은 영수증이 있으면 다시 안 나오고, 사라진 사실의 영수증은 해가 없다',()=>{
 const facts={days:{previous:{date:'2026-12-03',items:[{title:'물',kind:'retry'}]}}},first=say({facts});
 assert.deepEqual(first.receipt,{npcId:'seoha',semanticKey:'w2',sourceIds:['memory.2026-12-03'],contentVersion:P.CONTENT_VERSION,day:TODAY});
 assert.equal(say({facts,receipts:[first.receipt]}).moment,'A');
 assert.equal(say({facts,receipts:[{npcId:'seoha',semanticKey:'w2',sourceIds:['gone.1'],day:TODAY}]}).moment,'W2');
});
test('고르기가 실제 엔진(atlas/vellum-life · trail-life)과 같다 — 420가지 대조',()=>{
 const engine={VellumLife:require('../../atlas/vellum-life.js'),TrailLife:require('../../atlas/trail-life.js')};
 const water={title:'물',expressionId:'e.w'};
 const factSets=[{},{dueCount:3,examDate:'2026-12-10',followups:[{id:'k',window:'d7',status:'due',available:true,route:'practice'}]},{days:{previous:{date:'2026-12-03',items:[{...water,kind:'retry'}]},today:{closed:true,count:1,items:[{...water,kind:'independent'}]}}},{studyTimes:[NOW-5*DAY]},{examDate:'2026-12-01'},{dDay:true}];
 const receiptSets=[[],[{npcId:'seoha',semanticKey:'w2',sourceIds:['memory.2026-12-03'],day:TODAY},{npcId:'moon',semanticKey:'w11',sourceIds:['due.k:d7'],day:TODAY},{npcId:'seoha',semanticKey:'w4',sourceIds:['solo.e.w'],day:'2026-12-03'},{npcId:'imo',semanticKey:'w9',sourceIds:['gone.x'],day:TODAY}]];
 let n=0;
 for(const facts of factSets)for(const receipts of receiptSets)for(const surface of ['campus','home','room','people','return'])for(const npcId of P.PEOPLE_ORDER){
  const args={now:NOW,arrival:ALL,surface,npcId,receipts,plan:plan({resume:{route:'lesson',lessonId:'l1'}}),facts:{...base,...facts,room:P.SCHOOL_PEOPLE[npcId].room,firstVisit:npcId==='taeo'}};
  assert.deepEqual(P.selectSchoolSpeech(args),P.selectSchoolSpeech({...args,engine}),`${surface} ${npcId} ${JSON.stringify(facts)}`);n++;
 }
 assert.equal(n,420);
});
const allLines=()=>{
 const out=[],walk=v=>{if(typeof v==='string')out.push(v);else if(v&&typeof v==='object')Object.values(v).forEach(walk);};
 [P.A_LINES,P.LINES,P.W12_ANSWERS,P.STATUS_TEXT,P.ASK_BASIS].forEach(walk);
 for(const d of ['idol','actor']){for(const id of D.ROOM_ORDER){const r=D.roomOf(id,d);walk([r.hello,r.place,r.items.map(i=>[i.name,i.say,i.before])]);}for(const id of P.PEOPLE_ORDER)walk(D.personView(id,d).line);}
 return out;
};
test('금칙: 문장 표 어디에도 없고, 빈칸으로 들어와도 나가지 않는다',()=>{
 const lines=allLines();assert.ok(lines.length>300);
 for(const line of lines)assert.equal(P.bannedIn(line),null,line);
 for(const word of ['잘했어요','못했어요','약해요','보고 싶었어요','기다렸어요','내일 봐요','빠진 날','연속 기록','몇 점','등수'])assert.ok(P.bannedIn(`‘${word}’`),word);
 assert.equal(say({facts:{days:{previous:{date:'2026-12-03',items:[{title:'참 잘했어요',kind:'retry'}]}}}}).moment,'A');
 assert.equal(P.seohaALine(plan({selected:{route:'lesson',label:'몇 점'},reasons:['progress.next']})).kind,'none');
 for(const key of ['W4','W5'])assert.doesNotMatch(JSON.stringify(P.LINES[key]),/놓친|틀린|못 한|잘못/);
});
test('D 줄: 정해 둔 질문 넷과 근거, 사실 세 줄, 기록이 적을 때',()=>{
 assert.deepEqual(P.ASK_QUESTIONS.map(q=>q.ko),['오늘 뭐 해요?','왜 이걸 해요?','나 잘하고 있어요?','이런 말 그만']);assert.equal(P.ASK_BASIS.ko,'이 말을 왜 했어요?');
 const p=plan({reasons:['review.due']});
 assert.equal(P.askSeoha('today',{plan:p}).line.kind,P.seohaALine(p).kind);assert.equal(P.askSeoha('today',{plan:p}).action,p.selected);
 assert.equal(P.askSeoha('why',{plan:p}).line.ko,'까닭');assert.match(P.askSeoha('why',{plan:{selected:null}}).line.ko,/아직 기록이 적어요/);
 const rows=[{name:'가',status:'recent-independent'},{name:'나',status:'recent-independent'},{name:'다',status:'recent-independent'},{name:'라',status:'practice'},{name:'마',status:'review'}];
 const how=P.askSeoha('how',{position:rows});assert.deepEqual(how.facts.map(f=>f.name),['가','나','라']);assert.equal(P.bannedIn(JSON.stringify(how)),null);
 assert.equal(P.askSeoha('how',{position:rows.slice(0,2)}).line.ko,'아직 잘 몰라요. 몇 번 더 해 보면 말해 줄게요.');
 const sp=say({facts:{days:{previous:{date:'2026-12-03',items:[{title:'물',kind:'retry'}]}}}});
 assert.equal(P.askSeoha('stop',{speech:sp}).moment,'W2');assert.match(P.askSeoha('basis',{speech:sp}).line.ko,/12월 3일 생활 레슨/);
});
test('말한 기록: 주인마다 따로 · 200줄 · 90일 · 정한 칸만 · 1초 보인 줄만',()=>{
 const st=memory(),opt={now:()=>NOW,tzOffset:TZ},a=P.createSaidStore(st,'acct-a',opt),b=P.createSaidStore(st,'acct-b',opt);
 const row=(i,day=TODAY)=>({npcId:'seoha',semanticKey:'w2',sourceIds:[`memory.${i}`],contentVersion:'v1',day,title:'어디에 있어요?',score:3});
 assert.equal(a.key,'synk.world.said.v1:acct-a');
 for(let i=0;i<230;i++)a.add(row(i));
 assert.equal(st.m.size,0,'화면을 떠나기 전에는 쓰지 않는다');
 a.flush();assert.equal(a.list().length,200);assert.equal(b.list().length,0);
 assert.deepEqual(Object.keys(JSON.parse(st.m.get(a.key))[0]),['npcId','semanticKey','sourceIds','contentVersion','day']);
 assert.equal(P.pruneReceipts([row(1,'2026-09-05'),row(2,'2026-09-04')],TODAY).length,1);
 assert.equal(a.add({npcId:'한글',semanticKey:'w2',sourceIds:['x'],day:TODAY}),false);
 // 100밀리초마다 본다. 중간에 가려지면(짧게 숨었다 돌아와도) 1초를 처음부터 다시 센다.
 let timers=[],at=0,visible=true,owner='acct-b';const subs=new Set(),doc={addEventListener:(_,fn)=>subs.add(fn),removeEventListener:(_,fn)=>subs.delete(fn)};
 const ack=()=>b.ackAfter(row('z'),{timer:fn=>(timers.push(fn),fn),clear:fn=>{timers=timers.filter(x=>x!==fn);},clock:()=>at,doc,visible:()=>visible,ownerNow:()=>owner});
 const run=ms=>{for(const end=at+ms;at<end;){at+=100;const due=timers;timers=[];due.forEach(fn=>fn());}};
 let stop=ack();run(900);visible=false;run(100);visible=true;run(900);assert.equal(b.list().length,0,'가려진 뒤에는 다시 1초');stop();
 stop=ack();run(900);visible=false;subs.forEach(fn=>fn());visible=true;run(900);assert.equal(b.list().length,0,'두 확인 사이에 숨었다 돌아온 것도 끊긴 것이다');stop();run(2000);assert.equal(b.list().length,0);assert.equal(subs.size,0);
 visible=false;ack();run(500);owner='acct-a';run(2000);assert.equal(b.list().length,0);assert.equal(timers.length,0);
 owner='acct-b';visible=false;ack();run(3000);assert.equal(b.list().length,0);visible=true;run(1200);assert.equal(b.list().length,1,'나중에 보이면 그때부터 센다');assert.equal(timers.length,0);
 a.drop();assert.equal(a.list().length,0);assert.equal(b.list().length,1);
 const broken=P.createSaidStore({getItem(){throw Error();},setItem(){throw Error();},removeItem(){throw Error();}},'x',opt);assert.deepEqual(broken.list(),[]);broken.add(row(1));assert.equal(broken.flush(),false);broken.drop();
});

// ── C. 4급 문형 · 4급 지키기 ──
test('4급 지키기: 세 구간과 만료, 윤년, 잘못된 날짜',()=>{
 const k=T.computeKeepLevel4('2026-12-18','2026-12-20'),at=day=>T.computeKeepLevel4('2026-12-18',day);
 assert.deepEqual([k.expires,k.recommendedExam,k.registerBy,k.prepareFrom,k.checkFrom,k.phase,k.daysLeft],['2028-12-17','2028-10-17','2028-08-17','2028-08-22','2028-06-17','usual',728]);
 assert.equal(at('2028-06-16').phase,'usual');assert.equal(at('2028-06-17').phase,'check');assert.equal(at('2028-08-21').phase,'check');assert.equal(at('2028-08-22').phase,'prepare');
 assert.equal(at('2028-12-17').phase,'prepare');assert.equal(at('2028-12-17').daysLeft,0);assert.equal(at('2028-12-18').phase,'expired');assert.equal(at('2028-10-18').examPassed,true);
 const a=day=>T.computeKeepLevel4('2024-11-28',day);assert.equal(a('2026-11-27').expires,'2026-11-27');assert.equal(a('2026-11-27').phase,'prepare');assert.equal(a('2026-11-28').phase,'expired');
 assert.equal(T.computeKeepLevel4('2024-03-01','2024-03-02').expires,'2026-02-28');assert.equal(T.computeKeepLevel4('2023-02-28','2023-03-01').expires,'2025-02-27');
 assert.equal(T.computeKeepLevel4('2024-02-29','2024-03-01').expires,'2026-02-28');
 assert.deepEqual(T.computeKeepLevel4('2027-01-01','2026-12-04'),{ok:false,error:'future'});
 for(const bad of ['','2026-02-30','어제',null])assert.equal(T.computeKeepLevel4(bad,'2026-12-04').error,'date');
 assert.equal(T.KEEP_PHASES.usual.amount.ko,'하루 10분');assert.equal(T.KEEP_PHASES.check.amount.ko,'한 달에 한 번 35분');assert.equal(T.KEEP_PHASES.prepare.amount.ko,'한 주에 60~90분');
});
// ⑦ 무대 인사에 묶인 입말 문형(-나 싶다). 그룹 합류 전에는 ⑦의 글말 문형 S411(으로서)을 썼다.
const form=bank.forms.find(f=>f.id==='S453'),[i1,i2]=form.itemIds;
const ans=(itemId,ok,at,more={})=>{const it=bank.items.find(x=>x.id===itemId);return {itemId,choice:ok?it.answer:(it.answer+1)%4,at,day:TODAY,aided:false,...more};};
test('문형 상태: 혼자 낸 답만 세고, 해설 · 장면을 본 답은 세지 않는다',()=>{
 const st=rows=>T.formStatus(form,T.cleanAnswers(rows,bank),bank);
 assert.equal(st([]),'unseen');assert.equal(st([ans(i1,true,1)]),'solo');assert.equal(st([ans(i1,false,1)]),'again');
 assert.equal(st([ans(i1,false,1),ans(i2,true,2)]),'solo');assert.equal(st([ans(i1,false,1),ans(i2,true,2,{aided:true})]),'again');
 assert.equal(st([ans(i1,false,1),ans(i1,true,2)]),'again','같은 날 같은 문항은 다시 풀어도 혼자 푼 것이 아니다');
 assert.equal(st([ans(i1,false,1),ans(i1,true,2,{day:'2026-12-05'})]),'solo');
 assert.equal(T.cleanAnswers([null,{itemId:'없음',choice:0,at:1},{itemId:i1,choice:9,at:1},ans(i1,true,1)],bank).length,1);
 assert.deepEqual(T.bankSummary(bank,T.cleanAnswers([ans(i1,true,1)],bank)),{total:67,unseen:66,again:0,solo:1});
});
test('틀린 뒤: 같은 문형의 다른 문항과 고른 꿈의 장면',()=>{
 for(const f of bank.forms)for(const id of f.itemIds){const n=T.nextAfterWrong(bank,id);assert.equal(n.formId,f.id);assert.notEqual(n.itemId,id);assert.ok(f.itemIds.includes(n.itemId));assert.equal(!!n.scene,!!f.dream);}
 assert.equal(T.nextAfterWrong(bank,i1,{dream:'idol'}).scene.line.ko,'처음엔 제가 이 무대에 서도 되나 싶었어요.');assert.equal(T.nextAfterWrong(bank,i1,{dream:'actor'}).scene.line.ko,'처음엔 제가 주연을 맡아도 되나 싶었어요.');
 assert.equal(T.nextAfterWrong(bank,i1,{dream:'actor'}).scene.context.ko,'1화 상영 뒤에 무대 인사를 해요.');
 const plain=bank.forms.find(f=>f.id==='S411');assert.equal(T.nextAfterWrong(bank,plain.itemIds[0],{dream:'idol'}).scene,null,'⑦에서 푼 글말 문형은 장면 없이 다른 문항만 낸다');
 assert.equal(T.nextAfterWrong(bank,'없음'),null);assert.equal(T.pickItem(form,[ans(i1,true,5)],bank).id,i2);
});
test('거르기와 시험처럼 풀기, 듣기 소리 파일',()=>{
 assert.deepEqual(T.CATEGORIES.map(c=>T.filterForms(bank,[],{category:c.id}).length),[13,17,11,26]);
 assert.equal(T.filterForms(bank,[],{dream:true}).length,16);assert.equal(T.filterForms(bank,[],{section:'listening'}).length+T.filterForms(bank,[],{section:'reading'}).length,67);
 assert.equal(T.filterForms(bank,[],{status:'solo'}).length,0);
 const set=T.mockSet(bank,TODAY);assert.equal(T.pickItem({itemIds:[i1,i2,'L']},[],{items:[...bank.items,{id:'L',section:'listening'}]},{section:'listening',avoid:'L'}).id,'L');assert.notEqual(T.pickItem({itemIds:['L',i1]},[],{items:[...bank.items,{id:'L',section:'listening'}]},{section:'reading'}).id,'L');assert.equal(set.length,10);assert.equal(new Set(set.map(i=>i.grammarId)).size,10);assert.deepEqual(set,T.mockSet(bank,TODAY));assert.notDeepEqual(set,T.mockSet(bank,'2026-12-05'));
 for(const it of bank.items.filter(i=>i.section==='listening'))assert.ok(existsSync(join(here,'../topik-items/audio',`${it.id}.mp3`)),it.id);
});
test('금지 표현: 화면에 나가는 글 어디에도 없다',()=>{
 for(const name of ['index.html','school-app.mjs','school-data.mjs','school-topik4.mjs','school-host.mjs','dev-host.mjs'])assert.doesNotMatch(read(name),/국립어학원|4급 ?보장|유지 ?보장|TOPIK 4급 문법 67/,name);
 for(const part of [T.UI,T.KEEP_PHASES,T.SOURCE_TEXT,T.CATEGORIES,T.STATUSES])assert.doesNotMatch(JSON.stringify(part),/국립어학원|보장|예상 ?급수|합격|guarantee|predicted/i);
 assert.match(T.SOURCE_TEXT.ko,/국립국어원 「국제 통용 한국어 표준 교육과정 적용 연구\(4단계\)」\(2017\) · 공공누리 제1유형/);assert.match(T.SOURCE_TEXT.ko,/국립국제교육원 TOPIK 시험 안내/);
});

test('화면 글: 쓰는 이름표가 모두 있고 세 언어가 다 있다',()=>{
 const src=read('school-topik4.mjs');
 for(const [,key] of src.matchAll(/\bUI\.([a-zA-Z]+)/g))assert.ok(T.UI[key],`UI.${key}`);
 for(const [key,o] of Object.entries(T.UI))if(typeof o!=='function')for(const lang of ['ko','en','mn'])assert.ok(o[lang],`${key} ${lang}`);
 const app=read('school-app.mjs'),txt=app.slice(app.indexOf('const TXT={'),app.indexOf('const GOALS='));
 for(const [,key] of app.matchAll(/\bTXT\.([a-zA-Z0-9]+)/g))assert.match(txt,new RegExp(`(^|[ ,{])${key}:t\\(`,'m'),`TXT.${key}`);
 for(const [,key] of app.matchAll(/\bT4\.([a-zA-Z]+)/g))assert.ok(T.UI[key],`T4.${key}`);
});

// ── D. 자리 표 ──
test('두 꿈은 같은 무게: 방은 다르고 기능은 같다',()=>{
 const a=D.roomOf('stage','idol'),b=D.roomOf('stage','actor');
 assert.notEqual(a.photo,b.photo);assert.notEqual(a.name.ko,b.name.ko);
 assert.deepEqual(a.items.map(i=>[i.name.ko,JSON.stringify(i.route)]),b.items.map(i=>[i.name.ko,JSON.stringify(i.route)]));
 for(const dream of ['idol','actor'])assert.equal(D.computeCampusLights({dream}).stage,true);
 // 2화의 공고는 하나다(학교 축제 신인 공개 오디션 · 「안녕, 서울」 주연 한 명). 「꿈 장면」 자리의 말은 두 방이 같은 공고를 가리킨다.
 // 하린이 말하는 것은 2화를 마친 뒤라 같이 오디션을 본 사이의 말이고, 만나기 전에 안내판 글로 보일 때는 공고를 알리는 글이다.
 const poster=(room,met)=>D.sayOf(room.items.find(i=>i.key==='stage-0'),met);
 for(const met of [true,false]){assert.deepEqual(poster(a,met),poster(b,met));assert.doesNotMatch(poster(a,met).ko,/주연 오디션/);for(const lang of ['ko','en','mn'])assert.ok(poster(a,met)[lang],lang);}
 assert.match(poster(a,true).ko,/^축제 신인 오디션, 우리 같이 봤잖아\./);assert.match(poster(a,false).ko,/^축제 신인 오디션 공고 봤어\?/);
 // 「내 길」의 신발과 대본: 하린은 2화에서 처음 만나 학생이 무엇을 챙겨 왔는지 모르니 묻는다(서울행을 안다고 말하지 않는다).
 // 하린을 만나기 전 안내판에 말하는 이 없이 보일 때도 같은 묻는 글이다. 그 안내판을 보는 학생은 서울행 기록이 없다.
 const road=(room,met)=>D.sayOf(room.items.find(i=>i.route.kind==='road'),met);
 for(const [room,thing] of [[a,'신발'],[b,'대본']])for(const met of [true,false]){
  assert.equal(road(room,met).ko,`그 ${thing}, 서울 올 때 챙겨 온 거지? 네 길도 여기서 봐.`);
  for(const lang of ['ko','en','mn'])assert.match(road(room,met)[lang],/^[^.?]+\? [^.?]+\.$/,`묻는 글: ${lang}`);
 }
 // 만나기 전 글을 따로 둔 물건은 「꿈 장면」 하나다. 나머지는 만났는지와 상관없이 말이 같다.
 for(const dream of ['idol','actor'])for(const id of D.ROOM_ORDER)for(const it of D.roomOf(id,dream).items)if(it.key!=='stage-0'){assert.equal(it.before,undefined,`${dream} ${it.key}`);assert.equal(D.sayOf(it,false),it.say,it.key);assert.equal(D.sayOf(it,true),it.say,it.key);}
});
test('자물쇠 없음: 안 만난 놀이도 「먼저 해 볼래요」로 열린다',()=>{
 let n=0;
 for(const id of D.ROOM_ORDER)for(const it of D.roomOf(id).items){
  assert.ok(!('locked' in it));assert.ok(it.route.kind);
  const m=D.firstMeet(it,{scenes:[]});
  if(!it.meets){assert.equal(m,null);continue;}
  n++;assert.equal(m.locked,false);assert.equal(m.action.ko,'먼저 해 볼래요');assert.equal(m.text.ko,`${it.meets}화에서 처음 만나요`);assert.equal(D.firstMeet(it,{scenes:[`s1e0${it.meets}.x`]}),null);
 }
 assert.equal(n,8);
});
test('불: 있는 기록에서만 켜지고 추천이 없으면 자리를 찍지 않는다',()=>{
 const none=D.computeCampusLights({});assert.deepEqual(Object.keys(none).filter(k=>none[k]),['stage']);
 const l=D.computeCampusLights({arrival:ARR});assert.ok(l.gate&&l.office&&l.union);assert.ok(!l.cafe&&!l.library&&!l.board);
 assert.ok(D.computeCampusLights({progress:{topik4:1}}).library);assert.ok(D.computeCampusLights({seenPlaces:['board']}).board);
 const route=D.roomOfRoute;
 assert.equal(route(null),null);assert.equal(route({route:'lesson'}),'union');assert.equal(route({route:'lesson',packId:'cafe'}),'cafe');assert.equal(route({route:'review'}),'board');
 for(const r of ['practice','mock','writing'])assert.equal(route({route:r}),'library');
 assert.equal(route({route:'speaking'}),'stage');assert.equal(route({route:'position'}),'office');
 for(const [g,r] of Object.entries({blank:'library',rhythm:'stage',order:'cafe',rally:'cafe',board:'board',entry:'board',subway:'gate',snap:'gate',racing:'gate',runner:'gate'}))assert.equal(route({route:'game',gameId:g}),r);
 for(const sel of [{route:'lesson'},{route:'review'},{route:'mock'},{route:'writing'},{route:'speaking'},{route:'position'},{route:'practice'},{route:'game',gameId:'order'}])assert.ok(D.itemOfRoute(sel)>=0,JSON.stringify(sel));
});
test('자리 여섯 + 정문 밖, 강의실은 반 학생만. 사람 벽의 일은 모두 실제 물건을 가리킨다',()=>{
 assert.equal(D.placesFor({}).length,7);assert.equal(D.placesFor({classroom:true}).at(-1).id,'classroom');
 for(const dream of ['idol','actor'])for(const id of P.PEOPLE_ORDER)for(const row of D.personView(id,dream).does){const v=D.doesView(row,dream);assert.ok(v.name.ko&&v.stamp);if(v.go==='room')assert.ok(v.index>=0&&v.item.name.ko);}
 for(const id of D.ROOM_ORDER)for(const it of D.roomOf(id).items)for(const o of [it.name,it.say])for(const lang of ['ko','en','mn'])assert.ok(o[lang],`${id} ${it.key}`);
 assert.deepEqual(P.PEOPLE_ORDER.map(id=>P.SCHOOL_PEOPLE[id].color),['#FFA98F','#B5DDA4','#FFB0BE','#7ED8C4','#CDB8FF','#9DCFFF','#C3CEE6']);
 for(const id of D.ROOM_ORDER)assert.equal(D.roomOf(id).who,P.ROOM_PERSON[id]);
});

// ── E. host ──
test('host: 없는 일은 unavailable, 던져도 화면이 선다. 앞면 다리도 쓴다',async()=>{
 const h=wrapHost({state(){throw Error();},open(){throw Error();}});
 assert.equal((await h.state()).facts.readState,'unreadable');assert.deepEqual(await h.open({}),{error:true});assert.deepEqual(await h.saveGoal({}),{unavailable:true});
 for(const name of HOST_METHODS)assert.equal(typeof h[name],'function');
 h.fail();wrapHost({fail(){throw Error();}}).fail();let told=0;wrapHost({fail(){told++;}}).fail();assert.equal(told,1,'시작하다 깨지면 앱에 알린다');
 const s=normalizeState({lang:'fr',dream:'x',facts:[],settings:{peopleEnabled:false}});assert.equal(s.lang,'ko');assert.equal(s.dream,'idol');assert.equal(s.settings.peopleEnabled,false);
 const opened=[],f=wrapHost(adaptFrontHost({ready(api){api.show({lang:'mn',dream:'actor',student:{name:'투안',call:'누나'},plan:{token:'t1',title:'첫 인사'}});},open(t){opened.push(t);},openTab(t){opened.push(t);}}));
 const fs=await f.state();assert.equal(fs.lang,'mn');assert.equal(fs.student.call,'누나');
 await f.open({kind:'plan',token:'t1'});await f.open({kind:'game',gameId:'order'});assert.deepEqual(opened,['t1','play']);
 assert.deepEqual(await f.open({kind:'모르는 길'}),{unavailable:true});
});
test('dev-host: 주소 값과 저장, 다른 화면으로 가는 길이 실제로 있다',()=>{
 const st=memory(),h=createDevHost({search:'?lang=mn&dream=actor&met=all&people=off',storage:st,now:()=>NOW});
 let s=normalizeState(h.state());assert.equal(s.lang,'mn');assert.equal(s.dream,'actor');assert.equal(s.settings.peopleEnabled,false);assert.equal(P.metPeople(s.arrival,{seenPlaces:s.seenPlaces}).length,7);
 h.setLang('en');h.setDream('idol');h.recordTopik4(ans(i1,true,1));
 s=normalizeState(createDevHost({search:'',storage:st,now:()=>NOW}).state());assert.equal(s.lang,'en');assert.equal(s.dream,'idol');assert.equal(s.topik4.answers.length,1);
 assert.deepEqual(createDevHost({search:'?pc=1',storage:memory()}).open({kind:'speaking'}),{phoneOnly:true});
 const dirs=[...read('dev-host.mjs').split('\n').filter(line=>/^const (GAMES|ROUTES)=/.test(line)).join('\n').matchAll(/:'([a-z]+-[a-z]+)'/g)].map(m=>m[1]);assert.ok(dirs.length>10);
 for(const dir of dirs)assert.ok(existsSync(join(here,'..',dir,'index.html')),dir);
});

// ── F. 정적 검사 ──
test('HTML · CSS · JS: 인라인 스타일 0 · 인라인 스크립트 0 · 바깥 글꼴 0 · CSP 있음',()=>{
 const html=read('index.html');
 const inlineStyle=/[\s"']style\s*=/i,badScript=text=>[...text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)].some(m=>!/(?:^|\s)src\s*=\s*["'][^"']+["']/i.test(m[1])||m[2].trim());
 for(const bad of ['<p style = "x">','<p\nSTYLE="x">','<p a="b"style="x">'])assert.match(bad,inlineStyle);
 for(const bad of ['<script>x</script>','<script data-src="a">x</script>','<script src="a">x</script>','<SCRIPT src="">x</SCRIPT>'])assert.ok(badScript(bad),bad);assert.equal(badScript('<script type="module" src = "a"></script>'),false);
 assert.doesNotMatch(html,inlineStyle);assert.doesNotMatch(html,/<style/i);assert.equal(badScript(html),false);assert.equal((html.match(/<script/gi)||[]).length,1);assert.doesNotMatch(html,/\son[a-z]+\s*=/i);
 assert.match(html,/<meta name="synk-visit-scope" content="excluded">/);assert.match(html,/id="paper"[^>]*aria-labelledby="pptitle"/);
 for(const name of readdirSync(here).filter(n=>n.endsWith('.mjs')&&!n.includes('test')))assert.ok(!read(name).includes('(?'+'<'),`${name} 뒤보기`);
 assert.match(html,/Content-Security-Policy/);assert.doesNotMatch(html,/unsafe-inline|unsafe-eval/);
 for(const name of ['index.html','school.css','school-app.mjs','school-topik4.mjs','school-data.mjs'])assert.doesNotMatch(read(name),/fonts\.googleapis|fonts\.gstatic|Nanum Pen/,name);
 for(const name of ['school-app.mjs','school-topik4.mjs'])assert.doesNotMatch(read(name),/<[^>]*\sstyle\s*=/,name);
 for(const font of ['SUIT Variable','Inter Tight','DM Mono'])assert.ok(read('school.css').includes(`font-family:'${font}'`),font);
 // 괄호 짝: 앞의 규칙 하나가 깨지면 뒤의 화면 전체가 사라진다
 const css=read('school.css').replace(/\/\*[\s\S]*?\*\//g,'').replace(/url\("[^"]*"\)/g,'');let depth=0;for(const c of css){if(c==='{')depth++;if(c==='}')depth--;assert.ok(depth>=0);}assert.equal(depth,0);
});
test('자산: 쓰는 그림이 모두 있고, 남는 파일이 없고, 생성 정보가 없고, 가볍다',()=>{
 for(const path of D.assetList())assert.ok(existsSync(join(here,path)),path);
 const css=[...read('school.css').matchAll(/url\((assets\/[^)]+)\)/g)].map(m=>m[1]),html=[...read('index.html').matchAll(/(?:src|href)="([^"#:]+)"/g)].map(m=>m[1]);
 for(const path of [...css,...html])assert.ok(existsSync(join(here,path.split('?')[0])),path);
 const used=new Set([...D.assetList(),...css]),files=[];
 const walk=dir=>{for(const name of readdirSync(join(here,dir))){const rel=`${dir}/${name}`;if(statSync(join(here,rel)).isDirectory())walk(rel);else files.push(rel);}};walk('assets');
 assert.deepEqual(files.filter(f=>!used.has(f)&&!f.endsWith('.txt')),[]);
 let total=0;
 for(const f of files){const buf=readFileSync(join(here,f));total+=buf.length;if(f.endsWith('.webp'))assert.doesNotMatch(buf.toString('latin1'),/C2PA|c2pa|jumb|EXIF|XMP |trainedAlgorithmicMedia|contentauth/,f);}
 assert.ok(total<6*1024*1024,String(total));
});
test('조사 사본은 원본과 같다',()=>{
 const hash=p=>createHash('sha256').update(read(p).replace(/\r\n/g,'\n')).digest('hex');
 assert.equal(hash('josa.mjs'),hash('../play-common/kit/josa.mjs'));
});

// ── G. 1차 교차 검수에서 고친 것(회귀) ──
test('GC1 은행: 표시만 ai-reviewed이고 검수가 없거나 내용이 바뀐 문항은 거부한다',()=>{
 const src=readSources(),reject=(change,message)=>{const copy=structuredClone(src);change(copy.batches['tii-g4-a'].items[0]);assert.throws(()=>buildBank(copy),message);};
 for(const batch of Object.values(src.batches))for(const it of batch.items)assert.equal(reviewProblem(it),null,it.id);
 reject(it=>{it.answer=(it.answer+1)%4;},/검수 뒤 내용이 바뀌었어요/);
 for(const change of [it=>{it.passage+=' 더';},it=>{it.question+='?';},it=>{it.choices[0]+='요';},it=>{it.explanation.mn+=' а';},it=>{it.choiceNotes[1]+='.';}])reject(change,/검수 뒤 내용이 바뀌었어요/);
 reject(it=>{it.review=[];},/검수 기록이 없어요/);reject(it=>{delete it.review;},/검수 기록이 없어요/);
 reject(it=>{it.review=it.review.filter(r=>r.stage!=='argon');},/통과가 아니에요\(incomplete\)/);
 reject(it=>{it.review.filter(r=>r.stage==='claude').at(-1).verdict='fix';},/통과가 아니에요/);
 reject(it=>{it.review[0].model='';},/꼴이 맞지 않아요/);
});
test('GC2 · GC3 은행: -더니는 남을 본 말이고, 금지어는 낱말로 본다',()=>{
 // 그룹 합류 뒤 ④는 축제 위원장 저녁 자리 한 판이다. -더니 앞 절의 주어는 두 꿈 모두 내가 지켜본 남(멤버들 · 같이 찍는 분들)이다.
 const d=bank.forms.find(f=>f.id==='S426').dream;
 assert.equal(d.actor.ko,'처음에는 같이 찍는 분들이 엄하시더니 요즘은 제 밥부터 챙겨 주세요.');
 for(const side of ['idol','actor'])assert.doesNotMatch(d[side].ko.split('더니')[0],/제가|저희|우리|다섯이|내가|나는/,side);
 for(const ok of ['octopus','opuses','carbonated','Argonne'])assert.equal(FORBIDDEN.exec(ok),null,ok);
 for(const bad of ['Opus','claude-opus-5-5','GPT-6','gpt6','Opus가','"argon"'])assert.ok(FORBIDDEN.exec(bad),bad);
 assert.throws(()=>{const s=readSources(),g=structuredClone(s.grammar);g.points.find(p=>p[3]===4&&p[4]==='표현')[4]='조사';buildBank({...s,grammar:g});},/조사가 13개가 아니라 14개|표현이 26개가 아니라 25개/);
});
test('GA1 · GA8 계정 세대와 예약: 바뀌거나 취소하면 앞의 것은 죽는다',()=>{
 const e=F.createEpoch(),a=e.token();assert.ok(a());e.bump();assert.equal(a(),false);assert.ok(e.token()());
 const s=F.createSlot(),one=s.start();assert.ok(one());const two=s.start();assert.equal(one(),false);assert.ok(two());assert.equal(s.cancel(),true);assert.equal(two(),false);assert.equal(s.cancel(),false);
});
test('GA2 돌아왔을 때: 기록을 보여 주는 종이만 다시 그린다',()=>{
 for(const id of ['position','review','week','goal','id'])assert.equal(F.redrawOnReturn(id),true,id);
 for(const id of ['topik4','mock','keep4','brief'])assert.equal(F.redrawOnReturn(id),false,id);
});
test('GA3 다시 보기: 건너뛴 장이 남아 있으면 마지막 장을 떠올린 뒤 처음으로 돌아간다',()=>{
 let s=F.reviewStep(['a','b','c'],0,'later');assert.deepEqual(s,{due:['a','b','c'],i:1,close:false});
 s=F.reviewStep(s.due,s.i,'later');s=F.reviewStep(s.due,s.i,'got');assert.deepEqual(s,{due:['a','b'],i:0,close:false});
 assert.deepEqual(F.reviewStep(['a'],0,'got'),{due:[],i:0,close:false});assert.equal(F.reviewStep(['a','b'],1,'later').close,true);
 assert.deepEqual(F.reviewStep(['a','b','c'],1,'got'),{due:['a','c'],i:1,close:false});
});
test('GA5 도서관: 물건 일곱의 자리 중심과 우표가 겹치지 않는다',()=>{
 const items=D.roomOf('library').items,keep=items.find(it=>it.id==='keep4');assert.equal(items.length,7);
 assert.equal(new Set(items.map(D.stampOf)).size,7);assert.equal(new Set(items.map(D.itemId)).size,7);
 for(const it of items)if(it!==keep){const d=Math.hypot(it.x-keep.x,it.y-keep.y);assert.ok(d>it.r&&d>keep.r,it.name.ko);const box=o=>o.r*.8;assert.ok(Math.abs(it.x-keep.x)>=box(it)+box(keep)||Math.abs(it.y-keep.y)>=box(it)+box(keep),`${it.name.ko} 누르는 자리`);}
});
test('GA6 번역이 없으면 낱말 눈높이에서도 한국어가 위에 온다',()=>{
 for(const lang of ['en','mn'])for(const level of P.LEVELS){const l=P.lay({ko:'까닭',en:'',mn:''},lang,level);assert.equal(l.show,'ko');assert.equal(l.text,'까닭');}
 assert.equal(P.lay({ko:'까닭',en:'why',mn:''},'en','word').show,'tr-first');
});
test('GA7 말 걸기를 꺼도 만난 사람은 남고 대사만 장소 소개로 바뀐다',()=>{
 assert.equal(F.wallLine(true,'대사','장소'),'대사');assert.equal(F.wallLine(false,'대사','장소'),'장소');
 const app=read('school-app.mjs');assert.match(app,/PEOPLE_ORDER\.filter\(isMet\),\.\.\.PEOPLE_ORDER\.filter\(id=>!isMet\(id\)\)/);
});
test('GA9 배경음: 끄면 바로 멈추고, 막히면 꺼진 모양으로 있다가 첫 손짓에 튼다',async()=>{
 let blocked=true,hidden=false,plays=0;const audio={paused:true,async play(){plays++;this.paused=false;if(blocked){this.paused=true;throw Error('NotAllowed');}},pause(){this.paused=true;}};
 const s=F.createSound({make:()=>audio,hidden:()=>hidden});
 await s.gesture();assert.equal(plays,0,'꺼 두었으면 손짓에도 틀지 않는다');
 await s.set(true);assert.equal(s.audible(),false);blocked=false;await s.gesture();assert.equal(s.audible(),true);
 s.set(false);assert.equal(audio.paused,true);assert.equal(s.audible(),false);
 await s.set(true);hidden=true;s.visibility();assert.equal(s.audible(),false);hidden=false;await s.visibility();assert.equal(s.audible(),true);
 audio.paused=true;const p=s.set(true);s.set(false);await p;assert.equal(audio.paused,true,'트는 도중 꺼도 남지 않는다');
});
test('GA10 · GA11 카페 추천은 카페 물건으로, 「가 본 곳」은 실제 방문만',()=>{
 const i=D.itemOfRoute({route:'lesson',packId:'cafe'});assert.equal(D.roomOf('cafe').items[i].route.kind,'cafe');assert.equal(D.roomOf('union').items[D.itemOfRoute({route:'lesson'})].route.mode,'learn');
 assert.equal(D.computeCampusLights({}).stage,true);for(const p of D.PLACES)assert.equal(D.beenTo(p.id,{}),false,p.id);
 assert.equal(D.beenTo('gate',{arrival:ARR}),false);assert.equal(D.beenTo('stage',{seenPlaces:['stage']}),true);assert.equal(D.beenTo('stage',{visited:['stage-1']}),true);assert.equal(D.beenTo('library',{progress:{topik4:1}}),true);
});
test('GB2 도움: 같은 날 같은 문형은 다시 열어도 도움 표시가 남고, 다음 날은 새로 센다',()=>{
 const a=T.createAided();a.mark('S411',TODAY);assert.equal(a.has('S411',TODAY),true);assert.equal(a.has('S412',TODAY),false);assert.equal(a.has('S411','2026-12-05'),false);
});
test('GB3 · GB4 · CB7 · CB8 앞면 다리: 듣기만 한 1화 · 이야기 뒤 새 기록 · 시간 넘김 · 빈 대답',async()=>{
 const scenes=async record=>(await adaptFrontHost({ready(api){api.show({record});}}).state()).arrival.scenes;
 assert.deepEqual(await scenes({wrap:true}),['s1e01.front']);assert.deepEqual(await scenes({spoke:0}),[]);
 assert.deepEqual(P.metPeople({stage:'left',scenes:await scenes({wrap:true})}),['seoha','moon','imo','jiho','taeo']);
 const front={ready(api){api.show({view:'a',record:{}});},async openStory(){return {view:'b',record:{wrap:true}};},open(){}},h=adaptFrontHost(front);let returned=0,seen=null;
 h.ready({show(){},async returned(){returned++;seen=(await h.state()).arrival.scenes;}});
 assert.deepEqual(await h.open({kind:'road'}),{ok:true});assert.equal(returned,1);assert.deepEqual(seen,['s1e01.front']);
 assert.deepEqual(await h.open({kind:'plan',token:'t'}),{ok:true});assert.deepEqual(await adaptFrontHost({}).open({kind:'plan',token:'t'}),{unavailable:true});
 front.openStory=async()=>({unavailable:true});assert.deepEqual(await h.open({kind:'road'}),{unavailable:true});assert.equal(returned,1);
 let late;const slow=wrapHost(adaptFrontHost({ready(api){late=api;}},{firstShowMs:5}));assert.equal((await slow.state()).facts.readState,'unreadable');late.show({lang:'mn'});assert.equal((await slow.state()).facts.readState,'ready');
});
test('GB5 · CB6 · GB7 말 걸기: 입구 유지 · 공지 끈 날 · 까닭 번역',()=>{
 const p=plan({reasons:['review.due'],reasonUi:{en:'why en',mn:'why mn'}}),line=P.seohaALine(p,{unchosenDays:3});assert.equal(line.kind,'none');assert.equal(line.action,p.selected);
 assert.equal(say({plan:p,facts:{unchosenDays:3}}).action,p.selected);
 for(const route of ['speaking','drama'])assert.equal(P.seohaALine(plan({selected:{route,label:'말'}}),{native:true,unchosenDays:3}).action,null);
 const d=say({plan:p,facts:{dDay:true},mutedMoments:['NOTICE']});assert.equal(d.speaker,'seoha');assert.equal(d.moment,'A');assert.equal(d.line.kind,'review-due');
 assert.equal(say({plan:p,facts:{dDay:true},mutedMoments:['NOTICE','A']}).line,null);
 const basis=P.askSeoha('basis',{speech:say({plan:p})}).line;assert.deepEqual([basis.ko,basis.en,basis.mn],['까닭','why en','why mn']);
});
test('CB1 날짜 칸: 덜 적은 날짜는 저장하지 않는다',()=>{
 assert.equal(T.keepInput('',TODAY),'empty');assert.equal(T.keepInput('',TODAY,{partial:true}),'partial');
 for(const v of ['0002-11-28','0202-11-28','2009-12-31'])assert.equal(T.keepInput(v,TODAY),'partial',v);
 assert.equal(T.keepInput('2024-11-28',TODAY),'ok');assert.equal(T.keepInput('2027-01-01',TODAY),'future');
 const src=read('keep4-view.mjs');assert.equal((src.match(/id="kdate"/g)||[]).length,1);
});
test('GB10 시험 답은 차례로 남기고 하나라도 실패하면 알린다',async()=>{
 const log=[];let busy=0;const rec=async r=>{assert.equal(busy++,0);await null;log.push(r);busy--;if(r===2)throw Error();return true;};
 assert.equal(await T.recordInOrder([1,2,3],rec),false);assert.deepEqual(log,[1,2,3]);assert.equal(await T.recordInOrder([1,3],rec),true);
});
test('GA15 dev-host: 다시 볼 말 수는 남은 장 수와 같다',()=>{
 const h=createDevHost({search:'',storage:memory(),now:()=>NOW}),n=()=>{const s=h.state();assert.equal(s.facts.dueCount,s.due.length);return s.due.length;};
 assert.equal(n(),3);h.reviewDone('이쪽으로 가면 돼요.');assert.equal(n(),2);
 assert.equal(createDevHost({search:'?day=new',storage:memory(),now:()=>NOW}).state().due.length,0);
});
test('문구: 풂 · 문제로 하나, 옛 이름이 없다',()=>{
 for(const part of [T.UI,T.STATUSES,T.SOURCE_TEXT,T.KEEP_PHASES])assert.doesNotMatch(JSON.stringify(part),/풀음|문항/);
 const start=T.UI.start('커녕');assert.deepEqual([start.ko,start.en,start.mn],['‘커녕’ 이어서 풀기','Continue with ‘커녕’','«커녕» үргэлжлүүлэх']);
 for(const name of ['school-app.mjs','school-data.mjs','school-people-lines.mjs','dev-host.mjs'])assert.doesNotMatch(read(name),/풀음|어제 그 말 다시|1화 다시 보기|돌아온 말/,name);
 assert.deepEqual(F.splitSentences('가요. 와요! 네? 끝'),['가요.','와요!','네?','끝']);
});

// ── H. 2차 교차 검수에서 고친 것(회귀) ──
test('2차 GA1 들어오는 움직임: 그만두면 예약과 움직임이 모두 죽고 다음 판에 섞이지 않는다',()=>{
 let timers=[],ran=[];const tl=F.createTimeline({timer:fn=>(timers.push(fn),fn),clear:fn=>{timers=timers.filter(x=>x!==fn);}});
 const anim=()=>({off:false,cancel(){this.off=true;}});
 const live=tl.start();tl.after(140,()=>ran.push('a'));const one=tl.play(anim());
 const late=timers[0];assert.equal(tl.cancel(),true);assert.equal(live(),false);assert.equal(timers.length,0);assert.equal(one.off,true);
 late();assert.deepEqual(ran,[],'이미 걸린 예약이 늦게 와도 돌지 않는다');assert.equal(tl.play(anim()).off,true);assert.equal(tl.cancel(),false);
 const again=tl.start();tl.after(1,()=>ran.push('b'));timers[0]();assert.deepEqual(ran,['b']);const kept=tl.play(anim());tl.end();assert.equal(again(),false);assert.equal(kept.off,false);assert.equal(tl.cancel(),false);
});
// 2차 GB2 · GB3(옛 「4급 지키기」 날짜 종이의 저장 줄)는 옛 종이와 함께 걷었다. 「내 4급」 자세히의 저장과 상태는 keep4-view.test.mjs가 본다.
test('2차 GB4 재확인: 푼 때가 오늘이면 예정일이 어제여도 말하고, 푼 때가 어제면 말하지 않는다',()=>{
 const re=(over,more={})=>say({facts:{followups:[{id:'k',window:'d1',status:'observed',outcome:'independent-correct',label:'-는지',targetAt:NOW-DAY,...over}],studyTimes:[NOW],...more}}).moment;
 assert.equal(re({}),'W5');assert.equal(re({observedAt:NOW}),'W5');assert.equal(re({observedAt:new Date(NOW).toISOString(),targetAt:null}),'W5');
 assert.equal(re({observedAt:NOW-DAY}),'A');assert.equal(re({observedAt:NOW-DAY,targetAt:NOW}),'A');assert.equal(re({outcome:'assisted-correct'}),'A');
 assert.equal(re({},{studyTimes:[]}),'A','오늘 공부한 기록이 없으면 오늘 풀었다고 말하지 않는다');
});
test('2차 GD1 은행: 읽기는 지문, 듣기는 대화가 있어야 하고 서로 대신하지 못한다',()=>{
 const script=[{speaker:'남자',text:'네'}];
 assert.equal(bodyProblem({section:'reading',passage:'글'}),null);assert.equal(bodyProblem({section:'listening',script}),null);
 for(const bad of [{section:'reading',script},{section:'reading',passage:' '},{section:'listening',passage:'글'},{section:'listening',script:[]},{section:'listening',script:[{speaker:'남자',text:''}]},{section:'writing',passage:'글'}])assert.ok(bodyProblem(bad),JSON.stringify(bad));
 const src=readSources(),rehash=it=>{const h=contentHash(it);for(const r of it.review)if(r.rev===it.rev)r.hash=h;};
 for(const [section,change,message] of [['reading',it=>{it.script=script;it.passage=null;},/읽기 지문이 없어요/],['listening',it=>{it.passage='글';it.script=null;},/듣기 대화가 없어요/]]){
  const copy=structuredClone(src),it=Object.values(copy.batches).flatMap(b=>b.items).find(x=>x.section===section);change(it);rehash(it);assert.throws(()=>buildBank(copy),message);
 }
});
test('2차 GD2 은행: 문형 표도 검수 기록이 있고 해설이 말하는 문형과 같아야 한다',()=>{
 const src=readSources(),points=src.grammar.points.filter(p=>p[3]===4),all=Object.values(src.batches).flatMap(b=>b.items),key=it=>`topik-items.${it.id}.v${it.rev}`;
 for(const it of all)assert.equal(tagProblem(src.tags[key(it)],it,points),null,it.id);
 const reject=(change,message)=>{const copy=structuredClone(src);change(copy.tags[key(all[0])]);assert.throws(()=>buildBank(copy),message);};
 reject(t=>{t.units=[];},/비었어요/);reject(t=>{t.units=['x'];},/단위 꼴/);reject(t=>{t.units=[t.units[0],t.units[0]];},/단위 꼴/);
 reject(t=>{delete t.review;},/검수 기록이 없어요/);reject(t=>{t.review.rubric='';},/검수 꼴/);reject(t=>{t.review.at='언젠가';},/검수 꼴/);reject(t=>{delete t.review.second;},/검수 꼴/);
 for(const verdict of ['drop','fix','',undefined])reject(t=>{t.review.verdict=verdict;},/검수가 통과가 아니에요/);
 reject(t=>{t.review.second='fix';},/통과가 아니에요\(pass\)/);
 reject(t=>{t.units=['ko.grammar.G313'];},/4급 문형이 아니에요/);reject(t=>{t.units=['ko.grammar.S467'];},/해설과 달라요/);
 // 표를 다른 문형으로 바꿔 놓으면 거의 모두 걸린다(오답 설명에 함께 나오는 문형만 빠진다).
 let caught=0,total=0;for(const it of all)for(const p of points)if(src.tags[key(it)].units[0]!==`ko.grammar.${p[0]}`){total++;if(tagProblem({...src.tags[key(it)],units:[`ko.grammar.${p[0]}`]},it,points))caught++;}
 assert.ok(caught/total>.98,`${caught}/${total}`);
});
test('2차 GD3 · CD1 · CD3 꿈 장면 글: 일정의 방향을 몽골어에서 바꾸지 않음 · 남을 본 -더니 · 몽골어 하린 표기',()=>{
 // GD3: 한국어가 미룬다고 하지 않은 일정을 몽골어가 「미루다(хойшлуулах)」로 옮기지 않는다. 그룹 합류 뒤 ⑤는 촬영 일정 안이 수업과 「겹치는」 일이다.
 const line=id=>bank.forms.find(f=>f.id===id).dream,dreamMn=bank.forms.filter(f=>f.dream).flatMap(f=>[f.dream.idol.mn,f.dream.actor.mn]);
 const raw=readFileSync(BANK_FILE,'utf8');assert.doesNotMatch(raw.slice(raw.indexOf('"scenes"'),raw.indexOf('"items"')),/хойшлуул/);for(const mn of dreamMn)assert.doesNotMatch(mn,/хойшлуул/,mn);
 assert.match(bank.scenes.find(s=>s.id==='schedule').actor.mn,/давхц/);assert.match(line('S454').actor.mn,/өөрчлөгдсөнөөс болж/);
 // CD1: -더니는 남을 지켜본 말이다(1인칭 주어로 익히지 않게).
 assert.equal(line('S426').idol.ko,'처음에는 멤버들이 엄하더니 요즘은 제 밥부터 챙겨 줘요.');assert.equal(line('S426').idol.en,'At first the members were strict, and now they’re the first to check I’ve eaten.');
 // CD3: 몽골어 「Харин」은 접속사(그러나)와 글자가 같아 문장 첫머리에 이름만 두지 않는다.
 for(const mn of [...dreamMn,...bank.scenes.flatMap(s=>[s.idol.mn,s.actor.mn])])assert.doesNotMatch(mn,/^Харин\s/,mn);
});
test('2차 GB5~GB7 · GB10 추천 듣기 · 섞인 문형 · 거르기 안의 다음 문형',()=>{
 const items=D.roomOf('library').items,at=sel=>items[D.itemOfRoute(sel)].route.section;
 for(const route of ['topik4','practice']){assert.equal(at({route,skillId:'ko2.listening.grammar'}),'listening');assert.equal(at({route,skillId:'ko2.reading.grammar'}),'reading');assert.equal(at({route}),'reading');}
 const mix=structuredClone(bank),f=mix.forms[0];mix.items.find(i=>i.id===f.itemIds[0]).section='listening';mix.items.find(i=>i.id===f.itemIds[1]).section='reading';
 for(const section of ['reading','listening'])assert.ok(T.filterForms(mix,[],{section}).some(x=>x.id===f.id),section);
 const one=T.cleanAnswers([ans(i1,false,1)],bank);assert.equal(T.nextFormIn(bank,one,{status:'again'},form.id),null,'거르기에 하나뿐이면 밖으로 나가지 않는다');
 const dream=T.filterForms(bank,[],{dream:true}).map(x=>x.id);assert.equal(T.nextFormIn(bank,[],{dream:true},dream.at(-1)).id,dream[0]);assert.ok(dream.includes(T.nextFormIn(bank,[],{dream:true},'S401').id));
 assert.equal(T.nextFormIn(bank,[],{},'S401').id,'S402');
});
test('2차 사람 말: 문 교수의 두 자리 · 못 읽은 기록 · 까닭 번역 · 시험 1~2주',()=>{
 const moon=room=>say({surface:'room',npcId:'moon',facts:{room,firstVisit:true}}).line;
 assert.equal(moon('library').ko,'시험 공부는 도서관에서요. 모르는 거 있으면 언제든지 와요.');const c=moon('classroom');assert.equal(c.ko,'우리 반 수업은 여기서 해요. 모르는 거 있으면 언제든지 와요.');assert.ok(c.en&&c.mn);
 for(const readState of ['unreadable','conflict'])assert.equal(say({arrival:{},facts:{readState}}).status,'unavailable');assert.equal(say({arrival:{}}).status,'unmet');
 const why=ui=>P.askSeoha('why',{plan:plan({reasonUi:ui})}).line;
 assert.equal(why({en:'You did great',mn:'шалтгаан'}).en,'It’s what was picked for today.');assert.equal(why({mn:'Сайн хийлээ'}).mn,'Өнөөдрийн санал болгосон зүйл.');assert.deepEqual([why({en:'why'}).en,why({en:'why'}).mn],['why','까닭']);
 assert.equal(say({surface:'room',npcId:'park',facts:{examDate:'2026-12-13'}}).line.ko,'적어 주신 시험일이 1~2주쯤 남았습니다.');
 assert.equal(P.MOMENT_NAMES.W10.ko,'다시 볼 말');assert.equal(P.seohaALine(plan({reasons:['review.due']})).ko,'다시 볼 말부터 봐요.');
});
test('2차 CB3 영수증: 같은 말은 최신 하나, 200줄을 넘어도 한 번만 하는 말이 밀려나지 않는다',()=>{
 const row=(semanticKey,id,day=TODAY,npcId='jiho')=>({npcId,semanticKey,sourceIds:[id],contentVersion:'v1',day});
 const same=P.pruneReceipts([row('w9','resume.l1','2026-12-01'),row('w8','scene.s1e02.board'),row('w9','resume.l1')],TODAY);
 assert.deepEqual(same.map(r=>[r.semanticKey,r.day]),[['w8',TODAY],['w9',TODAY]]);
 const rows=[row('w8','scene.s1e02.board','2026-10-01'),row('w12','exam.x.d7','2026-10-01','park')];for(let i=0;i<150;i++)rows.push(row('w10',`returned.${i}`),row('notice',`notice.${i}`));
 const kept=P.pruneReceipts(rows,TODAY);assert.equal(kept.length,200);for(const key of ['w8','w12'])assert.ok(kept.some(r=>r.semanticKey===key),key);assert.ok(kept.some(r=>r.sourceIds[0]==='returned.149'));
 const only=[];for(let i=0;i<230;i++)only.push(row('w2',`memory.${i}`));assert.equal(P.pruneReceipts(only,TODAY).at(-1).sourceIds[0],'memory.229');assert.equal(P.pruneReceipts(only,TODAY).length,200);
});
test('이름: 정문에서 만난 서하와 지호는 학교에서도 서울행과 같은 이름이다(영어 · 몽골어)',()=>{
 for(const lang of ['en','mn']){
  const name=TEXT_TABLES.UI[lang];assert.ok(name['서하']&&name['지호'],lang);
  assert.equal(P.SCHOOL_PEOPLE.seoha.name[lang],name['서하']);assert.equal(P.SCHOOL_PEOPLE.jiho.name[lang],name['지호']);
  for(const call of ['','언니'])assert.equal(F.callLabel(call)[lang],name['서하'],`${lang} ${call}`);
 }
 assert.ok(read('school-app.mjs').includes(`askAria:t('서하에게 묻기','Ask ${TEXT_TABLES.UI.en['서하']}','${TEXT_TABLES.UI.mn['서하']}гаас асуух')`));
 for(const f of readdirSync(here).filter(f=>f.endsWith('.mjs')&&!f.endsWith('.test.mjs')))assert.doesNotMatch(read(f),/Соха/,f);
});
test('2차 CA4 · CA5 빈 대답과 빈 기록에도 선다',()=>{
 for(const bad of [false,null,undefined,{error:true},{unavailable:true},{ok:false}])assert.equal(F.failed(bad),true,JSON.stringify(bad));for(const ok of [{ok:true},{},true])assert.equal(F.failed(ok),false);
 assert.equal(F.callLabel('').ko,'서하');assert.equal(F.callLabel('언니').ko,'서하 언니');
 for(const raw of [undefined,{},{week:null,due:[null,{ko:'가'}],settings:null,day:{week:'x'}}]){const s=safeState(raw);for(const key of ['week','due','position','seenPlaces','visited'])assert.ok(Array.isArray(s[key]),key);assert.ok(s.settings.peopleEnabled&&Array.isArray(s.settings.mutedMoments)&&s.student&&s.arrival&&s.facts&&s.topik4.answers);}
 assert.deepEqual(safeState({due:[null,{ko:'가'}]}).due,[{ko:'가'}]);
 const full=normalizeState({owner:'a',week:[{name:{ko:'가'}}]});assert.deepEqual(safeState(full),full);
});
test('2차 문구: 이때 · 시험을 다시 보기 좋은 때 · 꿈 장면 · 부터 풀기 · MT 풀이',()=>{
 assert.match(T.UI.passed.ko,/^이때가 지났어요\./);assert.equal(T.UI.exam.ko,'시험을 다시 보기 좋은 때');assert.equal(T.UI.inDream.ko,'꿈 장면');
 const first=T.UI.startFirst('커녕');assert.deepEqual([first.ko,first.en,first.mn],['‘커녕’부터 풀기','Start with ‘커녕’','«커녕»-ээс эхлэх']);
 assert.match(D.roomOf('gate').items[0].say.ko,/MT\(학교 단체 여행\)/);
 const css=read('school.css');assert.match(css,/#room \.pane>\.r-top\{pointer-events:none\}/);assert.match(css,/\.hero-line\{font-size:min\(28px,var\(--t-d\)\)\}/);
});

/* ── Fable 5.2 최종 검수(12-04) — 학교 화면 쪽 ── */
test('Fable P1③: TOPIK II 4급 목표가 아닌 학생(topik4:false)은 도서관 4급 물건에 「오늘」을 찍지 않는다', () => {
 for(const route of ['practice','mock']){
  assert.ok(D.itemOfRoute({route})>=0,`${route}: topik4를 모르면(옛 dev-host) 예전 그대로`);
  assert.ok(D.itemOfRoute({route,topik4:true})>=0,`${route}: 4급 목표면 그 물건`);
  assert.equal(D.itemOfRoute({route,topik4:false}),-1,`${route}: 4급 목표가 아니면 자리까지만`);
  assert.equal(D.roomOfRoute({route,topik4:false}),'library','자리 안내는 그대로');
 }
 assert.ok(D.itemOfRoute({route:'writing',topik4:false})>=0,'4급 물건이 아닌 추천은 상관없다');
 const src=read('school-app.mjs');
 assert.match(src,/function isTodayItem\(roomId,it\)/,'「오늘」 물건인지 가린다');
 assert.match(src,/if\(!planTried&&isTodayItem\(roomId,it\)\)\{[\s\S]{0,200}openOver\(\{kind:'plan',token:sel\.token\|\|sel\.id,selected:sel\}\);\s*if\(!mine\(\)\|\|trouble\(r\)\|\|!r\.unavailable\|\|r\.stale\)return;/,'「오늘」 물건은 앱의 오늘 추천을 먼저 열고, stale 아닌 unavailable일 때만 학교 종이로');
 // 앱이 학교 위에 제 화면을 여는 길은 열기 전에 오늘의 하루 입체판의 목소리와 마이크를 거둔다(Fable 12-05 F1)
 assert.match(src,/async function openOver\(req\)\{try\{t3\?\.pause\(\);\}catch\{\}return host\.open\(req\);\}/);
 for(const re of [/const road=async part=>\{place\.bump\(\);const mine=here\(\),r=await openOver\(\{kind:'road',part\}\)/,/const mine=here\(\),r=await openOver\(\{\.\.\.it\.route,room:roomId,item:key\}\)/,/async function startToday\(\)\{[\s\S]{0,120}openOver\(\{kind:'plan'/])assert.match(src,re);
 assert.ok(src.indexOf('if(!planTried&&isTodayItem(roomId,it))')<src.indexOf("if(it.panel&&OWN.has(it.panel)){openPaper(it.panel"),'학교 종이보다 먼저');
});

test('Fable P1④: startToday는 사라진 추천(stale)이면 옛 자리 물건을 열지 않고, 물건을 열 때 계획을 두 번 묻지 않는다', () => {
 const src=read('school-app.mjs');
 const body=src.slice(src.indexOf('async function startToday(){'),src.indexOf('// ══ 종이'));
 assert.match(body,/if\(!mine\(\)\|\|trouble\(r\)\|\|!r\.unavailable\|\|r\.stale\)return;/);
 assert.match(body,/openItem\(id,roomOf\(id,S\.dream\)\.items\[i\],\{planTried:true\}\)/);
 assert.match(read('HOST.md'),/\{ unavailable:true, stale:true \}/);
});

test('Fable P1③ · dev-host: 학교 단독 dev-host는 plan을 unavailable로 돌려줘 「오늘」 물건이 예전처럼 학교 종이로 간다', async () => {
 const host=createDevHost({search:'',storage:memory(),now:()=>NOW});
 const r=await host.open({kind:'plan',token:'x'});
 assert.equal(r.unavailable,true);
 assert.notEqual(r.stale,true);
});

test('Fable P2②: 이유가 이미 화면 언어 글이면 첫 화면에 한 번만, 그 언어 lang으로', () => {
 const src=read('school-app.mjs');
 const hero=src.slice(src.indexOf('function renderHero(){'),src.indexOf('function goToday(){'));
 assert.match(hero,/const sameUi=S\.lang!=='ko'&&!!sp\.reason&&reason\[S\.lang\]===sp\.reason;/);
 assert.match(hero,/sameUi\?\{show:'tr-first',tr:sp\.reason,text:''\}/,'tr-first + 빈 text → 화면 언어 한 줄, 아래 작은 줄 없음');
});

test('Fable P3①: 학교 알림 종이는 WORLD 정책 시각 다섯 개와 알아서 · 안 받음을 모두 그린다', async () => {
 const {REMINDER_POLICY}=await import('../synk-world-app/world-reminders.mjs');
 const src=read('school-app.mjs');
 const slots=JSON.parse(src.match(/const REMINDER_SLOTS=(\[[^\]]*\]);/)[1]);
 assert.deepEqual(slots,[...REMINDER_POLICY.hours],'앱 정책과 같은 시각');
 for(const [h,ko,en,mn] of [[9,'오전 9시','9 am','09:00'],[12,'낮 12시','12 pm','12:00'],[15,'오후 3시','3 pm','15:00'],[18,'저녁 6시','6 pm','18:00'],[20,'저녁 8시','8 pm','20:00']])
  assert.ok(src.includes(`${h}:t('${ko}','${en}','${mn}')`),`${h}시 라벨`);
 const panel=src.slice(src.indexOf(' reminder(body){'),src.indexOf(' brief(body,'));
 assert.match(panel,/data-h="auto"/);assert.match(panel,/data-h="0"/);assert.match(panel,/REMINDER_SLOTS\.map\(/);
 assert.doesNotMatch(panel,/\[18,20\]/,'두 시각만 그리던 옛 목록이 없다');
});
test('Fable F3 · F5: 이번 주 4급 줄은 영역을 넘기고, 목표는 답을 받은 뒤에만 표시 · 알림(opened면 둘 다 없음)', () => {
 const src=read('school-app.mjs');
 assert.match(src,/openPaper\(w\.panel,\{section:w\.route\?\.section\}\)/,'이번 주 계획의 읽기 · 듣기 줄이 4급 종이를 그 영역으로 거른다');
 const goal=src.slice(src.indexOf(' goal(body){'),src.indexOf(' id(body){'));
 assert.match(goal,/r=await host\.saveGoal\(patch\);if\(r\?\.opened\)return;if\(failed\(r\)\)\{if\(mine\(\)\)undo\?\.\(\);saveNote\(r\);return;\}/);
 // 교차 검수 P2(12-04 r2): 날짜 칸도 저장이 실패하면 마지막으로 저장된 날짜로 돌아간다.
 assert.match(goal,/\$\('#gdate'\)\.addEventListener\('change',e=>save\(\{examDate:e\.target\.value\|\|null\},null,\(\)=>\{e\.target\.value=S\.goal\.examDate\|\|'';\}\)\)/);
 assert.ok(goal.indexOf('await host.saveGoal(patch)')<goal.indexOf('S.goal={...S.goal,...patch}'),'저장 답보다 먼저 S.goal을 바꾸지 않는다');
 assert.doesNotMatch(goal,/save\(\{goal:b\.dataset\.goal\}\);\$\$/,'누르자마자 고른 표시를 바꾸지 않는다');
});
