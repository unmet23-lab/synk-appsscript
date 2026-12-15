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
  assert.deepEqual(PRODUCTION_PLANS.map(item=>item.modelId).sort(),['M03'],'the withdrawn plans still exist in their own module (12-09: only M03 is left after the twelve old stock models were removed)');
  const view=await readFile(new URL('./public/pulse-app/casting-view.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(view,/production-catalog|PRODUCTION_|castingProductionPlan|castingPortfolio|mediaCard|workCard/);
});

// 11-03 목소리는 뺐다(유호님 「둘 다 전부 빼기」): 옛 초안에 목소리 값이 남아 있어도 목소리 칸·소리는 그리지 않는다.
test('the photo link opens the public casting book in an isolated new tab and rendering leaves the customer draft intact without any voice controls',()=>{
  const selection={modelId:'F12',voice:'B',hair:'wave',makeup:'natural',jacket:'blazer',top:'shirt',bottom:'denim',earrings:'stud',ring:'simple',notes:'저장 전 고객 메모 <유지>'};
  const before=structuredClone(selection),photos=castingPhotos(selection),html=castingView(selection);
  const anchors=Array.from(photos.matchAll(/<a\b[^>]*>/g),match=>match[0]);
  assert.equal(anchors.length,1);
  assert.equal(anchors[0],`<a class="casting-photos-more" href="${CASTING_BOOK_URL}#m-F12" target="_blank" rel="noopener noreferrer">`);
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
  const draft=draftForm({modelId:'F12',voice:'B',hair:'wave',jacket:'blazer',top:'shirt',bottom:'denim',earrings:'stud',ring:'simple',notes:'아직 저장하지 않은 고객 메모'});
  refreshCasting(draft.form);
  assert.ok(draft.photos.innerHTML.includes('./assets/casting/photos/f12-look-1.webp'));
  assert.match(draft.photos.innerHTML,/<h4>카린의 사진<\/h4>/);
  const before=castingFromForm(draft.form);
  draft.selectModel('M11');
  refreshCasting(draft.form,{modelChanged:true});
  const after=castingFromForm(draft.form);
  assert.deepEqual(after,{...before,modelId:'M11'});assert.equal(after.voice,'');
  assert.ok(draft.photos.innerHTML.includes('./assets/casting/photos/m11-look-1.webp'));
  assert.doesNotMatch(draft.photos.innerHTML,/photos\/f12-/);
  assert.equal(draft.photos.dataset.model,'M11');
  assert.match(draft.summary.innerHTML,/태혁 · M11/);assert.doesNotMatch(draft.summary.innerHTML,/목소리|undefined/);
  const writes=draft.photos.writes;
  draft.setNote('모델 변경 뒤에도 이어 쓰는 메모');
  refreshCasting(draft.form);
  assert.equal(draft.photos.writes,writes,'editing notes does not reload the photos');
  assert.equal(castingFromForm(draft.form).notes,'모델 변경 뒤에도 이어 쓰는 메모');
  assert.equal(castingFromForm(draft.form).jacket,'blazer');
});

