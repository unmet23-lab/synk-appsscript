import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyCastingSelection,emptyStrategyData,normalizeCastingSelection,normalizeStrategyData,strategyOf,strategyView,strategyReadiness,applyStrategyAction} from './pulse-strategy.mjs';

const data={objective:'brand',product:'합성 제품',audience:'합성 고객',channels:['instagram'],primaryPromise:'오래 쓰는 제품',value1:'편안함',evidence1:'합성 내구성 시험 장면',value2:'튼튼함',memoryHook:'제품 이름',desiredAction:'자세히 보기'};
// voice는 11-03에 뺀 목소리 칸이다(유호님 「둘 다 전부 빼기」): 저장 모양을 지키려고 키는 남고 값은 늘 비어 있다.
const selection={modelId:'F12',hair:'wave',makeup:'natural',jacket:'blazer',top:'shirt',bottom:'trousers',voice:'',earrings:'stud',ring:'simple',outfit:'',notes:'밝은 분위기'};
const staff={author:'staff',authorId:'synthetic-staff',authorName:'합성 담당자',at:'2026-10-12T00:00:00.000Z'},customer={author:'customer',authorId:'synthetic-customer',authorName:'합성 고객',at:'2026-10-12T00:01:00.000Z'};
const save=(state,input,stamp=staff)=>applyStrategyAction(state,{action:'save_strategy',strategy:input},stamp);
const request=state=>applyStrategyAction(state,{action:'request_strategy_review'},staff);
const confirm=(state,revision=state.revision)=>applyStrategyAction(state,{action:'confirm_strategy',strategyRevision:revision},customer);
const rejects=run=>assert.throws(run,error=>error.status===400);

test('old strategies receive an optional, independent casting selection without changing the original row',()=>{
  const legacy={revision:1,data:{...data},request:null,confirmation:null,history:[]};
  const read=strategyOf(legacy),view=strategyView(legacy),empty=emptyCastingSelection();
  assert.deepEqual(read.data.castingSelection,empty);assert.deepEqual(view.data.castingSelection,empty);
  assert.equal(Object.hasOwn(legacy.data,'castingSelection'),false);
  assert.deepEqual(normalizeStrategyData(data).castingSelection,empty);
  assert.equal(strategyReadiness(normalizeStrategyData(data)).ready,true);
  assert.ok(request(save(null,data)).request,'casting is not required to request strategy review');
  read.data.castingSelection.modelId='M11';assert.deepEqual(view.data.castingSelection,empty);
  const first=emptyStrategyData(),second=emptyStrategyData();first.castingSelection.hair='short';assert.equal(second.castingSelection.hair,'');
  assert.deepEqual(strategyOf({data:{castingSelection:{modelId:'M11'}}}).data.castingSelection,{...empty,modelId:'M11'});
});

test('all prepared model and style options normalize without loose coercion, and a legacy voice stays empty',()=>{
  const enums={modelId:['','M11','F12','F13','F14','M12','F15','M03'],hair:['','original','look-2','look-3','short','bob','long-straight','wave','updo','custom'],makeup:['','natural','clean','glow','smoky','custom'],jacket:['','none','blazer','casual','leather','custom'],top:['','tshirt','shirt','knit','blouse','custom'],bottom:['','trousers','denim','skirt','custom'],earrings:['','none','stud','hoop','drop','custom'],ring:['','none','simple','layered','custom'],outfit:['','fullbody','look-1','look-2']};
  for(const [key,values]of Object.entries(enums))for(const value of values){const input={modelId:'M11',[key]:value};assert.equal(normalizeCastingSelection(input)[key],value,key+': '+value);}
  // 옛 화면이 보내는 목소리 A·B·C(모델 없이도)는 받되 비운다.
  for(const voice of ['','A','B','C'])for(const modelId of ['','M11']){const result=normalizeCastingSelection({modelId,voice});assert.deepEqual(result,{...emptyCastingSelection(),modelId},voice+'/'+modelId);}
  assert.deepEqual(normalizeStrategyData({...data,castingSelection:selection}).castingSelection,selection);
  const normalized=normalizeCastingSelection({...selection,notes:'  요청\n사항\t확인  '});assert.equal(normalized.notes,'요청\n사항\t확인');
  assert.equal(normalizeCastingSelection({notes:'x'.repeat(1000)}).notes.length,1000);
});

