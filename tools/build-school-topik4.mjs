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
// ④⑤⑥은 두 꿈이 같은 장면을 쓰는 한 판이다(docs/WORLD_그룹합류_설계_20261207.md 3-4). 두 꿈에 같은 글은 한 번만 적는다.
const both=text=>({idol:text,actor:text});
// 시즌 1 꿈 장면 ④~⑦과 4급 문형(docs/WORLD_TOPIK4급_기출반영_설계_20261120.md 5-1절의 꿈 장면 표). 묶는 문형은 그 표가 정하고 여기는 따른다.
// ⑦만 두 판이다(아이돌: 가을 축제 첫 무대와 1화 상영 뒤 인사, 배우: 1화 상영 뒤 무대 인사). 무대 인사는 입말로 쓰므로 ⑦에는 입말 4급 문형 넷을 묶고,
// 전에 ⑦에 묶었던 글말 셋(S411 으로서 · S416 -고자 · S442 -을 따름이다)은 다른 4급 문형처럼 꿈 장면에 묶지 않는다. 한 문형은 한 장면에만 묶는다.
// 장면의 자리 · 할 일은 설계 표 그대로이고, line은 그 장면에서 그 문형으로 할 말이다. ④⑥처럼 장면이 같아도 꿈마다 맡은 일이 다른 말은 따로 적는다.
export const DREAM_SCENES=Object.freeze([
 {id:'formal',no:4,episode:7,title:t('격식 자리','A formal setting','Албан ёсны уулзалт'),
  ...both(t('축제 위원장 저녁 자리에서 나를 알려요.','At the festival chair’s dinner, you introduce yourself.','Фестивалийн хорооны даргын урилгаар оройн зоог барих үеэр өөрийгөө танилцуулна.')),
  forms:{
   S466:both(t('같은 반 친구들도 다 보러 온대요.','I hear everyone in my class is coming to watch, too.','Ангийнхан маань ч бүгд үзэхээр ирнэ гэнэ.')),
   S436:both(t('위원장님도 학생 때 축제 무대에 서셨다면서요?','I heard you were on the festival stage as a student, too — is that right?','Дарга аа, та ч бас оюутан байхдаа фестивалийн тайзан дээр гарч байсан гэл үү?')),
   S426:{idol:t('처음에는 멤버들이 엄하더니 요즘은 제 밥부터 챙겨 줘요.','At first the members were strict, and now they’re the first to check I’ve eaten.','Эхэндээ гишүүд хатуу байснаа одоо надаас хоолоо идсэн үү гэж түрүүлж асуудаг болсон.'),
    actor:t('처음에는 같이 찍는 분들이 엄하시더니 요즘은 제 밥부터 챙겨 주세요.','At first my castmates were strict, and now they’re the first to check I’ve eaten.','Эхэндээ хамт тоглодог хүмүүс хатуу байснаа одоо надаас хоолоо идсэн үү гэж түрүүлж асуудаг болсон.')},
   S446:{idol:t('인사드리는 김에 저희 노래도 한 줄 들려 드릴게요.','While I’m greeting you, let me share one line of our song.','Мэндчилсэн дээрээ дуунаасаа нэг мөр сонсгоё.'),
    actor:t('인사드리는 김에 저희 드라마도 잠깐 소개할게요.','While I’m greeting you, let me tell you a little about our drama.','Мэндчилснийхээ дашрамд цувралаа товч танилцуулъя.')}}},
 {id:'schedule',no:5,episode:7,title:t('일정 변경 보고','Reporting a schedule change','Хуваарийн өөрчлөлт мэдээлэх'),
  ...both(t('위원회가 보낸 촬영 일정 초안이 오전 수업과 겹치는 것을 보고하고 대안을 내요.','You report that the committee’s draft shooting schedule clashes with your morning classes, and propose an alternative.','Хорооноос ирүүлсэн зураг авалтын хуваарийн төсөл өглөөний хичээлтэй давхцаж байгааг мэдэгдээд өөр санал гаргана.')),
  forms:{
   S454:both(t('일정 초안이 또 바뀌는 바람에 오전 수업과 겹쳤습니다.','The draft schedule changed again, so now it clashes with my morning classes.','Хуваарийн төсөл дахиад өөрчлөгдсөнөөс болж өглөөний хичээлтэй давхцлаа.')),
   S451:both(t('촬영이 오전 수업과 겹친 탓에 이 초안대로는 하기 어렵습니다.','Because the shoot overlaps with my morning classes, it’s hard to go with this plan as it is.','Зураг авалт өглөөний хичээлтэй давхацсанаас болж энэ хуваариар явахад хэцүү байна.')),
   S420:both(t('조금 늦게 끝나더라도 수업이 끝난 뒤 저녁에 찍으면 어떨까요?','Even if it finishes a little late, how about filming in the evening after class?','Жаахан оройтож дуусах ч гэсэн хичээл тарсны дараа орой зураг авбал ямар вэ?')),
   S424:both(t('실장님께 먼저 여쭤보고서 위원회에 답하려고 합니다.','I’d like to ask you first, and then reply to the committee.','Эхлээд танаас асуугаад дараа нь хороонд хариу өгье гэж бодож байна.'))}},
 {id:'interview',no:6,episode:8,title:t('인터뷰','Interview','Ярилцлага'),
  ...both(t('학교 방송국 라디오 부스에서 답해요.','You answer questions in the school radio station’s booth.','Сургуулийн радиогийн өрөөнд асуултад хариулна.')),
  forms:{
   S408:{idol:t('신인치고 맡은 일이 많은 편이에요.','For a newcomer, I’ve got quite a lot on my plate.','Шинэ уран бүтээлч гэхэд хариуцсан ажил маань нэлээд олон.'),
    actor:t('첫 작품치고 대사가 많은 편이었어요.','For a first production, I had quite a lot of lines.','Анхны бүтээл гэхэд үг нэлээд олон байсан.')},
   S428:{idol:t('친구에게 말하듯이 노래하려고 했어요.','I tried to sing as if I were talking to a friend.','Найздаа ярьж байгаа юм шиг дуулахыг хичээсэн.'),
    actor:t('일기를 쓰듯이 대본에 밑줄을 그었어요.','I underlined the script as if I were writing a diary.','Өдрийн тэмдэглэл бичиж байгаа юм шиг зохиолынхоо доогуур зурсан.')},
   S449:{idol:t('다섯이 이제는 한 사람인 듯 움직여요.','The five of us now move as if we were one person.','Тавуулаа одоо нэг хүн мэт хөдөлдөг.'),
    actor:t('그 장면은 제 이야기인 듯 가까웠어요.','That scene felt close, as if it were my own story.','Тэр хэсэг миний өөрийн түүх мэт ойр санагдсан.')},
   S462:both(t('무대 순서는 위원회 추첨에 의하여 정해졌어요.','The stage order was decided by the committee’s draw.','Үзүүлбэрийн дарааллыг хорооноос сугалаагаар тогтоосон.'))}},
 {id:'stage',no:7,episode:8,title:t('무대 인사 3분','A three-minute stage greeting','Тайзны гурван минутын мэндчилгээ'),
  idol:t('가을 축제 첫 무대와 1화 상영 뒤에 인사해요.','After your first festival stage and the episode 1 screening, you greet the audience.','Намрын фестивалийн анхны тоглолт болон цувралын 1-р ангийг толилуулсны дараа үзэгчидтэй мэндчилнэ.'),
  actor:t('1화 상영 뒤에 무대 인사를 해요.','After the episode 1 screening, you greet the audience from the stage.','Цувралын 1-р ангийг үзүүлсний дараа тайзнаас үзэгчидтэй мэндчилнэ.'),
  forms:{
   S429:{idol:t('연습할수록 이 노래가 더 좋아졌어요.','The more we practised, the more I loved this song.','Бэлдэх тусам энэ дуунд улам дуртай болсон.'),
    actor:t('대본을 읽을수록 이 인물이 더 궁금해졌어요.','The more I read the script, the more curious I got about this character.','Зохиолыг унших тусам энэ дүрийн талаар улам ихийг мэдмээр санагдсан.')},
   S465:{idol:t('아까 첫 소절에서 또 반 박자 늦을 뻔했어요.','Just now I almost came in half a beat late again on the first line.','Түрүүн эхний мөрөн дээр дахиад хагас тактаар хоцрох шахсан.'),
    actor:t('옥상 장면은 해가 너무 빨리 져서 다 못 찍을 뻔했어요.','The sun went down so fast that we almost didn’t finish the rooftop scene.','Нар хэтэрхий хурдан жаргаад дээвэр дээрх хэсгээ бүрэн авч амжихгүй болох шахсан.')},
   S453:{idol:t('처음엔 제가 이 무대에 서도 되나 싶었어요.','At first I wondered if it was really okay for me to be on this stage.','Эхэндээ би энэ тайзан дээр гарч болох болов уу гэж бодож байсан.'),
    actor:t('처음엔 제가 주연을 맡아도 되나 싶었어요.','At first I wondered if it was really okay for me to play the lead.','Эхэндээ би гол дүрд тоглож болох болов уу гэж бодож байсан.')},
   S459:{idol:t('다섯이 같이 서서인지 생각보다 덜 떨렸어요.','Maybe because the five of us were up there together, I was less nervous than I expected.','Тавуулаа хамт зогссон болохоор ч юм уу, бодсоноос бага сандарсан.'),
    actor:t('다들 옆에 있어서인지 생각보다 덜 떨려요.','Maybe because everyone’s right beside me, I’m less nervous than I expected.','Бүгд хажууд минь байгаа болохоор ч юм уу, бодсоноос бага сандарч байна.')}}},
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
