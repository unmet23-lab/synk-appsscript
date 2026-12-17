// 학교 사람이 먼저 말 거는 층 — 순수 어댑터(docs/WORLD_학교사람_말걸기_설계_20261109.md v0.3).
// 엔진이 준 값(plan · 생활 기록 · 재확인 · 서울행 장면)을 읽어 사실로 바꾸고, 표에 있는 문장 하나를 고른다.
// - 기록에 있는 말만 한다. 근거가 없거나 모르는 사람이면 조용하다. 실행 중 AI를 부르지 않는다.
// - 오늘 권하는 일은 plan.selected 하나이고 서하가 말한다. 자리 사람은 자기 자리의 사실만 말한다.
// - 말했다는 사실은 학습 근거가 아니다. 저장은 기기의 「말한 기록」 하나뿐이다(createSaidStore).
// 말 고르기 규칙은 atlas/vellum-life.js select와 같다(시험이 같은 입력으로 대조한다). engine을 주면 그 엔진으로 고른다.
import {josa} from './josa.mjs';

export const CONTENT_VERSION='school-people-1';
export const SCOPE=Object.freeze({domain:'LAB',workspace:'world.people',subject:'self'});
export const LANGS=Object.freeze(['ko','en','mn']);
export const LEVELS=Object.freeze(['word','easy','normal']);
const DAY=86400000,MINUTE=60000;
const t=(ko,en,mn)=>Object.freeze({ko,en,mn});
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const list=value=>Array.isArray(value)?value:[];
const goodId=value=>typeof value==='string'&&/^[a-zA-Z0-9_.:-]{1,120}$/.test(value);
const text=value=>typeof value==='string'?value.trim():'';

// ── 사람 일곱 ── met: 만나는 때. gate = 서울행 정문 부스를 지남, scene = 그 회차를 봄(sawEpisode), visit = 그 자리에 처음 감.
// knows: 그 사람이 알 수 있는 사실 종류(knowledge 경계). 국제처 담당자는 학습 기록을 하나도 모른다.
export const SCHOOL_PEOPLE=Object.freeze({
 seoha:{id:'seoha',color:'#FFA98F',room:'cafe',name:t('서하','Seoha','Сөха'),role:t('2학년 · 동아리 카페','Year 2 · Club café','2-р курс · Клубын кафе'),met:{kind:'gate'},
  knows:['memory','back','solo','rechecked','closed','place','scene','resume','returned','due','exam']},
 moon:{id:'moon',color:'#B5DDA4',room:'library',name:t('문지영 교수','Prof. Moon','Мүн Жиён багш'),role:t('지도교수 · 도서관','Your advisor · Library','Удирдагч багш · Номын сан'),met:{kind:'scene',episode:1},knows:['place','scene','due']},
 imo:{id:'imo',color:'#FFB0BE',room:'union',name:t('식당 이모','Cafeteria cook','Цайны газрын эгч'),role:t('학생회관 1층','Student Union, floor 1','Оюутны төв, 1 давхар'),met:{kind:'scene',episode:1},knows:['place','scene','resume']},
 jiho:{id:'jiho',color:'#7ED8C4',room:'board',name:t('지호','Jiho','Жихо'),role:t('3학년 · 학생회','Year 3 · Student council','3-р курс · Оюутны зөвлөл'),met:{kind:'gate'},knows:['place','scene','returned','notice']},
 harin:{id:'harin',color:'#CDB8FF',room:'stage',name:t('하린','Harin','Харин'),role:t('같은 과 동기','Your classmate','Нэг ангийн найз'),met:{kind:'scene',episode:2},knows:['place','scene']},
 taeo:{id:'taeo',color:'#9DCFFF',room:'gate',name:t('태오','Taeo','Тэо'),role:t('3학년 · 정문 밖','Year 3 · Off campus','3-р курс · Хаалганы гадаа'),met:{kind:'scene',episode:1},knows:['place','scene']},
 park:{id:'park',color:'#C3CEE6',room:'office',name:t('박 주임','Officer Park','Пак ажилтан'),role:t('국제처 담당자','International Office','Гадаад харилцааны алба'),met:{kind:'visit',room:'office'},knows:['place','exam']},
});
export const PEOPLE_ORDER=Object.freeze(['seoha','moon','imo','jiho','harin','taeo','park']);
export const ROOM_PERSON=Object.freeze({union:'imo',cafe:'seoha',library:'moon',stage:'harin',board:'jiho',office:'park',gate:'taeo',classroom:'moon'});
export const LEARNING_FACTS=Object.freeze(['memory','back','solo','rechecked','closed','resume','returned','due']);

const sceneIds=arrival=>list(arrival?.scenes).map(scene=>typeof scene==='string'?scene:scene?.id).filter(goodId);
// 마친 화: 진도 기록의 epDone에서 회차 이름(s1e02 …)이고 값이 시각인 칸만 남긴다. 없거나 꼴이 틀리면 빈 묶음이다. 학교 다리(school-host.mjs)도 이것으로 거른다.
export const doneEpisodes=value=>Object.fromEntries(Object.entries(object(value)?value:{}).filter(([id,at])=>/^s1e\d{2}$/.test(id)&&Number.isSafeInteger(at)&&at>=0));
// 회차를 봤나: 그 회차의 장면(s1e01.* …)이 기록에 있거나 그 화를 마친 때가 있다. 2화부터는 장면 이름이 남지 않고 마친 때(epDone)만 남는다.
// 만나는 때 표와 이야기 사건이 같은 규칙을 쓴다.
export function sawEpisode(arrival,episode){
 const head=`s1e${String(episode).padStart(2,'0')}`;
 return sceneIds(arrival).some(id=>id===head||id.startsWith(`${head}.`))||Object.hasOwn(doneEpisodes(arrival?.epDone),head);
}
export function metPerson(npcId,arrival,{seenPlaces=[]}={}){
 const rule=SCHOOL_PEOPLE[npcId]?.met;
 if(!rule)return false;
 if(rule.kind==='gate')return ['card','left'].includes(arrival?.stage)||sceneIds(arrival).length>0;
 if(rule.kind==='visit')return list(seenPlaces).includes(rule.room);
 return sawEpisode(arrival,rule.episode);
}
export const metPeople=(arrival,options)=>PEOPLE_ORDER.filter(id=>metPerson(id,arrival,options));

