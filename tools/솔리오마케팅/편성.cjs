'use strict';
const fs=require('node:fs'),path=require('node:path');
const {schedule}=require('../../desktop/src/solio-marketing-week.cjs');
const {validDay}=require('../../desktop/src/solio-order-shop.cjs');
const {merge,site}=require('./공개확인.cjs');
const plus=(date,n)=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);
const materials=[
  ['케이크 공방','딸기 케이크를 토요일에 찾으러 간다는 메일이 왔어요.','몇 시에 찾으실지, 어떤 크기를 원하시는지 여쭤보세요.'],
  ['사진관','가족사진 촬영 비용을 묻는 메일에 어떤 답을 보낼까요?','촬영 인원과 희망 날짜를 확인하는 답장을 보여 주세요.'],
  ['영상 제작사','제품 소개 영상을 만들고 싶다는 문의가 왔어요.','영상 길이와 원하는 납기일을 묻는 예시를 준비하세요.'],
  ['인테리어','주방을 고치고 싶다는 한 줄로 견적을 낼 수 있을까요?','공사 면적과 입주 예정일을 먼저 확인하세요.'],
  ['학원','다음 달 회화 수업을 묻는 메일에 어떻게 답할까요?','현재 수준과 수업이 가능한 시간대를 여쭤보세요.']
].map(([industry,질문,설명])=>({industry,상품:'솔리오 PC',질문,설명,행동:'가상 케이크 주문으로 답장 예시 보기',주소:site,사진:''}));
function history(root,today,loadCounters){
  const old=[],known=new Set(),counters=new Map(),observations=new Map();
  for(let i=0;i<=42;i++){
    const folder=path.join(root,plus(today,-i));
    const read=name=>{
      const file=path.join(folder,name);
      if(!fs.existsSync(file))return null;
      const st=fs.lstatSync(file);
      if(!st.isFile()||st.size>3000000)throw Error('이전 보고서 확인');
      return fs.readFileSync(file,'utf8').replace(/^\ufeff/,'');
    };
    const sources=read('공개기록.json');
    const views=read('조회기록.json');
    if(views)for(const r of JSON.parse(views)){
      if(Number.isSafeInteger(r.views)&&r.views>=0)observations.set(r.url+'/'+i,{...r,date:plus(today,-i)});
    }
    if(sources)old.push(...JSON.parse(sources).filter(r=>validDay(r.date)&&r.date<=today&&r.date>=plus(today,-42)));
    const news=i&&read('공개자료.json');
    if(news)for(const r of JSON.parse(news))known.add(r.url);
    const text=read('게시반응.csv');
    if(text)for(const r of loadCounters(text)){
      if(!validDay(r.날짜)||r.날짜>=today||r.날짜<plus(today,-42)||!/^m-[a-z0-9-]{3,34}$/.test(r.게시키))continue;
      const id=r.게시키+'/'+r.날짜;
      if(!counters.has(id))counters.set(id,r);
    }
  }
  return {old,known,counters,observations};
}
function calendar({root,date,owned,live,loadCounters}){
  const {old,known,counters,observations}=history(root,date,loadCounters);
  const {posts,records,conflicts}=merge(owned,old.reverse(),live.fresh);
  const usable=records.filter(p=>p.key&&!conflicts.has(p.key));
  const latest=new Map((live.views||[]).map(x=>[x.url,x.views]));
  for(const r of live.views||[])observations.set(r.url+'/0',{...r,date});
  const notes=[];
  for(const r of observations.values()){
    const p=usable.find(x=>x.url===r.url);
    if(p)notes.push({확인일:r.date,구분:'조회',주제:p.key,방식:'누적',채널:p.channel,주소:p.url,반응:String(r.views)});
  }
  const recent=records.filter(p=>p.date>=plus(date,-6)&&p.channel==='티스토리');
  const counted=recent.filter(p=>latest.has(p.url));
  const total=counted.reduce((v,p)=>v+latest.get(p.url),0);
  const quiet=!live.missing.includes('티스토리')&&counted.filter(p=>p.date<plus(date,-1)).length>=3&&counted.length===recent.length&&total===0;
  const exposure='최근 7일 티스토리 '+recent.length+'편 중 '+counted.length+'편의 누적 조회 '+(counted.length?total+'회':'미측정');
  const measured=new Set(posts.map(r=>r.게시키));
  function summarize(rows){
    const events=new Map(counters);
    for(const r of rows)events.set(r.게시키+'/'+r.날짜,r);
    const archive=[...events.values()].filter(r=>measured.has(r.게시키));
    const text=['실제 공개 자료와 다음 편성',...live.missing.map(x=>x+' 수집 미완료. 기존 기록만 참고하세요.'),
      '최근 7일 공개 확인 '+records.filter(x=>x.date>=plus(date,-6)).length+'편, 그중 추적 링크 확인 '+usable.filter(x=>x.date>=plus(date,-6)).length+'편',
      '중복 또는 변경으로 귀속을 보류한 키 '+conflicts.size+'개',
      exposure,
      ...[...records].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,10).map(p=>[p.date,p.channel,p.url,
        latest.has(p.url)?'누적 조회 '+latest.get(p.url)+'회':'조회 미측정',p.key&&!conflicts.has(p.key)?p.key:'링크 귀속 제외'].join('  '))];
    const plan=[];
    for(const channel of ['티스토리','X']){
      const eligible=d=>channel!=='X'||[2,5].includes(new Date(d).getUTCDay());
      const weekly=schedule({today:date,channel,materials,events:archive,plus,eligible,
        posts:new Map(posts.map(r=>[r.게시키,r])),excluded:new Set(records.filter(p=>p.channel===channel).map(p=>p.date))});
      const experiment=quiet&&channel==='티스토리';
      if(experiment)weekly.lines[0]='티스토리  최근 글의 누적 조회가 0회여서 업종과 문의 상황을 제목 앞에 넣어 시험합니다.';
      text.push('',...weekly.lines);
      for(const s of weekly.slots){
        if(!eligible(s.date))continue;
        plan.push({date:s.date,channel,key:s.key,industry:s.item.industry,question:s.item.질문,
          example:s.item.설명,angle:experiment?s.item.industry+'의 실제 검색 질문으로 제목을 시작하세요.':s.angle,url:s.link+'#solio-trial',alreadyPublished:s.taken});
      }
    }
    const agenda=plan.flatMap(p=>p.alreadyPublished?[p.date+' '+p.channel+' 공개 기록 있음']:
      [p.date+' '+p.channel+' '+p.industry+'  검토용',p.angle,p.question,p.example,p.url]);
    const guide=['매일 홍보 기획안','실제 사례로 표현하지 마세요. 웹 체험은 가상 케이크 주문 예시입니다.',
      '게시 담당은 채널별 허용 범위와 관리 화면에서 이미 예약된 날을 먼저 확인하세요.',
      '공개나 예약이 확인된 날은 다시 보내지 마세요. X는 별도 허락을 확인한 뒤에만 게시합니다.',...agenda];
    return {archive,text:text.join('\n'),plan,guide:guide.join('\n')};
  }
  const currentViews=[...observations.values()].filter(r=>r.date===date).map(({url,views})=>({url,views}));
  return {posts,records,known,summarize,conflicts,notes,currentViews};
}
module.exports={materials,calendar};
