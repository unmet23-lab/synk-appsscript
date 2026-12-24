'use strict';

const {cakeNote,describe}=require('./solio-cake-inquiry.cjs');
const {shopNote}=require('./solio-order-shop.cjs');
const {shape,limits,hasRule,problem,suggest}=require('./estimate-chat-rules.cjs');
const {withHours,usable}=require('./solio-shop-hours.cjs');
const actions=new Set(['shopBook','chatRules','chatSave','chatClear','chatUndo','chatSuggest','chatOrganize','chatOcr']);
const bookMessages={
    "PDF_CANCEL": "PDF 저장을 취소했습니다.",
    "PDF_LOGO": "로고는 2MB 이하, 가로세로 각 4096픽셀 이하 PNG/JPG 파일만 사용할 수 있습니다.",
    "PDF_INPUT": "입력 내용과 확인 여부를 다시 확인해 주세요.",
    "PDF_SAVE": "PDF 저장에 실패했습니다. 기존 파일을 덮어쓰지 않으니 새 이름으로 다시 시도해 주세요.",
    "OVERLAP": "작업 시간이 다른 제작 번호와 겹칩니다. 시간을 조정하거나 예외 확인 후 진행합니다.",
    "BACKUP_OPEN": "백업 파일(.soliobook)을 열지 못했습니다. 파일, 비밀번호, 같은 SYNK 회원 여부를 확인합니다.",
    "BACKUP_SAVE": "백업 .soliobook 파일 저장에 실패하면 기존 파일은 덮어쓰지 않으니 새 이름으로 저장해 주세요.",
    "BACKUP_CANCEL": "백업 또는 복구 작업을 취소했습니다.",
    "NOT_EMPTY": "빈 장부가 아니어서 복원할 수 없습니다. 기록이 없는 상태에서 다시 시도합니다.",
    "EXPIRED": "백업 미리보기를 확인한 지 5분이 지났거나 내용이 변경되어 백업을 다시 불러와야 합니다.",
    "RATE": "가격과 재료 설정 입력이 올바르지 않으니 값을 다시 확인해 주세요.",
    "NO_PRICE": "선택한 맛과 크기의 기본가가 없습니다. 가격과 재료 설정에서 먼저 등록합니다.",
    "OPTION": "선택한 옵션을 사용할 수 없거나 요금 설정이 올바르지 않습니다.",
    "QUOTE": "입력값 또는 가격 설정 문제로 견적을 계산할 수 없습니다.",
    "BUSY": "다른 저장소 작업이 진행 중입니다. 끝난 뒤 다시 시도합니다.",
    "CANCELLED": "취소된 주문에는 이 작업을 진행할 수 없습니다. 필요하면 취소를 되돌린 뒤 진행합니다.",
  "VALUE": "입력값이 잘못되었거나 범위를 벗어났습니다. 2000~2099년 날짜, 24시간 시각, 메뉴, 수량, 실측 1~86400초, 금지 정보를 확인해 주세요.",
  "STALE": "다른 작업으로 기록이 먼저 바뀌었습니다. 최신 내용을 새로고침한 뒤 다시 진행해 주세요.",
  "AUTH_CHANGED": "계정이 바뀌었습니다. 화면을 새로 불러와 로그인 계정을 확인해 주세요.",
  "CONSENT": "손님 연결 동의와 확인이 빠져 연결할 수 없습니다. 직접 확인한 뒤 체크해 주세요.",
  "NOT_FOUND": "요청한 제작 기록, 비교 기록, 연결 코드를 찾을 수 없습니다. 삭제 여부나 코드를 확인해 주세요.",
  "FULL": "저장 한도 2000건에 도달했습니다. 필요 없는 기록을 개별 삭제한 뒤 다시 시도해 주세요.",
  "STORE": "저장소 처리 중 오류가 났습니다. 기존 기록을 지키기 위해 덮어쓰지 않았으니 앱을 다시 열어 확인해 주세요."
};
const messages={
  VALUE:'입력을 확인해 주세요. 주문은 6,000자, 내 기준은 500자까지 쓸 수 있어요.',
  LIMITS:'준비시간은 1~720시간, 무료 문구는 0~50자 사이의 정수로 한 가지 이상 입력해 주세요.',
  STALE:'공방 기준이 바뀌었어요. 새 기준을 불러온 뒤 다시 확인해 주세요.',
  UNDO:'되돌릴 기준이 없습니다.',
  SUGGEST:'예약은 며칠 전까지인지, 레터링은 몇 자까지 무료인지 적거나 숫자를 직접 입력해 주세요.',
  AMBIGUOUS:'조건을 하나로 정하기 어렵습니다. 숫자를 직접 입력해 주세요.',
  AUTH_CHANGED:'창이나 로그인 정보가 바뀌었습니다. 견적 비서를 다시 열어 주세요.',
  STORE:'공방 기준을 확인할 수 없습니다. 저장 공간과 파일 상태를 확인해 주세요.',
  IMAGE:'PNG 또는 JPEG 한 장만 넣어 주세요. 최대 8MB, 가로와 세로 각 4,096픽셀, 총 800만 픽셀입니다.',
  UNSUPPORTED:'Windows 한국어 글자 인식을 사용할 수 없어요. 주문 글을 직접 붙여넣어 주세요.',
  BUSY:'다른 캡처를 읽고 있어요. 잠시 후 다시 시도해 주세요.',
  TIMEOUT:'글자 읽기에 시간이 걸리고 있어요. 주문 부분만 잘라 다시 시도해 주세요.',
  CANCELLED:'캡처 읽기를 취소했습니다.',
  OCR:'글자를 읽지 못했어요. 더 선명한 캡처를 선택하거나 글을 직접 붙여넣어 주세요.'
};
function checkedText(text,max) {
  if(typeof text!=='string'||text.length>max||!text.trim()||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(text))
    throw problem('VALUE');
  return text;
}