// ── 금칙 ── 어느 문장에도 나오면 안 되는 말(3절 E). 그리기 직전에 세 언어를 모두 본다.
export const BANNED_PATTERNS=Object.freeze([
 /잘했어|잘 ?했어요|못했어|못 ?했어요|약해요|약하네|부족해요|늘었어요|줄었어요|대단해요|최고예요/,
 /보고 싶었|기다렸|내일 봐요|내일 또 봐|사랑해|데이트|단둘/,
 /빠진 날|연속 ?기록|연속 \d+일|며칠 동안|안 온 지|오랜만이네요/,
 /몇 점|\d+점|등수|등급|급수|\d급 ?(유지|보장|합격)|국립어학원|다른 학생/,
 /마저 하고|봐야 해|해야 해요|해야 합니다|서둘러|밥 먹었어|돈 (있|없)/,
 /몽글|노야|유주|마린|까몽/, // 마스코트 이름(12-17 현역 노야 · 유주, 퇴역한 옛 이름도)
 /well done|good job|great job|you did (great|badly)|missed you|wait(ed|ing) for you|see you tomorrow|streak|days? you missed|your (score|rank|grade)|you('re| are) weak/i,
 /сайн хийлээ|муу хийлээ|чамайг санасан|хүлээсэн|хүлээж байсан|маргааш уулз|дараалсан өдөр|таны оноо|байр эзэл|чи сул|та сул/i,
]);
export const bannedIn=value=>BANNED_PATTERNS.find(pattern=>pattern.test(String(value??'')))||null;
const lineText=line=>line?[line.ko,line.en,line.mn].filter(Boolean).join('\n'):'';

// ── 날짜 ── 기기 날로 센다. tzOffset = UTC보다 몇 분 앞서나(한국 540).
export const deviceOffset=now=>-new Date(now).getTimezoneOffset();
export function dayKey(at,tzOffset=deviceOffset(at)){return new Date(at+tzOffset*MINUTE).toISOString().slice(0,10);}
const dayNumber=key=>/^\d{4}-\d{2}-\d{2}$/.test(key||'')?Math.round(Date.parse(`${key}T00:00:00Z`)/DAY):NaN;
export const daysBetween=(from,to)=>dayNumber(to)-dayNumber(from);
const stamp=value=>typeof value==='number'&&Number.isFinite(value)?value:Date.parse(value);

// ── A. 오늘 할 일 ── 엔진 값 → 문장 종류 열셋. 문장은 세 눈높이(낱말 · 쉬운 말 · 보통)와 세 언어.
export const A_KINDS=Object.freeze(['resume','review-due','retry','supported','review','recent','homework','recheck','exam','interest','prerequisite','next','none']);
// {title} 활동 이름 · {name} 항목 이름. {name|이에요|예요}는 앞 낱말 받침에 맞는 조사다.
export const A_LINES=Object.freeze({
 resume:{word:'‘{title}’ 이어서',easy:'하던 ‘{title}’부터 이어 가요.',normal:'하던 ‘{title}’부터 그 자리에서 이어 가요.',en:'Pick up ‘{title}’ where you left off.',mn:'Эхэлсэн «{title}»-аа үргэлжлүүлье.'},
 'review-due':{word:'다시 볼 말',easy:'다시 볼 말부터 봐요.',normal:'다시 볼 때가 된 말부터 봐요.',en:'Start with the words to review.',mn:'Давтах үгсээсээ эхэлье.'},
 retry:{word:'‘{name}’ 한 번 더',easy:'‘{name}’, 오늘 한 번 더 봐요.',normal:'‘{name}’, 오늘 새 문제로 한 번 더 봐요.',en:'One more look at ‘{name}’ today.',mn:'Өнөөдөр «{name}»-г дахин нэг үзье.'},
 supported:{word:'‘{name}’ 먼저 혼자',easy:'‘{name}’, 오늘은 먼저 혼자 해 봐요.',normal:'‘{name}’, 오늘은 도움 없이 먼저 혼자 해 봐요.',en:'Try ‘{name}’ on your own first today.',mn:'Өнөөдөр «{name}»-г эхлээд өөрөө хийж үзье.'},
 review:{word:'‘{name}’ 다시',easy:'‘{name}’, 오랜만에 다시 봐요.',normal:'‘{name}’, 시간이 좀 지났으니 다시 봐요.',en:'It’s been a while — another look at ‘{name}’.',mn:'«{name}»-г хэсэг хугацааны дараа дахин үзье.'},
 recent:{word:'‘{name}’ 이어서',easy:'‘{name}’, 가볍게 이어 가요.',normal:'혼자 해 본 ‘{name}’, 가볍게 이어 가요.',en:'Carry on lightly with ‘{name}’.',mn:'«{name}»-г хөнгөхөн үргэлжлүүлье.'},
 homework:{word:'이번 주 ‘{name}’',easy:'이번 주에 보기로 한 ‘{name}’{name|이에요|예요}.',normal:'이번 주 계획에 넣어 둔 ‘{name}’{name|이에요|예요}.',en:'‘{name}’ is what you planned for this week.',mn:'Энэ долоо хоногт үзэхээр төлөвлөсөн «{name}».'},
 recheck:{word:'새 문제 짧게',easy:'처음 보는 문제로 짧게 확인해요.',normal:'처음 보는 문제 몇 개로 지금 위치를 짧게 확인해요.',en:'A short check with questions you haven’t seen.',mn:'Өмнө үзээгүй асуултаар товч шалгая.'},
 exam:{word:'시험처럼',easy:'오늘은 시험처럼 풀어 봐요. 점수는 안 매겨요.',normal:'오늘은 시간을 재고 시험처럼 풀어 봐요. 점수는 안 매겨요.',en:'Let’s do it like the real test today. No scores.',mn:'Өнөөдөр шалгалт шиг бодож үзье. Оноо тавихгүй.'},
 interest:{word:'배우고 싶은 ‘{name}’',easy:'더 배우고 싶다고 한 ‘{name}’{name|이에요|예요}.',normal:'더 배우고 싶다고 알려 준 ‘{name}’{name|이에요|예요}.',en:'‘{name}’ — you said you’d like to learn more of this.',mn:'Илүү сурмаар байна гэсэн «{name}».'},
 prerequisite:{word:'한글',easy:'한글부터 해요.',normal:'한글을 먼저 만나고 시작해요.',en:'Hangul first.',mn:'Эхлээд хангыл үсгээ үзье.'},
 next:{word:'‘{title}’',easy:'오늘은 ‘{title}’부터 해요.',normal:'오늘은 이어지는 ‘{title}’부터 해요.',en:'Today, start with ‘{title}’.',mn:'Өнөөдөр «{title}»-аас эхэлье.'},
 none:{word:'학교 구경',easy:'가고 싶은 데부터 가 봐요.',normal:'오늘은 가고 싶은 데부터 가 봐요.',en:'Go wherever you’d like first.',mn:'Хүссэн газраасаа эхлээрэй.'},
});
// plan.reasons의 값 → 문장 종류. 앞줄일수록 먼저 본다(WORLD가 붙인 까닭이 Core의 까닭보다 구체적이다).
export const REASON_KIND=Object.freeze([
 ['progress.resume','resume'],['progress.prerequisite','prerequisite'],['plan.homework','homework'],['plan.recheck','recheck'],['exam.form','exam'],['interest.declared','interest'],
 ['review.due','review-due'],['activity.retry','retry'],['activity.assisted','supported'],
 ['practice.practice','retry'],['practice.retry','retry'],['practice.checking','retry'],['practice.supported','supported'],['practice.review','review'],['practice.recent-independent','recent'],['practice.spent','next'],
 ['progress.next','next'],['goal.declared','next'],['practice.unseen','next'],['history.incomplete','next'],
 ['activity.none','none'],['activity.unavailable','none'],
]);
const STATE_KIND=Object.freeze({practice:'retry',checking:'retry',supported:'supported',review:'review','recent-independent':'recent'});
const NEEDS_NAME=new Set(['retry','supported','review','recent','homework','interest']);
export const PC_CLOSED_ROUTES=Object.freeze(['speaking','drama']);

export function seohaAKind(plan,{native=false,unchosenDays=0}={}){
 const selected=object(plan)?plan.selected:null;
 if(!selected)return 'none';
 if(native&&(PC_CLOSED_ROUTES.includes(selected.route)||PC_CLOSED_ROUTES.includes(selected.gameId)))return 'none';
 if(unchosenDays>=3)return 'none';
 const reasons=new Set(list(plan.reasons));
 for(const [code,kind] of REASON_KIND)if(reasons.has(code)&&!(kind==='next'&&STATE_KIND[plan.state]))return kind;
 return STATE_KIND[plan.state]||'next';
}
const cut=(value,max=60)=>{const s=text(value);return s.length>max?`${s.slice(0,max-1)}…`:s;};
const fill=(source,slots)=>source.replace(/\{(\w+)\|([^|}]*)\|([^}]*)\}/g,(_,key,a,b)=>josa(slots[key]||'',a,b)).replace(/\{(\w+)\}/g,(_,key)=>slots[key]??'');
// 눈높이에 따라 무엇을 위에 두나: 낱말 = 화면 언어 위, 쉬운 말 = 한국어 위 · 번역 아래, 보통 = 번역은 눌러서.
// 번역이 없으면 어느 눈높이든 한국어를 위에 둔다(빈 제목이 나오지 않게).
export function lay(line,lang,level){
 const tr=lang==='ko'?'':line[lang]||'';
 return {...line,text:line.ko,tr,show:lang==='ko'||!tr?'ko':level==='word'?'tr-first':level==='normal'?'tap':'ko-first'};
}
const slotNames=(plan,lang)=>{
 const s=plan?.selected||{},focus=plan?.focusSkillId||plan?.planSkillId;
 const title=cut(s.title||text(s.label).split(' · ')[0]),titleUi=cut(object(s.titleUi)?s.titleUi[lang]:s.titleUi)||title;
 const labels=object(plan?.labels)?plan.labels:{},raw=labels[focus];
 const name=cut(object(raw)?raw.ko:raw)||cut(plan?.focusLabel)||'',nameUi=cut(object(raw)?raw[lang]:'')||name;
 return {title,titleUi,name,nameUi};
};
/** 3절 A 표. 서하가 말하는 「오늘 할 일」 한 줄. 항목 이름을 모르면 활동 이름으로 말한다. */
export function seohaALine(plan,{lang='ko',level='easy',native=false,unchosenDays=0}={}){
 const lv=LEVELS.includes(level)?level:'easy',ln=LANGS.includes(lang)?lang:'ko';
 let kind=seohaAKind(plan,{native,unchosenDays});
 const names=slotNames(plan,ln);
 if((NEEDS_NAME.has(kind)&&!names.name&&!names.title)||(['resume','next'].includes(kind)&&!names.title))kind='none';
 const ko={title:names.title,name:names.name||names.title},ui={title:names.titleUi,name:names.nameUi||names.titleUi};
 const render=k=>({ko:fill(A_LINES[k][lv],ko),en:fill(A_LINES[k].en,ln==='en'?ui:ko),mn:fill(A_LINES[k].mn,ln==='mn'?ui:ko)});
 let line=render(kind);
 if(bannedIn(lineText(line))){kind='none';line=render('none');}
 // 구경을 권하는 말로 바뀌어도(사흘 안 고름 등) 지금 열 수 있는 추천의 입구는 남긴다.
 const open=seohaAKind(plan,{native})!=='none';
 return {id:`A.${kind}`,moment:'A',kind,speaker:'seoha',...lay(line,ln,lv),action:open?plan.selected:null};
}

