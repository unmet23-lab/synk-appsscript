// PULSE 관리자 운영 설정(2026-12-07): 기본 입금 계좌 안내 · 카톡 복붙 템플릿 · 기능 스위치 연동.
// 직원 모두가 기본 계좌와 템플릿을 읽어 결제 안내 창과 카톡 복붙에 쓰고, 수정은 관리자만 한다.
export const PULSE_OPS_SETTINGS_KIND='pulseOpsSettings';
const ID='main';

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const BLOCKED=new RegExp('['+[[0x00,0x09],[0x0b,0x1f],[0x7f,0x9f],[0x2028,0x2029],[0x202a,0x202e],[0x2066,0x2069]].map(([from,to])=>String.fromCharCode(from)+'-'+String.fromCharCode(to)).join('')+']');

export const KAKAO_TEMPLATE_KEYS=Object.freeze(['kmong','received','direction','progress','payment','draft','preview','final','results','nudge']);

export const DEFAULT_KAKAO_TEMPLATES=Object.freeze({
  // 12-18 크몽 주문으로 연 방: 크몽 메시지는 바깥 링크를 막을 수 있어 {link} 대신 https 없는 앱 주소와 초대코드를 쓴다(화면 staff-helpers와 한 글자까지 같다).
  kmong:'안녕하세요 {customer}님, SYNK PULSE입니다. 크몽 주문 확인했어요. workspace.synk.im/pulse-app 첫 화면의 「내 광고 방」에서 초대코드 {code}를 넣으시면 전용 방이 열려요. 제품 사진과 로고, 광고에 담을 이야기를 적어 주시면 바로 시작할게요.',
  received:'안녕하세요 {customer}님, SYNK PULSE입니다. 보내 주신 의뢰서 잘 받았어요. 평일 10시부터 19시 사이에 내용을 살펴보고, 혹시 빠진 것이 있으면 그 칸만 다시 여쭐게요. 아래 전용 링크에서 지금 어디까지 왔는지 편하게 보실 수 있어요.\n{link}',
  direction:'안녕하세요 {customer}님, SYNK PULSE입니다. 보내 주신 의뢰서를 바탕으로 방향 두 안을 준비해 두었어요. 아래 전용 링크에서 편한 쪽을 골라 주시면 바로 글 콘티를 써서 보내 드릴게요.\n{link}',
  progress:'안녕하세요 {customer}님, SYNK PULSE입니다. 현재 {title} 작업을 차분히 이어 가고 있어요. 따로 챙기실 부분은 없으니, 다음 확인하실 내용이 준비되면 다시 말씀드릴게요. 아래 전용 링크에서 지금 어디까지 왔는지도 편하게 보실 수 있어요.\n{link}',
  payment:'안녕하세요 {customer}님, SYNK PULSE입니다. 1차안 확인 감사해요. 방 안에 결제 안내(금액과 계좌)를 적어 두었어요. 입금 시 접수 번호({number})를 함께 적어 주시면 확인 후 바로 제작에 들어갈게요.\n{link}',
  draft:'안녕하세요 {customer}님, SYNK PULSE입니다. {title} 1차안을 올려 두었어요. 보시고 고칠 곳이 있으면 편하게 남겨 주세요.\n{link}',
  preview:'안녕하세요 {customer}님, SYNK PULSE입니다. {title} 시안이 도착했어요. 보시다가 바꿀 곳에 의견을 남겨 주시거나, 괜찮으면 승인 버튼을 눌러 주세요.\n{link}',
  final:'안녕하세요 {customer}님, SYNK PULSE입니다. {title} 최종 완성본을 올려 두었어요. 바로 내려받으실 수 있고, 원하시면 무료 판매 추적 링크도 바로 세팅해 드릴게요.\n{link}',
  results:'안녕하세요 {customer}님, SYNK PULSE입니다. 이번 달 판매 결과 리포트를 방에 올려 두었어요. 링크로 들어와 결제한 손님 숫자를 한눈에 보실 수 있어요.\n{link}',
  nudge:'안녕하세요 {customer}님, SYNK PULSE입니다. 바쁘실 텐데 혹시 {title} 확인하실 시간이 있으실까요? 애매하거나 고민되는 부분이 있으면 톡으로 편하게 말씀해 주세요.\n{link}',
});

const EMPTY_BANK=Object.freeze({bank:'',account:'',holder:'',note:''});

function cleanText(value,max,label,{lines=false}={}){
  if(value===undefined||value===null)return '';
  if(typeof value!=='string'||!value.isWellFormed()||BLOCKED.test(value)||(!lines&&value.includes('\n'))||[...value.trim()].length>max)throw fail(`${label} 내용을 확인해 주세요.`);
  return value.trim();
}

export function formatBankGuide(bankGuide){
  if(!object(bankGuide))return '';
  const bank=typeof bankGuide.bank==='string'?bankGuide.bank.trim():'';
  const account=typeof bankGuide.account==='string'?bankGuide.account.trim():'';
  const holder=typeof bankGuide.holder==='string'?bankGuide.holder.trim():'';
  const note=typeof bankGuide.note==='string'?bankGuide.note.trim():'';
  const head=[bank,account].filter(Boolean).join(' ');
  const line1=head?(holder?`${head} (예금주: ${holder})`:head):(holder?`예금주: ${holder}`:'');
  return [line1,note].filter(Boolean).join('\n');
}

