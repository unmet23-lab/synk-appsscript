import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import {agencyBuyer,boardItem} from '../tools/그록마케팅/영상게시판.mjs';
import {specialist,hints,crew} from '../tools/그록마케팅/전문게시판.mjs';
import {firstSearchSite,watch,cleanHints,checkHomes} from '../tools/그록마케팅/대행사추적.mjs';
import {select,save,scan} from '../tools/그록마케팅/외주속보.mjs';
import {budget} from '../tools/그록마케팅/속보장부.mjs';
import {observe,prioritize} from '../tools/그록마케팅/반복발주.mjs';
import {monthlyNote,salesRank} from '../tools/그록마케팅/월간손익.mjs';

const day='2026-12-21',now=Date.parse(day+'T08:10:00+09:00');
const html=(url,글)=>({됨:true,끝주소:url,글,형식:'text/html'});
function setup(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'agency-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test('쉼표를 낀 대행사 소개와 업종만 적힌 제목도 판독한다',async()=>{
  assert.ok(agencyBuyer('안녕하세요, 광고대행사 가상컴퍼니에서 유튜브 콘텐츠를 진행합니다.'));
  assert.equal(agencyBuyer('광고대행사를 찾습니다. 영상 광고 편집자 모집'),false);
  const list=await specialist(async u=>html(u,u.endsWith('26079823')?'<a href="/crewRecruitingPro/5423">병의원 인터뷰 정보성 유튜브 영상 편집 가능하신 분</a>':''),day,[],[],true);
  assert.equal(list.length,1);assert.equal(list[0].explore,true);
  assert.equal(hints('숏폼 건당 6만원, 유튜브 분당 2만원','',day,'').low,false);
  assert.equal(hints('숏폼 건당 6만원','',day,'').low,true);
  assert.equal(hints('광고 소재 리사이징 월 고정 20편','건당 10만원',day,'').low,false);
});
test('기본 조사 10건과 별도 대조 20건을 이중 차감하지 않는다',t=>{
  const a=budget(setup(t),day,save);
  for(let i=0;i<10;i++)a.debit(crew+'/'+i);
  const list=Array.from({length:35},(_,i)=>({url:crew+'/'+(i+100),score:5,agency:i<23,fast:i>=23&&i<29?1:0,explore:i>=29,stamp:'a'}));
  for(let h=0;h<5;h++){
    const {picked}=select(list,a.book,null,[],new Set(),now+h*3600000,a.spent());
    for(const p of picked){a.debit(p.url,p.pool);a.book.list[p.id].checked=now;}
  }
  assert.deepEqual(['대행사','긴급','탐색'].map(pool=>a.book.charges.filter(x=>x.kind===pool).length),[12,4,4]);
  assert.equal(a.spent(),30);assert.throws(()=>a.debit(list[0].url,'긴급'));
});
test('위시켓은 외주 상세만 사용하며 다른 프로젝트의 날짜를 섞지 않는다',()=>{
  const u='https://project.wishket.com/project/55555/';
  const doc='모집 중 외주 등록일자 2026.12.20. 제품 영상 편집 외주 모집 마감일: 2026.12.24. 프로젝트 지원하기 유사 프로젝트 모집 중';
  assert.equal(boardItem(u,html(u,doc)).deadline,'2026-12-24');
  assert.equal(boardItem(u,html(u,doc.replace('외주 등록','기간제 등록'))),null);
});
test('공식 명부 100곳을 겹치지 않게 검색한다. 개인 연락처, 게시글, 임의 주소는 저장하지 않는다',async t=>{
  const dir=setup(t),errors=[];
  const source=Array.from({length:102},(_,n)=>'<li class="agency_item"><strong class="agency_name">예시광고'+n+'</strong><a href="https://example'+n+'.com"></a></li>').join('');
  const read=async u=>html(u,u.includes('naver.com')?source:'가상 회사 '.repeat(20)+'광고 대행 수주 010-0000-0000');
  let groups=0;
  const find=async (d,orgs)=>{groups++;assert.equal(orgs.length,10);return [{url:crew+'/3333',signal:'반복 공고',text:'내부 메일'},{url:'https://example.org/a',signal:'반복 공고'}];};
  let data;
  for(const hour of [8,8,9,10,11,12,13,14,15,16,17,19,21])data=await watch({dir,history:[],read,find,save,errors,day,hour});
  assert.equal(groups,10);assert.equal(new Set(data.groups.flatMap(g=>g.aliases)).size,100);
  assert.equal(data.groups.flatMap(g=>g.visits).filter(x=>x.ok).length,100);
  assert.equal(data.groups[0].found.length,1);
  assert.doesNotMatch(JSON.stringify(data),/010-0000|내부 메일|example\.org/);
  assert.deepEqual(cleanHints([{url:crew+'/logout',signal:'물량 증가'}],[]),[]);
  const fail=await checkHomes([data.companies[0]],async()=>({됨:false}),day);
  assert.equal(fail[0].ok,false);
  const tomorrow=await watch({dir,history:[],read:async u=>html(u,(await read(u)).글+' 편집 파트너 모집'),find,save,errors,day:'2026-12-22',hour:8});
  assert.deepEqual(tomorrow.groups[0].visits[0].added,['편집 재외주']);
  assert.deepEqual(cleanHints([{url:'https://www.threads.com/@someone/post/test',signal:'물량 증가'}],[]),[]);
});
const row=body=>observe({url:crew+'/3000',date:day,deadline:'2026-12-28',body,evidence:'영업 시연',agency:true},[]);
test('월 고정 물량과 가정, 계약, 입금은 구분한다. 작업별 단가를 합산하지 않는다',()=>{
  const s=row('숏폼 편집 편당 25만원 월 12편 보장, 수정 2회');
  assert.equal(s.rate.monthly.net,1440000);
  assert.equal(s.rate.monthly.hours,48);
  assert.equal(s.rate.monthly.fixed,true);
  const c=prioritize({tags:['대행사 발주 근거'],flags:[],priority:0},s);
  assert.ok(salesRank(c)>salesRank({estimate:{grade:'우선 검토'}}));
  const q=row('숏폼 편집 월 평균 4~12편 편당 25만원');
  assert.equal(q.rate.monthly.fixed,false);assert.equal(q.rate.monthly.count,4);
  for(const risk of ['물량 보장 없음','성과에 따라','테스트 통과 후','월 최대 20편','이월','수수료 5%','기본 외 성과급','검수 완료 건에 한함']){
    assert.notEqual(row('숏폼 월 10편 보장 건당 35만원 '+risk).rate.monthly?.fixed,true,risk);
  }
  const rank=s=>salesRank({estimate:row('숏폼 편당 35만원 '+s).rate,tags:['대행사 발주 근거']});
  assert.ok(rank('월 1편 고정')>rank('수습 후 월 고정 10편 가능'));
  assert.equal(rank('월 2편 예상'),rank('월 99편 예상'));
  assert.equal(row('숏폼 편당 35만원 월 최소 4~6편 보장').rate.monthly.fixed,true);
  assert.equal(row('숏폼 편당 35만원 월 고정 10편 가능').rate.monthly.fixed,false);
  for(const phrase of ['월 최소 3개월','월 3개 채널','월 5개 브랜드'])assert.equal(row('숏폼 편당 35만원 '+phrase).rate.monthly,undefined);
  const range=row('숏폼 편당 35만원 월 고정 5편~10편').rate.monthly;
  assert.equal(range.upper,10);assert.equal(range.fixed,false);
  const templated=row('숏폼 리사이징 월 20편 보장 편당 10만원');
  assert.equal(templated.rate.monthly.maxMinutes,120);
  assert.equal(templated.status,'손익 보류');
  assert.equal(row('편당 35만원 월 12편 보장 불가').rate.monthly.net,undefined);
  const mixed=row('3개 분야 모집. 숏폼 건당 6만원. 본편 분당 2만원 월 10편');
  assert.equal(mixed.status,'검증 대기');assert.equal(mixed.rate.low,undefined);
  assert.match(monthlyNote(mixed.rate),/단가 분리/);
  assert.equal(row('협업 후보 모집. 월 12편 보장 건당 35만원').rate.monthly,undefined);
});
test('그록의 공개 글 단서는 원문 대조를 거쳐서만 수주 목록에 들어가고 다음 회차에 재사용된다',async t=>{
  const dir=setup(t),u=crew+'/98888';
  const body='<h1>병의원 인터뷰 영상 편집자 모집</h1> 2026.12.19 10:10 제작 가상스튜디오 담당자 예시 페이 편당 25만원 계약서 작성 모집 마감일 ~12월 28일 (월) D-7 '+
    '<!--BeforeDocument(98888,123)-->안녕하세요, 광고대행사 가상스튜디오에서 유튜브 콘텐츠를 진행합니다. 숏폼 편집자 모집. 원본 제공. 월 12편 보장, 수정 2회. 지원 방법은 포트폴리오 제출. <!--AfterDocument(98888,123)-->';
  let count=0;
  const opts={repo:dir,root:path.join(dir,'web'),dir,now,events:[],index:{entries:[],missing:[]},listing:async()=>[],
    monitor:async()=>[{url:u,signal:'반복 공고'},{url:u,signal:'물량 증가'}],
    read:async site=>{
      if(site===u){count++;return html(site,body);}
      return html(site,site.includes('naver.com')?'<li class="agency_item"><strong class="agency_name">가상스튜디오</strong><a href="https://example.org"></a></li>':'');
    },choose:async facts=>{
      assert.equal(facts.length,1);assert.doesNotMatch(JSON.stringify(facts),/가상스튜디오|편당 25만원/);
      return [{n:0,reason:'정기 물량 확인',edge:'첫 유상 작업을 제안합니다',question:'수정 상한이 몇 회입니까?'}];
    }};
  const r=await scan({...opts,listing:async()=>[{url:u,score:5,agency:true,stamp:'original',closed:false}]});
  assert.equal(r.선별,1,JSON.stringify(r));
  await scan({...opts,now:now+3600000});
  assert.equal(count,1);
  const book=JSON.parse(fs.readFileSync(path.join(dir,day+'.외주속보.json')));
  assert.equal(Object.values(book.list)[0].stamp,'original');
  assert.equal(book.charges.length,1);
  const md=fs.readFileSync(path.join(dir,'수주목록.md'),'utf8');
  const id=fs.readdirSync(path.join(dir,'수주자료'))[0];
  const prep=fs.readFileSync(path.join(dir,'수주자료',id,'준비.md'),'utf8');
  assert.match(prep,/1,440,000원/);assert.match(prep,/다음 달 최소 편수/);
  assert.match(md,/1,440,000원/);assert.match(md,/대행사추적.md/);
});

