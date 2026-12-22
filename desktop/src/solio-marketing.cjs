'use strict';

// The only data leaving this module are the existing local work cards and their files.
const {validDay}=require('./solio-order-shop.cjs');
const {checkUrl}=require('./site-probe.cjs');
const {privateText}=require('./office-page-privacy.cjs');
const {hash}=require('./solio-ops-sources.cjs');
const {content}=require('./solio-marketing-content.cjs');
const daily=require('./solio-marketing-daily.cjs');

const schemas={
  마케팅근거:['확인일','구분','채널','주제','방식','반응','주소'],
  홍보소재:['상품','질문','설명','행동','주소','사진'],
  홍보성과:['실험','상품','채널','시작일','종료일','안','노출','방문','문의','구매','매출','비교확인'],
  단골기록:['가명','날짜','상품','주기','동의'],
  ...daily.schemas
};
const guide={
  ...daily.guide,
  마케팅근거:'최근 30일의 수요나 경쟁 자료는 공개 주소마다 한 줄씩 적으세요. 게시물 조회는 구분에 조회, 주제에 게시키, 방식에 누적, 반응에 공개 주소에서 확인한 횟수를 날짜별 한 줄로 적으세요.',
  홍보소재:'한 번에 한 상품입니다. 사업계획서에 있는 상품명과 공개할 질문, 설명, 행동을 각각 42자 안으로 적으세요. 공개 https 주소는 선택입니다. 사진을 함께 쓰려면 원본/홍보에 대표.jpg 한 장을 넣고 사진 칸에 대표.jpg를 적으세요.',
  홍보성과:'같은 기간과 상품, 채널의 A와 B를 한 줄씩 적으세요. 중복 없이 나눈 두 집단에서 같은 기간에 앞 단계까지 거친 사람과 매출(원)을 집계했다면 비교확인에 예를 적으세요. 미확인은 공란입니다.',
  단골기록:'고객마다 고정된 P와 숫자 4~8자리만 씁니다. 구매 날짜와 상품, 다시 찾는 간격(일수), 홍보 연락 동의(예, 아니오, 철회)를 적으세요. 철회는 같은 가명으로 그 날짜와 철회만 기록해도 됩니다.'
};
const day=86400000;
const plus=(d,n)=>new Date(Date.parse(d)+n*day).toISOString().slice(0,10);
const number=x=>typeof x==='string'&&/^(?:0|[1-9]\d{0,11})$/.test(x)?Number(x):null;
const clean=(s,n=80)=>typeof s==='string'&&s.length>0&&s.length<=n&&!/[\p{C}<>@]|https?:|www[.]|\d{7}/iu.test(s)&&!privateText(s);
function internal(s){
  const line=(s||'').replace(/[\r\n]+/g,', ').trim();
  if(!line)return '';
  // Keep the owner's actual goal. Never present a guessed goal in its place.
  if(privateText(line)||/[\p{C}<>@]|https?:|www[.]|01[016789][ -]?\d{3,4}[ -]?\d{4}/iu.test(line))return '사업계획서에서 직접 확인하세요';
  return line.length<=160?line:line.slice(0,157)+'…';
}
const file=(name,bytes)=>({name:name+'.txt',bytes});
function address(raw){
  try{
    if(!/^https:\/\/[^\s#?@\\]+$/i.test(raw)||raw.length>300)return '';
    const u=checkUrl(raw);
    return u.href;
  }catch{return '';}
}
function words(canon){
  const tokens=[canon.industry,canon.products,canon.targetCustomers,canon.customerPain,canon.problem]
    .filter(Boolean).join(' ').toLowerCase().match(/[\p{L}\p{N}]{2,30}/gu)||[];
  const short=[canon.products,canon.industry].filter(Boolean).join(',').split(/[,，/\n]/)
    .map(s=>s.trim().toLowerCase()).filter(s=>/^\p{L}$/u.test(s));
  return [...new Set([...short,...tokens.filter(t=>!['서비스','고객','상품','제품','위한','있는','합니다','제공'].includes(t))])].slice(0,32);
}
function sources(ctx){
  const keys=words(ctx.canon), rows=[], seen=new Set();
  let skipped=0;
  function add(r,auto=false){
    const url=address(r.주소), reaction=number(r.반응);
    if(!url||seen.has(url)||!validDay(r.확인일)||r.확인일>ctx.today||r.확인일<plus(ctx.today,-29)||
      !['수요','경쟁'].includes(r.구분)||(!auto&&!clean(r.채널,35))||!clean(r.주제)||!clean(r.방식,120)||
      !keys.some(k=>r.주제.toLowerCase().includes(k))||r.반응!==''&&reaction===null){skipped++;return;}
    seen.add(url);
    rows.push({...r,주소:url,reaction,auto});
  }
  for(const r of ctx.tables.마케팅근거||[])if(r.구분!=='조회')add(r);
  // Only use pages already fetched by the site checker after the owner opted in.
  for(const site of ctx.sites||[]){
    const kind=/^(수요|경쟁)[ :]/.exec(site.label)?.[1];
    if(!kind||site.status!=='ok'||!site.text||!address(site.url))continue;
    const text=site.text.slice(0,524288).replace(/<[^>]{0,500}>/g,' ').replace(/\s+/g,' ').toLowerCase();
    const term=keys.find(k=>text.includes(k));
    const cues=kind==='수요'?['추천해','찾고','구합니다','가능할까요','문의하고','필요해','견적 요청','looking for']:
      ['무료 체험','예약','할인','주문서','견적','시연','상담','체험','문의','구독'];
    const cue=cues.find(c=>text.includes(c));
    if(!term||!cue)continue;
    add({확인일:ctx.today,구분:kind,채널:new URL(site.url).hostname.replace(/^www\./i,''),주제:term,방식:'본문에서 “'+cue+'” 확인. 원문과 게시일 점검 필요',반응:'',주소:site.url},true);
  }
  rows.sort((a,b)=>b.확인일.localeCompare(a.확인일));
  return {needs:rows.filter(r=>r.구분==='수요'),rivals:rows.filter(r=>r.구분==='경쟁'),skipped};
}
function evidence({needs,rivals,skipped}){
  const list=rows=>rows.slice(0,10).map(r=>[r.확인일,r.채널,r.주제,r.방식,
    r.reaction===null?'반응 미확인':'관찰한 반응 '+r.reaction+'건',r.주소].join('  ')).join('\n')||'확인한 자료가 없습니다.';
  const methods=new Map();
  for(const r of rivals)methods.set(r.방식,(methods.get(r.방식)||0)+1);
  const common=[...methods].sort((a,b)=>b[1]-a[1])[0];
  return ['최근 30일에 확인한 수요 후보 '+needs.length+'건',list(needs),
    '공개 글의 단서입니다. 구매 의사와 게시 날짜는 원문에서 확인하세요.',
    '경쟁사 홍보 '+rivals.length+'건',list(rivals),
    common?'비교할 제안은 “'+common[0]+'”입니다. 같은 방식이 '+common[1]+'곳에서 보입니다. 공개 반응 수는 주문 실적과 다릅니다.':'경쟁사의 제안과 채널을 마케팅근거에 기록하세요.',
    '종류별 최신 10건까지 표시합니다. 중복 또는 조건 밖 자료 '+skipped+'건을 제외했습니다.'].join('\n');
}

function regulars(rows,today){
  const customers=new Map(), blocked=new Set();
  for(const r of rows){
    const id=r.가명;
    if(!/^P\d{4,8}$/.test(id))return {count:0,detail:'단골기록의 가명을 확인할 때까지 제안을 보류합니다.'};
    const n=number(r.주기);
    if(r.동의!=='예'||!validDay(r.날짜)||r.날짜>today||!clean(r.상품,42)||!n||n>1095){blocked.add(id);continue;}
    const c=customers.get(id)||{days:new Set(),last:null};
    if(c.days.has(r.날짜))blocked.add(id);
    c.days.add(r.날짜);
    if(!c.last||c.last.날짜<r.날짜)c.last=r;
    customers.set(id,c);
  }
  const due=[];
  for(const [id,{last}] of customers){
    if(blocked.has(id))continue;
    const date=plus(last.날짜,Number(last.주기));
    if(date>today||date<plus(today,-29))continue;
    due.push({date,line:id+'  '+date+'  '+last.상품+' 재구매 시기\n안녕하세요. 지난번에 이용하신 '+last.상품+', 다시 필요하신가요? 원하시면 준비할 수 있는 일정을 안내해 드릴게요.'});
  }
  due.sort((a,b)=>a.date.localeCompare(b.date));
  return {count:due.length,detail:['재구매 예정일이 최근 30일인 고객 '+due.length+'명입니다. 발송 전 동의를 다시 확인하세요. 처음 10명까지 표시합니다.',
    ...due.slice(0,10).map(d=>d.line),'동의와 내역을 확인할 수 없는 가명 '+blocked.size+'개를 제외했습니다.'].join('\n')};
}

const stages=['노출','방문','문의','구매'];
const tips=['첫 문장에서 고객이 겪는 문제를 보여 주세요.','방문한 화면에서 바로 해 볼 예시를 하나만 보여 주세요.','자주 묻는 조건과 다음 단계를 첫 답장에 적어 보세요.'];
function metric(r){
  const values=[...stages,'매출'].map(k=>number(r[k]));
  const [exposure,visits,leads,sales,revenue]=values;
  if(values.some(x=>x===null)||exposure<visits||visits<leads||leads<sales||(!sales&&revenue))return null;
  const ratios=stages.slice(1).map((k,i)=>values[i]?values[i+1]/values[i]:null);
  const display=ratios.map((v,i)=>stages[i]+' '+values[i]+'명 → '+stages[i+1]+' '+values[i+1]+'명 '+(v===null?'계산 보류':(v*100).toFixed(1)+'%'));
  const min=ratios.reduce((idx,v,i)=>v!==null&&(idx<0||v<ratios[idx])?i:idx,-1);
  const tip=min<0?'먼저 노출 기록을 확인하세요.':ratios[min]===1?'다음 기간에도 같은 조건으로 기록하세요.':
    stages[min]+'에서 '+stages[min+1]+'까지 비율이 가장 낮습니다. '+tips[min];
  return {visits,sales,revenue,tip,text:[r.안+'안',...display,'매출 '+revenue.toLocaleString('ko-KR')+'원',tip].join('\n')};
}
function results(rows,today){
  const groups=new Map();
  let invalid=false;
  for(const r of rows){
    if(!clean(r.실험,36)||!clean(r.상품,42)||!clean(r.채널,32)||!validDay(r.시작일)||!validDay(r.종료일)||r.시작일>r.종료일||!['A','B'].includes(r.안)){
      invalid=true;continue;
    }
    const key=JSON.stringify([r.실험,r.상품,r.채널,r.시작일,r.종료일]);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(r);
  }
  const summaries=[];
  for(const group of [...groups.values()].sort((a,b)=>b[0].종료일.localeCompare(a[0].종료일)).slice(0,10)){
    const r=group[0],title=[r.실험,r.상품,r.채널,r.시작일+' ~ '+r.종료일].join('  ');
    if(r.종료일>=today){summaries.push(title+'\n아직 집계 기간이 끝나지 않았습니다.');continue;}
    if(new Set(group.map(g=>g.안)).size!==group.length){summaries.push(title+'\n같은 안이 중복되어 계산을 보류합니다.');continue;}
    const metrics=group.map(metric);
    let comparison='같은 조건의 A와 B가 모두 있어야 비교할 수 있습니다.';
    if(metrics.includes(null))comparison='누락 또는 범위가 맞지 않는 값이 있어 비교를 보류합니다.';
    else if(metrics.length===2){
      const [a,b]=metrics;
      if(invalid||group.some(g=>g.비교확인!=='예'))comparison='집단 중복과 전환 기간, 잘못된 행을 확인하기 전까지 비교를 보류합니다.';
      else if(metrics.some(m=>m.visits<100||m.sales<5))comparison='각 안의 방문 100명과 구매 5명 이상이 될 때까지 판단을 보류합니다.';
      else{
        const delta=a.sales/a.visits-b.sales/b.visits;
        const lead=group[delta>0?0:1].안;
        comparison=Math.abs(delta)<0.0001?'방문 대비 구매율이 비슷합니다. 제목 한 가지만 바꾸어 다시 비교하세요.':
          lead+'안의 방문 대비 구매율이 '+(Math.abs(delta)*100).toFixed(2)+'%p 높습니다. 다음 실험에서 '+lead+'안을 기준으로 다시 확인하세요. 원인은 아직 알 수 없습니다.';
      }
    }
    summaries.push([title,...metrics.filter(Boolean).map(m=>m.text),comparison].join('\n'));
  }
  if(invalid)summaries.push('실험명, 기간, 상품, 채널과 안을 확인하세요.');
  return summaries.join('\n\n')||'홍보성과에 노출, 방문, 문의, 구매와 매출을 적으면 다음에 바꿀 한 가지를 알려 드립니다. 미확인 값은 비워 두세요.';
}

function build(ctx){
  const {canon,tables,today}=ctx;
  const {needs,rivals,skipped}=sources(ctx);
  const inputs=Object.keys(schemas).some(k=>tables[k]?.length);
  if(!inputs&&!needs.length&&!rivals.length&&!canon.conversionGoal&&!canon.channels)return [];
  const who=internal(canon.targetCustomers)||'첫 고객층을 정해 주세요';
  const product=internal(canon.products)||'소개할 상품을 정해 주세요';
  const goal=internal(canon.conversionGoal)||'첫 문의 받기 (제안)';
  const first=needs.find(n=>!n.auto);
  const next=first?'먼저 확인할 수요  '+first.주제+'\n관찰한 내용  '+first.방식:
    '고객이 자주 묻는 질문 한 가지로 시작하세요. 아직 수요 가설입니다.';
  const focus=internal(canon.differentiators)||internal(canon.solution);
  const baseline=results(tables.홍보성과||[],today);
  const started=ctx.state.marketingTest;
  const due=started?.date||plus(today,7);
  // Drop leading empty fields before internal() can truncate them to an ellipsis.
  const channel=internal((canon.channels||'').replace(/^[\s,，/]+/u,''));
  const channels=channel.split(/[,，\n/]/).map(x=>x.trim()).filter(Boolean);
  const morning=daily.plan(ctx,{needs,channels,product,goal,focus,clean,address,number,plus});
  const primary=morning.primary;
  const summary=['대상  '+who,'상품  '+product,'목표  '+goal,'우선 채널  '+primary,next,
    focus?'직접 보여 줄 차별점  '+focus:'첫 사용 예시를 한 건 보여 주세요.',
    rivals.length?'경쟁사가 강조한 내용  '+rivals[0].방식+'\n우리 상품을 쓸 때 달라지는 점을 같은 상황에서 보여 주세요.':'같은 상품을 알리는 다른 업체의 안내 한 곳을 찾아보세요.',
    '다음 점검일  '+due,'문의가 생기면 같은 방식으로 한 주 더 확인하세요. 방문은 있는데 문의가 없으면 안내 하나만 바꿔 보세요.'].join('\n');
  const source=evidence({needs,rivals,skipped});
  const proof=hash(JSON.stringify([summary,source,baseline]));
  const progress=!started?'계획과 기준값을 파일로 저장할 수 있습니다.':
    (due<=today?'점검일이 됐습니다. ':'')+(started.proof===proof?'시작할 때와 같은 자료입니다.':'변경된 자료를 시작할 때 저장한 기록과 비교하세요.');
  const cards=[{id:'order-promo-plan',kind:'work',title:'오늘의 홍보 제안  '+(first?.주제||'첫 문의 만들기'),
    detail:[progress,summary,source].join('\n'),
    label:'홍보 계획과 기준값 저장',outputs:[file('홍보 계획',summary),file('수요와 경쟁',source),file('점검일 성과',baseline)],
    choices:started?[{id:'clear',label:'점검 마치기',key:'marketingTest',value:null}]:
      [{id:'start',label:'일주일 뒤에 점검하기',key:'marketingTest',value:{date:plus(today,7),proof}}]}];
  cards.push(morning.card);
  if(tables.홍보성과?.length)cards.push({id:'order-promo-results',kind:'work',title:'방문부터 구매까지 살펴보기',detail:baseline,outputs:[file('홍보 성과와 다음 실험',baseline)],label:'비교 결과 저장'});
  if(tables.단골기록?.length){
    const regular=regulars(tables.단골기록,today);
    cards.push({id:'order-promo-regular',kind:'work',title:'재구매 제안 검토 '+regular.count+'명',detail:regular.detail});
  }
  cards.push(...content(ctx,{address,clean,selected:morning.weekly.slots[0]?.item}));
  return cards;
}
module.exports={build,schemas,guide,sources,regulars,results,clean,address};
