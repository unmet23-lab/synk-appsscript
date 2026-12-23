'use strict';
// Company adapter only. Local CSV files are the source of truth for publication
// and sales. The task can read reports, but cannot publish or contact a lead.
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const {randomUUID}=require('node:crypto');
const {build,schemas}=require('../../desktop/src/solio-marketing.cjs');
const {validDay}=require('../../desktop/src/solio-order-shop.cjs');
const {readTable}=require('../../desktop/src/solio-ops-files.cjs');
const {새로읽기}=require('../사이트방문/솔리오.js');
const {canon,tables}=require('./첫실행.cjs');
const {collect}=require('./공개확인.cjs');
const {calendar:prepare,materials}=require('./편성.cjs');
const home=path.join(os.homedir(),'Documents','SYNK-보관함','솔리오마케팅','매일');
const kst=ms=>new Date(+ms+9*3600000).toISOString().slice(0,10);
const add=(date,n)=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);
const fixed=path.join(home,'오늘의 마케팅.txt');
const feeds=['케이크 주문제작 예약 케이크 픽업','레터링 케이크 공방 주문 후기'];
function parseFeed(xml,date){
  if(!xml.includes('<channel>')||!xml.includes('</rss>'))throw Error('RSS 형식');
  const items=[];
  for(const block of xml.split('<item>').slice(1,101)){
    const stamp=Date.parse(block.match(/<pubDate>([^<]+)<\/pubDate>/)?.[1]);
    if(!Number.isFinite(stamp))continue;
    const day=kst(stamp);
    if(day<add(date,-29)||day>date)continue;
    const title=block.match(/<title>([^<]{2,400})<\/title>/)?.[1]||'';
    const url=block.match(/<link>(https:\/\/news\.google\.com\/rss\/articles\/[A-Za-z0-9_-]{10,600})(?:\?oc=5)?<\/link>/)?.[1];
    const sector=['케이크','사진관','영상 제작','인테리어','학원'].find(k=>title.includes(k));
    const issue=['견적 요청','제안 요청','업체 모집','입찰','상담','문의','주문 제작','주문제작','레터링','픽업','예약','주문','후기'].find(k=>title.includes(k));
    if(!url||!sector||!issue)continue;
    // Retain only the fixed vocabulary, date and public source link.
    items.push({day,issue,url,review:title.includes('후기')||title.includes('공방'),...(sector==='케이크'?{}:{sector})});
  }
  return items;
}
async function feed(q,date,pause=ms=>new Promise(r=>setTimeout(r,ms))){
  const url='https://news.google.com/rss/search?q='+encodeURIComponent(q+' when:30d')+'&hl=ko&gl=KR&ceid=KR:ko';
  const ask=()=>fetch(url,{signal:AbortSignal.timeout(15000),redirect:'error'});
  let response=await ask();
  // 검색 넷을 함께 보내면 구글 뉴스가 하나를 429(잠시 뒤 다시)로 돌려보낼 때가 있다. 쉬었다가 한 번만 더 묻는다.
  if(response.status===429){await pause(20000);response=await ask();}
  if(!response.ok)throw Error('공개 글 조회');
  const chunks=[];
  let bytes=0;
  for await(const b of response.body){
    bytes+=b.length;
    if(bytes>1500000)throw Error('자료 크기');
    chunks.push(b);
  }
  return parseFeed(Buffer.concat(chunks).toString('utf8'),date);
}
function input(root,name,columns=schemas[name]){
  const file=path.join(root,name+'.csv');
  try{fs.writeFileSync(file,'\ufeff'+columns.join(',')+'\r\n',{flag:'wx'});}
  catch(e){if(e.code!=='EEXIST')throw e;}
  const st=fs.lstatSync(file);
  if(!st.isFile()||st.size>2000000)throw Error(name+' 파일 확인');
  return readTable(fs.readFileSync(file),columns,name);
}
function save(file,text){
  const tmp=file+'.'+randomUUID()+'.tmp';
  try{
    fs.writeFileSync(tmp,'\ufeff'+text.trimEnd()+'\n',{flag:'wx',mode:0o600});
    fs.renameSync(tmp,file);
  }finally{fs.rmSync(tmp,{force:true});}
}
function summary(s,date){
  const days=s?.pages?.find(p=>p.label==='솔리오 한국어')?.days||[];
  const cells=d=>[d.visits,...['cake_try','cake_finish','cake_consult','cake_contact'].map(k=>d.counts?.[k])];
  const full=days.filter(d=>d.date>='2026-12-17'&&d.date<date&&!d.first&&!d.limited&&cells(d).every(n=>Number.isSafeInteger(n)&&n>=0));
  const yesterday=full.find(d=>d.date===add(date,-1));
  const line=row=>['방문','체험 시작 또는 조작','체험 마감','상담 화면 이용','연락 경로 클릭'].map((name,i)=>name+' '+row[i]+'회').join('   ');
  return ['한국어 솔리오 페이지 전체 집계입니다. 내부 확인이 섞일 수 있고 같은 사람이 여러 번 조작할 수 있습니다.',
    '어제   '+(yesterday?line(cells(yesterday)):'미확인'),
    full.length?'최근 비교 가능한 '+full.length+'일   '+line([0,1,2,3,4].map(i=>full.reduce((n,d)=>n+cells(d)[i],0))):'비교할 수 있는 날짜가 없습니다.',
    '게시물별 성과는 아래의 등록된 링크만 확인합니다. 상담 화면 이용과 실제 문의는 구분합니다.'];
}
async function run({root=home,now=new Date(),read=새로읽기,search=feed,sources=root===home?collect:null}={}){
  const date=kst(now), dir=path.join(root,date), inputDir=path.join(root,'입력');
  fs.mkdirSync(inputDir,{recursive:true});
  fs.mkdirSync(dir,{recursive:true});
  const owned=input(inputDir,'게시기록'), leads=input(inputDir,'영업진행'), notes=input(inputDir,'마케팅근거');
  const live=sources?await sources(root,now):null;
  const schedule=live&&prepare({root,date,owned,live,loadCounters:s=>readTable(Buffer.from(s),schemas.게시반응,'게시반응')});
  const posts=schedule?.posts||owned;
  const first=path.join(root,'체험측정시작.txt');
  const firstDay=fs.existsSync(first)?fs.readFileSync(first,'utf8').replace(/^\ufeff/,'').trim():'';
  if(firstDay&&!validDay(firstDay))throw Error('측정 시작일 확인');
  const active=posts.filter(p=>validDay(p.게시일)&&p.게시일<=date&&p.게시일>=add(date,-35));
  const campaign={keys:active.map(p=>p.게시키),firstDay};
  const queries=live?[...feeds,'사진관 OR 학원 예약 상담 문의','영상 제작 OR 인테리어 업체 모집 견적 요청']:feeds;
  const [site,...rss]=await Promise.allSettled([read({지금:now,campaign}),...queries.map(q=>search(q,date))]);
  const snapshot=site.value?.asOf?.slice(0,10)===date?site.value:null;
  const known=schedule?.known||new Set();
  const signals=[...new Map([...(live?.requests||[]),...rss.flatMap(r=>r.value||[])].map(x=>[x.url,x])).values()]
    .sort((a,b)=>Number(!!b.request)-Number(!!a.request)||Number(known.has(a.url))-Number(known.has(b.url))||b.day.localeCompare(a.day)).slice(0,15);
  const hints=signals.map(s=>[s.day,s.request?'모집 중인 공개 의뢰 후보':'시장 참고',known.has(s.url)?'이전 확인':'새로 발견',
    s.request?s.issue:(s.sector||'케이크')+' '+s.issue,s.url].join('  '));
  const published=new Map(active.map(p=>[p.게시키,p.게시일]));
  const rows=(snapshot?.게시반응||[]).filter(r=>published.get(r.게시키)<=r.날짜);
  const priorCounters=path.join(root,add(date,-1),'게시반응.csv');
  if(snapshot&&fs.existsSync(priorCounters)){
    const cutoff=add(date,-7);
    for(const r of readTable(fs.readFileSync(priorCounters),schemas.게시반응,'게시반응')){
      if(r.날짜===cutoff&&published.get(r.게시키)<=cutoff&&/^m-[a-z0-9-]{3,34}$/.test(r.게시키)&&
         /^\d+$/.test(r.방문)&&/^\d*$/.test(r.체험)&&!rows.some(t=>t.게시키===r.게시키&&t.날짜===cutoff))rows.push(r);
    }
  }
  const result=schedule?.summarize(rows);
  const data={...tables,마케팅근거:[...notes,...tables.마케팅근거],게시기록:posts,영업진행:leads,게시반응:result?.archive||rows};
  if(live){
    const signature=r=>JSON.stringify(['확인일','구분','주제','방식','채널','주소','반응'].map(k=>r[k]));
    const manual=new Set(notes.map(signature));
    data.마케팅근거.push(...schedule.notes.filter(r=>!manual.has(signature(r))));
    data.홍보소재=materials;
    data.입금=input(inputDir,'입금',require('../../desktop/src/solio-ops-sales.cjs').schemas.입금);
  }
  const cards=build({today:date,canon:live?{...canon,channels:'티스토리,X',targetCustomers:'메일로 견적과 예약 문의를 받는 사업자'}:canon,tables:data,sites:[],files:[],state:{}});
  const daily=cards.find(c=>c.id==='order-promo-daily');
  const [action,calendar,metrics,sales]=daily.outputs.map(o=>o.bytes);
  const links=result?.guide||calendar.replaceAll(/(\?from=m-[a-z0-9-]+)/g,'$1#solio-trial');
  const missing=rss.filter(r=>r.status==='rejected').length;
  const warnings=[!snapshot&&'방문 통계 조회 실패. 실적은 미확인입니다.',missing&&'공개 검색 '+missing+'개를 읽지 못했습니다.',
    !firstDay&&'글별 체험 측정 시작일을 확인하기 전입니다. 체험은 미측정으로 둡니다.'].filter(Boolean);
  const suggestion=signals.find(s=>s.review&&!s.sector);
  const issue=suggestion?.issue;
  const theme=!suggestion?'가상 주문 답장에서 빠진 조건 두 가지를 확인하는 과정을 검토하세요.':
    '공개 글에서 케이크 '+issue+' 사례를 확인하세요. 공방의 주문 절차와 관련이 있으면 '+(issue==='픽업'?'픽업 시간이 빠진 주문':'케이크 크기가 빠진 주문')+'을 이번 예시로 검토하세요.';
  const body=[date+'  솔리오 마케팅 점검','내부 검토용입니다. 게시, 개별 연락, 광고 집행은 하지 않습니다.',...warnings,
    '',action,result?.text||theme,'','영업 확인',sales,'',...summary(snapshot,date),'',metrics,'',links,'',
    '공개 글 확인 후보 '+signals.length+'건','검색 결과의 제목에서 찾은 단서입니다. 업체의 문의나 구매 의사로 집계하지 않습니다.',
    ...hints,'원문 확인을 마친 자료만 입력 폴더의 마케팅근거.csv에 추가하세요.'].join('\n');
  save(path.join(dir,'점검.txt'),body);
  save(path.join(dir,'일주일 콘텐츠 일정.txt'),links);
  if(result){
    const today=result.plan.find(s=>s.date===date&&s.channel==='티스토리');
    const morning=[date+'  솔리오 홍보 점검',...warnings,...summary(snapshot,date).slice(1,3),
      ...result.text.split('\n').slice(1,4+live.missing.length),...sales.split('\n').slice(0,3),
      '새로 발견한 공개 의뢰 후보 '+signals.filter(s=>s.request&&!known.has(s.url)).length+'건. 실제 문의와 구분하세요.',
      today.alreadyPublished?'오늘 티스토리 공개를 확인했습니다.':'오늘 티스토리 확인  '+today.industry+'  '+today.question,
      ...result.text.split('\n').filter(x=>/^(티스토리|X)  /.test(x))].join('\n');
    save(path.join(dir,'공개기록.json'),JSON.stringify(schedule.records));
    if(live.views?.length)save(path.join(dir,'조회기록.json'),JSON.stringify(schedule.currentViews));
    save(path.join(dir,'채널별기획.json'),JSON.stringify(result.plan,null,2));
    save(path.join(dir,'아침 한 장.txt'),morning);
    save(path.join(root,'아침 한 장.txt'),morning);
  }
  if(!missing&&!live?.missing.includes('공개 의뢰')){
    const target=path.join(dir,'공개자료.json');
    const tmp=target+'.'+randomUUID()+'.tmp';
    fs.writeFileSync(tmp,JSON.stringify(signals),{flag:'wx'});fs.renameSync(tmp,target);
  }
  // The generated counter file is separate from owner-maintained inputs.
  if(snapshot)save(path.join(dir,'게시반응.csv'),[schemas.게시반응.join(','),...rows.map(r=>schemas.게시반응.map(k=>r[k]).join(','))].join('\r\n'));
  save(path.join(root,'오늘의 마케팅.txt'),body);
  return {date,candidates:signals.length,posted:active.length,site:!!snapshot,missing:missing+(live?.missing.length||0),file:path.join(root,'오늘의 마케팅.txt')};
}
if(require.main===module)run().then(r=>{
  console.log(JSON.stringify(r));
  if(!r.site||r.missing)process.exitCode=2;
}).catch(()=>{
  try{save(fixed,kst(new Date())+'  점검을 마치지 못했습니다. 입력 폴더의 열과 날짜, 파일 잠금을 확인하세요. 이전 기록은 날짜별 폴더에 있습니다.');}catch{}
  console.error('솔리오 마케팅 점검 실패');process.exitCode=1;
});
module.exports={parseFeed,feed,run,summary,kst};
