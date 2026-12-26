import {ALL_CASTING_MODELS,OUTFIT_IDS} from './public/pulse-app/casting-catalog.mjs';
import {personaRefOf} from './public/pulse-app/casting-choice.mjs';

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const TEXT_FIELDS=['product','audience','situation','barrier','targetNotes','successMetric','successTarget','measurementWindow','baseline','measurementSource','primaryPromise','value1','evidence1','value2','evidence2','value3','evidence3','memoryHook','desiredAction','channelNotes','budgetNotes','mood','visualStyle','dialogue','voice','wardrobe','casting','subtitles','screenCopy','scope','rightsNotes','scheduleNotes','revisionNotes','notes'];
const ENUMS={objective:['','sales','brand','both'],distribution:['','owned','paid','mixed'],aspectRatio:['','9:16','16:9','1:1','4:5','multiple','other'],planInterest:['','basic','premium','custom']};
const CHANNELS=['instagram','youtube','facebook','tiktok','website','blog','offline','tv','other'];
const NUMBERS={durationSeconds:[1,600],budgetProduction:[0,1e12],budgetMedia:[0,1e12]};
// hair: 'original'·'look-2'·'look-3'은 고른 모델의 헤어 1·2·3(casting-catalog의 hairLabels)이다. 옛 공통 값은 저장된 선택을 읽으려고 남긴다.
// modelId는 고객 앱 카탈로그와 같은 목록이다(casting-catalog.mjs ALL_CASTING_MODELS).
// voice는 11-03에 뺀 목소리 칸이다(유호님 「둘 다 전부 빼기」). 저장 모양과 변경 비교가 흔들리지 않게 키는 남기고,
// 옛 화면·저장본이 보내는 A·B·C는 받되 늘 빈 값으로 두고 보여 주지도 않는다(고객 앱 normalizeDemoCasting과 같은 규칙).
const CASTING_ENUMS={modelId:['',...ALL_CASTING_MODELS.map(model=>model.id)],hair:['','original','look-2','look-3','short','bob','long-straight','wave','updo','custom'],makeup:['','natural','clean','glow','smoky','custom'],jacket:['','none','blazer','casual','leather','custom'],top:['','tshirt','shirt','knit','blouse','custom'],bottom:['','trousers','denim','skirt','custom'],voice:['','A','B','C'],earrings:['','none','stud','hoop','drop','custom'],ring:['','none','simple','layered','custom'],outfit:['',...OUTFIT_IDS]};
// outfit(2026-11-10 옷 · 머리 고르기): 고른 모델의 옷 세 벌 — 사진 파일 키 그대로 fullbody(기본 옷) · look-1 · look-2(casting-catalog modelLooks).
// 맨 끝에 둔다: 빈 값이면 바뀐 것 보기 열쇠(client-changes keyedCurrent)가 이 키를 빼고 세어 그 전 판의 모양 · 차례와 같다.
const CASTING_FIELDS=[...Object.keys(CASTING_ENUMS),'notes'];
// 전용 인물 참조(2026-11-09 판 1, 기획 12-2 「선택 값」): castingSelection.personaRef={personaId,revisionId}. 고르는 값(enum)이 아니라
// 서버가 인물 사용 승인 때 붙이는 값이라, 제작 설계 저장은 이 칸을 받아도 쓰지 않고 지금 값을 그대로 둔다(옛 화면이 보내지 않아도 지워지지 않게).
// 비어 있으면 키 자체가 없다 — 옛 프로젝트의 모양 · 비교가 그대로다.
const PERSONA_FIELD='personaRef';
const FIELDS=[...TEXT_FIELDS,...Object.keys(ENUMS),...Object.keys(NUMBERS),'channels','destinationUrl','proposedDeadline','castingSelection'];
const HISTORY_LIMIT=20;

