#!/usr/bin/env node
// 새솔대학교 도서관의 「4급 문형 연습」 문항 은행(experiences/school-front/data/topik4-bank.json)을 만든다.
//   node tools/build-school-topik4.mjs --write   원본에서 다시 쓴다
//   node tools/build-school-topik4.mjs --check   파일이 원본과 같은지만 본다(다르면 1로 끝난다)
// 읽기만 하는 원본: strata/topik-ii.grammar.json(국립국어원 등급 목록의 4급 문형 67개) · experiences/topik-items/items/tii-g4-{a,b}.json(134문항) ·
// packages/atlas/map/tags/topik-items.json(문항의 주 문형 — units의 첫 칸). 문형마다 문항이 둘보다 적으면 만들지 않고 멈춘다.
// 싣는 것: AI 2중 검수를 통과한 문항의 화면용 칸만. 검수 기록(검수한 모델 · 날짜 · 지적)은 원본에만 둔다.
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {contentHash,reviewOutcome} from '../experiences/topik-items/validate.mjs';
import {josa} from '../experiences/school-front/josa.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const BANK_FILE=join(root,'experiences/school-front/data/topik4-bank.json');
export const BANK_VERSION='school-topik4-1';
export const FORM_COUNT=67,ITEM_COUNT=134,MIN_ITEMS=2;
export const CATEGORY_COUNTS=Object.freeze({'조사':13,'연결어미':17,'종결어미':11,'표현':26});
// 원본 묶음마다 AI 2중 검수를 통과한 문항 수. 수가 바뀌면 사람이 보고 여기도 고친다.
const BATCHES=Object.freeze({'tii-g4-a':86,'tii-g4-b':48});
// 공개 파일에 나오면 안 되는 말(내부 검수 모델 · 검수 칸 · 금지 표현)
// 영어 이름은 낱말 앞뒤가 갈릴 때만 본다(octopus는 걸리지 않고 opus-5, GPT6는 걸린다).
export const FORBIDDEN=/(?:^|[^a-z])(?:claude|gemini|fable|opus|sonnet|haiku|carbon|argon|gpt)(?![a-z])|"review"|reviewStatus|rubric|국립어학원|4급 ?보장|유지 ?보장|예상 ?급수/i;

