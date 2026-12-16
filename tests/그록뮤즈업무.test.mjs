import {test} from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import {personalData,channels,handoff,radar,pendingReplies,threadsSnapshot} from '../tools/그록마케팅/인계자료.mjs';
import {daily,main} from '../tools/그록마케팅/업무분담.mjs';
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
  const r=radar(dir,day);
  assert.equal(r.result.해외영상.오늘새출처,1);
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
  assert.equal(active.length,1);
  assert.equal(active[0].명령[1],'--회사');
  assert.equal(schedule.때인가(active[0],[],Date.parse(day+'T12:20+09:00')).돌림,false);
  assert.equal(schedule.때인가(active[0],[],Date.parse(day+'T12:40+09:00')).돌림,true);
  assert.equal(jobs.find(x=>x.id==='뮤즈개인비서').돌리는곳.종류,'Codex 앱 예약');
})
