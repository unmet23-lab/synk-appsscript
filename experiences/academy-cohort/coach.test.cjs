'use strict';
const test=require('node:test'),eq=require('node:assert/strict');
const A=require('./core.js');
const root='../synk-home-v2/public/ai/owners/coach/';
require(root+'copy.js');
const K=require(root+'coach.js'),C=globalThis.CoachCopy;
test('실제 업무실 10개와 각 교안, 업종, 질문 답변 연결',()=>{
  eq.deepEqual(C.courses.map(x=>x.topic),A.topics);
  eq.deepEqual(C.drills.map(x=>x.topic),A.topics);
  for(const [t,c] of C.courses.entries()){
    eq.ok(K.desk(t).startsWith('/ai/owners/desk/#'));
    eq.equal(K.tutor(t,c.question).text,c.answer);
    for(const {q,a} of C.drills[t].faq)eq.equal(K.tutor(t,q).text,a);
    for(const shop of A.shops)eq.ok(K.template(t,shop).length>20);
  }
});
test('가르치지 않은 질문과 민감한 원문은 요약에 미포함',()=>{
  eq.equal(K.tutor(3,'견적서 단가를 바꿨는데 합계가 틀린 것 같네요').known,true);
  eq.equal(K.tutor(3,'리뷰 분석 첫 단계 알려주세요').known,false);
  eq.equal(K.tutor(1,'내일 서울 쪽에 비가 올까?').known,false);
  eq.equal(K.tutor(5,'다른 예시를 보고 싶어요!').code,'재시도');
  const result=K.tutor(2,'질문 원문 010-1111-2222');
  eq.equal(K.question(2,'카페',result.code),'[수업 복습 문의]\n업무 주문 가능 수량\n카페 추가설명');
  eq.throws(()=>K.question(1,'연락처','첫걸음'));
});
test('학생 3명과 수업 10개, 막힌 부분과 검산 뒤 학생이 답을 찾고 응용한다',()=>{
  for(let t=0;t<10;t++){
    eq.equal(new Set([0,1,2].map(p=>K.start(t,p))).size,3);
    for(const p of [0,1,2]){
      const turns=[];
      for(const [s,k] of [['어디에서 막히셨나요?','stuck'],['무엇이 빠졌는지 확인해 볼까요?','found'],['다른 예시로 바꿔 볼까요?','again']]){
        const student=K.reply(t,p,s,turns);
        eq.equal(student,C.drills[t][k]);
        turns.push({student,teacher:s});
      }
    }
  }
});
test('동의 없으면 분석 중단, 학생 발언과 시간 누락을 미측정, 다음 시연 비교',()=>{
  eq.throws(()=>K.feedback(3,'강사 시험',5,false));
  const f=K.feedback(3,'강사 프롬프트는 API로 보내요.',null,true);
  eq.equal(f.responses,null);eq.equal(f.pace,null);eq.equal(f.hard,2);eq.match(f.practice,/일상어/);
  const next=K.feedback(3,'강사 합계를 직접 계산해 볼까요?\n학생 해봤어요.\n강사 빠진 항목이 뭘까요?\n학생 배송비요.',30,true);
  eq.equal(next.checks,1);eq.equal(next.chances,1);eq.equal(next.responses,2);
  eq.match(K.compare(f,next),/미측정 → 2/);
});
test('7, 14, 30일과 한국 오전 10시 달력, 달 경계, 누적, 마이너스 절감과 미회신',()=>{
  const d='2024-02-23',x={day:7,count:3,mode:'직접',before:3.5,after:5};
  eq.deepEqual(K.dates(d).map(x=>x.due),['2024-03-01','2024-03-08','2024-03-24']);
  eq.throws(()=>K.dates('2026-02-29'));eq.throws(()=>K.record(K.today(),[],x));
  const cal=K.calendar(d,1);eq.equal(cal.split('BEGIN:VALARM').length,4);eq.match(cal,/20240301T010000Z/);
  const h=K.record(d,[],x);eq.throws(()=>K.record(d,h,{...x,day:14,count:2}));
  eq.throws(()=>K.record(d,h,{...x,before:1.23}));eq.throws(()=>K.record(d,h,{...x,mode:'미사용'}));
  eq.equal(K.record(d,h,{...x,day:14,count:3}).length,2);
  eq.match(K.report(d,1,h),/1.5분 증가/);eq.match(K.report(d,1,h),/미회신/);
  eq.equal(K.response(d,1,x),'[수업 성과 회신]\n업무 지원사업\n2024-02-23 7 직접 3 3.5 5');
});