// ── B · C 문장 표 ── 순간 → 사람 → 종류. 문장이 둘이면 날짜로 고른다(같은 날은 같은 말).
const L=(ko,en,mn,word)=>Object.freeze({ko,en,mn,word:word||ko});
export const LINES=Object.freeze({
 W2:{seoha:{
  independent:[L('{when} ‘{title}’ 혼자 찾았죠.','You found ‘{title}’ on your own {whenEn}.','{whenMn} «{title}»-г өөрөө олсон шүү дээ.','‘{title}’'),L('‘{title}’{title|은|는} {when} 혼자 찾은 말이에요.','‘{title}’ is one you found on your own {whenEn}.','«{title}» бол {whenMnLow} өөрөө олсон үг.','‘{title}’')],
  together:[L('{when} ‘{title}’ 도움 받아 찾았죠.','You found ‘{title}’ with help {whenEn}.','{whenMn} «{title}»-г тусламжтай олсон шүү дээ.','‘{title}’'),L('‘{title}’{title|은|는} {when} 도움 받아 찾은 말이에요.','‘{title}’ is one you found with help {whenEn}.','«{title}» бол {whenMnLow} тусламжтай олсон үг.','‘{title}’')],
  retry:[L('{when} ‘{title}’ 다시 보기로 했죠.','You said you’d look at ‘{title}’ again {whenEn}.','{whenMn} «{title}»-г дахин үзэхээр болсон шүү дээ.','‘{title}’ 다시'),L('‘{title}’{title|은|는} {when} 다시 보기로 한 말이에요.','‘{title}’ is the one you chose to see again {whenEn}.','«{title}» бол {whenMnLow} дахин үзэхээр болсон үг.','‘{title}’ 다시')]}},
 W3:{seoha:{back:[L('다시 왔네요!','You’re back!','Дахиад ирлээ дээ!','안녕하세요!'),L('어서 와요. 다시 왔네요!','Come on in. You’re back!','Тавтай морил. Дахиад ирлээ дээ!','어서 와요!')]}},
 W4:{seoha:{solo:[L('지난번에 본 ‘{title}’, 오늘은 혼자 찾았네요.','‘{title}’ from last time — today you found it on your own.','Өнгөрсөнд үзсэн «{title}»-г өнөөдөр өөрөө оллоо.','‘{title}’ 혼자'),L('‘{title}’, 오늘은 혼자 찾은 말이에요.','‘{title}’ — you found it on your own today.','«{title}»-г өнөөдөр өөрөө олсон шүү.','‘{title}’ 혼자')]}},
 W5:{seoha:{
  d1:[L('며칠 전에 본 ‘{name}’, 오늘 처음 보는 문제에서 혼자 풀었어요.','‘{name}’ from a few days ago — today you solved a new question on your own.','Хэд хоногийн өмнө үзсэн «{name}»-г өнөөдөр шинэ асуулт дээр өөрөө бодлоо.','‘{name}’ 혼자')],
  d7:[L('일주일쯤 전에 본 ‘{name}’, 오늘 처음 보는 문제에서 혼자 풀었어요.','‘{name}’ from about a week ago — today you solved a new question on your own.','Долоо хоног орчмын өмнө үзсэн «{name}»-г өнөөдөр шинэ асуулт дээр өөрөө бодлоо.','‘{name}’ 혼자')],
  d30:[L('한 달쯤 전에 본 ‘{name}’, 오늘 처음 보는 문제에서 혼자 풀었어요.','‘{name}’ from about a month ago — today you solved a new question on your own.','Сар орчмын өмнө үзсэн «{name}»-г өнөөдөр шинэ асуулт дээр өөрөө бодлоо.','‘{name}’ 혼자')]}},
 W6:{seoha:{closed:[L('오늘은 여기까지 해도 돼요.','It’s fine to stop here today.','Өнөөдөр энд хүрээд болно.','오늘 끝'),L('오늘 할 것은 다 봤어요. 쉬어도 돼요.','That’s everything for today. You can rest.','Өнөөдрийнхөө зүйлийг үзэж дууслаа. Амарч болно.','오늘 끝')]}},
 W7:{
  imo:{place:[L('어서 와. 여기선 오늘 쓸 말부터 해.','Come on in. Here we start with the words you’ll use today.','Орж ир. Энд өнөөдөр хэрэглэх үгнээс эхэлдэг юм.','오늘 쓸 말')]},
  seoha:{place:[L('왔어요? 여기서는 주문할 때 쓰는 말을 연습해요.','You made it. Here we practise what you say when ordering.','Ирчихэв үү? Энд захиалахдаа хэлдэг үгсээ дасгалжуулдаг.','주문하는 말')]},
  // 두 자리를 맡은 사람은 자리마다 소개가 다르다(자리 이름이 종류가 된다).
  moon:{library:[L('시험 공부는 도서관에서요. 모르는 거 있으면 언제든지 와요.','Study for the test at the library. Ask me anything, any time.','Шалгалтын хичээлээ номын санд үзээрэй. Мэдэхгүй зүйл байвал хэзээ ч ирж болно.','시험 공부')],
   classroom:[L('우리 반 수업은 여기서 해요. 모르는 거 있으면 언제든지 와요.','Our class meets here. Ask me anything, any time.','Манай ангийн хичээл энд ордог. Мэдэхгүй зүйл байвал хэзээ ч ирж болно.','우리 반 수업')]},
  harin:{place:[L('말하기는 여기서 해. 아무 데나 앉아.','Speaking happens here. Sit anywhere.','Ярианы дасгалыг энд хийдэг. Хаана ч суусан болно.','말하기')]},
  jiho:{place:[L('규정상, 공지는 제가 붙입니다. 다시 볼 말도 여기 있어요.','By the rules, I put up the notices. Words to review are here too.','Дүрмээр бол зарлалыг би наадаг. Давтах үгс ч энд бий.','다시 볼 말')]},
  taeo:{place:[L('학교 밖은 제 담당이에요. 길 잃으면 제 잘못이고요.','Off campus is my department. If you get lost, that’s on me.','Сургуулийн гадна талыг би хариуцдаг. Төөрвөл миний буруу шүү.','학교 밖')]},
  park:{place:[L('국제처 담당 박입니다. 서류 일은 여기서 봐 드립니다.','I’m Park from the International Office. I handle the paperwork here.','Гадаад харилцааны албаны Пак байна. Бичиг баримтын ажлыг энд хийж өгдөг.','서류')]}},
 W8:{
  imo:{s1e01:[L('태오 학생이 오늘도 저기 앉았어. 처음 온 날 생각나네.','Taeo’s sitting over there again. Reminds me of your first day.','Тэо өнөөдөр ч тэнд сууж байна. Анх ирсэн өдөр чинь санаанд орлоо.','처음 온 날')]},
  harin:{s1e02:[L('웬일로 내가 먼저 왔네.','For once I’m here first.','Юу ч болов би түрүүлээд ирчихлээ.','내가 먼저')]},
  jiho:{s1e02:[L('오디션 결과는 일주일 동안 붙어 있습니다.','The audition results stay up for one week.','Сонгон шалгаруулалтын дүн долоо хоногийн турш самбарт байрлана.','오디션 결과')],s1e06:[L('철거 안내문이 붙었습니다. 천천히 읽어 보세요.','There’s a notice about the removal. Take your time reading it.','Буулгах тухай мэдэгдэл наасан байгаа. Аажуухан уншаарай.','안내문')]},
  seoha:{s1e03:[L('오늘 당번 자리 비워 뒀어요. 앞치마는 뒤에 있어요.','Your shift spot is free. The apron’s in the back.','Жижүүрийн чинь байр сул байгаа. Хормогч ард нь бий.','오늘 당번')]}},
 W9:{imo:{resume:[L('하던 거 그대로 있어.','Your lesson is right where you left it.','Хийж байсан зүйл чинь хэвээрээ байгаа.','하던 것')],recent:[L('아까 하던 거 그대로 있어.','What you were doing just now is still here.','Саяхан хийж байсан зүйл чинь хэвээрээ байгаа.','하던 것')]}},
 W10:{jiho:{returned:[L('다시 볼 말 {countKo}{countKo|이에요|예요}.','Words to review: {count}.','Давтах үг: {count}.','다시 볼 말 {countKo}')]}},
 W11:{moon:{due:[L('처음 보는 문제가 하나 준비돼 있어요.','There’s one new question ready for you.','Өмнө үзээгүй нэг асуулт бэлэн байгаа.','새 문제 하나')]}},
 W12:{park:{
   d14:[L('적어 주신 시험일이 1~2주쯤 남았습니다.','Your exam date is about 1–2 weeks away.','Тэмдэглэсэн шалгалтын өдөр 1–2 долоо хоногийн дараа байна.','시험 1~2주 전')],
   d7:[L('적어 주신 시험일이 일주일 안으로 다가왔습니다.','Your exam date is within a week.','Бичиж өгсөн шалгалтын өдөр долоо хоногийн дотор байна.','시험 1주 전')]},
  seoha:{after:[L('시험 어땠어요?','How was the exam?','Шалгалт ямар байв?','시험')]}},
 NOTICE:{jiho:{dday:[L('학생회 공지예요. 오늘은 가고 싶은 데부터 가 보셔도 됩니다.','A note from the student council: feel free to start anywhere today.','Оюутны зөвлөлийн мэдэгдэл: өнөөдөр хүссэн газраасаа эхэлж болно.','학생회 공지')]}},
});
export const W12_ANSWERS=Object.freeze([t('괜찮았어요','It was okay','Гайгүй байсан'),t('잘 모르겠어요','I’m not sure','Сайн мэдэхгүй байна'),t('말하고 싶지 않아요','I’d rather not say','Ярихыг хүсэхгүй байна')]);
// 국제처 설정에서 다시 켤 때 보이는 이름
export const MOMENT_NAMES=Object.freeze({
 A:t('오늘 할 일','Today’s suggestion','Өнөөдрийн санал'),W2:t('어제 본 말','Yesterday’s words','Өчигдрийн үг'),W3:t('다시 왔을 때 인사','Welcome back','Эргэж ирэхэд мэндлэх'),W4:t('혼자 찾은 말','Words found on my own','Өөрөө олсон үг'),
 W5:t('시간이 지나 혼자 푼 것','Solved again later','Хожим өөрөө бодсон'),W6:t('오늘 마무리','Wrapping up','Өдрийг дуусгах'),W7:t('처음 간 자리 소개','First visit','Анхны айлчлал'),W8:t('이야기에서 생긴 일','Story events','Түүхийн үйл явдал'),
 W9:t('하던 레슨','Lesson in progress','Эхэлсэн хичээл'),W10:t('다시 볼 말','Words to review','Давтах үгс'),W11:t('새 문제 준비','New question ready','Шинэ асуулт'),W12:t('시험일','Exam date','Шалгалтын өдөр'),NOTICE:t('학생회 공지','Council notice','Зөвлөлийн мэдэгдэл'),
});
// 순간마다: 보이는 자리 · 먼저 나오는 차례 · 한 번만인지 · 하루 예산을 쓰는지.
export const MOMENTS=Object.freeze({
 W2:{surfaces:['campus','home','return'],priority:60,once:true},
 W3:{surfaces:['campus','home'],priority:70,once:true},
 W4:{surfaces:['campus','home','return'],priority:75,once:true},
 W5:{surfaces:['campus','home','return'],priority:80,once:true},
 W6:{surfaces:['campus','home','return'],priority:90,once:true},
 W7:{surfaces:['room'],priority:65,once:true},
 W8:{surfaces:['room'],priority:62,once:true},
 W9:{surfaces:['room','people'],priority:40,once:false},
 W10:{surfaces:['room','people'],priority:38,once:false},
 W11:{surfaces:['room'],priority:36,once:true,budget:true},
 W12:{surfaces:['room','campus'],priority:34,once:true,budget:true},
 NOTICE:{surfaces:['campus'],priority:95,once:false},
});
const KO_COUNT=['','하나','둘','셋','넷','다섯','여섯','일곱','여덟','아홉','열'];
const WINDOWS=['d1','d7','d30'];
// 이야기 사건: 그 회차를 본 뒤 그 자리 사람이 한 번 말한다. 안 본 회차를 앞지르지 않는다.
export const SCENE_EVENTS=Object.freeze([{episode:1,key:'s1e01',room:'union',npc:'imo'},{episode:2,key:'s1e02',room:'stage',npc:'harin'},{episode:2,key:'s1e02',room:'board',npc:'jiho'},{episode:3,key:'s1e03',room:'cafe',npc:'seoha'},{episode:6,key:'s1e06',room:'board',npc:'jiho'}]);

