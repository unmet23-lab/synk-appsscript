import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import {board} from '../tools/그록마케팅/수주목록.mjs';
import {observe} from '../tools/그록마케팅/반복발주.mjs';
import {key} from '../tools/그록마케팅/선별.mjs';

const day='2026-12-20',deadline='2026-12-21',now=Date.parse(day+'T09:00:00+09:00');
const url='https://www.filmmakers.co.kr/crewRecruitingPro/12345678',id=key(url),stamp=key('원문');
const offer=(body,more={})=>observe({url,date:day,deadline,body,stamp,evidence:'인터뷰 편집',...more},[]);
const body='인터뷰 영상 컷 편집. 비용 : 협의 페이 건당 최저 20만원';
test('원문에서 비용 협의와 하한을 함께 읽은 경우만 목표 원가로 역산한다',()=>{
  const r=offer(body);
  assert.equal(r.rate.ask,320000);
  assert.equal(r.rate.cost,220000);
  assert.equal(r.status,'손익 보류');
  for(const text of ['일정 협의 건당 최저 20만원','비용 협의 건당 20만원',body+' 협의 불가',body+' 수정 무제한',body+' 단가 고정',body+' 무료 테스트',body+' 재외주 금지',body+' 최대 23만 원',body+' 입사 후 정규직',body+' 협업 후보'])assert.equal(offer(text).rate.ask,undefined,text);
  assert.equal(offer(body,{closed:true}).rate.ask,undefined);
});
test('협상은 내일 마감으로만 안내하고 지원과 매출로 세지 않는다. 마감이나 원문 변경 시 철회한다',t=>{
  const repo=fs.mkdtempSync(path.join(os.tmpdir(),'synk-neg-')),dir=path.join(repo,'desk'),root=path.join(repo,'web');
  t.after(()=>fs.rmSync(repo,{force:true,recursive:true}));
  fs.mkdirSync(dir);
  const record=offer(body),book={day,charges:[],base:0,changes:{[id]:{url,record,at:now}},scans:[],list:{[id]:{stamp}}};
  const run=()=>{fs.writeFileSync(path.join(dir,day+'.외주속보.json'),JSON.stringify(book));return board({dir,root,repo},[],now)};
  const {summary,rows}=run();
  assert.equal(rows[0].step,'가격 협상 검토');
  assert.equal(summary.urgent,1);assert.equal(summary.submit,0);assert.equal(summary.funnel.계약,0);
  assert.throws(()=>board({dir,root,repo},['제출승인',id,'abc'],now));
  assert.equal(board({dir,root,repo},[],now+86400000).summary.urgent,1);
  const next={...book,day:deadline,changes:{},list:{[id]:{stamp,closed:true}}};
  const file=path.join(dir,deadline+'.외주속보.json');
  fs.writeFileSync(file,JSON.stringify(next));
  assert.equal(board({dir,root,repo},[],now+86400000).summary.urgent,0);
  const log=path.join(dir,'확인기록.jsonl');
  fs.writeFileSync(log,JSON.stringify({id,stage:'문의',at:day})+'\n');
  assert.equal(run().rows[0].step,'문의');
  assert.equal(board({dir,root,repo},[],now+86400000).rows[0].step,'문의');
  fs.writeFileSync(log,'');
  book.list[id].stamp=key('변경');assert.equal(run().summary.urgent,0);
  book.list[id].stamp=stamp;record.status='마감';assert.equal(run().summary.urgent,0);
});

import {serialReader,localCoverage,record,slot} from '../tools/그록마케팅/서버목록.mjs';
import {newsLinks,scanNews} from '../tools/그록마케팅/제작수요.mjs';
import {repeatBatch} from '../tools/그록마케팅/대행사추적.mjs';
import {buyerId} from '../tools/그록마케팅/반복발주.mjs';
test('같은 호스트의 동시 요청을 막고 접근 제한은 뒤의 요청에도 적용한다',async()=>{
  const sent=[],cd={},get=serialReader(async u=>{sent.push(u);return {상태:u===url?429:200}},cd,()=>now,async()=>{});
  const other='https://creativebox.kr/recruit/3654';
  await Promise.all([get(url),get(url+'2'),get(other)]);
  assert.deepEqual(sent,[url,other]);assert.equal(cd['www.filmmakers.co.kr'],now+10800000);
});
test('이번 시간에 PC가 보완한 주소만 세며 서버 부분 결과와 과거 시점을 구분한다',()=>{
  const a={url,stamp,score:1},b={...a,url:'https://creativebox.kr/recruit/3654'};
  const frame=record(null,[b],['미확인'],now).frames[slot(now)];
  const out=localCoverage(frame,[a,b,a,{...a,url:'https://example.org/'}],now);
  assert.equal(out.extra,1);assert.equal(out.server,1);assert.equal(out.pc,2);
  assert.equal(out.counts['www.filmmakers.co.kr'],1);
  assert.equal(localCoverage(frame,[a,b],now+3600000).server,null);
});
test('한국어로 된 자사 소식 원문만 읽고 외부 링크와 날짜 누락은 승격하지 않는다',async()=>{
  const site='https://e-ruda.net/contents/news',host='e-ruda.net',c={host,name:'예시'};
  const link='/contents/board-detail/광고-협력사-선정-114';
  const list=[link,'https://example.org'+link,link+'?x=2','/contents/board-detail/a%2Fabc-1'].map(x=>'<a href="'+x+'">대형 브랜드 광고 협력사로 선정</a>').join('');
  assert.deepEqual(newsLinks(list,site,c),[new URL(link,site).href]);
  const data=await scanNews({day,hour:9,companies:[c],rows:[{url:site,host,channel:'공식 사이트',state:'회사 소식'}],read:async u=>({됨:true,끝주소:u,형식:'text/html',글:u===site?list:'<h1>광고 협력사로 선정</h1>연간 영상 제작 광고 협력사로 선정'})});
  assert.equal(data.sources[0].ineligible,1);assert.equal(data.leads.length,0);
});
test('원문 확인한 발주처만 업체명으로 순환하고 동일 회사와 인재풀은 제외한다',()=>{
  const seeds=Array.from({length:8},(_,i)=>({date:day,url:url+i,name:'테스트기업'+i,kind:i===0?'제작사':'광고대행사'}));
  const proofs=seeds.map((x,i)=>({archive:true,status:'마감',date:day,buyer:buyerId(x.name,true),url:x.url,repeat:i===2,pool:i===3}));
  const a=repeatBatch([...seeds,seeds[2]],proofs,3),b=repeatBatch(seeds,proofs,7);
  assert.equal(a[0],seeds[2].name);assert.equal(a.length,4);assert.equal(b.length,3);
  assert.equal(new Set([...a,...b]).size,7);assert.ok(![...a,...b].includes(seeds[3].name));assert.deepEqual(repeatBatch(seeds,proofs,2),[]);
});
