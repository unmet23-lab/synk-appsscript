// Authored companion speech. Curriculum answers and scheduling stay in life-progress.
const LINES={
 yuzu:{
  library:'생활 속 짧은 표현부터 만나요. 고른 자리에서 천천히 같이 해요.',
  cafe:'카페에 왔네요. 음료랑 온도, 몇 잔인지 볼 거예요. 주문은 천천히 해도 괜찮아요.',
  intro:'먼저 표현을 읽고, 친구들 이야기를 봐요. 그다음에 골라요.',
  story:'누가, 어디서, 무엇을 원하는지 봐요. 다음 장면도 같이 읽어요.',
  question:'상황을 읽고 알맞은 말을 하나 골라요. 필요하면 표현 도움을 열어요.',
  listen:'직원의 질문을 끝까지 들어요. 서두르지 않아도 괜찮아요.',
  compose:'음료, 온도, 잔 수를 하나씩 골라요. 마지막에 만든 문장을 같이 봐요.',
  success:'아이고, 상황에 딱 맞게 골랐네요. 잘했어요.',
  assisted:'도움을 보고 잘 골랐어요. 다음 장면에서도 천천히 해 봐요.',
  retry:'괜찮아요. 상황과 고른 말이 조금 달라요. 표현 도움에서 같이 다시 봐요.',
  break:'우리 자리까지 왔네요. 잠깐 한 모금 마시고 쉬어 가요.',
  complete:'오늘 만난 표현은 복습 일정에 남았어요. 정말 고생했어요.',
  review:'전에 만난 표현을 다른 상황에서 골라요. 천천히 해도 괜찮아요.',
  reviewDue:'돌아온 표현을 아래에 모아 뒀어요. 장면은 새것이에요.',
  reviewNext:'돌아올 표현은 적어 뒀어요. 그동안 다음 레슨으로 가도 괜찮아요.',
  reviewEmpty:'아직 돌아올 표현이 없어요. 레슨을 마치면 여기에 남아요.',
  help:'헷갈린 표현을 골라서 다른 장면에서 다시 연습해요.',
  practice:'새 상황을 읽고 알맞은 말을 골라요. 끝나면 하던 자리로 돌아가요.',
  practiceSuccess:'새 상황에서도 맞는 말을 찾았네요. 차근차근 잘 왔어요.',
  practiceRetry:'괜찮아요. 장소, 수량, 부탁을 다시 봐요. 천천히 다시 골라요.',
  hint:'아래 설명을 같이 봐요. 처음부터 알아야 하는 건 아니에요.'
 },
 noya:{
  library:'생활 한국어네. 짧은 말 하나부터 볼까? 좋은 건 작은 데서 시작하거든.',
  cafe:'어머, 카페네. 내 전문이지. 음료랑 온도, 몇 잔인지부터 봐.',
  intro:'먼저 표현을 읽어 봐. 그다음 친구들 이야기로 가자.',
  story:'누가 어디서 뭘 원했는지 봐 둬. 이야기는 디테일이 반이니까.',
  question:'상황부터 읽고, 어울리는 말 하나를 골라. 헷갈리면 표현 도움을 열어 봐.',
  listen:'직원 말은 끝까지 듣는 거야. 먼저 누르는 건 사양이고.',
  compose:'음료, 온도, 몇 잔인지 하나씩 골라. 마지막 문장은 내가 같이 봐 줄게.',
  success:'후후, 상황에 딱 맞네. 합격.',
  assisted:'도움을 잘 쓰는 것도 실력이야. 다시 확인한 거, 잘했어.',
  retry:'음… 상황이랑 고른 말이 조금 어긋났네. 같이 다시 보자.',
  break:'우리 자리네. 커피 향 좋다. 잠깐 쉬었다 가자.',
  complete:'한 바퀴 잘 다녀왔네. 헷갈린 말은 또 만나면 돼. 오늘, 꽤 볼 만했어.',
  review:'본 적 있는 말인데 장면이 바뀌었네. 이번 상황부터 읽어 봐.',
  reviewDue:'돌아온 말들은 모아 뒀어. 장면은 새로 바뀌었고.',
  reviewNext:'아직 안 열렸어. 돌아올 말은 적어 뒀으니까, 그동안 다음 레슨이나 볼까?',
  reviewEmpty:'아직 돌아올 말이 없네. 레슨부터 한 바퀴 돌아 보자.',
  help:'헷갈린 표현을 골라 봐. 다른 장면에서 가까이 다시 보자.',
  practice:'다른 상황에서 같은 표현을 써 볼까? 끝나면 하던 자리로 돌아가자.',
  practiceSuccess:'새 장면에서도 찾았네. 음… 합격. 하던 자리로 가자.',
  practiceRetry:'아깝네. 아래 설명을 보고 다시 골라 봐. 기다릴게.',
  hint:'여기가 포인트야. 아래 설명을 읽어 봐. 가까이서 보면 보여.'
 },
 mongle:{
  library:'우와, 생활 속 말이 이렇게 많아! 짧은 표현부터 같이 만나 보자!',
  cafe:'오! 오늘은 카페야! 뭘 마실지, 따뜻한지, 몇 잔인지 같이 찾아보자!',
  intro:'어? 이 말은 언제 쓰는 걸까? 표현을 읽고 친구들의 이야기로 같이 가 보자!',
  story:'오! 다음엔 무슨 일이 생길까? 누가 어디서 뭘 원하는지 같이 읽어 보자!',
  question:'어떤 말이 이 상황에 어울릴까? 하나씩 읽고 같이 골라 보자!',
  listen:'어? 직원이 뭐라고 물을까? 끝까지 듣고 같이 골라 보자!',
  compose:'우와, 우리가 주문을 만드는 거야! 음료랑 온도, 잔 수를 같이 골라 보자!',
  success:'우와! 상황에 맞는 말을 찾았어! 같이 하니까 좋다!',
  assisted:'오! 도움을 보고 잘 찾았어! 다음 장면에서도 같이 해 보자!',
  retry:'나도… 조금 헷갈려! 상황을 다시 보고 같이 찾아보자!',
  break:'우와, 우리 자리야! 같이 한 모금 마시고 쉬어 가자!',
  complete:'우와! 오늘도 같이 다녀왔어! 헷갈린 말은 다음에 같이 또 만나자!',
  review:'어? 전에 만난 말인데 장면이 달라! 이번에는 어떻게 말할지 같이 찾아보자!',
  reviewDue:'우와, 전에 만난 말들이 돌아왔어! 이번엔 어떤 장면일까? 같이 보자!',
  reviewNext:'어? 아직 안 돌아왔어! 곧 다시 만날 말들이야! 그동안 다음 레슨 같이 할까?',
  reviewEmpty:'어? 아직 돌아올 말이 없어! 레슨부터 같이 만나 볼까?',
  help:'어떤 표현이 헷갈렸어? 새 장면에서 같이 다시 만나 보자!',
  practice:'오! 다른 장면에서도 이 말을 쓸 수 있을까? 같이 읽고 골라 보자!',
  practiceSuccess:'우와! 새로운 장면에서도 찾았어! 하던 자리로 같이 돌아가자!',
  practiceRetry:'나도… 어렵네! 아래 설명을 보고 같이 한 번 더 골라 보자!',
  hint:'어? 여기가 힌트야! 아래 설명을 읽고 같이 확인해 보자!'
 }
};
export function lifeTutorKind(state={}){
 if(state.listening)return 'listen';
 if(state.practiceCompleted)return 'practiceSuccess';
 if(state.hinting)return 'hint';
 if(state.feedback)return state.feedback.correct?(state.feedback.helped?'assisted':'success'):'retry';
 if(state.phase==='repair')return 'retry';
 if(state.phase==='response')return state.helped?'assisted':'success';
 if(state.phase==='choose')return state.compose?'compose':state.requiresHearing?'listen':'question';
 if(state.phase==='welcome')return 'cafe';
 if(['intro','story','break','complete','review','reviewDue','reviewNext','reviewEmpty'].includes(state.phase))return state.phase;
 if(state.phase==='questions')return 'question';
 return state.scope==='cafe'?'cafe':'library';
}
const cues={
 'cafe-order':'음료 종류·온도·잔 수를', 'cafe-compose':'음료 종류·온도·잔 수를',
 'cafe-here':'안에서 마시는지, 밖으로 가져가는지', 'cafe-takeout':'안에서 마시는지, 밖으로 가져가는지',
 'cafe-preference':'친구가 원하는 음료와 온도를', 'cafe-soldout':'품절된 음료와 주문할 수 있는 음료를',
 'cafe-change':'바꾸려는 음료의 종류와 온도를', 'cafe-add':'원래 잔 수에 몇 잔을 더하는지',
 'greet-hello':'누구를 처음 만났는지', 'greet-thanks':'어떤 도움을 받았는지', 'greet-name':'소개하는 사람의 이름을',
 'plans-time':'날짜와 시간을', 'plans-place':'만날 장소를', 'plans-delay':'도착이 늦어진다는 말을',
 'directions-right':'왼쪽과 오른쪽을', 'directions-beside':'장소의 옆과 안을', 'directions-where':'찾고 있는 장소를',
 'transit-alight':'지금과 다음 정류장을', 'transit-destination':'버스의 목적지를', 'transit-card':'카드를 어디에 대는지',
 'store-price':'가격을 묻는 말을', 'store-bag':'봉투가 필요한 상황을', 'store-card':'계산하는 방법을'
};
export function lifeTutorLine(id,kind,state={}){
 const cue=cues[state.question?.expressionId];
 if(cue&&['retry','hint'].includes(kind))return id==='yuzu'?`괜찮아요. ${cue} 다시 봐요. 천천히 골라도 돼요.`
  :id==='noya'?`음… ${cue} 다시 봐. 가까이서 보면 보여.`
  :id==='mongle'?`나도… 헷갈려! ${cue} 같이 확인해 보자!`:'';
 return LINES[id]?.[kind]||'';
}
export function lifeTutorExpression(lesson,question){return lesson?.expressions.find(e=>e.id===question?.expressionId)?.korean||lesson?.title||'생활 표현';}
export function lifeTutorDifficulties(snapshot,lessons,scope='life'){
 const byId=new Map(lessons.map(l=>[l.id,l]));
 return Object.values(snapshot?.reviews||{}).filter(r=>r.lapses>0&&(scope!=='cafe'||r.packId==='cafe')).sort((a,b)=>b.lastAt-a.lastAt||a.id.localeCompare(b.id)).flatMap(record=>{
  const lesson=byId.get(record.lessonId),question=lesson?.questions.find(q=>q.id===record.questionId);
  return question?.review?[{id:question.id,lessonId:lesson.id,title:lifeTutorExpression(lesson,question),lessonTitle:lesson.title}]:[];
 }).slice(0,12);
}
export function lifeTutorExercise(lesson,questionId){
 const original=lesson?.questions.find(q=>q.id===questionId||q.review.id===questionId),q=original?.review;
 if(!q||!q.choices.some(c=>c.id===q.answerId))return null;
 return {id:original.id,lessonId:lesson.id,title:lifeTutorExpression(lesson,original),prompt:q.prompt,context:q.context,choices:q.choices.map(c=>({...c})),answerId:q.answerId,explanation:q.explanation};
}
