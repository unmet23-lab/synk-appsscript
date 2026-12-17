import test from 'node:test';
import {작업추천} from '../tools/오리진성과보고.mjs';
import assert from 'node:assert/strict';
import {다른담당,다른세션기록,별도사용,조회일치} from '../tools/lib/세션별추천.mjs';
import {근거안내,추천연결} from '../tools/lib/오리진판단효과.mjs';
import {구현기록,기여집계} from '../tools/lib/오리진채택기회.mjs';
import {다른세션대조} from '../tools/lib/다른세션대조.mjs';

const id='261217-ALL-check',날='2026-12-17',t=Date.parse(날+'T11:00:00+09:00'),분=60000;
const 담당={종류:'상태',상태:'보류',글:'판 밖에서 만든다: 예시',누가:'개발',ms:t};
const 장=(기록=[담당],상태='보류')=>({id,제목:'일반 작업',줄들:[],절:new Map(),머리:{상태},전체기록:기록});
const 계획={id,확인:[{유형:'파일 경로'}],사례:[]};
const 판단={상태:'성공',목록:[{구분:'원인',대상:'파일 경로',내용:'확인',결과:'제안',선택:'경로'}]};
const 연결=추천연결([장()],{분석:{예정:[]},별도예정:[계획],판단},{목록:[]});
const 원본={날,시각:new Date(t-분).toISOString(),목록:[],연결};
const 코드=연결[0].코드,커밋='a'.repeat(40);
const 건={...연결[0],처음:t-분,진행:'보류',유효:'작업 보류',상태:'적용 미확인'};
const 안내=다른세션기록(장(),연결,{날},t+분);
const 적기=(글,n=2,누가='개발')=>({종류:'적음',글,ms:t+n*분,누가});
const 조회=적기(안내.조회문구),거절=적기(안내.미채택문구[0],3);
const 적용=적기('판단적용 '+코드+' '+커밋,6),검수=n=>적기(안내.검수문구.replace('<커밋>',커밋).replace('<수정횟수>',n),7);
const 날짜표=new Map([[날,{연결:t-분,모델:'시험'}]]);
const 회차=기록=>({담당,기록,시작:t});
const 사용=(기록,대상=적용,구간=[회차(기록)])=>별도사용({...건,커밋,커밋시각:t+5*분},구간,대상,날짜표,t+10*분);
const 기여=목록=>기여집계({목록,시작:날},[],[원본],[],t+10*분,()=>'',()=>({상태:'정상',후보:new Map()}));
test('별도 추천은 당일에 실제 연결된 유효 후보만 표시하며 일반 조회문구를 만들지 않는다',()=>{
  const 표시=(p,plan=계획)=>근거안내(p,plan,[],원본,판단);
  assert.equal(표시(장())[0].코드,코드);
  assert.equal(구현기록(장(),연결,{날},t),undefined);
  assert.deepEqual(표시(장(),{...계획,확인:[]}),[]);
  assert.equal(다른세션기록(장(),[],{날},t),undefined);
  for (const p of [장([{...담당,글:'중지'}]),장([담당,{...담당,글:'대기'}]),장([조회]),장([담당],'반영됨')]) {
    assert.equal(다른담당(p),undefined);assert.deepEqual(표시(p),[]);
    assert.equal(다른세션기록(p,연결,{날},t),undefined);
  }
});
test('다른 담당자와 재보류 뒤 복사한 문구, 당일 연결 전과 미래의 조회는 인정하지 않는다',()=>{
  for(const e of [{...조회,누가:'다른 사람'},적기(안내.조회문구.replace(코드,'b'.repeat(16))),
    적기(안내.조회문구.replace(String(t+분),String(t-분))),적기(안내.조회문구.replace(String(t+분),String(t+9*분)))])
    assert.equal(사용([e,적용]).전달,false);
  const 바뀜={...회차([조회,적용]),담당:{...담당,글:'판 밖에서 만든다: 재개'}};
  assert.equal(사용([],적용,[바뀜]).전달,false);
  assert.equal(사용([],적용,[회차([조회]),회차([적용])]).채택,false);
});
test('새벽 전날 자료는 04시 05분까지 갱신 전만 허용한다',()=>{
  const 시작=Date.parse('2026-12-18T04:04:00+09:00');
  const valid=(ms,표)=>조회일치(날,ms,t,{ms},표,ms);
  assert.equal(valid(시작,날짜표),true);
  assert.equal(valid(시작+분,날짜표),false);
  assert.equal(valid(시작,new Map([...날짜표,['2026-12-18',{연결:시작}]])),false);
});
test('검토 후 제외는 조회 뒤의 해당 코드만, 확인된 적용은 조회가 앞서야 센다',()=>{
  assert.equal(사용([거절,조회],null).상태,'조회 후 결정 미확인');
  assert.equal(사용([조회,조회,거절],null).상태,'검토 후 미채택');
  assert.equal(사용([적용,조회]).채택,false);
  assert.equal(사용([조회,적용],null).채택,false);
  assert.equal(사용([조회,적용,검수(0)]).수정횟수,0);
  assert.equal(사용([조회,적용,검수(1),검수(2)]).수정횟수,null);
  assert.equal(사용([조회,적용,검수(2)]).수정횟수,2);
});
test('판에서 반영 전 종료해도 실제 전달과 미채택을 남기고 일반 채택률에는 섞지 않는다',()=>{
  const p=장([담당,조회,거절,{...담당,상태:'반영됨',ms:t+8*분}],'반영됨');
  const 집계={목록:[{...건,진행:'반영됨',유효:'단계 종료'}],유효성:{}};
  const 확인={별도:()=>({판읽기:()=>p,끝내기(){}})};
  다른세션대조(집계,[p],null,t+10*분,확인,new Map([[id+'/'+코드,날짜표]]));
  const {일반구현,다른세션}=기여(집계.목록).경로비교;
  assert.equal(일반구현.채택률,null);assert.equal(다른세션.전달,1);
  assert.equal(다른세션.검토후미채택,1);assert.equal(다른세션.채택률,0);
  assert.equal(다른세션.수정횟수,null);assert.equal(다른세션.표시가능,0);
});
test('같은 작업의 채택 두 건과 미결정 한 건은 세 번 전달하고 수정은 한 번만 집계한다',()=>{
  const row=(i,사용)=>({...건,순서:i,코드:String(i).repeat(16),다른세션:{사용}});
  const a=사용([조회,적용,검수(2)]),b=사용([조회],null);
  const out=기여([row(1,a),row(2,a),row(3,b)]).경로비교;
  assert.equal(out.일반구현.전달,0);assert.equal(out.다른세션.채택률,2/3);
  assert.equal(out.다른세션.결정미확인,1);assert.equal(out.다른세션.채택작업,1);
  assert.equal(out.다른세션.수정횟수,2);assert.equal(out.다른세션.작업당수정,2);
  assert.equal(기여([row(1,사용([조회,적용]))]).경로비교.다른세션.수정횟수,null);
});

