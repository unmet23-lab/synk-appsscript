// 1차안 꾸러미 화면(12-18 설계 docs/마케팅/PULSE_의뢰흐름_20261104/룩보드_가편집_드라이브_설계_20261218.md):
// 손님 1차안 판의 룩 보드 · 가편집 칸, 직원 장면 구성의 꾸러미 칸, 대표 검수 창 · 보내기 창의 꾸러미 줄, 데스크 보낸 판의 칸 의견.
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.location??=new URL('http://localhost/pulse-app/');
const {emptyAnswers}=await import('./public/pulse-app/request-data.mjs');
const {draftModel,deskModel}=await import('./public/pulse-app/room-view.mjs');
const {draftView}=await import('./public/pulse-app/film-views.mjs');
const {dialogContent}=await import('./public/pulse-app/views.mjs');
const {deskView}=await import('./public/pulse-app/desk-view.mjs');
const {draftKitPanel,kitImages,kitSounds,draftKitValues,kitUploadMemory,fileSha256}=await import('./public/pulse-app/preview-view.mjs');

const at=new Date(Date.now()-3600000).toISOString();
const media=(id,mimeType,extra={})=>({id,fileName:`${id}.${mimeType.split('/')[1]}`,mimeType,byteSize:10,url:`/pulse/api/studio/media/${id}`,...extra});
const scenes=[{id:'s1',revision:1,duration:2,title:'운동 끝',description:'벤치',visibility:'customer',assetId:'c1'},{id:'s2',revision:1,duration:3,title:'첫 기포',description:'뚜껑',visibility:'customer',assetId:'c2'}];
const round=(extra={})=>({round:1,kind:'images',oneLine:'운동 끝 첫 모금',note:'',sentAt:at,scenes:scenes.map(scene=>({...scene})),
  look:[{id:'l1',assetId:'g1',aspect:'texture',note:'거친 유리'},{id:'l2',assetId:'g2',aspect:'light',note:''},{id:'l3',assetId:'gone',aspect:'color',note:''}],sound:{assetId:'v1',note:'차분한 목소리'},...extra});
const project=(request={},extra={})=>({id:'p1',title:'합성 탄산수',stage:'received',revision:3,versions:[],messages:[],requestFlow:true,...extra,
  studio:{assets:[media('c1','image/png'),media('c2','image/png'),media('g1','image/jpeg'),media('g2','image/png'),media('v1','audio/mpeg')],scenes,comments:[],sceneReviews:[],strategy:{revision:1,data:{},request:null,confirmation:null},
    request:{status:'confirmed',number:'P-1218-AB12',submittedAt:at,answers:{...emptyAnswers(),name:'합성 탄산수',kind:'food',channels:['shorts'],package:'s15',modelChoice:'none'},files:[],asks:[],notes:[],rounds:[round()],payment:{status:'confirmed'},...request},...(extra.studio||{})}});

test('손님 화면 모델: 룩 보드는 board(모델 옷 · 머리 look과 따로), 손님 자산에 있는 그림만, 소리는 주소와 설명, 사진 상품은 소리 없음',()=>{
  const d=draftModel(project());
  assert.deepEqual(d.board.items.map(item=>[item.aspect,item.note,item.src]),[['texture','거친 유리','/pulse/api/studio/media/g1'],['light','','/pulse/api/studio/media/g2']],'자산이 없는 장은 뺀다');
  assert.equal(d.sound.src,'/pulse/api/studio/media/v1');assert.equal(d.sound.note,'차분한 목소리');
  assert.equal('sent' in d.board,false,'열린 판에는 보낸 표시가 없다');
  const photo=draftModel(project({answers:{...emptyAnswers(),package:'photo',channels:['shorts'],modelChoice:'none'}}));
  assert.equal(photo.sound,undefined,'사진 상품은 소리를 그리지 않는다');assert.ok(photo.board);
  const none=draftModel(project({rounds:[round({look:undefined,sound:undefined})]}));
  assert.equal(none.board,undefined);assert.equal(none.sound,undefined);
  // 잠긴 판: 칸 의견이 있으면 그 표시, 확인을 마친 판은 「좋아요」
  const sent=draftModel(project({rounds:[round({feedbackAt:at,changes:1,parts:[{part:'sound',status:'changes',text:'더 차분하게'}]})]}));
  assert.deepEqual(sent.sound.sent,{react:'fix',note:'더 차분하게'});assert.equal(sent.board.sent,undefined,'의견을 보낸 판에서 남기지 않은 칸은 표시 없음');
  const done=draftModel(project({rounds:[round({approvedAt:at})]}));
  assert.deepEqual(done.board.sent,{react:'ok',note:''});
});

