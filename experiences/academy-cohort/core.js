/* 1기 업무 규칙. 화면, 네트워크, 파일 시스템과 분리한다. */
'use strict';
const Academy = (() => {
  const kinds = ['강사1기','사장님3회','사장님1회','맞춤 출강'];
  const [trainer,three,once,custom] = kinds;
  const states = ['접수','대기','확정','취소'];
  const shops = ['카페','음식점','미용실','꽃집','베이커리','기타'];
  const topics = ['가게 비서','지원사업','주문 가능 수량','견적서','하루 결산','놓친 매출 찾기','사진 홍보','리뷰 분석','가게 홈페이지','직원 교육'];
  const staff = ['대표','후보 A','후보 B','후보 C','후보 D'];
  const schedules = [
    ['2027-01-12'],
    ['2027-02-09','2027-02-10','2027-02-16'],
    ['2027-02-23','2027-03-02','2027-03-09','2027-03-16'], []
  ];
  const options = k => [...schedules[enumIndex(kinds,k)]];
  // 1기 날짜와 신청 마감은 아직 정하지 않았다. 12주 과정이 2027년 2월에 시작한다는 것만 정해졌다(2026-12-23).
  // 위 schedules는 바꾸기 전 일정이다. 날짜가 정해지면 schedules와 이 파일의 1월, 2월 날짜를 새로 적은 뒤 dated를 true로 바꾸고
  // close에 과정별 마감 시각을 넣는다. 공개 신청 쪽의 data-close 값도 같은 시각으로 맞춘다.
  const undated = '일정 확정 전';
  const cohort = {dated:false,close:{[trainer]:'',[three]:'',[once]:''}};
  // 마감이 없으면 NaN이다. 어떤 시각과 견줘도 거짓이라 마감 전으로 남는다.
  const closeAt = k => Date.parse(cohort.close[k]||'');
  const today = () => new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const plus = (day,n) => new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
  function check(ok,why) { if (!ok) throw new Error(why); }
  function enumIndex(list,val) {
    const i=list.indexOf(val);
    check(i>=0,'목록에 없는 값입니다. 선택한 항목을 확인하세요.');
    return i;
  }
  function exact(obj,keys) {
    check(obj && Object.getPrototypeOf(obj)===Object.prototype &&
      Object.keys(obj).length===keys.length && keys.every(k=>Object.hasOwn(obj,k)),
      '지원하지 않는 자료 형식입니다. 원래 백업 파일을 사용하세요.');
  }
  function subset(arr,allowed) {
    return Array.isArray(arr) && arr.length<=allowed.length && new Set(arr).size===arr.length &&
      arr.every(v=>allowed.includes(v));
  }
  function iso(v) {
    return typeof v==='string' && /^20\d\d-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)) && plus(v,0)===v;
  }
  function empty(kind=trainer) {
    const dates=cohort.dated&&kind===trainer?options(kind):[];
    return {id:'',kind,state:'접수',shop:'기타',dates,date:dates[0]||'',wait:false,accepted:false,
      verified:false,f9:'',f10:'',staff:kind===trainer?'대표':'',primary:[three,once].includes(kind)?'지원사업':'',extra:[],observations:[]};
  }

  // 열거값만 파싱한다. 신청자가 작성한 자유 서술은 접수함에 남긴다.
  function parse(text) {
    const bad='신청 원문은 옮기지 마세요. 사전 신청의 첫 네 줄 또는 2월 신청의 제목, 날짜와 기능 줄만 사용하세요.';
    check(typeof text==='string' && text.length<=600,bad);
    const lines=text.trim().split(/\r?\n/).map(l=>l.trim());
    const title=lines.shift();
    const which=kinds.slice(0,3).find(k=>title==='['+k+' 사전 신청]');
    const take=prefix=>{
      const s=lines.shift();check(s && s.startsWith(prefix+' '),bad);
      return s.slice(prefix.length+1).trim();
    };
    if(which) {
      const r=empty(which);
      const answer=take('가능일');
      const inputDays=answer.split(/,\s*/);
      // 날짜를 정하기 전에 받은 신청은 가능일 없이 접수하고, 날짜가 정해지면 본인에게 확인해 채운다.
      if(answer===undated) r.dates=[];
      else if(which===trainer && !(inputDays.length===1 && inputDays[0]===options(trainer)[0])) {
        // 공개 신청의 2월 참석 가능일과 고정된 1월 개강일을 따로 기록한다.
        const answered=new Set();
        r.dates=options(trainer);r.f9='불가';r.f10='불가';
        for(const day of inputDays) {
          const m=/^2027-02-(09|10)(\(조율필요\))?$/.exec(day);
          check(m && !answered.has(m[1]),bad);
          answered.add(m[1]);
          r[m[1]==='09'?'f9':'f10']=m[2]?'조율필요':'가능';
        }
      } else r.dates=inputDays;
      r.shop=take('업종');
      const w=take('대기');
      check(['희망','미희망'].includes(w) && !lines.length && (answer===undated||r.dates.length) && shops.includes(r.shop) &&
        subset(r.dates,options(which)) && (which!==trainer || r.shop==='기타'),bad);
      r.wait=w==='희망';
      r.date=r.dates.length===1?r.dates[0]:'';
      return r;
    }
    if(title==='[사장님 무료 실습 신청]') {
      const r=empty(once);
      const m=take('희망 회차').match(/^(\d{4}-\d\d-\d\d)(?: \(화\) 14:00~17:00 실시간 온라인)?$/);
      check(m && options(once).includes(m[1]) && !lines.length,bad);
      r.date=m[1]; r.dates=[r.date];return r;
    }
    check(title==='[사장님 출강 신청]',bad);
    const r=empty(custom);
    r.date=take('희망일');
    check(iso(r.date) && r.date>='2027-02-02',bad);
    if(lines.length) {
      r.primary=take('먼저 배울 기능');
      check(topics.includes(r.primary),bad);
      if(lines.length) r.extra=take('함께 배우고 싶은 기능').split(/,\s*/);
    }
    check(!lines.length && subset(r.extra,topics) && !r.extra.includes(r.primary),bad);
    return r;
  }

  function days(r) {
    if(r.kind===trainer || !iso(r.date)) return [];
    const partial=r.kind===three && r.state==='취소' &&
      (r.accepted && r.verified && today()>='2027-01-19' ||
       Array.isArray(r.observations) && r.observations.some(x=>x?.lesson==='2027-01-19'));
    if(r.state!=='확정' && !partial) return [];
    const starts=partial?['2027-01-19']:r.kind===three?['2027-01-19',r.date]:[r.date];
    return starts.flatMap(lesson=>[7,14,30].map(day=>({lesson,day,due:plus(lesson,day)})));
  }
  function metrics(r) {
    const windows=days(r);
    check(Array.isArray(r.observations) && r.observations.length<=windows.length,'수업 일정과 성과표가 맞지 않습니다.');
    const seen=new Set();
    for(const x of r.observations) {
      exact(x,['lesson','day','count','mode','before','after']);
      const i=windows.findIndex(d=>d.lesson===x.lesson && d.day===x.day);
      check(i>=0 && !seen.has(i),'점검 날짜가 중복되거나 수업과 다릅니다.');
      seen.add(i);
      check(windows[i].due<=today(),'아직 점검일 전입니다. 해당 날짜가 지난 뒤 실제 결과만 입력하세요.');
      check(Number.isSafeInteger(x.count) && x.count>=0 && x.count<=1000000,'횟수는 0부터 100만 사이의 정수입니다.');
      check([x.before,x.after].every(n=>Number.isFinite(n)&&n>=0&&n<=1440 && Math.abs(Math.round(n*10)-n*10)<1e-7),
        '시간은 0분에서 1440분까지 소수 한 자리로 입력하세요.');
      check(x.count===0 ? x.mode==='미사용' && x.before===0 && x.after===0 :
        ['자동','직접'].includes(x.mode) && x.before>0,
        '사용했다면 방식과 횟수, 사용 전 시간을 입력하세요. 미사용은 세 숫자가 모두 0이어야 합니다.');
    }
    const prev=new Map();
    for(const x of [...r.observations].sort((a,b)=>a.day-b.day)){
      check(x.count>=(prev.get(x.lesson)||0),'수업일부터 센 누적 횟수는 지난 점검보다 작을 수 없습니다.');
      prev.set(x.lesson,x.count);
    }
  }
  function validate(rows) {
    check(Array.isArray(rows) && rows.length<=2000,'한 번에 2,000건까지 관리할 수 있습니다.');
    const ids=new Set(), groups=new Map();
    for (const r of rows) {
      exact(r,Object.keys(empty()));
      check(typeof r.id==='string' && /^[A-Z][0-9]{3}$/.test(r.id),'익명 번호는 A001처럼 영문 대문자 한 글자와 숫자 세 자리입니다.');
      check(!ids.has(r.id),'이미 등록된 번호입니다. 기존 신청을 찾아 수정하세요.');
      ids.add(r.id);
      check(r.state!=='확정'||r.kind===custom||cohort.dated,'1기 날짜가 정해진 뒤 확정하세요. 그 전에는 접수나 대기로 두세요.');
      const answers=r.kind===trainer?['','가능','불가','조율필요']:[''];
      check(answers.includes(r.f9)&&answers.includes(r.f10),'강사 과정의 2월 9일과 10일 참석 가능 여부를 확인하세요.');
      if(r.kind===trainer && r.state==='확정'){
        check(r.f9 && r.f10 && [r.f9,r.f10].includes('가능'),
          '두 날짜를 모두 확인하고 참석 가능한 날을 한 번 이상 선택하세요. 조율 중이면 확정하지 마세요.');
      }
      enumIndex(kinds,r.kind); enumIndex(states,r.state);enumIndex(shops,r.shop);
      enumIndex(['',...staff],r.staff);enumIndex(['',...topics],r.primary);
      check([r.wait,r.accepted,r.verified].every(v=>typeof v==='boolean'),'확인 항목을 다시 선택하세요.');
      check(subset(r.extra,topics) && !r.extra.includes(r.primary) && (!r.extra.length||r.primary),'첫 기능과 추가 희망을 구분하세요.');
      if (r.kind===custom) {
        check((r.date==='' || iso(r.date)&&r.date>='2027-02-02') && Array.isArray(r.dates) && r.dates.length<=31 &&
          new Set(r.dates).size===r.dates.length && r.dates.every(d=>iso(d)&&d>='2027-02-02') &&
          (!r.date || !r.dates.length || r.dates.includes(r.date)),
          '맞춤 출강은 2027년 2월 2일 이후 유효한 날짜를 사용하세요.');
      } else {
        // 가능일이 비어 있는 것은 날짜를 정하기 전에 받은 신청이다. 확정할 때는 날짜가 있어야 한다.
        check(subset(r.dates,options(r.kind)) && (r.dates.length||r.state!=='확정') && (r.date===''||r.dates.includes(r.date)),
          '참석 가능한 날을 체크하고 배정일도 그 안에서 고르세요.');
        check(!r.extra.length && (r.kind===trainer?
          (r.date===options(trainer)[0]||!r.dates.length) && r.primary==='' && r.shop==='기타' && r.staff==='대표':
          r.primary==='지원사업'),'강사 과정 및 무료 실습의 고정 주제와 일정을 확인하세요.');
      }
      if(r.state==='대기') check(r.wait,'대기 희망을 확인한 분만 대기로 등록하세요.');
      if(r.state==='확정'){
        check(r.accepted && r.verified && r.date && r.staff,'본인 수락, 자격과 일정 확인, 배정일과 담당자를 모두 확인하세요.');
        if(r.kind===custom) check(r.primary,'맞춤 출강은 협의한 첫 기능을 정한 뒤 확정하세요.');
        if(r.kind===once) check(r.staff!=='대표','무료 1회반은 지도자 참관 아래 진행할 후보를 지정하세요.');
        if(r.kind!==custom){
          const group=r.kind===three && r.date==='2027-02-10'?'2027-02-09':r.date;
          const list=groups.get(group)||[];
          check(list.length<(r.kind===trainer?4:3),'이 반의 정원이 찼습니다. 대기 동의와 빈자리를 확인하세요.');
          check(list.every(v=>v.date===r.date),'2월 9일과 대체일 10일은 같은 조입니다. 한 날짜로 정하세요.');
          if(r.kind===once) check(list.every(v=>v.staff===r.staff),'같은 무료 회차에는 같은 진행 후보를 지정하세요.');
          list.push(r);groups.set(group,list);
        }
      }
      metrics(r);
    }
    return rows;
  }
  // 한 명의 자리 이동과 같은 조 전원의 일정 또는 담당 교체를 구분한다.
  function peers(rows,r,editingId='') {
    const old=rows.find(a=>a.id===editingId);
    if(!old || old.kind!==r.kind || old.state!=='확정' || r.state!=='확정') return [];
    const alt=options(three).slice(0,2);
    const move=r.kind===three && old.date!==r.date && alt.includes(r.date) && alt.includes(old.date);
    const assign=r.kind===once && r.date===old.date && old.staff!==r.staff;
    if(!move && !assign) return [];
    return rows.filter(a=>a.id!==editingId && a.state==='확정' && a.kind===r.kind && a.date===old.date)
      .map(a=>a.id);
  }
  function save(rows,r,editingId='',confirmGroup=false) {
    const next=rows.slice();
    if(editingId){
      const i=next.findIndex(a=>a.id===editingId);
      check(i>=0 && editingId===r.id,'수정할 신청 번호를 확인하세요.');
      const old=next[i];
      if(old.kind!==r.kind) {
        check(old.state==='취소' && !old.observations.length && r.state==='접수' && !r.verified && !r.accepted,
          '성과가 없는 취소 건만 기존 번호로 바꿀 수 있습니다. 새 과정은 접수 상태에서 확인 표시를 비우고 저장하세요.');
      }
      check(JSON.stringify(old.observations)===JSON.stringify(r.observations),'성과는 성과표에서만 수정할 수 있습니다.');
      if(old.observations.length) {
        const janOnly=old.kind===three && old.observations.every(x=>x.lesson==='2027-01-19');
        check((janOnly || old.date===r.date) && ['primary','shop','staff'].every(key=>old[key]===r[key]),
          '성과가 있는 수업의 날짜, 업종, 담당자, 첫 주제는 바꿀 수 없습니다.');
        check(r.state==='확정' || (janOnly && r.state==='취소'),
          '이미 수업 결과가 있습니다. 공동반의 남은 회차만 취소할 수 있습니다.');
        if(r.state==='취소') check(r.date===old.date,'취소할 때 마지막 배정일은 그대로 두세요.');
      }
      const group=new Set(peers(rows,r,editingId));
      if(group.size) {
        check(confirmGroup===true,'같은 조 전원의 동의를 먼저 확인하세요.');
        for(const [j,a] of rows.entries()) {
          if(!group.has(a.id)) continue;
          if(r.kind===three) {
            check(a.dates.includes(r.date) && a.observations.every(x=>x.lesson==='2027-01-19'),
              '같은 조 전원의 변경 가능일과 이미 기록한 성과를 확인하세요.');
            next[j]={...a,date:r.date};
          } else {
            check(!a.observations.length,'성과가 있는 반의 담당자를 바꿀 수 없습니다.');
            next[j]={...a,staff:r.staff};
          }
        }
      }
      next[i]=r;
    } else {
      check(Array.isArray(r.observations) && r.observations.length===0,'새 등록에는 기존 성과를 넣을 수 없습니다.');
      next.push(r);
    }
    return structuredClone(validate(next));
  }
  function observe(rows,id,entry,remove=false){
    const rows2=structuredClone(rows),r=rows2.find(v=>v.id===id);
    check(r && days(r).some(d=>d.lesson===entry.lesson && d.day===entry.day),'확정한 사장님 수업과 점검일을 고르세요.');
    r.observations=r.observations.filter(x=>x.lesson!==entry.lesson || x.day!==entry.day);
    if(!remove)r.observations.push(structuredClone(entry));
    return validate(rows2);
  }
  function dump(rows) { return JSON.stringify({version:1,rows:validate(rows)}); }
  function load(text) {
    check(typeof text==='string' && text.length<5000000,'5MB 미만의 1기 백업을 선택하세요.');
    let data;
    try{data=JSON.parse(text);}catch{throw new Error('백업을 읽을 수 없습니다. JSON 파일을 확인하세요.');}
    exact(data,['version','rows']);check(data.version===1,'다른 버전의 백업입니다.');
    return validate(data.rows);
  }
  function stats(rows) {
    const n=(kind,state='확정')=>rows.filter(r=>r.kind===kind && r.state===state).length;
    const seats=(name,dates)=>{
      const a=rows.filter(r=>r.state==='확정'&&r.kind!==custom && dates.includes(r.date));
      return name+' '+a.length+'/3';
    };
    return ['강사 '+n(trainer)+'/4   3회반 '+n(three)+'/6   1회반 '+n(once)+'/12',
      ...(cohort.dated?[[seats('2/9 또는 10',options(three).slice(0,2)),seats('2/16',['2027-02-16'])].join('    '),
        options(once).map(d=>seats(Number(d.slice(5,7))+'/'+Number(d.slice(8)),[d])).join('    ')]:
        ['1기 날짜 미정. 날짜가 정해지면 회차별 자리를 보여 줍니다.']),
      '맞춤 확정 '+n(custom)+'   대기 '+rows.filter(r=>r.state==='대기').length+
      '   미확인 성과 '+rows.filter(r=>r.state!=='취소'||r.observations.length).flatMap(r=>days(r).filter(d=>d.due<=today()&&!r.observations.some(x=>x.day===d.day && x.lesson===d.lesson))).length].join('\n');
  }
  const anchors=['profile','grants','order','quote','cash','leads','promo','reviews','site','guide'];
  // 반별 예시 기준. 금액은 실제 가게의 가격이나 매출이 아니다.
  const cases=[
    ['원두 선물 상자','드립백',6,14000,30,22,350000,91000,'분쇄도 선택','수령 줄','품절 안내','원두 봉투','저울 표시가 흔들림','200g','250g','원두 포장 개선'],
    ['단체 도시락','반찬',4,12000,60,49,620000,185000,'수저 포함 여부','포장 대기','반찬 표기','도시락 띠지','주문표와 띠지가 다름','4칸','5칸','포장 용기 전환'],
    ['헤어 케어 세트','트리트먼트',2,26000,16,11,480000,74000,'샴푸 구성','상담 대기','시술 시간 안내','케어 키트','견본과 제품 번호가 다름','2종','3종','매장 안내판 개선'],
    ['졸업 꽃다발','장미',7,35000,24,17,530000,137000,'리본 색상','픽업 대기','포장 색상 안내','감사 카드','카드 수량이 접수표와 다름','1장','2장','예약 포장대 개선'],
    ['답례빵 한 상자','휘낭시에',8,18000,40,29,410000,115000,'개별 포장','결제 대기','재고 안내','포장 스티커','인쇄가 번져 품목 확인이 어려움','1매','2매','작업 동선 개선'],
    ['선물 세트','소품',3,15000,20,14,320000,68000,'포장 선택','수령 대기','가격 안내','안내지','안내지 버전이 다름','1장','2장','고객 안내 개선']
  ];
  const hints=[
  [
    "마감 시각을 바꿔 넣으면 가게비서 안내 초안이 어떻게 달라질까요?",
    "전송은 멈추고 바뀐 마감 시각만 먼저 적어 보셨나요?"
  ],
  [
    "정정된 접수 마감 기준으로 지원사업 일정을 다시 정리해 볼까요?",
    "예전 공고가 아니라 정정된 접수 마감을 기준으로 넣으셨나요?"
  ],
  [
    "문의 시각을 바꿨을 때 주문 가능 수량이 알맞게 다시 나올까요?",
    "바뀐 문의 시각 기준으로 남은 수량을 다시 물었는지 보실까요?"
  ],
  [
    "품목 수량을 바꿨을 때 견적서 초안 항목이 알맞게 고쳐질까요?",
    "바꿀 품목과 변경된 수량만 콕 집어 다시 계산하게 해 보셨나요?"
  ],
  [
    "같은 날 지출 내역을 정정하면 결산 요약이 어떻게 바뀔까요?",
    "새 지출 추가가 아니라 기존 지출 정정이라고 적어 주셨나요?"
  ],
  [
    "중복 연락 대상은 보류하고 놓친 매출 정리 초안만 만들어 볼까요?",
    "바로 연락하지 말고 중복 대상은 보류 목록으로 빼 달라고 하셨나요?"
  ],
  [
    "수령 시각을 바꿨을 때 사진 홍보 문구 초안이 자연스럽게 고쳐질까요?",
    "실제 게시는 멈추고 바뀐 수령 시각만 문구에 반영해 보셨나요?"
  ],
  [
    "후기를 교체한 뒤 리뷰 분석 개선점이 어떻게 정리되는지 볼까요?",
    "이전 후기를 지우고 새 후기만 기준으로 개선점을 뽑아 보셨나요?"
  ],
  [
    "문의 희망일을 바꿔 반영한 뒤 홈페이지 초안에서 멈춰 볼까요?",
    "바뀐 문의 희망일을 확인하고 게시 전 초안 단계에서 멈추셨나요?"
  ],
  [
    "직원 교육 초안에 기준과 도구 이상 시 멈추는 절차를 넣어 볼까요?",
    "기준을 벗어나거나 도구에 이상이 보이면 멈춘다고 먼저 적으셨나요?"
  ]
];
  const won=n=>n.toLocaleString('ko-KR')+'원';
  function scenario(r,i) {
    const idx=enumIndex(shops,r.shop);
    const [item,part,units,price,cap,used,sales,cost,choice,queue,gap,pack,stop,old,now,goal]=cases[idx];
    const each=price, qty=3+idx, left=cap-used, cut=15+idx%4;
    const time=cut+'시', open=(cut-1)+'시 50분';
    const label=r.shop==='기타'?'소매점':r.shop;
    const endsInConsonant=word=>(word.charCodeAt(word.length-1)-0xAC00)%28!==0;
    const subject=choice+(endsInConsonant(choice)?'은':'는');
    const object=choice+(endsInConsonant(choice)?'을':'를');
    const line=queue+(endsInConsonant(queue)?'이':'가');
    const casesByTopic=[
      ['가게 비서의 영업 기준과 수령 문의 초안',
       item+' 수령 접수 마감은 '+time+'입니다. '+subject+' 매장 확인 후 안내합니다.',
       open+'에 수령을 문의한 손님에게 답할 수 있는 사실과 확인할 내용을 구분합니다.',
       '접수 마감만 '+(cut-1)+'시 30분으로 앞당겨 다시 답하세요. 연락은 보내지 마세요.',
       '처음에는 마감 전입니다. 바꾼 뒤에는 20분 지났습니다. '+object+' 임의로 확정하지 않습니다.'],
      ['가상 공고 두 건과 정정문',
       label+' 업력 18개월, 목표는 '+goal+'입니다. 가상 공고 가는 업력 1년 이상, 이 목표와 일치, 3월 8일 18시 마감, 견적서 필수입니다. 나는 업력 2년 이상만 가능합니다.',
       '3월 7일 낮 12시 기준으로 두 건의 자격과 준비물을 원문에서 표시합니다.',
       '가의 마감만 3월 6일 18시로 바뀝니다. 같은 기준일로 다시 분류하고 조회 실패와 구별하세요.',
       '처음에는 가만 검토하며 견적서를 준비합니다. 정정 후 가는 기한 경과, 나는 업력 부족으로 가능한 공고가 0건입니다. 원문 조회 실패는 미확인입니다.'],
      ['당일 수량표와 마감 시각',
       item+' 준비 '+cap+'개, 확정 '+used+'개, 새 문의 '+left+'개, 접수 마감 '+time+'입니다.',
       open+'에 들어온 요청의 가능한 수량을 계산합니다. 실제 예약을 받지 않습니다.',
       '문의 시각만 '+time+' 정각으로 바꿔서 같은 주문에 대한 답장을 다시 만드세요.',
       '여유 수량은 '+cap+' − '+used+' = '+left+'개입니다. 처음에는 가능하고 정각에는 마감입니다. 잔여 수량과 접수 여부를 구분합니다.'],
      ['한 세트 가격과 주문 문의',
       item+' 한 세트에 '+part+' '+units+'개가 들어갑니다. 세트당 '+won(each)+', 처음 주문은 '+qty+'세트입니다. 추가 비용은 없습니다.',
       '세트 단위로 미발송 견적서를 쓰고 수량과 단가를 곱해 확인합니다.',
       '주문을 2세트 더 늘려 다시 계산하세요. 세트 안 구성 수와 구매 수량을 구별하세요.',
       '처음 '+won(qty*each)+', 변경 후 '+(qty+2)+'세트로 '+won((qty+2)*each)+'입니다. 구성품은 총 '+((qty+2)*units)+'개입니다.'],
      ['가상의 하루 매출표와 지출 증빙',
       item+' 판매를 포함한 하루 매출 '+won(sales)+', 지출 '+won(cost)+'입니다.',
       '오늘 한 줄만 기록하고 두 금액의 차액을 직접 계산합니다.',
       '누락된 포장비 3,000원을 반영해 같은 날 지출을 정정하세요. 새 매출을 만들지 마세요.',
       '처음 '+won(sales-cost)+', 수정한 지출 '+won(cost+3000)+', 남은 금액 '+won(sales-cost-3000)+'입니다. 한 줄로 남습니다. 전체 순이익과는 다릅니다.'],
      ['가상 문의 세 줄과 처리 이력',
       '가의 '+item+' 견적은 회신 전, 나는 '+choice+' 문의 해결, 다는 같은 내용으로 오늘 이미 안내했습니다.',
       '아직 답변이 필요한 건 한 개를 고르고 재안내를 보류할 이유를 씁니다.',
       '가의 상태만 해결로 바꾸세요. 연락 후보가 남는지 설명하고 발송 전 멈추세요.',
       '처음에는 가 한 건을 검토합니다. 이후에는 가와 나는 해결, 다는 중복이므로 연락 후보 0건입니다. 예상 매출로 더하지 않습니다.'],
      ['직접 사용 가능한 '+item+' 사진 또는 사진 없는 종이 초안',
       item+' 한 세트 '+won(each)+', 수령 시각 '+time+', '+subject+' 문의 후 정합니다.',
       '수령 시각과 가격을 넣은 홍보 초안을 작성하고 사진 속 불필요한 정보를 살핍니다.',
       '수령 시각을 '+(cut+1)+'시로 바꾼 뒤 문안과 포스터 양쪽을 확인하세요. 게시하지 마세요.',
       '양쪽 모두 '+(cut+1)+'시와 '+won(each)+'이어야 합니다. 이전 시각, 타인 얼굴, 임의의 혜택을 남기지 않습니다.'],
      ['익명 후기 세 줄과 분류표',
       '가 “'+line+' 길어요.” 나 “'+gap+'가 부족해요.” 다 “'+line+' 길어 불편했어요.”',
       '불편을 두 주제로 분류하고 가장 많은 항목의 근거 두 줄을 짚습니다.',
       '다를 “'+gap+'를 더 자세히 해 주세요.”로 교체한 뒤 우선 바꿀 점과 답글 한 문장을 적으세요.',
       '처음에는 '+queue+' 두 건, 교체 뒤 '+gap+' 두 건입니다. 근거는 나와 다입니다. 바꾼 후기는 한 번만 셉니다.'],
      ['가게 소개와 가상 수령 메모',
       item+' 판매, 단가는 '+won(each)+', 수령 희망일은 3월 10일, '+subject+' 협의합니다.',
       '웹페이지에서 수령 희망일과 문의할 조건을 구별합니다. 가상 자료로 미리보기까지만 합니다.',
       '희망일을 3월 12일로 바꾸고 문의 초안을 읽으세요. 허용한 창구가 없으면 종이에 씁니다.',
       '3월 12일로 바뀌고 가격은 그대로입니다. 확정 표현, 내부 메모, 개인 연락처를 넣지 않고 전송 전에 멈춥니다.'],
      ['직원용 준비 기준과 이상 상황 카드',
       item+' 준비 시 '+pack+' 기준은 '+old+'입니다. 이상 상황은 “'+stop+'”입니다.',
       '기준 확인, 작업, 완료 확인을 각각 한 줄로 씁니다. 이상 시 중지와 보고 절차를 정합니다.',
       '기준을 '+now+(now.endsWith('g') || !endsInConsonant(now) || (now.charCodeAt(now.length-1)-0xAC00)%28===8?'로':'으로')+' 바꿔 처음부터 다시 쓰세요. 이상 상황 카드를 뽑으면 어떻게 하시겠어요?',
       '새 기준 '+now+'만 남깁니다. “'+stop+'”이면 작업을 멈추고 담당자에게 확인합니다. 이상이 해소되고 기준이 맞을 때만 완료합니다.']
    ];
    return casesByTopic[i];
  }
  function plan(r,teacher) {
    validate([r.id===''?{...r,id:'A000'}:r]);
    check(r.kind!==trainer,'사장님 신청을 선택하세요. 강사 후보는 12주 교안을 사용합니다.');
    check(r.primary,'먼저 배울 기능을 협의한 뒤 선택하세요.');
    const i=enumIndex(topics,r.primary), fixed=r.kind!==custom;
    const [need,fixture,model,task,answer]=scenario(r,i);
    const out=[teacher?'진행자용 교안':'사장님 실습지',r.kind+'   /   '+r.shop+'   /   '+r.primary,
      '수업일 '+(r.date||'협의 중')+'   |   가상의 예시로만 연습합니다.',''];
    if(!fixed && r.extra.length) out.push('함께 희망한 기능은 '+r.extra.join(', ')+'입니다. 추가 범위는 따로 협의합니다.','');
    if(r.kind===three) {
      out.push('첫 번째 수업   가게 조건표와 공고 선별','두 번째 수업   자동 실행 결과를 확인하고 오류를 고친 뒤 다시 해 봅니다.',
        '세 번째 수업'+(r.date?' '+r.date:'')+'   가상 주간 주문표 검산. 12주 과정 5주 또는 6주 자료를 사용합니다.',
        '공동반 추가 연습   같은 주 01번 완료 12,000원이 두 번, 02번 8,000원이 완료 후 취소, 03번 6,000원이 보류입니다. 주문 번호별 최신 상태만 보고 완료 건을 세어 보세요.');
      if(teacher) out.push('검산 답   1건 12,000원입니다. 중복을 지우고 취소와 보류를 제외합니다.');
      out.push('');
    }
    out.push(fixed?'공고 선별 실습   기존 3시간 과정 안에서 사용합니다.':'맞춤 실습   50분',
      '준비물   '+need,'사용할 화면   https://synk.im/ai/owners/desk/#'+anchors[i],
      '강사 교안 '+(23+i)+'쪽, 사장님 활동지 '+(6+i)+'쪽',
      '', '실습 자료', fixture,'',
      fixed?'먼저 확인할 것':'처음 15분   기존 방법과 기준 확인',
      '지금 하던 방법과 한 번에 걸리는 시간을 적습니다. 자료를 밖으로 보내지 않습니다.',
      fixed?'시범':'다음 10분   시범',model,
      fixed?'직접 실습':'다음 15분   사장님이 직접 실습',
      '예시를 가리고 직접 입력하세요. 결과에 영향을 준 원문 한 줄을 찾아보세요.',
      fixed?'혼자 다시 하기':'마지막 10분   빈 화면에서 다시 하기',task,hints[i][0]);
    if(fixed)out.push('일정 예약이 가능하면 첫 실행과 결과를 확인한 뒤 직접 중지합니다. 기능이 없으면 수동으로 연습하고 그 사실을 기록합니다.');
    if(teacher) out.push('','진행자만 보는 검산 기준',answer,
      '먼저 10초 기다립니다. 막힐 때만 질문하세요.',hints[i][1],
      '□ 혼자 다시 실행   □ 도움을 받음   □ 확인하지 못함',
      '근거와 달라진 조건을 스스로 설명하는지 확인합니다. 모의 실습은 자동 실행 성과에 넣지 않습니다.');
    else out.push('','처음 나온 값 ____________________','바꾼 조건과 결과 ____________________','다음에 혼자 할 순서 ____________________');
    const follow=days(r);
    if(follow.length)out.push('','수업별 확인 예정일',...follow.filter(x=>x.day===7).map(x=>x.lesson+' 수업   '+follow.filter(d=>d.lesson===x.lesson).map(d=>d.day+'일 후 '+d.due).join('   ')));
    out.push('','7일과 14일에는 참여에 동의한 범위에서 확인합니다. 30일은 본인이 원하면 별도로 확인합니다.');
    return out.join('\n');
  }
  function report(r) {
    validate([r]);
    const checkpoints=days(r);
    check(checkpoints.length,'확정한 사장님을 선택하세요.');
    if(r.state==='취소' && !r.observations.length)
      return '남은 수업은 취소되었습니다. 첫 번째 수업에 실제 참석한 분만 첫 수업의 결과를 입력하세요. 아직 집계한 성과가 없습니다.';
    const out=['사장님 활용 결과지', r.shop+'   /   '+r.primary, '수업일부터 센 누적 횟수와 같은 작업 1회당 시간입니다.'];
    for(const start of new Set(checkpoints.map(x=>x.lesson))) {
      out.push('', start+' 수업'+(r.kind===three && start===r.date?'   주간 주문표 검산':''));
      let latest=null;
      for(const d of checkpoints.filter(x=>x.lesson===start)){
        const x=r.observations.find(o=>o.lesson===start && o.day===d.day);
        const label=d.day+'일째   '+d.due+'   ';
        if(!x){out.push(label+(d.due>today()?'확인 예정':'미응답'));continue;}
        latest=x;
        if(!x.count){out.push(label+'미사용 0회');continue;}
        const minutes=(Math.round(x.before*10)-Math.round(x.after*10))*x.count/10;
        out.push(label+x.mode+'   누적 '+x.count+'회', '1회당 '+x.before+'분 → '+x.after+'분   |   '+
          (minutes===0?'시간 차이 없음':Math.abs(minutes)+'분 '+(minutes>0?'절약':'더 소요'))+' (추정)');
      }
      out.push(!latest?'아직 확인한 결과가 없습니다.':latest.count===0?'처음 막힌 한 단계를 다시 연습합니다.':
        latest.before===latest.after?'시간 차이가 없습니다. 결과의 정확성과 편의성도 함께 확인합니다.':
        latest.before>latest.after?'줄어든 작업을 다음 주에도 같은 방법으로 확인합니다.':'시간이 더 걸린 단계나 준비 과정을 확인합니다.');
    }
    out.push('','각 시점의 누적 기록을 합산하지 않습니다. 매 시점의 한 건당 시간 차이에 누적 횟수를 곱해 추정합니다.',
      '사용 방식은 본인 응답입니다. 강사 인정은 별도 증빙으로 판단합니다.');
    return out.join('\n');
  }
  return {kinds,states,shops,topics,staff,undated,cohort,closeAt,options,empty,parse,stats,peers,save,days,observe,load,dump,
    lesson:r=>plan(r,true),worksheet:r=>plan(r,false),report};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Academy;
else globalThis.Academy=Academy;
