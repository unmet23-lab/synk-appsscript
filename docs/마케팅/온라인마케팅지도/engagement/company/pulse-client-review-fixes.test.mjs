import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {welcome,projectView,PULSE_INQUIRY_URL} from './public/pulse-app/views.mjs';
import {createDemoSession} from './public/pulse-app/demo.mjs';
import {CASTING_MODELS} from './public/pulse-app/casting-catalog.mjs';
import {castingView} from './public/pulse-app/casting-view.mjs';
import {PACKAGES,price} from './public/pulse-app/request-data.mjs';

// Fixes from the 2026-11-02 client review of the live client room and casting book: a real
// inquiry path for people without a project, a confirmed scene that cannot be confirmed
// again, storyboard images that are never cropped, and a saved notice that never covers
// the button or player a person is using.
globalThis.location=new URL('http://localhost/pulse-app/');
const appDir=new URL('./public/pulse-app/',import.meta.url);
const INQUIRY=`<a class="sx-link" href="${PULSE_INQUIRY_URL}" target="_blank" rel="noopener noreferrer">영상 제작 문의하기 <span aria-hidden="true">↗</span><span class="sr-only"> (새 탭)</span></a>`;
function setup(){const values=new Map();let tick=0;return createDemoSession({storage:{getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)},clock:()=>new Date(Date.UTC(2026,10,2,1,0,tick++)).toISOString()});}
const project=demo=>demo.snapshot().project;
const post=(demo,path,body)=>demo.request(path,{body:{...body,revision:project(demo).revision}});
const studio=(demo,body)=>post(demo,'/pulse/api/studio',body);
const action=(demo,body)=>post(demo,'/pulse/api/action',body);
const view=(demo,tab,extra={})=>projectView({mode:'customer',tab,project:project(demo),demo:true,demoPersistent:true,demoGuide:demo.guide(),...extra});
async function throughScenes(demo){
  await studio(demo,{action:'save_preferences',preferences:{...project(demo).studio.preferences,mood:'따뜻한'}});
  await studio(demo,{action:'confirm_strategy',strategyRevision:project(demo).studio.strategy.revision});
  const concept=project(demo).studio.concepts[0];await studio(demo,{action:'select_concept',conceptId:concept.id,conceptRevision:concept.revision,text:''});
  for(const scene of project(demo).studio.scenes)await studio(demo,{action:'review_scene',sceneId:scene.id,sceneRevision:scene.revision,status:'confirmed',text:''});
}

