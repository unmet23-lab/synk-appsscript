// 제작 과정 공유(12-18 설계 docs/마케팅/PULSE_의뢰흐름_20261104/제작과정_공유_설계_20261218.md 10절) — 화면 쪽 약속.
// ① 서버와 화면의 세부 단계 목록이 글자까지 같다. ② 띠 모형: 기록이 없거나 모르는 칸이면 첫 칸, 마친 날은 앞으로 떠난 칸에만, 칸마다 자료는 시간 순.
// ③ 방: 제작 중에만 띠, 자료가 있는 칸만 넘기기 판, 지금 칸에 자료가 없으면 저희 차례 소식을 그 칸에(옛 소식 포함), 글만 올린 칸은 띠 아래 줄이 그 글을 말한다,
//    맞춤 인물이 지금 차례인 방은 무대를 인물 화면에 두고 띠만 선다. ④ 일지의 소식 그림 · 클립은 크게 보기 단추다. ⑤ 데스크 「제작 단계」는 서버가 알릴 때만.
// 서버 쪽(권한 · 순서 · 알림 · 클립 상한)은 pulse-make-steps-server.test.mjs가 본다. 실제 모습(1440 · 390)은 브라우저 확인이 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';

globalThis.location??=new URL('http://localhost/pulse-app/');
const {MAKE_STEPS:SERVER_STEPS}=await import('./pulse-room-facts.mjs');
const {MAKE_STEPS,makeModel,roomModel,roomNews,journalModel,deskModel}=await import('./public/pulse-app/room-view.mjs');
const {roomView,journalView}=await import('./public/pulse-app/film-views.mjs');
const {deskView}=await import('./public/pulse-app/desk-view.mjs');
const {emptyAnswers}=await import('./public/pulse-app/request-data.mjs');

const T=hour=>new Date(Date.UTC(2026,11,18,hour)).toISOString();
const A=n=>`aaaaaaaa-0000-4000-8000-${String(n).padStart(12,'0')}`,N=n=>`bbbbbbbb-0000-4000-8000-${String(n).padStart(12,'0')}`;
const image=n=>({id:A(n),fileName:'progress.png',mimeType:'image/png',byteSize:68,url:'/pulse/api/studio/media/'+A(n)});
const clip=n=>({id:A(n),fileName:'progress.mp4',mimeType:'video/mp4',byteSize:900,url:'/pulse/api/studio/media/'+A(n)});
const rounds=[{round:1,kind:'images',sentAt:T(1),approvedAt:T(2),scenes:[]}];
const project=(request={},extra={},assets=[])=>({id:'p-make',title:'오미톡',ownerName:'김하늘',stage:'producing',revision:3,versions:[],messages:[],requestFlow:true,
  studio:{assets,scenes:[],comments:[],feedbackRounds:{drafts:[],rounds:[],latestVersionId:'',latestVersionLabel:'',canDraft:false,maxItems:20,nextNumber:1},
    request:{status:'confirmed',number:'P-2026-ABCD',submittedAt:T(0),confirmedAt:T(0),confirmedBy:'김하늘',answers:{...emptyAnswers(),name:'오미톡',kind:'food',channels:['shorts'],package:'s15'},files:[],asks:[],rounds,approvedAt:T(2),...request}},...extra});
const stage=html=>{const found=html.match(/<div class="sx-room-stage" data-room-stage>[\s\S]*?<\/div>\n/);assert.ok(found,'무대가 있다');return found[0];};

test('세부 단계 목록: 서버(pulse-room-facts)와 화면(room-view)이 id · 이름 · 문장까지 같다',()=>{
  assert.deepEqual(JSON.parse(JSON.stringify(MAKE_STEPS)),JSON.parse(JSON.stringify(SERVER_STEPS)));
  assert.deepEqual(MAKE_STEPS.film.map(step=>step.id),['sound','cuts','check','words','polish','final']);
  assert.deepEqual(MAKE_STEPS.photo.map(step=>step.id),['shots','check','polish','final']);
});