test('단순 재시작은 차감하지 않고 원문 확인에 실패한 공고는 세 시간 뒤 한 번만 다시 시도한다',t=>{
  const a=budget(setup(t),day,save);
  const item={url:crew+'/1234567',agency:true,stamp:'single',score:10};
  const pick=h=>select([item],a.book,null,[],new Set(),now+h*3600000,a.spent()).picked;
  const [{id}]=pick(0);
  a.book.changes[id]={at:now,url:item.url,reason:'원문 확인 실패'};
  a.debit(item.url,'대행사');
  assert.equal(pick(1).length,0);
  assert.equal(pick(3).length,1);
  a.debit(item.url,'대행사');
  assert.equal(pick(6).length,0);
});

test('검색 시간 초과는 같은 시간에 절반씩 한 번만 재조회하고 원응답 수와 제외 사유를 남긴다',async t=>{
  const dir=setup(t),errors=[],calls=[];
  const companies=Array.from({length:10},(_,n)=>({alias:'c'+n,host:'agency'+n+'.com',name:'광고'+n,sources:[],home:'https://agency'+n+'.com/'}));
  save(path.join(dir,day+'.대행사추적.json'),JSON.stringify({day,sourceDay:day,companies,groups:[]}));
  const find=async(d,orgs,p,index,focus,rescue)=>{
    calls.push(orgs.length);
    if(!rescue)throw Object.assign(Error(),{code:'TIMEOUT'});
    return [{url:crew+'/1234',signal:'반복 공고'},{url:crew+'/1234',signal:'반복 공고'},{url:'https://unverified.org/a',signal:'반복 공고'}];
  };
  const opts={dir,day,hour:14,history:[],errors,find,save,read:async url=>html(url,'회사 소개 '.repeat(40))};
  await watch(opts);
  const d=await watch(opts);
  assert.deepEqual(calls,[10,5,5]);
  assert.equal(d.groups[0].failure,'시간 초과');
  assert.equal(new Set(d.groups.filter(g=>g.ok).flatMap(g=>g.aliases)).size,10);
  assert.equal(d.groups[1].received,3);
  assert.deepEqual(d.groups[1].rejected,{'중복':1,'출처 확인 필요':1});
  assert.equal(d.groups[1].found.length,1);
});
test('확인한 외부 채용 주소만 같은 회사로 연결하고 상시 모집을 유료 발주로 세지 않는다',async()=>{
  const {sourceLinks,classifyRoute}=await import('../tools/그록마케팅/발주경로.mjs');
  const c={host:'mobidays.com',alias:'m'},url='https://recruit.mobidays.com/freelancer';
  const pool='프리랜서 상시 모집 영상디자이너 광고 영상 제작 숏폼 편집 지원하기 근무시간, 처우 등은 협의 예정';
  assert.equal(classifyRoute(url,pool,c,day).state,'인재풀');
  for(const x of [' 무급',' 정규직',' [모집마감]'])assert.notEqual(classifyRoute(url,pool+x,c,day).state,'인재풀');
  const urls=[url,url+'-x',url.replace('mobidays.com','mobidays.com.example.org'),url.replace('recruit','unknown')];
  assert.deepEqual(cleanHints(urls.map(url=>({url,signal:'파트너 모집'})),[c]).map(x=>x.url),[url]);
  assert.deepEqual(sourceLinks(urls.map(u=>'<a href="'+u+'">영상 외주</a>').join(''),'https://mobidays.com/',c),[url]);
  assert.equal(hints('숏폼 유료 테스트 후 월 고정','건당 10만원',day).low,false);
  assert.deepEqual(sourceLinks('<a href="'+url+'/">채용 안내</a>','https://mobidays.com/',c),[url]);
  assert.deepEqual(cleanHints([url+'/',url,url+'/?id=35'].map(url=>({url,signal:'파트너 모집'})),[c]).map(x=>x.url),[url]);
  const mmj='https://www.mmjgroup.kr/partner';
  assert.deepEqual(cleanHints([mmj,'https://mmjgroup.kr/partner/'].map(url=>({url,signal:'파트너 모집'})),[{host:'mmjgroup.kr'}]).map(x=>x.url),['https://mmjgroup.kr/partner/']);
  assert.equal(classifyRoute(mmj,pool,{host:'mmjgroup.kr'},day).state,'인재풀');
  assert.equal(classifyRoute(mmj,pool+' 접수 기간 2026-12-01 ~ 2026-12-15',{host:'mmjgroup.kr'},day).state,'마감');
  assert.equal(hints('유료 테스트 후 월 고정','건당 1만원',day).low,true);
  assert.equal(hints('유료 테스트 후 월 고정 무료 폰트','건당 10만원',day).low,false);
  for(const x of ['시급','무급'])assert.equal(hints(x+' 유료 테스트 후 월 고정','건당 10만원',day).low,true);
});
test('정상 의뢰 검색과 시간 초과 복구에서 모두 두 게시판을 교대로 찾는다',()=>{
  const sites=['site:filmmakers.co.kr/crewRecruitingPro','site:creativebox.kr/recruit'];
  assert.deepEqual([2,6,10,14].map(i=>firstSearchSite(i,false)),[...sites,...sites]);
  assert.deepEqual([4,5].map(i=>firstSearchSite(i,true)),sites);
});
test('늦은 부팅에서 웹봇, 회사 보고, 복구 순서를 지키고 앞선 조사가 길어진 경우에도 한 번만 넣는다',async()=>{
  const {홍보우선,목록읽기}=await import('../tools/수집/돌리기.js').then(m=>m.default);
  const jobs=목록읽기(),at=Date.parse(day+'T15:00:00+09:00'),wait=[{일:{id:'다른조사'}}];
  const order=(when,done)=>홍보우선(jobs,wait,[],when,new Set(done)).map(x=>x.일.id);
  assert.deepEqual(order(at,[]),['그록외주속보','그록보고서검증','홍보후속','홍보후속복구','다른조사']);
  assert.deepEqual(order(at-2*3600000,['그록외주속보','그록보고서검증']),['홍보후속','다른조사']);
});