// Use the same names the customer fills in when reporting missing or changed fields.
export const CUSTOMER_STRATEGY_LABELS={objective:'이 광고에서 가장 중요한 목적',product:'무엇을 소개하나요?',audience:'주로 누구에게 보여줄까요?',situation:'그 사람은 언제 필요를 느끼나요?',barrier:'선택을 망설이는 이유는 무엇인가요?',targetNotes:'대상에 대해 더 알려줄 내용',successMetric:'어떤 지표를 볼까요?',successTarget:'기대하는 변화·목표',measurementWindow:'언제 확인할까요?',baseline:'비교할 이전 상태',measurementSource:'어디에서 확인하나요?',primaryPromise:'기억하게 할 메시지 하나',value1:'보조 가치 1',evidence1:'이 메시지를 믿을 근거',value2:'보조 가치 2',evidence2:'이를 뒷받침할 자료 2',value3:'보조 가치 3',evidence3:'이를 뒷받침할 자료 3',memoryHook:'보고 난 뒤 무엇이 기억나면 좋을까요?',desiredAction:'시청 후 유도할 행동 하나',channels:'어디에서 보여줄 예정인가요?',channelNotes:'채널별로 필요한 점',distribution:'어떻게 노출할 예정인가요?',aspectRatio:'필요한 화면 비율',durationSeconds:'희망 영상 길이',destinationUrl:'이동할 주소',budgetProduction:'제작에 생각하는 예산',budgetMedia:'광고 노출에 생각하는 예산',budgetNotes:'예산에 관해 함께 볼 내용',planInterest:'상담하고 싶은 구성',mood:'전체 분위기',visualStyle:'색감·구도·화면의 느낌',dialogue:'등장인물이 하는 말',voice:'목소리·말하는 느낌',wardrobe:'의상·소품의 느낌',casting:'등장인물에 바라는 점',castingSelection:'모델·스타일 선택',subtitles:'말소리를 옮기는 자막',screenCopy:'별도로 강조할 화면 문구',scope:'필요한 결과물과 범위',rightsNotes:'사용처·사용 기간·권리 관련 내용',proposedDeadline:'희망 전달일',scheduleNotes:'일정에서 고려할 것',revisionNotes:'수정·확인 방식에서 상의할 것',notes:'기타·메모'};

