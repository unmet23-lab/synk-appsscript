'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {run,report}=require('../tools/솔리오마케팅/첫실행.cjs');
const daily=require('../tools/솔리오마케팅/매일.cjs');
const {게시반응}=require('../tools/사이트방문/솔리오.js');
test('per-post tags use only registered arrivals and trial opens on complete Korean days',()=>{
  const days=['2026-12-20','2026-12-19','2026-12-18','2026-12-17'].map(date=>({date,counts:{}}));
  days[3].limited=true;
  const hit={쪽:'/shift/solio/',꼬리표:'m-blog-demo',시각:Date.parse('2026-12-18T15:01:00Z'),기록:'들어옴'};
  const rows=게시반응([hit,{...hit,꼬리표:'m-another'}, {...hit,쪽:'/en/shift/'},{...hit,기록:'누름',누른것:'체험 열기'},
    {...hit,기록:'누름',누른것:'문의 양식'}],days,['m-blog-demo','qa'],'2026-12-19');
  assert.deepEqual(rows.map(x=>[x.날짜,x.방문,x.체험]),[['2026-12-19','1','1'],['2026-12-18','0','']]);
});
test('passive market scan only keeps relevant dated links, never copies arbitrary text',()=>{
  const item=(title,link='https://news.google.com/rss/articles/abcdefghijk')=>'<item><title>'+title+'</title><link>'+link+'</link><pubDate>Sat, 19 Dec 2026 08:00:00 GMT</pubDate></item>';
  const xml='<rss><channel>'+item('케이크 주문제작 후기 01012345678')+item('운동화 주문')+item('케이크 예약','https://other.test/')+'</channel></rss>';
  const rows=daily.parseFeed(xml,'2026-12-20');
  assert.equal(rows.length,1);assert.doesNotMatch(JSON.stringify(rows),/010123/);
  assert.equal(daily.parseFeed(xml,'2027-01-18').length,0);
  assert.equal(daily.parseFeed(xml,'2026-12-18').length,0);
  assert.throws(()=>daily.parseFeed('','2026-12-20'));
});
test('KST overnight run preserves the owner files, retries idempotently and reports data outages',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'solio-daily-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const now=new Date('2026-12-19T15:01Z');
  const opts={root,now,read:async()=>({asOf:'2026-12-20 00:01',pages:[],게시반응:[]}),search:async()=>[]};
  const r=await daily.run(opts);
  assert.equal(r.date,'2026-12-20');
  const read=()=>fs.readFileSync(r.file,'utf8');
  const body=read();
  assert.match(body,/등록되기 전/);
  assert.equal(new Set(body.match(/from=m-[a-z0-9-]+/g)).size,3);
  await daily.run(opts);
  assert.equal(read(),body);
  const src=path.join(root,'입력','영업진행.csv');
  fs.appendFileSync(src,'D0001,,상담,2026-12-19,2026-12-20\r\n');
  const fail=async()=>{throw Error('private details');};
  const again=await daily.run({...opts,read:fail,search:fail});
  assert.equal(again.missing,2);assert.equal(again.site,false);
  assert.match(read(),/어제   미확인/);assert.match(read(),/D0001  상담/);
  assert.doesNotMatch(read(),/private details/);
  assert.match(fs.readFileSync(src,'utf8'),/D0001/);
});
const day={date:'2026-12-18',visits:7,counts:{cake_try:2,cake_finish:1,cake_consult:1,cake_contact:0}};
const snapshot={asOf:'2026-12-19 12:00',pages:[{label:'솔리오 한국어',days:[day,
  {...day,date:'2026-12-19'},{...day,date:'2026-12-17',limited:true},{...day,date:'2026-12-16'},
  {...day,date:'2026-12-15',counts:{cake_try:0}}]}]};
test('calendar coverage excludes partial days, no conversion claims or fabricated sales',()=>{
  assert.match(report(snapshot),/온전한 1일 동안 방문 7회, 체험 시작 또는 조작 2회, 체험 마감 1회/);
  assert.match(report(snapshot),/미측정/);
  assert.throws(()=>report({...snapshot,pages:[]}));
});
test('pilot uses the product for local drafts only and is repeatable',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'solio-campaign-test-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const out=run(snapshot,dir);
  assert.notEqual(run(snapshot,dir),out);
  const read=n=>fs.readFileSync(path.join(out,n),'utf8');
  assert.match(read('홍보 계획.txt'),/솔리오 PC/);
  assert.match(read('수요와 경쟁.txt'),/경쟁사 홍보 2건/);
  assert.match(read('점검일 성과.txt'),/미확인 값/);
  assert.match(read('첫 실험.md'),/게시하지 않았습니다/);
  assert.ok(!fs.existsSync(path.join(out,'홍보성과.csv')));
});
