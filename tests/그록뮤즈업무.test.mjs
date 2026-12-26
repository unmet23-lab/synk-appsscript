import {test} from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import {personalData,channels,handoff,radar,pendingReplies,threadsSnapshot} from '../tools/그록마케팅/인계자료.mjs';
import {daily,main} from '../tools/그록마케팅/업무분담.mjs';
import {personalCheck} from '../tools/그록마케팅/개인점검.mjs';
import {museArgs,privatePrompt,businessPrompt} from '../tools/그록마케팅/역할호출.mjs';
import {key} from '../tools/그록마케팅/선별.mjs';
import {runExperiment} from '../tools/그록마케팅/실험.mjs';
import schedule from '../tools/수집/돌리기.js';
const day='2026-12-16';
const temporary=t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'roles-test-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
};
function write(dir,file,data){
  fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,file),JSON.stringify(data));
}

test('같은 게시물의 중간 집계와 정정치를 중복 계산하지 않고, 미측정과 0을 구분한다',()=>{
  const row={kind:'판정',point:'24h',platform:'instagram',post:'a',publishedAt:day.replace('16','14')+'T07:00Z',observedAt:'2026-12-15T07:00Z'};
  const r=channels([{...row,metrics:{views:12}},{...row,metrics:{views:30,comments:0}},
    {...row,point:'72h',metrics:{views:33}},{...row,post:'b',metrics:{comments:3}},
    {...row,post:'c',publishedAt:'2026-12-15T01:00Z',metrics:{views:72}}],day);
  assert.deepEqual(r.instagram,[{게시물:2,조회:30,조회집계수:1,댓글:3,댓글집계수:2},null]);
  assert.deepEqual(r.threads,[null,null]);
});
test('확인된 출처만 인계한다. 해외 조사와 겹치는 출처를 표시하고 상태와 문의 원문을 분리한다',t=>{
  const dir=temporary(t),root=path.join(dir,'web');
  const url='https://example.org/board',id=key(url);
  const card={id,url,desk:'promo',status:'근거 일치',product:'SOLIO',idea:'비밀정보 템플릿',org:'비밀고객',watch:true};
  const dailyRow={day,run:'daily',received:{promo:2},cards:[card,card,{...card,id:key(url+'x'),url:url+'x',status:'보류'}],drafts:[]};
  write(path.join(root,day),'결과.json',dailyRow);
  write(path.join(dir,'.tmp','레이더',day),'서버_pulse-briefs-grok-0400.json',
    {schema:'synk-collect-radar/v1',finder:'muse',job:'pulse-briefs-grok',answer:{cards:[{url},{url}]}});
  write(path.join(dir,'.tmp','레이더',day),'서버_engine-news-grok-0620.json',
    {schema:'synk-collect-radar/v1',finder:'grok',job:'engine-news-grok',answer:{cards:[{url:url+'/engine'}]}});
  const r=radar(dir,day);
  assert.equal(r.result.해외영상.오늘새출처,1);
  assert.deepEqual([Object.keys(r.result),r.seen.has(key(url+'/engine'))],[['해외영상','해외기업'],true],'쉬는 엔진 소식은 집계하지 않고 앞서 찾은 출처만 겹침으로 막는다');
  const x=handoff(root,day,r.seen);
  assert.equal(x.ranked.length,1);
  assert.equal(x.ranked[0].row.방식,'양식 배포');
  assert.equal(x.ranked[0].row.서버와중복,true);
  assert.doesNotMatch(businessPrompt(x),/비밀|example.org/);
  write(root,'확인기록.jsonl',{id,stage:'거절',at:day});
  assert.equal(handoff(root,day).ranked.length,0);
});
test('개인 비서는 건수로만 일하고 누락을 0건으로 단정하지 않는다',async t=>{
  const dir=temporary(t);
  const md='# 메일 요약 2026-12-15\n## 18:30\n### 중요 알림\n\n- 비밀내용\n- 민감한 내용\n\n### 답장 초안\n#### 1. 계정 → 외부\n- 제목: 비밀제목';
  fs.writeFileSync(path.join(dir,'2026-12-15.md'),md);
  const data=personalData(dir,day,{today:0,tomorrow:1,name:'비밀일정'});
  assert.equal(data.메일기준일,'2026-12-15');
  assert.deepEqual(data.메일,{중요알림:2,답장초안:1,일부누락:false});
  assert.deepEqual(data.일정수,{오늘:0,내일:1});
  assert.equal(personalData(dir,day,null).일정수,null);
  assert.doesNotMatch(privatePrompt(data),/비밀|민감|계정|SOLIO/);
  await assert.rejects(main(['--개인',day,'문자','0']));
  for(const flag of ['--no-session-log','--disable-web-tools','--disable-write','--disable-shell','--no-foreign-personal-context'])assert.ok(museArgs.includes(flag));
});
test('개인 일정은 조회에 성공한 날의 0건도 유지하고 다른 날과 간격은 미확인으로 남긴다',async t=>{
  const mail=temporary(t),dir=temporary(t),file=path.join(dir,'오늘.md');
  fs.writeFileSync(path.join(mail,day+'.md'),'# 메일 요약 '+day+'\n## 18:30\n');
  for(const [calendar,expected,label,missing] of [
    [{today:0,tomorrow:NaN},{오늘:0,내일:null},'오늘 0건, 내일 미확인','내일'],
    [{today:NaN,tomorrow:3},{오늘:null,내일:3},'오늘 미확인, 내일 3건','오늘']
  ]){
    const data={...personalData(mail,day,calendar),...personalCheck(mail,day,calendar,{})};
    assert.deepEqual(data.일정수,expected);
    assert.equal(data.일정점검,null);
    const r=await daily({kind:'개인',day,dir,load:()=>({data}),ready:()=>false});
    assert.equal(r.결과,'미완료');assert.equal(r.까닭,missing+' 캘린더');
    const text=fs.readFileSync(file,'utf8');
    assert.ok(text.includes(label));assert.doesNotMatch(text,/null건|NaN건|겹치는 일정 0건|일정 건수만 확인/);
  }
});
test('메일은 파일명과 머리의 날짜가 맞아야 쓰며 일부 계정 누락은 완료로 세지 않는다',async t=>{
  const mail=temporary(t),dir=temporary(t),file=path.join(mail,day+'.md');
  const calendar={today:0,tomorrow:0};
  const draft='# 메일 요약 2026-12-15\n### 답장 초안\n#### 1. 숨김\n';
  const load=()=>({data:{...personalData(mail,day,calendar),...personalCheck(mail,day,calendar,{})}});
  fs.writeFileSync(path.join(mail,'2026-12-15.md'),draft);
  for(const s of [draft,'문장\n# 메일 요약 '+day+'\n','# 메일 요약 '+day+'0\n']){
    fs.writeFileSync(file,s);
    assert.equal(load().data.메일기준일,'2026-12-15');
  }
  fs.writeFileSync(file,'\uFEFF# 메일 요약 '+day+'\r\n읽지 못한 계정: 숨김\r\n');
  const r=await daily({kind:'개인',day,dir,load,ready:()=>false});
  assert.equal(r.결과,'미완료');assert.match(r.까닭,/일부/);
  const memo=fs.readFileSync(path.join(dir,'오늘.md'),'utf8');
  assert.ok(memo.includes('기준일은 '+day));assert.doesNotMatch(memo,/숨김/);
});
test('동일 결과를 두 번 쓰지 않고 사라진 보고만 복구하며 변경과 PC 전환은 반영한다',async t=>{
  const dir=temporary(t),f=path.join(dir,'오늘.md'),copy=path.join(dir,day+'.md');
  const data={메일기준일:day,메일:{중요알림:0,답장초안:0},일정수:{오늘:0,내일:0}};
  let calls=0,ready=true;
  const run=()=>daily({dir,day,kind:'개인',load:()=>({data}),ready:()=>ready,ask:()=>{calls++;return '안내';}});
  await run();
  for(const target of [f,copy])fs.utimesSync(target,100000,100000);
  await run();
  assert.deepEqual([f,copy].map(x=>fs.statSync(x).mtimeMs),[1e8,1e8]);
  fs.unlinkSync(f);
  await run();assert.equal(calls,1);assert.equal(fs.statSync(copy).mtimeMs,1e8);
  assert.ok(fs.readFileSync(f).equals(fs.readFileSync(copy)));
  data.메일.중요알림=1;await run();assert.equal(calls,2);
  assert.match(fs.readFileSync(f,'utf8'),/중요 알림 1건/);
  ready=false;await run();assert.match(fs.readFileSync(f,'utf8'),/PC 대체 보고/);
  ready=true;await run();assert.equal(calls,2);assert.doesNotMatch(fs.readFileSync(f,'utf8'),/PC 대체 보고/);
});
test('회사 보고는 승인함을 못 읽으면 아침 요약에도 미확인을 남기고 0건으로 복구되면 갱신한다',async t=>{
  const dir=temporary(t),summary=path.join(dir,day+'.요약.json');
  const run=승인=>daily({dir,day,kind:'회사',ready:()=>false,challenge:()=>({analysis:'검토',choice:'중복',result:'없음'}),
    load:()=>({data:{오늘웹봇수:4,해외조사:{},채널별24시간성과:{},승인},ranked:[],followup:{문의답장승인대기:승인?.대기??null}})});
  const read=()=>JSON.parse(fs.readFileSync(summary,'utf8'));
  assert.equal((await run(null)).까닭,'답장 승인함');
  assert.equal(read().pending,null);assert.equal(read().incomplete,true);
  const ok={대기:0,하루경과:0,최장시간:null,시각미확인:0};
  assert.equal((await run(ok)).결과,'받음');
  assert.equal(read().pending,0);assert.equal(read().incomplete,false);
  fs.utimesSync(summary,100000,100000);await run(ok);
  assert.equal(fs.statSync(summary).mtimeMs,1e8);
});
test('문의 답장 대기만 센다. 스레드 계정 누적 조회는 최근 값만 남긴다',t=>{
  const dir=temporary(t),f=path.join(dir,'상태.json');
  assert.equal(pendingReplies(f),null);
  write(dir,'상태.json',{items:{a:{kind:'inquiry-reply',status:'pending',body:'비공개'},
    b:{kind:'inquiry-reply',status:'sent'},c:{kind:'other',status:'pending'},
    d:{kind:'inquiry-reply',status:'pending',meta:{test:true}}}});
  assert.equal(pendingReplies(f),1);
  const item={kind:'account',source:'company-server',account:'one',date:day,postViews:120};
  const rows=[item,{...item,account:'two'},{...item,date:'2026-12-15',postViews:100}];
  assert.deepEqual(threadsSnapshot(rows,{one:{platform:'threads'}},day),[{기준일:day,게시물누적조회:120}]);
});
test('실험은 정해진 계산만 실행한다',()=>{
  const data={후보:[{서버와중복:true}]};
  assert.match(runExperiment('후보 중복',data),/1건입니다/);
  assert.throws(()=>runExperiment('계산 && echo unexpected',data));
  assert.match(runExperiment('댓글 변화',data),/자료 부족/);
});
test('한쪽이 중단돼도 다시 받을 때 완료한 쪽은 반복하지 않고 개인 비서는 분리한다',async t=>{
  const dir=temporary(t);
  const ctx={kind:'회사',dir,day,load:()=>({data:{오늘웹봇수:4,해외조사:{},채널별24시간성과:{}},ranked:[]})};
  let companies=0,red=0;
  ctx.challenge=()=>{red++;return {choice:'후보 중복',analysis:'회사 분석',result:'회사 자료'};};
  ctx.ask=()=>{companies++;if(companies===1)throw Error('임시 실패');return '회사 조언';};
  assert.equal((await daily(ctx)).결과,'미완료');
  assert.equal((await daily(ctx)).결과,'받음');
  assert.equal((await daily(ctx)).결과,'받음');
  assert.deepEqual([companies,red],[2,1]);
  const personal=temporary(t);
  const r=await daily({dir:personal,day,kind:'개인',load:()=>({data:{메일기준일:day,일정수:{오늘:0,내일:1}}}),ask:()=> '비서 안내'});
  assert.equal(r.결과,'받음');
  assert.doesNotMatch(fs.readFileSync(path.join(personal,'오늘.md'),'utf8'),/회사|후보/);
});
test('검증 뒤에 회사 인계만 PC에서 예약하고 개인 일정은 이중 실행하지 않는다',()=>{
  const jobs=schedule.목록읽기();
  const active=jobs.filter(x=>x.명령?.includes('tools/그록마케팅/업무분담.mjs'));
  assert.deepEqual(active.map(x=>x.명령[1]),['--회사','--회사복구','--저녁확인']);
  assert.equal(schedule.때인가(active[1],[],Date.parse(day+'T14:40+09:00')).돌림,true);
  assert.equal(active.some(x=>x.명령.includes('--개인')),false);
  assert.equal(schedule.때인가(active[2],[],Date.parse(day+'T19:50+09:00')).돌림,false);
  assert.equal(schedule.때인가(active[2],[],Date.parse(day+'T20:10+09:00')).돌림,true);
  assert.equal(schedule.때인가(active[0],[],Date.parse(day+'T12:20+09:00')).돌림,false);
  assert.equal(schedule.때인가(active[0],[],Date.parse(day+'T12:40+09:00')).돌림,true);
  assert.equal(jobs.find(x=>x.id==='뮤즈개인비서').돌리는곳.종류,'Codex 앱 예약');
})