test('기존 모집처의 원래 수주 장부 키를 보존하고 공식 주소로 한 번만 대조한다',async t=>{
  const {inspectRoutes}=await import('../tools/그록마케팅/발주경로.mjs');
  const {key}=await import('../tools/그록마케팅/선별.mjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'recruitment-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'발주경로.json'),url='https://www.mmjgroup.kr/partner',main='https://mmjgroup.kr/partner/';
  const old={id:key(url),url,day:'2026-12-20',first:'2026-12-19',state:'인재풀',signals:[],added:[]};
  fs.writeFileSync(file,JSON.stringify({rows:[old]}));
  const data={companies:[{host:'mmjgroup.kr',name:'엠엠제이그룹',alias:'a'}],groups:[{found:[{url:'broken'},{url,alias:'a'}]}]};
  const reads=[];
  await inspectRoutes({dir,day,hour:15,data,history:[],seeds:[],save:(f,s)=>fs.writeFileSync(f,s),read:async u=>{
    reads.push(u);return {됨:true,형식:'text/html',끝주소:main,글:'엠엠제이그룹 영상 제작 프로젝트 파트너 등록 안내입니다. 프리랜서 상시 모집 영상디자이너 광고 영상 제작 숏폼 편집 지원하기'};
  }});
  assert.deepEqual(reads,[main]);
  const {rows}=JSON.parse(fs.readFileSync(file));
  assert.equal(rows.length,1);
  assert.deepEqual([rows[0].id,rows[0].first,rows[0].state],[old.id,old.first,'인재풀']);
});

