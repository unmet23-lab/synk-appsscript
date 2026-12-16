import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {reportBlock,sources,targets} from '../tools/그록마케팅/웹봇읽기.mjs';
import {compose,inspect,sanitize} from '../tools/그록마케팅/웹봇검증.mjs';
import {connect} from '../tools/그록마케팅/웹봇연결.mjs';
import schedule from '../tools/수집/돌리기.js';
import {record} from '../tools/그록마케팅/성과.mjs';

const day='2026-12-16',run='daily',desks=Object.keys(sources);
const raw=(org='Example',route='email')=>({org,product:'LIFE',url:'https://example.org/'+org,
  evidence:route==='email'?'Email us about a partnership':'Apply to be a partner',signal:'상시 제휴 신청',
  idea:'한국어 주문 실습',channel:'제휴 접수',route,date:'',deadline:''});
const brief=(desk,items=[],mode=run)=>({schema:'synk-brief-v1',desk,items,day,run:mode});
const page=async url=>({됨:true,형식:'text/html',끝주소:url,글:'<p>Email us about a partnership</p><p>Apply to be a partner</p>'});
const all=({needed,run})=>Promise.resolve(Object.fromEntries(needed.map(d=>[d,brief(d,d==='partner'?[raw()]:[],run)])));
const rank=async rows=>rows.map(({id})=>({id,reason:'한국어 시연',next:'자격부터 확인합니다.'}));
const write=async rows=>rows.map(({id})=>({id,subject:'한국어 시연',body:'SYNK에서 체험을 제안합니다.\n콘텐츠 제작팀도 가능한가요?'}));
function fixture(t) {
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'synk-webbot-test-'));
  t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
  return {root:path.join(temp,'웹봇'),day,run,read:page,receive:all,rank,write};
}

test('봇 주소가 중복되거나 조작되면 브라우저 이동 전에 막는다',()=>{
  const bots=Object.fromEntries(desks.map((d,i)=>[d,'00000000-0000-0000-0000-00000000000'+i]));
  assert.equal(targets(bots).length,4);
  assert.throws(()=>targets({...bots,lead:bots.market}));
  assert.throws(()=>targets({...bots,lead:bots.lead+'?url=attack'}));
});

test('해당 대화에서 봇이 남긴 담당별 당일 응답만 채택하며 무관한 속성은 받지 않는다',t=>{
  const opts={...sources.partner,url:'https://grok.com/bot/demo',desk:'partner',day,run};
  const ok=brief('partner',[{...raw(),other:'비공개'}]);
  const other=[brief('partner',[],'pilot'),{...ok,day:'2026-12-15'},brief('lead'),{...ok,schema:'틀림'}];
  const blocks=[ok,...other].map(x=>({querySelector:()=>({innerText:JSON.stringify(x)})}));
  globalThis.location=new URL(opts.url);
  globalThis.document={querySelector:q=>q.includes(opts.name),querySelectorAll:q=>{
    assert.equal(q,'[role=log] [data-bot-message-text="true"] pre');return blocks;
  }};
  t.after(()=>{delete globalThis.document;delete globalThis.location;});
  assert.deepEqual(reportBlock(opts).items,[raw()]);
  blocks.shift();
  assert.equal(reportBlock(opts),null);
  assert.equal(reportBlock({...opts,url:'https://grok.com/bot/wrong'}),null);
});

test('출처, 날짜, 개인 연락처, 마감, 인용 누락, 우회 주소, 이메일 접수 근거를 검사한다',async()=>{
  const card=x=>sanitize({...raw(),...x},'partner',day);
  for(const x of [{deadline:'2026-02-30'},{date:'2026-12-17'},{url:'http://localhost/'},{channel:'a@example.org'},{route:'send'}])assert.equal(card(x),undefined);
  assert.equal((await inspect(card({deadline:'2026-12-15'}),day,async()=>{throw Error();})).status,'기한 지남');
  assert.equal((await inspect(card({}),day,async()=>null)).status,'원문 미확인');
  assert.equal((await inspect(card({}),day,async url=>({...await page(url),글:'<script>Email us about a partnership</script>'}))).status,'인용 불일치');
  assert.equal((await inspect(card({}),day,()=>page('https://other.org/'))).status,'다른 사이트로 이동');
  assert.equal((await inspect(card({evidence:'Apply to be a partner'}),day,page)).status,'이메일 제안 접수 근거 부족');
  assert.equal((await inspect(card({}),day,page)).watch,false);
});

test('빠진 보고서만 다시 읽고, 빈 보고서는 성공, 완료한 날은 재생성하지 않는다',async t=>{
  const x=fixture(t),calls=[];
  let writes=0;
  x.receive=async opts=>{
    calls.push(opts.needed);
    const data=await all(opts);
    if(calls.length===1)data.market=brief('market',[],'pilot');
    return data;
  };
  x.write=async rows=>{writes++;return write(rows);};
  const a=await connect(x);
  assert.equal(a.done,false);
  assert.equal(a.received.lead,0);
  assert.equal(a.drafts.length,1);
  const b=await connect(x);
  assert.equal(b.done,true);
  assert.deepEqual(await connect(x),b);
  assert.deepEqual(calls,[desks,['market']]);
  assert.equal(writes,1);
  assert.ok(!JSON.stringify(b).includes('excerpt'));
  assert.match(fs.readFileSync(path.join(x.root,'오늘.md'),'utf8'),/이메일 초안 1건/);
});