test('손님 1차안 판: 룩 보드 격자와 크게 보기 판, 가편집 칸과 소리와 함께 보기, 칸마다 좋아요 · 고칠 곳, 잠긴 판은 보낸 표시',()=>{
  const html=draftView(draftModel(project()));
  assert.match(html,/data-part="look"/);assert.match(html,/data-part="sound"/);
  assert.equal((html.match(/data-look-see=/g)||[]).length,2);
  assert.match(html,/<audio preload="metadata" src="\/pulse\/api\/studio\/media\/v1" data-kit-audio>/);
  assert.match(html,/data-draft-do="listen"/);assert.match(html,/data-play-label>소리와 함께 보기/,'소리가 있으면 무대 재생도 소리와 함께');
  assert.match(html,/data-look-box[^>]*hidden/);assert.match(html,/data-look-do="prev"/);
  assert.equal((html.match(/data-kit-do="fix"/g)||[]).length,2);assert.match(html,/data-part-input/);
  assert.ok(html.includes('data-kits')&&html.includes('data-cuts')&&html.indexOf('data-kits')<html.indexOf('data-cuts'),'칸은 컷 목록 위');
  // 꾸러미가 없는 판은 예전 그대로
  const plain=draftView(draftModel(project({rounds:[round({look:undefined,sound:undefined})]})));
  assert.doesNotMatch(plain,/data-kits|data-look-box|data-kit-audio/);assert.match(plain,/data-play-label>차례로 보기/);
  // 잠긴 판: 단추 없이 보낸 표시 자리, 칸 의견만 보내도 아래 안내가 선다
  const locked=draftView(draftModel(project({rounds:[round({feedbackAt:at,changes:1,parts:[{part:'look',status:'changes',text:'색을 따뜻하게'}]})]})));
  assert.doesNotMatch(locked,/data-kit-do=/);assert.match(locked,/data-part-sent/);assert.match(locked,/보내 주신 표시는 그대로 남아 있어요/);
  // 글 콘티 판도 칸을 싣는다(무대는 방향 그림, 재생은 가편집 칸의 단추)
  const script=draftView(draftModel(project({rounds:[round({kind:'script',scenes:scenes.map(({assetId:_a,...scene})=>scene)})]})));
  assert.match(script,/data-draft-do="listen"/);assert.doesNotMatch(script,/sx-dr-play/);
});