test('열 과목에서 학습에 쓰지 않은 표현으로 관련 있는 구체적인 답을 꺼낸다',()=>{
  const fresh=[
    '자주 묻는 질문이 많은데 한 번에 다 넣어도 괜찮을지요',
    '긴 공고문을 어디부터 복사해 넣어야 할지 알려주세요',
    '킬로그램과 그램 단위를 섞었어요',
    '견적서 표의 합계 금액을 손님에게 바로 보내도 괜찮아요?',
    '현금통 잔액과 현금 매출이 잘 안 맞을 때',
    '이미 답한 건과 중복 건과 수신 거부 건을 제외해야 할 때 숫자가 헷갈려요',
    '홍보 글에 최고나 대박 같은 표현을 쓰면 어때요?',
    '후기를 복사해 넣을 때 지울 부분이 뭔가요',
    '홈페이지 첫 화면에 메뉴와 사진을 많이 보여줄까요?',
    '신입 직원 첫날 교육은 몇 단계로 나누죠'
  ];
  fresh.forEach((q,t)=>eq.equal(K.tutor(t,q).text,C.drills[t].faq[0].a,topicFor(t)));
  function topicFor(t){return C.courses[t].topic;}
});
test('확인 명령과 질문은 구분하고 학생 전사가 빠지면 참여도 판정을 보류한다',()=>{
  for(const s of ['합계를 확인하세요','먼저 입력하세요.','예를 들어 보세요','화면을 눌러 주세요']){
    eq.equal(K.feedback(3,'강사 '+s,null,true).questions,null);
  }
  for(const s of ['무엇이 빠졌을까요? 한번 찾아 보세요.','합계가 맞나요?','직접 검산해 보셨나요？']){
    const f=K.feedback(3,'강사 '+s,null,true);
    eq.equal(f.questions,1);eq.equal(f.checks,1);eq.equal(f.responses,null);eq.doesNotMatch(f.practice,/기다리고/);
  }
});

test('화자와 대사가 다른 줄에 있어도 발언을 분리하고 0초 입력과 빈 화자 줄은 거부한다',()=>{
  const text='강사: 합계를 계산해 볼까요?\n학생:\n28만 원이요.';
  const f=K.feedback(3,text,60,true);
  eq.equal(f.responses,1);eq.equal(f.pace,'합계를계산해볼까요?'.length);
  eq.throws(()=>K.feedback(3,text,0,true));eq.throws(()=>K.feedback(3,text,2.5,true));
  eq.throws(()=>K.feedback(3,'강사 안녕하세요\n학생:',null,true));
  const first={day:7,mode:'직접',count:5,before:10,after:6};
  eq.throws(()=>K.response('2024-01-01',0,{...first,day:14,count:2},[first]));
});

test('미표시 발언만 있으면 질문, 확인 질문과 비교를 보류하고 임의로 약점을 판정하지 않는다',()=>{
  const marked=K.feedback(3,'강사 무엇이 빠졌나요？',null,true);
  for(const s of ['잘 확인하셨어요.','여기 계세요.','어디가 틀렸는지 잘 찾으셨어요.','왜냐하면 합계가 틀렸기 때문이에요.',
    '무엇이 빠졌는지 잘 확인하셨어요.','어디가 다른지 비교하세요.','누구나 할 수 있어요','언제든 오세요','어느 부분이 어려우세요',
    '무엇이 빠졌다고 생각하세요','어디에서 막히셨어요','합계가 맞나요','직접 검산해 보셨나요.']){
    const f=K.feedback(3,'강사 잘했습니다\n학생 네\n강사 '+s,null,true);
    eq.equal(f.questions,null,s);eq.equal(f.checks,null,s);
    eq.match(f.text,/미표시/);eq.match(K.compare(f,marked),/미표시 → 1/);eq.doesNotMatch(f.practice,/답을 알려 주기 전에/);
  }
});
test('문장별 물음표 범위만 검사하고 한 발언은 한 번만 센다',()=>{
  for(const [s,n] of [['잘 확인하셨어요. 이해되세요?',0],['합계 확인하세요! 준비되셨나요？',0],
    ['어려우세요? 확인하세요.',0],['입력하세요. 왜 틀렸나요?',1],['빠졌나요? 맞나요?',1],
    ['확인한 값이 3.5인가요?',1],['무엇이 빠졌나요？',1],['쉽나요?어디가 틀렸나요?',1]]){
    const f=K.feedback(3,'강사 '+s,null,true);eq.equal(f.questions,1,s);eq.equal(f.checks,n,s);
  }
});