// Strip only recognizable message metadata. An unlabelled time could be the
// pickup time. Do not silently select one participant in a conversation.
function transcript(raw) {
  const senders=new Set(),parts=[];
  let check=false;
  for(const line of raw.normalize('NFKC').split(/\r\n?|\n/)){
    const item=line.trim();
    if(!item)continue;
    const mobile=/^(?:\d{4}(?:년|[./-])\s*\d{1,2}(?:월|[./-])\s*\d{1,2}(?:일|\.)?\s*)?(?:오전|오후)\s*\d{1,2}:\d{2}\s*,\s*([가-힣a-zA-Z ]{1,30})\s+:\s+(.*)$/.exec(item);
    const label=/문구|주문|레터링|케이크|케익|케잌|글씨|사이즈|크기|맛|수량|시각|시간|날짜|종류|예약|픽업|수령|오전|오후|일시|희망/;
    const message=/^\[([^\]\n]{1,60})\]\s*\[(?:(?:오전|오후)\s*)?\d{1,2}:\d{2}\]\s*(.*)$/.exec(item)
      || (mobile&&mobile[1].trim()&&!label.test(mobile[1])&&mobile);
    if(message){senders.add(message[1].trim());parts.push(message[2]);continue;}
    if(/^[-─]{3,}.*(?:년|요일).*[-─]{3,}$/.test(item)||/^\d{4}년\s*\d{1,2}월\s*\d{1,2}일\s*[월화수목금토일]요일$/.test(item))continue;
    if(/(?:오전|오후)\s*\d{1,2}:\d{2}\s*,|^\d{4}.+\d{1,2}:\d{2}\s*,|^(?:From|발신자|보낸\s*사람)\s*:/i.test(item))check=true;
    if(/^(?:보낸 메시지|내가 보낸 메시지|회원님이 보낸 답장|답장함|나|판매자|사장님|가게|고객|손님)\s*[:：]|\[.*?\]\s*\[|^>|^(?:오전|오후)\s*\d{1,2}:\d{2}$/.test(item))check=true;
    parts.push(item);
  }
  const body=parts.join('\n');
  if(senders.size>1||[...senders].some(name=>/^(나|사장님|판매자|공방|가게)$/.test(name)))check=true;
  if(/대신|취소|바꿔|바꾸|변경|수정|정정|아니고|아니라|말고|다른\s*주문|각각|두\s*종류|둘\s*중|또는|추가\s*주문|다시\s*주문|재주문|따로\s*주문|환불|새\s*주문|아까|방금|내일|모레|오늘|다음\s*주|이번\s*주|[월화수목금토일]요일|[가-힣]+\s*님이 보낸 메시지/.test(body))check=true;
  return {body:body.trim(),check};
}
function organize(text,canon,rules,clock={}){
  const {body,check}=transcript(checkedText(text,6000));
  const note=cakeNote(body,'케이크 주문');
  const result=shopNote(note||{fields:{},review:true},body,{...clock,canon,orderRules:rules});
  const {fields,warnings}=result;
  if(check)warnings.push('여러 사람의 대화, 날짜 또는 변경 요청이 섞였는지 확인하고 한 주문만 남겨 주세요.');
  if(!note||!Object.keys(fields).length)
    warnings.push('주문 정보를 찾지 못했어요. 손님이 보낸 주문 부분만 확인해 주세요.');
  if(note?.review)warnings.push('서로 다른 조건이나 모호한 표현이 있어요. 원문을 확인해 주세요.');
  const review=!!(result.review||warnings.length);
  const {summary,missing,draft}=describe({...result,review});
  return {fields,missing,warnings,review,summary,draft};
}

