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
const {draftKitPanel,kitImages,kitSounds,draftKitValues}=await import('./public/pulse-app/preview-view.mjs');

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

test('구현 검수 고침: 소리를 못 읽은 채 누르면 알리고, 소리 끝 뒤의 컷은 소리 없이 잇고, 다시 누른 올리기는 올라간 자료를 쓰며, 편집 권한이 없으면 꾸러미를 보내지 않는다',async()=>{
  const {readFile}=await import('node:fs/promises');
  const film=await readFile(new URL('./public/pulse-app/film-views.mjs',import.meta.url),'utf8'),app=await readFile(new URL('./public/pulse-app/app.mjs',import.meta.url),'utf8');
  // 미리 읽다 못 불러온 소리는 누를 때 한 번 더 불러 보고, 또 못 읽으면 error가 소리 없이 잇고 알린다(CA1, 아스트라 GA4)
  assert.ok(film.includes("if(audio&&broken){broken=false;try{audio.load();}catch{}}")&&film.includes("audio?.addEventListener('error',()=>{broken=true;if(playing&&voiced)silent(audio.currentTime||0,t('소리를 불러오지 못했어요. 소리 없이 흐름을 보여 드려요.'));});"),'못 불러온 소리는 다시 불러 보고 알린다(CA1)');
  assert.ok(film.includes('from>=audio.duration-0.05')&&film.includes('if(audio&&!broken&&!past){')&&film.includes('silent(Math.max(audio.currentTime||0,voicedFrom))'),'소리 끝 뒤에서 시작하면 앞 컷으로 되돌아가지 않는다(CA2)');
  assert.ok(app.includes('ids.push(await kitUpload(file))')&&app.includes('await kitUpload(file):picked'),'다시 누른 올리기는 같은 파일을 또 올리지 않는다(CA3)');
  assert.ok(app.includes('{if(s.canEdit&&!s.demo)await draftKitSubmit(type,form,values);return;}')&&app.includes('{if(s.canEdit&&!s.demo)await draftKitMove('),'편집 권한이 없으면 꾸러미를 보내지 않는다(CA4)');
  // 카본: 앞 회차의 늦은 재생 거절은 무시하고, 길이를 모르는 소리는 길이를 안 뒤 고른 컷으로 옮긴다.
  // 아스트라 GA2: 브라우저가 소리를 막으면 멈추지 않고 소리 없이 흐름을 잇는다(다음에 누르면 다시 소리를 틀어 본다)
  assert.ok(film.includes("mine!==run||!playing||!voiced||error?.name==='AbortError'")&&film.includes("if(from>0&&audio.readyState<1)audio.addEventListener('loadedmetadata'")&&film.includes("if(error?.name==='NotAllowedError'){silent(from,t('브라우저가 소리 재생을 막아서 소리 없이 흐름을 보여 드려요.'));return;}"));
  // 아스트라 GA3: 룩 보드를 크게 보는 동안 뒤 화면은 inert로 잠그고, 닫으면 잠근 것만 푼다
  assert.ok(film.includes("box.hidden=false;lockBehind(true);")&&film.includes("box.hidden=true;lockBehind(false);")&&film.includes("for(const node of behind)node.inert=false;"),'크게 보기 뒤 화면 잠금');
  assert.ok(film.includes("playAll(event.target.closest('[data-draft-do]'))"),'누른 단추로 초점을 돌려준다');
  // 카본: 빈 소리 파일은 고른 소리로 바꿔치지 않고 알리며, 사진 상품은 소리 번역 빠짐을 세지 않는다. 고칠 곳이 남으면 승인을 보내지 않는다
  assert.ok(app.includes("if(file&&!file.size){notice('빈 파일이에요. 다른 소리 파일을 골라 주세요.');return;}")&&app.includes('!photo&&!!kit.sound?.trMissing')&&app.includes("onApprove:(state,parts={})=>{"));
});