// 11-10 옷 · 머리 고르기: 머리 2 · 3(열일곱 명)은 캐스팅북 빌드 site/img/<코드>/hair-2-s · hair-3-s · hero-s.webp의 바이트 복사다
// (그 빌드와의 대조는 저장소 시험 tests/pulse-casting-hair-photos.test.mjs — 빌드는 git 밖이라 회사 판에는 없다). 여기서는 회사 판이 가진 바이트를 고정한다.
const HAIR_SHA256={
  "f08-hair-2.webp": "9e2578a23b928b400fa13c305f4d700031270c59499abac5b7b28b9a705df327",
  "f08-hair-3.webp": "e754314a77e000497dd2a3054ef8add44799b263eecc759894ab3960ba261df4",
  "f09-hair-2.webp": "75fe7086079e02d1ca19ac16659c0cf7a50e80c5a3fdc165f8f6b6c3b524d4f5",
  "f09-hair-3.webp": "fb9e805ba5217586a9bc6aba68f6e4ea8b50b60339a943d08ee15499b7075f5d",
  "f10-hair-2.webp": "c9506802d5935c9ab74f8bdbc50da9ba786ea61c25ad57c3a6da28b5bed574fe",
  "f10-hair-3.webp": "4eb9e0744ef295538c50366cb6e3aa6e8d8622d54a489a4ab291353e0b28e3a1",
  "f11-hair-2.webp": "d2f3f32626a2f0d1fed725e9c348c31114fb91a7f2c9bb9eabfd18cbb701301f",
  "f11-hair-3.webp": "2303d242b33adb9cde20cb1ee4407d24f9649b96151e2dd929df3173842dff55",
  "m03-hair-2.webp": "c4634ea41e14443f659be2814dbee58f2e837da68fb68d104457472f7243a6ff",
  "m03-hair-3.webp": "5a74043c9d417bdd3a6c502d0e20dc9719d6036590d7080fa871b111f262d8c3",
  "m07-hair-2.webp": "f2b18be47620d8dbade9b9a40f02d88f8f99be7de4f55dee3bf60d6ff4a57c54",
  "m07-hair-3.webp": "e7b0e133835472c5cdafaddd4ca178c1bffd7f7122fa5b0a2faa8ef6cf86e5e7",
  "m08-hair-2.webp": "8f4c5cc67a86c3542b10350a7504af5b4385116f0b9c16a04ffeea35c7d31bb0",
  "m08-hair-3.webp": "53d8c4d037597be63b2561e86789b2422e2a6901fd0f3f9037ce51f609b566d7",
  "m09-hair-2.webp": "941b29b79e44a858377e5e2a13b85d245e94f92d92d406caaf6a6ff9c8b4dd75",
  "m09-hair-3.webp": "b6eed424a1f791de400e68393cc679b9297ca6274b1101224fadbbebfd27d6c5",
  "m10-hair-2.webp": "4dd5b6b329b43d3b64dc7f2cff406cd6acbc8731416dfbf329e23e2241b761e0",
  "m10-hair-3.webp": "e9323c9304d8e9ab5f761cabd3c138dd5a0d34d1c79b7dddd7a8a9d934b495a0",
  "f12-hair-2.webp": "741db7c90bae69b40ce7b7d40de51b34bb9eaebada873973b4c3930b6586982d",
  "f12-hair-3.webp": "7443b35707a87c7c12f9ea0f284fb0ab50658313ec3821306b73436ccca6a1cb",
  "f13-hair-2.webp": "c9a8efcf46d2076c2ed0f80874c276a52198c29124741cc8618dd0facb73b2bf",
  "f13-hair-3.webp": "96d6ca1d83540f43da1f5ab117e97958a5ccebd44ac606e3e0fc7f355b849129",
  "f14-hair-2.webp": "c28bef052d5fbb160c6aa52a65cd8fac48e2a5fcde45b0177db72ffb67b0b4af",
  "f14-hair-3.webp": "a1148c3ed375e05720cd1af5a8067b9a7a3b975a653ea98c45ecdd15563b5d10",
  "f15-hair-2.webp": "7cfd807441ae25a2fa82cf5393483ff810d9ea4845684eb31baabfe74ebe44e9",
  "f15-hair-3.webp": "c9f9a6227e26bc14aba8601571a04eca842aa869ea0a039e723548e9d0d64154",
  "m11-hair-2.webp": "f948c781ae893ffbdb2835f1c2b0080b7716ad9f6f2bb72ef966e34cbc0381bc",
  "m11-hair-3.webp": "8bc245df87a91ab9fe9045560199b146a440c180adb1729002eae25e52f18624",
  "m12-hair-2.webp": "eda986772b6dee1aaaf360185aeb4a1a23ed23dfeb6902993797d21ed7e76405",
  "m12-hair-3.webp": "408f058821dc4f29d84619bb4ecbc38029c2aab7e88247fe7b924c30bff5bee2",
  "m13-hair-2.webp": "a336a1c9d59d8f84fd017477f0a95f06f0a083e7f1ea9ac742b8d6c07fdf9e23",
  "m13-hair-3.webp": "8519883c4ddb5408feb6beb9ec263d2926e3366703d1dae65e75d529ea79534d",
  "m14-hair-2.webp": "84e24288d266bb103beb19d664c4f7ca3fe0ff28f3931ccbdfbabc09b1ae06cb",
  "m14-hair-3.webp": "f7656853017713c7162f854dedb5d21048049c45502d2a5a95392186fd5c78d7"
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