// 11-04 소개글(유호님 「원고대로 올려」 · 원고 docs/마케팅/PULSE_소개글_20261103/README.md): 처음 들어온 사람의 첫 화면에 원고의 말을 해요체로 둔다. 작업 중인 손님의 현황판에는 넣지 않는다.
// 11-05 첫 줄 판(유호님 「좋아 훌륭해」 · 「52에 같이」, 결정 표 「PULSE 첫 화면 제목」): 제목 · 소개 줄 · 만드는 사람 경력 문장 · 쪽 제목 · manifest를 새 말로. 「모든 컷 먼저」는 진행 설명 칸이 맡는다.
// <b>는 줄 안의 굵은 낱말(이력 줄의 작품 이름), sx-nw는 줄 끝에서 갈라지지 않게 묶은 낱말이라 글을 끊지 않는다.
const words=html=>html.replace(/<span class="sx-nw">([^<]*)<\/span>/g,'$1').replace(/<\/?b>/g,'').replace(/<[^>]+>/g,' ').replace(/[\s\u00A0]+/g,' ');
test('the entry page introduces PULSE in the approved words and keeps the invite door and the demo',()=>{
  const html=welcome({publicCustom:true}),text=words(html);
  for(const line of [
    // 끝 쪽 제목은 12-23부터 손님이 얻는 것을 말한다(경력은 바로 앞 「만드는 사람」 쪽에서만 말한다). 11-24 시안 A로 1쪽이 문 판(「내 광고 방」)이 되어
    // 1쪽에만 있던 공개 이력 소개 줄은 내렸다 — 같은 이력은 「만드는 사람」 쪽의 이력 줄에 있다.
    '우리 상품은 어떻게 나올지 초안부터 먼저 살펴보세요',
    '내 광고 방','의뢰서에 적은 메일만 넣으면 열려요. 가입도 비밀번호도 없어요.',
    // 12-16 모델과 마스코트를 앞세우지 않고 맡길 수 있는 일을 앞에 둔다: 2쪽은 맡길 수 있는 일 넷이고, 모델은 그 아래 작은 얼굴 한 줄과 캐스팅북 링크뿐이다.
    // 5쪽 둘째 약속은 「출연자는 제품에 맞게」다. 출연진을 늘어놓던 소개 줄은 12-23에 index.html 설명에서도 내렸다(아래에서 따로 본다).
    '필요한 일만 골라 맡겨요','15초 광고부터 브랜드 전속 모델 제작, 납품 뒤 판매 추적까지 가게 상황에 맞춰 이어 갈 수 있어요.',
    '광고 영상과 제품 사진','전속 모델과 마스코트 제작',
    '우리 브랜드 전용 AI 모델과 가게 마스코트를 새로 만들어요. 내 광고 방에 보관해 두고 다음 편에도 그대로 이어 쓸 수 있어요.','맞춤 전속 제작으로 의뢰하기',
    '판매 추적과 후속 마케팅','내 가게 60초 광고 진단','무료로 60초 진단하기','제품과 결이 맞는다면 준비된 AI 모델과 캐릭터로도 만들 수 있어요.',
    '출연자는 제품에 맞게','제품과 결이 맞는 모델이나 캐릭터를 추천받거나, 브랜드 전용 모델과 마스코트를 새로 만들어요. 내 광고 방에 보관해 두고 다음 편도 같은 모델로 이어 갈 수 있어요.',
    // 장면 이미지 단서 — 장면 이미지를 말할 때는 함께 둔다.
    '장면 이미지는 그 컷의 첫 화면이라 움직이는 동안 작은 부분은 달라질 수 있고, 제품과 로고, 글자는 합성이라 달라지지 않아요.',
    // 「영상 전에 세 번 확인해요」의 세 가지: 원고의 한 문장을 시사실 판에서는 그 말 그대로 세 줄로 놓는다(유호님이 A를 고르실 때 보신 짜임).
    '영상 전에 세 번 확인해요','1/3 방향과 모델 고르기','2/3 광고가 남길 한 문장과 글 콘티','3/3 컷마다 장면 이미지',
    '다음 편도 같은 모델과 같은 자막 규격으로 이어요.',
    '맡기신 뒤에는 한 방에서 시안을 보고 의견을 남기고, 최종 파일까지 받아요.',
    // 만드는 사람
    '현장 10년의 눈으로 AI 모델의 연기를 연출해요',
    'AI 광고가 어색해지는 곳은 대개 표정과 호흡, 말이 끝나는 타이밍이에요. SYNK PULSE는 엔터테인먼트와 제작사에서 10년 일한 대표 유호가 연출해요.',
    // 11-07 서울로 당선 줄(synk.im/pulse 「만드는 사람」 맨 앞과 같은 말 — 11-10 앱에도).
    '2026 한국지속가능발전학회 제1회 유스업(Youth UP!) SDGs 공모전 숏츠 부문 대상 「잠깐」','2026 CTS 국제 AI 단편영화 제작지원사업 최종 선정 「문 밖에 서서」',
    '2026 서울로미디어캔버스 단편 애니메이션 공모 당선 「다리가 기억하는 것」(2026년 12월~2027년 2월 서울로미디어캔버스 전시)',
    '넷플릭스 공개 「보라! 데보라」 1화 오프닝 시퀀스 출연','tvN 「코미디빅리그」 코너 출연','웹드라마 「알바왕 98과 99사이」 주연(페이스북 조회수 1,000만 회)','부활 「너의 모습」 뮤직비디오 주연',
    // 고지
    '무료로 먼저 보고, 마음에 들 때만 맡기면 돼요.',
    '영상 속 사람과 목소리는 모두 AI로 만들어요. 실존 인물을 닮게 만드는 요청은 받지 않아요.',
    // 12-15 완성 작품 쪽 머리: 공모전 수상작(「잠깐」 · 「다리가 기억하는 것」)과 저희 아이돌의 최근 영상(12-16부터 RIVET EP.01과 세로 「시스루」)을 말한다.
    '완성 작품','공모전 수상작과 저희 버추얼 아이돌의 최근 영상이에요. 누르면 소리와 함께 크게 볼 수 있어요.',
  ])assert.ok(text.includes(line),line);
  // 이력 차례: 12-11 한국지속가능발전학회 대상과 CTS 최종 선정이 맨 앞, 그다음 서울로 당선.
  assert.match(html,/<ul class="sx-maker-credits"><li class="sx-small" data-in>2026 한국지속가능발전학회 제1회 <span class="sx-nw">유스업\(Youth<\/span> <span class="sx-nw">UP!\)<\/span> SDGs 공모전 숏츠 부문 대상/);
  assert.equal(CASTING_MODELS.length,17,'카탈로그는 예전 방을 읽으려고 M03 유호와 아이돌 · 솔로(퇴역 포함) 16명, 17명을 둔다(12-09 옛 스톡모델 12명 삭제 — 화면에는 활성 16종만 내놓는다)');
  // 12-08 3축 개편 · 12-15 2팀 + 솔로 2인: 소개글은 인원수 대신 버추얼 아이돌 2팀 · 전속 솔로 모델 2인 · 오리지널 캐릭터 6종 · 브랜드 맞춤 전속 제작을 말한다. 옛 「AI 모델 29명」 · 「4팀」 줄과 더보기 단추는 어디에도 없다.
  // 12-16부터는 첫 화면에 출연진 명단 줄도 두지 않는다.
  assert.doesNotMatch(text,/AI 모델 29명|광고에 나올 모델|아이돌 4팀|다른 팀 더보기|추가 팀 접기|광고에 나올 출연진|대표 여자 1팀 RIVET, 남자 1팀 NOCTIN|버추얼 아이돌 2팀과 전속 솔로 모델 2인/);
  // 쓰지 않기로 한 말(원고 1절): 도구 이름, 최상급, 납기 · 부가세 · 세금계산서 약속, 실제 촬영을 고른다는 말, 같은 얼굴 보증, 옛 머리말.
  assert.doesNotMatch(text,/실제 촬영|실사 촬영|납기|부가세|세금계산서|같은 얼굴|무제한|최고|최초|유일|1위|솔서리|Seedance|Sora|Veo|Omni|Gemini|GPT|Suno|Higgsfield|힉스필드|시댄스|CLIENT ROOM|함께 완성해요/i);
  // 11-05: 옛 제목은 첫 화면에서 내렸고(목록 자리의 설명 줄로만 남는다), 경력은 「배우」만이 아니라 엔터테인먼트·광고 업계 10년이다. 「실사」 · 「자연스러운 ○○ 제작」 꼴은 쓰지 않는다.
  assert.doesNotMatch(text,/모든 컷을 먼저 보여 드리는|배우로 활동한|실사|자연스러운 [가-힣]+ 제작/);
  // 11-05 유호님 「의뢰서로만 옮기기」(결정 표 「PULSE 첫 화면 값 줄」): 첫 화면에는 값을 두지 않는다. 값은 의뢰서의 길이 · 구성 칸에 정가의 「부터」로 그대로 있다.
  assert.doesNotMatch(text,/만원/);assert.doesNotMatch(html,/sx-prices/);
  assert.deepEqual(['s15','s30','corp'].map(id=>price(PACKAGES.find(item=>item.id===id).price)),['29만원','59만원','250만원']);
  // 다국어 판 2: 「부터」는 번역 틀을 지난다(한국어 화면은 그대로 「29만원부터」).
  assert.ok(readFileSync(new URL('request-flow.mjs',appDir),'utf8').includes("${esc(t('{price}부터',{price:price(item.price)}))}"));
  // 초대 문과 체험은 그대로다.
  // 판 4 · 11-24 시안 A: 1쪽 문 판의 다시 열기 칸은 메일 코드 칸(처음부터 보이고, 서버가 꺼 두면 앱이 숨긴다)과 링크 칸 둘이다.
  assert.match(html,/<div class="sx-invite" data-entry-invite>[\s\S]*<form class="sx-invite-form sx-invite-mail" data-form="mail-open" data-entry-mail data-step="email" data-checking novalidate>[\s\S]*<form class="sx-invite-form" id="door-invite" data-form="invite" hidden>[\s\S]*name="invite"[\s\S]*<\/form>/);
  assert.equal(html.split('href="?demo=film"').length,3,'머리의 예시 링크와 맡긴 뒤 줄');
  // 「이 기기에서 다시 확인」은 입장 칸 안에 둔다 — 첫 화면이 길어 맨 아래에 두면 누른 뒤 알림이 화면 밖에 난다.
  assert.match(html,/<div class="sx-invite"[^>]*>[\s\S]*?data-action="retry"[\s\S]*?<\/div>/);
  assert.equal(html.split('data-action="retry"').length,2);
  // 알림은 어느 길로 왔든(연결 다시 확인 · 초대 링크 실패 · 프로젝트 접근이 끊김) 다시 그리는 한 곳에서 보인다.
  const app=readFileSync(new URL('app.mjs',appDir),'utf8');
  assert.ok(app.includes("welcome(s);}if(s.project||!s.entryError)shownEntryError=null;else if(s.entryError!==shownEntryError){shownEntryError=s.entryError;main.querySelector('.sx-invite-alert')?.scrollIntoView?.({block:'nearest'});}"));
  assert.equal(app.split('.sx-invite-alert').length,2,'one place');
  assert.ok(html.includes('href="https://synk.im/pulse/casting/" target="_blank" rel="noopener noreferrer"'));
  const index=readFileSync(new URL('./public/pulse-app/index.html',import.meta.url),'utf8');
  // 12-23 창 제목 · 링크 카드 · 앱 소개도 첫 화면과 같은 말이다. 경력 제목은 이 자리들에 남지 않는다.
  const TITLE='SYNK PULSE | 상세페이지 주소만 넣으면 15초 광고 초안이 나와요',ABOUT='모델과 장면, 한마디까지 채운 초안을 무료로 확인해요. 맡기신 뒤에는 전용 방에서 시안을 보고 완성본 파일까지 받아요.';
  assert.ok(index.includes(`<title>${TITLE}</title>`));
  for(const tag of [`<meta property="og:title" content="${TITLE}">`,`<meta name="twitter:title" content="${TITLE}">`,`<meta property="og:description" content="${ABOUT}">`,`<meta name="twitter:description" content="${ABOUT}">`])assert.ok(index.includes(tag),tag);
  assert.doesNotMatch(text+index+app,/그 눈으로 AI 모델을/);
  // 카드 그림은 앱 안의 1200×630 JPG이고, 정적 파일 표에 없으면 메신저가 그림 없이 보여 준다.
  const card=/<meta property="og:image" content="https:\/\/workspace\.synk\.im\/pulse-app\/(assets\/og\/[\w-]+\.jpg)">/.exec(index)?.[1];assert.ok(card);
  assert.ok(index.includes(`<meta name="twitter:image" content="https://workspace.synk.im/pulse-app/${card}">`));
  const jpg=readFileSync(new URL('./public/pulse-app/'+card,import.meta.url)),frame=jpg.indexOf(Buffer.from([255,192]));assert.equal(jpg.subarray(0,3).toString('hex'),'ffd8ff');assert.ok(frame>0&&jpg.length<300_000);
  assert.deepEqual([jpg.readUInt16BE(frame+7),jpg.readUInt16BE(frame+5)],[1200,630]);
  assert.ok(readFileSync(new URL('./server.mjs',import.meta.url),'utf8').includes(`files['/pulse-app/${card}']=['public/pulse-app/${card}','image/jpeg'];`));
  assert.equal(JSON.parse(readFileSync(new URL('./public/pulse-app/manifest.webmanifest',import.meta.url),'utf8')).description,'15초 광고 초안부터 진행 시안, 완성본 파일까지 편하게 확인해요.');
  // 옛 제목(11-05 판)은 손님이 보는 어느 자리에도 남지 않는다.
  assert.doesNotMatch(text+index+app,/연기를 가르칩니다/);
  assert.ok(index.includes(`<meta name="description" content="${ABOUT}">`));
  assert.doesNotMatch(index,/AI 모델 29명/);
  assert.ok(index.includes('<span class="header-caption">AI 광고 제작</span>'));
  assert.doesNotMatch(index,/CLIENT ROOM|함께 만드는 광고/);
});