export function emptyCastingSelection(){return Object.fromEntries(CASTING_FIELDS.map(key=>[key,'']));}
export function emptyStrategyData(){return {...Object.fromEntries(TEXT_FIELDS.map(key=>[key,''])),...Object.fromEntries(Object.keys(ENUMS).map(key=>[key,''])),...Object.fromEntries(Object.keys(NUMBERS).map(key=>[key,null])),channels:[],destinationUrl:'',proposedDeadline:'',castingSelection:emptyCastingSelection()};}
export function emptyStrategy(){return {revision:0,data:emptyStrategyData(),request:null,confirmation:null,history:[]};}
function text(value,key){if(value===undefined)return '';if(typeof value!=='string'||value.length>(key==='notes'?3000:1000)||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value))throw fail('제작 설계의 입력 내용과 길이를 확인해 주세요.');return value.trim();}
export function normalizeCastingSelection(input){
  if(!object(input)||Object.keys(input).some(key=>!CASTING_FIELDS.includes(key)&&key!==PERSONA_FIELD))throw fail('모델과 스타일 선택 항목을 확인해 주세요.');
  const result=emptyCastingSelection();
  for(const [key,values]of Object.entries(CASTING_ENUMS)){const value=Object.hasOwn(input,key)?input[key]:'';if(!values.includes(value))throw fail('모델과 스타일 선택값을 확인해 주세요.');result[key]=value;}
  if(Object.hasOwn(input,'notes')&&typeof input.notes!=='string')throw fail('모델과 스타일 요청 내용을 확인해 주세요.');
  result.notes=text(input.notes,'castingNotes');
  result.voice='';
  return result;
}
export function normalizeStrategyData(input){
  if(!object(input)||Object.keys(input).some(key=>!FIELDS.includes(key)))throw fail('제작 설계 입력 항목을 확인해 주세요.');
  const result=emptyStrategyData();
  for(const key of TEXT_FIELDS)result[key]=text(input[key],key);
  for(const [key,values]of Object.entries(ENUMS)){const value=input[key]===undefined?'':input[key];if(!values.includes(value))throw fail('제작 설계의 선택 항목을 확인해 주세요.');result[key]=value;}
  for(const [key,[min,max]]of Object.entries(NUMBERS)){const value=input[key]??null;if(value!==null&&(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max))throw fail('제작 설계의 길이와 예산 범위를 확인해 주세요.');result[key]=value;}
  const channels=input.channels===undefined?[]:input.channels;if(!Array.isArray(channels)||channels.length>CHANNELS.length||new Set(channels).size!==channels.length||channels.some(value=>!CHANNELS.includes(value)))throw fail('게재할 채널을 확인해 주세요.');result.channels=[...channels];
  const destination=text(input.destinationUrl,'destinationUrl');if(destination){let parsed;try{parsed=new URL(destination);}catch{throw fail('https://로 시작하는 주소를 넣어 주세요.');}if(parsed.protocol!=='https:'||parsed.username||parsed.password)throw fail('https://로 시작하는 주소를 넣어 주세요.');result.destinationUrl=parsed.href;}
  const deadline=text(input.proposedDeadline,'proposedDeadline');if(deadline&&(!/^\d{4}-\d{2}-\d{2}$/.test(deadline)||!Number.isFinite(Date.parse(deadline+'T00:00:00Z'))||new Date(deadline+'T00:00:00Z').toISOString().slice(0,10)!==deadline))throw fail('희망 일자를 확인해 주세요.');result.proposedDeadline=deadline;
  if(Object.hasOwn(input,'castingSelection'))result.castingSelection=normalizeCastingSelection(input.castingSelection);
  return result;
}

