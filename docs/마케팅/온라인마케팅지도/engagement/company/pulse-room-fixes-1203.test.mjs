import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// 12-03 PULSE 고객 앱 깨진 곳 고침: 없는 크몽 상품 링크 대신 「나눈 말」의 결제 안내, 결제한 날부터 세는 받으실 날,
// 「더 알려 주실 것」 접기, 휴대폰 첫 화면의 「광고 의뢰하기」, 오늘 기준으로 세는 예시 날짜.
globalThis.location??=new URL('http://localhost/pulse-app/');
const appDir=new URL('./public/pulse-app/',import.meta.url);
const read=name=>readFileSync(new URL(name,appDir),'utf8');
const code=text=>text.split(/\r?\n/).filter(line=>!line.trimStart().startsWith('//')).join('\n');
const between=(text,from,to)=>{const a=text.indexOf(from),b=text.indexOf(to,a+from.length);assert.ok(a>=0&&b>a,`${from} … ${to}`);return text.slice(a,b);};

test('결제 카드와 끝맺음은 없는 크몽 상품으로 보내지 않고 「나눈 말」의 결제 안내로 잇는다',()=>{
  const views=read('film-views.mjs');
  assert.doesNotMatch(views,/KMONG_GIG|kmong\.com/,'404가 난 크몽 상품 주소가 없다');
  const cards=code(between(views,'function payCard(','function chosenCard('));
  assert.doesNotMatch(cards,/크몽/,'결제 카드 · 끝맺음 글에 크몽이 없다');
  assert.match(cards,/data-room-do="journal"/,'결제 안내를 남긴 뒤에는 「나눈 말」로 가는 단추');
  assert.match(cards,/안내대로 결제하실 때 접수 번호를 함께 적어 주세요/);
});

test('받으실 날은 서버처럼 결제한 날부터 세고, 보내기 전 날짜는 어림(쯤)으로만 말한다',()=>{
  const flow=read('request-flow.mjs');
  assert.doesNotMatch(code(flow),/자료가 다 모인 날부터|오늘 다 모이면/,'서버가 쓰지 않는 셈(자료가 다 모인 날)을 약속하지 않는다');
  assert.doesNotMatch(read('i18n/en.mjs'),/자료가 다 모인 날부터|오늘 다 모이면/,'옛 글의 번역 줄도 남지 않는다');
  assert.match(flow,/받으실 날은 결제한 날부터 \{days\}일이에요/);
  assert.match(flow,/오늘 보내시면 \{day\}쯤 받으실 수 있어요/);
  assert.match(read('room-view.mjs'),/결제한 날부터 \{days\}일/);
});

test('「더 알려 주실 것」 접기는 방 머리 「더 보기」 차림(.sx-more)과 이름이 겹치지 않는다',()=>{
  const flow=read('request-flow.mjs'),css=read('film.css');
  assert.match(flow,/<details class="sx-q-more" data-in>/);
  assert.doesNotMatch(flow,/<details class="sx-more"/);
  assert.match(css,/\.sx-q-more\[open\]\{display:flex;flex-direction:column;gap:12px\}/);
});

test('달력 머리는 보이는 다섯 주의 가운데 달을 쓴다(「11월 · 1월」처럼 건너뛰지 않는다)',()=>{
  assert.match(read('request-flow.mjs'),/const head=month\(first\+17\*DAY_MS\);/);
});

test('휴대폰 첫 화면: 처음 온 사람의 「광고 의뢰하기」 줄이 모델 띠 바로 아래(문 판 맨 위)에 선다',()=>{
  const css=read('film.css');
  assert.match(css,/@media \(max-width:820px\),\(max-aspect-ratio:1\/1\)\{\.sx-door-foot\{order:-1;[^}]*border-bottom:1px solid var\(--sx-rule\)\}\}/);
});

test('예시 프로젝트의 날짜는 늘 오늘 기준이다: 넷째 날이 어제, 받으실 날은 결제한 둘째 날부터 14일',async()=>{
  const demo=read('demo-film.mjs');
  assert.doesNotMatch(code(demo),/2026-11-\d\d/,'11월에 멈춘 날짜가 없다');
  const {DEMO_BRIEF}=await import('./public/pulse-app/demo-film.mjs');
  const want=new Date(Date.now()+9*3600000);want.setUTCHours(0,0,0,0);want.setUTCDate(want.getUTCDate()-3+14);
  const label=`${want.getUTCMonth()+1}월 ${want.getUTCDate()}일 (${'일월화수목금토'[want.getUTCDay()]})`;
  assert.deepEqual(DEMO_BRIEF.find(([key])=>key==='받고 싶은 날'),['받고 싶은 날',label]);
});
