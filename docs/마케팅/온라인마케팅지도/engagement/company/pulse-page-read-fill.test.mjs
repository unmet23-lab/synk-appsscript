// 초대 손님 상세페이지 읽기의 화면 쪽(12-18, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/초대손님_상세페이지읽기_설계_20261218.md 3절 · 4절).
// 읽은 결과로 답을 채우는 규칙(손님이 쓴 값은 덮지 않는다)과 첫 장 · 마무리 장 그림을 지킨다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

globalThis.location??=new URL('http://localhost/pulse-app/');
const {stepView}=await import('./public/pulse-app/request-flow.mjs');
const {STEPS,PAGE_STEP,ACTION_DEFAULT,applyPageRead,regroupAction,actionDefaultOf,emptyAnswers}=await import('./public/pulse-app/request-data.mjs');
const flow=readFileSync(new URL('./public/pulse-app/request-flow.mjs',import.meta.url),'utf8');
const backend=readFileSync(new URL('./public/pulse-app/request-backend.mjs',import.meta.url),'utf8');

const read=(over={})=>({at:'2026-12-18T00:00:00.000Z',url:'https://shop.example.com/p/wood',ok:true,name:'합성 우드 향수',short:'니치 향수',brand:'합성',price:'',description:'',
  feats:['우드 향','6시간 지속'],lines:[{t:'가까이 올수록 따뜻한 향',why:''},{t:'하루 끝까지 남는 잔향',why:''}],color:'',rec:{kind:'beauty',action:'buy'},images:[],logo:'',ai:false,...over});
const fresh=(over={})=>({...emptyAnswers(),...over});

test('빈 칸만 채운다: 이름 · 특징 · 한마디 · 종류 · 행동, 그리고 비어 있는 올릴 곳과 구성은 갈래 추천으로',()=>{
  const a=fresh();
  assert.equal(applyPageRead(a,read(),null),'product');
  assert.equal(a.name,'합성 우드 향수');assert.equal(a.facts,'우드 향\n6시간 지속');assert.equal(a.oneThing,'가까이 올수록 따뜻한 향');
  assert.equal(a.kind,'beauty');assert.equal(a.action,'buy');assert.deepEqual(a.channels,['shorts']);assert.equal(a.package,'s15');
});

test('손님이 쓴 값은 덮지 않고, 앞 읽기가 넣은 값 그대로인 칸만 다시 읽기로 바꾼다',()=>{
  const a=fresh();applyPageRead(a,read(),null);
  a.name='내가 고친 이름';
  applyPageRead(a,read({name:'둘째 이름',feats:['시더우드'],lines:[{t:'새 한마디'}]}),read());
  assert.equal(a.name,'내가 고친 이름');assert.equal(a.facts,'시더우드');assert.equal(a.oneThing,'새 한마디');
  const mine=fresh({oneThing:'손님 한마디',facts:'손님 사실'});applyPageRead(mine,read(),null);
  assert.equal(mine.oneThing,'손님 한마디');assert.equal(mine.facts,'손님 사실');
});

test('손님이 고른 구성은 종류가 바뀌어도 지우지 않고, 결제로 잠긴 구성은 채우지도 않는다(설계 검토 CA2)',()=>{
  const a=fresh();applyPageRead(a,read({rec:{kind:'food',action:'buy'}}),null);
  a.package='photo';
  applyPageRead(a,read({rec:{kind:'place',action:'visit'}}),read({rec:{kind:'food',action:'buy'}}));
  assert.equal(a.kind,'place');assert.equal(a.package,'photo','where 장이 갈래 밖 구성도 그대로 보여 준다');
  const locked=fresh();applyPageRead(locked,read(),null,{locked:true});assert.equal(locked.package,'');
});

