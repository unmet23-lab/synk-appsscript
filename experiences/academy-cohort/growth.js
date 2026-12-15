'use strict';
// 운영자용. 계정, 연락처, 제출 원문을 받지 않는다.
const Growth=(A=>{
  const ok=(v,msg='기록의 항목과 값을 확인하세요.')=>{if(!v)throw Error(msg);};
  const exact=(o,keys)=>ok(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join(' ')===keys.split(' ').sort().join(' '));
  const unique=(xs,key)=>new Set(xs.map(key)).size===xs.length;
  const id=s=>typeof s==='string'&&/^[A-Z]\d{3}$/.test(s);
  const integer=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
  const today=()=>new Date(Date.now()+32400000).toISOString().slice(0,10);
  const slots=[22,23,28,29].flatMap(d=>['1900','1920','1940','2000'].map(t=>({
    code:d+'-'+t,label:'12월 '+d+'일 '+t.slice(0,2)+'시 '+t.slice(2)+'분',
    at:Date.parse('2026-12-'+d+'T'+t.slice(0,2)+':'+t.slice(2)+':00+09:00')
  })));
  const known=c=>slots.some(s=>s.code===c);
  const blank=()=>({version:1,panel:{a:[],b:[],held:[]},weeks:[],fields:[]});
  function panel(p){
    exact(p,'a b held');
    for(const list of [p.a,p.b])ok(Array.isArray(list)&&list.every(known)&&new Set(list).size===list.length);
    ok(Array.isArray(p.held)&&p.held.length<=16);
    for(const h of p.held){
      exact(h,'code id');
      ok(id(h.id)&&known(h.code),'약속의 시각과 익명 번호를 확인하세요. 예를 들어 W001입니다.');
    }
    ok(unique(p.held,x=>x.code)&&unique(p.held,x=>x.id),'한 시각에 한 분만, 한 분에게 한 시각만 지정하세요.');
    return p;
  }
  const weekKey=w=>w.id+'/'+w.week;
  const lessonKey=f=>f.id+'/'+f.lesson;
  function validate(b){
    exact(b,'version panel weeks fields');
    ok(b.version===1&&Array.isArray(b.weeks)&&b.weeks.length<=24000&&Array.isArray(b.fields)&&b.fields.length<=4000);
    panel(b.panel);
    for(const w of b.weeks){
      exact(w,'id week attendance task explain incident topic result');
      ok(id(w.id)&&integer(w.week,1,12)&&integer(w.topic,0,9)&&['출석','결석','보강'].includes(w.attendance)&&
        ['제출','미제출','보완'].includes(w.task)&&['혼자 지도','도움 필요','미관찰'].includes(w.result),'주차, 출석, 과제, 과목, 실습 결과를 모두 골라 주세요.');
      ok([w.explain,w.incident].every(n=>n===null||integer(n,0,100)),'설명과 돌발 대응은 0부터 100 사이 정수로 적거나 비워 주세요.');
    }
    for(const f of b.fields){
      exact(f,'trainer id lesson topic staff result');
      ok(id(f.trainer)&&id(f.id)&&f.id!==f.trainer&&typeof f.lesson==='string'&&/^20\d\d-\d\d-\d\d$/.test(f.lesson)&&
         Number.isFinite(Date.parse(f.lesson))&&new Date(f.lesson).toISOString().slice(0,10)===f.lesson&&
         A.topics.includes(f.topic)&&A.staff.includes(f.staff)&&['혼자 성공','도움 필요','미관찰'].includes(f.result),'강사, 수업, 관찰 결과를 다시 확인하세요.');
    }
    ok(unique(b.weeks,weekKey)&&unique(b.fields,lessonKey),'같은 주차나 같은 실습을 두 번 넣을 수 없습니다.');
    return b;
  }
  const dump=b=>JSON.stringify(validate(b),null,2);
  function load(s){
    let x;
    try{x=JSON.parse(s);}catch{throw Error('성장 기록 파일을 읽지 못했습니다.');}
    return validate(x);
  }
  const setPanel=(b,p)=>validate({...b,panel:panel(p)});
  function teachers(rows){
    A.dump(rows);
    return rows.filter(r=>r.kind===A.kinds[0]&&r.state==='확정').map(r=>r.id);
  }
  function lessons(rows){
    A.dump(rows);
    return rows.filter(r=>r.kind!==A.kinds[0]&&r.state==='확정').flatMap(r=>A.days(r)
      .filter(w=>w.day===7&&w.lesson<=today()).map(w=>({id:r.id,lesson:w.lesson,topic:r.primary,staff:r.staff})));
  }
  function setWeek(b,rows,w){
    ok(teachers(rows).includes(w.id),'확정된 강사 번호를 선택하세요.');
    return validate({...b,weeks:[...b.weeks.filter(v=>weekKey(v)!==weekKey(w)),w]});
  }
  const removeWeek=(b,id,week)=>validate({...b,weeks:b.weeks.filter(w=>w.id!==id||w.week!==week)});
  function matches(f,l){
    return l.id===f.id&&l.lesson===f.lesson&&l.topic===f.topic&&l.staff===f.staff;
  }
  function setField(b,rows,f){
    ok(teachers(rows).includes(f.trainer)&&lessons(rows).some(l=>matches(f,l)),'실제로 진행한 수업과 강사 번호를 다시 확인하세요.');
    const rest=b.fields.filter(v=>lessonKey(v)!==lessonKey(f));
    // 1회반의 한 담당 기호는 이 기수의 한 후보에게만 연결한다. 공동 지도는 관찰한 담당자 기준.
    if(f.staff!=='대표')ok(!rest.some(v=>v.staff!=='대표'&&((v.staff===f.staff)!==(v.trainer===f.trainer))),
      '후보 기호와 익명 번호가 기존 기록과 다릅니다. 잘못 연결한 기록을 먼저 확인하세요.');
    return validate({...b,fields:[...rest,f]});
  }
  const removeField=(b,key,lesson)=>validate({...b,fields:b.fields.filter(f=>f.id!==key||f.lesson!==lesson)});
  function audit(b,rows){
    validate(b);
    const roster=new Set(teachers(rows)),sessions=new Map(lessons(rows).map(x=>[lessonKey(x),x])),warnings=[],valid=[];
    for(const key of new Set(b.weeks.map(w=>w.id)))if(!roster.has(key))warnings.push(key+' 강사 확정 상태 확인');
    for(const f of b.fields){
      const l=sessions.get(lessonKey(f));
      const conflict=f.staff!=='대표'&&b.fields.some(v=>v.staff!=='대표'&&((v.staff===f.staff)!==(v.trainer===f.trainer)));
      if(!roster.has(f.trainer)||!l||!matches(f,l)||conflict)warnings.push(f.trainer+' / '+f.id+' / '+f.lesson+' 실습 연결 재확인. 집계 제외');
      else valid.push(f);
    }
    return {valid,warnings};
  }
  function summary(b,rows,key){
    ok(teachers(rows).includes(key),'강사를 먼저 선택하세요.');
    const weeks=b.weeks.filter(w=>w.id===key).sort((x,y)=>x.week-y.week);
    const visits=audit(b,rows).valid.filter(f=>f.trainer===key);
    const n=(xs,p)=>xs.filter(p).length;
    const ratio=(a,b)=>b?a+'/'+b+'건 ('+Math.round(100*a/b)+'%)':'측정 전';
    function trend(k){
      const xs=weeks.filter(w=>w[k]!==null);
      if(!xs.length)return '미측정';
      const show=w=>w.week+'주 '+w[k]+'점';
      return xs.length===1?show(xs[0])+' (한 번 측정)':show(xs[0])+' → '+show(xs.at(-1));
    }
    const latest=new Map();
    for(const w of weeks)if(w.result!=='미관찰')latest.set(w.topic,w.result);
    const weak=A.topics.filter((_,i)=>latest.get(i)==='도움 필요');
    const independent=n(visits,f=>f.result==='혼자 성공'),observed=n(visits,f=>f.result!=='미관찰');
    const index=new Map(rows.map(r=>[r.id,r]));
    const due=visits.filter(f=>A.days(index.get(f.id)).some(w=>w.lesson===f.lesson&&w.day===7&&w.due<=today()));
    const replies=due.map(f=>index.get(f.id).observations.find(x=>x.lesson===f.lesson&&x.day===7)).filter(Boolean);
    const direct=n(replies,x=>x.mode==='직접'),auto=n(replies,x=>x.mode==='자동');
    const lines=[key+'  주차 기록 '+weeks.length+'/12  미기록 '+(12-weeks.length),
      ['출석','보강','결석'].map(k=>k+' '+n(weeks,w=>w.attendance===k)).join('   '),
      ['제출','보완','미제출'].map(k=>k+' '+n(weeks,w=>w.task===k)).join('   '),
      '설명 '+trend('explain')+'   돌발 대응 '+trend('incident'),
      '최근 관찰에서 혼자 지도한 과목 '+n([...latest.values()],v=>v==='혼자 지도')+'/10   미관찰 '+(10-latest.size),
      '다음 연습   '+(weak.length?weak.join(', '):'도움이 필요하다고 기록한 과목 없음'),
      '확인한 수업 건별로 계산합니다. 같은 학생의 다른 수업은 별도입니다.',
      '학생이 혼자 성공한 비율 '+ratio(independent,observed)+'   미관찰 '+(visits.length-observed),
      '7일 회신 중 사용 비율 '+ratio(direct+auto,replies.length)+'   직접 '+direct+'   자동 '+auto+'   미사용 '+(replies.length-direct-auto),
      '점검일 전 '+(visits.length-due.length)+'   회신 '+replies.length+'/'+due.length+'   미회신 '+(due.length-replies.length)];
    if(observed>independent)lines.push('다음 수업에서는 순서를 말해 주기 전에 학생 혼자 한 번 더 시도하도록 기다려 주세요.');
    if(replies.length>direct+auto)lines.push('미사용 이유를 확인하고 5분 연습을 함께 골라 보세요.');
    if(due.length>replies.length)lines.push('회신이 없는 건은 사용 여부를 판단하지 마세요.');
    return lines.join('\n');
  }
  return {slots,blank,panel,load,dump,setPanel,teachers,lessons,setWeek,removeWeek,setField,removeField,flags:(b,r)=>audit(b,r).warnings,summary};
})(typeof module!=='undefined'&&module.exports?require('./core.js'):globalThis.Academy);
if(typeof module!=='undefined'&&module.exports)module.exports=Growth;
else globalThis.Growth=Growth;