const t=(ko,en,mn)=>({ko,en,mn});
// 시즌 1 꿈 장면 ④~⑦과 4급 문형(docs/WORLD_TOPIK4급_기출반영_설계_20261120.md 5-1절). 두 꿈은 사건이 다르고 문형은 같다.
// 장면의 자리 · 할 일은 설계 표 그대로이고, line은 그 장면에서 그 문형으로 할 말이다.
export const DREAM_SCENES=Object.freeze([
 {id:'formal',no:4,episode:7,title:t('격식 자리','A formal setting','Албан ёсны уулзалт'),
  idol:t('축제 저녁 식사에서 위원장의 물음에 답해요.','At the festival dinner, you answer the committee chair.','Баярын оройн зоог дээр хорооны даргын асуултад хариулна.'),
  actor:t('영상관 로비에서 초청 손님에게 나를 알려요.','In the cinema lobby, you introduce yourself to an invited guest.','Кино театрын үүдний танхимд уригдсан зочинд өөрийгөө танилцуулна.'),
  forms:{
   S466:{idol:t('올해는 앞자리를 학교 분들께 드린대요.','I hear the front seats are for people from our school this year.','Энэ жил урд суудлыг манай сургуулийнханд өгнө гэнэ.'),
    actor:t('오늘 상영이 끝나면 손님들도 남아 이야기를 나누신대요.','I hear the guests will stay and talk after today’s screening.','Өнөөдрийн үзүүлбэрийн дараа зочид ч үлдэж ярилцана гэнэ.')},
   S436:{idol:t('위원장님도 예전에 이 무대에 서셨다면서요?','I heard you once stood on this stage too — is that right?','Дарга та ч өмнө нь энэ тайзан дээр гарч байсан гэл үү?'),
    actor:t('이 영화를 먼저 보셨다면서요?','I heard you’ve already seen this film — is that right?','Та энэ киног түрүүлээд үзсэн гэл үү?')},
   S426:{idol:t('처음에는 멤버들이 다 다르게 움직이더니 이제는 발이 맞아요.','At first the members moved differently, and now their steps match.','Эхэндээ гишүүд бүгд өөр өөр хөдөлж байснаа одоо хөл нь нийлдэг болсон.'),
    actor:t('하린이 첫날에는 대본만 보더니 이제는 먼저 눈을 맞춰요.','On day one Harin only looked at the script, and now she makes eye contact first.','Жүжигчин найз Харин эхний өдөр зөвхөн зохиолоо харж байснаа одоо эхэлж харц тулгардаг болсон.')},
   S446:{idol:t('인사드리는 김에 저희 노래도 한 줄 들려 드릴게요.','While I’m greeting you, let me share one line of our song.','Мэндчилсэн дээрээ дуунаасаа нэг мөр сонсгоё.'),
    actor:t('오신 김에 포스터도 보고 가세요.','Since you’re here, please take a look at the poster too.','Нэгэнт ирснийх зурагт хуудсыг маань ч үзээд яваарай.')}}},
 {id:'schedule',no:5,episode:7,title:t('일정 변경 보고','Reporting a schedule change','Хуваарийн өөрчлөлт мэдээлэх'),
  idol:t('공연장 문 앞에서 리허설 동선을 줄이는 대안을 내요.','Outside the hall, you suggest a shorter rehearsal route.','Тоглолтын танхимын үүдэнд бэлтгэлийн хөдөлгөөнийг цөөлөх санал гаргана.'),
  actor:t('대본 읽는 방에서 녹음 날짜를 옮기는 대안을 내요.','In the script room, you suggest moving the recording date.','Зохиол уншдаг өрөөнд бичлэгийн өдрийг өөрчлөх санал гаргана.'),
  forms:{
   S454:{idol:t('갑자기 비가 오는 바람에 무대 확인이 늦어졌습니다.','It suddenly rained, so the stage check ran late.','Гэнэт бороо орсноос болж тайз шалгах ажил хоцорлоо.'),
    actor:t('녹음기가 꺼지는 바람에 첫 장면이 빠졌습니다.','The recorder switched off, so the first scene is missing.','Бичлэгийн төхөөрөмж унтарчихсанаас болж эхний хэсэг дутуу үлдлээ.')},
   S451:{idol:t('시간이 줄어든 탓에 동선을 그대로 쓰기 어렵습니다.','Because our time was cut, it’s hard to keep the same route.','Цаг багассанаас болж хөдөлгөөнөө хэвээр үлдээхэд хэцүү байна.'),
    actor:t('방이 겹친 탓에 오늘은 녹음하기 어렵습니다.','Because the room was double-booked, we can’t record today.','Өрөө давхцсанаас болж өнөөдөр бичлэг хийхэд хэцүү байна.')},
   S420:{idol:t('동선을 줄이더라도 마지막 인사는 남기고 싶습니다.','Even if we cut the route, I’d like to keep the final bow.','Хөдөлгөөнөө цөөлсөн ч төгсгөлийн мэндчилгээг үлдээмээр байна.'),
    actor:t('날짜를 옮기더라도 다 같이 녹음하고 싶습니다.','Even if we move the date, I’d like us all to record together.','Өдрөө өөрчилсөн ч бүгдээрээ хамт бичүүлмээр байна.')},
   S424:{idol:t('순서표를 고치고서 바로 알려 드리겠습니다.','I’ll fix the running order and then let you know right away.','Дарааллаа засаад тэр даруй мэдэгдье.'),
    actor:t('모두에게 물어보고서 날짜를 정하겠습니다.','I’ll ask everyone first and then set the date.','Бүгдээс асуусны дараа өдрөө товлоё.')}}},
 {id:'interview',no:6,episode:8,title:t('인터뷰','Interview','Ярилцлага'),
  idol:t('라디오 부스에서 질문에 답해요.','You answer questions in the radio booth.','Радиогийн өрөөнд асуултад хариулна.'),
  actor:t('기자 간담회에서 질문에 답해요.','You answer questions at a press meeting.','Сэтгүүлчидтэй хийсэн уулзалт дээр асуултад хариулна.'),
  forms:{
   S408:{idol:t('첫 무대치고 많이 떨지는 않았어요.','For a first stage, I wasn’t that nervous.','Анхны тайз гэхэд тийм ч их сандраагүй.'),
    actor:t('첫 작품치고 대사가 많은 편이었어요.','For a first film, I had quite a lot of lines.','Анхны бүтээл гэхэд үг нэлээд олон байсан.')},
   S428:{idol:t('친구에게 말하듯이 노래하려고 했어요.','I tried to sing as if I were talking to a friend.','Найздаа ярьж байгаа юм шиг дуулахыг хичээсэн.'),
    actor:t('일기를 쓰듯이 대본에 밑줄을 그었어요.','I underlined the script as if I were writing a diary.','Өдрийн тэмдэглэл бичиж байгаа юм шиг зохиолынхоо доогуур зурсан.')},
   S449:{idol:t('다섯이 이제는 한 사람인 듯 움직여요.','The five of us now move as if we were one person.','Тавуулаа одоо нэг хүн мэт хөдөлдөг.'),
    actor:t('그 장면은 제 이야기인 듯 가까웠어요.','That scene felt close, as if it were my own story.','Тэр хэсэг миний өөрийн түүх мэт ойр санагдсан.')},
   S462:{idol:t('무대 순서는 조원들의 투표에 의하여 정해졌어요.','The stage order was decided by our group’s vote.','Тайзны дарааллыг багийнхны саналаар тогтоосон.'),
    actor:t('상영 순서는 심사 결과에 의하여 정해졌어요.','The screening order was decided by the judges’ results.','Үзүүлэх дарааллыг шүүгчдийн дүнгээр тогтоосон.')}}},
 {id:'stage',no:7,episode:8,title:t('무대 인사 3분','A three-minute stage greeting','Тайзны гурван минутын мэндчилгээ'),
  idol:t('쇼케이스 무대에서 인사해요.','You greet the audience at the showcase.','Шоу тоглолтын тайзнаас мэндчилнэ.'),
  actor:t('시사회 무대에서 인사해요.','You greet the audience at the premiere.','Нээлтийн үзүүлбэрийн тайзнаас мэндчилнэ.'),
  forms:{
   S411:{idol:t('신인으로서 처음 인사드립니다.','I greet you for the first time as a new artist.','Шинэ уран бүтээлчийн хувьд анх удаа мэндчилж байна.'),
    actor:t('신인 배우로서 처음 인사드립니다.','I greet you for the first time as a new actor.','Шинэ жүжигчний хувьд анх удаа мэндчилж байна.')},
   S429:{idol:t('연습할수록 이 노래가 더 좋아졌습니다.','The more we practised, the more I loved this song.','Бэлдэх тусам энэ дуунд улам дуртай болсон.'),
    actor:t('읽을수록 이 사람이 더 궁금해졌습니다.','The more I read, the more curious I became about this person.','Унших тусам энэ хүнийг улам ихээр мэдэхийг хүссэн.')},
   S416:{idol:t('제 말로 노래하고자 이 자리에 섰습니다.','I’m standing here because I want to sing in my own words.','Өөрийнхөө үгээр дуулахыг хүсэж энд зогсож байна.'),
    actor:t('제 목소리로 이야기하고자 이 자리에 섰습니다.','I’m standing here because I want to tell a story in my own voice.','Өөрийнхөө хоолойгоор түүх ярихыг хүсэж энд зогсож байна.')},
   S442:{idol:t('끝까지 들어 주셔서 감사할 따름입니다.','I am simply grateful that you listened to the end.','Эцсийг нь хүртэл сонссон та бүхэнд талархахаас өөр үггүй.'),
    actor:t('끝까지 봐 주셔서 감사할 따름입니다.','I am simply grateful that you watched to the end.','Эцсийг нь хүртэл үзсэн та бүхэнд талархахаас өөр үггүй.')}}},
]);