test('띠 모형: 제작 중에만, 기록이 없거나 모르는 칸이면 첫 칸, 마친 날은 앞으로 떠난 칸에만, 칸마다 자료는 시간 순',()=>{
  assert.equal(makeModel(project({approvedAt:undefined},{stage:'planning'})),null,'제작 전에는 없다');
  assert.equal(makeModel(project({},{versions:[{id:'v1',kind:'preview',createdAt:T(9)}]})),null,'시안이 오면 없다');
  const none=makeModel(project());
  assert.equal(none.now,0);assert.equal(none.project,'p-make');assert.equal(none.at,'');
  assert.deepEqual(none.steps.map(step=>step.state),['now','next','next','next','next','next']);
  assert.deepEqual(none.steps.map(step=>step.no),['01','02','03','04','05','06']);
  assert.equal(makeModel(project({make:{step:'bogus',at:T(3)}})).now,0,'모르는 칸은 첫 칸');
  // 앞으로 둘 → 되돌리기: 소리는 cuts로 떠난 때에 마쳤고, 되돌아온 check는 다시 「다음」이다.
  const back=makeModel(project({make:{step:'cuts',at:T(5),trail:[{step:'cuts',from:'sound',at:T(3)},{step:'check',from:'cuts',at:T(4)},{step:'cuts',from:'check',at:T(5)}]}}));
  assert.equal(back.now,1);
  assert.deepEqual(back.steps.map(step=>[step.state,step.doneAt]),[['done',T(3)],['now',''],['next',''],['next',''],['next',''],['next','']]);
  // 건너뛰기: 지나친 칸은 마친 칸이지만 떠난 적이 없으니 날이 없다.
  const skip=makeModel(project({make:{step:'words',at:T(3),trail:[{step:'words',from:'sound',at:T(3)}]}}));
  assert.deepEqual(skip.steps.slice(0,4).map(step=>[step.state,step.doneAt]),[['done',T(3)],['done',''],['done',''],['now','']]);
  assert.notEqual(skip.key,back.key,'지금 칸이 바뀌면 key가 바뀐다');
  // 되돌린 뒤 건너뛰기(구현 검수 GPT A5): 17일에 sound→cuts→check로 잘못 넘겼다가 sound로 되돌리고 18일에 words로 건너뛰면
  // cuts · check에는 되돌리기 전의 옛 날이 다시 나오지 않고, sound는 이번에 떠난 날이다.
  const redo=makeModel(project({make:{step:'words',at:T(9),trail:[{step:'cuts',from:'sound',at:T(3)},{step:'check',from:'cuts',at:T(4)},{step:'sound',from:'check',at:T(5)},{step:'words',from:'sound',at:T(9)}]}}));
  assert.deepEqual(redo.steps.slice(0,4).map(step=>[step.state,step.doneAt]),[['done',T(9)],['done',''],['done',''],['now','']]);
  // 칸마다 자료: 세부 단계를 단 제작 소식만, 시간 순. 글만 올린 소식은 notes에만.
  const assets=[image(1),clip(2),image(3)];
  const media=makeModel(project({make:{step:'check',at:T(6)},progress:[
    {id:N(2),at:T(5),stage:'make',step:'cuts',text:'둘째',assets:[A(2),A(3)]},
    {id:N(1),at:T(4),stage:'make',step:'cuts',text:'첫째',assets:[A(1)]},
    {id:N(3),at:T(4),stage:'make',step:'sound',text:'녹음을 마쳤어요',assets:[]},
    {id:N(4),at:T(5),stage:'review',step:'cuts',text:'다른 단계',assets:[A(1)]},
  ]},{},assets));
  assert.deepEqual(media.steps[1].media.map(item=>[item.src.slice(-2),item.kind,item.newsId]),[['01','image',N(1)],['02','video',N(2)],['03','image',N(2)]]);
  assert.deepEqual(media.steps[0].media,[]);assert.deepEqual(media.steps[0].notes.map(note=>note.text),['녹음을 마쳤어요']);
  const photo=makeModel(project({answers:{...emptyAnswers(),package:'photo'},make:{step:'final'}}));
  assert.equal(photo.photo,true);assert.equal(photo.steps.length,4);assert.equal(photo.now,3);
});

