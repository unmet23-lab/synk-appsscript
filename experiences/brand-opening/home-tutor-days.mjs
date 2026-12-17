import {lifeTutorExpression} from './life-tutor-lines.mjs';
import {getTutor} from './game-tutor-lines.mjs';
import {josa} from './kit/josa.mjs';
import {normalizeTutorId} from './tutor-choice.mjs';
export const homeDayKey=at=>new Date(at+9*3600000).toISOString().slice(0,10);
const activity=item=>Math.max(item.observedAt||0,item.guidedAt||0);

export function homeTutorDays(snapshot,lessons=[],now=Date.now()){
 const date=homeDayKey(now),catalog=new Map(lessons.flatMap(l=>l.questions.map(q=>[q.id,{lesson:l,question:q}])));
 const days=Object.entries(snapshot?.daily?.days||{}).filter(([key])=>/^\d{4}-\d{2}-\d{2}$/.test(key)&&key<=date).map(([key,day])=>{
  const byExpression=new Map();
  for(const [id,item]of Object.entries(day.items||{})){
   const source=catalog.get(id);if(!source||item.lessonId!==source.lesson.id||!activity(item)||activity(item)>now+60000)continue;
   const kind=item.guidedAt&&item.guidedAt>=(item.observedAt||0)?'guided':item.outcome;
   if(!['independent','assisted','retry','guided'].includes(kind))continue;
   const entry={id,lessonId:item.lessonId,expressionId:source.question.expressionId,title:lifeTutorExpression(source.lesson,source.question),kind,at:activity(item),guidedAt:item.guidedAt||0,observedAt:item.observedAt||0};
   // Only the latest guided event records who actually accompanied this practice.
   const guide=normalizeTutorId(item.tutorId);
   if(kind==='guided'&&getTutor(guide))entry.tutorId=guide;
   const prior=byExpression.get(entry.expressionId);if(!prior||entry.at>prior.at)byExpression.set(entry.expressionId,entry);
  }
  const items=[...byExpression.values()].sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id)),latestAt=Math.max(0,...items.map(item=>item.at));
  return {date:key,items,count:items.length,latestAt,closedAt:day.closedAt||0,closed:!!items.length&&(day.closedAt||0)>=latestAt&&day.closedAt<=now+60000,
   independent:items.filter(i=>i.kind==='independent'),together:items.filter(i=>['assisted','guided'].includes(i.kind)),retry:items.filter(i=>i.kind==='retry')};
 }).filter(day=>day.count).sort((a,b)=>b.date.localeCompare(a.date));
 const today=days.find(day=>day.date===date)||{date,items:[],count:0,latestAt:0,closedAt:0,closed:false,independent:[],together:[],retry:[]};
 const previous=days.find(day=>day.date<date)||null;
 return {date,today,previous,when:previous?(Date.parse(date)-Date.parse(previous.date)===86400000?'어제':'지난번'):null};
}

export function homeTutorDayLine(id,day,{finished=false}={}){
 if(!day.count)return id==='yuzu'?'오늘은 아직 시작 전이에요. 첫 표현부터 천천히 만나 봐요.':id==='noya'?'오늘은 아직 아무것도 없네. 첫 표현부터 가볍게 볼까?':'어? 오늘은 어떤 말을 만나게 될까? 첫 표현부터 같이 가 보자!';
 if(finished)return id==='yuzu'?'오늘 만난 표현을 다 돌아봤어요. 정말 고생했어요, 이제 푹 쉬어요.':id==='noya'?'오늘 기록 정리까지 끝냈네. 음… 꽤 근사한 하루였어. 푹 쉬어.':'우와! 오늘 만난 말들을 같이 돌아봤어! 우리 잠깐 쉬었다 또 만나자!';
 const own=day.independent.length,together=day.together.length,retry=day.retry.length;
 if(id==='yuzu'){
  const parts=[own&&`혼자 찾은 말 ${own}개`,together&&`같이 확인한 말 ${together}개`,retry&&`다시 볼 말 ${retry}개`].filter(Boolean);
  return `오늘은 ${parts.join(', ')||`표현 ${day.count}개`}예요. 천천히 잘 왔어요.`;
 }
 if(id==='noya')return `오늘 ${day.count}개 표현을 만났네. ${own?'혼자 찾은 말도 있고. 음… 볼 만했어.':together?'같이 확인한 말도 차곡차곡 쌓였네. 꽤 성실한데?':'헷갈린 말은 다음에 가까이서 다시 보자.'}`;
 return `우와! 오늘 ${day.count}개 표현을 만났어! ${own?'혼자 찾은 말도 있구나! ':''}${together?'같이 확인한 말도 있어! ':''}${retry?'어려웠던 말은 다음에 같이 또 만나자!':'어떤 말이 제일 기억나?'}`;
}

export function homeTutorMemoryLine(id,memory){
 if(!memory)return '';
 // 받침에 맞춰 「안녕하세요.」를 · 「감사합니다.」를 · 「저는 몽글이에요.」를 — 끝 문장부호·낫표는 건너뛰고 앞 글자를 본다(kit/josa.mjs).
 const {when,title,kind}=memory,word=`「${title}」`,eul=josa(title,'을','를'),together=['guided','assisted'].includes(kind);
 const previous=kind==='guided'?getTutor(normalizeTutorId(memory.tutorId)):null;
 const partner=previous&&previous.id!==id?`${previous.name}${josa(previous.name,'과','와')} `:'';
 const yuzuHelp=previous?`${partner}함께 확인했어요`:'도움과 함께 확인했어요';
 const noyaHelp=previous?`${partner||'나랑 '}같이 봤지`:'도움과 함께 확인했지';
 const mongleHelp=previous?`${partner}같이 확인했지`:'도움과 함께 확인했지';
 if(memory.tryAlone)return id==='yuzu'?`${when} ${word}${eul} ${yuzuHelp}. 오늘은 먼저 골라 볼까요? 옆에 있을게요.`:id==='noya'?`${when} ${word}, ${noyaHelp}? 오늘은 네가 먼저 골라 봐. 난 여기서 보고 있을게.`:`${when} ${word}, ${mongleHelp}? 오늘은 네가 먼저 골라 볼까? 같이 확인하자!`;
 if(id==='yuzu')return `${when} ${word}${eul}${together?` ${yuzuHelp}`:kind==='independent'?' 혼자 찾았어요':' 다시 보기로 했어요'}. 오늘도 천천히 이어 가요.`;
 if(id==='noya')return `${when} ${word}, ${together?noyaHelp:kind==='independent'?'네가 혼자 찾았지':'다시 볼 말로 남겨 뒀지'}? 오늘도 가까이서 보자.`;
 return `${when} ${word}, ${together?mongleHelp:kind==='independent'?'혼자 찾아냈지':'다시 만나 보기로 했지'}? 오늘도 같이 해 보자!`;
}