// ── 사실 ── 엔진 값에서 매번 다시 만든다(저장하지 않는다). knownBy는 그 사실 종류를 알 수 있는 사람이다.
const knowersOf=type=>PEOPLE_ORDER.filter(id=>SCHOOL_PEOPLE[id].knows.includes(type));
export function schoolFacts({plan=null,facts=null,arrival=null,now=Date.now()}={}){
 const f=object(facts)?facts:{},tz=Number.isFinite(f.tzOffset)?f.tzOffset:deviceOffset(now),today=dayKey(now,tz),out=[];
 const add=(type,id,moment,kind,slots={},{knownBy=knowersOf(type),basis=null}={})=>{if(goodId(id)&&!out.some(row=>row.id===id))out.push({id,type,moment,kind,slots,knownBy,basis});};
 const days=object(f.days)?f.days:{},doneToday=Number(days.today?.count)>0||list(days.today?.items).length>0;
 const previous=object(days.previous)?days.previous:null,gap=previous?daysBetween(previous.date,today):NaN;
 const times=list(f.studyTimes).map(stamp).filter(at=>Number.isFinite(at)&&at<=now);
 const lastDay=times.length?dayKey(Math.max(...times),tz):null,studiedToday=doneToday||lastDay===today;
 // W2 어제 본 말(생활 레슨 표현만)
 if(!studiedToday&&gap>=1){
  const item=list(previous.items).find(row=>text(row?.title));
  const kind=item&&({independent:'independent',assisted:'together',guided:'together',together:'together',retry:'retry'})[item.kind];
  if(kind)add('memory',`memory.${previous.date}`,'W2',kind,{title:cut(item.title),when:gap===1?'어제':'지난번',whenEn:gap===1?'yesterday':'last time',whenMn:gap===1?'Өчигдөр':'Өнгөрсөн удаа',whenMnLow:gap===1?'өчигдөр':'өнгөрсөн удаа'},{basis:{source:'life',date:previous.date}});
 }
 // W3 며칠 쉬고 돌아옴 — 며칠인지는 말하지 않는다
 if(lastDay&&!studiedToday&&daysBetween(lastDay,today)>=3)add('back',`back.${lastDay}`,'W3','back',{},{basis:{source:'times',date:lastDay}});
 // W4 앞날 도움 · 다시 → 오늘 혼자
 const earlier=[previous,...list(days.history)].filter(day=>object(day)&&daysBetween(day.date,today)>=1).flatMap(day=>list(day.items).map(item=>({...item,date:day.date})));
 for(const item of list(days.today?.items)){
  if(item?.kind!=='independent'||item.guidedAt||!goodId(item.expressionId)||!text(item.title))continue;
  const before=earlier.find(row=>row.expressionId===item.expressionId&&['assisted','guided','together','retry'].includes(row.kind));
  if(before)add('solo',`solo.${item.expressionId}`,'W4','solo',{title:cut(item.title)},{basis:{source:'life',date:before.date}});
 }
 // W5 · W11 재확인(Temper)
 for(const row of list(f.followups)){
  if(!goodId(row?.id)||!WINDOWS.includes(row.window))continue;
  const name=cut(row.label),at=stamp(row.targetAt);
  // 언제 풀었는지(observedAt)가 있으면 그날, 없으면 확인할 때(targetAt)가 오늘이거나 지났고 오늘 공부한 기록이 있을 때만 오늘 푼 것으로 본다.
  const solvedAt=stamp(row.observedAt),solvedToday=Number.isFinite(solvedAt)?dayKey(solvedAt,tz)===today:Number.isFinite(at)&&(dayKey(at,tz)===today||at<now&&studiedToday);
  if(row.status==='observed'&&row.outcome==='independent-correct'&&name&&solvedToday)
   add('rechecked',`rechecked.${row.id}:${row.window}`,'W5',row.window,{name},{basis:{source:'recheck',date:today}});
  if(row.status==='due'&&row.available===true&&text(row.route))add('due',`due.${row.id}:${row.window}`,'W11','due',{},{basis:{source:'recheck',date:today}});
 }
 // W6 오늘 마무리
 if(days.today?.closed===true)add('closed',`closed.${today}`,'W6','closed',{},{basis:{source:'closed',date:today}});
 // W7 처음 들어간 자리
 if(ROOM_PERSON[f.room]&&(f.firstVisit===true||!list(f.seenPlaces).includes(f.room)))add('place',`place.${f.room}`,'W7',Object.hasOwn(LINES.W7[ROOM_PERSON[f.room]]||{},f.room)?f.room:'place',{},{knownBy:[ROOM_PERSON[f.room]],basis:{source:'place',date:today}});
 // W8 이야기에서 생긴 일
 for(const event of SCENE_EVENTS)if(f.room===event.room&&sawEpisode(arrival,event.episode))add('scene',`scene.${event.key}.${event.room}`,'W8',event.key,{},{knownBy:[event.npc],basis:{source:'scene',episode:event.episode}});
 // W9 하던 생활 레슨
 const resume=object(plan)?plan.resume:null;
 if(object(resume)&&resume.route==='lesson'){
  const at=stamp(resume.startedAt??resume.at),recent=Number.isFinite(at)&&now-at>=0&&now-at<=30*MINUTE;
  add('resume',`resume.${goodId(resume.lessonId)?resume.lessonId:'lesson'}`,'W9',recent?'recent':'resume',{},{basis:{source:'resume',date:Number.isFinite(at)?dayKey(at,tz):today}});
 }
 // W10 다시 볼 말(생활 복습 수). 수를 못 읽으면 내지 않는다
 if(Number.isSafeInteger(f.dueCount)&&f.dueCount>0)add('returned',`returned.${today}`,'W10','returned',{count:String(f.dueCount),countKo:KO_COUNT[f.dueCount]||`${f.dueCount}개`},{basis:{source:'review',date:today}});
 // W12 본인이 알려 준 시험일 — 앞은 담당자, 뒤는 서하
 const exam=/^\d{4}-\d{2}-\d{2}$/.test(f.examDate||'')?f.examDate:null,left=exam?daysBetween(today,exam):NaN;
 if(left>=8&&left<=14)add('exam',`exam.${exam}.d14`,'W12','d14',{},{knownBy:['park'],basis:{source:'exam',date:exam}});
 if(left>=1&&left<=7)add('exam',`exam.${exam}.d7`,'W12','d7',{},{knownBy:['park'],basis:{source:'exam',date:exam}});
 if(left<0&&left>=-14)add('exam',`exam.${exam}.after`,'W12','after',{},{knownBy:['seoha'],basis:{source:'exam',date:exam}});
 if(f.dDay===true)add('notice',`notice.${today}`,'NOTICE','dday',{},{knownBy:['jiho'],basis:{source:'notice',date:today}});
 return out;
}