// Reading legacy rows adds a default without rewriting their existing fields.
// Unknown stored fields survive subsequent saves but never enter the public view.
export function strategyOf(value){const base=emptyStrategy();if(!object(value))return base;const data=object(value.data)?structuredClone(value.data):{};return {...structuredClone(value),revision:Number.isSafeInteger(value.revision)&&value.revision>=0?value.revision:0,data:{...base.data,...data,castingSelection:{...base.data.castingSelection,...(object(data.castingSelection)?data.castingSelection:{})}},request:value.request?structuredClone(value.request):null,confirmation:value.confirmation?structuredClone(value.confirmation):null,history:Array.isArray(value.history)?structuredClone(value.history):[]};}
function safeCastingSelection(value){
  const result=emptyCastingSelection();if(!object(value))return result;
  for(const [key,values]of Object.entries(CASTING_ENUMS))if(values.includes(value[key]))result[key]=value[key];
  if(typeof value.notes==='string'&&value.notes.length<=1000&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value.notes))result.notes=value.notes.trim();
  result.voice='';
  const ref=personaRefOf(value[PERSONA_FIELD]);if(ref)result[PERSONA_FIELD]=ref;
  return result;
}
function safeData(value){const defaults=emptyStrategyData();return Object.fromEntries(FIELDS.map(key=>[key,key==='castingSelection'?safeCastingSelection(value?.[key]):structuredClone(value?.[key]??defaults[key])]));}
function metadata(value){if(!object(value))return null;return {strategyRevision:value.strategyRevision,author:value.author,authorName:value.authorName,at:value.at,...(Number.isSafeInteger(value.carriedFrom)?{carriedFrom:value.carriedFrom}:{})};}
function snapshot(value){return {revision:value.revision,data:structuredClone(value.data),request:structuredClone(value.request),confirmation:structuredClone(value.confirmation),...(value.updatedAt?{updatedAt:value.updatedAt,author:value.author,authorName:value.authorName,authorId:value.authorId}:{})};}
function safeSnapshot(value){return {revision:value.revision,data:safeData(value.data),request:metadata(value.request),confirmation:metadata(value.confirmation),...(value.updatedAt?{updatedAt:value.updatedAt,author:value.author,authorName:value.authorName}:{})};}
export function strategyView(value){const strategy=strategyOf(value);return {...safeSnapshot(strategy),history:strategy.history.map(safeSnapshot)};}
export function strategyReadiness(data){
  const missing=['primaryPromise','evidence1','desiredAction'].filter(key=>typeof data?.[key]!=='string'||!data[key].trim());
  return {ready:missing.length===0,missing};
}
export function applyStrategyAction(value,input,stamp){
  const strategy=strategyOf(value),staff=stamp.author==='staff';
  if(input.action==='save_strategy'){
    if(!object(input.strategy))throw fail('제작 설계 입력 항목을 확인해 주세요.');
    // 지금 카탈로그 밖의 과거 모델 ID(지운 모델)가 저장돼 있고, 화면이 빈 값이나 그 ID를 그대로 돌려보내면(배포 전에 연 구 화면) 다른 칸만 고친 저장으로 본다 —
    // 검증에는 빈 값으로 넘기고 저장할 때 안쪽 값을 지킨다(GC6). 그와 다른 카탈로그 밖 ID는 그대로 넘겨 400으로 막는다. 새 모델을 고르면 그 값으로 바뀐다.
    const was=strategy.data.castingSelection||{};
    const legacyModel=typeof was.modelId==='string'&&was.modelId&&!CASTING_ENUMS.modelId.includes(was.modelId)?was.modelId:'';
    const sentCasting=Object.hasOwn(input.strategy,'castingSelection')&&object(input.strategy.castingSelection)?input.strategy.castingSelection:null;
    const incomingModel=sentCasting?sentCasting.modelId:undefined;
    const keepLegacy=!!sentCasting&&Boolean(legacyModel)&&(incomingModel===''||incomingModel===legacyModel);
    const strategyInput=keepLegacy?{...input.strategy,castingSelection:{...sentCasting,modelId:''}}:input.strategy;
    const data={...structuredClone(strategy.data),...normalizeStrategyData({...safeData(strategy.data),...strategyInput})};
    if(!Object.hasOwn(input.strategy,'castingSelection'))data.castingSelection=structuredClone(strategy.data.castingSelection);
    else{
      const ref=personaRefOf(strategy.data.castingSelection?.[PERSONA_FIELD]);if(ref)data.castingSelection[PERSONA_FIELD]=ref;
      // 옷 칸을 모르는 옛 화면(배포 사이의 캐시)이 저장해도 같은 모델의 고른 옷은 지우지 않는다. 모델을 바꿨으면 빈 값 그대로.
      if(keepLegacy)data.castingSelection.modelId=legacyModel;
      // 서버가 붙인 비공개 확장 칸(고르는 칸 · 전용 인물 참조 밖의 키)은 화면이 보내지 않으므로 지금 값을 그대로 둔다(GA6).
      for(const key of Object.keys(was).filter(key=>!CASTING_FIELDS.includes(key)&&key!==PERSONA_FIELD))data.castingSelection[key]=structuredClone(was[key]);
      if(!Object.hasOwn(input.strategy.castingSelection,'outfit')&&was.modelId===data.castingSelection.modelId&&OUTFIT_IDS.includes(was.outfit))data.castingSelection.outfit=was.outfit;
    }
    // 바뀐 칸이 없으면 새 버전을 만들지 않는다(받은 확인 요청·확인이 그대로 남는다). 호출하는 쪽은 같은 값이 돌아오면 저장을 건너뛴다.
    const before=safeData(strategy.data),after=safeData(data),changed=FIELDS.filter(key=>JSON.stringify(before[key])!==JSON.stringify(after[key]));
    if(strategy.revision>0&&!changed.length)return value;
    if(strategy.revision>=Number.MAX_SAFE_INTEGER)throw fail('제작 설계를 더 저장할 수 없어요.',409);
    const history=strategy.revision>0?[...strategy.history,snapshot(strategy)].slice(-HISTORY_LIMIT):strategy.history.slice(-HISTORY_LIMIT);
    // 고객이 모델·스타일만 바꿨으면 확인한 메시지·근거·행동·추가 요청은 그대로이므로, 지금 버전에 걸린 확인 요청과 확인을 새 버전으로 이어 준다.
    // carriedFrom에는 실제로 확인한 버전을 남긴다. 제작자가 바꾼 모델·스타일은 고객이 다시 확인한다.
    const castingOnly=!staff&&strategy.revision>0&&changed.length===1&&changed[0]==='castingSelection';
    const carry=record=>castingOnly&&object(record)&&record.strategyRevision===strategy.revision?{...structuredClone(record),strategyRevision:strategy.revision+1,carriedFrom:Number.isSafeInteger(record.carriedFrom)?record.carriedFrom:strategy.revision}:null;
    return {...strategy,revision:strategy.revision+1,data,request:carry(strategy.request),confirmation:carry(strategy.confirmation),history,updatedAt:stamp.at,author:stamp.author,authorName:stamp.authorName,authorId:stamp.authorId};
  }
  if(input.action==='request_strategy_review'){
    if(!staff)throw fail('확인 요청은 담당자만 할 수 있어요.',403);
    if(!strategy.revision||!strategyReadiness(strategy.data).ready)throw fail('기억할 메시지, 믿을 근거, 보고 나서 할 행동을 먼저 채워 주세요.',409);
    if(strategy.request?.strategyRevision===strategy.revision)throw fail('이미 이 제작 설계의 확인을 요청했어요.',409);
    return {...strategy,request:{strategyRevision:strategy.revision,...stamp},confirmation:null};
  }
  if(input.action==='confirm_strategy'){
    if(staff)throw fail('제작 설계 확인은 고객 화면에서만 남길 수 있어요.',403);
    if(!Number.isSafeInteger(input.strategyRevision)||input.strategyRevision!==strategy.revision||strategy.request?.strategyRevision!==strategy.revision)throw fail('확인 요청을 받은 제작 설계가 그사이 바뀌었어요. 최신 내용을 불러와 주세요.',409);
    if(strategy.confirmation?.strategyRevision===strategy.revision)throw fail('이미 이 제작 설계를 확인했어요.',409);
    return {...strategy,confirmation:{strategyRevision:strategy.revision,...stamp}};
  }
  throw fail('제작 설계 요청을 확인해 주세요.');
}

