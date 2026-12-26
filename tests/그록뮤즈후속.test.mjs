import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {accountStats,customerCounts,category,radar} from '../tools/그록마케팅/인계자료.mjs';
import {decide,tracking,eventCounts} from '../tools/그록마케팅/재평가.mjs';
import {plans,screen} from '../tools/그록마케팅/기획대조.mjs';
import {supplement} from '../tools/그록마케팅/해외보충.mjs';
import {daily} from '../tools/그록마케팅/업무분담.mjs';
import {allowance,museArgs} from '../tools/그록마케팅/역할호출.mjs';
import {key,DAY} from '../tools/그록마케팅/선별.mjs';
import {measure} from '../tools/그록마케팅/실험.mjs';
import {compose} from '../tools/그록마케팅/웹봇검증.mjs';
import morning from '../tools/그록마케팅/아침요약.cjs';
import {실적읽기,요약} from '../tools/오리진실적.mjs';
const day='2026-12-16',start=Date.parse(day+'T12:30:00+09:00'),end=start+DAY*2;
const mk=t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-followup-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;
};
const save=(file,body)=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,body);};
const write=(f,x)=>save(f,JSON.stringify(x));
const url='https://example.org/check',id=key(url);

test('동일 플랫폼에서도 계정 장부의 브랜드를 적용하고 누락과 무반응을 구분한다',()=>{
  const row={kind:'판정',platform:'instagram',point:'24h',publishedAt:'2026-12-14T01:00Z',observedAt:'2026-12-15T01:00Z'};
  const accounts={lab:{platform:'instagram',brand:'LAB'},shift:{platform:'instagram',brand:'SHIFT'}};
  const x=accountStats([{...row,post:'1',account:'lab',metrics:{comments:13}},{...row,post:'1',account:'lab',metrics:{comments:15}},
    {...row,post:'2',account:'shift',brand:'yuhobuilds',metrics:{comments:0}},{...row,post:'3',account:'unknown',metrics:{comments:70}}],day,accounts);
  assert.deepEqual(x.map(v=>[v.브랜드,v.계정,v.기간[0].댓글]),[['LAB','lab',15],['SHIFT','shift',0]]);
  assert.equal(x[1].기간[0].조회,null);
  assert.match(measure('댓글 변화',{계정별성과:x}),/SHIFT shift 비교 자료 부족/);
});

test('공식 문의에 시험과 예약이 섞여도 상품 문의로 넘기지 않고 고객 원문은 버린다',async()=>{
  const item={id:'sensitive',createdAt:'2026-12-13T11:00Z',classification:{category:'contact'},message:'가짜비밀'};
  const x=await customerCounts(start,()=>[[item,{...item,id:'test',classification:{category:'test'}},
    {...item,id:'wait',registration:{waitlistOnly:true}},{...item,id:'actual',salesPurpose:{decision:'product',eligible:true}}],
    new Map([['sensitive',{at:start-55,subject:'가짜비밀'}]])]);
  assert.deepEqual([x.접수,x.사전예약,x.상품문의,x.발송,x.상담],[3,1,1,1,null]);
  assert.doesNotMatch(JSON.stringify(x),/가짜비밀|sensitive|actual/);
  assert.equal(await customerCounts(start,()=>{throw Error()}),null);
});

test('시도한 기획, 버린 기획과 추적 변수가 붙은 같은 출처는 검토와 초안 전에 빠진다',async t=>{
  const dir=mk(t),folder=path.join(dir,'docs','마케팅','기획장부');
  const idea='견적 누락을 확인하는 간단한 방법';
  for(const name of ['LAB','synkbrief','yuhobuilds','수요장부'])save(path.join(folder,name+'.md'),name==='LAB'?'| 게시 | [자료]('+url+') |\n| 버림 | '+idea+' |':'# 기획 장부');
  const x={id,url:url+'?utm_source=t',idea:'다른 내용',status:'근거 일치'};
  const screened=screen([x,{...x,url:'https://example.net/',idea},{...x,url:'https://example.net/',idea:'새로운 관점'}],plans(dir));
  assert.equal(screened[0].plan.level,'같은 출처');assert.equal(screened[1].plan.status,'버림');
  assert.ok(!screened[2].watch);
  const out=await compose(screened.slice(0,2),{rank:()=>assert.fail(),write:()=>assert.fail()});
  assert.deepEqual(out,{top:[],drafts:[],issues:[]});
  assert.equal(screen([x],plans(path.join(dir,'missing')))[0].watch,true);
});