const readJson=path=>JSON.parse(readFileSync(join(root,path),'utf8'));
export function readSources(){
 return {grammar:readJson('strata/topik-ii.grammar.json'),
  batches:Object.fromEntries(Object.keys(BATCHES).map(id=>[id,readJson(`experiences/topik-items/items/${id}.json`)])),
  tags:readJson('packages/atlas/map/tags/topik-items.json').tags};
}
// 목록 표기의 뜻 번호(「까지2」)는 화면에서 뺀다. S423의 표준 표기는 「-(으)려야」다(문항 묶음 머리말과 같음).
export const formLabel=(id,form)=>id==='S423'?'-(으)려야':form.replace(/\d+$/,'');
export function publicItem(item,grammarId){
 return {id:item.id,rev:item.rev,grammarId,section:item.section,officialType:item.officialType,difficulty:item.difficulty,passage:item.passage??null,
  script:Array.isArray(item.script)?item.script.map(line=>({speaker:line.speaker,text:line.text})):null,
  question:item.question,choices:[...item.choices],answer:item.answer,
  explanation:{ko:item.explanation.ko,en:item.explanation.en,mn:item.explanation.mn},choiceNotes:[...item.choiceNotes]};
}
/**
 * 「ai-reviewed」 표시만 믿지 않는다. 검수 줄이 있고 꼴이 맞고, 지금 내용(지문 · 질문 · 보기 · 정답 · 해설)의 지문과 판에 걸린
 * 두 검수(또는 그 뒤 판정)가 통과여야 한다 — 문항 묶음 검사기(topik-items/validate.mjs)와 같은 규칙이다. 문제가 없으면 null.
 */
