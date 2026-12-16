// WORLD 화면 언어 1판(10-19): t()의 대체·기록, 표의 1판 범위(en·mn 모두), 원문과 표의 한국어가 같은지, 저장·기기 언어.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const memory=()=>{const data=new Map();return {data,getItem:k=>data.has(k)?data.get(k):null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};};
// 모듈을 부르기 전에 브라우저 전역을 흉내 낸다(언어는 고르기 전이라 한국어).
globalThis.localStorage=memory();
globalThis.document={documentElement:{lang:'ko'}};
globalThis.location={search:''};
const lang=await import('../world-lang.mjs');
const {default:STRINGS}=await import('../world-strings.mjs');
const {t,tMessage,setLang,onLang,currentLang,deviceLang,missingStrings,LANGS,LANG_KEY,LANG_NAMES}=lang;
const here=fileURLToPath(new URL('.',import.meta.url));
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const HANGUL=/[ᄀ-ᇿ㄰-㆏가-힣]/;
const forms=value=>typeof value==='string'?[value]:[value.one,value.other];
const slots=text=>[...String(text).matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort().join(',');

test('고르기 전에는 한국어 원문이고, 빠진 번역은 한국어로 보이며 기록된다',()=>{
 assert.equal(currentLang(),'ko');
 assert.equal(t('home.loading'),'불러오고 있어요.');
 STRINGS['qa.onlyKorean']={ko:'한국어만 있는 줄'};
 try{
  assert.equal(t('qa.onlyKorean',undefined,'en'),'한국어만 있는 줄');
  assert.equal(t('qa.onlyKorean',undefined,'mn'),'한국어만 있는 줄');
  assert.ok(missingStrings().some(item=>item.key==='qa.onlyKorean'&&item.lang==='en'));
  assert.ok(missingStrings().some(item=>item.key==='qa.onlyKorean'&&item.lang==='mn'));
  // 한국어 화면에서는 빠진 말이 아니다.
  t('qa.onlyKorean',undefined,'ko');
  assert.ok(!missingStrings().some(item=>item.key==='qa.onlyKorean'&&item.lang==='ko'));
 }finally{delete STRINGS['qa.onlyKorean'];}
});

test('표에 없는 키는 키 그대로 보이고 * 로 기록된다',()=>{
 assert.equal(t('qa.no-such-key'),'qa.no-such-key');
 assert.ok(missingStrings().some(item=>item.key==='qa.no-such-key'&&item.lang==='*'));
});

test('값 자리와 영어 복수',()=>{
 assert.equal(t('tutor.confirm',{name:'Mongle'},'en'),'Learn with Mongle');
 assert.equal(t('life.backSub',{n:1},'en'),'1 expression you learned is back in a new situation.');
 assert.equal(t('life.backSub',{n:3},'en'),'3 expressions you learned are back in new situations.');
 assert.equal(t('life.backSub',{n:3},'mn'),'Сурсан 3 хэллэг шинэ нөхцөл байдалд дахин гарч ирлээ.');
 assert.equal(t('life.backSub',{n:3},'ko'),'배운 표현 3개가 새 장면으로 돌아왔어요.');
});

test('다른 모듈의 한국어 상태 문장은 표에 있으면 바뀌고, 없으면 그대로 두고 기록한다',()=>{
 assert.equal(tMessage('이 기기에 저장돼요.','mn'),'Энэ төхөөрөмжид хадгалагдана.');
 assert.equal(tMessage('이 기기에 저장돼요.','en'),'Saved on this device.');
 assert.equal(tMessage('이 기기에 저장돼요.','ko'),'이 기기에 저장돼요.');
 assert.equal(tMessage('표에 없는 상태 문장이에요.','en'),'표에 없는 상태 문장이에요.');
 assert.ok(missingStrings().some(item=>item.key.startsWith('msg:표에 없는')&&item.lang==='en'));
 assert.equal(tMessage('Already English','mn'),'Already English');
});

// Atlas Vellum의 추천 이유(10-20): 항목 이름이 든 문장을 msg.vellum.* 틀로 맞춘다. 한국어는 atlas/vellum.js가 실제로 만드는 문장이다.
const require=createRequire(import.meta.url);
const {learningReason,activityReason}=require('../../../atlas/vellum.js');
// 정책판 5(11-10)의 이유 셋까지: 앞 단계 · 다른 방식 · 놓친 문제 한 번 더.
const STATUSES=['unseen','checking','practice','supported','recent-independent','review','step-up','new-format','retry'];
const strataSkills=()=>['topik-i','hangul'].flatMap(name=>JSON.parse(read(`../../../strata/maps/${name}.json`)).nodes.filter(node=>node.kind==='skill'));

test('항목 이름 줄은 Strata 이름과 같다(TOPIK I 16 · 한글 만나기 2)',()=>{
 const skills=strataSkills();
 assert.equal(skills.length,18);
 for(const skill of skills)assert.equal(STRINGS[`position.skill.${skill.id}`]?.ko,skill.label_ko,skill.id);
});

test('Vellum 추천 이유는 아홉 꼴 × 18 항목 × 고른 목표 줄 있음·없음 모두 영어·몽골어로 바뀐다',()=>{
 const before=missingStrings().length;let count=0;
 for(const skill of strataSkills())for(const status of STATUSES)for(const goal of [false,true]){
  if(goal&&status==='unseen')continue; // activityReason은 처음 보는 항목에 이름을 붙이지 않는다.
  const ko=goal?activityReason({reasons:[`practice.${status}`,'goal.declared'],state:status,label:skill.label_ko}):learningReason({status,label:skill.label_ko});
  // 항목 이름은 엔진이 낫표로 묶어 낸다(11-10). 한국어 화면은 그 문장을 그대로 보인다.
  assert.ok(ko.includes(`「${skill.label_ko}」`),ko);assert.equal(tMessage(ko,'ko'),ko,ko);
  for(const code of ['en','mn']){
   const want=t(`msg.vellum.${status}`,{skill:t(`position.skill.${skill.id}`,undefined,code)},code)+(goal?` ${t('msg.vellum.goal',undefined,code)}`:'');
   const got=tMessage(ko,code);
   assert.equal(got,want,`${code}: ${ko}`);assert.doesNotMatch(got,HANGUL,ko);count++;
  }
 }
 assert.equal(count,18*17*2);
 assert.equal(missingStrings().length,before,'바뀐 문장은 빠진 말로 남지 않는다');
 assert.equal(tMessage(learningReason({status:'checking',label:'듣고 세부 정보 찾기'}),'en'),'Let’s check ‘Listening for details’ a little more.');
 assert.equal(tMessage(learningReason({status:'review',label:'소리 듣고 글자 찾기'}),'mn'),'«Авиаг сонсоод үсгийг олох» чадварыг дахин харах цаг боллоо.');
 // 홈 튜터 카드에 나오던 줄(synk.im 「쓸수록 달라지는 것」 조각) — 이름이 문장에 녹지 않게, 엔진 문장 그대로.
 assert.equal(activityReason({reasons:['practice.practice','goal.declared'],state:'practice',label:'듣고 세부 정보 찾기'}),
  '최근 놓친 「듣고 세부 정보 찾기」를 조금 더 연습해 봐요. 고른 목표와 이어지는 활동이에요.');
 assert.equal(learningReason({status:'unseen',label:'낱말 듣기'}),'「낱말 듣기」는 아직 기록이 적어요. 짧게 확인해 봐요.');
});

test('이번 주 숙제 이유(world-learning-plan.mjs)는 항목 이름을 낫표로 묶어 내고, 영어 · 몽골어는 그 언어 틀로',()=>{
 const ko='이번 주 숙제예요. 「듣고 세부 정보 찾기」에서 놓친 답이 있어 새 문항으로 다시 확인해요.',old='이번 주 숙제예요. 「듣고 세부 정보 찾기」 기록이 오래돼 새 문항으로 다시 확인해요.';
 assert.equal(tMessage(ko,'ko'),ko);assert.equal(tMessage(old,'ko'),old);
 assert.equal(tMessage(ko,'en'),'This is this week’s homework. You missed an answer in ‘Listening for details’, so we’ll check it again with new questions.');
 assert.equal(tMessage(old,'en'),'This is this week’s homework. It’s been a while since ‘Listening for details’, so we’ll check it again with new questions.');
 assert.equal(tMessage(ko,'mn'),'Энэ долоо хоногийн гэрийн даалгавар. «Сонсоод нарийн мэдээллийг олох» чадварт хамаарах асуултад буруу хариулсан тул шинэ асуултаар дахин шалгана.');
 // 이름이 표에 없으면 바꾸지 않는다(그 언어 이름을 모른다).
 const unknown='이번 주 숙제예요. 「표에 없는 이름」에서 놓친 답이 있어 새 문항으로 다시 확인해요.';
 assert.equal(tMessage(unknown,'en'),unknown);assert.equal(tMessage(unknown,'ko'),unknown);
});

test('조사는 이름 끝 받침을 따르고, 맞지 않는 조사·모르는 이름·틀 밖 문장은 그대로 두고 기록한다',async()=>{
 // 지금 항목 이름은 모두 받침 없이 끝나(…기) 받침 있는 이름은 시험용 줄로 잰다. 새 모듈 판이라 표를 새로 읽는다.
 STRINGS['position.skill.qa.final']={ko:'낱말 소리 익힘',en:'QA final',mn:'QA эцэс'};
 try{
  const fresh=await import('../world-lang.mjs?qa=josa');
  assert.equal(fresh.tMessage(learningReason({status:'checking',label:'낱말 소리 익힘'}),'en'),'Let’s check ‘QA final’ a little more.');
  assert.equal(fresh.tMessage(learningReason({status:'unseen',label:'낱말 소리 익힘'}),'en'),'You don’t have many records for ‘QA final’ yet. Let’s check it quickly.');
  assert.match(learningReason({status:'checking',label:'낱말 소리 익힘'}),/「낱말 소리 익힘」을 /);
  // 낫표 없는 옛 꼴(11-09까지의 엔진 문장)도 틀 밖 문장이다.
  for(const text of ['「낱말 소리 익힘」를 조금 더 확인해 봐요.','「듣고 세부 정보 찾기」을 조금 더 확인해 봐요.','「듣고 세부 정보 찾기」은 아직 기록이 적어요. 짧게 확인해 봐요.',
   '「조사 — 은/는·이/가」를 조금 더 확인해 봐요.','모르는 문장이에요. 고른 목표와 이어지는 활동이에요.','「{skill}」을(를) 조금 더 확인해 봐요.',
   '최근 놓친 듣고 세부 정보 찾기를 조금 더 연습해 봐요.']){
   assert.equal(fresh.tMessage(text,'en'),text);assert.equal(fresh.tMessage(text,'mn'),text);assert.equal(fresh.tMessage(text,'ko'),text);
   if(HANGUL.test(text))assert.ok(fresh.missingStrings().some(item=>item.key===`msg:${text.slice(0,60)}`&&item.lang==='mn'),text);
  }
 }finally{delete STRINGS['position.skill.qa.final'];}
});

test('관심 이유(world-learning-plan.mjs)도 영어·몽골어로 바뀌고 {label}의 학습 내용은 한국어 그대로다',async()=>{
 const {createWorldLearningPlan}=await import('../../synk-world-app/world-learning-plan.mjs');
 const {recommendActivities}=require('../../../atlas/learning.js');
 const now=Date.parse('2026-10-19T03:00:00.000Z'),plan=fields=>createWorldLearningPlan({settings:{reasons:['travel']},now,recommendActivities,...fields});
 const wanted=plan({answers:{interested:['sit-travel-transport'],notNow:[]}});
 const named=plan({answers:{interested:['sit-travel-transport'],notNow:[]},summary:{skills:[],evidenceComplete:false,asOf:new Date(now).toISOString(),
  concepts:[{id:'sit-travel-transport',kind:'word',label:'교통',status:'checking'}]}});
 assert.equal(tMessage(wanted.reason,'en'),'This practice includes something you said you want to learn more about.');
 assert.equal(tMessage(wanted.reason,'mn'),STRINGS['msg.reasonInterest'].mn);
 assert.equal(tMessage(named.reason,'en'),'This practice is about ‘교통’, which you said you want to learn more about.');
 assert.equal(tMessage(named.reason,'mn'),'Энэ бол таны илүү гүнзгий сурахыг хүссэн «교통» сэдвийн дасгал.');
});

test('기기 언어는 미리 고르기에만 쓰고, 모르는 언어를 영어로 간주하지 않는다',()=>{
 assert.equal(deviceLang(['vi-VN']),null);
 assert.equal(deviceLang(['vi-VN','en-US']),'en');
 assert.equal(deviceLang(['mn-MN']),'mn');
 assert.equal(deviceLang(['mn']),'mn');
 assert.equal(deviceLang(['mn-Mong-CN']),null,'몽골 전통 문자는 키릴 몽골어로 보지 않는다');
 assert.equal(deviceLang(['mn-CN','ko-KR']),'ko');
 assert.equal(deviceLang(['ko-KR','en']),'ko');
 assert.equal(deviceLang([]),null);
});

test('언어를 고르면 이 기기에 남고 html lang이 바뀌며 알림은 바뀔 때 한 번',()=>{
 const heard=[];const stop=onLang(value=>heard.push(value));
 try{
  assert.equal(setLang('mn'),true);
  assert.equal(localStorage.getItem(LANG_KEY),'mn');
  assert.equal(document.documentElement.lang,'mn');
  assert.equal(setLang('mn'),false);
  assert.deepEqual(heard,['mn']);
  assert.equal(t('nav.learn'),'Сурах');
  assert.throws(()=>setLang('es'),TypeError);
  setLang('ko');assert.equal(t('nav.learn'),'배우기');
 }finally{stop();}
});

test('주소의 ?lang=은 저장 없이 이번 화면만 바꾼다',async()=>{
 const saved=globalThis.localStorage,place=globalThis.location;
 globalThis.localStorage=memory();globalThis.location={search:'?lang=en'};
 try{
  const fresh=await import('../world-lang.mjs?qa=url');
  assert.equal(fresh.currentLang(),'en');assert.equal(fresh.hasChosenLang(),false);assert.equal(fresh.suggestedLang(),'en');
  assert.equal(globalThis.localStorage.getItem(LANG_KEY),null);
 }finally{globalThis.localStorage=saved;globalThis.location=place;}
});

test('언어 이름은 그 언어 글자로, 순서는 English · Монгол · 한국어',()=>{
 assert.deepEqual(LANGS,['en','mn','ko']);
 assert.deepEqual(LANG_NAMES,{en:'English',mn:'Монгол',ko:'한국어'});
});

test('1판 표: 모든 줄에 ko·en·mn이 있고 값 자리가 같다',()=>{
 const problems=[];
 for(const [key,entry]of Object.entries(STRINGS)){
  for(const code of LANGS){
   const value=entry[code];
   if(value==null||forms(value).some(text=>typeof text!=='string'||!text.trim()))problems.push(`${key}: ${code} 비어 있음`);
  }
  if(problems.length)continue;
  // 한국어도 {one,other} 꼴을 쓸 수 있다(t()가 모든 언어에서 vars.n으로 고른다 — 「내 위치」 2판의 「모두 혼자 맞혔어요」 줄). 그때는 other의 값 자리로 맞춘다.
  if(typeof entry.ko!=='string'&&!entry.ko.one)problems.push(`${key}: ko.one 없음`);
  const want=slots(typeof entry.ko==='string'?entry.ko:entry.ko.other);
  for(const code of ['en','mn']){
   const value=entry[code];
   if(typeof value==='string'){if(slots(value)!==want)problems.push(`${key}: ${code} 값 자리 ${slots(value)} ≠ ko ${want}`);}
   else{if(slots(value.other)!==want)problems.push(`${key}: ${code}.other 값 자리 다름`);if(!value.one)problems.push(`${key}: ${code}.one 없음`);}
  }
 }
 assert.deepEqual(problems,[]);
 assert.ok(Object.keys(STRINGS).length>500,'1판 범위 글이 표에 있다');
});

test('영어·몽골어 칸에는 한글이 없고, 몽골어는 키릴로 쓴다(브랜드·약어만 라틴)',()=>{
 // 「TOPIK I」·「TOPIK II」는 시험 이름이다(내 위치 판의 TOPIK I 16개 항목, 쓰기 연습의 TOPIK II). PBT·IBT는 시험 방식의 공식 약어다(학습 목표 창).
 // iPhone·iPad는 Apple 제품 이름이다(학습 알림 2단의 아이폰 안내, 10-23). synk.im/world는 학생이 그대로 적어 넣는 주소다(PC 앱 창의 안내).
 // My Seoul Drama는 앱 이름이다(12-07 「두 앱 이름」: 한국어는 나의 서울 드라마, 영어 · 몽골어 화면은 이 이름 그대로).
 // RIVET·NOCTIN은 드라마 속 두 팀의 이름이다(2화 지원서와 같이 영어 · 몽골어 화면은 영어 이름 그대로, 12-16 첫 화면 한 줄).
 const allowed=/\b(?:synk\.im\/world|My Seoul Drama|RIVET|NOCTIN|SYNK|ID|AI|WORLD|TOPIK(?: II| I)?|PBT|IBT|Google|Apple|iPhone|iPad|Unity|PNG|O|X|3D)\b/g;
 const problems=[];
 for(const [key,entry]of Object.entries(STRINGS)){
  for(const code of ['en','mn'])for(const text of forms(entry[code]))if(HANGUL.test(text))problems.push(`${key}: ${code}에 한글`);
  for(const text of forms(entry.mn)){
   const bare=text.replace(/<[^>]+>/g,'').replace(/\{\w+\}/g,'').replace(allowed,'');
   if(/[A-Za-z]/.test(bare))problems.push(`${key}: mn에 라틴 글자 «${bare}»`);
   if(!/[А-Яа-яЁёӨөҮү]/.test(bare)&&/[^\s\d·/{}.,:()-]/.test(bare))problems.push(`${key}: mn에 키릴이 없음`);
  }
  for(const text of forms(entry.en))if(/[А-Яа-яЁёӨөҮү]/.test(text))problems.push(`${key}: en에 키릴`);
 }
 assert.deepEqual(problems,[]);
});

test('msg 줄은 한국어 글이 겹치지 않고, 같은 한국어를 쓰는 화면 줄과 번역이 같다',()=>{
 const seen=new Map(),problems=[];
 for(const [key,entry]of Object.entries(STRINGS)){
  if(!key.startsWith('msg.'))continue;
  if(seen.has(entry.ko))problems.push(`${key}와 ${seen.get(entry.ko)}의 한국어가 같다`);seen.set(entry.ko,key);
 }
 for(const [key,entry]of Object.entries(STRINGS)){
  const msg=seen.get(entry.ko);if(!msg||msg===key)continue;
  for(const code of ['en','mn'])if(JSON.stringify(entry[code])!==JSON.stringify(STRINGS[msg][code]))problems.push(`${key}(${code})가 ${msg}와 다르다`);
 }
 assert.deepEqual(problems,[]);
});

test('표의 한국어가 원문과 같다(설정 스위치·튜터 카드·생활 팩·레슨 목표)',async()=>{
 const {PREF_LABELS}=await import('../world-sound.mjs');
 for(const [name,{title,note}]of Object.entries(PREF_LABELS)){
  assert.equal(STRINGS[`pref.${name}.title`]?.ko,title,name);assert.equal(STRINGS[`pref.${name}.note`]?.ko,note,name);
 }
 const {TUTORS}=await import('../tutor-profiles.mjs');
 for(const tutor of TUTORS){
  const key=field=>STRINGS[`tutor.card.${tutor.id}.${field}`]?.ko;
  assert.equal(STRINGS[`tutor.name.${tutor.id}`]?.ko,tutor.name);
  assert.equal(key('identity'),tutor.card.정체);assert.equal(key('charm'),tutor.card.매력);assert.equal(key('about'),tutor.card.소개);assert.equal(key('weak'),tutor.card.못해요);
  tutor.card.칩.forEach((chip,i)=>assert.equal(key(`chip${i+1}`),chip));
  tutor.card.좋아해요.forEach((like,i)=>assert.equal(key(`like${i+1}`),like));
  assert.ok(key('match'),`${tutor.id} 어울림 한 줄`);
 }
 const {PACKS}=await import('../../synk-world-app/life-content.mjs');
 for(const pack of PACKS){
  assert.equal(STRINGS[`life.packTitle.${pack.id}`]?.ko,pack.title,pack.id);
  assert.equal(STRINGS[`life.packSub.${pack.id}`]?.ko,pack.subtitle,pack.id);
  assert.ok(STRINGS[`life.place.${pack.id}`],pack.id);assert.ok(STRINGS[`life.pack.${pack.id}`],pack.id);
  for(const lesson of pack.lessons){const goal=STRINGS[`life.lessonGoal.${lesson.id}`];if(goal)assert.equal(goal.ko,lesson.goal,lesson.id);}
 }
 // 1판의 첫 레슨들(인사 팩)은 레슨 목표까지 옮겼다.
 for(const lesson of PACKS.find(pack=>pack.id==='greetings').lessons)assert.ok(STRINGS[`life.lessonGoal.${lesson.id}`],lesson.id);
});

const SCREEN_FILES=['../home.mjs','../first-run.mjs','../opening.mjs','../tutor-onboarding.mjs','../home-tutor.mjs','../home-town.mjs','../life-tutor.mjs','../lang-picker.mjs','../../synk-world-app/app-shell.mjs','../../synk-world-app/world-learning-ui.mjs','../../synk-world-app/life-ui.mjs','../../synk-world-app/world-position-ui.mjs','../../synk-world-app/world-writing-practice.mjs'];
test('화면 파일이 t()로 부르는 키는 모두 표에 있다(삼항의 두 키 포함)',()=>{
 const used=new Map();
 for(const file of SCREEN_FILES){
  const source=read(file);
  for(const [,key]of source.matchAll(/\b(?:t|tr|say)\('([a-zA-Z][\w.-]*)'/g))used.set(key,file);
  for(const [,a,b]of source.matchAll(/\b(?:t|tr)\([^()]*?\?\s*'([a-zA-Z][\w.-]*)'\s*:\s*'([a-zA-Z][\w.-]*)'/g)){used.set(a,file);used.set(b,file);}
  for(const [,a,b,c]of source.matchAll(/\b(?:t|tr)\([^()]*?\?\s*'([\w.-]+)'\s*:[^()]*?\?\s*'([\w.-]+)'\s*:\s*'([\w.-]+)'/g))for(const key of [a,b,c])used.set(key,file);
 }
 const missing=[...used].filter(([key])=>!Object.hasOwn(STRINGS,key)).map(([key,file])=>`${file}: ${key}`);
 assert.deepEqual(missing,[]);
 assert.ok(used.size>250,`부르는 키 ${used.size}개`);
});

// 값 자리({total} 등)가 있는 줄을 값 없이 부르면 그 자리가 빈칸으로 보인다(10-21 「배우기」의 내 위치 줄이 「TOPIK I 개 항목」으로 보일 뻔했다).
test('값 자리가 있는 줄은 값 없이 부르지 않는다',()=>{
 const bare=[];
 for(const file of SCREEN_FILES)for(const [,key]of read(file).matchAll(/\b(?:t|tr)\('([a-zA-Z][\w.-]*)'\)/g)){
  const entry=STRINGS[key];
  if(entry&&Object.values(entry).some(value=>forms(value).some(text=>slots(text))))bare.push(`${file}: ${key}`);
 }
 assert.deepEqual(bare,[]);
});

test('한글 만나기의 언어 모듈은 같은 저장 키·언어 목록을 쓴다',async()=>{
 const hangul=await import('../../hangul-stage/lang.mjs');
 assert.equal(hangul.LANG_KEY,LANG_KEY);assert.deepEqual(hangul.LANGS,LANGS);
});

test('몽골어 글꼴: 키릴 조각이 두 곳에 같은 바이트로 있고 글꼴 이름표에 붙어 있다',()=>{
 for(const weight of ['Regular','SemiBold','Bold']){
  const a=readFileSync(new URL(`../assets/SYNKCyrillic-${weight}.woff2`,import.meta.url)),b=readFileSync(new URL(`../../hangul-stage/assets/fonts/SYNKCyrillic-${weight}.woff2`,import.meta.url));
  assert.equal(a.subarray(0,4).toString('latin1'),'wOF2');assert.ok(a.equals(b),`${weight} 사본이 같다`);
 }
 const ui=read('../world-ui.css'),opening=read('../opening.css'),hangul=read('../../hangul-stage/style.css');
 assert.match(ui,/--w-sans:'World Arrow','World Latin','World Cyrillic','World SUIT'/);
 assert.equal((ui.match(/font-family:'World Cyrillic';src:url\(assets\/SYNKCyrillic-\w+\.woff2\)/g)||[]).length,3);
 assert.match(opening,/font-family:OpeningCyrillic,OpeningSUIT/);
 assert.match(hangul,/--w-sans:"World Latin","World Cyrillic",SUIT/);
 for(const css of [ui,opening,hangul])assert.ok(css.includes('unicode-range:U+0400-052F,U+2116'));
});
// 10-21: 몽골어 날짜 자료가 없는 런타임(내장 브라우저에서 확인)은 Intl이 한국어 꼴로 떨어져 몽골어 화면에 「2027년 1월」이 섞였다.
test('몽골어 날짜: 런타임에 몽골어 자료가 없어도 숫자 꼴로 만들고, 짧은 꼴은 ICU 몽골어와 같다',()=>{
 const at=Date.UTC(2026,9,26,5,7);
 assert.equal(lang.mongolianDate(at,{year:'numeric',month:'long'}),'2026 оны 10-р сар');
 assert.equal(lang.mongolianDate(at,{year:'numeric',month:'long',day:'numeric'}),'2026 оны 10-р сарын 26');
 assert.equal(lang.mongolianDate(at,{month:'short',day:'numeric'}),'10-р сарын 26');
 assert.equal(lang.mongolianDate(at,{month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'}),'10-р сарын 26 14:07');
 if(Intl.DateTimeFormat.supportedLocalesOf(['mn-MN']).length)assert.equal(lang.mongolianDate(at,{month:'short',day:'numeric'}),new Intl.DateTimeFormat('mn-MN',{timeZone:'Asia/Seoul',month:'short',day:'numeric'}).format(new Date(at)));
 assert.doesNotMatch(lang.formatDate(at,{year:'numeric',month:'long'},'mn'),/[가-힣]/,'몽골어 화면에 한글 날짜가 없다');
 assert.equal(lang.mongolianDate(at),'2026 оны 10-р сарын 26','꼴을 주지 않으면 연·월·일(Intl 기본처럼)');
 assert.doesNotMatch(lang.formatDate(at,{month:'bogus'},'en'),/[가-힣]/,'꼴이 잘못돼도 영어 화면에 한국어 날짜로 떨어지지 않는다');
});