test('a customer working in a project sees the board, not the introduction',async()=>{
  const demo=setup();
  for(const tab of ['overview','direction','films']){
    const html=view(demo,tab);
    assert.doesNotMatch(html,/sx-promises|sx-maker|sx-prices|현장 10년의 눈으로|[23]9만원부터/,tab);
  }
});

test('on a phone the request sheet head keeps the logo clear of the language switch and the two links',()=>{
  const css=readFileSync(new URL('./public/pulse-app/film.css',import.meta.url),'utf8');
  // 12-16 손님 확인: 390과 360 폭에서 24px 로고(폭 172px) 위로 언어 고르기가 올라와 글자가 겹쳤다. 첫 화면 휴대폰 머리와 같은 16px 로고를 쓰고, 좁을수록 사이를 줄이고 언어를 뺀다.
  assert.match(css,/@media \(max-width:440px\)\{\s*\.sx-q\[data-act\] \.sx-logo\{display:flex;align-items:center;min-height:24px\}\s*\.sx-q\[data-act\] \.sx-logo img\{height:16px\}\s*\}/);
  assert.match(css,/@media \(max-width:365px\)\{\.sx-q\[data-act\] \.sx-q-top-right\{gap:10px\}\}/);
  assert.match(css,/@media \(max-width:350px\)\{\.sx-q\[data-act\] \.sx-q-top-right \.locale-menu\{display:none\}\}/);
  // 더 큰 규칙(24px · 14px 사이)보다 뒤에 있어야 이긴다.
  assert.ok(css.indexOf('@media (max-width:440px){')>css.lastIndexOf('.sx-q[data-act] .sx-logo img{height:24px'));
});

