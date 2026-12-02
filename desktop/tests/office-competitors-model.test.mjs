import test from 'node:test';
import assert from 'node:assert/strict';
import {line, headline, statusText, changeSentence, particle, places, count, won} from '../src/office-competitors-model.mjs';

const list={
  weekly:{on:true,day:1,hour:9},own:{name:'우리 가게',pages:[]},
  rivals:[{id:'r1',name:'두루상점',pages:[{id:'p1',label:'그래놀라 500g'}]},
    {id:'r2',name:'온결상점',pages:[{id:'p2',label:'상품'}]},
    {id:'r3',name:'한뼘상점',pages:[{id:'p3',label:'공지'}]}]
};
const readAt=new Date(2026,10,30,9,2).toISOString();
const base={list,departmentName:'마케팅부',provider:'codex',state:{}};
const read={counted:true,readAt,pages:list.rivals.map(r=>({owner:r.id,page:r.pages[0].id,status:'ok',baseline:'prev'})),changes:[]};
const free={owner:'r1',page:'p1',field:'shipping.freeOver',was:50_000,now:30_000};
const price={owner:'r2',page:'p2',field:'price',was:12_900,now:11_900};
const posts={owner:'r3',page:'p3',field:'posts',count:2};
const runLine=(v,text,when)=>assert.deepEqual(line({...base,...v}),{text,when});
const runHead=(v,one,two)=>assert.deepEqual(headline({...base,...v}),[one,two]);

test('시작 전, 첫 읽기 중, 줄 대기, 첫 결과와 변경 없는 결과를 사무실 문장으로 보여 준다',()=>{
  runLine({},'경쟁 가게 주소를 넣으면 매주 다시 읽고 바뀐 것만 알려 드립니다','시작');
  runHead({},'경쟁 가게의 주소를 넣어 주세요.','값, 배송 조건, 새 글 제목을 매주 다시 읽고 바뀐 것만 알려 드립니다.');
  const running={task:{status:'running'},progress:{index:3,total:7}};
  runLine(running,'세 곳을 읽고 있습니다','읽는 중 3/7');
  runHead(running,'마케팅부가 세 곳을 처음 읽고 있습니다.','오른쪽에서 어느 페이지까지 읽었는지 보입니다.');
  runLine({task:{status:'queued'}},'자리가 비면 읽습니다','기다림');
  const first={list:{...list,weekly:{...list.weekly,on:false}},read:{...read,pages:[{status:'ok',baseline:null}]}};
  runLine(first,'처음 읽었습니다. 다음부터 바뀐 것만 알려 드립니다','월 09:02 읽음');
  runHead(first,'세 곳의 지금 값을 적어 두었습니다.','매주 읽기를 켜면 다음 주부터 바뀐 것만 알려 드립니다.');
  runHead({...first,list:{...first.list,own:{pages:[{id:'o1'}]}}},
    '세 곳과 우리 가게의 지금 값을 적어 두었습니다.','매주 읽기를 켜면 다음 주부터 바뀐 것만 알려 드립니다.');
  runHead({...running,read},'마케팅부가 세 곳을 다시 읽고 있습니다.','오른쪽에서 어느 페이지까지 읽었는지 보입니다.');
  runLine({read:{...read,pages:read.pages.slice(0,1)}},'읽은 페이지에서 바뀐 값을 찾지 못했습니다','월 09:02 읽음');
  runLine({read},'세 곳 모두 지난번과 같습니다','월 09:02 읽음');
  runHead({read},'세 곳 모두 지난번과 같습니다.','다음 읽기는 월요일 09:00입니다.');
});

test('바뀜이 하나, 둘, 셋일 때 자기 가게의 현재 값과 변경된 순서를 맞춘다',()=>{
  const own={owner:'own',status:'ok',fields:{shipping:{freeOver:50_000}}};
  const changed=changes=>({read:{...read,changes,pages:[...read.pages,own]}});
  runLine(changed([free]),'두루상점이 무료 배송 기준을 낮췄습니다','월 09:02 읽음');
  runHead(changed([free]),'두루상점이 무료 배송 기준을 낮췄습니다.','우리 가게는 5만 원 이상 무료입니다. 대응을 마케팅부에 맡길 수 있습니다.');
  runHead(changed([free,posts]),'두루상점이 무료 배송 기준을 낮췄습니다.','한뼘상점에 새 글이 둘 올라왔습니다.');
  runLine(changed([free,price,posts]),'바뀐 것이 셋입니다. 두루상점 배송, 온결상점 값, 한뼘상점 새 글','월 09:02 읽음');
});