// A failed read is distinct from an empty shop. Keep the six fields usable,
// without offering drafts or letting a temporary failure replace a saved rule.
function readRules(store){
  try{return store.snapshot();}
  catch{return {unavailable:true,revision:'unavailable',leadHours:null,freeLetters:null,canUndo:false};}
}

async function chatAction(name,input,{store,valid,settings,hours=null,readImage,signal,changed,shopUI}){
  const ensure=()=>{if(!valid())throw problem('AUTH_CHANGED');};
  try{
    ensure();
    let data;
    switch(name){
      case 'shopBook':
        data=await store.book(input,valid,{...shopUI,signal});
        break;
      case 'chatRules':
        if(!shape(input,[]))throw problem('VALUE');
        data=readRules(store);
        break;
      case 'chatSave': case 'chatUndo': case 'chatClear':
        if(input?.revision==='unavailable')throw problem('STORE');
        data=await store.change(name,input,valid);
        changed();
        break;
      case 'chatSuggest':
        if(!shape(input,['text']))throw problem('VALUE');
        data=suggest(checkedText(input.text,500));
        break;
      case 'chatOrganize': {
        const once=shape(input,['revision','text','once']);
        if(!once&&!shape(input,['revision','text'])||once&&!shape(input.once,['leadHours','freeLetters']))throw problem('VALUE');
        const text=checkedText(input.text,6000);
        const canon=await settings();
        ensure();
        const saved=readRules(store);
        if(saved.revision!==input.revision)throw problem('STALE');
        const chosen=once?limits(input.once):limits(saved);
        if(once&&!hasRule(chosen))throw problem('LIMITS');
        const rules=saved.unavailable?{...chosen,unavailable:true}:chosen;
        // 이번 주문에만 다르게 쓰는 준비시간이 있으면 저장한 영업시간의 것 대신 그것을 본다
        const shop=withHours(canon||{},usable(hours)?{...hours,leadHours:chosen.leadHours??hours.leadHours}:hours);
        data=organize(text,shop,canon?rules:{...rules,planUnavailable:true});
        break;
      }
      case 'chatOcr': {
        if(!shape(input,['bytes'])||!(input.bytes instanceof Uint8Array)||!input.bytes.length||
           input.bytes.byteLength>8*1024*1024)throw problem('IMAGE');
        const text=await readImage(input.bytes,{signal});
        ensure();
        if(typeof text!=='string'||text.length>6000||!text.trim())throw problem('OCR');
        data={text:checkedText(text,6000)};
        break;
      }
      default:throw problem('VALUE');
    }
    ensure();
    return {ok:true,data};
  }catch(error){
    if(name==='shopBook'){
      const code=!valid()?'AUTH_CHANGED':Object.hasOwn(bookMessages,error?.code)?error.code:'STORE';
      return {ok:false,code,message:bookMessages[code]};
    }
    const code=!valid()?'AUTH_CHANGED':Object.hasOwn(messages,error?.code)?error.code:name==='chatOcr'?'OCR':'STORE';
    return {ok:false,code,message:messages[code]};
  }
}
module.exports={chatAction,isChatAction:name=>actions.has(name),organize};