// ── 고르기 ── atlas/vellum-life.js select와 같은 규칙(없는 사실 → 모르는 사람 → 조건 → 이미 한 말 → 우선순위).
export function toEvents(facts,receipts=[]){
 let seq=0;const events=[];
 for(const fact of facts)events.push({schema:1,id:fact.id,scope:{...SCOPE},seq:++seq,type:'life.fact',factType:fact.type,causes:[],revisions:{},knownBy:[...fact.knownBy]});
 list(receipts).forEach((row,i)=>events.push({schema:1,id:`said.${i}`,scope:{...SCOPE},seq:++seq,type:'life.delivered',reactionId:row.semanticKey,deliveryId:`said.${i}`,npcId:row.npcId,semanticKey:row.semanticKey,sourceIds:[...row.sourceIds],revisions:{},contentVersion:row.contentVersion||CONTENT_VERSION,mode:'text'}));
 return events;
}
export function projectFacts(facts,receipts=[]){
 const knowledge={};
 for(const fact of facts)for(const npc of fact.knownBy)(knowledge[npc]||=[]).push(fact.id);
 return {facts:facts.map(fact=>({id:fact.id})),knowledge,deliveries:list(receipts).map(row=>({npcId:row.npcId,semanticKey:row.semanticKey,sourceIds:[...row.sourceIds]}))};
}
export function selectCandidate({trail,npcId,conditions={},candidates}){
 const out={status:'unavailable',selected:null,eligible:[],rejected:[]};
 if(!Object.hasOwn(trail.knowledge,npcId)){out.rejected=candidates.map(c=>({id:c.id,reason:'unknown-npc'}));return out;}
 const known=trail.knowledge[npcId],ids=new Set(trail.facts.map(fact=>fact.id));
 for(const c of candidates){
  let reason=null;
  if(c.sourceIds.some(id=>!ids.has(id)))reason='source-missing';
  else if(c.sourceIds.some(id=>!known.includes(id)))reason='npc-unaware';
  else if(Object.entries(c.conditions).some(([key,value])=>conditions[key]!==value))reason='condition-unmet';
  else if(c.once&&trail.deliveries.some(d=>d.npcId===npcId&&d.semanticKey===c.semanticKey&&d.sourceIds.length===c.sourceIds.length&&c.sourceIds.every(id=>d.sourceIds.includes(id))))reason='already-delivered';
  if(reason)out.rejected.push({id:c.id,reason});else out.eligible.push(c);
 }
 out.eligible.sort((a,b)=>b.priority-a.priority||(a.id<b.id?-1:a.id>b.id?1:0));
 if(out.eligible.length){out.status='ready';out.selected=out.eligible[0];}
 return out;
}
const candidateOf=fact=>({id:`${fact.moment}.${fact.id}`,semanticKey:fact.moment.toLowerCase(),sourceIds:[fact.id],requiredRevisions:{},conditions:MOMENTS[fact.moment].budget?{budget:true}:{},priority:MOMENTS[fact.moment].priority,once:MOMENTS[fact.moment].once,contentRef:`${fact.moment}.${fact.kind}`,actionRef:'none'});
function renderFact(fact,npcId,{lang,level,today}){
 const rows=LINES[fact.moment]?.[npcId]?.[fact.kind];
 if(!rows?.length)return null;
 const row=rows[dayNumber(today)%rows.length];
 return {id:`${fact.moment}.${npcId}.${fact.kind}`,moment:fact.moment,kind:fact.kind,speaker:npcId,...lay({ko:fill(level==='word'?row.word:row.ko,fact.slots),en:fill(row.en,fact.slots),mn:fill(row.mn,fact.slots)},lang,level)};
}