test('invalid nested keys, types, options, control characters and unknown voice values are rejected',()=>{
  // 2026-12-09 유호님 지시로 지운 옛 스톡모델 12명의 ID는 더 이상 받지 않는다.
  for(const modelId of ['M01','M02','M04','M05','M06','F01','F02','F03','F04','F05','F06','F07'])rejects(()=>normalizeCastingSelection({modelId}));
  for(const input of [undefined,null,[],false,7,'F12',{extra:'hidden'},{notes:{private:'hidden'}},{notes:null},{notes:undefined},{notes:'x'.repeat(1001)},{notes:'bad\u0000value'},{notes:'bad\u001fvalue'},{modelId:'M99'},{voice:'D'},{modelId:'F12',voice:'a'}])rejects(()=>normalizeStrategyData({castingSelection:input}));
  for(const key of ['modelId','hair','makeup','jacket','top','bottom','voice','earrings','ring','outfit'])for(const value of [null,undefined,0,false,[],{},'unknown'])rejects(()=>normalizeCastingSelection({modelId:'M11',[key]:value}));
  rejects(()=>save(null,{...data,castingSelection:{...selection,privateAssetUrl:'https://example.test/private'}}));
});

test('legacy clients preserve selections and explicit empty fields clear them',()=>{
  const first=save(null,{...data,castingSelection:selection},customer);
  const next=save(first,{...data,product:'수정 제품'});
  assert.deepEqual(next.data.castingSelection,selection);assert.deepEqual(next.history[0].data.castingSelection,selection);
  assert.notEqual(next.data.castingSelection,first.data.castingSelection);
  const cleared=save(next,{...data,castingSelection:emptyCastingSelection()},customer);
  assert.deepEqual(cleared.data.castingSelection,emptyCastingSelection());assert.deepEqual(cleared.history.at(-1).data.castingSelection,selection);
  assert.deepEqual(first.data.castingSelection,selection,'previous states remain unchanged');
  const emptyObject=save(first,{...data,castingSelection:{}});assert.deepEqual(emptyObject.data.castingSelection,emptyCastingSelection());
});

test('a customer casting change keeps the confirmed plan; staff casting changes and plan edits need a new confirmation',()=>{
  const confirmed=confirm(request(save(null,{...data,castingSelection:selection})));
  const changed={...selection,modelId:'M12',hair:'short'};
  // The confirmation covers the message, evidence, action and requests, so a customer's own model or style choice carries it to the new version.
  const next=save(confirmed,{...data,castingSelection:changed},customer);
  assert.equal(next.revision,2);assert.deepEqual(next.data.castingSelection,changed);
  assert.equal(next.request.strategyRevision,2);assert.equal(next.request.carriedFrom,1);
  assert.equal(next.confirmation.strategyRevision,2);assert.equal(next.confirmation.carriedFrom,1);assert.equal(next.confirmation.at,confirmed.confirmation.at);
  assert.deepEqual(next.history[0].data.castingSelection,selection);assert.equal(next.history[0].confirmation.strategyRevision,1);
  assert.equal(confirmed.confirmation.strategyRevision,1,'the previous state is unchanged');assert.equal(strategyView(next).confirmation.carriedFrom,1);
  const again=save(next,{...data,castingSelection:{...changed,notes:'다시 고름'}},customer);
  assert.equal(again.confirmation.strategyRevision,3);assert.equal(again.confirmation.carriedFrom,1,'names the version the customer actually confirmed');
  assert.throws(()=>confirm(again),error=>error.status===409);
  assert.equal(save(next,{...data,castingSelection:changed},customer),next,'saving unchanged content keeps the version, request and confirmation');
  // Staff casting edits and any plan edit go back to the customer for a new confirmation.
  for(const edited of [save(next,{...data,castingSelection:{...changed,modelId:'F14',voice:''}}),save(next,{...data,primaryPromise:'바뀐 약속',castingSelection:{...changed,modelId:'F14',voice:''}},customer)]){
    assert.equal(edited.revision,3);assert.equal(edited.request,null);assert.equal(edited.confirmation,null);
    assert.equal(edited.history.at(-1).confirmation.strategyRevision,2);
    assert.throws(()=>confirm(request(edited),2),error=>error.status===409);
    const updated=confirm(request(edited));assert.equal(updated.confirmation.strategyRevision,3);assert.equal(Object.hasOwn(updated.confirmation,'carriedFrom'),false);
  }
  let rolling=next;for(let i=0;i<24;i++)rolling=save(rolling,{...data,castingSelection:{...changed,notes:'선택 버전 '+i}});
  assert.equal(rolling.history.length,20);assert.equal(rolling.history.at(-1).data.castingSelection.notes,'선택 버전 22');
});