test('목록에서 공식 상세 한 건만 열고 날짜와 제작 범위를 확인한다',async()=>{
  const {brief,scanNews,newsLinks,followLead,newsText}=await import('../tools/그록마케팅/제작수요.mjs');
  const c={name:'예시',host:'sample.co.kr'},url='https://sample.co.kr/news',article=url+'/detail/7';
  const link='<a href="/news/detail/7">연간 광고대행사 선정</a>';
  const list=link+link+link.replace('/news','https://sample.co.kr.evil.net/news')+link.replace('/news','/apply');
  const text='<strong class="tit">예시 광고대행사 선정</strong><em class="date">2026.11.13</em>광고대행사로 선정되었다. 촬영과 영상 소재 제작 및 연간 캠페인을 운영한다.';
  assert.deepEqual(newsLinks(list,url,c),[article]);
  assert.equal(brief(text,article,c,day).recurring,true);
  assert.equal(brief(text.replace('예시 광고대행사','네이버 공식 광고대행사'),article,c,day),undefined);
  assert.equal(brief(text.replace('예시 광고대행사','올해의 광고대행사'),article,c,day),undefined);
  for(const bad of [text.replace('11.13','12.31'),text.replace('11.13','11.31'),text.replace('11.13','09.13'),text.replace('연간','단발'),text.replace('영상','인쇄'),text+' 재외주 불가',text.replace('class="date"','class="footer"'),text.replace('광고대행사 선정','수상 광고대행사 선정')])assert.equal(brief(bad,article,c,day),undefined);
  const calls=[],args={day,hour:9,companies:[c],rows:[{...c,url,state:'회사 소식',channel:'공식 사이트'}],read:async u=>{calls.push(u);return {됨:true,형식:'text/html',끝주소:u,글:u===url?list:text}}};
  const state=await scanNews(args);
  const next=await scanNews({...args,hour:10,previous:state});
  assert.deepEqual(calls,[url,article]);
  assert.equal(next.leads.length,1);
  assert.equal(followLead(next,[],[c]).url,article);
  assert.equal(followLead(next,[{ok:true,follow:(await import('../tools/그록마케팅/선별.mjs')).key(c.host)}],[c]),undefined);
  assert.match(newsText(state,[]).join(' '),/금액은 아직 확인되지/);
  const bad=await scanNews({...args,read:async u=>({됨:true,형식:'text/html',끝주소:u===url?u:'https://other.kr/',글:u===url?list:text})});
  assert.equal(bad.leads.length,0);assert.equal(bad.sources[0].failed,1);
});
test('검증한 발표를 한 번만 그록에 넘기고 발표 자체와 일반 검색 실적을 분리한다',async t=>{
  const {publishers}=await import('../tools/그록마케팅/발주경로.mjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'agency-news-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const save=(file,s)=>fs.writeFileSync(file,s),c={name:'예시',host:'example.kr',home:'https://example.kr/',alias:'a',sources:[]};
  save(path.join(dir,day+'.대행사추적.json'),JSON.stringify({day,sourceDay:day,companies:[c],groups:[]}));
  const url=publishers[0].url;
  save(path.join(dir,'공개공고보강.json'),JSON.stringify([url]));
  const calls=[];
  const args={dir,day,hour:10,history:[],save,errors:[],find:async(d,b,q,i,f,r,lead)=>{calls.push([b.length,lead?.signal]);return lead?[{url:lead.url,signal:'신규 광고주'}]:[]},
    read:async u=>({됨:true,형식:'text/html',끝주소:u,글:u===url?'<a href="'+url+'/detail/10">영상 제작사 교체</a>':'<h1>영상 제작사 교체</h1><time>2026.12.20</time>영상 제작사 교체 공지'})};
  const one=await watch(args);
  await watch(args);await watch({...args,hour:11});
  assert.deepEqual(calls,[[0,'제작사 교체'],[1,undefined]]);
  const tomorrow=await watch({...args,day:'2026-12-22'});
  assert.equal(tomorrow.groups[0].follow,undefined);
  assert.equal(tomorrow.news.leads.length,1);
  assert.deepEqual(one.groups[0].found,[]);assert.deepEqual(one.groups[0].aliases,[]);
  assert.equal(one.routes.leads,0);assert.equal(one.news.leads.length,1);
});