/**
 * 이 화면에서 이 사람이 할 말 하나.
 * surface: 'campus'(첫 화면) · 'home'(오늘의 하루) · 'room'(자리 안) · 'people'(학교 사람 벽) · 'return'(활동을 마치고 돌아옴)
 * facts: {owner, expectedOwner, readState, room, firstVisit, seenPlaces, days, studyTimes, followups, dueCount, examDate, dDay, unchosenDays, tzOffset}
 * 돌려주는 status: ready(말 있음) · quiet(말 없음) · off(사람 말 끔) · unmet(아직 안 만남) · unavailable(기록을 못 읽음)
 * reason · action은 사람 말과 상관없이 늘 준다(이유 한 줄과 기능 입구는 남는다).
 */
export function selectSchoolSpeech({surface='campus',npcId='seoha',plan=null,facts=null,arrival=null,receipts=[],mutedMoments=[],peopleEnabled=true,lang='ko',level='easy',now=Date.now(),native=false,engine=null}={}){
 const base={status:'quiet',speaker:null,line:null,moment:null,receipt:null,basis:null,answers:null,rejected:[],reason:text(plan?.reason),action:plan?.selected||null};
 const f=object(facts)?facts:{},muted=new Set(list(mutedMoments));
 if(peopleEnabled===false)return {...base,status:'off'};
 const first=surface==='campus'||surface==='home';
 // 첫 화면 · 쪽지 · 돌아온 때는 서하. 공지 날의 첫 화면만 지호.
 const who=surface==='campus'&&f.dDay===true?'jiho':first||surface==='return'?'seoha':npcId;
 if(!SCHOOL_PEOPLE[who])return base;
 // 기록을 못 읽은 것을 「아직 안 만남」으로 보지 않게 이것부터 본다.
 if((f.expectedOwner!==undefined&&f.owner!==f.expectedOwner)||['unreadable','conflict'].includes(f.readState))return {...base,status:'unavailable'};
 if(!metPerson(who,arrival,{seenPlaces:f.seenPlaces}))return {...base,status:'unmet'};
 const lv=LEVELS.includes(level)?level:'easy',ln=LANGS.includes(lang)?lang:'ko';
 const fallback=()=>{
  // 공지 날에 지호가 조용하면(공지를 꺼 둠) 서하의 오늘 할 일로 돌아간다.
  if(!first||(who!=='seoha'&&surface!=='campus')||muted.has('A')||!metPerson('seoha',arrival,{seenPlaces:f.seenPlaces}))return base;
  const line=seohaALine(plan,{lang:ln,level:lv,native,unchosenDays:Number(f.unchosenDays)||0});
  return {...base,status:'ready',speaker:'seoha',line,moment:'A',action:line.action,basis:{source:'plan',reason:text(plan?.reason),reasonUi:object(plan?.reasonUi)?plan.reasonUi:null}};
 };
 try{
  const tz=Number.isFinite(f.tzOffset)?f.tzOffset:deviceOffset(now),today=dayKey(now,tz);
  const all=schoolFacts({plan,facts:f,arrival,now}),byId=new Map(all.map(fact=>[fact.id,fact]));
  const offered=all.filter(fact=>MOMENTS[fact.moment].surfaces.includes(surface)&&!muted.has(fact.moment));
  // 오늘 사실에 없는 영수증은 뺀다 — 남기면 Trail Life 투영이 선다.
  const live=list(receipts).filter(row=>goodId(row?.npcId)&&goodId(row?.semanticKey)&&list(row.sourceIds).length&&row.sourceIds.every(id=>byId.get(id)?.knownBy.includes(row.npcId)));
  const conditions={budget:!list(receipts).some(row=>row?.day===today&&['w11','w12'].includes(row?.semanticKey))};
  const candidates=offered.map(candidateOf);
  const pick=engine?engine.VellumLife.select({scope:{...SCOPE},trail:engine.TrailLife.summarize(toEvents(all,live),{scope:{...SCOPE}}),npcId:who,currentRevisions:{},conditions,candidates})
   :selectCandidate({trail:projectFacts(all,live),npcId:who,conditions,candidates});
  // 우선순위대로 보되, 그 사람 문장이 없거나 금칙에 걸리면 다음 것으로 간다.
  for(const candidate of list(pick.eligible)){
   const fact=byId.get(candidate.sourceIds[0]),line=fact&&renderFact(fact,who,{lang:ln,level:lv,today});
   if(!line||bannedIn(lineText(line)))continue;
   return {...base,status:'ready',speaker:who,line,moment:fact.moment,basis:fact.basis,rejected:pick.rejected,
    answers:fact.moment==='W12'&&fact.kind==='after'?W12_ANSWERS:null,
    receipt:{npcId:who,semanticKey:fact.moment.toLowerCase(),sourceIds:[fact.id],contentVersion:CONTENT_VERSION,day:today}};
  }
  return {...fallback(),rejected:pick.rejected};
 }catch{return fallback();}
}