test('마무리 장이 켜 둔 갈래 기본 행동은 손님 답이 아니다: 읽은 추천이 바꾸고, 갈래가 바뀌면 비운다(설계 검토 CA1 · A2)',()=>{
  assert.deepEqual(ACTION_DEFAULT,{product:'buy',place:'visit',app:'install',brand:'remember'});
  // 마무리 장을 먼저 본 뒤 첫 장으로 돌아와 읽기: 켜 둔 기본값(사러 가기)을 읽은 추천이 바꾼다.
  const a=fresh({kind:'food',action:actionDefaultOf('food')});
  applyPageRead(a,read({rec:{kind:'food',action:'visit'}}),null);assert.equal(a.action,'visit');
  // 손님이 고른 다른 행동은 둔다.
  const chose=fresh({kind:'food',action:'ask'});applyPageRead(chose,read({rec:{kind:'food',action:'buy'}}),null);assert.equal(chose.action,'ask');
  // 무엇을 장에서 갈래를 바꾸면, 앞 갈래 기본값 그대로인 행동만 비운다(마무리 장에서 새 갈래 기본값이 다시 켜진다).
  const moved=fresh({kind:'food',action:'buy'});moved.kind='app';regroupAction(moved,'food');assert.equal(moved.action,'');
  const kept=fresh({kind:'food',action:'ask'});kept.kind='app';regroupAction(kept,'food');assert.equal(kept.action,'ask');
  const same=fresh({kind:'food',action:'buy'});same.kind='beauty';regroupAction(same,'food');assert.equal(same.action,'buy','같은 갈래 안에서는 그대로');
  // 읽기가 종류를 바꾸고 새 추천 행동이 없으면, 앞 갈래 기본값은 비운다.
  const read2=fresh();applyPageRead(read2,read({rec:{kind:'food',action:''}}),null);read2.action=actionDefaultOf('food');
  applyPageRead(read2,read({rec:{kind:'app',action:''}}),read({rec:{kind:'food',action:''}}));assert.equal(read2.kind,'app');assert.equal(read2.action,'');
  // 무엇을 장의 두 자리가 갈래를 바꿀 때 regroupAction을 부른다.
  assert.match(flow,/group\(el\)\{[\s\S]*?const before=a\.kind;[^\n]*regroupAction\(a,before\)/);
  assert.match(flow,/kind\(el\)\{const before=a\.kind;a\.kind=el\.dataset\.id;regroupAction\(a,before\)/);
  assert.match(flow,/if\(s\.id==='more'&&!a\.action\)\{const def=ACTION_DEFAULT\[/);
});

test('첫 장은 서버가 읽기를 알고 의뢰서가 아직 없거나 쓰는 중일 때만 선다(설계 검토 CA3 · A1)',()=>{
  assert.match(backend,/canRead\(\)\{const live=project\(\)\?\.studio\?\.request;return features\(\)\?\.requestRead===true&&\(!live\|\|live\.status==='writing'\);\}/);
  assert.match(flow,/steps=\[\.\.\.\(backend\.canRead\?\.\(\)\?\[PAGE_STEP\]:\[\]\),\.\.\.STEPS\]/);
  assert.equal(STEPS.some(step=>step.id==='page'),false,'공개 새 의뢰서와 옛 방 의뢰서 단계는 그대로');
});

test('첫 장: 주소 칸, 읽는 중 세 단계와 멈추기, 읽어 온 것은 갈래의 어느 사진 칸이든 쪽 사진만 보인다',()=>{
  const view=(a,ctx)=>stepView('page',fresh(a),PAGE_STEP,0,8,ctx);
  const ask=view({},{read:{phase:'ask'}});assert.ok(ask.includes('data-bind="pageUrl"'));assert.ok(ask.includes('상세페이지 주소가 있으면 먼저 넣어 주세요'));
  const busy=view({},{read:{phase:'reading',url:'https://shop.example.com/p/wood',at:1}});
  assert.ok(busy.includes('data-read-steps'));assert.ok(busy.includes('data-do="readstop"'));assert.equal((busy.match(/<li class="is-done"/g)||[]).length,1);
  const shot={id:'a',source:'page',preview:'blob:a'},mine={id:'b',preview:'blob:b'},logo={id:'c',source:'page',preview:'blob:c'};
  const done=view({kind:'place',name:'합성 카페',slots:{space:{files:[shot,mine]},logo:{files:[logo]}}},{read:{phase:'done',result:read({rec:{kind:'place'}})}});
  assert.ok(done.includes('src="blob:a"'));assert.ok(done.includes('src="blob:c"'));assert.equal(done.includes('blob:b'),false,'손님이 올린 사진은 읽어 온 것에 넣지 않는다');
  assert.ok(done.indexOf('blob:a')<done.indexOf('blob:c'),'사진 먼저, 로고 나중');assert.ok(done.includes('data-do="readagain"'));
  const failed=view({pageUrl:'https://shop.example.com/p/none'},{read:{phase:'failed',reason:'blocked'}});assert.ok(failed.includes('data-read-fail'));
});

test('읽기가 실패하거나 멈추면 앞서 읽은 주소와 「읽어 온 것」으로 돌아간다(설계 검토 CA5 · A3). 다시 열 때 세 칸이 모두 비었으면 한 번 더 채운다(CA8)',()=>{
  const from=flow.indexOf('async function startPageRead('),body=flow.slice(from,flow.indexOf('\n  }\n',from));
  assert.match(body,/const back=message=>\{if\(r\.result\?\.ok\)\{a\.pageUrl=r\.result\.url\|\|a\.pageUrl;done\(\{phase:'done'/);
  assert.match(body,/if\(r\.stopped\)\{back\(''\)/);
  assert.match(body,/if\(r\.result\?\.ok\)\{back\(t\('새 주소는 읽지 못해서 앞서 읽은 내용을 그대로 뒀어요\.'\)\);return;\}/);
  assert.match(flow,/if\(firstRead&&backend\.canRead\?\.\(\)&&!a\.name&&!a\.facts&&!a\.oneThing\)\{const moved=applyPageRead\(a,firstRead,null/);
});

test('마무리 장 맨 위의 세 칸: 읽은 한마디 칩, 행동 단추, 추천대로와 직접 고를 때 모두',()=>{
  const more=STEPS.find(step=>step.id==='more');
  const html=stepView('more',fresh({kind:'beauty',package:'s15',action:'buy',oneThing:'가까이 올수록 따뜻한 향'}),more,5,8,{readLines:['가까이 올수록 따뜻한 향','하루 끝까지 남는 잔향']});
  assert.ok(html.includes('data-bind="oneThing"'));assert.ok(html.includes('data-bind="facts"'));assert.ok(html.includes('data-do="action"'));
  assert.equal((html.match(/data-do="coreline"/g)||[]).length,2);
  assert.ok(html.indexOf('data-bind="oneThing"')<html.indexOf('data-bind="screenText"')||!html.includes('data-bind="screenText"'));
  const custom=stepView('more',fresh({kind:'beauty',package:'s15',finish:'custom',action:'buy'}),more,5,8,{});
  assert.ok(custom.includes('data-bind="oneThing"')&&custom.includes('data-bind="facts"'));
  // 미리 채운 느낌 비우기 단추는 느낌(win)이 있을 때만(설계 검토 A6).
  assert.equal(html.includes('data-do="clearfit"'),false);
  assert.ok(stepView('more',fresh({kind:'beauty',package:'s15',win:'story',oneThing:'x'}),more,5,8,{}).includes('data-do="clearfit"'));
});

test('확인 장은 채워진 핵심 세 칸을 보낸다: 읽기가 미리 채운 값도 손님이 보내기 전에 본다',()=>{
  const review=STEPS.find(step=>step.id==='review');
  const html=stepView('review',fresh({name:'합성 탄산수',kind:'food',package:'s15',channels:['shorts'],oneThing:'달지 않아서 매일 마셔요',facts:'설탕 0g',action:'buy',contactName:'김합성',email:'buyer@pulse-synthetic.test'}),review,7,8,{});
  for(const key of ['남길 것','믿게 할 사실','보고 나서'])assert.ok(html.includes(key),key);
  assert.ok(html.indexOf('남길 것')<html.indexOf('믿게 할 사실')&&html.indexOf('믿게 할 사실')<html.indexOf('보고 나서'));
  const bare=stepView('review',fresh({name:'합성 탄산수',kind:'food',package:'s15',channels:['shorts']}),review,7,8,{});
  assert.equal(bare.includes('믿게 할 사실'),false);
});