export function sceneStrategy(input,found,value){
  const strategy=strategyOf(value);
  if(found&&!Object.hasOwn(input,'purpose')&&!Object.hasOwn(input,'valueNumbers'))return {purpose:found.purpose??'',valueNumbers:structuredClone(found.valueNumbers??[]),strategyRevision:found.strategyRevision??0,valueLabels:structuredClone(found.valueLabels??[])};
  const purpose=input.purpose===undefined?(found?.purpose??''):input.purpose,numbers=input.valueNumbers===undefined?(found?.valueNumbers??[]):input.valueNumbers;
  if(!['','hook','value','proof','cta'].includes(purpose))throw fail('장면의 역할을 확인해 주세요.');
  if(!Array.isArray(numbers)||numbers.length>3||new Set(numbers).size!==numbers.length||numbers.some(number=>!Number.isInteger(number)||number<1||number>3))throw fail('장면에 연결할 가치 번호를 확인해 주세요.');
  const valueLabels=numbers.map(number=>{const label=strategy.data['value'+number];if(typeof label!=='string'||!label.trim())throw fail('지금 제작 설계에 적은 가치만 장면에 연결할 수 있어요.');return {number,text:label};});
  return {purpose,valueNumbers:[...numbers],strategyRevision:strategy.revision,valueLabels};
}