test('방: 제작 중에만 띠, 자료가 있는 칸만 넘기기 판, 지금 칸이 비면 저희 차례 소식을 그 칸에, 글만 올린 칸은 띠 아래 줄이 말한다',()=>{
  const assets=[image(1),clip(2),image(3)];
  const p=project({make:{step:'check',at:T(6),trail:[{step:'cuts',from:'sound',at:T(3)},{step:'check',from:'cuts',at:T(6)}]},progress:[
    {id:N(1),at:T(3),stage:'make',step:'sound',text:'녹음을 마쳤어요',assets:[]},
    {id:N(2),at:T(5),stage:'make',step:'cuts',text:'컷을 만들었어요',assets:[A(1),A(2)]},
    {id:N(3),at:T(7),stage:'make',text:'세부 단계 없는 옛 소식',assets:[A(3)]},
  ]},{},assets);
  const model=roomModel(p);
  assert.ok(model.make);assert.equal(model.make.now,2);
  const html=roomView(model,{bar:false});
  assert.match(html,/<nav class="sx-make" data-room-in data-make data-make-project="p-make" data-make-now="2"/);
  assert.equal((html.match(/data-make-pick=/g)||[]).length,6);
  assert.match(html,/data-make-pick="check" aria-pressed="true" aria-current="step"/);
  assert.match(html,/sx-make-cell is-done" data-make-pick="sound"/);
  // 소리 칸: 자료가 없어 판이 없고, 띠 아래 줄이 그 칸의 글 소식을 말한다(카본 A7).
  assert.match(html,/data-make-say="sound" hidden>[\s\S]*?녹음을 마쳤어요[\s\S]*?data-journal-target="n:bbbbbbbb-0000-4000-8000-000000000001"/);
  const box=stage(html);
  assert.doesNotMatch(box,/data-make-panel="sound"/);
  // 컷 칸: 그림과 클립 둘, 넘기기 단추와 「1 / 2」, 크게 보기 단추.
  assert.match(box,/data-make-panel="cuts" data-lightbox-set hidden>/);
  assert.match(box,/data-lightbox-kind="video"[^>]*><video [^>]*muted playsinline loop preload="none" data-make-clip/);
  assert.match(box,/1 \/ 2/);
  // 클립 단추는 이름에 클립이라고 알리고(구현 검수 GPT A14), 판 설명 줄의 「소식 보기」는 줄이는 글(sx-make-line) 밖에 둔다(GPT A9).
  assert.match(box,/data-lightbox-kind="video" aria-label="클립 크게 보기 2 \/ 2"/);
  assert.match(box,/<p class="sx-small sx-make-cap"><span class="sx-make-line">[\s\S]*?<\/span><button type="button" class="sx-link" data-room-do="journal"/);
  // 지금 칸(내부 검수)은 세부 단계가 붙은 자료가 없어 판이 없고, 판 아래 바탕은 이 판 전 무대 그대로 저희 차례 소식(옛 소식)이다(CA7 · 카본 A3).
  assert.doesNotMatch(box,/data-make-panel="check"/);assert.doesNotMatch(box,/data-make-panel="words"/);
  assert.match(box,/^<div class="sx-room-stage" data-room-stage><img class="sx-q-fill" src="[^"]+000000000003"[^>]*>[\s\S]*?data-room-news="n:bbbbbbbb-0000-4000-8000-000000000003"/);
  assert.doesNotMatch(html,/data-make-say="check">[\s\S]{0,400}올라오면/,'무대가 소식을 걸고 있으면 「올라오면」을 말하지 않는다');
  // 자료가 있는 칸이 하나도 없으면 무대는 이 판 전과 같다(소식 무대).
  const plain=roomView(roomModel(project({make:{step:'check',at:T(6)},progress:[{id:N(3),at:T(7),stage:'make',text:'옛 소식',assets:[A(3)]}]},{},assets)),{bar:false});
  assert.doesNotMatch(stage(plain),/data-make-panel/);assert.match(stage(plain),/data-room-news=/);
  assert.match(plain,/data-make-pick="check"/,'띠는 선다');
  // 제작 밖에서는 띠가 없다.
  assert.doesNotMatch(roomView(roomModel(project({approvedAt:undefined,rounds:[]},{stage:'planning'})),{bar:false}),/data-make[ >]/);
});

test('방: 맞춤 인물이 지금 차례면 무대는 인물 화면, 띠는 그대로 선다(Fable CA9)',()=>{
  const assets=[image(2)];
  const p=project({make:{step:'cuts',at:T(4)},progress:[{id:N(2),at:T(4),stage:'make',step:'cuts',text:'편집 중',assets:[A(2)]}]},{persona:{id:'persona-1',turn:'customer',status:'needs_materials',why:'옆모습 사진이 더 필요해요.',kind:'virtual',sources:{identity:0,mood:0,files:[]}}},assets);
  const model=roomModel(p);assert.ok(model.persona?.card);
  const html=roomView(model,{bar:false});
  assert.match(html,/data-make-pick="cuts"/);
  assert.doesNotMatch(stage(html),/data-make-panel/);
});

test('저희 차례 소식: 클립만 붙인 소식도 큰 그림 칸에 건다(카본 A8)',()=>{
  const p=project({approvedAt:undefined,progress:[{id:N(1),at:T(4),stage:'draft',text:'편집 중',assets:[A(2)]}]},{stage:'planning'},[clip(2)]);
  const news=roomNews(p);
  assert.ok(news);assert.deepEqual(news.pictures,[]);assert.deepEqual(news.media.map(item=>item.kind),['video']);
});

test('일지: 소식 그림 · 클립은 크게 보기 단추, 제작 소식은 세부 단계 이름을 단계 뒤에 잇는다',()=>{
  const p=project({progress:[{id:N(1),at:T(4),stage:'make',step:'check',text:'검수 중',assets:[A(1),A(2)]}]},{},[image(1),clip(2)]);
  const html=journalView(journalModel(p),{owner:'김하늘'});
  assert.match(html,/<figure class="sx-j-shots" data-count="2" data-lightbox-set>/);
  assert.equal((html.match(/class="sx-j-shot" data-lightbox /g)||[]).length,2);
  assert.match(html,/data-lightbox-kind="video"[\s\S]*?sx-clip-mark/);
  assert.match(html,/제작 · 내부 검수/);
  // media 없는 옛 소식 줄(이 판 전 모양)은 pictures를 그림으로 읽는다(구현 검수 2회차 Claude B3).
  const old=journalView({...journalModel(p),items:journalModel(p).items.map(item=>item.kind==='progress'?{...item,media:undefined,pictures:['/pulse/api/studio/media/'+A(1)]}:item)},{owner:'김하늘'});
  assert.match(old,/<figure class="sx-j-shots" data-count="1" data-lightbox-set>/);
});

// 12-19 리허설: 세로 클립은 양옆이, 가로 사진은 위아래가 검게 남았고, 「완성본이 아니에요」가 휴대폰에서 「완성본…」으로 잘렸고, 흰 글자가 흰 구름에 묻혔다(명암비 1.3).
// 실제 크기와 명암비는 브라우저에서 쟀다(320~1920). 여기서는 그 규칙의 자리를 붙잡는다.
test('제작 무대: 상자는 세로든 가로든 자료의 비율을 따르고, 설명은 좁으면 두 줄로 서며, 글은 방의 남색 유리 위에 있다',()=>{
  const film=readFileSync(new URL('./public/pulse-app/film-views.mjs',import.meta.url),'utf8'),css=readFileSync(new URL('./public/pulse-app/film.css',import.meta.url),'utf8');
  const rule=selector=>{const at=css.indexOf('\n'+selector+'{');assert.ok(at>=0,selector);return css.slice(at,css.indexOf('}',at));};
  assert.match(css,/\.sx-make-open\[data-fit\]\{[^}]*width:min\(100%,calc\(\(100cqh - var\(--cap\)\)\*var\(--r\)\)\);[^}]*aspect-ratio:var\(--r\)\}/);
  assert.doesNotMatch(rule('.sx-make-open'),/#0b0b0b|#000|black/,'남는 자리는 검정이 아니라 방의 하늘이다');assert.doesNotMatch(css,/\.sx-make-open\[data-tall\]/);
  // 비율은 붙일 때 코드로 넣는다(문서의 style 속성은 보안 정책이 막는다). 가로만 있는 칸은 휴대폰 무대가 그 높이로 준다.
  assert.match(film,/button\.style\.setProperty\('--r',r\);button\.dataset\.fit='';done\(\);/);assert.match(film,/querySelectorAll\('\.sx-make-open'\)\.forEach\(button=>fitShelf\(button,fitNow\)\)/);
  assert.match(film,/stage\.style\.setProperty\('--make-r',String\(Math\.min\(\.\.\.ratios\)\)\);else stage\.style\.removeProperty\('--make-r'\)/);assert.match(css,/\(100vw - 40px\)\/var\(--make-r,\.1\)/);
  // 설명: 좁은 판에서는 첫 줄이 작업 중 안내 하나이고, 넘김 단추 자리까지 쓴다.
  const narrow=css.slice(css.indexOf('@container make (max-width:560px){'),css.indexOf('@media (max-width:600px){.sx-room-stage:has(>.sx-make-panel){--bar:60px}}'));
  assert.match(narrow,/\.sx-make-track,\.sx-make-panel::before\{--bar:60px\}/);assert.match(narrow,/\.sx-make-cap b\{flex:0 0 calc\(100% \+ var\(--nav\)\)\}/);assert.match(narrow,/flex-wrap:wrap/);
  for(const selector of ['.sx-make','.sx-make-panel::before'])assert.match(rule(selector),/background:rgba\(8,30,62,\.66\);-webkit-backdrop-filter:blur\(20px\)/,selector);
});

