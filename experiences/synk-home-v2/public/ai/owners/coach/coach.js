/* 화면이나 저장소에 접근하지 않는 수업 규칙. 브라우저와 Node에서 같은 입력을 사용한다. */
'use strict';
globalThis.Coach = (function(C){
  const shops=['카페','음식점','미용실','꽃집','베이커리','기타'];
  const deskKeys=['profile','grants','order','quote','cash','leads','promo','reviews','site','guide'];
  const course=t=>C.courses[t];
  const topic=t=>course(t).topic;
  const desk=t=>'/ai/owners/desk/#'+deskKeys[t];
  const need=(ok,m)=>{if(!ok)throw new Error(m);};
  function template(t,shop){
    need(shops.includes(shop),'업종을 골라 주세요.');
    const particle=(shop.charCodeAt(shop.length-1)-0xac00)%28?'과':'와';
    return (shop==='기타'?'[업종]':shop)+' 업무 연습\n'+course(t).template.replaceAll('[가게 업종]과',shop==='기타'?'[업종] 및':shop+particle).replaceAll('[가게 업종]',shop==='기타'?'[업종]':shop)+'\n'+course(t).check;
  }

  // 띄어쓰기 차이를 줄인 글자 2, 3개 묶음. 예문에서 IDF를 구하고 코사인 유사도로 가장 가까운 이웃을 고른다.
  function features(text){
    const s=text.toLowerCase().normalize('NFC').replace(/[^가-힣a-z0-9]/g,'');
    const f=new Set();
    for(const n of [2,3])for(let i=n;i<=s.length;i++)f.add(s.slice(i-n,i));
    return f;
  }
  function classifier(examples){
    const freq=new Map();
    const samples=examples.map(([text,tag])=>{
      const f=features(text);
      for(const v of f)freq.set(v,(freq.get(v)||0)+1);
      return {tag,f};
    });
    const weight=v=>(1+Math.log((samples.length+1)/(1+(freq.get(v)||0))))**2;
    const norm=f=>Math.sqrt([...f].reduce((n,v)=>n+weight(v),0))||1;
    for(const item of samples)item.norm=norm(item.f);
    return text=>{
      const f=features(text),base=norm(f);
      let best={score:0};
      for(const sample of samples){
        let dot=0,overlap=0;
        for(const v of sample.f)if(f.has(v)){dot+=weight(v);overlap++;}
        const score=dot/base/sample.norm;
        if(score>best.score)best={tag:sample.tag,score,overlap};
      }
      return best;
    };
  }
  const lessons=C.courses.map((c,t)=>{
    const cases=[[c.question,['수업질문',c.answer]],...[...C.drills[t].faq].map(x=>[x.q,['수업질문',x.a]])];
    for(const [code,answer,qs] of [
      ['첫걸음',c.step,['어디서 시작하죠','처음인데 어떻게 하나요','무엇을 입력해야 하나요','어떤 자료가 필요한가요','첫 단계 알려주세요']],
      ['검산',c.check+' '+c.step,['결과가 맞는지 어떻게 확인하나요','숫자가 틀렸어요','오류가 났어요','어떻게 검산하죠','잘못 나온 결과를 고치려면']],
      ['재시도',c.retry,['다시 연습할래요','다른 예시를 보고 싶어요','새로운 과제로 응용해 보고 싶어요','다른 업종 사례도 있나요']]
    ])for(const q of qs)cases.push([q,[code,answer]],[c.topic+' '+q,[code,answer]]);
    return classifier(cases);
  });
  function tutor(t,q){
    const c=course(t),s=q.trim();
    need(s.length>0&&s.length<=1000,'한 가지 질문을 1,000자 안으로 적어 주세요.');
    // 화면에 나온 세 표현을 그대로 답하면 해당 단계로 바로 연결한다.
    const follow=compact(s).replace(/때(?:가|에|부터)?(?:막혔어요|막혔습니다|막혀요|막힙니다|어려워요|어렵습니다|헷갈려요|잘안돼요|이에요|예요|에요|입니다|요)?$/, '때');
    if(follow==='처음입력할때')return {known:true,code:'첫걸음',text:c.step};
    if(follow==='결과를확인할때')return {known:true,code:'검산',text:c.check+' '+c.step};
    if(follow==='다시해볼때')return {known:true,code:'재시도',text:c.retry};
    const best=lessons[t](s);
    const unrelated=C.courses.some((x,n)=>n!==t&&s.includes(x.topic)&&!s.includes(c.topic));
    if(!unrelated&&best.score>=0.31&&best.overlap>=3)return {known:true,code:best.tag[0],text:best.tag[1]};
    if(!unrelated&&t===3&&/단가|합계|곱셈|배송비/.test(s)&&/틀|오류|검산|안 맞|다르|달라|빠졌|이상/.test(s)){
      return {known:true,code:'검산',text:c.step+' '+c.check};
    }
    return {known:false,code:'추가설명',text:unrelated?'상단에서 질문에 맞는 업무를 고른 뒤 다시 물어보세요.':
      '처음 입력할 때, 결과를 확인할 때, 다시 해볼 때 중 어디에서 막히셨나요? '+c.check};
  }
  function question(t,shop,code){
    need(shops.includes(shop)&&['첫걸음','검산','재시도','수업질문','추가설명'].includes(code),'업종과 질문을 다시 확인해 주세요.');
    return '[수업 복습 문의]\n업무 '+topic(t)+'\n'+shop+' '+code;
  }

  const dialogue=classifier([
    ['어느 부분이 가장 어려우세요','ask'],['처음에 어디에서 막히셨나요','ask'],['지금 어떤 상황인지 말씀해 주실래요','ask'],
    ['빈칸에 하나씩 넣고 직접 해 보세요','try'],['먼저 손으로 입력해서 계산해 보세요','try'],['본인이 스스로 눌러 보실래요','try'],
    ['무엇이 빠졌는지 확인해 볼까요','check'],['다시 원문과 비교하면 어디가 달라요','check'],['이 결과가 맞다고 생각하는 이유가 뭔가요','check'],
    ['새로운 예시로 바꿔 다시 해 보세요','again'],['이번에는 조건을 달리해 응용할까요','again'],['다른 상황에서 혼자서 할 수 있나요','again']
  ]);
  // 가상 대화의 반응을 고르는 분류와, 강사가 표시한 근거를 집계하는 기능을 분리한다.
  const asksStudent=s=>/[?？]/.test(s)||/(?:나요|까요|습니까|어때요|인가요|신가요|실래요|어떠세요)[.。]?\s*$/.test(s);
  function questionMarks(text){
    // 소수점은 유지한다. 물음표 다음 문장을 같은 질문의 근거로 쓰지 않는다.
    const parts=text.split(/[.!。！]+(?=\s|$)|[\r\n]+/);
    return parts.flatMap(part=>part.split(/[?？]+/).slice(0,-1)).map(v=>v.trim()).filter(Boolean);
  }
  const attempt=s=>/채워|만들어\s*보|해\s*보|직접|시도|입력|눌러|계산해|작성해|찾아보|골라|바꿔|적어|따라|비교해|보여\s*주/.test(s);
  // 교안이 제시하는 확인 질문 자체는 짧은 동의어 목록과 별개로 인식한다.
  const compact=s=>s.normalize('NFC').replace(/[^가-힣a-zA-Z0-9]/g,'');
  const goals=C.courses.map(c=>compact(c.check));
  const steps=C.courses.map(c=>compact(c.step));
  const practiceCue=(t,s)=>compact(s).includes(steps[t])||attempt(s);
  const obstacle=s=>/막[히혔힌막]|어려[운우움워]|힘[든드들]|반신반의|의심|헷갈|모르시|불편|궁금/.test(s);
  const verify=(t,s)=>compact(s).includes(goals[t])||/확인|검산|누락|빠[진졌짐]|비교|근거|맞[나을는]|틀[리린렸]|다른 점|달라|일치하/.test(s);
  const jargon=s=>s.match(/프롬프트|파라미터|파인튜닝|토큰|할루시네이션|임베딩|컨텍스트윈도우|컨텍스트|워크플로우|\b(?:API|RAG|LLM|JSON|CSV|OCR|CLI)\b/gi)||[];
  const line=(t,p,k)=>C.personas[p][k].replaceAll('{업무}',topic(t));
  const start=(t,p)=>line(t,p,'start');
  function reply(t,p,s,turns){
    need(s.trim()&&s.length<=2000,'학생에게 건넬 질문이나 설명을 한 가지 적어 주세요.');
    const intent=dialogue(s),type=intent.score>=0.24?intent.tag:'';
    const d=C.drills[t],seen=v=>turns.some(x=>x.student.includes(v));
    const demo=compact(s).includes(steps[t]),goal=compact(s).includes(goals[t]);
    if(!demo&&!goal&&(jargon(s).length||s.length>240))return line(t,p,'confused');
    if((type==='again'||/다른 예|응용|새로운|다시 해|조건을 바/.test(s))&&seen(d.found))
      return seen(d.again)?line(t,p,'finish'):d.again;
    // “어디가 어려운지 확인”은 첫 진단이다. 원문 대조나 계산을 권한 경우는 실습으로 이어 간다.
    if(!demo&&!goal&&!seen(d.stuck)&&!seen(d.found)&&obstacle(s)&&
      /어디|어느|무엇|어떤|뭐가|힘든 점|어려운 점|막힌 (?:곳|부분)/.test(s)&&
      /[?？]|나요|까요|세요|습니까|말씀|알려|이야기/.test(s)&&
      !/원문|검산|빠[진졌짐]|누락|비교|근거|계산|직접|적어|채워|입력해|눌러|작성해|만들어/.test(s))return d.stuck;
    if(goal||!demo&&(type==='check'||verify(t,s))&&(asksStudent(s)||attempt(s))){
      if(seen(d.found))return seen(d.again)?line(t,p,'finish'):d.again;
      return d.found;
    }
    if(!demo&&!seen(d.found)&&!attempt(s)&&asksStudent(s)&&(obstacle(s)||type!=='try')){
      return seen(d.stuck)?line(t,p,'ask'):d.stuck;
    }
    if(type==='try'||practiceCue(t,s)){
      if(seen(d.found))return seen(d.again)?line(t,p,'finish'):d.again;
      if(p===2&&!seen(line(t,p,'check')))return line(t,p,'check');
      return seen(d.stuck)?line(t,p,'check'):line(t,p,'try')+' '+d.stuck;
    }
    return line(t,p,turns.length%2?'check':p===0?'confused':'ask');
  }
  function feedback(t,transcript,seconds,consent){
    need(consent===true,'두 가지 모의 연습 모두 분석 동의가 필요합니다.');
    need(transcript.length<=20000,'모의 대화는 2만 자까지 분석할 수 있습니다.');
    const turns=[];
    for(const s of transcript.trim().split(/\r?\n/).map(x=>x.trim()).filter(Boolean)){
      const m=/^(강사|학생)(?:\s*[:：]\s*|\s+|$)(.*)$/.exec(s);
      if(m)turns.push({speaker:m[1],text:m[2].trim()});
      else {need(turns.length,'각 발언 앞에 강사 또는 학생을 적어 주세요.');turns.at(-1).text+=' '+s;}
    }
    need(turns.every(x=>x.text.trim()),'강사나 학생 표시 뒤에 대사를 적어 주세요.');
    const teachers=turns.filter(x=>x.speaker==='강사'),students=turns.filter(x=>x.speaker==='학생');
    need(teachers.length,'강사가 한 말을 한 줄 이상 적어 주세요.');
    need(seconds===null||Number.isInteger(seconds)&&seconds>0&&seconds<=36000,'말한 시간은 1초부터 36000초까지 정수로 적거나 비워 주세요.');
    const count=f=>teachers.filter(x=>f(x.text)).length;
    const words=teachers.flatMap(x=>jargon(x.text));
    const marked=teachers.map(x=>questionMarks(x.text)).filter(parts=>parts.length);
    const q=marked.length||null;
    const checks=q===null?null:marked.filter(parts=>parts.some(s=>verify(t,s))).length;
    const chances=count(s=>practiceCue(t,s));
    const chars=teachers.reduce((n,x)=>n+x.text.replace(/\s/g,'').length,0);
    const pace=seconds===null?null:Math.round(chars*60/seconds);
    const responses=students.length?turns.filter((x,i)=>x.speaker==='학생'&&turns[i-1]?.speaker==='강사').length:null;
    const text=[pace===null?'말하기 속도 미측정. 강사가 말한 시간만 적어 주세요.':'공백 제외 '+chars+'자, '+seconds+'초로 분당 약 '+pace+'자입니다.',
      '어려울 수 있는 표현 '+words.length+'회'+(words.length?' ('+[...new Set(words)].join(', ')+')':''),
      q===null?'질문과 확인 질문 미표시. 질문 끝에 물음표를 넣고 다시 분석할 수 있습니다.':
        '강사 발언 '+teachers.length+'회 중 물음표가 있는 발언 '+q+'회, 확인 질문 '+checks+'회',
      '실습 단서가 있는 발언 '+chances+'회. '+(responses===null?'학생 발언이 없어 응답은 미측정입니다.':'강사 발언 직후 학생 응답 '+responses+'회'),
      '확인 질문은 물음표를 붙인 문장에서 확인이나 검산 같은 표현을 찾습니다. 실습 단서는 직접, 입력 같은 표현을 셉니다.',
      '인용문이나 주소 속 물음표도 잡힐 수 있습니다. 같은 방식으로 표시한 시연끼리 비교하세요. 실제 이해도나 채용 점수로 쓰지 않습니다.'].join('\n');
    const todo=[];
    if(words.length)todo.push(words[0]+' 같은 용어를 일상어로 바꿔 보세요.');
    if(checks===0)todo.push('답을 알려 주기 전에 질문하세요. '+course(t).check);
    if(responses===0)todo.push('학생이 대답할 때까지 기다리고 그 말을 다음 질문에 담으세요.');
    if(pace!==null&&pace>320)todo.push('문장을 짧게 나누고 쉬어 가며 다시 시연하세요.');
    const practice='다음 주 '+topic(t)+' 3분 재시연\n'+(todo.length?todo.slice(0,3).join('\n'):course(t).retry)+'\n같은 업무에서 다시 분석해 지난 시연과 비교하세요.';
    return {text,practice,t,pace,questions:q,checks,chances,hard:words.length,responses};
  }
  function compare(a,b){
    need(a.t===b.t,'같은 주제의 시연을 골라 주세요.');
    const fmt=(n,key)=>n===null?(['questions','checks'].includes(key)?'미표시':'미측정'):String(n);
    return [['분당 글자','pace'],['어려운 표현','hard'],['질문','questions'],['확인 질문','checks'],['실습 단서','chances'],['학생 응답','responses']]
      .map(([label,key])=>label+'   '+fmt(a[key],key)+' → '+fmt(b[key],key)).join('\n');
  }

  const today=()=>new Date(Date.now()+32400000).toISOString().slice(0,10);
  function dates(date){
    need(/^20\d\d-\d\d-\d\d$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date,'올바른 수업일을 입력하세요.');
    return [7,14,30].map(day=>({day,due:new Date(Date.parse(date)+day*86400000).toISOString().slice(0,10)}));
  }
  function calendar(date,t){
    const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//SYNK//Class review//KO','CALSCALE:GREGORIAN'];
    const stamp=new Date().toISOString().replace(/[-:]/g,'').slice(0,15)+'Z';
    for(const x of dates(date)){
      const d=x.due.replaceAll('-','');
      lines.push('BEGIN:VEVENT','UID:'+date+'-'+deskKeys[t]+'-'+x.day+'@synk.im','DTSTAMP:'+stamp,
        'DTSTART:'+d+'T010000Z','DTEND:'+d+'T011000Z','SUMMARY:'+topic(t)+' '+x.day+'일 점검'+(x.day===30?' (선택)':''),
        'URL:https://synk.im/ai/owners/coach/?topic='+t+'&date='+date+'&day='+x.day+'#impact','DESCRIPTION:수업일 '+date+' 누적 사용 확인',
        'BEGIN:VALARM','TRIGGER:PT0M','ACTION:DISPLAY','DESCRIPTION:가게 업무 복습','END:VALARM','END:VEVENT');
    }
    return lines.concat('END:VCALENDAR','').join('\r\n');
  }
  function record(date,history,x){
    const windows=dates(date);
    const list=[...history.filter(v=>v.day!==x.day),x].sort((a,b)=>a.day-b.day);
    let last=0;
    for(const v of list){
      need(windows.some(w=>v.day===w.day&&w.due<=today()),'점검 날짜가 지난 다음에만 적을 수 있습니다.');
      need(Number.isInteger(v.count)&&v.count>=0&&v.count<=1000000,'누적 횟수는 0부터 100만까지 정수로 적어 주세요.');
      need(v.count>=last,'수업일부터 센 누적 횟수는 줄어들 수 없습니다. 그동안 더 쓰지 않았다면 지난 횟수 그대로 적어 주세요.');
      need([v.before,v.after].every(n=>Number.isFinite(n)&&n>=0&&n<=1440&&Math.abs(n*10-Math.round(n*10))<1e-7),'한 번에 걸리는 분을 소수 한 자리까지 적어 주세요.');
      need(v.count===0?v.mode==='미사용'&&v.before===0&&v.after===0:['직접','자동'].includes(v.mode)&&v.before>0,
        '수업일부터 한 번도 안 썼다면 ‘아직 쓰지 않았어요’를 고르세요. 사용했다면 횟수와 배우기 전 시간을 0보다 크게 적어 주세요.');
      last=v.count;
    }
    return list;
  }
  function response(date,t,x,history=[]){
    record(date,history,x);
    return '[수업 성과 회신]\n업무 '+topic(t)+'\n'+[date,x.day,x.mode,x.count,x.before,x.after].join(' ');
  }
  function report(date,t,list){
    const lines=[topic(t)+' 개인 결과지','수업일 '+date+' 한국 시간','수업일부터 센 누적 횟수로, 점검끼리 더하지 않습니다.'];
    for(const {day,due} of dates(date)){
      const x=list.find(y=>y.day===day);
      const label=day+'일 '+due+'  ';
      if(!x){ lines.push(label+(today()<due?'점검 전':'미회신'));continue; }
      if(!x.count){lines.push(label+'미사용');continue;}
      const diff=Math.round((x.before-x.after)*10)/10;
      lines.push(label+x.mode+' 누적 '+x.count+'회, 한 번에 '+x.before+'분에서 '+x.after+'분으로 '+(diff===0?'동일':Math.abs(diff)+'분 '+(diff>0?'단축':'증가')));
    }
    lines.push('다음 연습',course(t).retry);
    return lines.join('\n');
  }
  function link(search){
    const q=new URLSearchParams(search);
    if(!['topic','date','day'].every(k=>q.getAll(k).length===1))return null;
    if(!/^[0-9]$/.test(q.get('topic'))||!/^(7|14|30)$/.test(q.get('day')))return null;
    const date=q.get('date');
    try{dates(date);}catch{return null;}
    if(date>today())return null;
    return {date,day:Number(q.get('day')),topic:Number(q.get('topic'))};
  }
  const invalid='기록의 형식이나 수업일, 업종, 과목이 맞지 않습니다. 기존 기록을 그대로 두었습니다.';
  function historyKey(date,t,shop){
    dates(date);
    need(Number.isInteger(t)&&deskKeys[t]&&shops.includes(shop),invalid);
    return 'synk-class-1/'+date+'/'+deskKeys[t]+'/'+shop;
  }
  function pack(date,t,shop,hist){
    const key=historyKey(date,t,shop);
    need(Array.isArray(hist)&&hist.length&&hist.length<=3,'먼저 점검한 내용을 기록해 주세요.');
    let rows=[];
    for(const x of hist){
      need(x&&Object.keys(x).sort().join(',')==='after,before,count,day,mode'&&!rows.some(v=>v.day===x.day),invalid);
      rows=record(date,rows,x);
    }
    return JSON.stringify({key,rows});
  }
  function unpack(raw,date,t,shop){
    let x;
    try{x=JSON.parse(raw);}catch{throw Error(invalid);}
    need(x&&Object.keys(x).sort().join(',')==='key,rows'&&x.key===historyKey(date,t,shop),invalid);
    return JSON.parse(pack(date,t,shop,x.rows)).rows;
  }
  function recommend(shop,t){
    need(shops.includes(shop)&&Number.isInteger(t)&&deskKeys[t],'업종과 업무를 골라 주세요.');
    return {topic:t,why:shop+' / '+topic(t)+'\n'+C.grow.reasons[t]+'\n'+template(t,shop)};
  }
  return {template,desk,tutor,question,start,reply,feedback,compare,today,dates,calendar,record,report,response,
    link,historyKey,pack,unpack,recommend};
})(globalThis.CoachCopy);
if(typeof module!=='undefined'&&module.exports)module.exports=globalThis.Coach;