test('스케줄러가 주는 실제 이유로 주간·5시간 몫, 로그인, 프록시, 모르는 구독, 30분 재시도를 가른다',()=>{
  const thursday=+new Date(2026,11,3,9);
  const deferred=(reason,extra={})=>({state:{weekly:{state:'deferred',reason,...extra}}});
  const weekly=deferred('LOW_WEEKLY',{percent:12,until:thursday});
  runLine(weekly,'구독이 12% 남아 이번 주 읽기를 미뤘습니다','목 09:00 다시');
  runHead(weekly,'이번 주 읽기를 미뤘습니다.','구독이 12% 남았습니다. 목요일 09:00에 다시 차면 읽습니다.');
  const session=deferred('LOW_SESSION',{percent:15,until:+new Date(2026,11,3,14,20)});
  runLine(session,'구독의 5시간 몫이 15% 남아 미뤘습니다','목 14:20 다시');
  runHead(session,'이번 주 읽기를 미뤘습니다.','14:20에 다시 봅니다.');
  runHead(deferred('LIMIT',{until:thursday}),'이번 주 읽기를 미뤘습니다.','목요일 09:00에 다시 차면 읽습니다.');
  for(const view of [deferred('FEATURE_EXTRA_USAGE',{until:null}),
    {read:{...read,reason:'FEATURE_EXTRA_USAGE',trigger:'manual',counted:false}},
    {read:{...read,reason:'FEATURE_EXTRA_USAGE',trigger:'manual',counted:true}}]){
    runLine(view,'Claude 설정에서 추가 사용량을 끄면 읽을 수 있습니다','지금 읽기');
    runHead(view,'Claude의 추가 사용량이 켜져 있어 읽기를 멈췄습니다.','Claude 설정에서 추가 사용량을 끈 뒤 지금 읽기를 눌러 주세요.');
  }
  runLine(deferred('UNKNOWN'),'구독 남은 양을 몰라 미뤘습니다','');
  runLine(deferred('LOGIN'),'Codex에 로그인하면 읽습니다','');
  runLine({...deferred('NO_CLI'),provider:'claude'},'Claude Code에 로그인하면 읽습니다','');
  runLine(deferred('PROXY'),'이 PC는 프록시를 거쳐 인터넷에 나가 읽지 못합니다','');
  runLine(deferred('FEATURE_FENCE',{until:thursday}),'직원의 실행 설정을 확인할 수 없어 읽기를 미뤘습니다','목 09:00 다시');
  runHead(deferred('FEATURE_FENCE',{until:thursday}),'이번 주 읽기를 미뤘습니다.','안전하게 실행할 수 있는지 30분 뒤에 다시 확인합니다.');
  for(const reason of ['UNREAD','RESTART','NATIVE','PROVIDER','FEATURE_AI','FEATURE_TIMEOUT']){
    runLine(deferred(reason,{until:thursday}),'이번에는 페이지를 읽지 못했습니다','30분 뒤 다시');
  }
});

test('중단된 읽기도 집계한 변경 건수와 다음 행동을 함께 보여 준다',()=>{
  const prefix='읽은 페이지에서 바뀐 항목 2개를 확인했습니다. ';
  for(const [reason,text,title,action,when] of [
    ['LIMIT','구독 한도에 닿아 읽기를 멈췄습니다','구독 한도에 닿아 읽기를 멈췄습니다.','구독이 다시 차면 읽을 수 있습니다.',''],
    ['LOGIN','Codex에 로그인하면 읽습니다','Codex에 로그인하면 읽습니다.','로그인한 뒤 지금 읽기를 눌러 주세요.',''],
    ['FEATURE_EXTRA_USAGE','Claude 설정에서 추가 사용량을 끄면 읽을 수 있습니다','Claude의 추가 사용량이 켜져 있어 읽기를 멈췄습니다.',
      'Claude 설정에서 추가 사용량을 끈 뒤 지금 읽기를 눌러 주세요.','지금 읽기']
  ]){
    const stopped={...read,reason,changes:[free,price]};
    runLine({read:stopped},prefix+text,when);
    runHead({read:stopped},prefix+title,action);
    runLine({read:{...stopped,counted:false}},text,when);
  }
  const stopped={...read,reason:'LIMIT',changes:[free,price]};
  const weekly={state:'deferred',reason:'LIMIT',slot:Date.parse(readAt)-1};
  runLine({read:stopped,state:{weekly}},prefix+'이번 주 구독을 다 써서 읽기를 미뤘습니다','');
  runHead({read:stopped,state:{weekly}},prefix+'이번 주 읽기를 미뤘습니다.','구독이 다시 차면 읽습니다.');
  // A later reservation must not reuse the change count from a previous week's stop.
  runLine({read:stopped,state:{weekly:{...weekly,slot:Date.parse(readAt)+1}}},'이번 주 구독을 다 써서 읽기를 미뤘습니다','');
  runLine({read:{...stopped,reason:'LOGIN'},state:{weekly}},'이번 주 구독을 다 써서 읽기를 미뤘습니다','');
});