// 11-03 전에 저장된 줄(목소리 B)과 옛 화면이 다시 보내는 목소리: 보이지 않고, 그것만으로는 새 버전·확인 해제가 생기지 않는다.
test('a voice stored before 11-03 is hidden, and an old client resending it changes nothing',()=>{
  const confirmed=confirm(request(save(null,{...data,castingSelection:selection})));
  const legacy=structuredClone(confirmed);legacy.data.castingSelection.voice='B';legacy.history=[{revision:0,data:{castingSelection:{...selection,voice:'C'}}}];
  const view=strategyView(legacy);assert.equal(view.data.castingSelection.voice,'');assert.equal(view.history[0].data.castingSelection.voice,'');
  assert.deepEqual(view.data.castingSelection,selection);
  for(const stamp of [customer,staff])for(const voice of ['','B','A'])assert.equal(save(legacy,{...data,castingSelection:{...selection,voice}},stamp),legacy,stamp.author+' '+voice+': no new version');
  const next=save(legacy,{...data,castingSelection:{...selection,voice:'B',notes:'다시 고름'}},customer);
  assert.equal(next.revision,2);assert.equal(next.data.castingSelection.voice,'');assert.equal(next.confirmation.carriedFrom,1,'only the real casting edit counts');
});

test('public current and historical selections expose only validated strings and no nested extensions',()=>{
  const stored=save(null,{...data,castingSelection:selection});
  stored.data.castingSelection.privateExtension={assetUrl:'never-expose'};
  assert.equal(save(stored,{...data}),stored,'an unchanged legacy save keeps the stored version');
  const next=save(stored,{...data,product:'수정 제품'});
  assert.deepEqual(next.data.castingSelection.privateExtension,{assetUrl:'never-expose'},'legacy saves preserve stored extensions internally');
  const view=strategyView(next);
  assert.deepEqual(view.data.castingSelection,selection);assert.deepEqual(view.history[0].data.castingSelection,selection);
  assert.doesNotMatch(JSON.stringify(view),/privateExtension|never-expose|authorId|synthetic-staff/);
  assert.deepEqual(Object.keys(view.data.castingSelection),Object.keys(emptyCastingSelection()));
  const malformed={revision:1,data:{castingSelection:{modelId:'M99',voice:'A',hair:{private:'never-expose'},notes:{private:'never-expose'},extra:{private:'never-expose'}}},history:[{revision:0,data:{castingSelection:{modelId:'F12',notes:'bad\u0000value',private:'never-expose'}}}]};
  const safe=strategyView(malformed);
  assert.deepEqual(safe.data.castingSelection,emptyCastingSelection());
  assert.deepEqual(safe.history[0].data.castingSelection,{...emptyCastingSelection(),modelId:'F12'});
  assert.doesNotMatch(JSON.stringify(safe),/never-expose|private|M99/);
});