// 크게 보기 · 바탕 클립의 약속(구현 검수 2회차 B1 · B2 · B3 · B6 · 카본 B1 · B3). 실제 동작(초점 돌려주기 · 거둔 자료로 닫힘 · 대체 길 닫기 ·
// 휴대폰 화살표 누름)은 미리보기 브라우저에서 눌러 확인했다 — 이 저장소 화면 시험에는 가짜 DOM이 없어 여기서는 규칙의 자리를 붙잡는다.
test('크게 보기: 묶음이 바뀌면 닫고, 닫기는 한 길, 초점은 판 안에, 개수 줄은 화살표를 가리지 않는다 · 바탕 클립은 한 규칙',()=>{
  const film=readFileSync(new URL('./public/pulse-app/film-views.mjs',import.meta.url),'utf8'),css=readFileSync(new URL('./public/pulse-app/film.css',import.meta.url),'utf8');
  assert.match(film,/lightboxSetKey\(set\)===box\.sxKey&&same\(set\)\)\)box\.sxShut\?\.\(\);/);
  assert.match(film,/const lightboxSetKey=set=>set\?\.dataset\?\.makePanel\?'make:'\+set\.dataset\.makePanel:set\?\.closest\?\.\('\[data-journal-id\]'\)/);
  assert.match(film,/else if\(box\.isConnected\)box\.dispatchEvent\(new Event\('close'\)\)/);
  assert.match(film,/box\.tabIndex=-1;/);assert.match(film,/if\(box\.isConnected&&!box\.contains\(doc\.activeElement\)\)box\.focus/);
  assert.match(film,/track\.scrollLeft=n\*track\.clientWidth;/);
  assert.match(css,/\.sx-lightbox-count\{[^}]*pointer-events:none/);
  assert.match(film,/function playStageFilms\(films,covered\)\{\s*films\.forEach\(\(video,i\)=>\{if\(!covered&&i===0&&!reduced\(\)\)/);
  assert.equal((film.match(/playStageFilms\(/g)||[]).length,3,'정의 하나 + 제작 중 방 + 다른 단계 방');
  // 넘기는 칸의 「소식 보기」도 지금 장만 탭 순서에 — 그리기, 넘기기, 크게 보기를 닫을 때 모두(구현 검수 1218h GB1).
  assert.match(film,/\$\{journalLink\(item\.newsId,n>0\)\}/);
  assert.equal((film.match(/querySelectorAll\('\[data-lightbox\],\[data-journal-target\]'\)/g)||[]).length,3,'sync · 넘기기 초점 · 크게 보기 닫기');
  // 예시 클립의 구간 앞으로 옮기면 구간 시작으로 돌린다(GB3).
  assert.match(film,/addEventListener\('seeking',\(\)=>\{if\(video\.currentTime<start-0\.05\)video\.currentTime=start;\}\)/);
  // 크게 보기 맞추기는 화면 그리기 끝에서도 돈다 — 방이 아닌 1차안 · 영상 화면의 일지도 같은 규칙(설계 검토 12-18).
  const app=readFileSync(new URL('./public/pulse-app/app.mjs',import.meta.url),'utf8');
  assert.match(app,/setBriefOpen\(!!s\.briefOpen&&roomCustomer\(\)\);\s*\/\/[^\n]*\n\s*syncLightbox\(document\);\s*\}/);
});

test('데스크: 「제작 단계」는 서버가 알릴 때만(makeSteps), 다음 단계 단추는 지금 칸을 from으로, 마지막 칸은 시안 안내',()=>{
  const base={progressFeed:true,progress:[{id:N(1),state:'posted',at:T(4),postedAt:T(4),stage:'make',step:'cuts',text:'컷',assets:[A(2)]}]};
  const assets=[clip(2)];
  const old=deskView({...deskModel(project(base,{},assets)),queue:[],canEdit:true},{bar:false});
  assert.doesNotMatch(old,/desk-make"/,'옛 서버에는 칸이 없다');
  const desk=deskView({...deskModel(project({...base,makeSteps:true,make:{step:'cuts',at:T(4)}},{},assets)),queue:[],canEdit:true},{bar:false});
  assert.match(desk,/<section class="desk-make"><h2>제작 단계<\/h2>/);
  // since: 고를 때 본 기록의 때(설계 검수 GA1 — 그사이 다른 분이 넘겼다 같은 칸으로 돌아와도 서버가 막는다).
  assert.ok(desk.includes(`data-action="desk-make-next" data-step="check" data-from="cuts" data-since="${T(4)}"><span>다음 단계로 · 내부 검수</span>`));
  assert.ok(desk.includes(`data-make-select data-from="cuts" data-since="${T(4)}"`));
  const app=readFileSync(new URL('./public/pulse-app/app.mjs',import.meta.url),'utf8');
  assert.match(app,/studioAction\('make_step',\{step:from,from:step,since:made\.at\|\|''\}\)/,'되돌리기는 방금 바꾼 저장의 때를 since로');
  // 구현 검수 GPT A1 · A3: 되돌리기는 바꾼 방에서만, 같은 방의 단계 단추는 바꾸는 동안과 끝난 뒤 1초 동안 다시 받지 않는다.
  assert.match(app,/noticeUndo\('되돌리기',\(\)=>s\.project\?\.id===pid\?mutate/);
  assert.match(app,/held=makeHold\.get\(pid\)\|\|0;if\(held===Infinity\|\|kind==='next'&&held>Date\.now\(\)\)/,'저장 중에는 모두, 저장 뒤 1초는 「다음 단계로」만 쉰다(구현 2회차 A3)');
  assert.match(app,/changeMakeStep\(button\.dataset\.step\|\|'',button\.dataset\.from\|\|'',button\.dataset\.since\|\|'',action==='desk-make-next'\?'next':'pick'\)/);
  assert.match(app,/\}finally\{makeHold\.set\(pid,Date\.now\(\)\+1000\);\}/);
  // 구현 검수 GPT A6 · Claude A2: 클립은 15초(내보내기 어림 0.05초)까지, 길이가 머리에 없는 WebM은 끝으로 넘겨 잰다.
  assert.match(app,/if\(seconds>15\.05\)throw/);
  assert.match(app,/if\(video\.duration!==Infinity\)\{done\(video\.duration\);return;\}video\.ondurationchange=/);
  // 구현 검수 Claude A3: 소식 전용 클립은 데스크의 프로젝트 첨부 목록에 섞이지 않는다.
  assert.deepEqual(deskModel(project(base,{},[{...clip(2),purpose:'progress'},{...clip(5),fileName:'brief.mp4'}])).attachments.map(item=>item.label),['brief.mp4']);
  assert.match(desk,/data-action="desk-progress-new" data-step="cuts"/);
  assert.match(desk,/<video src="[^"]+" muted playsinline preload="metadata" width="64" height="48" aria-label="소식 클립 1">/);
  assert.match(desk,/제작 · 컷 만들기/);
  const last=deskView({...deskModel(project({...base,makeSteps:true,make:{step:'final',at:T(4)}},{},assets)),queue:[],canEdit:true},{bar:false});
  assert.doesNotMatch(last,/desk-make-next/);assert.match(last,/시안을 올리면 손님 방이 확인 차례로 넘어가요/);
  const notMaking=deskView({...deskModel(project({...base,makeSteps:true,approvedAt:undefined,rounds:[]},{stage:'planning'},assets)),queue:[],canEdit:true},{bar:false});
  assert.doesNotMatch(notMaking,/desk-make"/,'제작 중이 아니면 칸이 없다');
  // 카본 구현 검수 A2: 소식 없이 지나간 칸에 뒤늦은 초안이 있으면 「소식 없음 · 초안 1」로 띄워 쓴다.
  const late=deskView({...deskModel(project({progressFeed:true,makeSteps:true,make:{step:'check',at:T(6)},progress:[{id:N(5),state:'draft',at:T(6),stage:'make',step:'sound',text:'늦은 초안',assets:[]}]})),queue:[],canEdit:true},{bar:false});
  assert.match(late,/<small>소식 없음 · 초안 1<\/small>/);
  // 카본 구현 검수 A3: 시안을 올려 제작 중이 아니어도 데스크 소식 목록은 세부 단계 이름을 잇는다.
  const after=deskView({...deskModel(project({...base,makeSteps:true},{versions:[{id:'v1',kind:'preview',createdAt:T(9)}]},assets)),queue:[],canEdit:true},{bar:false});
  assert.doesNotMatch(after,/desk-make"/);assert.match(after,/제작 · 컷 만들기/);
});

test('예시 프로젝트: 장면 이미지와 영상 확인 사이에 「제작」 장면, 클립은 1차 시안 파일의 구간(새 파일 없음)',async()=>{
  const demo=await readFile(new URL('./public/pulse-app/demo-film.mjs',import.meta.url),'utf8');
  assert.match(demo,/\['draft','장면 이미지'\],\['make','제작'\],\['review','영상 확인'\]/);
  assert.match(demo,/mountDraft\(root,DRAFT,\{onBack:\(\)=>go\('room'\),onApprove:\(\)=>go\('make'\)/,'장면 이미지를 승인하면 제작 장면으로(구현 검수 GPT A15)');
  assert.match(demo,/\/pulse-app\/demo-assets\/dodam-v1\.mp4#t=\$\{from\},\$\{to\}/);
  assert.doesNotMatch(demo,/demo-assets\/(?!dodam-v1\.mp4)[\w-]+\.mp4/,'예시 자료 파일을 새로 더하지 않는다');
});