test('a radio or a checkbox in a room dialog keeps its own shape (the review form\'s consent choices did not stretch across the dialog)',()=>{
  const css=readFileSync(new URL('./public/pulse-app/film.css',import.meta.url),'utf8');
  // 12-16 손님 확인: 방 대화상자의 입력 칸 꼴은 고르기 단추와 확인 칸에 걸리지 않고(세기는 :where로 그대로), 옛 겉의 폭 100%와 초점 없앰은 아래 줄들이 이긴다.
  assert.match(css,/#app-dialog \.field :is\(input:where\(:not\(\[type=radio\],\[type=checkbox\]\)\),textarea,select\)\{padding:14px 18px/);
  assert.match(css,/#app-dialog \.field :is\(input:where\(:not\(\[type=radio\],\[type=checkbox\]\)\),textarea,select\):focus\{/);
  assert.doesNotMatch(css,/#app-dialog \.field :is\(input,textarea,select\)/);
  assert.match(css,/html\.sx #app-dialog \.field :is\(input\[type=radio\],input\[type=checkbox\]\)\{width:20px;height:20px;min-height:20px;padding:0;/);
  assert.match(css,/html\.sx #app-dialog \.field input\[type=radio\]\{border-radius:50%\}/);
  assert.match(css,/:is\(input\[type=radio\],input\[type=checkbox\]\):focus-visible\{outline:2px solid currentColor/);
});

test('someone with no project yet can start a request right here, try the example, or open a link they already have',()=>{
  assert.equal(PULSE_INQUIRY_URL,'https://synk.im/studio/');
  const html=welcome({});
  assert.equal(html.split('data-entry="start"').length,3,'the request button is at the top and on the last page');
  assert.match(html,/광고 의뢰하기/);
  assert.match(html,/href="\?demo=film"/);
  assert.match(html,/<form class="sx-invite-form" id="door-invite" data-form="invite"/);
  // 12-16 맡길 수 있는 일의 무료 60초 진단만 synk.im/studio/fit/ 새 탭으로 연다. 의뢰는 여기서 시작하고 문의 쪽으로 보내지 않는다.
  // 카본 B4(12-16): 끝 빗금이나 물음표가 붙은 문의 주소도 잡도록, synk.im/studio로 가는 링크를 모두 세어 60초 진단 하나만 남았는지 본다.
  assert.deepEqual(html.match(/href="https:\/\/synk\.im\/studio[^"]*"/g),['href="https://synk.im/studio/fit/"'],'the request starts in the app; only the free diagnosis opens synk.im');
  assert.ok(html.includes('href="https://synk.im/studio/fit/" target="_blank" rel="noopener noreferrer"'),'the free diagnosis opens in a new tab');
  assert.match(welcome({requestResume:true}),/쓰던 의뢰서 이어 쓰기/);
});

test('the finished demo ends on the inquiry, keeps restart as the second choice, and only the demo inquiry box says where real questions go',async()=>{
  const demo=setup();
  const first=view(demo,'direction');
  assert.doesNotMatch(first.slice(first.indexOf('sx-guide-act')),/sx-go is-solid" href="https:\/\/synk\.im/,'steps before the end keep one compact action');
  await throughScenes(demo);demo.advance();
  const v1=project(demo).versions.at(-1);
  const reviewing=view(demo,'review',{versionId:v1.id});
  assert.ok(reviewing.includes(`체험 기록에만 남아요. 실제로 맡기거나 물어보려면 ${INQUIRY}`),'the demo inquiry box points to the real inquiry');
  const real=projectView({mode:'customer',tab:'review',project:project(demo),versionId:v1.id});
  assert.equal(real.includes(PULSE_INQUIRY_URL),false,'an invited customer is not sent to the public inquiry');
  await action(demo,{action:'feedback',versionId:v1.id,seconds:12.4,text:'마지막 문구를 더 크게 보여 주세요.'});
  demo.advance();
  const v2=project(demo).versions.at(-1);await action(demo,{action:'approve',versionId:v2.id});demo.advance();
  assert.equal(demo.guide().complete,true);
  const done=view(demo,'history'),actions=done.slice(done.indexOf('<div class="sx-guide-act">'));
  assert.ok(actions.startsWith(`<div class="sx-guide-act"><a class="sx-go is-solid" href="${PULSE_INQUIRY_URL}" target="_blank" rel="noopener noreferrer">영상 제작 문의하기 <span aria-hidden="true">↗</span><span class="sr-only"> (새 탭)</span></a><button type="button" class="sx-small sx-link" data-action="demo-reset" >처음부터 다시 체험</button><span class="sx-small">체험한 방식 그대로 실제 광고를 함께 만들어요.</span></div>`),actions.slice(0,400));
});

test('a confirmed scene shows no second confirm button and a repeated demo confirmation records nothing, but a returned revision asks again',async()=>{
  const demo=setup();
  await studio(demo,{action:'save_preferences',preferences:{...project(demo).studio.preferences,mood:'따뜻한'}});
  const [scene,...rest]=project(demo).studio.scenes;
  await studio(demo,{action:'review_scene',sceneId:scene.id,sceneRevision:scene.revision,status:'confirmed',text:''});
  const settled=project(demo).revision;
  await studio(demo,{action:'review_scene',sceneId:scene.id,sceneRevision:scene.revision,status:'confirmed',text:''});
  assert.equal(project(demo).revision,settled,'no new demo revision');assert.equal(project(demo).studio.sceneReviews.length,1,'no second record');
  const card=(html,id)=>html.slice(html.indexOf(`id="scene-${id}"`),html.indexOf('</article>',html.indexOf(`id="scene-${id}"`)));
  let html=view(demo,'storyboard');
  assert.doesNotMatch(card(html,scene.id),/data-action="confirm-scene"/,'the confirmed scene keeps no confirm button');
  assert.match(card(html,scene.id),/data-action="review-scene"/,'comments stay possible');
  for(const other of rest)assert.match(card(html,other.id),/class="button primary" data-action="confirm-scene"[^>]*>장면 확인했어요</,other.id);
  await studio(demo,{action:'review_scene',sceneId:scene.id,sceneRevision:scene.revision,status:'comment',text:'색이 조금 더 밝으면 좋겠어요.'});
  assert.match(card(view(demo,'storyboard'),scene.id),/data-action="confirm-scene"[^>]*>장면 확인했어요</,'after a comment the scene can be confirmed again');
  await studio(demo,{action:'review_scene',sceneId:scene.id,sceneRevision:scene.revision,status:'confirmed',text:''});
  const waiting={...project(demo),sceneRequests:{items:[{id:'request-1',sceneId:scene.id,title:scene.title,status:'waiting_customer',requestedRevision:scene.revision,resultRevision:scene.revision,currentRevision:scene.revision,text:'문구를 크게 해 주세요.',createdAt:'2026-11-02T01:00:00.000Z'}]}};
  html=projectView({mode:'customer',tab:'storyboard',project:waiting});
  assert.match(card(html,scene.id),/class="button primary" data-action="confirm-scene"[^>]*>고친 장면 확인</,'a revision sent back for checking asks again even after an earlier confirmation');
});

test('storyboard, concept and reference images are contained rather than cropped, with a portrait box for vertical boards',()=>{
  const css=readFileSync(new URL('app.css',appDir),'utf8'),app=readFileSync(new URL('app.mjs',appDir),'utf8');
  for(const box of ['reference-media','concept-image','scene-image']){
    assert.match(css,new RegExp(`\\.${box} img\\{display:block;width:100%;aspect-ratio:16/9;object-fit:contain\\}`),box);
    assert.doesNotMatch(css,new RegExp(`\\.${box} img\\{[^}]*object-fit:cover`),box+' never crops');
  }
  assert.match(css,/\.scene-image\.is-portrait img,\.concept-image\.is-portrait img\{aspect-ratio:auto;height:min\(460px,70vh\)\}/);
  assert.match(css,/\.reference-media\.is-portrait img\{aspect-ratio:auto;height:min\(360px,60vh\)\}/);
  assert.match(css,/\.focus-media\.is-portrait>img,\.focus-media\.is-portrait>video\{object-fit:contain\}/,'the overview card does not crop a vertical board or draft either');
  assert.match(app,/const FIT_BOXES='\.scene-image,\.concept-image,\.reference-media,\.focus-media',measuring=new WeakSet\(\);/);
  assert.match(app,/fit=\(\)=>media\.closest\(FIT_BOXES\)\?\.classList\.toggle\('is-portrait',video\?media\.videoHeight>media\.videoWidth\*1\.05:media\.naturalHeight>media\.naturalWidth\*1\.05\)/,'the box is looked up when measured, so a moved element marks the box it is in now');
  assert.match(app,/if\(video\?media\.readyState>=1:media\.complete&&media\.naturalWidth\)fit\(\);else if\(!measuring\.has\(media\)\)\{measuring\.add\(media\);media\.addEventListener\(video\?'loadedmetadata':'load',\(\)=>\{measuring\.delete\(media\);fit\(\);\},\{once:true\}\);\}/,'cached and late media are both measured, with one pending listener');
  assert.match(app,/function wireMedia\(\)\{for\(const media of main\.querySelectorAll\('video,img'\)\)\{fitBox\(media\);if\(wiredMedia\.has\(media\)\)continue;/,'an already wired video that a live refresh moved into a new overview card is measured again');
});

test('the saved notice lets clicks through and sits under the header on wide screens, and confirming keeps keyboard focus on the scene',()=>{
  const css=readFileSync(new URL('app.css',appDir),'utf8'),app=readFileSync(new URL('app.mjs',appDir),'utf8');
  assert.match(css,/\n\.notice\{pointer-events:none\}/);
  const wide=css.slice(css.lastIndexOf('@media (min-width:861px){.notice'));
  assert.match(wide,/^@media \(min-width:861px\)\{\.notice,body:has\(\.approval-card\.is-floating\) \.notice\{top:72px;bottom:auto\}\}/);
  assert.ok(css.lastIndexOf('@media (min-width:861px){.notice')>css.lastIndexOf('body:has(.approval-card.is-floating) .notice{bottom:24px}'),'the wide-screen placement comes after the older bottom rules');
  assert.match(app,/if\(await mutate\(\(\)=>studioAction\('review_scene',sceneConfirmation\(s,button\.dataset\)\),\{message:'장면 확인을 남겼어요\.'\}\)\)Array\.from\(main\.querySelectorAll\('\.scene-card'\)\)\.find\(node=>node\.id==='scene-'\+id\)\?\.querySelector\('\[data-action=review-scene\]'\)\?\.focus\(\{preventScroll:true\}\);/);
});

test('clothing choices follow each model gender from the catalog, so the six later models get the same rule as the first seven',()=>{
  assert.deepEqual(CASTING_MODELS.filter(model=>model.gender==='남').map(model=>model.id),['M03','M07','M08','M09','M10','M11','M12','M13','M14']);
  assert.deepEqual(CASTING_MODELS.filter(model=>model.gender==='여').map(model=>model.id),['F08','F09','F10','F11','F12','F13','F14','F15']);
  for(const model of CASTING_MODELS){
    const html=castingView({modelId:model.id}),male=model.gender==='남';
    assert.equal(html.includes('name="cast_top" value="blouse"'),!male,model.id+' blouse');
    assert.equal(html.includes('name="cast_bottom" value="skirt"'),!male,model.id+' skirt');
  }
});