// 12-10 옛 스톡모델 삭제 후속(GA1 · GB1): 배포 전에 저장된 카탈로그 밖 과거 모델 ID는 화면에 빈 값으로 내려간다.
// 담당자가 다른 칸만 고쳐 빈 모델로 저장해도 안쪽 값을 지키고, 새 모델을 고르면 그 값으로 바뀌며, 처음 보내는 과거 모델 ID는 여전히 400이다.
test('a strategy saved with a deleted model keeps that inner model id when other fields are edited, switches on a new pick, and still refuses the deleted id as new input',()=>{
  const legacy={revision:1,data:{...normalizeStrategyData(data),castingSelection:{...emptyCastingSelection(),modelId:'F01',notes:'옛 메모'}},request:null,confirmation:null,history:[]};
  const shown=strategyView(legacy).data.castingSelection;assert.equal(shown.modelId,'','the screen never sees the deleted id');
  const same=save(legacy,{castingSelection:{...shown}});assert.equal(same,legacy,'no change, no new revision');
  const edited=save(legacy,{scheduleNotes:'다음 주 화요일 촬영',castingSelection:{...shown}});
  assert.equal(edited.revision,2);assert.equal(edited.data.scheduleNotes,'다음 주 화요일 촬영');assert.equal(edited.data.castingSelection.modelId,'F01','the inner model id survives an edit of another field');
  assert.equal(strategyView(edited).data.castingSelection.modelId,'');assert.equal(edited.history.at(-1).data.castingSelection.modelId,'F01');
  const switched=save(edited,{castingSelection:{...shown,modelId:'F12'}});assert.equal(switched.revision,3);assert.equal(switched.data.castingSelection.modelId,'F12');
  const cleared=save(switched,{castingSelection:{...shown,modelId:''}});assert.equal(cleared.data.castingSelection.modelId,'','a current model can still be cleared');
  // GC6: 배포 전에 열어 둔 구 화면은 저장된 F01을 그대로 돌려보낸다 — 메모만 고친 저장으로 받고 안쪽 F01을 지킨다. 다른 지운 모델(F02)은 400.
  const oldScreen=save(legacy,{castingSelection:{...shown,modelId:'F01',notes:'메모만 고침'}});
  assert.equal(oldScreen.revision,2);assert.equal(oldScreen.data.castingSelection.modelId,'F01');assert.equal(oldScreen.data.castingSelection.notes,'메모만 고침');
  assert.equal(strategyView(oldScreen).data.castingSelection.modelId,'');
  rejects(()=>save(legacy,{castingSelection:{...shown,modelId:'F02',notes:'메모만 고침'}}));rejects(()=>normalizeCastingSelection({modelId:'M02'}));
});

// 12-10 4차 보완(GA6): 지운 모델(F01)과 서버 비공개 확장 칸이 함께 저장된 제작 설계에서 담당자가 일정만 고쳐 castingSelection과 함께 저장해도
// 안쪽 모델 ID와 비공개 확장 칸이 현재 판에 그대로 남는다(화면 보기에는 둘 다 내리지 않는다).
test('saving a schedule edit with castingSelection keeps the stored deleted model id and private extension fields in the current revision',()=>{
  const legacy={revision:1,data:{...normalizeStrategyData(data),castingSelection:{...emptyCastingSelection(),modelId:'F01',privateExtension:{tag:'keep'}}},request:null,confirmation:null,history:[]};
  const shown=strategyView(legacy).data.castingSelection;
  assert.equal(shown.modelId,'');assert.equal(Object.hasOwn(shown,'privateExtension'),false);
  const edited=save(legacy,{scheduleNotes:'다음 주 수요일 촬영',castingSelection:{...shown}});
  assert.equal(edited.revision,2);assert.equal(edited.data.scheduleNotes,'다음 주 수요일 촬영');
  assert.equal(edited.data.castingSelection.modelId,'F01');
  assert.deepEqual(edited.data.castingSelection.privateExtension,{tag:'keep'});
  // 새 모델로 바꿔 저장해도 비공개 확장 칸은 남는다.
  const switched=save(edited,{castingSelection:{...shown,modelId:'F12'}});
  assert.equal(switched.data.castingSelection.modelId,'F12');assert.deepEqual(switched.data.castingSelection.privateExtension,{tag:'keep'});
  assert.doesNotMatch(JSON.stringify(strategyView(switched)),/privateExtension|"keep"/);
});