test('각 주제 화면의 수업 목표 그대로 물었을 때 확인 질문을 인식하고 학생이 해결한다',()=>{
  for(const [t,c] of C.courses.entries()){
    eq.ok(/[?？]$/.test(c.check),c.topic);
    for(const p of [0,1,2])eq.equal(K.reply(t,p,c.check,[]),C.drills[t].found,c.topic);
    eq.equal(K.feedback(t,'강사 '+c.check,null,true).checks,1,c.topic);
    eq.equal(K.feedback(t,'강사 '+c.check.replace(/[?？]/g,''),null,true).checks,null,c.topic);
  }
});
test('놓친 매출은 미처리 견적과 문의를 대조하며 해결 건과 연락 거절 건은 제외',()=>{
  const lesson=JSON.stringify([C.courses[5],C.drills[5]]);
  eq.match(lesson,/미회신|답하지|회신 전/);eq.match(lesson,/견적/);eq.match(lesson,/거부|거절/);eq.doesNotMatch(lesson,/한산한|빈 시간대/);
});

test('각 교안의 첫 동작과 막힌 곳을 묻는 발언은 완성된 답을 미리 주지 않는다',()=>{
  for(const [t,c] of C.courses.entries()){
    const step=K.reply(t,0,c.step,[]);
    eq.ok(step.includes(C.drills[t].stuck),c.topic);
    eq.equal(K.feedback(t,'강사 '+c.step,null,true).chances,1,c.topic);
    for(const p of [0,1,2])for(const s of ['처음에 어디가 막히셨나요?','무엇이 막막하신가요?','왜 반신반의하시나요?']){
      eq.equal(K.reply(t,p,s,[]),C.drills[t].stuck);
      eq.equal(K.feedback(t,'강사 '+s,null,true).checks,0);
    }
  }
  eq.match(K.template(1,'카페'),/카페와 직원/);
  eq.match(K.template(1,'꽃집'),/꽃집과 직원/);
});

test('복습 선택지에 답하면 모든 주제에서 안내한 단계로 넘어가고 달력도 같은 주제를 연다',()=>{
  for(const [i,c] of C.courses.entries()){
    for(const [q,answer]of [['처음 입력할 때',c.step],['결과를 확인할 때',c.check+' '+c.step],['다시 해볼 때',c.retry]]){
      eq.equal(K.tutor(i,q).text,answer);eq.equal(K.tutor(i,q+'요.').known,true);
      for(const end of [' 막혔어요.','부터 어려워요','에 막혀요'])eq.equal(K.tutor(i,q+end).text,answer);
    }
    eq.equal(K.calendar('2026-12-01',i).split('?topic='+i+'&date=2026-12-01&day=').length,4);
  }
});
test('검산이나 응용을 함께 권하면 어려움을 묻는 말이 실습을 가로막지 않는다',()=>{
  for(const [t,d]of C.drills.entries()){
    for(const p of [0,1,2]){
      const turns=[{student:d.stuck}];
      for(const s of ['어디가 어려운지 먼저 확인해 볼까요?','어디에서 막히셨는지 말씀해 주세요.']){
        eq.equal(K.reply(t,p,s,[]),d.stuck);
      }
      eq.equal(K.reply(t,p,'헷갈리는 부분을 원문과 비교하고 확인해 보실까요?',turns),d.found);
      eq.notEqual(K.reply(t,p,'어려운 부분을 직접 입력해 보세요.',turns),C.personas[p].ask.replaceAll('{업무}',d.topic));
      eq.equal(K.reply(t,p,'어려운 부분을 다른 예시로 다시 해 볼까요?',turns.concat({student:d.found})),d.again);
    }
  }
});
