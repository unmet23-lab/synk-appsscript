'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const p=require('../tools/lib/업무판단.js');
const k=require('../tools/업종브리핑/나누기.js');
const 예시=(글,대조=false)=>p.댓글분류({항목:글.map((글,키)=>({키,글})),크기:100,대조,
  낱말:s=>k.낱말나누기(k.주제목록('댓글',{}),s)});
test('댓글은 독립 신호도 같고 실제 묶음이 줄어야 확정한다',()=>{
  const v=예시(['가격이 얼마인가요?','사고 싶어요!']);
  assert.deepEqual([...v.확정.values()],[['가격·가성비'],['구매 의도·후기']]);
  assert.equal(예시(['가격 알려주세요','다음 편도 만들어 주세요']).확정.size,0);
  assert.equal(예시(['가격 알려주세요'],true).비교.size,1);
  assert.equal(예시(['구매처 알려주세요']),null);
  const 대량=예시(['사고 싶어요',...Array(100).fill('별론데 좀 애매')]);
  assert.equal(대량.확정.size,1);
  assert.equal(대량.m.보류,100);
});
test('반복은 한 번만 묶고 불만을 구매 수요로 바꾸지 않는다',()=>{
  const a=p.수요(['환불해주세요','환불해 주세요','다음 편도 만들어 주세요','구매하고 싶어요','최고예요','사고 싶어요?','안 사고 싶어요','최고예요 근데 환불해주세요'].map(글=>({글})));
  assert.deepEqual(a.후보,{불만:1,콘텐츠요청:1,구매의향:1,단순관심:1});
  assert.equal(a.반복포함.불만,2);assert.equal(a.보류,3);assert.equal(a.반복,1);
  assert.equal(JSON.stringify(a).includes('환불'),false);
});
test('같은 줄의 중복 기록과 서로 다른 판정, 선확정은 보충 근거가 아니다',()=>{
  const a={id:'1',코치노트:'끝맺음',채점:{노트:'끝맺음',확신:'높음'},맞댐:'일치'};
  assert.deepEqual(p.보충([a,a,{...a,id:'2',채점출처:'L1'},{...a,id:'3',카본노트:'끝맺음',두채점같음:false},{...a,id:'4',맞댐:'다른노트'}]),[]);
  assert.equal(p.보충([a,{...a,id:'2'}])[0].건수,2);
});
test('같은 실행 재조회와 녹색 뒤 재발 제외, 시험별로 직전 경보와 대조',()=>{
  const 전={워크플로:{w:{상태:'빨강',최신run:4,최신시각:'2026-12-11',알린실패:['a']}}};
  const w={워크플로:'w',상태:'빨강',자세히:{시험:[1,2]},최신:{run:5,시각:'2026-12-12'}};
  const 비교=x=>p.반복시험(전,{워크플로:[x]},()=>['a','b']);
  assert.deepEqual(비교(w),[{run:5,반복:1,처음보는시험:1}]);
  assert.deepEqual(비교({...w,최신:{...w.최신,run:4}}),[]);
  assert.deepEqual(비교({...w,첫빨강확실:true,첫빨강:{시각:w.최신.시각}}),[]);
});
test('유사장 중 자기 자신 제외, 부서 충돌과 차례 근거 부족이면 보류',()=>{
  const 목표='드라마로 한국어 기초 회화 연습',a={id:'a',제목:목표,머리:{부서:'LIFE',차례:'3',상태:'보류'}};
  assert.equal(p.업무추천(목표,[a],'a'),null);
  assert.equal(p.업무추천(목표,[a]).참고차례,null);
  assert.equal(p.업무추천(목표,[a,{...a,id:'b'}]).참고차례,3);
  assert.equal(p.업무추천(목표,[a,{...a,id:'b',머리:{부서:'SHIFT'}}]).담당후보,null);
  const 미정=['a','b'].map(id=>({...a,id,머리:{차례:'1'}}));
  assert.equal(p.업무추천(목표,미정).담당후보,null);assert.equal(p.업무추천(목표,미정).참고차례,null);
  assert.equal(p.업무추천(목표,[a]).중복검토,true);
});
test('기존 분류와 짝지을 때만 수요 후보를 보강하며 낱말 대체와 복합 표현을 보류한다',()=>{
  const 항목=['새 상품 링크 부탁드립니다','이건 얼마인가요','가격이 궁금하지만 안 사요','지금 사야겠네요'].map((글,키)=>({키,글}));
  const v=p.수요(항목,{댓글:[['제품 정보 요청'],['가격·가성비'],['가격·가성비'],['구매 의도·후기']],낱말로:{댓글:[3]}});
  assert.deepEqual(v.후보,{정보요청:1,가격문의:1});assert.equal(v.보류,2);
  assert.equal(p.수요(항목).분류,0);
});
test('기존 분류의 가격 평가와 감사 인사는 문의도 콘텐츠 요청도 아니다',()=>{
  const 줄=['가격이 비싸요','가격 착하네요','가격 올랐네요','가격까지 완벽하네요','좋은 영상 만들어주셔서 감사합니다','리뷰 해주신 분','설명 잘 해주셔서 감사합니다','영상도 만들어주세요','이 제품 가격이 궁금해요'];
  const 항목=줄.map((글,키)=>({글,키:'x#'+키}));
  const 댓글=Object.fromEntries(항목.map(x=>[x.키,[x.글.includes('가격')?'가격·가성비':'칭찬·감탄']]));
  const v=p.수요(항목,{댓글,낱말로:{댓글:[]}});
  assert.deepEqual(v.후보,{콘텐츠요청:1,가격문의:1});assert.equal(v.보류,7);
  assert.equal(p.수요(항목,{댓글,낱말로:{댓글:true}}).분류,0);
});
test('질문과 부정, 주제표가 놓친 복합 의도는 상위 답이 있어도 보류한다',()=>{
  const 항목=['사고 싶어요?','전 안 사고 싶어요','못 구매할게요','안 예뻐요','너무 예뻐요 얼마인가요','가격이 궁금해요 사고 싶어요','안 불편해요','그거 저도 사고 싶어요'].map((글,키)=>({글,키}));
  const 댓글=항목.map((_,i)=>i===3||i===4?['칭찬·감탄']:['구매 의도·후기']);
  const v=p.수요(항목,{댓글});
  assert.deepEqual(v.후보,{구매의향:1});assert.equal(v.보류,7);
});
test('콘텐츠 부탁과 다른 의도가 섞이면 어순과 기존 주제 선택에 관계없이 보류한다',()=>{
  const 여러말=['비교 영상 부탁드려요','비교 리뷰 부탁드립니다','자막 부탁해요','영상 만들어주세요','다음 편도 보고 싶어요'];
  for(const a of 여러말){
    assert.equal(p.수요([{키:0,글:a}],{댓글:[['기타']]}).후보.콘텐츠요청,1);
    for(const b of ['이건 얼마인가요','저도 사고 싶어요','너무 예뻐요','링크 주세요','환불해주세요']){
      for(const 글 of [a+' '+b,b+' '+a]){
        for(const 주제 of ['기타','가격·가성비','구매 의도·후기','칭찬·감탄','제품 정보 요청']){
          assert.equal(p.수요([{키:0,글}],{댓글:[[주제]]}).분류,0,글);
        }
      }
    }
  }
});
test('기기와 중단 스위치',()=>{
  assert.equal(p.켜짐({},'pc'),true);
  assert.equal(p.켜짐({},'collect'),false);
  for(const key of ['SYNK_DECISION_PROVIDER','SYNK_DECISION_MODEL','SYNK_AGENT_LOOP_V1'])assert.equal(p.켜짐({[key]:'off'},'pc'),false);
});
test('나누기 실제 경로에서 캐시와 단순 질문만 있을 때 호출하지 않고 대조와 고유 주제면 기존 분류로 보낸다',async t=>{
  t.mock.method(p,'켜짐',()=>true);
  const 효율=require('../tools/lib/판단효율.js');
  let 대조=false,calls=0;
  t.mock.method(효율,'대조차례',()=>대조);
  const 설정={업종:'예시'},항목=[{키:'one',글:'가격 알려주세요'},{키:'old',글:'별도'}];
  const 캐시={[k.지문('댓글',k.주제목록('댓글',설정),'별도')]:['기타']};
  const 보내기=async()=>{calls++;return {응답:{content:[{type:'text',text:JSON.stringify({결과:[{번호:0,주제:['기타']}]})}]}};};
  const run=o=>k.나누기({종류:'댓글',효율우선:true,항목,설정,캐시,보내기,...o});
  const a=await run({});
  assert.equal(calls,0);assert.deepEqual(a.표.one,['가격·가성비']);assert.equal(a.측정.생략,1);
  assert.equal(Object.keys(캐시).length,1);
  대조=true;
  const b=await run({});
  assert.equal(calls,1);assert.equal(b.측정.불일치,1);assert.equal(b.측정.생략,0);
  대조=false;
  const c=await run({설정:{...설정,주제:{댓글고유:[{이름:'요구',설명:'자료 요청'}]}},항목:항목.slice(0,1)});
  assert.equal(calls,2);assert.equal(c.측정,undefined);
});
test('실패 로그에서 같은 시험만 반복 실적에 넣고 새 시험은 진단에서 구분한다',()=>{
  const ci=require('../tools/ci빨간불.js');
  const 로그=이름=>'linux\trun tests\t2026-11-07T17:20:00.0000000Z ✗ 새 실패: tests/a.test.js — '+이름;
  const 전={워크플로:{w:{상태:'빨강',최신run:4,최신시각:'2026-12-11',알린실패:ci.실패읽기(로그('다시')).실패식별자}}};
  const w={워크플로:'w',상태:'빨강',자세히:ci.실패읽기(로그('다시')+'\n'+로그('새로')),최신:{run:5,시각:'2026-12-12'}};
  const 기록=[],출력=[];
  ci.시험진단(전,{워크플로:[w]},{...p,켜짐:()=>true,기록:(...a)=>기록.push(a)},s=>출력.push(s));
  ci.시험진단(전,{워크플로:[w]},{...p,켜짐:env=>p.켜짐(env,'pc'),기록:(...a)=>기록.push(a)},s=>출력.push(s),{SYNK_DECISION_MODEL:'off'});
  assert.deepEqual(기록,[['반복오류',2,1,'ci/5']]);assert.match(출력[0],/새로 확인할 시험 1개/);
});
test('PC의 댓글 집계는 저장이 끝난 뒤에 원문 없는 수치만 기록한다',t=>{
  const events=[];
  t.mock.method(require('../tools/lib/판단운영.js'),'운영자리',()=>'pc');
  t.mock.method(require('../tools/lib/판단효율.js'),'기록',m=>events.push(m));
  p.수요보고([{글:'사고 싶어요'}],v=>events.push(v),'local');
  assert.equal(events[0].후보.구매의향,1);
  assert.equal(events[1].연결확인,1);
  assert.equal(JSON.stringify(events).includes('싶어요'),false);
});
test('문장표는 한 행만 허용하며 종결형과 연결형을 섞어도 두 의도를 떼어 세지 않는다',()=>{
  const 분류=(글,주제='기타')=>p.수요([{키:'k',글}],{댓글:{k:[주제]}});
  assert.deepEqual(분류('이거 환불해주세요').후보,{불만:1});
  for(const 글 of ['비교 영상 부탁드리고 그거 저도 사고 싶어요','가격 문의드리고 비교 리뷰 부탁드립니다','올려주셔서 감사해요','가격이 최고예요','안 사고 싶어요','사고 싶어요?','이거 환불해주세요?','가격이 비싸요']){
    for(const t of ['가격·가성비','구매 의도·후기','칭찬·감탄','기타'])assert.equal(분류(글,t).분류,0,글);
  }
  const 말=[['구매할게요','구매하고','구매하려는데','구매 의도·후기'],['이 제품 가격이 궁금해요','가격 문의드리고','가격이 궁금한데','가격·가성비'],['저도 링크 부탁드려요','링크 부탁드리고','정보가 궁금한데','제품 정보 요청'],['진짜 멋있네요','멋있고','멋있는데','칭찬·감탄'],['비교 리뷰 부탁드립니다','비교 영상 부탁드리고','영상이 보고 싶은데','기타'],['이거 환불해주세요','환불도 해주시고','불편한데','기타']];
  for(const a of 말){
    assert.equal(분류(a[0],a[3]).분류,1,a[0]);
    for(const b of 말)for(const 앞 of a.slice(0,3))for(const t of [a[3],b[3]])
      assert.equal(분류(앞+' '+b[0],t).분류,0,앞+b[0]);
  }
});