// ── D. 물으면 답하는 줄 ── 자유 입력 없이 정해 둔 질문. 평가어 없이 사실만.
export const ASK_QUESTIONS=Object.freeze([
 {id:'today',...t('오늘 뭐 해요?','What’s on today?','Өнөөдөр юу хийх вэ?')},
 {id:'why',...t('왜 이걸 해요?','Why this one?','Яагаад үүнийг хийх вэ?')},
 {id:'how',...t('나 잘하고 있어요?','How am I doing?','Би хэр явж байна?')},
 {id:'stop',...t('이런 말 그만','Stop saying this','Ийм үг хэлэхээ боль')},
]);
export const ASK_BASIS=Object.freeze({id:'basis',...t('이 말을 왜 했어요?','Why did you say this?','Яагаад ингэж хэлсэн бэ?')});
export const STATUS_TEXT=Object.freeze({
 'recent-independent':t('최근 혼자 해냄','Recently done on your own','Саяхан өөрөө хийсэн'),claimed:t('직접 표시함','Marked as known','Мэддэг гэж тэмдэглэсэн'),practice:t('오늘 한 번 더','One more look today','Өнөөдөр дахин нэг'),review:t('다시 볼 때','Time to look again','Дахин үзэх үе'),
});
export const shortDate=key=>{const [,m,d]=/^\d{4}-(\d{2})-(\d{2})$/.exec(key||'')||[];return m?t(`${Number(m)}월 ${Number(d)}일`,`${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m-1]} ${Number(d)}`,`${Number(m)}-р сарын ${Number(d)}`):t('','','');};
export function basisText(speech){
 const b=speech?.basis;
 if(!b)return t('지금 보이는 말이 없어요.','There’s nothing showing right now.','Одоогоор харагдаж буй үг алга.');
 const d=shortDate(b.date);
 switch(b.source){
  case 'life':return t(`${d.ko} 생활 레슨 기록에 있는 말이에요.`,`It’s in your daily-life lesson record from ${d.en}.`,`${d.mn}-ны амьдралын хичээлийн тэмдэглэлд байгаа үг.`);
  case 'times':return t('지난번 공부한 날 기록을 보고 한 인사예요.','A greeting based on when you last studied.','Өмнө хичээллэсэн өдрийн тэмдэглэлээс мэндэлсэн юм.');
  case 'recheck':return t(`${d.ko} 다시 확인 기록을 보고 한 말이에요.`,`Based on your recheck record from ${d.en}.`,`${d.mn}-ны дахин шалгалтын тэмдэглэлээс хэлсэн.`);
  case 'closed':return t('오늘 마무리하기를 눌러서 한 말이에요.','Because you chose to wrap up today.','Өнөөдрөө дуусгах товчийг дарсан болохоор хэлсэн.');
  case 'exam':return t(`직접 적어 준 시험일 ${d.ko}을 보고 한 말이에요.`,`Based on the exam date you wrote down, ${d.en}.`,`Өөрөө бичсэн шалгалтын өдөр, ${d.mn}-наас хэлсэн.`);
  case 'scene':return t(`${b.episode}화 이야기를 봐서 한 말이에요.`,`Because you’ve seen episode ${b.episode}.`,`${b.episode}-р ангийг үзсэн болохоор хэлсэн.`);
  case 'plan':return b.reason&&!bannedIn(lineText({ko:b.reason,...b.reasonUi}))?t(b.reason,text(b.reasonUi?.en)||b.reason,text(b.reasonUi?.mn)||b.reason):t('오늘 추천을 보고 한 말이에요.','Based on today’s suggestion.','Өнөөдрийн саналаас хэлсэн.');
  default:return t('이 자리에 있는 기록을 보고 한 말이에요.','Based on what’s recorded at this place.','Энэ газрын тэмдэглэлээс хэлсэн.');
 }
}
/** position: [{name, status, nameUi?}] — 국제처 「내 위치」와 같은 상태 값. 돌려주는 kind: say · facts · mute */
export function askSeoha(question,{plan=null,position=[],speech=null,lang='ko',level='easy',native=false,facts=null}={}){
 if(question==='today'){const line=seohaALine(plan,{lang,level,native,unchosenDays:Number(facts?.unchosenDays)||0});return {kind:'say',line,action:line.action};}
 if(question==='why'){
  const reason=text(plan?.reason),ui=object(plan?.reasonUi)?plan.reasonUi:{},known=!!plan?.selected&&!!reason;
  if(known)return {kind:'say',action:null,line:bannedIn(lineText({ko:reason,en:text(ui.en),mn:text(ui.mn)}))?t('오늘 추천으로 고른 일이에요.','It’s what was picked for today.','Өнөөдрийн санал болгосон зүйл.'):t(reason,text(ui.en)||reason,text(ui.mn)||reason)};
  return {kind:'say',action:null,line:t('아직 기록이 적어요. 가고 싶은 데부터 가도 돼요.','There isn’t much on record yet, so start wherever you like.','Одоохондоо тэмдэглэл цөөн тул хүссэн газраасаа эхэлж болно.')};
 }
 if(question==='how'){
  const rows=list(position).filter(row=>text(row?.name)&&!bannedIn(row.name));
  const solo=rows.filter(row=>row.status==='recent-independent').slice(0,2),again=rows.filter(row=>['practice','review'].includes(row.status)).slice(0,1);
  if(solo.length<2||again.length<1)return {kind:'say',action:null,line:t('아직 잘 몰라요. 몇 번 더 해 보면 말해 줄게요.','I don’t know yet. A few more tries and I can tell you.','Одоохондоо сайн мэдэхгүй байна. Хэд дахин хийвэл хэлж өгье.')};
  return {kind:'facts',facts:[...solo,...again].map(row=>({name:row.name,nameUi:row.nameUi||null,status:row.status,text:STATUS_TEXT[row.status]})),
   more:t('자세한 건 내 위치에 있어요','More in My level','Дэлгэрэнгүй нь «Миний түвшин»-д бий')};
 }
 if(question==='stop')return {kind:'mute',moment:speech?.moment||null,line:t('알겠어요. 이 말은 이제 안 할게요.','Okay. I won’t say this anymore.','За. Энэ үгийг дахиж хэлэхгүй.'),note:t('다시 켜는 곳은 국제처 설정이에요.','You can turn it back on in the International Office settings.','Гадаад харилцааны албаны тохиргооноос дахин асааж болно.')};
 if(question==='basis')return {kind:'say',line:basisText(speech),action:null};
 return null;
}