const clipChars=(value,max)=>typeof value==='string'?[...value.trim()].slice(0,max).join(''):'';
function readStored(stored){
  const bankRaw=object(stored?.bankGuide)?stored.bankGuide:EMPTY_BANK;
  const bankGuide={
    bank:clipChars(bankRaw.bank,40),
    account:clipChars(bankRaw.account,60),
    holder:clipChars(bankRaw.holder,40),
    note:clipChars(bankRaw.note,300),
  };
  const tplRaw=object(stored?.kakaoTemplates)?stored.kakaoTemplates:{};
  const kakaoTemplates=Object.fromEntries(KAKAO_TEMPLATE_KEYS.map(key=>{
    const val=typeof tplRaw[key]==='string'?tplRaw[key].trim():'';
    return [key,val||DEFAULT_KAKAO_TEMPLATES[key]];
  }));
  return {
    revision:Number.isSafeInteger(stored?.revision)?stored.revision:0,
    bankGuide:{...bankGuide,formatted:formatBankGuide(bankGuide)},
    kakaoTemplates,
    updatedAt:typeof stored?.updatedAt==='string'?stored.updatedAt:null,
    updatedBy:typeof stored?.updatedBy==='string'?stored.updatedBy:null,
  };
}

export function createPulseOpsSettings({store,features=null,clock=()=>new Date().toISOString()}){
  if(!store)throw new TypeError('운영 설정 저장소가 필요해요.');
  const liveUser=user=>{
    const live=store.get('users',user?.id);
    if(!live?.active)throw fail('먼저 로그인해 주세요.',401);
    return live;
  };
  const read=()=>readStored(store.get(PULSE_OPS_SETTINGS_KIND,ID)||null);

  function staffView(user){
    const live=liveUser(user);
    const isAdmin=live.role==='admin';
    return {
      ...read(),
      canEdit:isAdmin,
      features:isAdmin&&features?features.settings(live):null,
    };
  }

  function save(user,input,{onCommit=null}={}){
    const live=liveUser(user);
    if(live.role!=='admin')throw fail('관리자만 운영 설정을 바꿀 수 있어요.',403);
    if(!object(input)||Object.keys(input).some(key=>!['revision','bankGuide','kakaoTemplates','features'].includes(key)))throw fail('운영 설정 입력 항목을 확인해 주세요.');

    return store.transaction(()=>{
      const current=read();
      if(!Number.isSafeInteger(input.revision)||input.revision<0)throw fail('운영 설정 판 번호를 확인해 주세요.');
      if(input.revision!==current.revision)throw fail('그사이 다른 창에서 운영 설정을 바꿨어요. 새로 불러온 뒤 다시 저장해 주세요.',409);

      let nextBank={bank:current.bankGuide.bank,account:current.bankGuide.account,holder:current.bankGuide.holder,note:current.bankGuide.note};
      if(input.bankGuide!==undefined){
        if(!object(input.bankGuide)||Object.keys(input.bankGuide).some(key=>!['bank','account','holder','note'].includes(key)))throw fail('기본 입금 계좌 항목을 확인해 주세요.');
        nextBank={
          bank:Object.hasOwn(input.bankGuide,'bank')?cleanText(input.bankGuide.bank,40,'은행명'):current.bankGuide.bank,
          account:Object.hasOwn(input.bankGuide,'account')?cleanText(input.bankGuide.account,60,'계좌번호'):current.bankGuide.account,
          holder:Object.hasOwn(input.bankGuide,'holder')?cleanText(input.bankGuide.holder,40,'예금주'):current.bankGuide.holder,
          note:Object.hasOwn(input.bankGuide,'note')?cleanText(input.bankGuide.note,300,'입금 안내 메모',{lines:true}):current.bankGuide.note,
        };
      }

      let nextTemplates={...current.kakaoTemplates};
      if(input.kakaoTemplates!==undefined){
        if(!object(input.kakaoTemplates)||Object.keys(input.kakaoTemplates).some(key=>!KAKAO_TEMPLATE_KEYS.includes(key)))throw fail('카톡 안내 템플릿 항목을 확인해 주세요.');
        for(const key of Object.keys(input.kakaoTemplates)){
          const cleaned=cleanText(input.kakaoTemplates[key],500,`카톡 템플릿(${key})`,{lines:true});
          nextTemplates[key]=cleaned||DEFAULT_KAKAO_TEMPLATES[key];
        }
      }

      if(input.features!==undefined){
        if(!features)throw fail('기능 스위치 설정을 사용할 수 없어요.',503);
        features.configure(live,input.features);
      }
      store.put(PULSE_OPS_SETTINGS_KIND,ID,{
        revision:current.revision+1,
        bankGuide:nextBank,
        kakaoTemplates:nextTemplates,
        updatedAt:clock(),
        updatedBy:live.id,
      });
      const out=staffView(live);
      if(typeof onCommit==='function')onCommit(out);
      return out;
    });
  }

  return {read,staffView,save};
}
