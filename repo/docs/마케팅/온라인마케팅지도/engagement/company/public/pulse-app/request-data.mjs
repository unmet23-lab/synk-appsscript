import {ALL_CASTING_MODELS} from './casting-catalog.mjs';
import {t,k,locale,intlLocale} from './i18n.mjs';

// 의뢰서에서 무엇을 왜 묻는지(2026-11-04). 칸마다 근거는 docs/마케팅/PULSE_의뢰흐름_20261104/README.md 「받는 정보 판단」.
// 값은 정해진 값 그대로 보이고, 협의로 시작하는 기업 홍보영상에만 「부터」를 붙인다(결제_환불_다섯줄.md ②, 아래 priceText). 기간 · 수정 횟수는 결정 11-07(가격표 · 크몽 상품 글과 같게)대로 보인다.
// 다국어 판 2: 표의 글은 k('한국어')로 표시만 하고 값은 한국어 그대로 둔다(그리는 자리가 t(값)으로 옮긴다). 서버 허용 목록과 같은 저장값(REFERENCE_POINTS · 피할 말 칩)도 값은 그대로다.
const shot=code=>`./assets/request/model-scene-${code}.webp`;
// 모델 장면 사진의 두 판(작은 판 폭 960 · 큰 판 폭 1600, 같은 원본 · 같은 비율). 화소비가 높은 큰 화면만 큰 판을 받게 srcset으로 건다 — 의뢰서 큰 칸 · 첫 화면 3쪽 · 고객 방이 같이 쓴다.
// 장면 사진이 아니면 빈 글(작품 포스터 · 손님 사진에는 큰 판이 없다).
export const sceneSet=src=>/\/model-scene-[a-z]\d+\.webp$/.test(src)?`${src} 960w, ${src.replace(/\.webp$/,'-l.webp')} 1600w`:'';
export const KINDS=Object.freeze([
  // 업종마다 남긴 작품이 있으면 그 작품 그림을 두고(기업 도담중공업 — 진열 정본 docs/마케팅/PULSE_포트폴리오_제작준비_20261012/진열), 없으면 모델의 예시 장면을 둔다(2026-11-26 내린 작품의 그림 다섯을 바꿈).
  // 11-12: shotShape는 업종 그림의 꼴(tall 세로 9:16 · wide 가로 16:9 · scene 모델 장면 사진 폭 960). 늘리지 않고 꼴대로 놓는다 — 작품 그림은 큰 판이 없고(작품 원본 720p),
  // 모델 장면 사진은 의뢰서 큰 칸에서만 큰 판(srcset)으로 채운다(스크린 · 광고 틀에서는 꼴대로).
  // 12-15 2팀 + 솔로 2인 체제: 예시 장면은 지금 내놓는 출연진(RIVET · NOCTIN · 전속 솔로 모델)만 쓴다. 퇴역한 여섯 명(세린 · 미아 · 소이 · 보니 · 재윤 · 유찬)은 쓰지 않는다.
  {id:'food',label:k('음료와 식품'),note:k('먹고 마시는 제품'),shot:shot('f08'),shotShape:'scene',who:k('예시 장면 · 윤슬 · 검은 단발과 흰 재킷, 편안하게 웃는 얼굴'),group:'product'},
  {id:'beauty',label:k('화장품과 뷰티'),note:k('스킨케어, 색조, 뷰티 기기'),shot:shot('f12'),shotShape:'scene',who:k('예시 장면 · 카린 · 긴 백금발과 은빛 재킷, 서늘하고 세련된 분위기'),group:'product'},
  {id:'fashion',label:k('패션과 잡화'),note:k('옷, 가방, 신발, 액세서리'),shot:shot('m08'),shotShape:'scene',who:k('예시 장면 · 시우 · 눈 밑 매력점이 돋보이는 감성 장발 솔로 모델'),group:'wear'},
  {id:'living',label:k('생활용품과 가전'),note:k('집과 일상에서 쓰는 물건'),shot:shot('m07'),shotShape:'scene',who:k('예시 장면 · 노아 · 햇살 같은 밝은 혼혈 솔로 모델'),group:'product'},
  {id:'digital',label:k('책 · 강의 · 디지털 상품'),note:k('전자책, 온라인 강의, 템플릿, 디지털 콘텐츠'),shot:shot('f13'),shotShape:'scene',who:k('예시 장면 · 레아 · 긴 검은 생머리와 짙은 파란 셔츠, 또렷한 눈매'),group:'product'},
  {id:'app',label:k('앱과 웹 서비스'),note:k('화면으로 쓰는 서비스'),shot:shot('m14'),shotShape:'scene',who:k('예시 장면 · 도하 · 얇은 안경과 먹색 니트, 차분하고 지적인 분위기'),group:'app'},
  {id:'place',label:k('매장, 공간, 서비스'),note:k('찾아오거나 예약하는 곳'),shot:shot('m11'),shotShape:'scene',who:k('예시 장면 · 태혁 · 목을 덮는 검은 머리와 검은 롱코트, 깊은 눈빛'),group:'place'},
  {id:'brand',label:k('브랜드나 기업 전체'),note:k('제품 하나가 아니라 회사 이야기'),shot:'./assets/films/dodam-heavy-poster-v1.webp',shotShape:'wide',who:k('「이 아이를 보냅니다」 도담중공업, 가상 브랜드로 만든 자체 작품'),group:'brand'},
]);
export const CHANNELS=Object.freeze([
  {id:'shorts',label:k('릴스, 쇼츠, 틱톡'),ratio:'9:16'},
  {id:'youtube',label:k('유튜브와 웹사이트'),ratio:'16:9'},
  {id:'store',label:k('상세페이지와 자사몰'),ratio:'1:1'},
  {id:'screen',label:k('매장 화면과 행사'),ratio:'16:9',note:k('화면 규격을 나중에 알려 주세요')},
]);
// 컷 수는 상품 글 FAQ와 같은 어림(15초 5~8컷 · 30초 10~16컷)이다.
// 기간은 달력 기준(주말 · 공휴일 포함)이고 서버(pulse-requests payment_confirm)처럼 결제한 날부터 센다(12-03 — 「자료가 다 모인 날부터」를 고침). 수정은 영상(사진)이 나온 뒤에 쓰는 횟수다.
// 기업은 기간 · 수정을 협의로 둔다(days · revisions 없음). gets는 방향 제안의 「받으시는 것」 한 줄.
// 영상 세 패키지의 값은 크몽 패키지 값과 같다(결정 11-10 D1 — 결제는 크몽에서 같은 값으로 받는다, 12-17 60초 149 → 129 · 10건 뒤 인상 거둠). 바꿀 때는 크몽 · synk.im과 같은 날 함께 바꾼다.
export const PACKAGES=Object.freeze([
  {id:'s15',label:k('15초'),title:k('한 편'),note:k('릴스와 쇼츠에 맞는 길이'),price:29,cuts:6,days:10,revisions:2,gets:k('영상 파일 한 편(자막 있는 판과 없는 판), 확정한 글 콘티와 장면 이미지')},
  {id:'s30',label:k('30초'),title:k('30초 + 15초 · 6초 편집본'),note:k('한 번 만들어 채널마다 나눠 써요'),price:59,cuts:12,days:14,revisions:3,gets:k('30초, 15초, 6초 영상 파일(자막 있는 판과 없는 판), 확정한 글 콘티와 장면 이미지')},
  {id:'s60',label:k('60초'),title:k('브랜드 필름, 또는 30초 시리즈 3편'),note:'',price:129,cuts:20,days:21,revisions:3,gets:k('60초 한 편이나 30초 시리즈 세 편의 영상 파일(자막 있는 판과 없는 판), 확정한 글 콘티와 장면 이미지')},
  {id:'corp',label:k('기업'),title:k('기업 홍보영상'),note:k('30~60초 + 편집본, 기획서 포함'),price:250,cuts:16,gets:k('협의한 구성의 영상 파일과 기획서, 확정한 글 콘티와 장면 이미지')},
  {id:'photo',label:k('사진'),title:k('모델이 제품을 든 사진 5장'),note:k('영상 전에 먼저 써 보는 분이 많아요'),price:9.9,cuts:5,photo:true,days:3,revisions:2,gets:k('모델이 제품을 든 사진 다섯 장(긴 변 2048px)')},
]);
// 「10일 · 수정 2회」. 기업은 협의.
export const termsOf=pkg=>pkg?.days?t('{days}일, 수정 {revisions}회',{days:pkg.days,revisions:pkg.revisions}):pkg?t('기간과 수정은 협의'):'';
// 받으실 날: 기준일(보내기 전 오늘, 보낸 뒤 접수일)에서 달력으로 days일 뒤. 「11월 17일」, 다른 언어는 그 언어의 날짜 꼴(영어 「Nov 17」).
// 한국어 날짜 꼴은 값 포맷터라 번역 키가 아니다(i18n-skip).
export function dueDay(pkg,from=new Date()){if(!pkg?.days)return '';const at=new Date(from);if(Number.isNaN(at.getTime()))return '';at.setDate(at.getDate()+pkg.days);if(locale()!=='ko')return new Intl.DateTimeFormat(intlLocale(locale()),{month:'short',day:'numeric'}).format(at);return `${at.getMonth()+1}월 ${at.getDate()}일`;} // i18n-skip
// 수정 횟수 한 줄. 수가 드는 문장이라 자리표는 count다(영어 복수형).
// 수정 경계선(12-07 Track 1): 합의와 다르게 만든 제작상 오류는 횟수에서 빼고 바로잡는다는 말을 함께 둔다(크몽 글 · 권리와 안전 안내와 같은 약속).
export const revisionNote=pkg=>!pkg?.days?'':pkg.photo?t('사진이 나온 뒤 {count}번. 첫 장으로 방향을 맞춘 뒤 나머지를 만들어요',{count:pkg.revisions}):t('영상이 나온 뒤 {count}번. 글 콘티와 장면 이미지 의견은 세지 않고, 합의와 다르게 만든 제작상 오류는 횟수와 상관없이 바로잡아요',{count:pkg.revisions});
// 준비물: 「꼭」은 없으면 그 자리를 비워 두고 1차안을 만들어야 하는 것, 「있으면」은 있으면 수정이 줄어드는 것이다. 어느 쪽도 보내기를 막지 않는다.
// photoWhy: 사진 의뢰에서 대신 보일 글이다. 영상에만 맞는 이야기(끝 화면과 자막, 돌아가는 컷)를 뺀다.
const LOGO={id:'logo',label:k('로고 파일'),need:true,accept:'image/*,.svg,.ai,.eps,.pdf',why:k('끝 화면과 자막에 그대로 얹어요. AI나 SVG가 가장 좋고, 배경이 없는 PNG도 괜찮아요.'),photoWhy:k('AI나 SVG가 가장 좋고, 배경이 없는 PNG도 괜찮아요.'),kind:'logo'};
const USE={id:'use',label:k('쓰는 모습'),accept:'image/*,video/*',why:k('여는 법, 쓰는 법이 틀리면 장면을 다시 만들어야 해요. 찍어 둔 게 없으면 한 줄로 적어 주세요.'),note:k('예) 뚜껑을 돌려 열고 손등에 펴 발라요')};
const ETC={id:'etc',label:k('그 밖에 보낼 자료'),accept:'image/*,video/*,.svg,.ai,.eps,.pdf,.ppt,.pptx',why:k('상세페이지, 회사 소개서, 지난 광고처럼 도움이 될 것 같은 건 뭐든 좋아요.'),multiple:true};
// 소리 파일(11-13 의뢰서 탭): 있으면만 받는다 — 없으면 영상에 맞춰 새로 만든다. 서버는 소리 파일(MP3 · WAV · M4A · AAC)을 내려받기 전용으로 받는다.
const SOUND={id:'sound',label:k('브랜드 음악 · 로고 소리'),accept:'audio/*,video/*',why:k('늘 쓰시는 음악이나 끝에 나오는 로고 소리가 있으면 그대로 써요. 없으면 영상에 맞춰 새로 만들어요.'),kind:'sound',multiple:true};
export const SLOTS=Object.freeze({
  product:[
    {id:'front',label:k('제품 정면 사진'),need:true,accept:'image/*',why:k('화면에 나오는 제품은 AI로 그리지 않고 이 사진으로 합성해요.'),kind:'photo',multiple:true},
    {id:'side',label:k('옆면과 뒷면 사진'),need:true,accept:'image/*',why:k('돌아가는 컷과 손에 든 컷의 모양을 이 사진으로 잡아요.'),photoWhy:k('손에 든 컷의 모양을 이 사진으로 잡아요.'),kind:'photo',multiple:true},
    LOGO,
    {id:'label',label:k('라벨이나 패키지 인쇄 파일'),accept:'image/*,.svg,.ai,.eps,.pdf',why:k('있으면 제품 위 글자가 훨씬 또렷해요.'),kind:'logo'},
    USE,
    SOUND,
    ETC,
  ],
  wear:[
    {id:'front',label:k('제품 사진과 입은 사진'),need:true,accept:'image/*',why:k('색과 실루엣의 기준이 돼요. 정면과 옆면이 있으면 좋아요.'),kind:'photo',multiple:true},
    {id:'detail',label:k('원단 · 로고 · 디테일 사진'),need:true,accept:'image/*',why:k('가까이 찍는 컷에서 질감과 디테일이 달라지지 않게 해요.'),kind:'photo',multiple:true},
    LOGO,
    {...USE,label:k('입거나 쓰는 모습'),why:k('입는 법, 드는 법이 틀리면 장면을 다시 만들어야 해요. 찍어 둔 게 없으면 한 줄로 적어 주세요.'),note:k('예) 앞을 열어 가볍게 걸쳐 입어요')},
    SOUND,
    ETC,
  ],
  app:[
    {id:'screens',label:k('앱 화면 캡처나 녹화'),need:true,accept:'image/*,video/*',why:k('앱 화면도 그리지 않고 실제 화면을 얹어요. 보여 주고 싶은 화면을 순서대로 넣어 주세요.'),multiple:true},
    {...LOGO,label:k('로고나 앱 아이콘')},
    {...USE,label:k('쓰는 순서'),why:k('어떤 순서로 쓰는지 알아야 화면을 맞게 보여 드려요. 녹화가 없으면 한 줄로 적어 주세요.'),note:k('예) 사진을 올리면 3초 뒤 결과가 떠요')},
    SOUND,
    ETC,
  ],
  place:[
    {id:'space',label:k('공간이나 서비스 사진'),need:true,accept:'image/*,video/*',why:k('실제 공간의 분위기와 구조를 장면의 기준으로 삼아요. 석 장 이상이면 좋아요.'),kind:'photo',multiple:true},
    LOGO,
    {id:'menu',label:k('대표 메뉴나 서비스 사진'),accept:'image/*',why:k('화면에 크게 보일 대표 장면이에요.'),kind:'photo',multiple:true},
    SOUND,
    ETC,
  ],
  brand:[
    LOGO,
    {id:'guide',label:k('브랜드 가이드나 회사 소개서'),accept:'image/*,.pdf,.ppt,.pptx',why:k('색과 글꼴, 쓰는 말이 정해져 있으면 그대로 따라요.'),multiple:true},
    {id:'scene',label:k('대표 사진이나 지난 광고'),accept:'image/*,video/*',why:k('지금까지의 결을 이어 갈지 바꿀지 판단할 수 있어요.'),multiple:true},
    SOUND,
    ETC,
  ],
});
// 음료 · 식품과 화장품은 겉 사진으로 알 수 없는 내용물(따른 색 · 거품 · 제형)을 같은 칸(use)에서 받는다(11-21 의뢰서 칸 정리).
const USE_OF={
  food:{label:k('내용물이나 먹는 모습'),why:k('따랐을 때의 색, 거품, 단면처럼 안에 든 모습은 겉 사진으로 알 수 없어요. 찍어 둔 게 없으면 한 줄로 적어 주세요.'),note:k('예) 따르면 색이 진하고 거품이 올라와요')},
  beauty:{label:k('내용물이나 바른 모습'),why:k('제형의 색과 질감, 바르는 법은 겉 사진으로 알 수 없어요. 찍어 둔 게 없으면 한 줄로 적어 주세요.'),note:k('예) 손등에 펴 바르면 투명하게 스며들어요')},
};
export const slotsFor=kind=>{const group=SLOTS[KINDS.find(item=>item.id===kind)?.group||'product'],use=USE_OF[kind];return use?group.map(slot=>slot.id==='use'?{...slot,...use}:slot):group;};
// 자료 장에 그릴 칸: 지금 종류의 칸에 더해, 다른 종류의 칸에 파일이 남아 있으면 그 칸도 그린다(꼭 낼 칸은 아니다).
// 읽기가 제품으로 보고 정면 칸에 붙인 사진을 손님이 매장으로 바로잡은 뒤에도, 보내는 사진을 보고 지울 수 있게(검수 1218 GA8).
export const slotsShown=a=>{const own=slotsFor(a?.kind),ids=new Set(own.map(slot=>slot.id)),extra=[];for(const group of Object.values(SLOTS))for(const slot of group)if(!ids.has(slot.id)&&(a?.slots?.[slot.id]?.files||[]).length){ids.add(slot.id);extra.push({...slot,need:false});}return extra.length?[...own,...extra]:own;};
// 맞춤 인물 사진 칸(판 3 — 스위치 personaRequest가 켜진 공개 의뢰서에서만 그린다). id는 서버 pulse-personas.mjs PERSONA_SLOTS와 같다.
// 이 칸의 사진은 프로젝트 자료가 아니라 인물 검토 자료라 받은 자료 수 · 스크린의 「보내 주신 사진」에 넣지 않는다.
// 「같은 사람」 칸은 실제 인물 출연일 때만 연다(가상 인물에 남의 얼굴을 재현하는 길이 되지 않게 — 의뢰서 권리 칸 「실존 인물을 닮게 만드는 요청은 받지 않아요」와 같은 약속).
const PERSONA_ACCEPT='image/jpeg,image/png,image/heic,image/heif,image/webp,.heic,.heif';
export const PERSONA_SLOTS=Object.freeze([
  {id:'persona-identity',label:k('출연하실 분의 사진'),accept:PERSONA_ACCEPT,why:k('얼굴이 또렷한 사진 1~3장이면 상담을 시작할 수 있어요. 같은 얼굴로 만들려면 사진이 더 필요할 수 있어요. 검토한 뒤 어떤 사진이 필요한지 알려 드려요.'),multiple:true,persona:true},
  {id:'persona-mood',label:k('분위기 참고 사진'),accept:PERSONA_ACCEPT,why:k('이런 느낌이면 좋겠다 싶은 사진이에요. 사진 속 사람을 닮게 만들지는 않아요.'),multiple:true,persona:true},
]);
export const isPersonaSlot=id=>PERSONA_SLOTS.some(slot=>slot.id===id);
// 맞춤 인물 요청의 고르는 값(서버 pulse-requests.mjs personaRequestOf의 허용 목록과 같은 저장값 — 보일 때만 번역한다).
export const PERSONA_KINDS=Object.freeze([{id:'virtual',label:k('새 가상 인물')},{id:'real',label:k('실제 인물 출연')}]);
export const PERSONA_KEEPS=Object.freeze([{id:'once',label:k('이번 광고만')},{id:'reuse',label:k('다음 광고에도')}]);
export const PERSONA_RELATIONS=Object.freeze([{id:'self',label:k('본인')},{id:'agency',label:k('소속 모델')},{id:'other',label:k('그 밖의 분')}]);
export const PERSONA_CONSENTS=Object.freeze([{id:'link',label:k('확인 링크로')},{id:'document',label:k('서류로')}]);
// 종류를 고르지 않았으면 새 가상 인물이다(서버도 보낼 때 그렇게 채운다).
export const personaKindLabel=a=>t(a?.personaRequest?.kind==='real'?PERSONA_KINDS[1].label:PERSONA_KINDS[0].label);
// 자주 걸리는 말. 법률 판단이 아니라 「한 번 더 볼 말」을 먼저 꺼내 놓는 것이다.
// 고른 말은 한국어 그대로 저장한다(피할 말 칩 — 저장값이라 i18n-skip). 보일 때는 문맥 claim으로 번역한다: 「재생」은 영상 재생 단추와 낱말이 같다.
export const WATCH_WORDS=Object.freeze({
  food:['갈증 해소','피로 회복','다이어트','면역','치료'], // i18n-skip
  beauty:['재생','치료','여드름 개선','주름 제거','피부과 추천'], // i18n-skip
  living:['살균 100%','세계 최초','업계 1위'], // i18n-skip
  fashion:['세계 최초','업계 1위'], // i18n-skip
  digital:['수익 보장','합격 보장','업계 1위'], // i18n-skip
  app:['업계 1위','수익 보장'], // i18n-skip
  place:['업계 1위','예약 1위'], // i18n-skip
  brand:['세계 최초','업계 1위'], // i18n-skip
});
// 피할 말 칩 한 개를 지금 언어로(문맥 claim).
export const claimText=word=>t(word,null,'claim');
export const ACTIONS=Object.freeze([
  {id:'buy',label:k('사러 가요')},{id:'install',label:k('설치해요')},{id:'visit',label:k('찾아와요')},{id:'ask',label:k('문의해요')},{id:'remember',label:k('기억만 해도 돼요')},
]);
export const WIN=Object.freeze([
  // 11-09: 「이야기로 여운을」 예시는 도담중공업(끝의 노을 · 「이 아이를 보냅니다」 12초, 소리 없음)으로 — 매진 임박은 웃음으로 이기는 편이라 여운의 예로는 어긋났다.
  {id:'story',label:k('이야기로 여운을'),note:k('끝까지 보게 하고, 끝에서 마음이 움직여요.'),cap:k('「이 아이를 보냅니다」 도담중공업, 가상 브랜드로 만든 자체 작품'),poster:'./assets/request/w-dodam.webp',film:'./assets/request/film-dodam.mp4',kind:k('1분 1초, 16:9'),ratio:'16:9'},
  {id:'impact',label:k('한 장면의 임팩트로'),note:k('한 번 보면 잊히지 않는 그림 하나로 이겨요.'),cap:k('「다리가 기억하는 것」, 공모전 당선작'),poster:'./assets/request/w-seoullo.webp',film:'./assets/request/film-seoullo.mp4',kind:k('단편 애니메이션, 2분 58초'),ratio:'16:9'},
  // 셋째 길 「웃음」(11-13 의뢰서 탭). 남긴 작품에 웃음으로 이기는 편이 없어 영상 없이 모델의 예시 장면을 둔다(2026-11-26).
  {id:'laugh',label:k('웃음으로 퍼지게'),note:k('보다가 웃고, 친구에게 보내고 싶어져요.'),cap:k('노아, 햇살 같은 밝은 혼혈 솔로 모델'),poster:shot('m07'),film:'',kind:k('예시 장면'),ratio:'9:16'},
]);
// 얼마나 과감하게(11-13). 고르지 않으면 저희가 제안한다. 무엇을 고르든 제품 사실과 피할 말은 지킨다. ID는 서버 pulse-requests.mjs BOLDS와 같다.
export const BOLD=Object.freeze([
  {id:'safe',label:k('정석대로'),note:k('이 업종 광고가 익숙하게 쓰는 장면 안에서, 제품을 정확하고 보기 좋게 보여 드려요.')},
  {id:'twist',label:k('조금 다르게'),note:k('같은 업종 광고가 잘 하지 않는 장면을 하나 넣어요. 방향 두 안 가운데 하나는 정석으로 함께 보내 드려요.'),photoNote:k('같은 업종 광고가 잘 하지 않는 장면을 하나 넣어요.')},
  {id:'wild',label:k('확 다르게'),note:k('말이 안 되는 설정까지 가 봐요. 그래도 제품 사실과 피할 말은 그대로 지켜요.')},
]);
// 광고에 꼭 붙여야 하는 표시가 있는 업종(11-13). 저장값은 언어와 상관없는 ID이고(서버 NOTICES와 같다 — 여기에 「해당 없어요」 none · 「잘 모르겠어요」 unsure가 더 있다),
// 광고할 것의 종류마다 자주 해당하는 것만 꺼내 보인다. 법으로 정한 목록이 아니라 묻기 위한 갈래다 — 실제 표시 · 심의는 담당자가 확인한다.
export const NOTICES=Object.freeze([
  {id:'health-food',label:k('건강기능식품')},{id:'alcohol',label:k('주류')},{id:'functional-cosmetic',label:k('기능성 화장품')},{id:'beauty-device',label:k('미용 기기')},
  {id:'medical-device',label:k('의료기기')},{id:'sanitizer',label:k('살균 · 소독 제품')},{id:'kids',label:k('어린이 제품')},{id:'finance',label:k('금융 · 투자')},
  {id:'game',label:k('게임')},{id:'clinic',label:k('병의원')},{id:'academy',label:k('학원')},{id:'medical-pharma',label:k('의료 · 제약')},
]);
export const NOTICE_KINDS=Object.freeze({food:['health-food','alcohol'],beauty:['functional-cosmetic','beauty-device'],living:['medical-device','sanitizer'],fashion:['kids'],digital:['academy'],app:['finance','game'],place:['clinic','academy'],brand:['finance','medical-pharma']});
export const noticeLabel=id=>NOTICES.find(item=>item.id===id)?.label||'';
// 표시 업종을 골랐는가(「해당 없어요」 · 「잘 모르겠어요」 · 빈 값은 아니다).
export const noticeOn=a=>!!noticeLabel(a.notice);
// 목소리(11-13). 「모델이 직접」은 사람이 나올 때만 보인다. ID는 서버 VOICES와 같다.
export const VOICES=Object.freeze([
  {id:'narration',label:k('내레이션이 이끌어요'),note:k('화면 밖 목소리가 처음부터 끝까지 이끌어요. 대사는 글 콘티에서 먼저 보여 드려요.')},
  {id:'model',label:k('모델이 직접 말해요'),note:k('모델이 카메라를 보고 말해요. 입 모양이 보이는 컷이라 대사는 짧게 가요.')},
  {id:'none',label:k('말 없이 음악과 자막으로'),note:k('소리를 끄고 보는 곳에 잘 맞아요. 음악과 화면 글자로 전해요.')},
]);
// 참고 광고의 좋았던 곳: 서버 허용 목록(pulse-requests.mjs POINTS)과 같은 한국어 값이다(보일 때만 번역).
export const REFERENCE_POINTS=Object.freeze([k('전개 · 구성'),k('색감 · 빛'),k('카메라 · 속도'),k('모델 연기'),k('소리 · 음악')]);
// 사진 의뢰에는 카메라의 속도와 소리를 묻지 않는다. 옛 초안에서 이미 고른 것은 볼 수 있고 풀 수 있게 남긴다.
export const referencePoints=(photo,picked=[])=>REFERENCE_POINTS.filter((point,at)=>!photo||![2,4].includes(at)||picked.includes(point));
// 모델 추천: 캐스팅북 명세(roster-v2.json의 tagline · fits)에서 옮긴 한 줄과 업종이다.
export const MODEL_LINES=Object.freeze({
  M03:{line:k('동네 특이한 형'),fits:['app','food','living']},
  // 12-15 두 팀 여덟 명(RIVET에 윤슬 편입)의 한 줄은 roster-v2.json tagline 그대로이고, 전속 솔로 모델(노아 · 시우)은 12-09 확정 문구다. 퇴역한 F09 · F10 · F11 · F15 · M09 · M10은 예전 방이 읽도록 줄을 그대로 둔다.
  F08:{line:k('검은 단발과 흰 재킷, 편안하게 웃는 얼굴'),fits:['food','fashion','app','place','beauty','brand']},
  F09:{line:k('실버 라벤더빛 몽환 오팔 페어리'),fits:['beauty','fashion','living']},
  F10:{line:k('햇살 머금은 혼혈 하이틴 보컬'),fits:['food','fashion','beauty','place']},
  F11:{line:k('브레이드 포인트의 힙한 막내 댄서'),fits:['app','food','fashion']},
  M07:{line:k('햇살 같은 밝은 혼혈 솔로 모델'),fits:['food','fashion','beauty','living','place','brand']},
  M08:{line:k('눈 밑 매력점이 돋보이는 감성 장발 솔로 모델'),fits:['fashion','beauty','living','brand']},
  M09:{line:k('장난기 서린 무쌍 래퍼'),fits:['food','fashion','app']},
  M10:{line:k('뿔테 안경 천재 작곡가'),fits:['app','food','fashion']},
  F12:{line:k('긴 백금발과 은빛 재킷, 서늘하고 세련된 분위기'),fits:['fashion','beauty','brand']},
  F13:{line:k('긴 검은 생머리와 짙은 파란 셔츠, 또렷한 눈매'),fits:['digital','fashion','beauty','brand']},
  F14:{line:k('짧은 검은 머리와 흰 재킷, 시원하고 중성적인 인상'),fits:['digital','fashion','food','app']},
  F15:{line:k('미드나잇 보브와 실버 헤드폰의 서울 데이 레이브 막내'),fits:['food','fashion','app','living','place']},
  M11:{line:k('목을 덮는 검은 머리와 검은 롱코트, 깊은 눈빛'),fits:['fashion','brand','beauty','place']},
  M12:{line:k('아주 짧은 백금발과 아이보리 가죽 재킷, 강렬한 인상'),fits:['beauty','fashion','brand','food','living']},
  M13:{line:k('짧은 검은 머리와 짙은 회색 재킷, 날렵한 얼굴선'),fits:['fashion','app','beauty']},
  M14:{line:k('얇은 안경과 먹색 니트, 차분하고 지적인 분위기'),fits:['digital','app','brand','fashion']},
  // 12-08 오리지널 캐릭터(12-20 모루가 와서 6종): 한 줄은 카탈로그 설명과 같은 확정 문구다.
  IP01:{line:k('따뜻한 코랄 펠트 정령, 친근하고 포근한 무드'),fits:['living','food','brand','place']},
  IP02:{line:k('매트 블랙 오브제 정령, 깔끔한 AI와 비즈니스 무드'),fits:['digital','app','brand']},
  IP03:{line:k('시크한 인디고 벨벳 고양이, 카페와 트렌디한 숏폼 무드'),fits:['food','place','fashion','brand']},
  IP04:{line:k('포근한 연한 레몬빛 니트 요정, 웰니스와 감성 리빙 무드'),fits:['living','beauty','food']},
  IP05:{line:k('하늘색 패딩 우주복 탐험가, IT와 가전 테크 무드'),fits:['app','brand','living']},
  IP06:{line:k('순한 흰 털북숭이 정령, 든든한 배송과 포근한 겨울 무드'),fits:['living','place','brand']},
});
// 모델 단계의 첫 판: 제작사가 업종마다 고른 넷(12-15 2팀 + 솔로 2인 체제 — 아이돌 RIVET · NOCTIN, 전속 솔로 모델 노아 · 시우, 오리지널 캐릭터 IP01~IP06).
// 대표 기반 모델 M03과 퇴역한 여섯 명(F09 · F10 · F11 · F15 · M09 · M10)은 새 의뢰에 내놓지 않는다. 넷 모두 그 업종이 fits에 든 사람이다.
export const MODEL_PICKS=Object.freeze({
  beauty:['F12','M12','M08','IP04'],
  food:['F08','M07','F14','IP03'],
  fashion:['F12','M11','F14','M13'],
  living:['M07','IP01','IP04','M08'],
  digital:['F13','M14','IP02','F14'],
  app:['IP02','IP05','M14','F14'],
  place:['F08','M11','IP03','IP01'],
  brand:['F12','M11','IP01','IP02'],
});
// 손님이 적은 제품 주소 다듬기: http(s) 주소만 받는다. 「smartstore.naver.com/…」처럼 앞을 뺀 주소는 https://를 붙이고, 빈칸 · 띄어 쓴 글 · 주소가 아닌 글 · 아이디와 비밀번호가 든 주소는 버린다.
// 넘기는 값은 적은 글자 그대로다(서버도 의뢰서 주소를 적은 그대로 두고 보낼 때 다듬는다). 한글을 %로 바꾸면 몇 배로 길어져 서버의 1000자 한도를 넘는다.
// 쇼핑 앱의 공유 단추로 복사한 글(「제품 이름 https://…」)을 그대로 붙여 넣으셔도 글 속의 주소를 찾는다(12-26 검수).
// 주소에 바로 붙은 문장부호와, 주소를 감싼 괄호와 따옴표부터 뒤는 주소가 아니다(12-27 검수: 「(https://…)」의 닫는 괄호까지 읽어 없는 쪽이 됐다). 주소 안에서 짝이 맞는 괄호는 주소다.
const WRAP={')':'(',']':'[','}':'{','〉':'〈','》':'《','』':'『','】':'【','”':'“','’':'‘'};
const bareUrl=url=>{const open=[];for(let i=0;i<url.length;i++){const ch=url[i];if(Object.values(WRAP).includes(ch))open.push(ch);else if(WRAP[ch]){const at=open.lastIndexOf(WRAP[ch]);if(at<0){url=url.slice(0,i);break;}open.length=at;}}return url.replace(/[.,!?;:'…。，！？、]+$/,'');};
const urlIn=text=>{const found=/\s|^[([{<〈《「『【“‘"']/.test(text)?/https?:\/\/[^\s<>"「」]+/i.exec(text)?.[0]:'';return found?bareUrl(found):text;};
export const startUrlOf=value=>{const text=urlIn(String(value||'').trim());if(!text||text.length>1000||/[\s\u0000-\u001f\u007f]/.test(text))return '';const raw=/^https?:\/\//i.test(text)?text:/^[a-z][a-z0-9+.-]*:(?:\/\/|[^0-9])/i.test(text)?'':`https://${text}`;if(!raw||raw.length>1000||!/^https?:\/\/[^/?#@\\]/i.test(raw)||/^https?:\/\/[^/?#]*[\\@]/i.test(raw))return '';try{const url=new URL(raw);const host=url.hostname.endsWith('.')&&!url.hostname.endsWith('..')?url.hostname.slice(0,-1):url.hostname;const labels=host.split('.');const validHost=host.length<=253&&labels.length>=2&&labels.every(l=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(l))&&/^(?:[a-z]{2,}|xn--[a-z0-9-]{2,})$/i.test(labels.at(-1));return /^https?:$/.test(url.protocol)&&validHost&&!url.username&&!url.password?raw:'';}catch{return '';}};
// 답을 보낼 수 있는 메일 주소인가. 화면 세 곳(알림 받기, 메일로 열기, 의뢰서)과 서버가 이 잣대 하나를 쓴다.
// 한글 글자판인 채로 친 주소(ㅏㅑㅡ@…)와 메일 회사 이름을 한글로 적은 주소(shop@네이버.com, 12-27 검수)는 닿지 않으니 받지 않는다. 한글 도메인(온도.한국)은 진짜 주소다.
const MAIL=/^[^\s@\u1100-\u11ff\u3131-\u3163\uac00-\ud7a3]+@([^\s@\u1100-\u11ff\u3131-\u3163]+)\.([^\s@\u1100-\u11ff\u3131-\u3163]+)$/,SPELT=/(?:^|\.)(?:네이버|다음|한메일|지메일|구글|네이트|카카오|핫메일|아웃룩|야후|아이클라우드)(?:\.|$)/,KO_ENDS=/^(?:한국|닷컴|닷넷|삼성)$/;
export const isMail=value=>{const hit=MAIL.exec(String(value??''));return !!hit&&!SPELT.test(hit[1])&&(!/[\uac00-\ud7a3]/.test(hit[2])||KO_ENDS.test(hit[2]));};
// 스마트스토어 · 홈페이지 · 인스타그램 주소를 적었으면, 거기서 볼 수 있는 사진 칸은 「꼭」이 아니라 「있으면」이다.
// 로고 · 앱 화면처럼 원본 파일을 그대로 얹는 칸은 주소가 있어도 「꼭」이다.
export const hasPage=a=>!!startUrlOf(a?.pageUrl);
export const needOf=(a,slot)=>!!slot?.need&&!(slot.kind==='photo'&&hasPage(a));
// 권리와 안전 안내(2026-12-04): 첫 고객이 맡기기 전에 가장 많이 물어보는 다섯 가지. 첫 화면 1쪽 다이얼로그와 의뢰서 확인 단계가 같이 쓴다.
// 실제 인물 출연 스위치(real)가 꺼져 있으면 「실존 인물을 닮게 만드는 요청은 받지 않아요」와 같은 기준으로 안내한다.
// 모델 권리 분리(12-07 Track 1): 기본 출연 AI 모델(SYNK 소속 버추얼 아이돌과 솔로 모델 포함)은 한 브랜드 전용이 아니라 여러 브랜드가 함께 쓰는 가상 모델이고, 동종 업계 중복을 피하는 브랜드 전용 모델은 별도 맞춤 인물 계약이다.
const MODEL_RIGHTS_VIRTUAL=k('SYNK 창업자 본인 기반 모델(유호)을 뺀 기본 출연 AI 모델은 SYNK 소속 버추얼 아이돌과 솔로 모델을 포함해 한 브랜드 전용이 아니라 여러 브랜드가 함께 쓰는 가상 모델이라, 초상권 걱정 없이 온라인 광고, SNS, 자사몰, 상세페이지에 상업적으로 쓰실 수 있어요. 실존 인물을 닮게 만드는 요청은 받지 않아요. 동종 업계 중복 노출을 피하고 싶으시면 브랜드 전용 모델을 별도 맞춤 인물 계약으로 만들어 드려요.');
const MODEL_RIGHTS_REAL=k('SYNK 창업자 본인 기반 모델(유호)을 뺀 기본 출연 AI 모델은 SYNK 소속 버추얼 아이돌과 솔로 모델을 포함해 한 브랜드 전용이 아니라 여러 브랜드가 함께 쓰는 가상 모델이라, 초상권 걱정 없이 온라인 광고, SNS, 자사몰, 상세페이지에 상업적으로 쓰실 수 있어요. 실제 인물 출연은 출연하실 분의 동의를 따로 확인한 뒤에만 만들고, 합의한 목적 밖에는 쓰지 않아요. 동종 업계 중복 노출을 피하고 싶으시면 브랜드 전용 모델을 별도 맞춤 인물 계약으로 만들어 드려요.');
// 수정 경계선 · 모델 쓰임 · 답 시간(12-07 Track 1): 방향 제안 카드 「더 보기」 · 크몽 글과 같은 약속 세 줄. 권리와 안전 안내는 같은 말을 문단 안에 품는다.
export const REVISION_BOUNDARY=k('제품 형태나 로고, 글자 왜곡처럼 합의와 다르게 만든 제작상 오류는 수정 횟수에서 빼지 않고 끝까지 바로잡아 드려요. 콘티와 대표 장면을 승인하신 뒤에 기획 방향이나 대본 자체를 바꾸실 때는 추가 주문으로 진행해요.');
export const MODEL_USE=k('기본 출연 AI 모델은 SYNK 소속 버추얼 아이돌과 솔로 모델을 포함해 한 브랜드 전용이 아니라 여러 브랜드가 함께 쓰는 가상 모델이라 온라인 상업 이용이 가능해요. 동종 업계 중복을 피하는 브랜드 전용 모델은 별도 맞춤 인물 계약으로 만들어 드려요.');
export const RESPONSE_TIME=k('진행 단계는 내 광고 방에서 24시간 실시간으로 보실 수 있고, 담당자 직접 답변은 평일 오전 10시부터 저녁 7시 사이 두 시간 안에 드려요.');
export const TRUST_GUIDE=Object.freeze([
  {id:'commercial',q:k('완성한 광고를 자사몰이나 유료 SNS 광고에 바로 써도 되나요?'),a:k('네. 계약할 때 올릴 매체와 상업적 이용 범위를 먼저 정리해 드려요. 음악과 글꼴도 상업 이용이 확인된 자료만 써요.')},
  {id:'model-rights',q:k('AI 모델이라 초상권 문제는 없나요? 다른 브랜드와 중복되지 않나요?'),a:MODEL_RIGHTS_VIRTUAL},
  {id:'compliance',q:k('건강기능식품이나 화장품처럼 표시와 심의가 까다로운 업종은 어떻게 챙기나요?'),a:k('꼭 붙여야 하는 표시나 법적으로 제한되는 표현(예: 화장품과 식품에서 AI 전문가가 추천하는 연출)은 기획과 글 콘티 단계에서 먼저 알려 드려요. 최종 심의 문구는 확인을 받고 반영해요.')},
  {id:'process-refund',q:k('연락 시간과 일정 변경, 수정과 환불은 어떻게 진행되나요?'),a:k('진행 단계는 내 광고 방에서 24시간 실시간으로 보실 수 있고, 담당자 직접 답변은 평일 오전 10시부터 저녁 7시 사이 두 시간 안에 드려요. 진행 중 일정이 달라질 것 같으면 미리 알려 드리고 다시 맞춰요. 영상은 글 콘티를 보신 뒤에 결제하고 장면을 확정하기 전에 그만두시면 전액 돌려드려요. 크몽에서 먼저 결제하신 주문은 이 방에서 따로 결제하실 일 없이 그대로 이어서 만들어요. 사진은 첫 장을 보신 뒤에 결제하며, 첫 장을 승인하기 전에 그만두시면 결제하셨더라도 전액 돌려드려요. 제작을 시작한 뒤에는 맞춤 제작이라 패키지 수정 횟수 안에서 고쳐 드려요. 제품 형태나 로고, 글자 왜곡처럼 합의와 다르게 만든 제작상 오류는 수정 횟수에서 빼지 않고 끝까지 바로잡아 드려요. 콘티와 대표 장면을 승인하신 뒤에 기획 방향이나 대본 자체를 바꾸실 때는 추가 주문으로 진행해요.')},
  {id:'fit',q:k('어떤 브랜드에 잘 맞고, 어떤 경우는 맞지 않을 수 있나요?'),a:k('이미 정해진 콘티를 낮은 가격으로 빠르게 대량 뽑아내는 작업만 원하시면 다른 곳이 더 맞을 수 있어요. 제품 디테일과 로고를 실제 파일 그대로 살리고, 영상 전에 모든 컷을 함께 확인하며 실제 반응까지 고민하는 브랜드에 잘 맞아요.')},
]);
export const trustGuideFor=({real=false}={})=>real?TRUST_GUIDE.map(item=>item.id==='model-rights'?{...item,a:MODEL_RIGHTS_REAL}:item):TRUST_GUIDE;
// 세 마디(2026-11-26, 설계 docs/디자인/PULSE고객앱_다시짓기_20261124/의뢰서_설계.md 「F판」): 고르기 → 적기 → 보내기. 12-04부터 세 마디 모두 하늘 한 벌이다(하늘_짓기.md).
// 모델 단계는 내 모델 · 맞춤 인물로 들어온 의뢰서만 보인다(11-25 결정 「의뢰서에서 모델 질문을 뺀다」 — request-flow가 거른다).
// 여섯 장(12-05 3판, 진단 12-03 「흐름 줄이기」): 칸이 하나뿐이던 이름 화면은 자료 화면 맨 위로, 날짜 화면은 보내기 전 확인 화면으로 합쳤다.
export const STEPS=Object.freeze([
  {id:'what',part:k('고르기'),act:1},{id:'where',part:k('고르기'),act:1},
  {id:'files',part:k('적기'),act:2},{id:'more',part:k('적기'),act:2},{id:'model',part:k('적기'),act:2},{id:'who',part:k('적기'),act:2},
  {id:'review',part:k('보내기'),act:3},
]);
// 방 안 의뢰서 첫 장(12-18 초대 손님): 상세페이지 주소를 읽어 의뢰서를 채운다. 서버가 읽기를 아는 방 안 의뢰서(backend.canRead)에서만 맨 앞에 선다.
export const PAGE_STEP=Object.freeze({id:'page',part:k('고르기'),act:1});
// 보고 나서 할 일의 갈래별 기본값(12-18 핵심 세 칸). 서버 읽기(pulse-request-read.mjs GROUP_ACTION)와 새 의뢰서(request-draft.mjs ACTION_OF)와 같은 표다.
export const ACTION_DEFAULT=Object.freeze({product:'buy',place:'visit',app:'install',brand:'remember'});
// 상세페이지 읽기가 채우는 칸. 읽기가 채운 칸은 답의 readFilled에 적고, 손님이 그 칸을 고쳐 쓰면 표시를 뗀다(12-19 검수 GA4).
export const READ_FILLED=Object.freeze(['name','facts','oneThing']);
// 상세페이지 읽기 결과를 방 안 의뢰서 답에 채운다(12-18, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/초대손님_상세페이지읽기_설계_20261218.md 3절).
// 공개 새 의뢰서(request-draft.mjs applyRead)와 같은 규칙: 칸이 비었거나 앞 읽기(prev)가 넣은 값 그대로일 때만 바꾼다. 손님이 고쳐 쓴 값은 덮지 않는다.
// 올릴 곳, 모델, 손님이 고른 구성은 바꾸지 않는다. 종류가 바뀌면 갈래를 따르게 하고, 비어 있는 올릴 곳과 (결제로 잠기지 않았으면) 비어 있는 구성만 그 갈래의 추천으로 채운다.
// 행동(action)은 비어 있거나 앞 읽기가 넣은 값 그대로일 때만 읽은 추천으로 채운다. 갈래 기본값은 답에 쓰지 않는다(effectiveAction).
// 읽기의 행동도 그 읽기가 정한 종류의 갈래 기본값과 같으면 「기본값을 따름」(빈 글)으로 받는다. 그래야 손님이 갈래를 바꿨을 때 새 갈래 기본값을 따르고,
// 손님이 누른 값이 앞 읽기의 기본 추천과 우연히 같아도 다음 읽기가 덮지 않는다(3회차 CA1 · CA3). 종류를 모르는 읽기에는 서버가 제품 기본값(사러 가요)을 두니(pulse-request-read.mjs actionOfKind) 그 값만 기본값으로 보고, 다른 추천은 채운다(카본 2회차 A2).
// 돌려주는 값은 종류가 바뀌어 새로 선 갈래 id다(화면의 갈래 고름을 맞춘다). 바뀌지 않았으면 빈 글이다.
const readFill=r=>({name:String(r?.name||'').slice(0,120),kind:KINDS.some(item=>item.id===r?.rec?.kind)?r.rec.kind:'',
  facts:(Array.isArray(r?.feats)?r.feats:[]).map(item=>String(item||'').slice(0,60)).filter(Boolean).slice(0,4).join('\n').slice(0,300),
  oneThing:String(r?.lines?.[0]?.t||'').slice(0,300),action:readAction(r)});
const readAction=r=>{const group=KINDS.some(item=>item.id===r?.rec?.kind)?groupOf(r.rec.kind):null,action=ACTIONS.some(item=>item.id===r?.rec?.action)?r.rec.action:'';return action&&action!==ACTION_DEFAULT[group?.id||'product']?action:'';};
// 자동으로 읽은 사진만 옮긴다. 직접 올린 자료와 로고는 원래 칸에 둔다.
// 방향 보내기 창에 먼저 채울 값(직원, 12-20): 확인한 결제가 있으면 그 금액이고, 없으면 비워 둔다. 정가는 안내로만 보인다.
export const paidPriceOf=request=>request?.payment?.status==='confirmed'&&Number.isSafeInteger(request.payment.amount)&&request.payment.amount>=10000?request.payment.amount:'';
export const pagePhotoSlot=kind=>({app:'screens',place:'space',brand:'scene'})[kind]||'front';
export function alignPagePhotos(a){
  if(!a.slots||(!a.kind&&!a.pendingProduct))return;
  const to=pagePhotoSlot(a.kind);
  for(const [key,slot] of Object.entries(a.slots)){
    if(key===to||key==='logo'||!slot.files?.some(file=>file.source==='page'))continue;
    const target=a.slots[to]??={files:[]};
    if(!Array.isArray(target.files))target.files=[];
    for(const file of slot.files)if(file.source==='page'&&!target.files.some(item=>item.id===file.id))target.files.push({...file,slot:to});
    target.none=false;
    slot.files=slot.files.filter(file=>file.source!=='page');
  }
}
export function applyPageRead(a,next,prev,{locked=false}={}){
  // 빈 칸, 그리고 읽기가 채운 표시(readFilled)가 있고 앞 읽기가 넣은 값 그대로인 칸은 새 읽기를 따른다. 새 쪽에 그 값이 없으면 비운다 — 잘못 읽은 앞 제품의 특징이 다음 읽기에도 남지 않게(검수 1218 GA5).
  // 손님이 직접 쓴 칸은 표시가 없어, 앞 읽기와 글이 우연히 같아도 덮거나 비우지 않는다(12-19 검수 GA4). 표시가 있어도 손님이 고쳐 앞 읽기와 달라진 칸은 그대로 둔다.
  const now=readFill(next),was=prev?readFill(prev):{},filled=new Set((Array.isArray(a.readFilled)?a.readFilled:[]).filter(key=>READ_FILLED.includes(key)));
  const take=key=>{if(a[key]&&!(filled.has(key)&&a[key]===was[key])){filled.delete(key);return;}a[key]=now[key];if(now[key])filled.add(key);else filled.delete(key);};
  take('name');take('facts');take('oneThing');
  a.readFilled=READ_FILLED.filter(key=>filled.has(key));
  let moved='';
  if(!a.pendingProduct&&now.kind&&now.kind!==a.kind&&(!a.kind||a.kind===was.kind)){
    a.kind=now.kind;const into=groupOf(a.kind);
    if(into){moved=into.id;if(!a.channels?.length)a.channels=[into.channel];if(!locked&&!a.package)a.package=into.package;}
  }
  // 행동은 비었거나 앞 읽기가 넣은 값 그대로면 새 읽기를 따른다. 새 읽기에 추천이 없으면 비워 두어 새 갈래 기본값을 따르게 한다.
  // 손님이 행동을 직접 누른 뒤에는(actionPicked) 읽기 추천이 우연히 같았어도 다음 읽기가 바꾸지 않는다(검수 1218h GA2).
  if(!a.actionPicked&&(!a.action||a.action===was.action))a.action=now.action;
  alignPagePhotos(a);
  return moved;
}
// 보고 나서 할 일(12-18 핵심 세 칸, 설계 검토 1절 나): 답의 action에는 손님이 누른 값과 읽기가 채운 값만 둔다. 비어 있으면 「갈래 기본값을 따름」 하나만 뜻한다.
// 마무리 장의 켜짐 표시, 확인 장 요약, 보내는 답만 이 함수로 푼다. 쓰는 중 저장은 빈 글 그대로라 갈래를 바꾸면 기본값도 저절로 새 갈래를 따르고,
// 닫았다 다시 열어도 손님이 고르지 않은 값이 고른 값처럼 굳지 않는다. group은 화면이 고른 갈래 id다(제품 갈래에서 업종을 아직 고르지 않으면 업종이 빈 글이다).
// 종류도 갈래도 고르지 않고 보내면 제품 기본값(사러 가요)으로 푼다 — 빈 행동으로 보내지 않는다(설계 검토 4절 나, 상세페이지 읽기 검수 GA6). 서버 읽기의 종류 모르는 추천(actionOfKind)과 같다.
export const effectiveAction=(a,group='')=>a?.action||ACTION_DEFAULT[groupOf(a?.kind)?.id||group||'product']||'';
// 옛 단계 이름으로 저장된 초안은 새 단계에서 연다(이름 화면 → 자료 화면, 날짜 화면 → 확인 화면).
export const OLD_STEPS=Object.freeze({message:'more',words:'more',feel:'more',contact:'who',name:'files',when:'review'});
// 만들 것 다섯 갈래 가운데 넷(뮤직비디오는 정가가 정해지면 더한다). 제품은 업종을 한 줄 더 묻는다 — 서버 값(kind)은 그 업종이다.
export const GROUPS=Object.freeze([
  {id:'product',label:k('제품 광고'),note:k('먹고, 바르고, 입고, 쓰는 물건'),kinds:['food','beauty','fashion','living','digital'],packages:['s15','s30','s60','photo'],channel:'shorts',package:'s15',why:k('처음이시면 15초 한 편이 무난해요. 릴스와 쇼츠에 맞는 길이예요.')},
  {id:'place',label:k('매장이나 공간'),note:k('카페, 식당, 병원, 학원, 숙소'),kinds:['place'],packages:['s15','s30','s60'],channel:'shorts',package:'s15',why:k('처음이시면 세로 15초 한 편이 무난해요. 찾아오는 분이 휴대폰으로 많이 봐요.')},
  {id:'app',label:k('앱과 웹 서비스'),note:k('화면으로 쓰는 서비스'),kinds:['app'],packages:['s15','s30','s60'],channel:'shorts',package:'s30',why:k('앱은 화면을 보여 줄 시간이 필요해서 30초를 권해요. 15초와 6초 편집본도 함께 받아요.')},
  {id:'brand',label:k('회사나 브랜드'),note:k('회사 소개, 채용, 행사'),kinds:['brand'],packages:['s30','s60','corp'],channel:'youtube',package:'s30',why:k('회사 소개는 가로 30초로 시작하면 15초와 6초 편집본까지 받아 여러 곳에 써요.')},
]);
export const groupOf=kind=>GROUPS.find(group=>group.kinds.includes(kind));
// 「어떤 걸 골라야 할지 모르겠어요」: 하시는 일 한 줄에서 갈래를 고른다. 한국어 낱말은 띄어쓰기를 뺀 글 안에서, 영어 낱말은 낱말 경계로 찾는다
// (「happy」 속 app을 잡지 않게 — 카본 B3). 가장 많이 맞은 갈래를 고르고, 같으면 앱 · 매장 · 회사 · 제품 차례다(「팔아요」 같은 넓은 말은 제품).
const GUESS_WORDS=Object.freeze([
  ['app',['앱','어플','플랫폼','웹','사이트','프로그램','구독'],['app','apps','application','website','web','platform','saas','software','subscription']], // i18n-skip
  ['place',['카페','식당','가게','매장','병원','의원','치과','학원','숙소','펜션','호텔','헬스','필라테스','미용실','네일','공방','예약'],['shop','store','cafe','café','coffee','restaurant','clinic','hospital','dentist','academy','school','hotel','salon','gym','studio','bakery','bar']], // i18n-skip
  ['brand',['회사','기업','채용','행사','법인','공장','창립'],['company','corporate','hiring','recruiting','event','events','factory','firm']], // i18n-skip
  ['product',['팔','제품','상품','옷','화장품','음료','식품','간식','영양제','가방','신발','가전','쇼핑몰','물건','만들어'],['sell','selling','product','products','goods','clothes','clothing','cosmetics','drink','drinks','snack','snacks','food','bag','bags','shoes','online']], // i18n-skip
]); // i18n-skip
const enHits=(line,words)=>words.filter(word=>new RegExp(`(^|[^a-z])${word}([^a-z]|$)`).test(line)).length;
export function isDigitalProduct(text){
  let line=String(text||'');
  try{line=decodeURIComponent(line);}catch{}
  return /전자\s*책|종이책|도서(?!관)|교재|매뉴얼|메뉴얼|강의|템플릿|디지털\s*(상품|콘텐츠)|(?:^|[^가-힣])책(?!상|장|임|방|꽂이)|(?:^|[^a-z])(?:e[- ]?)?books?(?![a-z])|(?:^|[^a-z])(?:manuals?|courses?|lectures?|templates?)(?![a-z])/i.test(line);
} // i18n-skip
export const guessGroup=text=>{if(isDigitalProduct(text))return 'product';const line=String(text||'').toLowerCase(),flat=line.replace(/\s/g,'');if(!flat)return '';let best='',most=0;for(const [id,ko,en] of GUESS_WORDS){const hits=ko.filter(word=>flat.includes(word)).length+enHits(line,en);if(hits>most){best=id;most=hits;}}return best;};
// 마무리(11-26): 기본은 「추천대로」. 직접 고르면 마지막 화면 · 문구 한 줄이 더 생긴다(서버 pulse-requests.mjs ENDS와 같은 ID).
// 12-14 「로고 + 제품」(product): 새 의뢰서(request-draft.mjs)의 기본 끝 화면이다. 옛 의뢰서도 같은 값을 보이고 고친다(설계 검수 A7).
export const ENDS=Object.freeze([{id:'logo',label:k('로고만')},{id:'line',label:k('로고 + 한 줄')},{id:'info',label:k('로고 + 안내')},{id:'product',label:k('로고 + 제품')}]);
// 지금 화면에 보이는 마무리 고름(사진 주문은 마지막 화면 칸이 없고, 로고만이면 문구 칸이 숨는다 — 숨은 옛 값은 요약에 쓰지 않는다, 카본 B4).
export const endShown=a=>{if(pkgOf(a)?.photo)return [];const end=ENDS.find(item=>item.id===a.endCard);return [end?t(end.label):'',!['logo','product'].includes(a.endCard)?a.endLine:''].filter(Boolean);};
// 보이는 날짜는 달력과 같은 꼴(「12월 6일 일요일」). 저장값은 YYYY-MM-DD 그대로다.
const dateText=iso=>{if(!iso)return '';const at=new Date(iso+'T00:00:00Z');return Number.isFinite(at.getTime())?new Intl.DateTimeFormat(intlLocale(locale()),{month:'long',day:'numeric',weekday:'long',timeZone:'UTC'}).format(at):iso;};
// 느낌 칩의 말(값은 WIN ID 그대로 — 11-25 「무엇으로 오래 남을까요?」의 말투를 고침).
export const FEEL_LABELS=Object.freeze({story:k('뭉클하게'),impact:k('「와」 하게'),laugh:k('웃으며 보내게')});
export const emptyAnswers=()=>({
  name:'',kind:'',pendingProduct:false,channels:[],paid:false,package:'',
  slots:{},size:'',useNote:'',pageUrl:'',driveUrl:'',
  audience:'',oneThing:'',action:'',actionPicked:false,readFilled:[],
  screenText:'',avoid:[],avoidNote:'',facts:'',notice:'',noticeText:'',
  win:'',bold:'',refs:[{url:'',points:[],why:''}],avoidFeel:'',
  models:[],modelChoice:'',hair:'',outfit:'',voice:'',
  date:'',dateFree:false,approver:'',approverName:'',contactName:'',company:'',email:'',phone:'',consent:false,rights:false,
  contactLocale:'',outputLocales:[],targetMarket:[],quoteCurrency:'',
  finish:'',endCard:'',endLine:'',
  personaRequest:{kind:'',look:'',use:'',keep:'',relation:'',consentWay:''},
  // 후속 안내 메일 동의(12-07, 선택): 기본은 꺼짐이고 접수 · 제작과 상관없다(서버 pulse-requests.mjs marketingConsent).
  marketingConsent:false,
  // 새 의뢰서(12-14)의 장면 · 소리(서버 pulse-requests.mjs SCENES · MUSIC과 같은 ID). 옛 의뢰서는 묻지 않아 비어 있다.
  scene:'',music:'',
  // 함께 보낼 우리 가게 한 장(12-25, sheet-in.mjs). 들고 오지 않았으면 빈 {}이고 보내지 않는다.
  sheet:{},
});
// 다국어 · 전용 인물 판 1(11-09)에 더한 칸(서버 pulse-requests.mjs ANSWER_FIELDS와 같은 이름). 비어 있으면 보내지 않는다 —
// 이 칸을 모르는 옛 서버도 자동 저장을 거절하지 않게. 서버는 빠진 칸을 빈 값으로 채우므로 지운 값도 그대로 전해진다.
// 판 3의 맞춤 인물 요청(personaRequest)도 같다 — 칸이 모두 비어 있으면 보내지 않는다.
// 옷(outfit, 11-10)은 의뢰서가 아니라 방향을 고를 때 받는 칸이라 의뢰서에서는 늘 비어 있다 — 같은 규칙으로 보내지 않는다.
// 의뢰서 탭(11-13)의 과감함 · 꼭 붙일 표시 · 고지 문구 · 목소리도 같다.
// 세 막(11-26)의 마무리 칸(finish · endCard · endLine)도 같다.
// 후속 안내 메일 동의(12-07)는 켰을 때만 보낸다 — 이 칸을 모르는 옛 서버가 자동 저장을 거절하지 않게(끈 값은 서버가 빈 값으로 채운다).
const LATER_FIELDS=['pendingProduct','bold','notice','noticeText','voice','hair','outfit','contactLocale','outputLocales','targetMarket','quoteCurrency','personaRequest','finish','endCard','endLine','marketingConsent','scene','music','actionPicked','readFilled','sheet'];
const blank=value=>value===''||value==null||Array.isArray(value)&&!value.length||typeof value==='object'&&!Array.isArray(value)&&Object.values(value).every(item=>item===''||item==null);
// 이미지 원본 점검(브라우저에서 바로). 막지 않고, 어느 컷에 어떤 영향이 있는지만 말한다. 글은 부를 때의 언어다(화면은 그릴 때마다 다시 부른다).
const svgLogo=(file,kind)=>kind==='logo'&&([file?.type,file?.mimeType].includes('image/svg+xml')||/\.svg$/i.test(file?.name||file?.fileName||''));
export function photoAdvice(width,height,kind,file){
  if(svgLogo(file,kind))return {state:'good',text:t('벡터 파일(SVG), 어떤 크기에서도 선명하게 얹을 수 있어요')};
  if(!(width>0&&height>0))return null;
  const long=Math.max(width,height),size={width,height};
  if(kind==='logo')return long>=800?{state:'good',text:t('{width} × {height}, 그대로 얹을 수 있어요',size)}:{state:'note',text:t('{width} × {height}, 끝 화면에서 조금 흐릴 수 있어요. AI나 SVG 파일이 있으면 더 좋아요',size)};
  if(long>=2000)return {state:'good',text:t('{width} × {height}, 가까이 찍는 컷에도 충분해요',size)};
  if(long>=1200)return {state:'note',text:t('{width} × {height}, 쓸 수 있어요. 더 큰 원본이 있으면 접사가 더 또렷해요',size)};
  return {state:'note',text:t('{width} × {height}, 작은 사진이에요. 멀리 보이는 컷에는 괜찮고, 접사는 다시 부탁드릴 수 있어요',size)};
}
export function slotPhotoAdvice(files,kind){
  const checked=files.map(file=>({
    file,advice:photoAdvice(file.width,file.height,kind,file)||file.advice,
    pixels:Math.max(file.width||0,file.height||0)
  }));
  const warnings=checked.filter(item=>item.advice?.state==='note').sort((a,b)=>a.pixels-b.pixels);
  if(warnings.length){
    const {file,advice}=warnings[0];
    if(files.length===1)return advice;
    return {state:'note',text:t('{total}개 중 {count}개 확인 필요, {name}, {detail}',{total:files.length,count:warnings.length,name:file.fileName||file.name||'',detail:advice.text})};
  }
  if(!checked.length||checked.some(item=>item.advice?.state!=='good'))return null;
  return files.length===1?checked[0].advice:{state:'good',text:t('{count}개 모두 선명하게 쓸 수 있어요',{count:files.length})};
}
// 값은 만 원 단위로 받는다. 한국어는 「39만원」, 영어는 원화 그대로 「KRW 390,000」(통화를 바꾸지 않는다). 한국어 꼴은 값 포맷터다(i18n-skip).
export const price=value=>locale()==='en'?`KRW ${Math.round(value*10000).toLocaleString('en-US')}`:`${value<10?Math.round(value*10)/10:Math.round(value)}만원`; // i18n-skip
// 상품 하나의 값. 여러 상품을 묶은 갈래 카드만 그 가운데 가장 낮은 값에 「부터」를 따로 붙인다(request-flow.mjs groupPrice).
export const priceText=pkg=>pkg.days?price(pkg.price):t('{price}부터',{price:price(pkg.price)});
export const DRAFT_FILES_GONE=k('쓰던 의뢰서의 보관 기간이 지나 올리신 자료가 지워졌어요. 쓰신 글은 그대로예요. 자료만 다시 올려 주세요.');
export const pkgOf=a=>PACKAGES.find(item=>item.id===a.package);
export const kindOf=a=>KINDS.find(item=>item.id===a.kind);
export const channelText=a=>a.channels.map(id=>CHANNELS.find(item=>item.id===id)?.label).filter(Boolean).map(label=>t(label)).join(', ');
export const modelOf=id=>ALL_CASTING_MODELS.find(item=>item.id===id);
export const modelList=a=>a.models.map(id=>modelOf(id)?.name).filter(Boolean).map(name=>t(name,null,'model')).join(', ');
export const filesOf=(a,id)=>a.slots[id]?.files||[];
export const ratioOf=a=>[...new Set((a.channels||[]).map(id=>CHANNELS.find(item=>item.id===id)?.ratio).filter(Boolean))][0]||'9:16';
// 받은 파일만 센다. 올리는 중이거나 받지 못한 파일은 아직 저희에게 없다(12-26 검수: 확인 장과 접수증이 받지 못한 영상까지 「받은 자료」로 셌다).
export const receivedOf=(a,id)=>filesOf(a,id).filter(file=>!file.uploading&&!file.error);
export const slotCount=a=>Object.keys(a.slots).reduce((sum,id)=>isPersonaSlot(id)?sum:sum+receivedOf(a,id).length,0);
// 서버가 보낼 때 주소 칸을 받는지(pulse-requests.mjs link와 같은 판정): 비었거나, 꼴이 없으면 https://를 붙여 http · https 주소로 읽히고 아이디 · 비밀번호가 없다.
// 크롬 · 엣지의 URL은 주인 이름(도메인) 자리의 빈칸을 %20으로 바꿔 받아 주지만 서버(node)는 거절한다 — 그래서 그 자리의 빈칸과 %는 브라우저에 맡기지 않고 먼저 막는다.
export const pageLinkOk=value=>{
  const raw=String(value??'');if(!raw.trim())return true;if(raw.length>1000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(raw))return false;
  const text=raw.trim(),full=/^[a-z][a-z0-9+-]*:/i.test(text)?text:`https://${text}`;
  if(/\s/.test(full.replace(/^[a-z][a-z0-9+-]*:\/*/i,'').split(/[/?#]/)[0]))return false;
  try{const url=new URL(full);return /^https?:$/.test(url.protocol)&&!url.username&&!url.password&&!/[%\s<>^|\\]/.test(url.hostname);}catch{return false;}
};
// 의뢰서 한 장. 비어 있으면 막지 않고, 없으면 어떻게 하는지를 그 자리에 쓴다.
// paid: 결제를 이미 확인한 의뢰서(크몽 선결제 등)는 「…부터」 시작가 대신 구성과 조건만 보인다(값은 이미 정해졌다, 초대코드 검수 GA6).
export function briefRows(a,{paid=false}={}){
  // 줄 이름(key)과 빈칸 안내(missing)는 한국어 키 그대로 두고 그리는 자리에서 번역한다(내부 확인이 그 글로 견준다). 값의 고정 낱말은 여기서 번역한다.
  const pkg=pkgOf(a),slots=slotsFor(a.kind),missing=slots.filter(slot=>needOf(a,slot)&&!receivedOf(a,slot.id).length).map(slot=>t(slot.label));
  const win=WIN.find(item=>item.id===a.win)?.label||(a.win==='ask'?k('맡길게요'):'');
  const fileCount=slotCount(a),written=[hasPage(a)&&k('제품 페이지'),a.driveUrl&&k('드라이브 링크'),a.useNote&&k('쓰는 모습 설명')].filter(Boolean).map(text=>t(text));
  const refs=(a.refs||[]).map(ref=>{const points=(ref.points||[]).map(point=>t(point)).join(', ');return [ref.url,points&&`(${points})`,ref.why].filter(Boolean).join(' ');}).filter(Boolean).join(' / ');
  const rows=[
    {key:k('광고할 것'),step:'files',value:[a.name,kindOf(a)&&t(kindOf(a).label)].filter(Boolean).join(', '),missing:a.name?'':k('이름을 알려 주세요')},
    {key:k('올릴 곳'),step:'where',value:[channelText(a),a.paid?t('광고비 집행'):''].filter(Boolean).join(', '),missing:a.channels.length?'':k('모르면 저희가 제안해요')},
    {key:k('길이와 구성'),step:'where',value:pkg?paid?t('{label}, {title}, {terms}',{label:t(pkg.label),title:t(pkg.title),terms:termsOf(pkg)}):t('{label}, {title}, {price}, {terms}',{label:t(pkg.label),title:t(pkg.title),price:priceText(pkg),terms:termsOf(pkg)}):a.package==='ask'?t('추천해 주세요'):'',missing:a.package?'':k('모르면 저희가 제안해요')},
    {key:k('받은 자료'),step:'files',value:[[fileCount?t('파일 {count}개',{count:fileCount}):'',...written].filter(Boolean).join(', '),missing.length?t('아직 없음: {list}',{list:missing.join(', ')}):''].filter(Boolean).join('. '),missing:fileCount||written.length?'':k('아직 없어요. 받기 전까지는 자리만 잡아 둘게요')},
    {key:k('마무리'),step:'more',value:a.finish==='custom'?endShown(a).join(', ')||t('직접 고른 대로'):a.finish==='rec'?t('추천대로'):'',missing:a.finish?'':k('저희가 추천대로 해요')},
    {key:k('남길 것'),step:'more',value:a.oneThing,missing:a.oneThing?'':k('저희가 한 문장으로 제안해요')},
    {key:k('믿게 할 사실'),step:'more',value:a.facts,missing:a.facts?'':k('없음')},
    {key:k('보는 사람'),step:'more',value:a.audience,missing:a.audience?'':k('저희가 제안해요')},
    {key:k('보고 나서'),step:'more',value:a.action&&ACTIONS.find(item=>item.id===a.action)?t(ACTIONS.find(item=>item.id===a.action).label):undefined,missing:a.action?'':k('저희가 제안해요')},
    {key:k('화면 글자'),step:'more',value:a.screenText,missing:a.screenText?'':k('담당자가 써서 미리 보여 드려요')},
    {key:k('피할 말'),step:'more',value:[...a.avoid.map(claimText),a.avoidNote].filter(Boolean).join(', '),missing:(a.avoid.length||a.avoidNote)?'':k('없음')},
    {key:k('꼭 붙일 표시'),step:'more',value:a.notice==='none'?t('해당 없음'):a.notice==='unsure'?t('잘 모르겠어요. 저희가 확인해요'):noticeOn(a)?[t(noticeLabel(a.notice)),a.noticeText].filter(Boolean).join(': '):'',missing:a.notice?'':k('저희가 확인해요')},
    {key:k('무엇으로'),step:'more',value:win&&t(win),missing:win?'':k('저희가 제안해요')},
    {key:k('얼마나 과감하게'),step:'more',value:BOLD.find(item=>item.id===a.bold)?t(BOLD.find(item=>item.id===a.bold).label):undefined,missing:a.bold?'':k('저희가 제안해요')},
    {key:k('참고 광고'),step:'more',value:refs,missing:refs?'':k('없음')},
    // 내 모델 다시 쓰기(판 4): 내 모델 화면에서 붙인 인물이면 그 이름(화면에만 있는 a.personaPick), 서버 답만 있으면(고객 방 · 직원 확인) 「내 모델 다시 쓰기」.
    {key:k('모델'),step:'model',value:a.modelChoice==='none'?t('사람 없이 제품만'):a.modelChoice==='ask'?t('추천해 주세요'):a.modelChoice==='custom'?t('맞춤 인물 요청: {kind}',{kind:personaKindLabel(a)}):a.modelChoice==='persona'?(a.personaPick?.name?t('내 모델: {name}',{name:a.personaPick.name}):t('내 모델 다시 쓰기')):modelList(a),missing:(a.models.length||a.modelChoice)?'':k('저희가 제안해요')},
    ...(pkg?.photo?[]:[{key:k('목소리'),step:a.modelChoice==='persona'||a.modelChoice==='custom'?'model':'more',value:VOICES.find(item=>item.id===a.voice)?t(VOICES.find(item=>item.id===a.voice).label):undefined,missing:a.voice?'':k('저희가 제안해요')}]),
    {key:k('받고 싶은 날'),step:'review',value:a.dateFree?t('정해진 날짜 없음'):dateText(a.date),missing:(a.date||a.dateFree)?'':k('미정')},
    {key:k('최종 확인'),step:'who',value:a.approver==='one'?t('의뢰하신 분'):a.approver==='many'?(a.approverName?t('여러 명, 최종 {name}',{name:a.approverName}):t('여러 명')):'',missing:a.approver?'':k('미정')},
    {key:k('연락처'),step:'who',value:[a.contactName,a.company,a.email,a.phone].filter(Boolean).join(', '),missing:a.contactName&&(a.email||a.phone)?'':k('성함과 이메일이나 휴대폰이 있어야 연락드릴 수 있어요')},
  ];
  return rows;
}
// 서버 답 ↔ 화면 답. 서버는 파일 목록을 따로 쥐고(답 안에는 「지금 없어요」 표시만), 화면은 칸마다 파일을 묶어 쓴다. 옮기는 곳은 여기 하나다.
// 옮길 때마다 새로 뜬 답을 준다(copied). 화면은 올릴 곳 같은 목록을 제자리에서 더하고 빼서, 나눠 쥐면 견주려고 둔 앞 답까지 함께 바뀌었다(12-27 검수: 다른 기기가 고친 사이 여기서 고른 곳이 사라졌다).
const copied=value=>JSON.parse(JSON.stringify(value));
export function answersFromServer(stored={},files=[],previewOf=()=>''){
  stored=copied(stored||{});
  const slots={};for(const [key,value]of Object.entries(stored.slots||{}))slots[key]={...value,files:[]};
  for(const file of files){const slot=slots[file.slot]||(slots[file.slot]={files:[]});slot.files.push({...file,preview:previewOf(file)});}
  const refs=(stored.refs||[]).map(ref=>({url:ref.url||'',points:[...(ref.points||[])],why:ref.why||''}));
  return {...emptyAnswers(),...stored,slots,refs:refs.length?refs:[{url:'',points:[],why:''}]};
}
export function answersForServer(answers,{draft=false}={}){
  const out={};for(const key of Object.keys(emptyAnswers()))if(!(LATER_FIELDS.includes(key)&&(blank(answers[key])||answers[key]===false)))out[key]=answers[key];
  // 사진 주문에는 목소리, 소리, 끝 화면이 없다. 화면에 없는 칸은 보내지 않는다(보이는 것 = 보내는 것).
  // 공개 초안 저장(draft)에서는 숨은 칸도 그대로 둔다. 길이를 사진으로 바꿨다가 되돌려도 골라 둔 소리와 적어 둔 문구가 남는다(최종 검수 FA2). 방 안 저장은 담당자가 보는 답이라 draft를 쓰지 않는다.
  if(!draft&&pkgOf(answers)?.photo){delete out.voice;delete out.music;delete out.endCard;delete out.endLine;}
  // 문구가 없는 끝 화면(로고만 · 로고와 제품)을 고르면 앞서 적은 문구는 보내지 않는다. 담당자 메모가 고르지 않은 문구를 적지 않게.
  if(!draft&&['logo','product'].includes(answers.endCard))delete out.endLine;
  const slots={};for(const [key,value]of Object.entries(answers.slots||{}))if(value?.none)slots[key]={none:true};
  return copied({...out,slots,refs:(answers.refs||[]).filter(ref=>ref.url||ref.points?.length||ref.why)});
}
// 60초 광고 진단(studio-fit)에서 넘어온 미리 채움 쿼리(fit_*)를 허용 목록 안에서만 읽는다(2026-12-07).
const FIT_CONTROL=/[\u0000-\u001f\u007f]/g;
export function parseFitPrefill(search=''){
  const params=new URLSearchParams(String(search||''));
  const kindRaw=String(params.get('fit_kind')||'').trim();
  const groupRaw=String(params.get('fit_group')||'').trim();
  const chanRaw=String(params.get('fit_channel')||'').trim();
  const pkgRaw=String(params.get('fit_pkg')||'').trim();
  const winRaw=String(params.get('fit_win')||'').trim();
  const nameRaw=String(params.get('fit_name')||'').replace(FIT_CONTROL,'').trim().slice(0,120);
  const noteRaw=String(params.get('fit_note')||'').replace(FIT_CONTROL,'').trim().slice(0,200);
  const kind=KINDS.some(item=>item.id===kindRaw)?kindRaw:'';
  const group=GROUPS.some(item=>item.id===groupRaw)?groupRaw:(kind?groupOf(kind)?.id||'':'');
  const channels=[...new Set(chanRaw.split(',').map(v=>v.trim()).filter(id=>CHANNELS.some(item=>item.id===id)))];
  const pkg=PACKAGES.some(item=>item.id===pkgRaw)?pkgRaw:'';
  const win=WIN.some(item=>item.id===winRaw)?winRaw:'';
  if(!kind&&!group&&!channels.length&&!pkg&&!win&&!nameRaw&&!noteRaw)return null;
  return {kind,group,channels,package:pkg,win,name:nameRaw,note:noteRaw};
}
// 새 빈 초안에만 60초 진단 결과를 채운다(기존에 쓰던 초안은 절대 덮지 않는다).
export function applyFitPrefill(answers,prefill){
  if(!answers||!prefill)return false;
  const untouched=!answers.name&&!answers.kind&&!answers.package&&!(answers.channels||[]).length&&!answers.oneThing&&!answers.screenText;
  if(!untouched)return false;
  let changed=false;
  if(prefill.kind){answers.kind=prefill.kind;changed=true;}
  if(prefill.channels?.length){answers.channels=[...prefill.channels];changed=true;}
  if(prefill.package){answers.package=prefill.package;changed=true;}
  if(prefill.win){answers.win=prefill.win;changed=true;}
  if(prefill.name){answers.name=prefill.name;changed=true;}
  if(prefill.note){answers.oneThing=prefill.note;changed=true;}
  return changed||!!prefill.group;
}