test('작업 조회는 담당 변경, 원격 읽기 오류와 별도 사본에서 추천과 문구를 닫는다',async()=>{
  const 기준={추천기준:{날},엔진:원본};
  const 확인=p=>()=>({별도:()=>({판읽기(){if(!p) throw Error('판 읽기 실패');return p;},끝내기(){}})});
  const 조회=(p,root='root')=>작업추천(장(),계획,{판단},기준,t+분,root,확인(p));
  const a=await 조회(장());
  assert.equal(a.다른세션기록.조회문구,안내.조회문구);assert.equal(a.구현기록,undefined);
  const 다른=장([{...담당,누가:'다른 사람'}]);
  for (const b of [await 조회(다른),await 조회(null),await 조회(장(),null)]) {
    assert.deepEqual(b.판단근거,[]);assert.deepEqual(b.엔진점검,[]);assert.deepEqual(b.판단,[]);
    assert.equal(b.다른세션기록,undefined);
  }
  const 집계={목록:[{...건}],유효성:{'작업 보류':1}};
  const 결과=다른세션대조(집계,[장()],null,t+10*분,확인(다른)());
  assert.equal(결과.확인필요작업,1);assert.equal(결과.요약.추천,0);
  assert.equal(집계.목록[0].유효,'담당 확인 필요');
});
test('일반 구현에서 실제 조회하고 채택한 작업은 일반 경로에만 수정 횟수를 더한다',()=>{
  const 시작={...담당,상태:'만드는중',글:'착수'};
  const 문구=구현기록(장([시작],'만드는중'),연결,{날},t+분);
  const p=장([시작,적기(문구.조회문구),적용],'반영됨');
  const x={...건,진행:'반영됨',상태:'적용',순서:2,커밋시각:t+5*분,검수:{검수:1,미통과:0,수정횟수:2}};
  const v=기여집계({목록:[x],시작:날},[p],[원본],[],t+10*분,()=>'',()=>({상태:'정상',후보:new Map()}));
  const {일반구현,다른세션}=v.경로비교;
  assert.equal(일반구현.전달,1);assert.equal(일반구현.채택률,1);
  assert.equal(일반구현.작업당수정,2);assert.equal(다른세션.채택률,null);
});