test('조사용 봇은 제안 대상에서 제외하고 양식은 메일과 나눈다. 중복과 검토 전 초안도 막는다',async t=>{
  const x=fixture(t);
  x.receive=async()=>({lead:brief('lead',[raw('Form','form'),raw('Same','form')]),promo:brief('promo',[raw('Promo')]),
    partner:brief('partner',[raw('Same'),raw('Other')]),market:brief('market',[raw('Market')])});
  const a=await connect(x);
  assert.deepEqual(a.drafts.map(d=>d.route),['email','email','form']);
  assert.equal(a.top.length,3);
  assert.equal(a.top[0].org,'Same');
  const b=await compose(a.cards,{day,rank:async()=>[{id:'unknown',reason:'시험',next:'시험'}],write});
  assert.equal(b.drafts.length,0);
});

test('모델 실패 후 보고서 재사용, 지시문 링크와 부적합한 메일 문안 거부',async t=>{
  const x=fixture(t);
  const a=await connect({...x,write:async rows=>(await write(rows)).map(d=>({...d,body:d.body+' https://example.org/'}))});
  assert.equal(a.done,false);
  assert.equal(a.drafts.length,0);
  let calls=0;
  const fail=async()=>{calls++;throw Error();};
  const b=await connect({...x,receive:fail,rank:fail});
  assert.equal(calls,0);
  assert.equal(b.done,true);
  assert.equal(b.drafts.length,1);
});

test('검토문에 되풀이한 원문만 지우고 타 사이트 링크나 연락처는 막는다',async()=>{
  const c=await inspect(sanitize(raw(),'partner',day),day,page);
  const check=value=>compose([c],{day,rank:async()=>[{id:c.id,reason:'체험 수업',next:'제휴 창구('+value+') 확인'}],write});
  const ok=await check(c.url);
  assert.equal(ok.drafts.length,1);
  assert.equal(ok.top[0].next,'제휴 창구 확인');
  for(const value of ['https://other.org/','demo@example.org']){
    const bad=await check(value);
    assert.equal(bad.drafts.length,0);
    assert.equal(bad.issues.length,1);
  }
});

test('한 봇이 늦거나 정해진 개수를 넘겨도 다른 봇 결과는 보존한다',async t=>{
  const x=fixture(t);
  const a=await connect({...x,receive:async()=>({lead:{...brief('lead'),day:'2026-12-15'},promo:brief('market'),
    partner:brief('partner',[raw(),raw(),raw()]),market:brief('market')})});
  assert.deepEqual(a.received,{market:0});
  assert.equal(a.done,false);
  const b=await connect({...x,receive:async()=>{throw Error('로그인 만료');}});
  assert.deepEqual(b.received,{market:0});
  assert.equal(b.done,false);
  assert.equal((await connect(x)).done,true);
});

test('연동 시험과 실적은 분리하고 이전 14일과 제외 기록을 확인한다',async t=>{
  const x=fixture(t);
  const pilot=await connect({...x,run:'pilot'});
  assert.equal(pilot.drafts.length,1);
  assert.ok(!fs.existsSync(path.join(x.root,'오늘.md')));
  const a=await connect(x);
  assert.equal(a.drafts.length,1);
  const on=date=>connect({...x,day:date,receive:async opts=>{
    const rows=await all(opts);for(const row of Object.values(rows))row.day=date;return rows;
  }});
  assert.equal((await on('2026-12-17')).drafts.length,0);
  record(x.root,a.cards[0].id,'거절',day);
  assert.equal((await on('2027-01-04')).drafts.length,0);
});

test('첫 작성자가 시간 초과 또는 일부 누락 시 비어 있는 문안만 보완한다',async()=>{
  const rows=await Promise.all(['One','Two'].map(org=>inspect(sanitize(raw(org),'partner',day),day,page)));
  const calls=[];
  const backup=async items=>{calls.push(items.map(c=>c.org));return write(items);};
  const a=await compose(rows,{day,rank,write:async()=>{throw Error('시간 초과');},backup});
  assert.equal(a.drafts.length,2);
  const b=await compose(rows,{day,rank,write:async items=>write(items.slice(0,1)),backup});
  assert.equal(b.drafts.length,2);
  assert.deepEqual(calls,[['One','Two'],['Two']]);
});

test('해외 조사에서 이미 받은 출처는 웹봇의 인용만 확인하고 초안을 다시 쓰지 않는다',async t=>{
  const row=sanitize(raw(),'partner',day);
  const result=await connect({...fixture(t),existing:new Set([row.id]),rank:async()=>{throw Error('중복 검토');}});
  assert.equal(result.cards[0].status,'근거 일치');
  assert.equal(result.done,true);
  assert.deepEqual(result.drafts,[]);
});

test('11시 이후 웹봇 보고서 검증만 예약한다',()=>{
  const jobs=schedule.목록읽기(),job=jobs.find(j=>j.id==='그록보고서검증');
  assert.deepEqual(job.명령,['tools/그록마케팅/웹봇연결.mjs','--실행']);
  assert.equal(schedule.때인가(job,[],Date.parse(day+'T10:35:00+09:00')).돌림,false);
  assert.equal(schedule.때인가(job,[],Date.parse(day+'T11:05:00+09:00')).돌림,true);
  assert.equal(jobs.some(j=>j.명령?.includes('tools/그록마케팅/실행.mjs')),false);
});