test('못 읽은 결과, 세 번 실패, 저장 실패, 깨진 목록을 같은 값이라고 표시하지 않는다',()=>{
  const missed={read:{...read,trigger:'weekly',retryPlanned:true,counted:false,pages:[{status:'timeout'}]}};
  runLine(missed,'이번에는 페이지를 읽지 못했습니다','30분 뒤 다시');
  runHead(missed,'이번에는 페이지를 읽지 못했습니다.','30분 뒤에 다시 읽습니다.');
  const manual={...missed,read:{...missed.read,trigger:'manual',retryPlanned:false}};
  runLine(manual,'이번에는 페이지를 읽지 못했습니다','지금 읽기');
  runHead(manual,'이번에는 페이지를 읽지 못했습니다.','지금 읽기를 눌러 다시 읽을 수 있습니다.');
  runLine({...missed,list:{...list,weekly:{on:false}}},'이번에는 페이지를 읽지 못했습니다','지금 읽기');
  const failed=reason=>({state:{weekly:{state:'failed',reason,tries:3}}});
  runLine(failed('UNREAD'),'이번 주에는 읽지 못했습니다','지금 읽기');
  runHead(failed('UNREAD'),'이번 주에는 읽지 못했습니다.','세 번 읽어 보았지만 페이지가 열리지 않았습니다. 지금 읽기로 다시 할 수 있습니다.');
  for(const reason of ['BROKEN','CANCELLED'])runLine(failed(reason),'이번 주에는 읽지 못했습니다','지금 읽기');
  for(const reason of ['STORAGE','STORAGE_FULL'])runLine(failed(reason),'결과를 저장하지 못했습니다','지금 읽기');
  runLine(failed('WRITE'),'결과를 저장하지 못했습니다','지금 읽기');
  runLine({broken:true},'목록 파일을 읽지 못했습니다','');
  runLine({read:{...read,pages:[{status:'robots'}]}},'등록한 페이지를 읽지 못했습니다','월 09:02 읽음');
});

test('읽지 못한 페이지별 사유와 금액, 받침, 수량을 정확히 표기한다',()=>{
  const reasons={login:'로그인이 필요해 읽지 않았습니다',blocked:'이 사이트가 자동 읽기를 막았습니다',
    robots:'이 사이트가 자동 읽기를 허락하지 않은 페이지입니다',script_only:'화면을 그리는 데 스크립트가 필요한 페이지라 읽지 못했습니다',
    list_page:'상품이 여럿인 페이지입니다. 상품 하나의 페이지 주소를 넣어 주세요',too_big:'페이지가 너무 크거나 웹 페이지가 아닙니다',
    not_html:'페이지가 너무 크거나 웹 페이지가 아닙니다',proxy:'이 PC는 프록시를 거쳐 인터넷에 나가 읽지 못합니다',
    timeout:'15초 안에 열리지 않았습니다',error:'페이지를 열지 못했습니다',no_answer:'홍보부 직원이 이 페이지에서 값을 찾지 못했습니다'};
  for(const [code,text] of Object.entries(reasons))assert.equal(statusText(code,'홍보부'),text);
  assert.equal(statusText('ok'),'');
  for(const [n,text] of [[3000,'3,000원'],[30000,'3만 원'],[29000,'29,000원'],[0,'0원']])assert.equal(won(n),text);
  for(const [w,p] of [['두루상점','이'],['마케팅부','가'],['가게3','이'],['가게2','가']])assert.equal(particle(w,'이','가'),w+p);
  assert.equal(particle('두루상점','은','는'),'두루상점은');assert.equal(particle('두루','은','는'),'두루는');
  assert.deepEqual([places(1),places(2),places(3),places(4),count(2)],['한 곳','두 곳','세 곳','네 곳','둘']);
});

test('가격, 배송비, 무료 기준과 새 글의 결과 문장을 사람이 붙인 이름과 읽은 값으로 만든다',()=>{
  const sentence=(c)=>changeSentence(c,list);
  assert.equal(sentence({...price,owner:'r1',page:'p1'}),'두루상점이 그래놀라 500g 값을 12,900원에서 11,900원으로 내렸습니다.');
  assert.equal(sentence({...price,now:13_900}),'온결상점이 상품 값을 12,900원에서 13,900원으로 올렸습니다.');
  assert.equal(sentence(free),'두루상점이 무료 배송 기준을 5만 원에서 3만 원으로 낮췄습니다.');
  assert.equal(sentence({...free,now:60_000}),'두루상점이 무료 배송 기준을 5만 원에서 6만 원으로 높였습니다.');
  assert.equal(sentence({...free,now:0}),'두루상점이 모든 주문을 무료로 보내기 시작했습니다.');
  assert.equal(sentence({...free,field:'shipping.fee',was:3000,now:2500}),'두루상점이 배송비를 3,000원에서 2,500원으로 내렸습니다.');
  assert.equal(sentence(posts),'한뼘상점에 새 글이 둘 올라왔습니다.');
});