// ── 말한 기록 ── 이 기기에만. 표현 글 · 답 · 점수를 싣지 않는다. 주인마다 따로.
export const SAID_PREFIX='synk.world.said.v1:';
export const SAID_MAX=200,SAID_DAYS=90,ACK_MS=1000,ACK_STEP_MS=100;
const cleanReceipt=row=>object(row)&&goodId(row.npcId)&&goodId(row.semanticKey)&&list(row.sourceIds).length>0&&row.sourceIds.length<=8&&row.sourceIds.every(goodId)&&/^\d{4}-\d{2}-\d{2}$/.test(row.day||'')
 ?{npcId:row.npcId,semanticKey:row.semanticKey,sourceIds:[...row.sourceIds],contentVersion:goodId(row.contentVersion)?row.contentVersion:CONTENT_VERSION,day:row.day}:null;
const REPEATS=new Set(Object.keys(MOMENTS).filter(key=>!MOMENTS[key].once).map(key=>key.toLowerCase()));
/** 같은 말의 영수증은 가장 새 것 하나만 둔다. 200줄을 넘으면 여러 번 말해도 되는 말(W9 · W10 · 공지)의 옛것부터 빼서, 한 번만 하는 말의 영수증을 지킨다. */
export function pruneReceipts(rows,today){
 const latest=new Map();
 for(const row of list(rows).map(cleanReceipt)){
  if(!row||daysBetween(row.day,today)>SAID_DAYS||daysBetween(row.day,today)<-1)continue;
  const id=JSON.stringify([row.npcId,row.semanticKey,row.sourceIds]);latest.delete(id);latest.set(id,row);
 }
 const kept=[...latest.values()];let over=kept.length-SAID_MAX;
 return (over>0?kept.filter(row=>!(over>0&&REPEATS.has(row.semanticKey)&&over--)):kept).slice(-SAID_MAX);
}
/** storage: localStorage 꼴({getItem,setItem,removeItem}). owner: 이 기록의 주인(계정 열쇠 또는 'guest'). 못 읽고 못 써도 기능은 그대로다. */
export function createSaidStore(storage,owner,{now=()=>Date.now(),tzOffset}={}){
 const key=`${SAID_PREFIX}${owner}`,today=()=>dayKey(now(),tzOffset??deviceOffset(now()));
 let pending=[];
 const read=()=>{try{const value=JSON.parse(storage.getItem(key)||'[]');return Array.isArray(value)?value:[];}catch{return [];}};
 const merged=()=>pruneReceipts([...read(),...pending],today());
 const add=receipt=>{const row=cleanReceipt(receipt);if(!row)return false;pending.push(row);return true;};
 return {
  key,owner,list:merged,add,
  /** 화면을 떠날 때 묶어서 쓴다. */
  flush(){if(!pending.length)return true;try{storage.setItem(key,JSON.stringify(merged()));pending=[];return true;}catch{return false;}},
  drop(){pending=[];try{storage.removeItem(key);}catch{}},
  /** 줄이 끊기지 않고 1초 보였을 때만 말한 것으로 센다(render_ack). 탭이 숨거나 다른 층에 가려지면 처음부터 다시 센다. 돌려준 함수를 부르면 그만둔다. */
  ackAfter(receipt,{ms=ACK_MS,visible=()=>true,ownerNow=()=>owner,timer=setTimeout,clear=clearTimeout,clock=()=>performance.now(),doc=globalThis.document}={}){
   if(!receipt)return ()=>{};
   let id,since=null,done=false;
   const stop=()=>{done=true;clear(id);doc?.removeEventListener('visibilitychange',hid);};
   const hid=()=>{if(!visible())since=null;};
   const step=()=>{
    if(done)return;
    if(ownerNow()!==owner){stop();return;}
    if(!visible())since=null;
    else{since??=clock();if(clock()-since>=ms){stop();add(receipt);return;}}
    id=timer(step,ACK_STEP_MS);
   };
   doc?.addEventListener('visibilitychange',hid);step();
   return stop;
  },
 };
}
