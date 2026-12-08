import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {CASTING_MODELS,modelLooks} from './public/pulse-app/casting-catalog.mjs';
import {PRODUCTION_PLANS} from './public/pulse-app/production-catalog.mjs';
import {CASTING_BOOK_URL,castingPhotos,castingView,castingFromForm,refreshCasting} from './public/pulse-app/casting-view.mjs';
import {esc} from './public/pulse-app/api.mjs';

// 10-22 모델은 사진만(유호님): 모델 칸에서 광고 기획안(10-12 「7개 광고 기획」)·영상을 거두고 사진 넉 장만 둔다.
test('withdrawn production plans and the library page never reach a model card',async()=>{
  for(const model of CASTING_MODELS){
    // 10-12 기획안은 처음 일곱 명에게만 있었다 — 11-02에 더한 여섯 명은 처음부터 사진만이다.
    const plan=PRODUCTION_PLANS.find(item=>item.modelId===model.id),html=castingView({modelId:model.id});
    if(plan){
      assert.equal(html.includes(esc(plan.title)),false,model.id+' plan title');
      assert.equal(html.includes(esc(plan.memory)),false,model.id+' memory hook');
    }
    assert.doesNotMatch(html,/production-library|assets\/production\/|제작 예시 · 기획안|광고 기획·콘티 보기|7개 광고 기획|<video\b/,model.id);
  }
  assert.deepEqual(PRODUCTION_PLANS.map(item=>item.modelId).sort(),['F01','F02','F03','F04','M01','M02','M03'],'the withdrawn plans still exist in their own module');
  const view=await readFile(new URL('./public/pulse-app/casting-view.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(view,/production-catalog|PRODUCTION_|castingProductionPlan|castingPortfolio|mediaCard|workCard/);
});

// 11-03 목소리는 뺐다(유호님 「둘 다 전부 빼기」): 옛 초안에 목소리 값이 남아 있어도 목소리 칸·소리는 그리지 않는다.
test('the photo link opens the public casting book in an isolated new tab and rendering leaves the customer draft intact without any voice controls',()=>{
  const selection={modelId:'F02',voice:'B',hair:'wave',makeup:'natural',jacket:'blazer',top:'shirt',bottom:'denim',earrings:'stud',ring:'simple',notes:'저장 전 고객 메모 <유지>'};
  const before=structuredClone(selection),photos=castingPhotos(selection),html=castingView(selection);
  const anchors=Array.from(photos.matchAll(/<a\b[^>]*>/g),match=>match[0]);
  assert.equal(anchors.length,1);
  assert.equal(anchors[0],`<a class="casting-photos-more" href="${CASTING_BOOK_URL}#m-F02" target="_blank" rel="noopener noreferrer">`);
  assert.doesNotMatch(photos,/onclick|data-mutate|data-tab/);
  assert.deepEqual(selection,before);
  assert.ok(html.includes(esc(selection.notes)));
  assert.doesNotMatch(html,/cast_voice|<audio|voice-play|casting\/voice\/|data-casting-voices/);
});

function draftForm(initial){
  const controls=CASTING_MODELS.map(model=>({name:'cast_modelId',type:'radio',value:model.id,checked:model.id===initial.modelId}));
  for(const [key,value]of Object.entries(initial))if(key!=='modelId'&&key!=='voice')controls.push({name:'cast_'+key,type:'textarea',value});
  const makeNode=()=>({dataset:{},writes:0,_html:'',get innerHTML(){return this._html;},set innerHTML(value){this._html=value;this.writes++;}});
  const photos=makeNode(),summary=makeNode();
  const elements={'[data-casting-photos]':photos,'[data-casting-summary]':summary};
  const root={querySelector(selector){return elements[selector]||null;},querySelectorAll(){return [];}};
  const form={get elements(){return controls;},querySelector(selector){return selector==='.casting-configurator'?root:null;}};
  return {form,photos,summary,selectModel(id){for(const field of controls)if(field.name==='cast_modelId')field.checked=field.value===id;},setNote(value){controls.find(field=>field.name==='cast_notes').value=value;}};
}

test('switching models refreshes the matching photos while keeping unsaved style and notes, with no voice part to touch',()=>{
  const draft=draftForm({modelId:'F02',voice:'B',hair:'wave',jacket:'blazer',top:'shirt',bottom:'denim',earrings:'stud',ring:'simple',notes:'아직 저장하지 않은 고객 메모'});
  refreshCasting(draft.form);
  assert.ok(draft.photos.innerHTML.includes('./assets/casting/photos/f02-look-1.webp'));
  assert.match(draft.photos.innerHTML,/<h4>하린의 사진<\/h4>/);
  const before=castingFromForm(draft.form);
  draft.selectModel('M01');
  refreshCasting(draft.form,{modelChanged:true});
  const after=castingFromForm(draft.form);
  assert.deepEqual(after,{...before,modelId:'M01'});assert.equal(after.voice,'');
  assert.ok(draft.photos.innerHTML.includes('./assets/casting/photos/m01-look-1.webp'));
  assert.doesNotMatch(draft.photos.innerHTML,/photos\/f02-/);
  assert.equal(draft.photos.dataset.model,'M01');
  assert.match(draft.summary.innerHTML,/이안 · M01/);assert.doesNotMatch(draft.summary.innerHTML,/목소리|undefined/);
  const writes=draft.photos.writes;
  draft.setNote('모델 변경 뒤에도 이어 쓰는 메모');
  refreshCasting(draft.form);
  assert.equal(draft.photos.writes,writes,'editing notes does not reload the photos');
  assert.equal(castingFromForm(draft.form).notes,'모델 변경 뒤에도 이어 쓰는 메모');
  assert.equal(castingFromForm(draft.form).jacket,'blazer');
});

// 11-10 옷 · 머리 고르기: 머리 2 · 3(스물아홉 명)과 F04 머리 1은 캐스팅북 빌드 site/img/<코드>/hair-2-s · hair-3-s · hero-s.webp의 바이트 복사다
// (그 빌드와의 대조는 저장소 시험 tests/pulse-casting-hair-photos.test.mjs — 빌드는 git 밖이라 회사 판에는 없다). 여기서는 회사 판이 가진 바이트를 고정한다.
const HAIR_SHA256={
  "f01-hair-2.webp": "c049cfdc3ef512195656e67867629380974204e4669ea2039f762b10454eafdb",
  "f01-hair-3.webp": "7ee244e7c53de6a76985bedc0ef3dff9c51f1d6f128463094d764e6b9ae68814",
  "f02-hair-2.webp": "1f36e058c05ef5ad933de7172b62f43efac10da7d72c3143f12223d88a001227",
  "f02-hair-3.webp": "3c35f14fed9c0cb68e24e88027e85719d54ad4f2d9208b3a3521685fb1f9698c",
  "f03-hair-2.webp": "563265d75708fc5313bf8e9ee6d56237c2373748b5ee31a24557a0cb6e2113f3",
  "f03-hair-3.webp": "55a5a6dc2dc18bc97ab7485731f864aa572fd26ef523d9fdabc1b323499ef3f3",
  "f04-hair-1.webp": "51ae31263c8b887a1461807cafe0fd7a46a905d2cc6d171f5985864261a7db04",
  "f04-hair-2.webp": "9dad7e25a0304da3a2d9300618d841a156464b6adb15e084cadbef7afc24f658",
  "f04-hair-3.webp": "9b54ec675b28a02ef2943a9b6f4b7e50e3307cf72ced25db15da6d8ed4388ca6",
  "f05-hair-2.webp": "051729ddcbd1454db43f281dc938978ef60ad2cf70087e618352d83f057c0dd5",
  "f05-hair-3.webp": "076b1042c5750f876a75a66dc00c453dddd12ef9c43d1010c90462402128d3aa",
  "f06-hair-2.webp": "c2a12c4c20243c84f728b55382154b58418f6ec6990eb09d80f7ee5f0f177ed2",
  "f06-hair-3.webp": "31db59a2623856a67b211648e5cd24801b0948e3544cfd429ff6ae410cdb8b92",
  "f07-hair-2.webp": "635d3ef560107813087aecf40c9d592fba5c165f17f2d84aa2e480d8a70fe551",
  "f07-hair-3.webp": "a66d3a919ba44e48955e42ec9a718a8ddfd676690168fb43cf2c0b4dde747347",
  "f08-hair-2.webp": "9e2578a23b928b400fa13c305f4d700031270c59499abac5b7b28b9a705df327",
  "f08-hair-3.webp": "e754314a77e000497dd2a3054ef8add44799b263eecc759894ab3960ba261df4",
  "f09-hair-2.webp": "75fe7086079e02d1ca19ac16659c0cf7a50e80c5a3fdc165f8f6b6c3b524d4f5",
  "f09-hair-3.webp": "fb9e805ba5217586a9bc6aba68f6e4ea8b50b60339a943d08ee15499b7075f5d",
  "f10-hair-2.webp": "c9506802d5935c9ab74f8bdbc50da9ba786ea61c25ad57c3a6da28b5bed574fe",
  "f10-hair-3.webp": "4eb9e0744ef295538c50366cb6e3aa6e8d8622d54a489a4ab291353e0b28e3a1",
  "f11-hair-2.webp": "d2f3f32626a2f0d1fed725e9c348c31114fb91a7f2c9bb9eabfd18cbb701301f",
  "f11-hair-3.webp": "2303d242b33adb9cde20cb1ee4407d24f9649b96151e2dd929df3173842dff55",
  "m01-hair-2.webp": "3914c3ccd7772d03d1a5e9c4c6a0b5cb8ff392d3a111b51d7365317e4ff29c1e",
  "m01-hair-3.webp": "137e506fccdbae7f56eefc21686cd921b911cbc4d0094f17ab3ae2f89ccb9f6e",
  "m02-hair-2.webp": "d7974d5b24a194256b8e5348ebfd588db936e64e0d4cd690653d2d6494f67e78",
  "m02-hair-3.webp": "f2a9d23e702c27608c3bb3f7154c0a968b8aa9e1e09d5d42105cb502283ced66",
  "m03-hair-2.webp": "c4634ea41e14443f659be2814dbee58f2e837da68fb68d104457472f7243a6ff",
  "m03-hair-3.webp": "5a74043c9d417bdd3a6c502d0e20dc9719d6036590d7080fa871b111f262d8c3",
  "m04-hair-2.webp": "1e64860c99aa7459e0a43d262bb93cfc2b36016141715ed1b58e74f5a2b0947e",
  "m04-hair-3.webp": "322259fe5de0f7e4f5c41dead4ec85b5acd9393bb0c9e962e0dc9c861f9dfe90",
  "m05-hair-2.webp": "79d0768c9458bdcf2c9e6211fc89eaefa696ed9e59b348c82fef490125fa91ea",
  "m05-hair-3.webp": "33902df44910fc66940908c8124d28b15fb16f3d6c5257259021ebc30b808f36",
  "m06-hair-2.webp": "fe7410f4a557821d612bff32149305ce57810075560bc581dfa7ece06eb7c628",
  "m06-hair-3.webp": "a3426c7f4940adc616655b887a98a981224dcd1720d86b32638d0fb9b36e6782",
  "m07-hair-2.webp": "f2b18be47620d8dbade9b9a40f02d88f8f99be7de4f55dee3bf60d6ff4a57c54",
  "m07-hair-3.webp": "e7b0e133835472c5cdafaddd4ca178c1bffd7f7122fa5b0a2faa8ef6cf86e5e7",
  "m08-hair-2.webp": "8f4c5cc67a86c3542b10350a7504af5b4385116f0b9c16a04ffeea35c7d31bb0",
  "m08-hair-3.webp": "53d8c4d037597be63b2561e86789b2422e2a6901fd0f3f9037ce51f609b566d7",
  "m09-hair-2.webp": "941b29b79e44a858377e5e2a13b85d245e94f92d92d406caaf6a6ff9c8b4dd75",
  "m09-hair-3.webp": "b6eed424a1f791de400e68393cc679b9297ca6274b1101224fadbbebfd27d6c5",
  "m10-hair-2.webp": "4dd5b6b329b43d3b64dc7f2cff406cd6acbc8731416dfbf329e23e2241b761e0",
  "m10-hair-3.webp": "e9323c9304d8e9ab5f761cabd3c138dd5a0d34d1c79b7dddd7a8a9d934b495a0",
  "f12-hair-2.webp": "bb5c808465b27c75a227dee4cec71bc2a95b7d95a16168a302d8f29625382234",
  "f12-hair-3.webp": "1d6430b2503752ddf70272d68816df7a75e55c8d35f32f2a83adddfc34ca35b9",
  "f13-hair-2.webp": "00e91aa285e24560a2161b2f2d6df94f20ee0003d38c8b3a081673a09b8f7ac7",
  "f13-hair-3.webp": "57de781883eec01e5f7d1e36f8b39448b5349e28db3bb2cc44c75f5b67ced5ce",
  "f14-hair-2.webp": "0bad8bd457e54facbf20d780051b14d96257fb3bea4706813406d958acd7bd7e",
  "f14-hair-3.webp": "b24b6d2f00907dbcea1499737efc925a6f3d1c42151cbf588831e9c329aa0b98",
  "f15-hair-2.webp": "4a43ee2d1b424f836ef150ffdc44a3a3e38ab82ed02ca3d62043c4b2573d1b78",
  "f15-hair-3.webp": "4e03589f7a6fbf36f8ab0ac798f1cd099cb59ef214245555edb42d5f26cfe089",
  "m11-hair-2.webp": "5bf75517405aee8427657503aecabf24b50d68e65cbad70b4f66c8dd997a4037",
  "m11-hair-3.webp": "eabc28e3eb5197c825b0af5014ec2fe6cea1da9eff26e5514e0873af35bba2a6",
  "m12-hair-2.webp": "a2f7cc3c4595fb0a29185b5585358762a33b05b57c676c2c7dc673f4164eac69",
  "m12-hair-3.webp": "6e08667b8d57a03ecd7444fcaa1f13696e56406d158832bf04c20c7429491c86",
  "m13-hair-2.webp": "ccf9129a8c8f997019644c5c5a8eae062341e42c441a985c2fdce8c7b0f71a3a",
  "m13-hair-3.webp": "e708e096e909310bcb2f5d08213aeb9e5702fc4935ef8af8f4b8b6264e6b68d0",
  "m14-hair-2.webp": "9390d938c4c93167eb844141179dc2efd6f124b416e9b2c80dbc3d16cb932c6b",
  "m14-hair-3.webp": "081aa1c000a1f8ccbff95cfd12fd790b221a8b54cbfdff866d76536024c67428"
};
test('every model shows three hair photos from this app, byte for byte the approved copies',async()=>{
  const seen=new Set();
  for(const model of CASTING_MODELS)for(const hair of modelLooks(model.id).hairs){
    assert.match(hair.src,/^\.\/assets\/casting\/(?:photos\/[a-z]\d\d-hair-[123]|[a-z]\d\d)\.webp$/,model.id+' '+hair.id);
    if(hair.src.includes('/photos/'))seen.add(hair.src.split('/').pop());
  }
  assert.deepEqual([...seen].sort(),Object.keys(HAIR_SHA256).sort(),'the catalog points at exactly the copied hair photos');
  for(const [name,digest]of Object.entries(HAIR_SHA256)){
    const bytes=await readFile(new URL('./public/pulse-app/assets/casting/photos/'+name,import.meta.url));
    assert.equal(bytes.subarray(0,4).toString(),'RIFF',name);assert.equal(bytes.subarray(8,12).toString(),'WEBP',name);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),digest,name);
  }
});
