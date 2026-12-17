export const TUTOR_IDS=Object.freeze(['yuzu','noya','mongle']);
// 12-17 마린과 까몽이 퇴역하며 그 자리를 유주와 노야가 이어받았다. 옛 기록 · 주소 · 저장값의 id는 읽을 때 새 id로 바꾼다.
const LEGACY_TUTOR_IDS=Object.freeze({marin:'yuzu',marine:'yuzu',kkamong:'noya'});
// 자기 키만 옮긴다(「toString」 같은 Object.prototype 이름이 함수로 바뀌지 않게).
export const normalizeTutorId=id=>typeof id==='string'&&Object.hasOwn(LEGACY_TUTOR_IDS,id)?LEGACY_TUTOR_IDS[id]:id;
export const choiceKey=owner=>'synk.world.tutor.v1:'+encodeURIComponent(owner||'guest');
export function readTutorChoice(storage,owner='guest'){
 try{const data=JSON.parse(storage?.getItem(choiceKey(owner))||'null'),tutor=normalizeTutorId(data?.tutor);return data?.version===1&&data.completed===true&&TUTOR_IDS.includes(tutor)?tutor:null;}catch{return null;}
}
export function saveTutorChoice(storage,owner,tutor){
 tutor=normalizeTutorId(tutor);
 if(!TUTOR_IDS.includes(tutor))throw new TypeError('Unknown tutor');
 try{storage.setItem(choiceKey(owner),JSON.stringify({version:1,completed:true,tutor}));return true;}catch{return false;}
}