test('48시간 전에는 미판정, 다른 후보나 기한 밖 반응은 제외하고 거절을 우선한다',()=>{
  const trial={id,start,end,research:false};
  const yes={id,stage:'회신',time:new Date(end).toISOString(),at:'2026-12-18'};
  assert.equal(decide(trial,[yes],[],end-1),null);
  assert.equal(decide(trial,[yes],[],end).판정,'후속 검토');
  assert.equal(decide(trial,[{...yes,id:'other'},{...yes,time:new Date(end+1).toISOString()}],[],end+1).판정,'판단 보류');
  assert.equal(decide(trial,[{...yes,stage:'거절'}],[],end).판정,'중단');
  assert.deepEqual(eventCounts([yes,yes],'2026-12-18'),{회신:1});
});

test('회사 실험은 회차마다 한 번만 등록되고 서로 다른 출처만 새 근거로 세어 다음 조사에 반영한다',t=>{
  const dir=mk(t),root=path.join(dir,'web');
  const ranked=[{id,row:{제품:'SOLIO',방식:'양식 배포',상태:'조사 전용'},site:key('example.org')}];
  const params={dir,root,day,ranked,category,index:()=>null,now:start};
  const result={analysis:'가설'};
  tracking(params).commit(result,save);tracking(params).commit(result,save);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'실험기록.json'))).length,1);
  for(const d of ['2026-12-17','2026-12-18']){
    const u=d.endsWith('18')?'https://example.net/check':url;
    write(path.join(root,d,'결과.json'),{run:'daily',day:d,received:{lead:0,promo:1,partner:0,market:0},checkedAt:d+'T10:00:00+09:00',
      cards:[{url:u,id:key(u),status:'근거 일치',product:'SOLIO',idea:'템플릿'}]});
  }
  const final=tracking({...params,day:'2026-12-18',now:end});
  assert.equal(final.done[0].판정,'추가 조사');assert.match(final.done[0].근거,/1곳/);final.commit(null,save);
  const next=tracking({...params,day:'2026-12-19',now:end+DAY});
  assert.deepEqual(next.done,[]);assert.equal(next.recent[0].판정,'추가 조사');assert.equal(next.active,null);
  assert.equal(decide({id,start,end,research:true,known:[]},[],[null,null],end).판정,'판단 보류');
});

test('같은 방식의 원문이나 기획 장부가 빠진 날은 근거가 없다는 이유로 중단하지 않는다',t=>{
  const dir=mk(t),root=path.join(dir,'web');
  const ranked=[{id,row:{제품:'SOLIO',방식:'양식 배포',상태:'조사 전용'},site:key('example.org')}];
  const params={dir,root,day,ranked,category,index:()=>null,now:start};
  tracking(params).commit({analysis:'가설'},save);
  const evaluate=index=>tracking({...params,day:'2026-12-18',now:end,index}).done[0].판정;
  for(const status of ['원문 미확인','근거 일치']){
    for(const d of ['2026-12-17','2026-12-18'])write(path.join(root,d,'결과.json'),{
      run:'daily',day:d,received:{lead:0,promo:1,partner:0,market:0},checkedAt:d+'T10:00:00+09:00',
      cards:[{url,id,status,product:'SOLIO',idea:'템플릿'}]});
    assert.equal(evaluate(()=>null),status==='근거 일치'?'중단':'판단 보류');
    assert.equal(evaluate(()=>({level:'원문 미확인'})),'판단 보류');
  }
});

test('뮤즈 구독 미확인 때 개인 메모는 외부 호출 없이 만들어지고 복구되면 뮤즈를 다시 쓴다',async t=>{
  const dir=mk(t);
  const info={allowance:{tier:'Muse Code Power Usage',weekly:{usedPercent:2},window:{usedPercent:1}}};
  assert.ok(allowance(info));assert.ok(!allowance({}));info.allowance.weekly.usedPercent=100;assert.ok(!allowance(info));
  assert.ok(museArgs.includes('run.toolset=[]'));
  const ctx={dir,day,kind:'개인',ready:()=>false,load:()=>({data:{메일기준일:day,메일:{중요알림:1,답장초안:2},일정수:{오늘:0,내일:1}}})};
  let n=0;
  const ask=()=>{n++;return '재개했습니다.'};
  const r=await daily({...ctx,ask});
  assert.equal(r.담당,'PC 대체');assert.equal(n,0);
  assert.match(fs.readFileSync(path.join(dir,'오늘.md'),'utf8'),/PC 대체 보고/);
  assert.equal((await daily({...ctx,ask,ready:()=>true})).담당,'뮤즈');assert.equal(n,1);
  assert.ok(!fs.existsSync(path.join(dir,day+'.요약.json')));
});