export function reviewProblem(item){
 const rows=Array.isArray(item.review)?item.review:[];
 if(!rows.length)return '검수 기록이 없어요';
 const text=value=>typeof value==='string'&&value.trim().length>0;
 if(rows.some(row=>!row||!['claude','argon','adjudication','author-fix'].includes(row.stage)||!text(row.model)||!text(row.rubric)||!['pass','fix','drop'].includes(row.verdict)||!Number.isInteger(row.rev)||!/^[a-f0-9]{16}$/.test(row.hash||'')||!Number.isFinite(Date.parse(row.at))))return '검수 기록 꼴이 맞지 않아요';
 const hash=contentHash(item);
 if(!rows.some(row=>row.hash===hash&&row.rev===item.rev))return '지금 내용에 걸린 검수가 없어요(검수 뒤 내용이 바뀌었어요)';
 const outcome=reviewOutcome(item);
 return outcome==='pass'?null:`검수가 통과가 아니에요(${outcome})`;
}
/** 읽기는 지문, 듣기는 대화가 있어야 한다(다른 영역의 것으로 대신하지 못한다). 문제가 없으면 null. */
export function bodyProblem(item){
 const text=value=>typeof value==='string'&&value.trim().length>0;
 if(item.section==='reading')return text(item.passage)?null:'읽기 지문이 없어요';
 if(item.section==='listening')return Array.isArray(item.script)&&item.script.length>0&&item.script.every(line=>text(line?.speaker)&&text(line?.text))?null:'듣기 대화가 없어요';
 return `영역을 알 수 없어요(${item.section})`;
}
// 문형을 부르는 꼴: 목록 표기 · 관련형 · 줄임(하여 → 해) · 활용(-고 보다 → -고 보). 뜻 번호와 앞 줄표는 뗀다.
const bare=value=>String(value).trim().replace(/\((?:으|이)\)/g,'').replace(/^-/,'').replace(/[?!.…]+$/,'').replace(/\d+$/,'').trim();
const formNames=([id,form,related])=>{
 const all=[formLabel(id,form),...(Array.isArray(related)?related:[])].flatMap(value=>String(value).replace(/<[^>]*>/g,'').split(/,| (?=-)/)).map(bare).filter(Boolean);
 return [...new Set(all.flatMap(name=>[name,name.replace(/하여$/,'해'),/ .*다$/.test(name)?name.slice(0,-1):name,name.replace(/^(?:는|은|ㄴ) (?=..)/,'')]))];
};
/** 해설이 「 」로 짚은 문형이나 지문에서 물은 말(「 」)에 그 문형이 나오나. 나오지 않으면 문형 표가 다른 문형을 가리킨 것이다. */
const quoted=value=>[...String(value||'').matchAll(/「([^」]+)」/g)].map(m=>m[1]);
const speaksOf=(item,point)=>{
 const names=formNames(point),said=quoted(item.explanation?.ko);
 const cited=said.filter(word=>word.startsWith('-')).flatMap(word=>word.split(/ (?=-)|\//)).map(bare);
 const asked=quoted(item.passage).flatMap(word=>word.split(/[ ,]+/)).filter(Boolean);
 return names.some(name=>said.map(bare).some(word=>word===name||(name.includes(' ')||name.length>2)&&word.includes(name))
  ||cited.some(word=>word.endsWith(name))||asked.some(word=>word.endsWith(name)));
};
/**
 * 문형 표(topik-items.json)의 한 줄도 표시만 믿지 않는다. 단위가 있고 꼴이 맞고, 두 검수와 판정이 남아 있고,
 * 주 문형이 4급 문형이며 그 문항의 해설이 말하는 문형과 같아야 한다. 문제가 없으면 null.
 */
export function tagProblem(tag,item,points){
 const text=value=>typeof value==='string'&&value.trim().length>0,units=tag?.units,review=tag?.review;
 if(!Array.isArray(units)||!units.length)return '문형 표가 비었어요';
 if(new Set(units).size!==units.length||units.some(unit=>!/^ko\.(?:grammar|word)\.[A-Za-z]+\d+$/.test(unit)))return '문형 표의 단위 꼴이 맞지 않아요';
 if(!review||typeof review!=='object'||Array.isArray(review))return '문형 표의 검수 기록이 없어요';
 if(!text(tag.by)||!/^atlas-tags-r\d+$/.test(review.rubric||'')||!text(review.packet)||!['pass','fix'].includes(review.first)||!['pass','fix'].includes(review.second)||!Number.isFinite(Date.parse(review.at)))return '문형 표의 검수 꼴이 맞지 않아요';
 if(!['pass','fixed'].includes(review.verdict)||(review.verdict==='pass'&&(review.first!=='pass'||review.second!=='pass')))return `문형 표의 검수가 통과가 아니에요(${review.verdict})`;
 const id=/^ko\.grammar\.(S4\d\d)$/.exec(units[0])?.[1],point=id&&points.find(row=>row[0]===id);
 if(!point)return `주 문형이 4급 문형이 아니에요(${units[0]})`;
 return speaksOf(item,point)?null:`문형 표(${id} ${formLabel(id,point[1])})가 해설과 달라요`;
}
export function buildBank({grammar,batches,tags}=readSources()){
 const fail=message=>{throw new Error(`4급 문형 문항 은행: ${message}`);};
 const points=grammar.points.filter(point=>point[3]===4);
 if(points.length!==FORM_COUNT)fail(`4급 문형이 ${FORM_COUNT}개가 아니라 ${points.length}개예요`);
 for(const [name,count] of Object.entries(CATEGORY_COUNTS)){
  const n=points.filter(point=>point[4]===name).length;
  if(n!==count)fail(`${name}${josa(name,'이','가')} ${count}개가 아니라 ${n}개예요`);
 }
 const ids=new Set(points.map(point=>point[0])),items=[],seen=new Set();
 for(const [name,batch] of Object.entries(batches)){
  const open=batch.items.filter(item=>item.reviewStatus==='ai-reviewed');
  if(open.length!==BATCHES[name])fail(`${name}의 통과 문항이 ${BATCHES[name]}개가 아니라 ${open.length}개예요`);
  for(const item of open){
   if(seen.has(item.id))fail(`${item.id}가 두 번 나와요`);seen.add(item.id);
   const tag=tags[`topik-items.${item.id}.v${item.rev}`];
   if(!tag)fail(`${item.id} 판 ${item.rev}의 문형 표가 없어요`);
   const lost=reviewProblem(item);
   if(lost)fail(`${item.id} 판 ${item.rev}의 ${lost}`);
   const wrongTag=tagProblem(tag,item,points);
   if(wrongTag)fail(`${item.id} 판 ${item.rev}의 ${wrongTag}`);
   const grammarId=tag.units[0].slice('ko.grammar.'.length);
   if(item.choices.length!==4||!Number.isInteger(item.answer)||item.answer<0||item.answer>3)fail(`${item.id}의 보기나 정답이 네 칸이 아니에요`);
   if(item.choiceNotes?.length!==4)fail(`${item.id}의 보기 설명이 네 줄이 아니에요`);
   for(const lang of ['ko','en','mn'])if(!item.explanation?.[lang])fail(`${item.id}의 ${lang} 해설이 없어요`);
   const noBody=bodyProblem(item);
   if(noBody)fail(`${item.id}의 ${noBody}`);
   items.push(publicItem(item,grammarId));
  }
 }
 if(items.length!==ITEM_COUNT)fail(`문항이 ${ITEM_COUNT}개가 아니라 ${items.length}개예요`);
 items.sort((a,b)=>a.id<b.id?-1:1);
 const scenes=DREAM_SCENES.map(({forms,...scene})=>({...scene,forms:Object.keys(forms)}));
 const forms=points.map(([id,form,related,,category,meaning])=>{
  const itemIds=items.filter(item=>item.grammarId===id).map(item=>item.id);
  if(itemIds.length<MIN_ITEMS)fail(`${id} ${form}의 문항이 ${itemIds.length}개예요(${MIN_ITEMS}개부터)`);
  const scene=DREAM_SCENES.find(row=>row.forms[id]);
  return {id,form,label:formLabel(id,form),related,category,meaning,itemIds,
   dream:scene?{scene:scene.id,episode:scene.episode,idol:scene.forms[id].idol,actor:scene.forms[id].actor}:null};
 });
 for(const scene of DREAM_SCENES)for(const id of Object.keys(scene.forms))if(!ids.has(id))fail(`꿈 장면 ${scene.id}의 ${id}는 4급 문형이 아니에요`);
 const body={forms,scenes,items};
 const bank={version:BANK_VERSION,
  basis:'국립국어원 등급 목록의 4급 문형 67개와 AI 2중 검수를 통과한 134문항(tools/build-school-topik4.mjs가 만든다 · 손으로 고치지 않는다)',
  source:{grammar:'국립국어원 「국제 통용 한국어 표준 교육과정 적용 연구(4단계)」(2017) · 공공누리 제1유형',types:'국립국제교육원 TOPIK 시험 안내'},
  contentHash:createHash('sha256').update(JSON.stringify(body)).digest('hex').slice(0,16),...body};
 const leak=FORBIDDEN.exec(bankText(bank));
 if(leak)fail(`공개 파일에 넣지 않는 말이 있어요(${leak[0]})`);
 return bank;
}
// 한 줄에 하나씩(바뀐 줄만 차이로 보이게).
export function bankText(bank){
 const {forms,scenes,items,...head}=bank,rows=list=>list.map(row=>JSON.stringify(row)).join(',\n');
 return `${JSON.stringify(head).slice(0,-1)},"forms":[\n${rows(forms)}\n],"scenes":[\n${rows(scenes)}\n],"items":[\n${rows(items)}\n]}\n`;
}
export function bankCurrent(file=BANK_FILE){return existsSync(file)&&readFileSync(file,'utf8').replace(/\r\n/g,'\n')===bankText(buildBank());}

const real=path=>{try{return realpathSync(path);}catch{return resolve(path);}};
if(process.argv[1]&&real(process.argv[1])===real(fileURLToPath(import.meta.url))){
 const args=process.argv.slice(2);
 try{
  const bank=buildBank(),least=Math.min(...bank.forms.map(form=>form.itemIds.length));
  const tally=`문형 ${bank.forms.length} · 문항 ${bank.items.length} · 문형마다 ${least}문항부터 · 꿈 장면 문형 ${bank.forms.filter(form=>form.dream).length} · ${bank.contentHash}`;
  if(args.includes('--write')){writeFileSync(BANK_FILE,bankText(bank));console.log(`씀: topik4-bank.json · ${tally}`);}
  else if(args.includes('--check')){
   if(!bankCurrent()){console.error('topik4-bank.json이 원본과 달라요. --write로 다시 만드세요.');process.exitCode=1;}
   else console.log(`같음: topik4-bank.json · ${tally}`);
  }else{console.error('쓰는 법: node tools/build-school-topik4.mjs --write | --check');process.exitCode=2;}
 }catch(error){console.error(error.message);process.exitCode=1;}
}
