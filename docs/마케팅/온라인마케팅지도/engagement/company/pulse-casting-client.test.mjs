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
  const form={elements:[{name:'cast_modelId',type:'radio',value:'F01',checked:true,disabled:true},{name:'cast_modelId',type:'radio',value:'M01',checked:false,disabled:true},{name:'cast_voice',type:'radio',value:'B',checked:true,disabled:true},{name:'cast_notes',type:'textarea',value:'메모',disabled:true}]};
  assert.equal(castingFromForm(form).modelId,'F01');assert.equal(castingFromForm(form).voice,'B');
  const values={product:'기존 제품',cast_modelId:'F01',cast_voice:'B',cast_notes:'메모'},selection=takeCastingValues(values);
  assert.deepEqual(values,{product:'기존 제품'});assert.equal(selection.modelId,'F01');assert.equal(selection.voice,'B');
});
test('every casting-book model portrait (twenty-nine), four photos of the chosen model, no voices, no film slots and escaped notes appear in summaries',()=>{
  const selection=normalizeDemoCasting({modelId:'F01',voice:'B',jacket:'blazer',notes:'<img src=x onerror=alert(1)>'});
  const html=castingView(selection);assert.equal((html.match(/class="casting-model-card"/g)||[]).length,29);assert.equal(CASTING_MODELS.length,29);assert.equal((html.match(/alt="[^"]+ 대표 사진" loading="lazy"/g)||[]).length,29);assert.match(html,/모델 선택 <small>29명<\/small>/);assert.doesNotMatch(html,/대표 사진 준비 중|음성 샘플 준비 중/);assert.doesNotMatch(html,/영상 준비 중|casting-media-pending|영상은 만들고 있어요/);assert.equal((html.match(/class="casting-photo" data-action="image"/g)||[]).length,4);assert.doesNotMatch(html,/<audio|voice-play|cast_voice|인터뷰 원음/);assert.doesNotMatch(html,/<video|src=""/);assert.doesNotMatch(castingSummary(selection),/<img/);
  const project={studio:{strategy:{revision:2,data:{castingSelection:selection},history:[{revision:1,data:{castingSelection:selection}}]}}};
  assert.match(strategyView({project,mode:'staff',canEdit:false}),/유나/);assert.match(strategyHistory(project),/블레이저/);assert.doesNotMatch(castingView(selection,{editable:false}),/type="submit"/);
});
test('demo saves casting without network, reloads it and keeps an earlier selection in history',async()=>{
  const values=new Map(),storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
  let demo=createDemoSession({storage}),project=demo.snapshot().project;
  const selection=normalizeDemoCasting({modelId:'F02',voice:'B',hair:'wave',jacket:'blazer',notes:'합성 테스트'});
  await demo.request('/pulse/api/studio',{method:'POST',body:{action:'save_strategy',revision:project.revision,strategy:{...project.studio.strategy.data,castingSelection:selection}}});
  demo=createDemoSession({storage});project=demo.snapshot().project;assert.deepEqual(project.studio.strategy.data.castingSelection,selection);
  await demo.request('/pulse/api/studio',{method:'POST',body:{action:'save_strategy',revision:project.revision,strategy:{...project.studio.strategy.data,castingSelection:{...selection,modelId:'M01',voice:''}}}});
  assert.deepEqual(demo.snapshot().project.studio.strategy.history.at(-1).data.castingSelection,selection);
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
  const legacy={modelId:'F02',hair:'look-2',makeup:'natural',jacket:'none',top:'tshirt',bottom:'denim',voice:'B',earrings:'none',ring:'none',notes:''};
  const summary=castingSummary(legacy);assert.match(summary,/<dt>헤어<\/dt><dd>하이 포니테일<\/dd>/);assert.doesNotMatch(summary,/목소리|undefined/);
  assert.deepEqual(Array.from(summary.matchAll(/<dt>([^<]+)<\/dt>/g),match=>match[1]),['모델','헤어','옷','메이크업','자켓','상의','하의','귀걸이','반지']);
  const project={studio:{strategy:{revision:2,data:{castingSelection:legacy},request:{strategyRevision:2},confirmation:null,history:[{revision:1,data:{castingSelection:legacy}}]}}};
  for(const view of [strategyView({project,mode:'customer'}),strategyView({project,mode:'staff',canEdit:false}),strategyView({project,mode:'staff',canEdit:true}),strategyHistory(project)]){
    assert.doesNotMatch(view,/<dt>목소리<\/dt>|목소리 A · B · C|cast_voice|<audio|voice-play|의상 · 목소리|undefined/);
  }
});

// Portraits: f04 is the approved restored portrait; the later six (F05 · M04 · F06 · F07 · M05 · M06, 11-02) are the casting
// book's site/img/<code>/hero-s.webp, and so are the two idol teams (F08~F11 · M07~M10, 11-03; M07~M10 replaced by SWELL 12-07, F08~F11 redesigned as OPALIN v5 12-08),
// and so are the second girl and boy groups RIVET (F12~F15) and NOCTIN (M11~M14), added 12-08 (21 → 29). No cross-model substitutions or transcoding.
const PORTRAIT_SHA256={
  "assets/casting/f04.webp": "2e58b62ce8039865bc4ed2a6165300c7a1147d5aabd745079c134bbe1d75cdfb",
  "assets/casting/f05.webp": "a9684afff3c8809e87d08aee4ff2e07317981eef6c3c3499cd6095761c59c510",
  "assets/casting/m04.webp": "5358bc8215ff9c7498f363dfaa3f8f833d7861a2d732c2eb27a8c627936fda2b",
  "assets/casting/f06.webp": "4bd53a238cf35bb0085e9a965137368086257a4607ef504a8a923dbaeff63a70",
  "assets/casting/f07.webp": "86aa5743d6b69c3bc1617b72487b1ccdad4c9edf291910f627f953cc5127dc94",
  "assets/casting/m05.webp": "494d073a8dfb8244ef0d491604737f09ff5fdf039d9984332bfcf1ebaaf37309",
  "assets/casting/m06.webp": "c54d656635aced652fb80f714330ba0f8645604f3eee05a1b7d9de3347b7f15c",
  "assets/casting/f08.webp": "8179d16633723ecee99277cf323e7978285638a3e922ffccfa90027c2c165422",
  "assets/casting/f09.webp": "d198f7cc0d4dddb509c3c6dea826e5ad396357d2f61438a9d5a41f59d9bfb3ff",
  "assets/casting/f10.webp": "885cd7108d5eabddd37a66739dc09060c34e13ece5b614fd70020917df7b76b8",
  "assets/casting/f11.webp": "9b861721e99c69c2c5574d31a9b4163fa52e69d6c2ab69ff51d890cfbd0164a2",
  "assets/casting/m07.webp": "5c7e40d657458622a7c554fe2d7b1ef9fd9cdeeecfb1a97d69aec9e70e1f3ae8",
  "assets/casting/m08.webp": "84227f3ccf8cc3a2eb5fe556756d1c72a13bab76597b2fd2bf4dae3e6ca2597f",
  "assets/casting/m09.webp": "6171a4a1fff2c3d9b35eacc9f1ad371e95f030e48787f11e6167f89a68ef7a5e",
  "assets/casting/m10.webp": "7e7bb5ec03cdc75565c60f09166274e55fb022a8a3aa3d51650456ebf445c6d9",
  "assets/casting/f12.webp": "cdac6fa7f7a31bd2d1ccc0fa9e2cd9205cec0cffbc75704d2cb4c96aee0a3226",
  "assets/casting/f13.webp": "d9c11e436d221fdf516e9f655f54f11a7edd2cc225721aedd7ca50f1f9544709",
  "assets/casting/f14.webp": "94c2fd3e523fa1afb40bc803fff4ccfeb9cc85ce5ad222061cf509654ad2b1d6",
  "assets/casting/f15.webp": "afe85b5ad2a737363afd1dd99f691d6859ce873f3d0799f4c78d2a24c7a5c70d",
  "assets/casting/m11.webp": "bf250c59300fb15daa467dd61851e3120a7066837966d059fcf958004964cbf0",
  "assets/casting/m12.webp": "bda271de026336f9a8a16b09c5644aadb7a0c620f03cd1ada5a64aaaa963c835",
  "assets/casting/m13.webp": "035494e5fb113ba09a8b05b5b57f8f4730fc70faaf0f96d7577fed59323aa27f",
  "assets/casting/m14.webp": "05ce7741def8702a9b1ac5ae1ee0fe922cefb7584050d84af271900c12bcc8aa"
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
  assert.equal(CASTING_MODELS.find(m=>m.id==='F04').image,'./assets/casting/f04.webp');
  for(const [relative,expected]of Object.entries(PORTRAIT_SHA256)){
    const bytes=await readFile(new URL('./public/pulse-app/'+relative,import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),expected,relative);
  }
  // 옛 목소리 샘플의 보관 확인은 저장소 뿌리 시험 tests/pulse-app-voice-archive.test.mjs에 있다(회사 판 원천은 파일을 지우지 못해 옛 자리에 남고, 공개 목록에서만 빠진다).
});

// 10-22 모델은 사진만(유호님): 모델 칸은 그 모델의 사진 넉 장(전신·룩 둘·장면)만 — 캐스팅북 빌드 site/img/<코드>/<컷>-s.webp와 같은 바이트.
const PHOTO_SHA256={
  "f01-context.webp": "e7db910f0f80f9015fb9985bcbae418b6c43ebe2d6cf8983ba33ebd1cf0ad1cb",
  "f01-fullbody.webp": "18ca3134c8a9218aafe3712b40758f89684f83da37143821ca180d4153df82fa",
  "f01-look-1.webp": "56319b3defc8071ba29de9f895d93f4af0a5de4e0a97f71da6de42f618d8ea5e",
  "f01-look-2.webp": "67f1bab1b529ce4ef7bb380d745cc89c3c1972b01437babfcfd821ba4a0ce3bf",
  "f02-context.webp": "a86e5a588e8afb228e1776bde76d867397f69d8be465a58f468b684047874248",
  "f02-fullbody.webp": "02bfe491d40b212149b29d97e6803d71218e91067f78004fe39dcaa798da3bbd",
  "f02-look-1.webp": "36a569de140b007a0df8a6ee99be842ada14fdfcabfce6239b7595082c75951b",
  "f02-look-2.webp": "77dd44fd6087ac4183a83496dc7449408f4fddd10e9678c2edccb4cc65449aff",
  "f03-context.webp": "bd6c87d04904dd48406cb9cc06471a463012273882a263a3ab75ca936e1b2218",
  "f03-fullbody.webp": "6597319016e652b2518f913d89e232a99bda75a2b46edbcfb90a8f558d34bf90",
  "f03-look-1.webp": "388d466be2e83f08d9eb2febed85f1f528a6d6146763b2e1a6382049d2bd49cf",
  "f03-look-2.webp": "61c0670fcb2fb14c45b5828f0298ee8e3fbf9d4cc02b152c9e6ffb55f2778076",
  "f04-context.webp": "eebabed827af3721af4170f1e004f5f7f1f15127d76f37c370282bbc6190b671",
  "f04-fullbody.webp": "c6325bd76849fb7219ef2485207bae03e3cf63900e458b851359ffef63fc109b",
  "f04-look-1.webp": "e0989a5904b601ed2aba42f0f86c232d8c61ebededda135ce13c29a8a57d9f14",
  "f04-look-2.webp": "17cf2ce44e2a8fc1659341136845148c3a26f4559b1c578bf738820381d61ded",
  "m01-context.webp": "138218c5a4347e1c80363bd6c487f76e1ece2ae604c24be0a94eb83b5500bc9d",
  "m01-fullbody.webp": "ef0712042cb93b81fae62b6e16f15e12f1afb5567e6bed7468ab6b1d52521f8e",
  "m01-look-1.webp": "0f35fc5714e597a6375df1fa6ee734f4478a0036db78aac96f5c6bf4d10a54f0",
  "m01-look-2.webp": "09a3b643623ba157379215216ade8d80684bf4e4dc68460b81e0596e8bf0f830",
  "m02-context.webp": "32f0f574bccafe350e08be549b1eebe5704939418c7eac8cd68656b2ec607391",
  "m02-fullbody.webp": "133f0bc2ba387db1d6bd2c8483fdbc52e051942099c9acd84c6b6737221cdd59",
  "m02-look-1.webp": "95fa7b853ec1be7080e84d94e49640629aa4df9530a90ed7af631f2d76788e07",
  "m02-look-2.webp": "af72d40372bd0b982c34af3179ed8ca9b425ce2e581f8ae59c657c4ec19b9d60",
  "m03-context.webp": "e827cbea8b4a7573a0075e93b3e1bc2ea37aa3d4316f5cfea188df9daba9a7f3",
  "m03-fullbody.webp": "ce9c979feabbf7feae2ce0573594a4ba3b68c46a0bce63b2a94e753cb864be53",
  "m03-look-1.webp": "bbb2abf98a24f60ce859613d9b806d88f92e1ff0f14623e851acaaacbf89fa88",
  "m03-look-2.webp": "2a9a136c96c719f1a1e2a6567ede5bbc70f87e44b5b1a375c584fa38b711da89",
  "f05-context.webp": "74cf4ee9a1421bbfb69f939db1ca2f44992950385420cd121dabf7cd0c0f30d2",
  "f05-fullbody.webp": "c6776a0fe37a88ed0e3cf298c6b4063c5ba2a3c4ac58663351c33236db2e961e",
  "f05-look-1.webp": "aeb43ee560662f4b21bd509ae8cca680d002cd6626d01a0a00f607c974880642",
  "f05-look-2.webp": "443187371697d48da3b07f16cda0e7100b59aa6f22c0b66ae2f04fa56c6ea781",
  "m04-context.webp": "fef781c7c71bd47ef033376ea523dd0e262f761c6bf9a6ee5ca3a984ffac8cf2",
  "m04-fullbody.webp": "7717ab1a2ffa564f9b9d4a0c1f09f852bf317ae3b1f1cc936c970ec0025d3110",
  "m04-look-1.webp": "d14cbb08f0c288f468b154c27840c7019baa1b210cb6f8f36a2a3a51ce57ffb2",
  "m04-look-2.webp": "a4f9d85c353c56aaaf6989d2c1391eed690f5ee272a529c02b9eaa4becf81ad5",
  "f06-context.webp": "57b39619dd8301b70207b5e5b630aabb3b68f0c64ca00f4a834d601978597bf8",
  "f06-fullbody.webp": "565494f1d180a0da9e85a46febbdadc2a1bb2f85e584d7e76fbcfc7fd6a38005",
  "f06-look-1.webp": "0991b5b722d03b73abe5c0e5f455bf45c4c3b42772a61e5532a249f74e8089d1",
  "f06-look-2.webp": "5c506306b24314b5be3a5477aeba21daa97bc99fa5ed9befff726c7bd736e16c",
  "f07-context.webp": "72c089af32c029f4b1422f1bf50361800b6fd3f18010359d130c895ae3fb7601",
  "f07-fullbody.webp": "be058fbccc32a278c8202432cc7634f606e39f645c5c2055700380a1269e6792",
  "f07-look-1.webp": "89027c57676f47ad0abc698b957900db904fd96057394f23c261ca57cc8eea58",
  "f07-look-2.webp": "334ea63eb83154247c06b4e316c8828450e91a6d1d97a909007e84712e40795e",
  "m05-context.webp": "50a68a58633b424c58a47eebdaf53b15a954dd106def49b431fcf98bfb52cf72",
  "m05-fullbody.webp": "b01b463c5eb9b5aaea5d9ba19667fe9b7ab7fb533209e4f6394fdd2ebb3b3639",
  "m05-look-1.webp": "ad59e3cdb9e4f594b4d1b4346aa18afa147e30097c7e1b6d2578e679afd33f94",
  "m05-look-2.webp": "410d2faa524f828e31c79260be0be8e88a650f7f4f2ec241e21d12c3369ec82a",
  "m06-context.webp": "bb23adefacc6720560692cd7cfdebf7fcbdc5ca277a431e9bb153ce3ab0b5b0d",
  "m06-fullbody.webp": "8a40706e05589a9b615f0980a32a90d60557154b138e06aba34d4bbf8239bd6c",
  "m06-look-1.webp": "5be6c78f06df17fb6c48a6cdcf8110fa403c60ca824c387c56e739b75b6e5546",
  "m06-look-2.webp": "297f8166a949b64bbc9e11f3d19bb07844130936c91a71f316f5f17970c1c04d",
  "f08-context.webp": "e74b45491bde8b1458aba35e27c9e534b4964fcc2d388ca4e8cb175754a4a431",
  "f08-fullbody.webp": "76424fe6aa8375de9ce5b1a09ee6ef719975277578197acf721e48b25c6f6924",
  "f08-look-1.webp": "a4c8820c68570d7db1f684cf2decad85f5df2a0d942b4c73b3be140339b47c90",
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
  "f12-context.webp": "4a9e72e92517633e87bf942dea1d91da579fe67eb43129aa837a95751907df40",
  "f12-fullbody.webp": "1ba1d32010274684a4fec7db6d9862056f80960e00ddaf4fef4a701505426502",
  "f12-look-1.webp": "e65747364aab77198f5c79eb427918cc9ca7e7c4346669772fa53cb1a505779e",
  "f12-look-2.webp": "f28c9afff86e4d92a751f43bdedd877025693a815e2c48a9dfa7795711133356",
  "f13-context.webp": "9b86ae924da2056f29bc6230c46e284a27d08d2a7a8651616268f8707d3dd7ef",
  "f13-fullbody.webp": "763642bb7c31be7684ea554a892150365e1658d5fc7b26d4d98f8deb6fbd0985",
  "f13-look-1.webp": "8438b940ab768b1ce296417b89e86202a28a53ea1809f3405ccb93cb75a31db5",
  "f13-look-2.webp": "5dd0e8f728db81216391920581d322f21e980c4236f4fe9da4d66f2201d5517e",
  "f14-context.webp": "409019256009a6368399ceacf100af2f238ff920f47ae4c46d986aa78c3bc54e",
  "f14-fullbody.webp": "d6dabebdfbee8c3ccfa5287a04ac39085de575c22cdbd6b5cecdf08f095ef761",
  "f14-look-1.webp": "51117af1b60bf3ff4b46a3550ce0b9f2538b37e96130ce8c1c135e81d9c267f8",
  "f14-look-2.webp": "2b054e6228875f5b32468618830851fcc7ee53657f460a91592c892a2388d2b6",
  "f15-context.webp": "6e17e9f48d65b828cf0a6126b3db254a2748f3c26b0b60b89fc9003048732335",
  "f15-fullbody.webp": "c2f843598eaf094d5d02c02b09c5dd896de8a61b1cccd5fc52d6db0b4163b261",
  "f15-look-1.webp": "333c6dec96c495c180f6e8c54b5e2cdf8ae52f069dc138ed514f3db01ac8aa5d",
  "f15-look-2.webp": "4495a91f704533e3d50c6a7eeb3988895e699323a0e29a10eeca13624081a025",
  "m11-context.webp": "9d08336f834c3bdbc5ff64474c97ad269e434339c2e19f8903aaeb04bb3733d0",
  "m11-fullbody.webp": "dd42b994196dac3f36f553f6b1cf10c539c48a5ff747d3fa0ad1b4aaf133f260",
  "m11-look-1.webp": "7b0c3877012088365329d31a8283f84b169bd76a6ec0e322d5341f41e783b1e9",
  "m11-look-2.webp": "9040b9affda0773add6d153ee69e15fc1db4d85994ccbf3e9ead64894588835f",
  "m12-context.webp": "16a6fa4249432cdfbb607d7c133257de490f1d8664f2b4cccd4bc1e0c4717b77",
  "m12-fullbody.webp": "8f6dbfa70853742761abed6d03cf7d071159bc60d97ca3d5417f6e428006575e",
  "m12-look-1.webp": "063e23092d632df583f586d0aa5bb7a01c45775d767c8bbcfa9c4f242b299dc7",
  "m12-look-2.webp": "cbda15bc8957d1142b7af381df221f306410aac130a14d09b86db397e9a86d39",
  "m13-context.webp": "e11767bb0a910c5a1090b38c3df7108fb38ca1ba80f98d280e10e3d9739ac49d",
  "m13-fullbody.webp": "5751f958a6b61a06c0dd950f80e67b4e65327553e30a733d5fefbe854083a72a",
  "m13-look-1.webp": "5f63a598cddbe24a38f610e6ec85a613b33f27fc512c63f2d221e52a97289639",
  "m13-look-2.webp": "1e7287a91db4c14c3d0f4c636b7ffc58ec439944d1b0071bfb1fe0d7d9d654cb",
  "m14-context.webp": "bac7319e447b7db17cb6e869c293a70d2e759efb9ea94178fe134e1446995a11",
  "m14-fullbody.webp": "8de57cacbafa8fb1f786c1645c0da9ddc29f1296d03fba0a735ca907f6d3a34b",
  "m14-look-1.webp": "0577ee968a853459f3b3bc5b313b251155540613c9ec17572381e0722e0d8054",
  "m14-look-2.webp": "752b08343c04e400e74a355a3b14e1dc6d144942fb9688f6fd603288e243c13d"
};
const LOOKS={M01:['셔츠 오피스','레더 스트리트','창가 카페 · 커피잔'],F01:['슬립 드레스','트렌치 캐주얼','화장대 · 립스틱 바르기'],F02:['파스텔 캐주얼','스트라이프 원피스','카페 카운터 · 딸기 라떼'],F03:['네이비 수트','코트 포멀','회의실 · 발표'],M02:['차콜 수트','스웨이드 캐주얼','바 라운지 · 위스키'],F04:['린넨 내추럴','니트 스커트','바닷가 산책로 · 탄산수'],M03:['스트리트','세미 포멀','음악 작업실 · 믹싱 데스크'],F05:['카디건 · 줄무늬 티','샴브레이 셔츠 · 앞치마','아침 주방 · 요리'],M04:['후드 집업 · 조거 팬츠','옥스퍼드 셔츠 · 치노(첫 출근)','원룸 · 택배 상자 열기'],F06:['캐멀 코트 · 터틀넥','실크 블라우스 · 진주 목걸이','창가 카페 · 책과 차'],F07:['크롭 스웻셔츠 · 레깅스','윈드브레이커 · 러닝 쇼츠','강변 러닝 뒤 · 스트레칭'],M05:['옥스퍼드 셔츠 · 치노(평일)','퀼팅 조끼 · 헨리넥(캠핑)','캠핑장 아침 · 커피 물 붓기'],M06:['러닝 윈드브레이커 · 쇼츠(운동)','오버핏 후드 · 카고 팬츠(캠퍼스)','농구장 벤치 · 경기 뒤 물 한 병'],F08:['스카이 카디건 · 셔츠 · 생지 데님(일상)','오팔 펄 유틸리티 · 화이트 와이드(스테이지)','햇살 카페 창가 · 라떼'],F09:['펄 아이보리 니트 · 라벤더 플리츠(로맨틱)','오팔 오간자 트렌치 · 실버 와이드(스테이지)','유리 온실 · 플라워 화보'],F10:['버터 크림 카디건 · 베이지 와이드(일상)','스카이블루 크롭 재킷 · 아이보리 카고(스테이지)','바닷가 산책로 · 스파클링 워터'],F11:['네이비 집업 · 연청 와이드(일상)','실버 화이트 윈드브레이커 · 카고(스테이지)','연습실 · 댄스 후 휴식'],M07:['크림 후드 · 카키 유틸리티 재킷 · 연청 데님','스웰 블루 트랙 재킷 · 화이트 티 · 인디고 데님','루프탑 카페 · 아이스 라떼'],M08:['아이보리 립 니트 폴로 · 차콜 와이드 팬츠','글레이셔 블루 크롭 블루종 · 크림 셔츠 · 인디고 데님','햇살 드는 갤러리 · 유리 향수병'],M09:['차콜 스웨트셔츠 · 연청 카고 데님','네이비 테크 베스트 · 화이트 롱슬리브 · 실버 체인','서울 스케이트 광장 · 탄산 캔'],M10:['버터 크림 카디건 · 코발트 티 · 생지 데님','스트라이프 셔츠 · 블랙 스트리트 베스트 · 헤드폰','햇살 드는 음악 작업실 · 건반과 헤드폰'],F12:['오버사이즈 차콜 블레이저(하이패션)','스터드 레더 바이커 · 생지 데님(스테이지)','콘크리트 갤러리 · 하이패션'],F13:['차콜 오버사이즈 니트 · 생지 데님(일상)','워시드 블랙 리벳 데님 트러커(스테이지)','서울 옥상 · 어쿠스틱 록 무드'],F14:['슬레이트 후드집업 · 생지 데님(일상)','리벳 생지 데님 베스트 · 블랙 카고(스테이지)','서울 스케이트 플라자 · 스트리트'],F15:['오트밀 청키 니트 · 빈티지 데님(일상)','크롭 리벳 데님 · 코발트 스트라이프(스테이지)','인디 레코드 숍 · 바이닐'],M11:['차콜 더블 수트','미드나잇 롱 코트','서울 호텔 라운지 테라스 · 크리스탈 글라스'],M12:['네이비 울 코트 · 아이보리 터틀넥','블랙 이브닝 재킷 · 실버 실크 셔츠','블루아워 석조 미술관 · 유리 향수병'],M13:['차콜 테크니컬 트렌치','글로시 블랙 플라이트 블루종','블루아워 서울 건축 벽면 · 무선 오디오'],M14:['슬레이트 메리노 니트 레이어드','미드나잇 사파이어 셔츠 재킷','블루아워 디자인 스튜디오 · 실버 노트북']};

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
  assert.equal(seen.size,116);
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
  const model=CASTING_MODELS.find(item=>item.id==='F02'),original=model.photos;
  try{
    // 카탈로그가 잘못 고쳐져도 정해진 사진 폴더 밖 주소·다른 형식은 그리지 않는다.
    const unsafe=['javascript:alert(1)','https://example.test/x.webp','./assets/casting/photos/../private.webp','./assets/casting/photos/f02-look-1.webp" onerror="alert(1)','./assets/casting/f02.webp','./assets/casting/photos/F02-look-1.webp','./assets/casting/photos/f02-look-1.png'];
    Object.defineProperty(model,'photos',{value:unsafe.map(src=>({kind:'look',label:'<b>이름</b>',src})),configurable:true,writable:true});
    const html=castingPhotos({modelId:'F02'});
    assert.doesNotMatch(html,/<button|<img|javascript:|example\.test|onerror|<b>/);
  }finally{Object.defineProperty(model,'photos',{value:original,configurable:true,writable:true});}
  assert.equal(castingPhotos({modelId:'F02'}).match(/class="casting-photo"/g).length,4);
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