test('공식 문의는 그록에 전달하되 전체 채널 합계와 본문은 제외한다. 뮤즈 대체 결과도 아침에 한 번만 읽는다',async t=>{
  const base=mk(t),dir=path.join(base,'홍보마케팅','뮤즈'),root=path.join(base,'돈장부');
  const data={해외조사:{},오늘웹봇수:4,채널별24시간성과:{누적:333},공식문의60일:{상품문의:3},계정별성과:[]};
  let sent;
  const r=await daily({dir,day,kind:'회사',ready:()=>false,load:()=>({data,ranked:[],followup:{문의답장승인대기:2}}),
    challenge:x=>{sent=x;return {analysis:'비공개 문장',choice:'후보 중복',result:'ok'}}});
  assert.equal(r.담당,'PC 대체');assert.equal(sent.공식문의60일.상품문의,3);assert.ok(!sent.채널별24시간성과);
  const s=morning.morning('2026-12-17',dir);
  assert.match(s,/그록 4\/4/);assert.match(s,/뮤즈 대신 PC 답장 대기 2건/);assert.doesNotMatch(s,/비공개/);
  const skip=()=>null;
  const report=await 실적읽기({root,now:Date.parse('2026-12-17T00:25Z'),접수:skip,채널:skip,매출:skip,증빙:skip,성과:skip});
  assert.equal(report.홍보,s);assert.equal(요약(report).split(s).length,2);
  assert.match(morning.morning('2026-12-18',dir),/미수신/);
});

test('해외 조사 보충은 빠진 주제만 검색하고 원문 불일치와 재실행을 구별한다',async t=>{
  const repo=mk(t),dir=path.join(repo,'private');
  const job='shift-b2b-leads-grok',evidence='Original verified public text.';
  write(path.join(repo,'.tmp','레이더',day,'서버_'+job+'-0700.json'),{schema:'synk-collect-radar/v1',finder:'muse',job,answer:{cards:[]}});
  let calls=0;
  const opts={day,dir,repo,save,find:(_d,keys)=>{calls++;assert.deepEqual(keys,['해외영상']);return {해외영상:[{url,evidence}]}},
    read:async()=>({됨:true,끝주소:url,형식:'text/html',글:evidence})};
  const r=await supplement(opts);
  assert.deepEqual(r.result.해외영상.그록보충,[url]);assert.equal(r.result.해외기업.그록보충,undefined);assert.equal('엔진소식' in r.result,false,'쉬는 조사를 PC가 대신 찾지 않는다');
  await supplement(opts); assert.equal(calls,1);
  assert.ok(radar(repo,'2026-12-17',dir).seen.has(id));
  const bad=await supplement({...opts,dir:path.join(repo,'other'),read:async()=>({됨:false})});
  assert.equal(bad.result.해외영상.오늘새출처,null);
});

test('두 모델이 모두 쉬면 기본 관찰만 남기고 실제 모델 응답으로 세지 않는다',async t=>{
  const dir=mk(t),root=path.join(dir,'web');
  const ranked=[{id,day,row:{제품:'SOLIO',방식:'직접 체험',상태:'조사 전용'},site:key('example.org')}];
  const trials=tracking({dir,root,day,ranked,category,index:()=>null,now:start});
  const data={오늘웹봇수:4,채널별24시간성과:{},계정별성과:[],해외조사:{},실험대상:trials.active};
  const r=await daily({dir,day,kind:'회사',load:()=>({data,ranked,trials}),ready:()=>false,challenge:()=>{throw Error()}});
  assert.equal(r.결과,'미완료');assert.equal(r.담당,'PC 대체');
  const log=JSON.parse(fs.readFileSync(path.join(dir,'실험기록.json')));
  assert.equal(log.length,1);assert.equal(log[0].owner,'PC');
  assert.equal(log[0].end-log[0].start,2*DAY);
  assert.match(fs.readFileSync(path.join(dir,'오늘.md'),'utf8'),/기본 기준으로 관찰/);
});