test('직원 꾸러미 칸: 줄마다 그림 · 갈래 · 설명 · 앞으로 · 빼기, 번역 빠짐 표시, 소리와 컷 합, 고를 자료에서 작업 소식 · 문의 사진 · 영상을 뺀다',()=>{
  const kit={revision:2,look:[{id:'k1',assetId:'g1',aspect:'color',note:'따뜻한 색',trMissing:true},{id:'k2',assetId:'g2',aspect:'mood',note:''}],sound:{assetId:'v1',note:'목소리'},seen:['g1','g2','v1'],at,by:'담당'};
  const assets=[media('g1','image/jpeg'),media('g2','image/png'),media('g3','image/png'),media('p1','image/png',{purpose:'progress'}),media('m1','image/jpeg',{purpose:'message'}),media('v1','audio/mpeg'),media('v2','audio/wav'),media('mv','video/mp4')];
  const s={mode:'staff',canEdit:true,project:{id:'p1',translation:{locale:'en'},studio:{assets,scenes,draftKit:kit,request:{draftKit:true,number:'P-1218-AB12',answers:{package:'s15'}}}}};
  const html=draftKitPanel(s);
  assert.deepEqual([...html.matchAll(/data-remember-key="([^"]+)"/g)].map(match=>match[1]),['k1','k2']);
  assert.match(html,/룩 보드 2\/8장, 가편집 소리 있음/);
  assert.equal((html.match(/data-kit-row/g)||[]).length,2);assert.match(html,/data-action="kit-up" data-index="0" disabled/);assert.match(html,/data-action="kit-remove" data-index="1"/);
  assert.match(html,/data-tr-missing/);assert.match(html,/번역이 필요해요/);assert.match(html,/name="noteTr"/);
  assert.match(html,/data-kit-sound data-total="5"/);assert.match(html,/컷 합 5\.0초/);
  assert.match(html,/SYNK PULSE 1차안\/P-1218-AB12\/룩보드/);
  assert.deepEqual(kitImages(s).map(asset=>asset.id),['g1','g2','g3']);assert.deepEqual(kitSounds(s).map(asset=>asset.id),['v1','v2']);
  assert.match(html,/<option value="g3">/);assert.doesNotMatch(html,/<option value="g1">/,'이미 넣은 그림은 더하기 목록에 없다');
  // 편집 권한이 없는 직원: 앞으로 · 빼기 · 소리 빼기 · 더하기가 없고 칸은 읽기만(Claude 구현 검수 CA4)
  const view=draftKitPanel({...s,canEdit:false});
  assert.doesNotMatch(view,/data-action="kit-(up|remove|sound-remove)"/);assert.match(view,/<select name="aspect" disabled>/);assert.doesNotMatch(view,/data-form="draft-kit-add"/);
  // 한국어만 고친 낡은 번역: 고치거나 「맞아요」로 확인하는 칸, 확인 표시는 confirm으로 간다(CB3)
  const stale=draftKitPanel({...s,project:{...s.project,studio:{...s.project.studio,draftKit:{...kit,look:[{id:'k1',assetId:'g1',aspect:'color',note:'차가운 색',tr:{locale:'en',note:'Warm colors'},trMissing:true}]}}}});
  assert.match(stale,/한국어 설명이 바뀌었어요/);assert.match(stale,/name="trOk"/);assert.match(stale,/value="Warm colors"/);
  const row=(values,ok)=>({dataset:{id:'k1',asset:'g1'},querySelector:sel=>{const name=/name="([^"]+)"/.exec(sel)[1];return name==='trOk'?(ok?{checked:true}:null):{value:values[name]??''};}});
  const form=ok=>({querySelectorAll:()=>[row({aspect:'color',note:'차가운 색',noteTr:'Warm colors'},ok)],querySelector:()=>null});
  assert.deepEqual(draftKitValues(form(true),{tr:true}).look[0].translation,{note:'Warm colors',confirm:true});
  assert.deepEqual(draftKitValues(form(false),{tr:true}).look[0].translation,{note:'Warm colors'});
  // 사진 상품: 소리 칸이 없다. 의뢰서가 없거나 서버가 꾸러미를 모르면 칸이 없다.
  const photo=draftKitPanel({...s,project:{...s.project,studio:{...s.project.studio,request:{draftKit:true,answers:{package:'photo'}}}}});
  assert.doesNotMatch(photo,/data-form="draft-kit-sound"/);assert.match(photo,/사진 상품에는 가편집 소리가 없어요/);
  assert.equal(draftKitPanel({...s,project:{...s.project,studio:{...s.project.studio,request:{answers:{}}}}}),'');
});

test('대표 검수 창은 굳힌 룩 보드와 소리를 손님이 받을 그대로 보이고, 요청 뒤 꾸러미가 바뀌면 알린다. 보내기 창 한 줄과 데스크 칸 의견',()=>{
  const pending={id:'pd1',kind:'images',status:'waiting',oneLine:'한 문장',note:'',submittedBy:'담당',submittedAt:at,scenes:scenes.map(scene=>({...scene})),look:[{id:'l1',assetId:'g1',aspect:'texture',note:'거친 유리',tr:{locale:'en',note:'Rough glass'}}],sound:{assetId:'v1',note:'목소리'},kitRevision:3};
  const staffProject=extra=>{const p=project({pendingRound:pending,draftReview:true},{draftReviewer:true});p.studio.assets=p.studio.assets.map(asset=>({...asset,url:`/api/client-projects/p1/studio/media/${asset.id}`}));p.studio.draftKit={revision:3,look:[],sound:null};Object.assign(p.studio,extra);return p;};
  const model=deskModel(staffProject());
  assert.deepEqual(model.pending.board,[{aspect:'질감',note:'거친 유리',tr:'Rough glass',src:'/api/client-projects/p1/studio/media/g1'}]);
  assert.equal(model.pending.sound.src,'/api/client-projects/p1/studio/media/v1');assert.equal(model.pending.kitChanged,undefined);
  const review=dialogContent('desk-review',{pending:model.pending,round:2,tr:{locale:'en'}});
  assert.match(review,/룩 보드 1장/);assert.match(review,/<b>질감<\/b>/);assert.match(review,/Rough glass/);assert.match(review,/<audio controls preload="metadata" src="\/api\/client-projects\/p1\/studio\/media\/v1">/);
  assert.doesNotMatch(review,/올린 뒤 꾸러미가 바뀌었어요/);
  const moved=deskModel(staffProject({draftKit:{revision:4,look:[],sound:null}}));
  assert.match(dialogContent('desk-review',{pending:moved.pending,round:2}),/올린 뒤 꾸러미가 바뀌었어요\. 올린 때 모습으로 보내요/);
  // 보내기 창
  const send=extra=>dialogContent('desk-send',{count:2,kind:'images',paid:true,review:true,oneLine:'한 문장',...extra});
  assert.match(send({kit:{look:3,sound:true,trMissing:false,cutInLook:false}}),/룩 보드 3장과 가편집 소리도 함께 올려요/);
  assert.match(send({kit:{look:0,sound:false}}),/룩 보드와 가편집 소리는 없어요/);
  assert.match(send({kit:{look:1,sound:false,trMissing:true}}),/번역이 빠졌어요/);
  assert.match(send({kind:'script',kit:{look:1,sound:false,cutInLook:true}}),/글 콘티 판으로는 보낼 수 없어요/);
  // 결제 전이라 장면 이미지 판이 글 콘티 판으로 나가는 경우에도 알리고, 결제 뒤 고를 수 있으면 고를 때 막힌다고 알린다(CB4)
  assert.match(send({flow:true,paid:false,kit:{look:1,sound:false,cutInLook:true}}),/글 콘티 판으로는 보낼 수 없어요/);
  assert.match(send({flow:true,paid:true,kit:{look:1,sound:false,cutInLook:true}}),/글 콘티 판으로 보내기를 고르면 막혀요/);
  assert.doesNotMatch(send({flow:true,paid:true,kit:{look:1,sound:false,cutInLook:false}}),/막혀요|보낼 수 없어요/);
  assert.doesNotMatch(send({}),/룩 보드/,'꾸러미를 모르는 서버면 줄이 없다');
  // 데스크 보낸 판: 칸 의견 한 줄씩
  const sentProject=project({rounds:[round({feedbackAt:at,changes:2,parts:[{part:'look',status:'changes',text:'색을 따뜻하게'},{part:'sound',status:'confirmed',text:''}]})]});
  const desk=deskView({...deskModel(sentProject),queue:[],canEdit:true},{bar:false});
  assert.match(desk,/룩 보드 의견: 색을 따뜻하게/);assert.match(desk,/가편집 소리: 좋아요/);
});

test('가편집 소리가 재생 도중 끊기면 8초 뒤 멈춘 자리에서 소리 없이 잇고, 기기 쪽에서 멈춘 소리는 멈춤으로 다루며, 다른 탭에 다녀온 시간은 세지 않는다(12-19 검수 GA1 · A1)',async()=>{
  const {draftClockStep,draftSoundGone,draftPausedAt,DRAFT_SOUND_WAIT}=await import('./public/pulse-app/film-views.mjs');
  // mountDraft의 한 걸음과 같은 차례로 돈다: 시계 → 소리 보기 → held. frames는 [지난 시간(ms), 소리 상태].
  const run=(frames,{from=0}={})=>{
    let now=1000,held=from,voiced=true,startTime=now-from*1000;const watch={waited:0,last:now},log=[];
    for(const [gap,audio] of frames){
      now+=gap;const step=draftClockStep({voiced,audio,now,startTime,held}),gone=draftSoundGone({voiced,step,held,watch,now});
      if(step.wait)startTime=now-held*1000;else held=step.time;
      if(gone){voiced=false;startTime=now-held*1000;}
      log.push({at:now,gone,time:step.time});
    }
    return {log,gone:log.filter(row=>row.gone),end:log.at(-1),voiced};
  };
  const sound=(currentTime,more={})=>({readyState:4,seeking:false,paused:false,ended:false,currentTime,...more}),still=(count,audio)=>Array.from({length:count},()=>[100,audio]);
  const playing=Array.from({length:30},(_,i)=>[100,sound((i+1)/10)]);
  // ① 3초까지 나다가 자료가 끊긴다(시각이 멈추고 readyState만 내려간다): 8초까지는 3초에 머물고, 그 뒤 3초에서 이어 간다
  for(const [name,audio] of [['자료가 끊김',sound(3,{readyState:2})],['정보만 남음',sound(3,{readyState:1})],['고른 자리로 못 옮김',sound(3,{readyState:1,seeking:true})]]){
    const cut=run([...playing,...still(130,audio)]);
    assert.equal(cut.gone.length,1,name+': 한 번만 포기한다');assert.equal(cut.voiced,false);
    const waited=cut.gone[0].at-cut.log[29].at;assert.ok(waited>DRAFT_SOUND_WAIT&&waited<=DRAFT_SOUND_WAIT+200,name+' '+waited);assert.equal(cut.gone[0].time,3,name+': 멈춘 자리에서 잇는다');
    assert.ok(Math.abs(cut.end.time-(3+(cut.end.at-cut.gone[0].at)/1000))<0.001,name+': 되감기거나 건너뛰지 않고 화면 시계로 간다');
  }
  // ② 잠깐(5초) 끊겼다 돌아오면 소리를 놓지 않고, 앞의 기다림을 다음 끊김에 더하지 않는다
  const back=run([...playing,...still(50,sound(3,{readyState:2})),[100,sound(3.1)],...still(50,sound(3.1,{readyState:2})),[100,sound(3.2)]]);
  assert.equal(back.gone.length,0);assert.equal(back.voiced,true);assert.equal(back.end.time,3.2);
  // ③ 다른 탭에 1분 다녀온 것은 한 걸음이다: 돌아온 첫 걸음에 소리가 아직 그대로여도 포기하지 않는다
  const away=run([...playing,[60000,sound(3,{readyState:2})],[100,sound(3.1)]]);assert.equal(away.gone.length,0);assert.equal(away.end.time,3.1);
  // 아직 시작하지 못한 소리도 8초 뒤 고른 자리에서 소리 없이 간다
  const never=run(still(90,sound(20,{readyState:0,paused:true})),{from:20});assert.equal(never.gone.length,1);assert.equal(never.gone[0].time,20);
  // ④ 기기 쪽에서 멈추면(이어폰 단추 · 전화) 소리의 pause 신호를 받아 소리가 멈춘 자리에서 화면도 멈춘다. 화면 갱신이 한 번도 없었어도(held 0) 소리 시각을 쓴다
  const signal=(more={},state={})=>draftPausedAt({playing:true,voiced:true,held:0,audio:{...sound(3,{paused:true}),isConnected:true,...more},...state});
  assert.equal(signal(),3);assert.equal(signal({readyState:0},{held:20}),20,'소리 정보 전이면 보이던 자리');
  for(const [name,got] of [['화면의 멈춤 단추',signal({},{playing:false})],['소리 없이 잇기',signal({},{voiced:false})],['끝까지 난 소리',signal({ended:true})],['이미 다시 누른 소리',signal({paused:false})],['사라진 화면',signal({isConnected:false})]])assert.equal(got,null,name);
  // 연결: 재생이 이 눈금을 쓴다
  const {readFile}=await import('node:fs/promises');const film=await readFile(new URL('./public/pulse-app/film-views.mjs',import.meta.url),'utf8');
  assert.ok(film.includes("gone=draftSoundGone({voiced,step,held,watch,now});if(step.wait)startTime=now-held*1000;else held=time;if(gone){broken=true;audio.pause();silent(held,")&&film.includes("audio?.addEventListener('pause',()=>{const time=draftPausedAt({playing,voiced,audio,held});if(time===null)return;if(time<total)standAt(time);stop();});"));
  // 휴대폰에서 그림이 화면을 채운 동안에도 안내가 보이게 그림 위에 같은 글을 세운다
  assert.match(draftView(draftModel(project())),/data-cut-view>.*data-cut-notice aria-hidden="true" hidden/s);
  assert.ok(film.includes("for(const box of [$('[data-kit-msg]'),$('[data-cut-notice]')])"));
  const css=await readFile(new URL('./public/pulse-app/film.css',import.meta.url),'utf8'),sheet=css.slice(css.lastIndexOf('@media',css.indexOf('.sx-draft[data-zoom] .sx-cut-view{position:fixed')),css.indexOf('html.has-cut-zoom{overflow:hidden}'));
  assert.match(sheet,/\.sx-draft\[data-zoom\] \.sx-cut-notice:not\(\[hidden\]\)\{display:block;/,'가득 찬 화면에서 안내가 실제로 보이는 규칙');assert.ok(css.includes('\n.sx-cut-notice{display:none}'),'그 밖에서는 가편집 칸의 안내만');
});

test('구현 검수 고침: 가편집 시계는 소리를 기다리는 동안 고른 자리에 서고, 소리 끝 뒤의 컷은 소리 없이 잇고, 크게 보기 뒤 화면은 잠갔다가 잠근 것만 푼다',async()=>{
  const {draftClockStep,draftPastSound,holdBehind,DRAFT_SOUND_WAIT}=await import('./public/pulse-app/film-views.mjs');
  // 넷째 컷(20초)을 골랐는데 소리 정보가 늦게 오는 경우: 6초가 지나도 화면은 20초에 머문다(GA1 · CA5 — 먼저 가다가 되감기지 않는다)
  const start=1000,held=20,startTime=start-20000;
  assert.deepEqual(draftClockStep({voiced:true,audio:{readyState:0,seeking:false,paused:false,currentTime:20},now:start+6000,startTime,held}),{time:20,wait:true},'메타데이터 전에는 고른 자리에 머문다');
  assert.deepEqual(draftClockStep({voiced:true,audio:{readyState:1,seeking:true,paused:false,currentTime:0},now:start+6500,startTime,held}),{time:20,wait:true},'고른 자리로 옮기는 중에도 머문다');
  assert.deepEqual(draftClockStep({voiced:true,audio:{readyState:4,seeking:false,paused:false,currentTime:20.4},now:start+7000,startTime,held}),{time:20.4,wait:false},'소리가 나면 소리 시각을 따른다');
  assert.deepEqual(draftClockStep({voiced:false,audio:{readyState:0,seeking:false,paused:true,currentTime:0},now:start+3000,startTime,held}),{time:23,wait:false},'소리 없이 갈 때는 화면 시계');
  assert.ok(DRAFT_SOUND_WAIT>=5000&&DRAFT_SOUND_WAIT<=15000,'소리 정보를 기다리는 한도');
  // 소리 끝 뒤 판정: 15초 소리에 20초 컷은 끝 뒤, 길이를 모르면 판정하지 않는다(CA2 · GA1)
  assert.equal(draftPastSound({duration:15},20),true);
  assert.equal(draftPastSound({duration:15},10),false);
  assert.equal(draftPastSound({duration:NaN},20),false);
  assert.equal(draftPastSound(null,20),false);
  // 크게 보기 뒤 화면 잠금(GA3): 창에서 body까지 형제를 잠그고, 이미 잠긴 것과 알림 자리는 건드리지 않으며, 풀 때는 잠근 것만 푼다
  const node=(name,{inert=false,notice=false}={})=>({name,inert,parentElement:null,children:[],matches:selector=>notice&&selector.includes('.notice')});
  const tie=(parent,...kids)=>{parent.children=kids;for(const kid of kids)kid.parentElement=parent;};
  const body=node('body'),main=node('main'),header=node('header'),dialog=node('dialog',{inert:true}),toast=node('toast',{notice:true}),stage=node('stage'),box=node('box');
  tie(body,header,main,dialog,toast);tie(main,stage,box);
  const behind=[];
  holdBehind(box,behind,true,body);
  assert.deepEqual(behind.map(item=>item.name).sort(),['header','stage']);
  assert.ok(header.inert&&stage.inert&&!box.inert&&!main.inert&&!toast.inert);
  holdBehind(box,behind,false,body);
  assert.ok(!header.inert&&!stage.inert&&behind.length===0);assert.equal(dialog.inert,true,'원래 잠겨 있던 것은 그대로');
  // 연결: 재생과 크게 보기가 이 함수들을 쓴다. app.mjs는 브라우저 전용이라 글로 본다
  const {readFile}=await import('node:fs/promises');
  const film=await readFile(new URL('./public/pulse-app/film-views.mjs',import.meta.url),'utf8'),app=await readFile(new URL('./public/pulse-app/app.mjs',import.meta.url),'utf8');
  assert.ok(film.includes('const past=draftPastSound(audio,from);')&&film.includes('draftClockStep({voiced,audio,now,startTime,held})')&&film.includes('lockBehind=on=>holdBehind(box,behind,on)')&&film.includes('box.hidden=false;lockBehind(true);')&&film.includes('box.hidden=true;lockBehind(false);'));
  // 못 읽은 소리는 누를 때 한 번 더 불러 보고(CA1 · GA4), 브라우저가 소리를 막으면 소리 없이 잇고(GA2), 앞 회차의 늦은 거절은 무시한다(카본)
  assert.ok(film.includes("if(audio&&broken){broken=false;try{audio.load();}catch{}}")&&film.includes("if(error?.name==='NotAllowedError'){silent(from,t('브라우저가 소리 재생을 막아서 소리 없이 흐름을 보여 드려요.'));return;}")&&film.includes("mine!==run||!playing||!voiced||error?.name==='AbortError'"));
  // 소리를 못 읽으면 화면에 보이던 시각에서 잇는다 — 다시 불러오다 실패한 소리의 0초로 되감기지 않게(카본 A4)
  assert.ok(film.includes("if(playing&&voiced)silent(held,t('소리를 불러오지 못했어요. 소리 없이 흐름을 보여 드려요.'));")&&film.includes('held=from;const watch={waited:0,last:performance.now()};'));
  // 다시 누른 올리기 기억(kitUploadMemory)을 쓰고 저장이 끝나면 지운다(CA3 · GA2 · GA3 · GA8). 편집 권한이 없으면 보내지 않는다(CA4)
  assert.ok(app.includes('kitUploadMemory({hash:fileSha256,upload:file=>uploadStaffMedia(file)})')&&app.includes('ids.push(await kitUpload(file))')&&app.includes('await kitUpload(file):picked')&&app.includes('kitUploads?.clear();')&&app.includes("mutate(()=>kitSaved(studioAction('draft_kit_save',kit)),{form:kitForm(),message})"));
  assert.ok(app.includes('{if(s.canEdit&&!s.demo)await draftKitSubmit(type,form,values);return;}')&&app.includes('{if(s.canEdit&&!s.demo)await draftKitMove('));
  // 빈 소리 파일은 알리고, 사진 상품은 소리 번역 빠짐을 세지 않고, 고칠 곳이 남으면 승인을 보내지 않는다(카본)
  assert.ok(app.includes("if(file&&!file.size){notice('빈 파일이에요. 다른 소리 파일을 골라 주세요.');return;}")&&app.includes('!photo&&!!kit.sound?.trMissing')&&app.includes("onApprove:(state,parts={})=>{"));
  assert.ok(film.includes("playAll(event.target.closest('[data-draft-do]'))"),'누른 단추로 초점을 돌려준다');
});

test('꾸러미 올리기 다시 누르기 기억: 내용까지 같은 파일만 올라간 자료를 다시 쓰고, 저장 뒤에는 모두 잊는다(구현 검수 GA3 · GA8)',async()=>{
  const sums=new Map(),sent=[];let next=0;
  const memory=kitUploadMemory({hash:async file=>sums.get(file)??'',upload:async file=>{sent.push(file.name);return `asset-${++next}`;}});
  const file=(name,sum,extra={})=>{const value={name,size:10,lastModified:1000,...extra};sums.set(value,sum);return value;};
  const a=file('질감.png','aaa'),again=file('질감.png','aaa'),other=file('질감.png','bbb'),blind=file('질감.png','');
  const first=await memory.put(a,'P1',[]);
  assert.equal(first,'asset-1');
  // 저장이 409로 막힌 뒤 같은 파일을 다시 고르면 올라간 자료를 쓴다
  assert.equal(await memory.put(again,'P1',[{id:'asset-1'}]),'asset-1');
  // 서버에 없는 자료는 다시 쓰지 않는다
  assert.equal(await memory.put(again,'P1',[]),'asset-2');
  // 이름 · 크기 · 시각이 같아도 내용이 다른 파일은 새로 올린다
  assert.equal(await memory.put(other,'P1',[{id:'asset-2'}]),'asset-3');
  // 지문을 못 만들면 다시 쓰지 않는다
  assert.equal(await memory.put(blind,'P1',[{id:'asset-3'}]),'asset-4');
  assert.equal(await memory.put(blind,'P1',[{id:'asset-4'}]),'asset-5');
  // 기억은 프로젝트마다 따로다
  assert.equal(await memory.put(again,'P2',[{id:'asset-5'}]),'asset-6');
  assert.equal(await memory.put(again,'P2',[{id:'asset-6'}]),'asset-6');
  // 저장이 끝나면 모두 잊는다 — 같은 파일도 다음에는 새로 올린다
  memory.clear();assert.equal(memory.size,0);
  assert.equal(await memory.put(again,'P2',[{id:'asset-6'}]),'asset-7');
  assert.equal(sent.length,7);
  // 브라우저 지문: 내용의 sha256, 지문을 못 만들면 빈 글
  assert.equal(await fileSha256(new Blob(['abc'])),'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(await fileSha256({arrayBuffer:async()=>{throw new Error('읽기 실패');}}),'');
});

test('룩 보드에서 두 장의 설명과 갈래를 바꾼 뒤 재정렬해도 서로 덮지 않고 저장 후에는 비운다',async()=>{
  const {readFileSync}=await import('node:fs'),{runInNewContext}=await import('node:vm');
  const src=readFileSync(new URL('./public/pulse-app/app.mjs',import.meta.url),'utf8');
  const drafts=new Map(),form={dataset:{form:'draft-kit'},elements:[],closest:()=>null};
  const ctx={drafts,draftKey:()=> 'kit',scope:{querySelectorAll:()=>[form]}};
  runInNewContext(src.slice(src.indexOf('function remember(event)'),src.indexOf('function clearDraft('))+src.match(/function clearDraft[^\n]+/)[0],ctx);
  const row=(id,name,value)=>({name,value,closest:q=>q==='form[data-form]'?form:q==='[data-remember-key]'?{dataset:{rememberKey:id}}:null});
  form.elements=[row('a','note','유리'),row('b','note','빛'),row('a','aspect','texture'),row('b','aspect','light')];
  for(const target of form.elements){ctx.remember({target});target.value='';}
  form.elements.reverse();ctx.restore(ctx.scope);
  assert.deepEqual(form.elements.map(el=>el.value),['light','texture','빛','유리']);
  ctx.clearDraft('kit',4);form.elements[2].value='저장한 설명';ctx.restore(ctx.scope);
  assert.equal(form.elements[2].value,'저장한 설명');
});
