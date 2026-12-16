import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {CASTING_MODELS} from './public/pulse-app/casting-catalog.mjs';
import {CASTING_OPTIONS,CASTING_BOOK_URL,CASTING_VOICE_NOTE,castingFromForm,takeCastingValues,castingSummary,castingView,castingPhotos,normalizeDemoCasting} from './public/pulse-app/casting-view.mjs';
import {normalizeCastingSelection} from './pulse-strategy.mjs';
import {strategyView,strategyHistory} from './public/pulse-app/strategy-view.mjs';
import {createDemoSession} from './public/pulse-app/demo.mjs';


// 11-03 목소리는 뺐다(유호님 「둘 다 전부 빼기」): 옛 화면·저장본이 보내는 목소리 A·B·C는 서버와 체험판 모두 받되 빈 값으로 둔다.
test('demo casting and server use matching options, drop a legacy voice the same way and reject invalid combinations',()=>{
  for(const model of CASTING_MODELS)for(const voice of ['','A','B','C']){
    const selection={modelId:model.id,voice};assert.deepEqual(normalizeDemoCasting(selection),normalizeCastingSelection(selection));assert.equal(normalizeDemoCasting(selection).voice,'');
  }
  assert.deepEqual(normalizeDemoCasting({voice:'A'}),normalizeCastingSelection({voice:'A'}),'a legacy voice without a model is dropped, not refused');assert.equal(normalizeCastingSelection({voice:'A'}).voice,'');
  for(const [key,{values}]of Object.entries(CASTING_OPTIONS))for(const value of Object.keys(values))assert.deepEqual(normalizeDemoCasting({[key]:value}),normalizeCastingSelection({[key]:value}));
  for(const invalid of [{voice:'D'},{voice:7},{modelId:'unlisted'},{hair:'unknown'},{notes:'bad\u0000'},{notes:'x'.repeat(1001)},{unexpected:'secret'}]){assert.throws(()=>normalizeDemoCasting(invalid));assert.throws(()=>normalizeCastingSelection(invalid));}
});
test('read-only fields still produce an accurate selection and submission strips only casting UI keys',()=>{
  const form={elements:[{name:'cast_modelId',type:'radio',value:'F12',checked:true,disabled:true},{name:'cast_modelId',type:'radio',value:'M11',checked:false,disabled:true},{name:'cast_voice',type:'radio',value:'B',checked:true,disabled:true},{name:'cast_notes',type:'textarea',value:'메모',disabled:true}]};
  assert.equal(castingFromForm(form).modelId,'F12');assert.equal(castingFromForm(form).voice,'B');
  const values={product:'기존 제품',cast_modelId:'F12',cast_voice:'B',cast_notes:'메모'},selection=takeCastingValues(values);
  assert.deepEqual(values,{product:'기존 제품'});assert.equal(selection.modelId,'F12');assert.equal(selection.voice,'B');
});
test('every casting-book model portrait (seventeen), four photos of the chosen model, no voices, no film slots and escaped notes appear in summaries',()=>{
  const selection=normalizeDemoCasting({modelId:'F12',voice:'B',jacket:'blazer',notes:'<img src=x onerror=alert(1)>'});
  const html=castingView(selection);assert.equal((html.match(/class="casting-model-card"/g)||[]).length,17);assert.equal(CASTING_MODELS.length,17);assert.equal((html.match(/alt="[^"]+ 대표 사진" loading="lazy"/g)||[]).length,17);assert.match(html,/모델 선택 <small>17명<\/small>/);assert.doesNotMatch(html,/대표 사진 준비 중|음성 샘플 준비 중/);assert.doesNotMatch(html,/영상 준비 중|casting-media-pending|영상은 만들고 있어요/);assert.equal((html.match(/class="casting-photo" data-action="image"/g)||[]).length,4);assert.doesNotMatch(html,/<audio|voice-play|cast_voice|인터뷰 원음/);assert.doesNotMatch(html,/<video|src=""/);assert.doesNotMatch(castingSummary(selection),/<img/);
  const project={studio:{strategy:{revision:2,data:{castingSelection:selection},history:[{revision:1,data:{castingSelection:selection}}]}}};
  assert.match(strategyView({project,mode:'staff',canEdit:false}),/카린/);assert.match(strategyHistory(project),/블레이저/);assert.doesNotMatch(castingView(selection,{editable:false}),/type="submit"/);
});
test('demo saves casting without network, reloads it and keeps an earlier selection in history',async()=>{
  const values=new Map(),storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
  let demo=createDemoSession({storage}),project=demo.snapshot().project;
  const selection=normalizeDemoCasting({modelId:'F13',voice:'B',hair:'wave',jacket:'blazer',notes:'합성 테스트'});
  await demo.request('/pulse/api/studio',{method:'POST',body:{action:'save_strategy',revision:project.revision,strategy:{...project.studio.strategy.data,castingSelection:selection}}});
  demo=createDemoSession({storage});project=demo.snapshot().project;assert.deepEqual(project.studio.strategy.data.castingSelection,selection);
  await demo.request('/pulse/api/studio',{method:'POST',body:{action:'save_strategy',revision:project.revision,strategy:{...project.studio.strategy.data,castingSelection:{...selection,modelId:'M11',voice:''}}}});
  assert.deepEqual(demo.snapshot().project.studio.strategy.history.at(-1).data.castingSelection,selection);
});

// 12-10 옛 스톡모델 삭제 후속(GA2): 체험 저장본의 제작 설계 · 이전 판에 지운 모델 ID가 남아 있어도 그 모델 칸만 비우고 진행 기록을 지킨다.
// 처음 보내는 지운 모델 ID는 여전히 받지 않는다. 제어문자 같은 이상한 값은 예전처럼 저장본 전체를 버린다.
test('demo restores a saved trial whose plan and history still name a deleted model, clearing only that model and keeping the progress',async()=>{
  const values=new Map(),storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
  let demo=createDemoSession({storage}),project=demo.snapshot().project;
  await demo.request('/pulse/api/studio',{method:'POST',body:{action:'save_preferences',revision:project.revision,preferences:{...project.studio.preferences,mood:'따뜻한, 차분한'}}});
  project=demo.snapshot().project;
  await demo.request('/pulse/api/studio',{method:'POST',body:{action:'save_strategy',revision:project.revision,strategy:{...project.studio.strategy.data,scheduleNotes:'체험 메모 그대로',castingSelection:normalizeDemoCasting({modelId:'F13',hair:'wave',notes:'합성 메모'})}}});
  const key=[...values.keys()][0],saved=JSON.parse(values.get(key));
  saved.project.studio.strategy.data.castingSelection.modelId='F01';
  for(const previous of saved.project.studio.strategy.history){previous.data.castingSelection={...previous.data.castingSelection,modelId:'M02',hair:'wave',makeup:'natural',notes:'이전 판 메모'};previous.data.scheduleNotes='이전 판 일정';}
  values.set(key,JSON.stringify(saved));
  const historyBefore=structuredClone(saved.project.studio.strategy.history);
  demo=createDemoSession({storage});project=demo.snapshot().project;
  assert.equal(project.studio.preferences.mood,'따뜻한, 차분한','the taste the visitor left survives');
  assert.equal(project.studio.strategy.data.scheduleNotes,'체험 메모 그대로');assert.equal(project.studio.strategy.revision,saved.project.studio.strategy.revision);
  assert.deepEqual(project.studio.strategy.data.castingSelection,{...normalizeDemoCasting({modelId:'F13',hair:'wave',notes:'합성 메모'}),modelId:''},'only the deleted model id is cleared');
  assert.ok(project.studio.strategy.history.length>0);for(const previous of project.studio.strategy.history)assert.equal(previous.data.castingSelection.modelId,'');
  // GA2: 이전 판은 지운 모델 ID만 비우고 메모 · 스타일 · 판 번호 같은 다른 칸은 원형 그대로 둔다.
  assert.equal(project.studio.strategy.history.length,historyBefore.length);
  project.studio.strategy.history.forEach((previous,i)=>assert.deepEqual(previous,{...historyBefore[i],data:{...historyBefore[i].data,castingSelection:{...historyBefore[i].data.castingSelection,modelId:''}}},'history '+i+' keeps every other field'));
  await assert.rejects(demo.request('/pulse/api/studio',{method:'POST',body:{action:'save_strategy',revision:project.revision,strategy:{...project.studio.strategy.data,castingSelection:{...project.studio.strategy.data.castingSelection,modelId:'F01'}}}}),{status:400});
  const broken=JSON.parse(values.get(key));broken.project.studio.strategy.data.castingSelection.modelId='F01\u0000';values.set(key,JSON.stringify(broken));
  assert.notEqual(createDemoSession({storage}).snapshot().project.studio.strategy.data.scheduleNotes,'체험 메모 그대로','a control character is still not a model id');
});

// 11-03 목소리 단계(04 목소리 · A/B/C · 듣기)를 거두고 그 자리에 한 줄만 둔다. 단계 번호는 01~04로 이어지고, 옛 저장본에 목소리 값이 있어도
// 요약 · 저장한 선택 · 고객 확인 화면 · 이전 판 어디에도 목소리 줄이 나오지 않는다.
test('the voice step is replaced by one line, the steps run 01 to 04, and no summary or review screen shows a voice row',()=>{
  assert.equal(CASTING_VOICE_NOTE,'목소리는 광고 장면에 맞춰 연기로 만들고, 시안 단계에서 들려 드려요.');
  for(const modelId of ['',...CASTING_MODELS.map(model=>model.id)])for(const editable of [true,false]){
    const html=castingView(normalizeDemoCasting({modelId,voice:modelId?'C':''}),{editable}),label=(modelId||'none')+(editable?'':' saved');
    assert.deepEqual(Array.from(html.matchAll(/<span>(0\d)<\/span>/g),match=>match[1]),['01','02','03','04'],label);
    assert.equal(html.split(CASTING_VOICE_NOTE).length-1,1,label);
    assert.match(html,/<p class="small casting-voice-note">목소리는 광고 장면에 맞춰 연기로 만들고, 시안 단계에서 들려 드려요\.<\/p>\s*<section class="casting-step"><h4><span>04<\/span> 액세서리<\/h4>/,label);
    assert.doesNotMatch(html,/목소리 A · B · C|목소리는 나중에|data-casting-voices|casting-voice-options|cast_voice|<audio|voice-play|<dt>목소리<\/dt>|undefined/,label);
  }
  // 옛 저장본: 목소리 B가 남은 선택도 요약에는 목소리 줄 없이 나온다.
  const legacy={modelId:'F12',hair:'look-2',makeup:'natural',jacket:'none',top:'tshirt',bottom:'denim',voice:'B',earrings:'none',ring:'none',notes:''};
  const summary=castingSummary(legacy);assert.match(summary,/<dt>헤어<\/dt><dd>슬릭 하이 포니테일<\/dd>/);assert.doesNotMatch(summary,/목소리|undefined/);
  assert.deepEqual(Array.from(summary.matchAll(/<dt>([^<]+)<\/dt>/g),match=>match[1]),['모델','헤어','옷','메이크업','자켓','상의','하의','귀걸이','반지']);
  const project={studio:{strategy:{revision:2,data:{castingSelection:legacy},request:{strategyRevision:2},confirmation:null,history:[{revision:1,data:{castingSelection:legacy}}]}}};
  for(const view of [strategyView({project,mode:'customer'}),strategyView({project,mode:'staff',canEdit:false}),strategyView({project,mode:'staff',canEdit:true}),strategyHistory(project)]){
    assert.doesNotMatch(view,/<dt>목소리<\/dt>|목소리 A · B · C|cast_voice|<audio|voice-play|의상 · 목소리|undefined/);
  }
});

// 12-15 두 팀의 대표 사진, 전신, 첫 의상 24장은 현역 명단의 캐스팅북 출력과 바이트 단위로 대조했다.
// Portraits: the casting book's site/img/<code>/hero-s.webp for the two idol teams (F08~F11 · M07~M10, 11-03; M07~M10 replaced by SWELL 12-07, F08~F11 redesigned as OPALIN v5 12-08)
// and the second girl and boy groups RIVET (F12~F15) and NOCTIN (M11~M14), added 12-08. 12-15: F08 joined RIVET and the eight team members took the new casting-book bytes (F15 retired, kept for old rooms). The twelve old stock models (M01·M02·M04~M06·F01~F07) were removed 12-09 (29 → 17). No cross-model substitutions or transcoding.
const PORTRAIT_SHA256={
  "assets/casting/f08.webp": "a1622b3127fc5d5bd9678ea4c4a0326cb05850c92b60b90bad9ccd347d12d27d",
  "assets/casting/f09.webp": "d198f7cc0d4dddb509c3c6dea826e5ad396357d2f61438a9d5a41f59d9bfb3ff",
  "assets/casting/f10.webp": "885cd7108d5eabddd37a66739dc09060c34e13ece5b614fd70020917df7b76b8",
  "assets/casting/f11.webp": "9b861721e99c69c2c5574d31a9b4163fa52e69d6c2ab69ff51d890cfbd0164a2",
  "assets/casting/m07.webp": "5c7e40d657458622a7c554fe2d7b1ef9fd9cdeeecfb1a97d69aec9e70e1f3ae8",
  "assets/casting/m08.webp": "84227f3ccf8cc3a2eb5fe556756d1c72a13bab76597b2fd2bf4dae3e6ca2597f",
  "assets/casting/m09.webp": "6171a4a1fff2c3d9b35eacc9f1ad371e95f030e48787f11e6167f89a68ef7a5e",
  "assets/casting/m10.webp": "7e7bb5ec03cdc75565c60f09166274e55fb022a8a3aa3d51650456ebf445c6d9",
  "assets/casting/f12.webp": "40d125db46a2f8d21de9803b1901a1ea0c94a0da8a7d0e62ea866f344e0a5ea2",
  "assets/casting/f13.webp": "7b91a52b32384c99420a57531440999b4452796f507119c76fb409ff8bc8e5c5",
  "assets/casting/f14.webp": "d5b55b51e47d4fdf276b660c0b410fac4a3a4239410dca474b10788ddc10d681",
  "assets/casting/f15.webp": "6f2061408dda6c7909806998abb2011f07668c18f85d64650ed88be4c8c09ea6",
  "assets/casting/m11.webp": "5da14bc3e01675b50cd5504d5121e0b200f1961f8e52d3d1d1b4d616ff9eb161",
  "assets/casting/m12.webp": "4582eed7192cea8dfbf5c0dc52c1bed407121ea7ab321f87414efa8ec427dc4d",
  "assets/casting/m13.webp": "7925b5adcff38e754330a7f3a2698c840cebbd3ae140d33b35ab2024271058e8",
  "assets/casting/m14.webp": "71e9d4d856593e24a698fe069d758a45d8129dab756ea84bb113b282d276f342"
};

test('portraits keep their approved bytes and no model carries voices',async()=>{
  for(const model of CASTING_MODELS){
    assert.ok(model.image,model.id+' portrait');
    // 10-22 모델은 사진만: 광고·런웨이 영상 칸과 작품 칸이 없다(완성 광고는 films-view.mjs). 11-03부터 목소리 칸도 없다.
    assert.equal('videos' in model||'works' in model,false,model.id+' has no film slots');assert.equal(model.photos.length,4,model.id+' photos');
    assert.equal('voices' in model||'voiceNote' in model,false,model.id+' has no voices');
    const html=castingView(normalizeDemoCasting({modelId:model.id}));
    assert.doesNotMatch(html,/<audio|voice-play|cast_voice|casting\/voice\/|autoplay/,model.id);
  }
  assert.equal(CASTING_MODELS.find(m=>m.id==='F12').image,'./assets/casting/f12.webp');
  for(const [relative,expected]of Object.entries(PORTRAIT_SHA256)){
    const bytes=await readFile(new URL('./public/pulse-app/'+relative,import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),expected,relative);
  }
  // 옛 목소리 샘플의 보관 확인은 저장소 뿌리 시험 tests/pulse-app-voice-archive.test.mjs에 있다(회사 판 원천은 파일을 지우지 못해 옛 자리에 남고, 공개 목록에서만 빠진다).
});

// 10-22 모델은 사진만(유호님): 모델 칸은 그 모델의 사진 넉 장(전신·룩 둘·장면)만 — 캐스팅북 빌드 site/img/<코드>/<컷>-s.webp와 같은 바이트.
const PHOTO_SHA256={
  "m03-context.webp": "e827cbea8b4a7573a0075e93b3e1bc2ea37aa3d4316f5cfea188df9daba9a7f3",
  "m03-fullbody.webp": "ce9c979feabbf7feae2ce0573594a4ba3b68c46a0bce63b2a94e753cb864be53",
  "m03-look-1.webp": "bbb2abf98a24f60ce859613d9b806d88f92e1ff0f14623e851acaaacbf89fa88",
  "m03-look-2.webp": "2a9a136c96c719f1a1e2a6567ede5bbc70f87e44b5b1a375c584fa38b711da89",
  "f08-context.webp": "42e434b1cbf8608bfc79bd46cb4954c48fd68d9fc6d1428cb32d0a13e625d609",
  "f08-fullbody.webp": "3ae5f2e4f7a50fbbfb6ae0f82725dd755626cfa86f9f9506f943dd0ffb67f5da",
  "f08-look-1.webp": "a9c6bd3d74a5acf797c906d67ae6f118308d3a634f5cf6ee0f7a34ac16464397",
  "f08-look-2.webp": "22a3457088b2c3ab8a01099a039e3ce983153cbc38d11df452628336ea10c92c",
  "f09-context.webp": "ed45c1af8ce6ea53adace8d1f5d1829f38201a583c89048f40768a8d43a12a02",
  "f09-fullbody.webp": "3ad17e6043b899c8ffcd8f83a909df886d2ad529b4ceda543a2cf2c9231c0cb3",
  "f09-look-1.webp": "9d9ce0c7a54f20379d28788356c5f11e163ec668664c0fb97246713cc23d4b5c",
  "f09-look-2.webp": "e0d78cb7ca2302534b5cf532263adf73986d183caad462cd1c90f4686cdbfb75",
  "f10-context.webp": "e66cac3d9c5790d3360b8c01172b5c03e2358161184ea06175e274ecbac78656",
  "f10-fullbody.webp": "eeeb6aa0fd218e8704d0f499df8cd293543360521ca8a68ac884133b77ce7427",
  "f10-look-1.webp": "ad2e80e282695104c1f09e23197a421e3ecc792a490e9032be8a383d1b917e49",
  "f10-look-2.webp": "48fd2abd3b9a819ed7f55093342f3448931b5f8b521702e02661ea2e693eab6d",
  "f11-context.webp": "37cb3b6f438b6c862326bdfb891c75a07ead98fb93c002638909f88579b59ed6",
  "f11-fullbody.webp": "560ee972e2e3bf2b3b48f7f6a132b98ddbc8af7d39aab702ffe55ccc5d5f6f2a",
  "f11-look-1.webp": "8108817f4432af5498a730732bdfa8b8903801ed391acf76097551cd24933171",
  "f11-look-2.webp": "edad9cfe48b5c6f169d6b558fcb68951bbd04e62124b1c4eae990c2e56fb3d5a",
  "m07-context.webp": "7ecc4cd0b654645592ecff46abc6f28651ee1a1d601798bf2e8f84647e6473e5",
  "m07-fullbody.webp": "cb0b2017ad9d1312678c88afde939353d9293ba7fccc23c69c759bacb6b9bf46",
  "m07-look-1.webp": "a05731de7e8d651b0ae9c3aac4c849637ac8e7121ddfdade431f5e2ea7b22b64",
  "m07-look-2.webp": "564b0d835dd95a4e2d658a88fd615223b90a353e69e8e3567c5133a9b4f07eab",
  "m08-context.webp": "da9a6cb48cdfb783ec4229f05aa1f2eb6c9432e8b1ac8c342a6db616ce0ae06a",
  "m08-fullbody.webp": "57c8028b59ea8e1cf417d88d3b82e93d003b57e919b69efad305d9357bc0c838",
  "m08-look-1.webp": "be03136f7ad0cc5bb86bbac058d7a91425146cb7e2e494ebcafde9e938f0c46b",
  "m08-look-2.webp": "297b36d636fc5b2c1af702b7c2421472e0ec7894152b6db92a4b63afe27b52cb",
  "m09-context.webp": "9e6df52f5466ccba8a2b184834fbd3e4736332c2445cad10cec9d5bed1cc25cb",
  "m09-fullbody.webp": "53dfba0c5e50db540e02955cc18379cad5dd8dbc3cff5fc90e37c2be2c08d436",
  "m09-look-1.webp": "d1a1904a2e650424bc668702b5a2450a8d14bdd234d9a5e8f6ea9d4689516853",
  "m09-look-2.webp": "70acaf55d7bbeedc20a07ba38004312b5e6ee7aaf5381b73fd1991e704508e3f",
  "m10-context.webp": "2dcf05b163bd46a1edb3bb2a29d665723e06482bd407a037f74e81979c040cc6",
  "m10-fullbody.webp": "637bd40d13292107aa47fb5fcf49f9e89af3ada55f590e3b944367c9a32f81c6",
  "m10-look-1.webp": "00384a04c03f96a895c45312a5ef444a4e1583b96069bc767ade99fb54a0e54b",
  "m10-look-2.webp": "dd683df3183150fc712f64200873b0ff64f87b5235cf2b03db17d1dbda656a86",
  "f12-context.webp": "c8288c7848033c41893e72930f8af3df5a1254306b17879698309207e8f49543",
  "f12-fullbody.webp": "17c64c92c2390e02adeed2bdc607477743e242a85a0c58344570a8a5939fe04a",
  "f12-look-1.webp": "f818c40d70833f8f9303ad1bac733198a0ea4153dc32e55061d4540498111a04",
  "f12-look-2.webp": "2cb5266ffc4ac6cd02e37b4f41e7eef06d9008a91771591edc08a9e24d40a048",
  "f13-context.webp": "40e511a5c86dd72c4249322dabc9edcf0b080f67da352ae121eb13d1e6ecd124",
  "f13-fullbody.webp": "a68b0a0c9fe2adcbcd0dfb09f502140c0a13053444eae08cfedbbaf1025c04e3",
  "f13-look-1.webp": "019eb32c42ed8ce60b544f8e92acef388f891a2c92a36bdfb4fdc1883c1c3179",
  "f13-look-2.webp": "a6acad3848660f3030c1d97aec52db5a37b7865c0fa0667daba2a38e3679a04a",
  "f14-context.webp": "ee896e71ab95c817bdb2ed188552d268d70abe0429957bd138f4c603a81d5e56",
  "f14-fullbody.webp": "bfe3d8a359b12a1966c5f6f1e296851b38f9009c1f6d1c7a5108d0d55a9944dc",
  "f14-look-1.webp": "901a3625e569bd676cc8a5494a7b69c05812db93199e70f8fb92184f7ef3c33d",
  "f14-look-2.webp": "dcd601ebe71014c740b722588eaa89b108192b7b8e251dcc8e283da998152bd8",
  "f15-context.webp": "886e1109c21362dfd6fb3ba9ec9a1b89c789219bd445465f5febac89500909cb",
  "f15-fullbody.webp": "79c4ed116bc3c168c1222fa3faf131634b5aae1bbadf5ab51bfb899f95d84f31",
  "f15-look-1.webp": "0761f3d84666cf8111c68ae3de21a9e95b7af287313922f214ab355282a70351",
  "f15-look-2.webp": "2c31c0e2f9abb4f82f7e72f41d7834427616f560e86aad10cc65492de2cd5354",
  "m11-context.webp": "896b108cca7239ace8a71b007e9fce9ba08d8bac79c74950fe12d30130c26a34",
  "m11-fullbody.webp": "3435e197bd7b2abb134b8e306a05cfd6fdfec46ff2e98868a13841160276abb2",
  "m11-look-1.webp": "b3cc2a468d87cd9aa91f6d5c1682ad427d688bb73998609d989c789aa315aab3",
  "m11-look-2.webp": "51b01198d780984c734ac4c979708159a0723d623d242df6d3806fc00e7b0615",
  "m12-context.webp": "13af6c5c0fbf21772620898e59a46533c321891b1de938d1e4e495cb98037dd7",
  "m12-fullbody.webp": "4cb29c3388651c411f7a99750cd00dd00bf03434b7794a350cfd6b34cfc061f5",
  "m12-look-1.webp": "cf6bc74a9b437f9cc018c83d236651ed3064b0e85cf2d048c6e0570e159f41e7",
  "m12-look-2.webp": "a7419bd0006e6ea13ca79f6d3f7f393cb86f7081e06352bb2fcd0fbae38e27bb",
  "m13-context.webp": "6c0c5c2b2ccaf5b6334ce6adf09d06b91af995a5f2b020bdd08fc9af492941a7",
  "m13-fullbody.webp": "32c82b8717183d241a9c09c8aac54d2fa61efe8f30e796949624936e3556b824",
  "m13-look-1.webp": "720eba22c16df61571c81a3aaf5267b0d87250646c2183a707d072dda0881581",
  "m13-look-2.webp": "36b17db8f0df99f62a3e4543ae62950fd6919700bf02b33034f34b4d6bcf3443",
  "m14-context.webp": "1d19612154388e718d2f53956b7487025909ffa5ac9d36c49c3952202ff6b177",
  "m14-fullbody.webp": "4b1f70331a15cde690318171ed99bf81b4d49780d017cefc43a12c5bef161cc0",
  "m14-look-1.webp": "f00e4750aa967f290430d4de5e293e9bdddb86c499eddedfe33a6144f49c0ff9",
  "m14-look-2.webp": "887e8a3d9a0f6c29e2dbc98ac947d7ee9a2b66596ebc605500dde60bc18e8b99"
};
const LOOKS={M03:['스트리트','세미 포멀','음악 작업실 · 믹싱 데스크'],F08:['초크 화이트 박시 재킷 · 코발트 니트(시그니처)','오팔 펄 유틸리티 · 화이트 와이드(스테이지)','볕 좋은 야외 카페 · 머그잔'],F09:['펄 아이보리 니트 · 라벤더 플리츠(로맨틱)','오팔 오간자 트렌치 · 실버 와이드(스테이지)','유리 온실 · 플라워 화보'],F10:['버터 크림 카디건 · 베이지 와이드(일상)','스카이블루 크롭 재킷 · 아이보리 카고(스테이지)','바닷가 산책로 · 스파클링 워터'],F11:['네이비 집업 · 연청 와이드(일상)','실버 화이트 윈드브레이커 · 카고(스테이지)','연습실 · 댄스 후 휴식'],M07:['크림 후드 · 카키 유틸리티 재킷 · 연청 데님','스웰 블루 트랙 재킷 · 화이트 티 · 인디고 데님','루프탑 카페 · 아이스 라떼'],M08:['아이보리 립 니트 폴로 · 차콜 와이드 팬츠','글레이셔 블루 크롭 블루종 · 크림 셔츠 · 인디고 데님','햇살 드는 갤러리 · 유리 향수병'],M09:['차콜 스웨트셔츠 · 연청 카고 데님','네이비 테크 베스트 · 화이트 롱슬리브 · 실버 체인','서울 스케이트 광장 · 탄산 캔'],M10:['버터 크림 카디건 · 코발트 티 · 생지 데님','스트라이프 셔츠 · 블랙 스트리트 베스트 · 헤드폰','햇살 드는 음악 작업실 · 건반과 헤드폰'],F12:['리퀴드 실버 블루종 · 화이트 울 팬츠(시그니처)','도브 그레이 오버사이즈 블레이저(하이패션)','볕 드는 하얀 벽 앞 · 은빛 향수병'],F13:['코발트 더블칼라 셔츠재킷 · 블랙 플리츠(시그니처)','블랙 코발트 트랙 재킷 · 플리츠(스테이지)','서울 옥상 · 스킨케어 병'],F14:['화이트 본디드 재킷 · 생지 와이드 데님(시그니처)','슬레이트 후드집업 · 로우 데님(일상)','하얀 돌 테라스 · 은빛 캔'],F15:['화이트 유틸리티 베스트 · 코발트 티 · 버뮤다(시그니처)','오트밀 청키 집업 카디건 · 캠코더(일상)','은빛 조형물 광장 · 캠코더'],M11:['옵시디언 이중 캐시미어 롱코트(시그니처)','차콜 더블 브레스트 울 수트(하이패션)','어두운 콘크리트 홀 · 손목시계'],M12:['초크 아이보리 카프스킨 블루종(시그니처)','미드나잇 울 롱코트 · 펄 터틀넥(하이패션)','빛이 비껴드는 벽 앞 · 유리 향수병'],M13:['슬레이트 스톰케이프 블레이저 코트(시그니처)','블랙 유광 가죽 집업 재킷(스테이지)','콘크리트 작업실의 턴테이블'],M14:['비대칭 차콜 아이보리 드레이프 니트(시그니처)','미드나잇 차콜 오버셔츠 · 화이트 티(스튜디오)','콘크리트 스튜디오 · 작은 스피커']};

test('every model shows exactly its four casting-book photos as zoomable buttons with labels, sizes and a casting book link, in editable and saved views',async()=>{
  const seen=new Set();
  for(const model of CASTING_MODELS){
    const file=model.id.toLowerCase(),[look1,look2,scene]=LOOKS[model.id];
    assert.deepEqual(model.photos.map(({kind,label,src})=>({kind,label,src})),[
      {kind:'fullbody',label:'전신',src:`./assets/casting/photos/${file}-fullbody.webp`},
      {kind:'look',label:look1,src:`./assets/casting/photos/${file}-look-1.webp`},
      {kind:'look',label:look2,src:`./assets/casting/photos/${file}-look-2.webp`},
      {kind:'scene',label:scene,src:`./assets/casting/photos/${file}-context.webp`},
    ],model.id);
    const selection=normalizeDemoCasting({modelId:model.id,voice:'A',notes:'선택 유지'}),before=structuredClone(selection);
    for(const editable of [true,false]){
      const html=castingView(selection,{editable}),photos=castingPhotos(selection);
      assert.ok(html.includes(photos),model.id+' photos are part of the casting view');
      assert.match(photos,new RegExp(`<h4>${model.name}의 사진</h4>`));
      const buttons=Array.from(photos.matchAll(/<button type="button" class="casting-photo" data-action="image" data-src="([^"]+)" data-label="([^"]+)" aria-label="([^"]+)"><img src="([^"]+)" alt="([^"]+)" width="540" height="720" loading="lazy" decoding="async"><\/button><span>([^<]+)<\/span>/g));
      assert.equal(buttons.length,4,model.id);
      for(const [index,[,src,label,aria,img,alt,caption]]of buttons.entries()){
        const photo=model.photos[index];
        assert.equal(src,photo.src);assert.equal(img,photo.src);assert.equal(label,`${model.name} · ${photo.label}`);
        assert.equal(aria,`${model.name} · ${photo.label} 크게 보기`);assert.equal(alt,label);assert.equal(caption,photo.label);
        seen.add(photo.src);
      }
      assert.ok(photos.includes(`<a class="casting-photos-more" href="${CASTING_BOOK_URL}#m-${model.id}" target="_blank" rel="noopener noreferrer">캐스팅북에서 ${model.name} 사진 더 보기 <span aria-hidden="true">↗</span><span class="sr-only"> (새 탭)</span></a>`),model.id+' casting book link');
      assert.doesNotMatch(html,/<video\b|<audio[^>]+autoplay|뮤직비디오|표정 참고용|움직임 샘플|제작 예시|광고 기획|production-library|casting-production|casting-work/,model.id);
      assert.doesNotMatch(html,/<audio|voice-play|cast_voice/,model.id+' has no voice controls');
    }
    assert.deepEqual(selection,before);
  }
  assert.equal(seen.size,68);
  // 12-16 2028 로스터의 9:16 전신(405×720)도 3:4 칸에서 정수리와 신발이 잘리지 않게 통째로 담는다. 남는 양옆은 그 사진들의 바탕색이다
  const castingCss=await readFile(new URL('./public/pulse-app/casting.css',import.meta.url),'utf8');
  assert.match(castingCss,/\.casting-photo img\{display:block;width:100%;height:auto;aspect-ratio:3\/4;object-fit:cover;object-position:50% 20%;/,'look and scene photos fill the 3:4 cell and keep the face');
  assert.ok(castingCss.includes('.casting-photo img[src$="-fullbody.webp"]{object-fit:contain;object-position:50% 50%;background:#eeeff0}'),'only a 9:16 full-body photo is shown whole in the 3:4 cell');
  // 손을 올려도 키우지 않는다 — 키우면 칸 높이를 꽉 채운 전신 사진의 위아래가 다시 잘린다(12-16 교차 검수 GA2).
  assert.doesNotMatch(castingCss,/\.casting-photo:hover img\{[^}]*transform/,'hovering a full-body photo does not scale it past the cell');
  // 자르지 않는 것은 전신 사진이다. 허리 위 룩 · 장면 사진(9:16 f15-look-1 · 580×720 m03-context)은 칸을 채우고 얼굴 쪽을 남긴다(193판 최종 검수 F1)
  assert.doesNotMatch(castingCss,/-fullbody\.webp"\]\{[^}]*object-fit:cover/,'a full-body photo is never cropped');
  assert.equal(CASTING_BOOK_URL,'https://synk.im/pulse/casting/');
  for(const [name,digest]of Object.entries(PHOTO_SHA256)){
    const bytes=await readFile(new URL('./public/pulse-app/assets/casting/photos/'+name,import.meta.url));
    assert.equal(bytes.subarray(0,4).toString(),'RIFF',name);assert.equal(bytes.subarray(8,12).toString(),'WEBP',name);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),digest,name);
    assert.ok(seen.has('./assets/casting/photos/'+name),name+' is shown');
  }
});

test('no model selected shows one quiet line, and unknown or tampered photo paths are never rendered',()=>{
  for(const modelId of ['',undefined,'M99','<script>']){
    const html=castingPhotos({modelId});
    assert.equal(html,'<p class="small casting-photos-empty">모델을 고르면 그 모델의 사진을 볼 수 있어요.</p>');
  }
  const model=CASTING_MODELS.find(item=>item.id==='F12'),original=model.photos;
  try{
    // 카탈로그가 잘못 고쳐져도 정해진 사진 폴더 밖 주소·다른 형식은 그리지 않는다.
    const unsafe=['javascript:alert(1)','https://example.test/x.webp','./assets/casting/photos/../private.webp','./assets/casting/photos/f12-look-1.webp" onerror="alert(1)','./assets/casting/f12.webp','./assets/casting/photos/F12-look-1.webp','./assets/casting/photos/f12-look-1.png'];
    Object.defineProperty(model,'photos',{value:unsafe.map(src=>({kind:'look',label:'<b>이름</b>',src})),configurable:true,writable:true});
    const html=castingPhotos({modelId:'F12'});
    assert.doesNotMatch(html,/<button|<img|javascript:|example\.test|onerror|<b>/);
  }finally{Object.defineProperty(model,'photos',{value:original,configurable:true,writable:true});}
  assert.equal(castingPhotos({modelId:'F12'}).match(/class="casting-photo"/g).length,4);
});

test('the casting intro points once to the finished films space instead of putting films on model cards',()=>{
  for(const modelId of ['',...CASTING_MODELS.map(model=>model.id)]){
    const html=castingView(normalizeDemoCasting({modelId}));
    assert.equal((html.match(/data-action="tab" data-tab="films"/g)||[]).length,1,modelId||'none');
    assert.match(html,/<p class="small casting-films-link">SYNK가 처음부터 끝까지 만든 광고는 「완성 광고」에서 볼 수 있어요\. <button type="button" class="casting-films-button" data-action="tab" data-tab="films">완성 광고 보기 <span aria-hidden="true">→<\/span><\/button><\/p>/);
  }
});

test('browser casting modules name no generation tools, even in comments',async()=>{
  // The browser downloads these modules as-is, so even comments must not name the generation tools.
  for(const file of ['casting-catalog.mjs','casting-view.mjs','casting.css','films-view.mjs']){
    const source=await readFile(new URL('./public/pulse-app/'+file,import.meta.url),'utf8');
    assert.doesNotMatch(source,/\b(?:Kling|Wan ?\d|Seedance|Higgsfield|Nano ?Banana|Veo|Suno|Typecast|Omni)\b|타입캐스트/i,file);
  }
});

test('루이와 카일, 제이든의 의뢰서에서 모델 선택용 사진과 큰 사진이 같은 원본을 쓴다',async()=>{
  const scenes={
    'model-scene-f14.webp':'1330d1065ebeaf3dd2b0cd8ead4691ad1f266d1207dc4ce783b0b895feb8cb6e',
    'model-scene-f14-l.webp':'a4458043d8b7cf21da441bb885db8311330ae60bfb09bcdaca49f9bb711a6bf8',
    'model-scene-m12.webp':'56e700dc7ffa8dbf0f8fa732120dcf4a3860e0f2346121c9becb79ee08106c5c',
    'model-scene-m12-l.webp':'74a82bb30d8f2d4b84a6875a3299794eaf3247137a8212ac6a2c43831a80e41c',
    'model-scene-m13.webp':'9ab0d48ceff1b5edc979d7991578a202cbd6f4402734b6ea96fd64ec6f704e79',
    'model-scene-m13-l.webp':'40851bf19fb6c1844c6955cc7dbd37008785adf86890404e480372fadd34a39b',
  };
  for(const [name,expected] of Object.entries(scenes)){
    const data=await readFile(new URL('./public/pulse-app/assets/request/'+name,import.meta.url));
    assert.equal(createHash('sha256').update(data).digest('hex'),expected,name);
  }
});
