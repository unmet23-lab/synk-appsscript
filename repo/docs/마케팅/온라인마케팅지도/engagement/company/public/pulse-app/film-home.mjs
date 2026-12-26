import {esc,prose,day,aboutDay} from './api.mjs';
import {t,k,locale} from './i18n.mjs';
import {localeMenu} from './locale-menu.mjs';
import {FINISHED_FILMS,filmFine,filmLine,filmNote,filmTitle} from './films-view.mjs';
import {CASTING_BOOK_URL} from './casting-view.mjs';
import {modelCard} from './room-view.mjs';
import {putText,reduced} from './motion.mjs';
import {writeIn} from './touch.mjs';
import {IDOL_TEAMS,ACTIVE_SOLO_MODELS,ORIGINAL_CHARACTERS} from './casting-catalog.mjs';
import * as reqData from './request-data.mjs';
const {sceneSet}=reqData;
const trustItems=({real=false}={})=>typeof reqData.trustGuideFor==='function'?reqData.trustGuideFor({real}):[];
const trustListHtml=({real=false}={})=>trustItems({real}).map(item=>`<div class="sx-trust-item" data-trust-id="${esc(item.id)}"><dt>${prose(t(item.q))}</dt><dd>${prose(t(item.a))}</dd></div>`).join('');

// 첫 화면(2026-12-04 하늘 한 벌): 일곱 쪽이 하늘 무대 하나 위에 선다. 왼쪽은 제목, 오른쪽은 판 하나라 쪽을 넘기면 판 안만 바뀌고, 끝 쪽은 같은 들판의 밤이다.
// 12-15 기본 겉은 흰 룩북(is-book)이다. 의뢰서 B판과 같은 흰 종이 · 먹색 · 1px 줄이고, 작품 · 만드는 사람 · 끝 쪽만 검은 종이다(data-layer="ink"). 출연진은 1쪽 판에서 나와 제 쪽(2쪽)에 선다.
// 1쪽은 왼쪽 흰 면에 제목과 의뢰 단추, 오른쪽 검은 상영 면에 도는 「시스루」가 창 끝까지 선다. 쪽 이름은 머리 줄에 서고(숫자만으로는 어느 쪽인지 알 수 없었다), 그림 위에는 아무것도 얹지 않는다.
// 하늘 겉은 ?look=sky로만 본다(겉 비교용, 같은 글 · 같은 작품). 설계: docs/디자인/PULSE_의뢰서_퀀텀점프_20261214/라이브_설계.md 「첫 화면」.
// 쪽마다의 짜임과 색 · 글자 역할은 docs/디자인/PULSE고객앱_다시짓기_20261203/하늘_짓기.md. 글은 승인 원고(docs/마케팅/PULSE_소개글_20261103/README.md 1절 · 5절)이고 낱말을 바꾸지 않는다.
// CSP(style-src 'self') 안에서 돌도록 style 속성 글자를 쓰지 않고 CSSOM만 쓴다.
const A='./assets/request/';
// 3쪽 「세 번 확인」 판의 장면 사진(11-13): 화소비가 높은 화면만 큰 판(폭 1600)을 받는다. sizes = cover로 그려지는 폭 ÷ 1.47 — 넓은 창은 판 폭 520px과
// 판 높이(창 높이 − 위아래 여백 104px 이상) × 0.747(사진 비율) 가운데 큰 쪽, 세로 창은 창 폭과 판 높이 44vh × 0.747 가운데 큰 쪽. 큰 판으로도 모자란 화면은 data-cap이 칸을 줄인다.
export const HOME_SCENE_SIZES='(max-width:820px) max(68.1vw,22.4vh), (max-aspect-ratio:1/1) max(68.1vw,22.4vh), max(354px,50.9vh)';
const pad=value=>String(value).padStart(2,'0');
export const arrow='<svg class="sx-arw" viewBox="0 0 40 16" aria-hidden="true"><path d="M0 8h38M31 1l7 7-7 7" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
// 글은 승인 원고의 한국어를 그대로 두고(k — 번역 표시만) 그리는 자리에서 그 언어로 옮긴다(다국어 판 2).
const lines=list=>list.map(text=>`<span class="sx-ln"><span>${esc(t(text))}</span></span>`).join('');

// 끝 쪽 제목은 첫 화면 제목처럼 두 줄이고(앞 줄은 가늘게, 뒤 줄은 굵게) 손님이 얻는 것을 말한다. 경력은 바로 앞 「만드는 사람」 쪽에서만 말한다. 12-23에 이 자리와 창 제목, 공유 카드를 첫 화면 말에 맞췄다.
const HERO_TITLE=[k('우리 상품은 어떻게 나올지'),k('초안부터 먼저 살펴보세요')];
const CHECK_LEAD=k('방향과 콘티부터 모든 컷의 장면 이미지까지 미리 보고 고친 뒤에 영상을 만들어요. 차례로 맞춰 두니 완성본을 받고 크게 손볼 일이 줄어요.');
const HERO_NOTE=k('무료로 먼저 보고, 마음에 들 때만 맡기면 돼요.');
// 1/3은 11-07부터 「방향과 모델」 — 제작사가 방향 두 안과 모델을 함께 내밀고 손님이 고른다(docs/마케팅/PULSE_의뢰흐름_20261104/판1_설계.md).
// 세 줄은 시험(pulse-direction-client)이 이 줄의 원문을 그대로 대조해 k로 감싸지 않았다 — 그리는 자리에서 t(text)로 옮긴다(사전 키는 있다).
const CHECK_THREE=['방향과 모델 고르기','광고가 남길 한 문장과 글 콘티','컷마다 장면 이미지']; // i18n-skip
// 12-15 글 콘티와 컷 그림 예시는 가상 향수 브랜드 ONDO의 15초 한 편이다(의뢰서 B판 시안과 같은 한마디 · 같은 그림, 내린 도담 예시를 걷었다). 컷 그림 네 장이 글 콘티 네 줄과 같은 차례다.
const CHECK_WORD={one:k('체온에 닿으면, 피어납니다.'),rows:[['0:00',k('아침 창빛이 리넨 침대 위의 병에 닿아요.')],['0:04',k('한낮의 콘크리트 갤러리, 받침대 위에 병이 홀로 놓여 있어요.')],['0:08',k('밤의 바, 검은 대리석 위 병에 램프 빛이 번져요.')],['0:12',k('병과 상자 위로 ONDO 로고가 2.5초 동안 나타나요.')]]};
const CHECK_CUTS=['linen','gallery','bar','box'];
const CHECK_EXAMPLE=k('예시: 가상 향수 브랜드 ONDO의 15초 광고');
// 12-16 기능 중심 첫 화면: 모델 얼굴보다 「주소 하나로 초안이 선다」는 기능이 먼저 보이게 한다. 흰 룩북 1쪽은 상세페이지 주소 칸과,
// 그 주소로 차는 초안의 예시(의뢰서 초안과 같은 칸 이름 · 같은 ONDO 예시)다. 하늘 겉의 1쪽은 그대로다.
const DOOR_TITLE=[k('상세페이지 주소만 넣으면'),k('15초 광고 초안이 나와요')];
const DOOR_SUB=k('모델과 장면, 한마디, 소리, 끝 화면까지 채운 초안을 무료로 보고 마음에 들 때 맡기면 돼요.');
const DOOR_STEPS=[k('상세페이지 주소를 넣어요'),k('사진과 특징을 읽어요'),k('15초 초안이 채워져요')];
const DOOR_PRODUCT=k('ONDO 오 드 퍼퓸 체온 50ml');
const DOOR_NO_URL=k('주소가 없나요? 캡처나 제품 이름으로 시작하기');
// 12-17 주소 칸 아래 한 줄(197판 최종 검수 F3): 주소만으로 못 읽는 쇼핑몰(request-draft.mjs captureFirst)은 캡처가 한 장 더 든다는 것을 넣기 전에 알린다.
const DOOR_URL_HINT=k('스마트스토어와 쿠팡은 캡처 한 장이 더 필요해요');
// 2쪽 「맡길 수 있는 일」(12-16): 출연진 쪽을 걷고 손님이 맡길 수 있는 네 가지를 한 줄씩 세운다. 광고 한 편은 1쪽 주소 칸으로, 전속 제작은 맞춤 전속을 고른 의뢰서로 열린다.
// 납품 뒤 마케팅은 광고 방에서 신청하는 추가 서비스(room-view.mjs ADDON_CATALOG), 진단은 synk.im의 60초 진단이다. 출연진은 맨 아래 작은 얼굴 한 줄과 캐스팅북 링크만 남긴다.
const SERVICES=[k('필요한 일만 골라 맡겨요'),k('15초 광고부터 브랜드 전속 모델 제작, 납품 뒤 판매 추적까지 가게 상황에 맞춰 이어 갈 수 있어요.')];
const SVC_FILM=[k('광고 영상과 제품 사진'),k('15초 한 편부터 30초와 15초, 6초 편집본, 60초 브랜드 필름이나 30초 시리즈 3편까지 만들어요. 기업 홍보영상과 모델이 제품을 든 사진 다섯 장도 함께 맡길 수 있어요.')];
const SVC_CUSTOM=[k('전속 모델과 마스코트 제작'),k('우리 브랜드 전용 AI 모델과 가게 마스코트를 새로 만들어요. 내 광고 방에 보관해 두고 다음 편에도 그대로 이어 쓸 수 있어요.')];
const SVC_MARKET=[k('판매 추적과 후속 마케팅'),k('내 광고 방에서 필요한 일을 골라 신청할 수 있어요. 판매 추적은 무료로 달아 드리고, 한 달 뒤 판매 숫자를 함께 봐요. 상세페이지 전환 보강, 매달 앞 3초 변형, 인플루언서 확산, 다국어 현지화는 상의해서 이어 가요.')];
const SVC_FIT=[k('내 가게 60초 광고 진단'),k('로그인 없이 네 가지만 고르면 맞춤 광고 구성과 예상 금액, 의뢰 전 확인할 것과 준비 메모가 나와요.'),k('무료로 60초 진단하기')];
const FIT_URL='https://synk.im/studio/fit/';
// 만드는 사람 쪽 그림(12-16): 아이돌 사진 대신 수상작 「잠깐」의 한 장면이다.
const MAKER_STILL={src:'./assets/films/jamkkan-poster-v1.webp',cap:k('제1회 유스업 SDGs 공모전 숏츠 부문 대상작 「잠깐」의 한 장면이에요.')};
const SVC_CAST=k('제품과 결이 맞는다면 준비된 AI 모델과 캐릭터로도 만들 수 있어요.');
// 3쪽 세 번 확인의 첫 판(12-16): 모델 사진 넷 대신 제작사가 내미는 방향 두 안이다(같은 ONDO 예시의 리넨 · 바 컷).
const DIR_TAGS=[k('A안'),k('B안')];
const CHECK_DIRS=[['linen',k('아침의 온기'),k('아침 창빛이 리넨 침대 위 병에 닿으며 포근한 결을 살려요.')],['bar',k('밤의 잔향'),k('밤의 바, 검은 대리석 위 병에 램프 빛이 번지며 여운을 남겨요.')]];
// 세 번 확인의 모델 판: 얼굴을 늘어놓지 않고 한 사람씩 크게. 이름과 맡은 역할이 함께 간다.
// 이름과 한 줄은 카탈로그(고객 방 모델 카드와 같은 modelCard)에서 온다. 번역도 한 곳이다.
// 12-15: RIVET 카린 · 루이, NOCTIN 제이든, 솔로 시우(모두 장면 사진 960 · 1600 판이 있다). 대표 기반 모델 M03과 퇴역한 여섯 명은 쓰지 않는다.
const CHECK_CAST=['M13','F14','M08','F12']; // 낮은 창에서 위아래가 잘려도 얼굴과 손에 든 제품이 함께 보이는 사진들. 2쪽 무대와 같은 사진은 맨 뒤에 둔다
// PULSE 소개글(2026-11-04): 사실과 낱말은 그대로 옮겼다. 처음 들어온 사람이 읽는 첫 화면에만 두고, 작업 중인 손님의 고객 방에는 넣지 않는다. 모델 수가 늘면 시험(pulse-client-review-fixes)이 알린다.
// 캐스팅북 링크(둘째 약속 끝)는 글이 지금 언어를 따라야 해서 그릴 때 만든다.
const castingLink=()=>`<a class="sx-link sx-promise-link" href="${CASTING_BOOK_URL}" target="_blank" rel="noopener noreferrer">${esc(t('캐스팅북 보기'))} <span aria-hidden="true">↗</span><span class="sr"> ${esc(t('(새 탭)'))}</span></a>`;
const INTRO_PROMISES=[
  [k('컷마다 장면 먼저'),k('대표 그림 한두 장이 아니라 들어갈 모든 컷을 완성 화질로 먼저 보여 드려요. 장면 이미지는 그 컷의 첫 화면이라 움직이는 동안 작은 부분은 달라질 수 있고, 제품과 로고, 글자는 합성이라 달라지지 않아요.')],
  // 12-16 출연진을 앞세우지 않는다: 모델 수를 늘어놓지 않고 제품에 맞춰 고르거나 새로 만든다는 한 줄과 캐스팅북 링크만 둔다.
  [k('출연자는 제품에 맞게'),k('제품과 결이 맞는 모델이나 캐릭터를 추천받거나, 브랜드 전용 모델과 마스코트를 새로 만들어요. 내 광고 방에 보관해 두고 다음 편도 같은 모델로 이어 갈 수 있어요.'),castingLink],
  [k('제품과 로고, 화면 위 글자는 진짜로'),k('다시 그리지 않고 보내 주신 사진과 파일로 합성해, 글자가 뭉개지거나 로고가 바뀌지 않아요.')],
  [k('무엇으로 남길지 먼저'),k('이야기로 여운을 남길지, 한 장면의 임팩트로 남길지, 웃음으로 퍼지게 할지 기획 첫 줄에 정해요.')],
  [k('소리부터'),k('목소리와 음악을 먼저 만들고 그 박자에 컷을 맞춰요. 못 나온 컷은 보정으로 덮지 않고 다시 만들어요.')],
];
const STAGES=[
  [k('의뢰서를 써요'),k('상세페이지 주소를 주시면 모델과 장면, 한마디까지 채운 초안을 바로 보여 드려요. 틀린 곳만 고치시면 돼요.')],
  [k('저희가 먼저 확인해요'),k('빠진 게 있으면 그 칸만 다시 여쭤요. 같은 말을 두 번 묻지 않아요. 방향 두 안과 값, 받으실 날을 함께 보내 드리고, 결제는 글 콘티를 보신 뒤에 해요.')],
  [k('영상 전에 세 번 확인해요'),k('모델, 광고가 남길 한 문장과 글 콘티, 모든 컷의 장면 이미지를 영상 전에 차례로 보여 드려요. 컷마다 의견을 남기세요. 장면 이미지는 그 컷의 첫 화면이라 움직이는 동안 작은 부분은 달라질 수 있고, 제품과 로고, 글자는 합성이라 달라지지 않아요.')],
  [k('확인하신 컷으로 만들어요'),k('목소리와 음악을 먼저 만들고 그 박자에 컷을 맞춰요. 제품과 로고, 글자는 실제 파일을 그대로 얹어요.')],
  [k('파일을 받아요'),k('올릴 곳에 맞는 파일로 받아요. 다음 편도 같은 모델과 같은 자막 규격으로 이어요.')],
  // 12-16 납품 뒤에 이어지는 일(광고 방의 추가 서비스)도 진행 순서에 세운다.
  [k('납품 뒤 판매 추적과 마케팅'),k('추적 링크를 무료로 세팅해 한 달 뒤 판매 숫자를 함께 봐요. 반응 좋은 영상의 앞 3초 변형이나 상세페이지 보강, 채널 확산도 내 광고 방에서 상의해 이어 가요.')],
];
// 이력은 synk.im/pulse 「만드는 사람」과 같은 줄 · 같은 차례다 — 서울로 당선이 맨 앞(2026-11-07 공개, 11-10 앱에도).
const MAKER_CREDITS=[k('2026 한국지속가능발전학회 제1회 유스업(Youth UP!) SDGs 공모전 숏츠 부문 대상 「잠깐」'),k('2026 CTS 국제 AI 단편영화 제작지원사업 최종 선정 「문 밖에 서서」'),k('2026 서울로미디어캔버스 단편 애니메이션 공모 당선 「다리가 기억하는 것」(2026년 12월~2027년 2월 서울로미디어캔버스 전시)'),k('넷플릭스 공개 「보라! 데보라」 1화 오프닝 시퀀스 출연'),k('tvN 「코미디빅리그」 코너 출연'),k('웹드라마 「알바왕 98과 99사이」 주연(페이스북 조회수 1,000만 회)'),k('부활 「너의 모습」 뮤직비디오 주연')];
// 값은 첫 화면에 두지 않고 의뢰서(길이 · 구성 칸, 의뢰서 줄, 보내기 전 확인)에만 둔다(request-data.mjs priceText)
// (2026-11-05, 결정 표 「PULSE 첫 화면 값 줄」 — 맹검 심사마다 첫 화면의 값 세 줄을 「메뉴판」 · 저가 신호로 읽었다).
const FOOT_NOTE=k('앱을 설치하지 않아도 휴대폰과 컴퓨터에서 열려요. 영상 속 사람과 목소리는 모두 AI로 만들어요. 실존 인물을 닮게 만드는 요청은 받지 않아요.');
const FOOT_NOTE_REAL=k('앱을 설치하지 않아도 휴대폰과 컴퓨터에서 열려요. 영상 속 사람과 목소리는 모두 AI로 만들어요. 실제 인물은 출연하실 분의 동의를 확인한 뒤에만 만들어요.');
// 체험(?demo=film)은 한국어로 만든 예시라 다른 언어 화면에서는 그 링크를 그리지 않는다(체험은 번역하지 않는다 — 링크 글도 한국어 화면에서만 보인다).
const demoOn=()=>locale()==='ko';
const DEMO_LABEL={top:'예시 프로젝트',after:'예시 프로젝트 체험하기 →'}; // i18n-skip

const filmOf=id=>FINISHED_FILMS.find(film=>film.id===id);
// 「완성 작품」은 「잠깐」, RIVET과 NOCTIN의 다섯 번째 공식 필름, 「시스루」와 「다리가 기억하는 것」까지 다섯 편이다.
// 저마다 [작품, 그림, 폭, 높이, 소리 없이 도는 장면]이고 누르면 본편이 소리와 함께 열린다. 그림이 비면 작품 포스터를 쓴다. 도는 장면은 굽기.cjs app이 최종본에서 굽는다(10초, 무음).
// 「시스루」는 새 뮤직비디오가 나올 때까지 네 번째 세로 칸에 선다.
// 가로 뮤직비디오라 컷마다 인물 자리를 다시 잡은 세로 장면(film-opalin-seethrough-v, 진열/굽기.cjs clipTall)을 돌리고, 누르면 본편(16:9)이 열린다.
// 여섯째 값은 휴대폰이 받는 작은 장면이다.
export const WORKS=[['jamkkan','',720,1280,`${A}film-jamkkan.mp4`],['rivet-ep05',`${A}film-rivet-ep05.webp`,720,1280,`${A}film-rivet-ep05.mp4`],['noctin-ep05',`${A}film-noctin-ep05.webp`,720,1280,`${A}film-noctin-ep05.mp4`],['opalin-seethrough',`${A}film-opalin-seethrough-v.webp`,540,960,`${A}film-opalin-seethrough-v.mp4`,`${A}film-opalin-seethrough-v-s.mp4`],['seoullo-bridge','',1280,352,`${A}film-seoullo.mp4`]];
// 첫 방문 무게(11-11): 문서가 다 불러졌는지(그 전에 받으면 화면 모듈 · 글꼴과 대역을 나눈다), 데이터를 아껴야 하는 연결인지.
// navigator.connection이 없는 브라우저(사파리 · 파이어폭스)는 아끼지 않는 쪽 — 저절로 받는 것은 load 뒤라 첫 그리기와 겹치지 않는다.
export const pageLoaded=()=>typeof document!=='object'||document.readyState==='complete';
const connection=()=>typeof navigator==='object'?navigator.connection:null;
export const leanData=()=>{const c=connection();return !!c&&(c.saveData===true||/(^|-)2g$/.test(String(c.effectiveType||'')));};
export const slowData=()=>leanData()||String(connection()?.effectiveType||'')==='3g';

// 2쪽 작품 칸의 도는 장면: 한 번에 한 편만 소리 없이 돈다. 처음은 첫 칸(「시스루」)이고 손을 올리거나 글쇠로 고른 칸으로 옮겨 간다. 영상은 도는 동안만 보이고 그 밖에는 아래 그림이 보인다.
// 첫 방문 무게(11-11): 파일은 2쪽에 왔을 때, 문서가 다 불러진 뒤(load)에 붙인다. 데이터 절약 · 2G면 손님이 칸을 고를 때만 받고, 움직임 줄이기 설정이면 그림으로 둔다.
// 의뢰서 · 예시가 위를 덮으면(suspend) 멈추고, 다 받지 못한 파일은 내려받기도 놓는다.
// lean: 저절로 받지 않을 연결을 가르는 잣대. 1쪽은 처음 온 손님이 모두 만나는 자리라 3G에서도 그림으로 둔다(slowData).
export function mountClips(cards,{lean=leanData}={}){
  const items=cards.map(card=>({card,id:card.dataset.work,video:card.querySelector('video')})).filter(item=>item.video);
  let now=items[0]||null,on=false,asked=false,waiting=null;
  const rest=item=>{item.video.pause();item.card.classList.remove('is-live');};
  const dropWait=()=>{if(waiting)removeEventListener('load',waiting);waiting=null;};
  const sync=()=>{
    if(!on||!now||reduced()||(lean()&&!asked))return;
    if(!pageLoaded()){if(!waiting){waiting=()=>{waiting=null;sync();};addEventListener('load',waiting,{once:true});}return;}
    const {video}=now;if(!video.getAttribute('src'))video.src=(globalThis.innerWidth<=600&&video.dataset.clipS)||video.dataset.clip;
    video.play()?.catch?.(()=>{});
  };
  const whole=({buffered,duration})=>buffered.length===1&&buffered.start(0)<=.1&&buffered.end(0)>=(duration||Infinity)-.15;
  const release=({card,video})=>{card.classList.remove('is-live');video.removeAttribute('src');video.load?.();};
  for(const item of items){
    const {video}=item;video.muted=true;video.playsInline=true;video.loop=true;
    video.addEventListener('playing',()=>{if(on&&item===now)item.card.classList.add('is-live');});
  }
  return {
    play(){on=true;sync();},
    pause(){on=false;dropWait();items.forEach(rest);},
    // 손님이 칸을 골랐다(데이터 절약이어도 이때는 받는다).
    pick(id){const next=items.find(item=>item.id===id);if(!next)return;asked=true;if(next!==now){rest(now);now=next;}sync();},
    current:()=>now?.id??'',
    suspend(){on=false;dropWait();for(const item of items){rest(item);if(item.video.getAttribute('src')&&!whole(item.video))release(item);}},
    stop(){on=false;dropWait();for(const item of items){rest(item);if(item.video.getAttribute('src'))release(item);}},
  };
}

// 1쪽 초안 예시의 컷 그림(12-16): 다음 그림은 보이는 그림이 온 뒤에 한 장씩 부르고, 다 받은 그림으로만 넘긴다.
// 느린 연결에서는 보던 그림과 그 장면 글이 그대로 서 있고, 받지 못한 그림은 건너뛴다.
export function mountShots(shots,{onShow=()=>{},every=2800}={}){
  let at=0,timer=0,off=false;
  const attach=img=>{if(off||!img.dataset.src)return;img.src=img.dataset.src;img.removeAttribute('data-src');};
  const ahead=()=>{
    const now=shots[at],next=shots[(at+1)%shots.length];if(!next?.dataset.src)return;
    if(now.complete)attach(next);else for(const kind of ['load','error'])now.addEventListener(kind,()=>attach(next),{once:true});
  };
  const step=()=>{
    if(!shots[at].complete)return;
    for(let n=1;n<shots.length;n++){
      const i=(at+n)%shots.length,img=shots[i];attach(img);if(!img.complete)return;
      if(img.naturalWidth){at=i;shots.forEach((shot,k)=>shot.classList.toggle('is-on',k===i));onShow(i);ahead();return;}
    }
  };
  const pause=()=>{clearInterval(timer);timer=0;};
  return {play(){if(timer||off||shots.length<2)return;ahead();timer=setInterval(step,every);},pause,stop(){off=true;pause();}};
}

// 열린 창 안에서만 Tab이 돈다.
export function trapTab(box){
  box.addEventListener('keydown',event=>{
    if(event.key!=='Tab')return;
    const list=[...box.querySelectorAll('a[href],button:not([disabled]),input,textarea,select,[tabindex="0"]')].filter(el=>el.offsetParent!==null);
    if(!list.length){event.preventDefault();return;}
    const first=list[0],last=list.at(-1),now=document.activeElement;
    if(event.shiftKey&&(now===first||now===box)){event.preventDefault();last.focus();}else if(!event.shiftKey&&now===last){event.preventDefault();first.focus();}
  });
}
const fmtShort=value=>`${Math.floor(value/60)}:${pad(Math.floor(value%60))}`;
// 소리와 함께 보는 어두운 방. 작품 하나를 온 화면으로 튼다. 손을 놓으면 글자가 물러난다.
export function openScreening(film,{onClose}={}){
  if(!film?.full?.src)return null;
  const opener=document.activeElement,box=document.createElement('div');
  box.className='sx-screening';box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-label',t('{title} 상영',{title:filmTitle(film)}));box.dataset.ratio=film.orientation==='portrait'?'9:16':film.orientation==='pano'?'40:11':'16:9';
  box.innerHTML=`<i class="sx-show-edge" aria-hidden="true"></i><i class="sx-show-edge is-low" aria-hidden="true"></i><video class="sx-screening-film" playsinline src="${esc(film.full.src)}"></video><div class="sx-screening-ui"><button type="button" class="sx-small sx-screening-close" data-close>${esc(t('닫기'))}</button>${film.orientation==='pano'?`<p class="sx-small sx-screening-turn">${esc(t('화면을 가로로 돌리면 크게 보여요'))}</p>`:''}<p class="sx-screening-title"><b>${esc(filmTitle(film))}</b> <span>${esc(filmLine(film))}</span><em>${esc(filmNote(film))}</em>${filmFine(film)?`<small class="sx-screening-fine">${esc(filmFine(film))}</small>`:''}</p><div class="sx-screening-time"><span class="sx-no" data-t>0:00</span><div class="sx-screening-line" data-line><i data-fill></i></div></div></div>`;
  document.body.append(box);
  // 휴대폰의 시계 줄도 상영하는 동안은 검정이다(app.mjs barTone).
  const retone=()=>document.dispatchEvent?.(new Event('sx-tone'));retone();
  requestAnimationFrame(()=>box.classList.add('is-on'));
  const video=box.querySelector('video'),fill=box.querySelector('[data-fill]'),tc=box.querySelector('[data-t]');
  video.muted=false;video.play().catch(()=>{video.muted=true;video.play().catch(()=>{});});
  let idle=0;
  const wake=()=>{box.classList.remove('is-idle');clearTimeout(idle);idle=setTimeout(()=>{if(!video.paused)box.classList.add('is-idle');},2000);};
  const key=event=>{wake();if(event.key==='Escape')close();if(event.key===' '&&document.activeElement?.tagName!=='BUTTON'){event.preventDefault();if(video.paused)video.play();else video.pause();}};
  // 휴대폰 뒤로 가기는 앱을 나가지 않고 상영만 닫는다.
  let pushed=false;try{history.pushState({sxScreening:true},'');pushed=true;}catch{}
  const onPop=()=>{pushed=false;close();};
  let closed=false;
  function close(){if(closed)return;closed=true;video.pause();clearTimeout(idle);box.classList.remove('is-on');setTimeout(()=>{box.remove();retone();},reduced()?0:420);removeEventListener('keydown',key);removeEventListener('popstate',onPop);if(pushed){pushed=false;if(history.state?.sxScreening)history.back();}opener?.focus?.();onClose?.();}
  addEventListener('keydown',key);addEventListener('popstate',onPop);
  box.querySelector('[data-close]').addEventListener('click',close);
  box.addEventListener('pointermove',wake);box.addEventListener('pointerdown',wake);wake();
  video.addEventListener('timeupdate',()=>{fill.style.setProperty('--p',String(video.currentTime/(video.duration||1)));putText(tc,fmtShort(video.currentTime));});
  video.addEventListener('ended',wake);
  video.addEventListener('click',()=>{if(video.paused)video.play();else video.pause();wake();});
  box.querySelector('[data-line]').addEventListener('pointerdown',event=>{const rect=event.currentTarget.getBoundingClientRect();video.currentTime=(event.clientX-rect.left)/rect.width*(video.duration||0);});
  // 닫기 단추가 아니라 창에 초점을 둬야 스페이스가 재생 · 멈춤이 된다.
  box.tabIndex=-1;box.focus();trapTab(box);
  return {close,box,video};
}

// 내 프로젝트 다시 열기(판 4): 위는 메일로 코드 받기(의뢰서에 적은 메일 → 여섯 자리 → 열림, 둘 이상이면 고르기 — 앱이 서버를 보고 켤 때만 보인다),
// 아래는 담당자에게 받은 초대코드(12-18 · 열두 자리)나 접수증 · 링크 붙여 넣기. 메일에는 방 열쇠를 넣지 않는다 — 메일 코드는 10분 동안 한 번만 쓴다.
const inviteForm=entryError=>`<div class="sx-invite" data-entry-invite>${entryError?`<div class="sx-invite-alert" role="alert"><strong>${esc(entryError.title)}</strong><p${entryError.plain?` data-plain="${esc(entryError.plain)}"`:''}>${prose(entryError.text)}</p></div>`:''}<form class="sx-invite-form sx-invite-mail" data-form="mail-open" data-entry-mail data-step="email" data-checking novalidate><label data-mail-step="email"><span class="sx-small">${esc(t('의뢰서에 적은 메일'))}</span><input name="email" type="email" maxlength="254" autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="name@company.com"></label><label data-mail-step="code" hidden><b class="sx-mail-to" data-mail-to></b><span class="sx-small">${esc(t('진행 중인 의뢰가 있으면 이 주소로 코드를 보냈어요. 메일의 여섯 자리를 넣어 주세요.'))}</span><input name="code" type="text" maxlength="7" autocomplete="one-time-code" inputmode="numeric"></label><div class="sx-mail-pick" data-mail-step="pick" hidden></div><input class="sx-hp" name="website" type="text" tabindex="-1" autocomplete="off" aria-hidden="true"><button type="submit" class="sx-go is-solid" data-mutate><span data-mail-go>${esc(t('코드 받기'))}</span>${arrow}</button><p class="sx-small" data-mail-help hidden>${prose(t('몇 분 안에 오지 않으면 스팸함을 보시고, 그래도 없으면 hello@synk.im으로 접수 번호를 보내 주세요.'))} <button type="button" class="sx-link" data-action="mail-again">${esc(t('다른 주소로 다시 받기'))}</button></p></form><button type="button" class="sx-door-link sx-small" data-door-link aria-expanded="${entryError?'true':'false'}" aria-controls="door-invite">${esc(t('초대코드로 열기'))}</button><form class="sx-invite-form" id="door-invite" data-form="invite" ${entryError?'':'hidden'}><label><span class="sx-small">${esc(t('담당자에게 받은 초대코드나 링크'))}</span><input name="invite" type="text" inputmode="url" maxlength="3000" required placeholder="${esc(t('예) K7M3-Q9X2-HT4P'))}" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"></label><button type="submit" class="sx-go" data-mutate><span>${esc(t('열기',null,'open'))}</span>${arrow}</button></form><button type="button" class="sx-small sx-link" data-action="retry">${esc(t('이 기기에서 다시 확인'))}</button></div>`;

// 접수를 쉬는 동안(운영 조각 3 · 2026-11-11, 서버 pulse-capacity.mjs): 「광고 의뢰하기」 자리에 안내가 선다 — 머리 한 줄,
// 그 아래 다시 여는 날과 담당자가 적은 안내. 열려 있거나 쓰던 의뢰서가 있으면(이어 쓰기는 쉬는 동안에도 된다) 아무것도 더하지 않는다.
// 담당자 글은 그 언어로 적은 것만 보인다(영어 화면에 한국어 글을 내지 않는다). 완성 광고 보기는 그대로이고, 1쪽 안내에는 작품 쪽으로 가는 줄을 하나 둔다.
// 대기까지 찬 동안(운영 조각 6-B · state 'full')도 같은 자리에 안내가 선다 — 머리 한 줄과 자리가 날 무렵(모르면 날짜 없이). 담당자 글은 없다.
const pausedNote=paused=>paused.state==='full'?'':String((locale()==='ko'?paused.note:paused.noteEn)||'').trim();
const pausedHead=paused=>paused.state==='full'?t('지금은 예약이 찼어요'):t('지금은 잠시 접수를 쉬어요');
const pausedWhen=paused=>paused.state==='full'?(paused.noticeDate&&aboutDay(paused.noticeDate)?t('{date}쯤 자리가 나요. 그때 이 화면에서 바로 시작하실 수 있어요.',{date:aboutDay(paused.noticeDate)}):t('자리가 나면 이 화면에서 바로 시작하실 수 있어요.')):paused.until?t('{date}부터 다시 받아요.',{date:day(paused.until)}):t('다시 열리면 이 화면에서 바로 시작하실 수 있어요.');
// 알림 명단(운영 조각 6-C): 대기까지 찼고 메일이 켜져 있으면(서버 notify) 메일 한 칸, 남긴 뒤에는 「알림을 걸어 두었어요」 한 줄.
const waitlistSlot=paused=>paused.state!=='full'||!paused.notify?'':paused.notified?`<p class="sx-small sx-wait-done" role="status">${esc(t('알림을 걸어 두었어요. 자리가 나면 {email} 주소로 한 번 보내 드려요.',{email:paused.notified}))}</p>`
  :`<form class="sx-wait" data-form="waitlist" novalidate><label><span class="sx-small">${esc(t('열리면 메일로 알려 드릴까요?'))}</span><input name="email" type="email" maxlength="254" autocomplete="email" autocapitalize="off" spellcheck="false" required></label><input class="sx-hp" name="website" type="text" tabindex="-1" autocomplete="off" aria-hidden="true"><button type="submit" class="sx-go" data-mutate><span>${esc(t('알려 주세요'))}</span>${arrow}</button><p class="sx-small sx-wait-note">${esc(t('자리가 나면 이 주소로 한 번만 보내 드리고, 그 뒤 주소는 지워요.'))}</p></form>`;
// 휴대폰 1쪽(두 줄 높이)은 칸 대신 둘째 줄을 끝 쪽 칸으로 내려가는 한 줄 단추로 바꾼다 — 1쪽에서 돌아서는 손님도 알림을 만나게(최종 검수). 넓은 화면에서는 숨는다.
const waitJump=paused=>paused.state==='full'&&paused.notify&&!paused.notified;
const pausedInner=(paused,works,door=false)=>{const note=pausedNote(paused),jump=waitJump(paused);return `<p class="sx-paused-head">${esc(pausedHead(paused))}</p><p class="sx-small${jump&&!door?' sx-paused-when':''}">${esc(pausedWhen(paused))}</p>${jump?`<button type="button" class="sx-go sx-wait-jump" data-entry="wait"><span>${esc(t('열리면 메일로 알려 드릴까요?'))}</span>${arrow}</button>`:''}${note?`<p class="sx-small sx-paused-note">${prose(note)}</p>`:''}${door?(paused.notified?waitlistSlot(paused):''):waitlistSlot(paused)}${works?`<button type="button" class="sx-go sx-paused-works" data-entry="works"><span>${esc(t('완성 광고 보기'))}</span>${arrow}</button>`:''}`;};
const pausedKey=paused=>!paused?'':paused.state==='full'?JSON.stringify(['full',paused.noticeDate||'',locale(),!!paused.notify,paused.notified||'']):JSON.stringify([paused.until||'',paused.note||'',paused.noteEn||'',locale()]);
// data-key: 처음부터 쉬는 채로 그려진 화면이 그 상태에서 시작하게(mountEntry) 그린 안내의 열쇠를 적어 둔다. tabindex: 단추가 사라질 때 초점을 받을 자리.
const pausedSlot=(paused,works=false,door=false)=>`<div class="sx-paused" data-paused${works?' data-paused-works':''}${door?' data-paused-door':''} data-in tabindex="-1" data-key="${esc(pausedKey(paused))}"${paused?'':' hidden'}>${paused?pausedInner(paused,works,door):''}</div>`;
// 화면 읽기에 한 번 알릴 말(머리 한 줄 + 다시 여는 날). 눈에 보이는 안내 칸 둘이 아니라 늘 있는 칸 하나(data-paused-say)가 읽는다.
// 이미 방이 있는 손님은 첫 화면을 보지 못해, 새 의뢰를 눌렀을 때의 알림(app.mjs openBackend)도 이 말을 쓴다.
export const pausedSay=paused=>`${pausedHead(paused)}. ${pausedWhen(paused)}`;
// 접수 상태를 이미 그려진 첫 화면에 옮긴다 — mountEntry의 update가 부른다(앱은 첫 화면을 그린 뒤에 접수 상태를 읽는다). state는 {resume,paused,key}이고
// 같은 안내는 다시 그리지 않는다(읽던 자리 · 초점을 지킨다). 쓰던 의뢰서가 있으면 쉬는 중이어도 단추(이어 쓰기)를 둔다.
// 단추와 안내는 같은 차례로 짝을 이룬다(1쪽 · 끝 쪽). 사라지는 쪽에 초점이 있었으면 그 자리에 새로 선 쪽으로 옮긴다(초점이 문서 처음으로 떨어지지 않게).
export function applyEntryIntake({starts,notes,slots,say=null},state){
  const shown=state.paused&&!state.resume?state.paused:null,key=pausedKey(shown);
  const active=typeof document==='undefined'?null:document.activeElement;
  const from=!active?-1:shown?starts.indexOf(active):slots.findIndex(slot=>slot===active||!!slot.contains?.(active));
  starts.forEach(button=>{button.hidden=!!shown;});
  notes.forEach(node=>{node.hidden=!!shown;});
  if(key===state.key)return;state.key=key;
  slots.forEach(node=>{node.innerHTML=shown?pausedInner(shown,node.hasAttribute('data-paused-works'),node.hasAttribute('data-paused-door')):'';node.hidden=!shown;});
  if(say)say.textContent=shown?pausedSay(shown):'';
  if(from>=0)(shown?slots[from]:starts[from])?.focus?.({preventScroll:true});
}

// 1쪽(2026-12-04 하늘 한 벌 — docs/디자인/PULSE고객앱_다시짓기_20261203/하늘_짓기.md): 하늘 무대 위 왼쪽에 제목, 그 아래 남긴 작품 「시스루」 한 편(누르면 본편),
// 오른쪽 남색 유리 판은 젤리 홈 두 칸이다. 「새 광고 맡기기」는 주소 칸 없이 「광고 의뢰하기」로 바로 의뢰서에 들어간다(제품 주소는 의뢰서 자료 단계에서 받는다, 12-05),
// 「내 광고 방」은 다시 여는 양식이다. 받은 링크 오류가 있으면 방 칸이 열린 채 그린다. 문서 차례는 제목 → 유리 판 → 예시라 휴대폰은 그 차례로 쌓인다.
// 값은 여기 두지 않는다(11-05 결정). 약속 셋은 지금 사실인 것만 — 글 콘티 뒤 결제, 장면 확정 전 전액 환불, 보내 주신 파일 그대로 합성. 11-24 문 판과 복도는 걷었다.
const doorAsk=resume=>resume?t('쓰던 의뢰서가 있어요'):'';
// 1쪽 출연진(12-15 2팀 + 솔로 2인 체제): ① 버추얼 아이돌 두 팀(RIVET · NOCTIN)을 나란히, 그 아래 전속 솔로 모델 두 명(노아 · 시우)의 가로 카드,
// ② 오리지널 캐릭터 6종의 스튜디오 정본 그림, ③ 브랜드 맞춤 전속 제작 카드(누르면 맞춤 전속 제작을 고른 채 의뢰서가 열린다).
// 해체한 OPALIN · SWELL과 퇴역한 여섯 명, 대표 기반 모델 M03은 여기 서지 않는다. 접어 두는 칸이 없어 「더보기」 단추도 없다.
const DOOR_CUSTOM_VIRTUAL=k('우리 브랜드 전용 AI 모델과 가게 마스코트를 새로 제작해 내 광고 방에 보관하고 다음 편에도 이어 써요.');
const DOOR_CUSTOM_REAL=k('우리 브랜드 전용 AI 모델, 가게 마스코트, 대표나 직원 디지털 모델까지 새로 제작해 내 광고 방에 보관하고 다음 편에도 이어 써요.');
// 브랜드 맞춤 전속 제작은 제 칸이 따로 말하니 요약 한 줄에는 넣지 않는다(12-15, 스위치와 상관없이 같은 글이다).
const DOOR_SUM=[k('버추얼 아이돌 2팀과 전속 솔로 모델 2인, 오리지널 캐릭터 6종 가운데 골라요.'),k('다음 편도 같은 모델로 이어 가요.')];
// 1쪽 예시는 남긴 작품 가운데 「시스루」 한 편이다(11-26 결정: 내린 작품은 어디에도 보이지 않는다). 누르면 2쪽과 같은 상영 창이 열린다.
const DOOR_FILM=filmOf('opalin-seethrough');
const PLAY_MARK='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6.5 4.2v11.6L16 10z" fill="currentColor"/></svg>';
const DOOR_CHECKS=[k('글 콘티를 먼저 보고 결제해요'),k('장면을 확정하기 전에 그만두시면 전액 돌려드려요'),k('제품과 로고는 보내 주신 파일 그대로 합성해요')];
const playTag=film=>`<span class="sx-play-tag">${PLAY_MARK}<span class="sx-play-word">${esc(t('영상 보기'))}</span><span class="sx-play-time">${esc(t(film.full.duration))}</span></span>`;
const clipVideo=(clip,small='')=>`<video data-clip="${esc(clip)}"${small?` data-clip-s="${esc(small)}"`:''} muted playsinline loop preload="none" tabindex="-1" aria-hidden="true"></video>`;
// 재생 표시(▶ 길이)는 흰 룩북에서는 그림 아래 이름 줄의 끝에, 하늘 겉에서는 그림 위 알약으로 선다 — 흰 딱지가 어두운 장면과 얼굴을 가렸다(12-15).
const workCard=sky=>([id,image,width,height,clip,small=''])=>{const film=filmOf(id),tag=playTag(film);return `<li class="is-${id}" data-in><button type="button" class="sx-work" data-work="${esc(id)}"><span class="sx-work-shot"><img data-src="${esc(image||film.poster)}" alt="" width="${width}" height="${height}" decoding="async">${clipVideo(clip,small)}${sky?tag:''}</span><span class="sx-work-name"><b>${esc(filmTitle(film))}</b> <span class="sx-small">${esc(filmNote(film))}</span>${sky?'':` ${tag}`}</span></button></li>`;};
// 1쪽 예시의 도는 장면(12-15): 「시스루」에서 고른 여섯 컷을 상영 면 모양(5:4)으로 이은 12초다. 컷마다 인물 자리를 잡아 잘라 얼굴이 잘리지 않는다(굽기.cjs app --clip, 컷 목록은 작품.json). 첫 프레임이 그대로 그림이고, 휴대폰은 작은 판(-s)을 받는다.
const DOOR_CLIP=`${A}film-opalin-seethrough`;
const doorPoster=sky=>sky?`<img src="${esc(DOOR_FILM.poster)}" alt="" width="1280" height="720" decoding="async">`:`<img src="${DOOR_CLIP}.webp" alt="" width="1280" height="1024" decoding="async">`;
const doorFilm=sky=>!DOOR_FILM?'':sky?`<figure class="sx-door-film" data-in><button type="button" class="sx-door-play" data-work="${esc(DOOR_FILM.id)}" aria-describedby="door-film-note">${doorPoster(true)}${playTag(DOOR_FILM)}</button><figcaption class="sx-small" id="door-film-note">${prose(t('저희가 만든 AI 아이돌 뮤직비디오 「시스루」예요. 이런 표정과 연기 연출을 광고에도 그대로 담아요.'))}</figcaption></figure>`
  :`<figure class="sx-door-film"><button type="button" class="sx-door-play" data-work="${esc(DOOR_FILM.id)}" aria-describedby="door-film-note"><span class="sx-door-shot">${doorPoster(false)}${clipVideo(`${DOOR_CLIP}.mp4`,`${DOOR_CLIP}-s.mp4`)}</span><span class="sx-door-name" data-in><b>${esc(filmTitle(DOOR_FILM))}</b> <span class="sx-small">${esc(filmNote(DOOR_FILM))}</span> ${playTag(DOOR_FILM)}</span></button><figcaption class="sx-small" id="door-film-note" data-in>${esc(t('이런 표정과 연기 연출을 광고에도 그대로 담아요.'))}</figcaption></figure>`;
const CHECK_MARK='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const TEAM_LOGOS={RIVET:{src:'./assets/casting/logo-rivet.svg',w:640,h:129},NOCTIN:{src:'./assets/casting/logo-noctin.svg',w:545,h:164}};
const TEAM_KINDS={RIVET:k('버추얼 걸그룹'),NOCTIN:k('버추얼 보이그룹')};
const doorTeamLogo=team=>{const logo=TEAM_LOGOS[team.id];return logo?`<p class="sx-door-team-name is-branded"><img class="sx-team-logo is-${team.id.toLowerCase()}" data-src="${logo.src}" alt="" width="${logo.w}" height="${logo.h}" decoding="async"><span>${esc(team.name)}</span></p>`:`<p class="sx-door-team-name">${esc(team.name)}</p>`;};
// 팀 이름 줄의 「필름 보기」(12-15): 유튜브로 나가지 않고 「완성 작품」과 같은 상영 창이 열린다. 목록에 그 팀 영상이 없으면 단추도 없다.
const doorTeamTeaser=team=>{const film=FINISHED_FILMS.find(item=>item.cast===team.name);return film?`<button type="button" class="sx-team-teaser" data-work="${esc(film.id)}" aria-label="${esc(t('필름 보기: {film}',{film:filmTitle(film)}))}">${PLAY_MARK}${esc(t('필름 보기'))}</button>`:'';};
// 흰 룩북의 출연진(12-15): 같은 크기 얼굴을 늘어놓지 않고, 고른 한 사람이 제품을 든 장면으로 큰 무대에 서고 나머지는 작은 줄에서 고른다. 의뢰 단추는 무대에 하나이고 그 모델을 고른 채로 의뢰서가 열린다.
// 무대 사진은 의뢰서와 같은 모델 장면(폭 960, 화소비가 높은 화면은 1600)이고, 캐릭터는 스튜디오 화보를 세로로 오린 그림이다. 하늘 겉은 그림과 이름만 둔다.
const CAST_FIRST=IDOL_TEAMS[0].members[0];
const CAST_SCENE_SIZES='(max-width:820px) 100vw, (max-aspect-ratio:1/1) 100vw, 42vw';
const castScene=m=>m.character?`${A}cast-${m.id.toLowerCase()}.webp`:`${A}model-scene-${m.id.toLowerCase()}.webp`;
const castFitWord=kind=>({food:t('식품',null,'fit'),beauty:t('뷰티',null,'fit'),fashion:t('패션',null,'fit'),living:t('생활용품',null,'fit'),app:t('앱',null,'fit'),place:t('매장',null,'fit'),brand:t('브랜드',null,'fit')})[kind]||'';
const castFit=id=>{const list=(reqData.MODEL_LINES?.[id]?.fits||[]).map(castFitWord).filter(Boolean).slice(0,2);return list.length?t('{list} 광고에 잘 맞아요.',{list:locale()==='en'&&typeof Intl.ListFormat==='function'?new Intl.ListFormat('en').format(list):list.join(', ')}):'';};
const castTeam=id=>IDOL_TEAMS.find(team=>team.members.includes(id));
const castKind=m=>{const team=castTeam(m.id);return team?`${team.name} ${t(TEAM_KINDS[team.id])}`:m.character?t('오리지널 캐릭터',null,'one'):t('전속 솔로 모델',null,'one');};
const castGo=m=>m.character?t('이 캐릭터로 의뢰하기'):t('이 모델로 의뢰하기');
const castShot=(m,wait='data-')=>{const src=castScene(m),set=sceneSet(src);return `<img ${wait}src="${esc(src)}"${set?` ${wait}srcset="${esc(set)}" sizes="${CAST_SCENE_SIZES}"`:''} alt="${esc(t(m.line))}" width="${m.character?1080:960}" height="${m.character?1440:1280}" decoding="async">`;};
const castSay=m=>`<p class="sx-cast-now-name"><b>${esc(t(m.name,null,'model'))}</b> <span>${esc(castKind(m))}</span></p><p class="sx-cast-now-fit">${esc(castFit(m.id))}</p>`;
// 문서 차례는 무대 사진 → 얼굴 → 이름과 의뢰 단추다. 휴대폰에서 보이는 차례와 같고, 글쇠로도 얼굴을 고른 다음이 의뢰 단추다.
const castNow=m=>`<div class="sx-cast-now-shot" data-cast-now="${esc(m.id)}">${castShot(m)}</div>`;
const castAsk=(m,off)=>`<div class="sx-cast-now-text"><div data-cast-say aria-live="polite">${castSay(m)}</div><button type="button" class="sx-go is-solid sx-cast-now-go" data-cast-go${off?' hidden':''}><span data-cast-go-label>${esc(castGo(m))}</span>${arrow}</button></div>`;
const castItem=(m,image,pick)=>{const name=esc(t(m.name,null,'model'));return pick?`<li><button type="button" class="sx-cast-pick" data-cast="${esc(m.id)}" aria-pressed="${m.id===CAST_FIRST}"><span class="sx-cast-face">${image}</span><span>${name}</span></button></li>`:`<li>${image}<span>${name}</span></li>`;};
// 출연진은 2쪽이라 얼굴도 다른 쪽 그림처럼 첫 화면이 다 열린 뒤에 붙인다(data-src, 아래 hydrate).
const doorFace=pick=>m=>castItem(m,`<img data-src="${esc(m.image)}" alt="" width="540" height="720" loading="lazy" decoding="async">`,pick);
const doorTeam=pick=>team=>`<div class="sx-door-team" role="group" aria-label="${esc(team.name)}"><div class="sx-door-team-head">${doorTeamLogo(team)}${TEAM_KINDS[team.id]?`<span class="sx-door-team-kind">${esc(t(TEAM_KINDS[team.id]))}</span>`:''}${doorTeamTeaser(team)}</div><ol>${team.members.map(modelCard).filter(Boolean).map(doorFace(pick)).join('')}</ol></div>`;
// 전속 솔로 모델은 팀 칸 아래 한 줄에 두 장의 가로 카드로 선다(사진 왼쪽, 이름 오른쪽). 사진은 팀 얼굴과 같은 정본(4:5)이며, alt에 외형 · 무드 한 줄을 넣는다(고르는 단추 안에서는 이름만 읽히게 비운다. 설명은 무대 사진이 맡는다).
const soloAlt=m=>t(reqData.MODEL_LINES?.[m.id]?.line||m.description||'');
const doorSolo=pick=>m=>castItem(m,`<img data-src="${esc(m.image)}" alt="${pick?'':esc(soloAlt(m))}" width="540" height="720" loading="lazy" decoding="async">`,pick);
const doorChar=pick=>m=>castItem(m,`<img class="is-char-img" data-src="${esc(m.image)}" alt="" width="1400" height="788" loading="lazy" decoding="async">`,pick);
// 12-15 출연진은 1쪽 판 안이 아니라 제 쪽(2쪽 is-cast)에 선다. 머리 글이 쪽 제목이고 요약 한 줄이 그 아래에 선다.
const doorCast=({customPaused=false,custom=false,real=false,pick=''}={})=>`<div class="sx-door-cast" role="group" aria-labelledby="door-cast-head"><header class="sx-cast-head"><h2 class="sx-display sx-door-cast-head" id="door-cast-head" data-in>${esc(t('광고에 나올 출연진'))}</h2><p class="sx-lead sx-door-cast-sum" data-in>${DOOR_SUM.map(text=>`<span>${esc(t(text))}</span>`).join(' ')}</p></header>${pick?`
          ${castNow(modelCard(CAST_FIRST))}
          <p class="sx-cast-hint">${esc(t('마음에 드는 모델을 누르면 크게 보여 드려요.'))}</p>
          <div class="sx-cast-line">`:''}
          <div class="sx-door-idols"><div class="sx-door-axis"><p class="sx-door-axis-label"><b>${esc(t('버추얼 아이돌'))}</b><span>${esc(t('대표 여자 1팀 RIVET, 남자 1팀 NOCTIN'))}</span></p></div>
            <div class="sx-door-team-grid">${IDOL_TEAMS.map(doorTeam(pick)).join('')}</div></div>
          <div class="sx-door-solos" role="group" aria-labelledby="door-solos-head"><p class="sx-door-axis-label" id="door-solos-head"><b>${esc(t('전속 솔로 모델'))}</b><span>${esc(t('광고에 바로 투입하는 2인'))}</span></p><ol>${ACTIVE_SOLO_MODELS.map(doorSolo(pick)).join('')}</ol></div>
          <div class="sx-door-chars"><p class="sx-door-axis-label"><b>${esc(t('오리지널 캐릭터 6종'))}</b></p><ol>${ORIGINAL_CHARACTERS.map(doorChar(pick)).join('')}</ol></div>${pick?`</div>
          ${castAsk(modelCard(CAST_FIRST),pick==='off')}`:''}
          <div class="sx-door-custom" data-door-custom${custom?'':' hidden'}><span class="sx-door-custom-badge">${esc(t('전속 제작'))}</span><p class="sx-door-custom-title">${esc(t('브랜드 맞춤 전속 제작'))}</p><p class="sx-door-custom-text" data-door-custom-text>${esc(t(real?DOOR_CUSTOM_REAL:DOOR_CUSTOM_VIRTUAL))}</p><button type="button" class="sx-door-custom-go" data-entry="start-custom"${!custom||customPaused?' hidden':''}><span>${esc(t('맞춤 전속 제작으로 의뢰하기'))}</span>${arrow}</button></div></div>`;
// 1쪽 제목은 앞 줄을 가늘게, 뒤 줄을 굵게 둔다(흰 룩북). 하늘 겉은 한 굵기다.
// 12-16 흰 룩북은 「상세페이지 주소만 넣으면 / 15초 광고 초안이 나와요」다(하늘 겉은 옛 제목 그대로).
const doorHero=sky=>`<div class="sx-door-hero"><p class="sx-kicker" data-door-kicker data-in>${esc(t(sky?k('SYNK PULSE, AI 광고 제작'):k('AI 광고 제작')))}</p><h1 class="sx-door-title" data-door-title>${sky?`<span>${esc(t('사진 한 장 보내면'))}</span> <b>${esc(t('광고가 돼요'))}</b>`:`<span>${esc(t(DOOR_TITLE[0]))}</span> <b>${esc(t(DOOR_TITLE[1]))}</b>`}</h1><p class="sx-door-sub" data-in>${sky?esc(t('모델과 목소리, 음악까지 저희가 맡아요.')):esc(t(DOOR_SUB))}</p></div>`;
// 새 광고 칸(의뢰 단추 · 약속 세 줄 · 권리 안내)과 내 광고 방 칸(메일로 열기 · 링크로 열기). 두 겉이 같은 알맹이를 쓴다.
const doorNew=({start,paused,resume,hasTrust})=>`
        <form class="sx-door-form" data-entry-start novalidate><p class="sx-door-ask" data-door-ask data-start-note${paused?' hidden':''}>${esc(doorAsk(resume))}</p><button type="submit" class="sx-go is-solid sx-door-start" data-entry="start"${paused?' hidden':''}><span data-start-label>${esc(start)}</span>${arrow}</button>${pausedSlot(paused,false,true)}</form>
        <ul class="sx-door-checks">${DOOR_CHECKS.map(text=>`<li>${CHECK_MARK}<span>${esc(t(text))}</span></li>`).join('')}</ul>${hasTrust?`\n        <button type="button" class="sx-door-link sx-small sx-trust-open" data-trust-open aria-haspopup="dialog">${esc(t('권리와 안전 안내 보기'))}</button>`:''}`;
const doorRoom=entryError=>`<p class="sx-body sx-door-lead" data-door-lead>${esc(t('의뢰서에 적은 메일만 넣으면 열려요. 가입도 비밀번호도 없어요.'))}</p>
        ${inviteForm(entryError)}`;
// 12-16 흰 룩북의 새 광고 칸: 상세페이지 주소 한 줄과 「초안 만들기」. 적은 주소는 의뢰서가 묻는 화면을 건너 바로 읽는다(request-draft.mjs backend.startUrl).
// 쓰던 의뢰서가 있거나 접수를 쉬는 동안은 주소 칸과 「주소가 없나요?」를 숨기고 단추만(이어 쓰기) 또는 안내만 선다. 단추 · 안내 짝(data-entry="start" · data-paused)은 1쪽이 먼저다.
const doorStart=resume=>resume?t('쓰던 의뢰서 이어 쓰기'):t('초안 만들기');
const doorUrl=({paused,resume,hasTrust})=>{const off=!!paused||!!resume;return `
        <form class="sx-door-form" data-entry-start novalidate><p class="sx-door-ask" data-door-ask data-start-note${paused?' hidden':''}>${esc(doorAsk(resume))}</p><div class="sx-door-url" data-door-url${off?' hidden':''}><label class="sx-door-url-label" for="door-url">${esc(t('상세페이지 주소'))}</label><input id="door-url" type="url" inputmode="url" autocomplete="url" placeholder="https://" maxlength="1000" aria-describedby="door-url-hint door-url-err"><p class="sx-door-url-hint" id="door-url-hint">${esc(t(DOOR_URL_HINT))}</p><p class="sx-door-url-err" id="door-url-err" data-door-url-err role="alert" hidden></p></div><button type="submit" class="sx-go is-solid sx-door-start" data-entry="start"${paused?' hidden':''}><span data-door-start-label>${esc(doorStart(resume))}</span>${arrow}</button>${pausedSlot(paused,false,true)}<button type="button" class="sx-door-link sx-small sx-door-nourl" data-entry="start-nourl"${off?' hidden':''}>${esc(t(DOOR_NO_URL))}</button></form>
        <ul class="sx-door-checks">${DOOR_CHECKS.map(text=>`<li>${CHECK_MARK}<span>${esc(t(text))}</span></li>`).join('')}</ul>${hasTrust?`\n        <button type="button" class="sx-door-link sx-small sx-trust-open" data-trust-open aria-haspopup="dialog">${esc(t('권리와 안전 안내 보기'))}</button>`:''}`;};
// 1쪽 오른쪽 검은 면(12-16): 주소 하나로 차는 초안의 예시. 컷 그림 넷이 글 콘티 줄과 함께 천천히 바뀌고(1쪽에 있는 동안만, 움직임 줄이기면 멈춤),
// 칸 이름과 값은 의뢰서 초안과 같은 말이다. 그림 위에는 글을 얹지 않는다. 첫 그림만 바로 받고 나머지는 보이는 그림이 온 뒤에 한 장씩 부른다(mountShots).
const draftRow=(label,value,cls='')=>`<div class="sx-draft-row${cls}"><dt>${esc(label)}</dt><dd>${value}</dd></div>`;
const doorDraft=()=>`<figure class="sx-door-draft" aria-labelledby="door-draft-cap">
      <ol class="sx-draft-steps" data-in>${DOOR_STEPS.map((text,i)=>`<li><span class="sx-draft-no">${pad(i+1)}</span><span>${esc(t(text))}</span></li>`).join('')}</ol>
      <div class="sx-draft-body"><div class="sx-draft-shot" data-draft-shot>${CHECK_CUTS.map((cut,i)=>`<img ${i?'data-':''}src="${A}check-ondo-${cut}.webp" alt="" width="540" height="960" decoding="async"${i?'':' class="is-on"'}>`).join('')}</div>
      <dl class="sx-draft-spec" data-in>${draftRow(t('제품',null,'part'),esc(t(DOOR_PRODUCT)))}${draftRow(t('모델',null,'part'),`RIVET ${esc(t('카린',null,'model'))}`)}${draftRow(t('장면',null,'part'),`<span class="sx-draft-at" data-draft-at>${CHECK_WORD.rows[0][0]}</span> <span data-draft-scene>${esc(t(CHECK_WORD.rows[0][1]))}</span>`,' is-scene')}${draftRow(t('한마디',null,'part'),`<span class="sx-draft-line">${esc(t(CHECK_WORD.one))}</span>`,' is-line')}${draftRow(t('길이',null,'part'),esc(t('15초')))}${draftRow(t('소리',null,'part'),esc(t('따뜻한 연주')))}${draftRow(t('끝 화면',null,'part'),esc(t('로고와 제품')))}</dl></div>
      <figcaption class="sx-small" id="door-draft-cap">${esc(t(CHECK_EXAMPLE))}</figcaption></figure>`;
// 2쪽 「맡길 수 있는 일」 줄(번호는 CSS 셈 — 전속 제작 줄이 숨으면 번호도 건너뛰지 않는다). 전속 제작 줄은 공개 스위치(personaRequest)가 켜졌을 때만 선다(applyCustom).
const svcRow=([title,text],act='',{attrs='',textAttrs='',extra=''}={})=>`<li class="sx-svc-row" data-in${attrs}><div class="sx-svc-text"><h3>${esc(t(title))}</h3><p class="sx-body"${textAttrs}>${esc(t(text))}</p>${extra}</div>${act}</li>`;
// 값은 이 쪽에도 두지 않는다. 값은 의뢰서의 길이와 구성 칸, 보내기 전 확인에만 있다(11-05 결정).
const SVC_FACES=[...IDOL_TEAMS.flatMap(team=>team.members),...ACTIVE_SOLO_MODELS.map(m=>m?.id)];
const services=({paused,custom,customPaused,real,resume})=>`<header class="sx-side"><h2 class="sx-display" data-in>${esc(t(SERVICES[0]))}</h2><p class="sx-lead" data-in>${esc(t(SERVICES[1]))}</p></header>
    <ol class="sx-svc">${svcRow(SVC_FILM,`<button type="button" class="sx-svc-go" data-entry="start-svc"${paused?' hidden':''}><span data-door-start-label>${esc(doorStart(resume))}</span>${arrow}</button>`)}${svcRow([SVC_CUSTOM[0],real&&custom?DOOR_CUSTOM_REAL:SVC_CUSTOM[1]],`<button type="button" class="sx-svc-go" data-entry="start-custom"${!custom||customPaused?' hidden':''}><span>${esc(t('맞춤 전속 제작으로 의뢰하기'))}</span>${arrow}</button>`,{attrs:` data-door-custom${custom?'':' hidden'}`,textAttrs:` data-door-custom-text="svc"`})}${svcRow(SVC_MARKET)}${svcRow([SVC_FIT[0],SVC_FIT[1]],`<a class="sx-svc-go" href="${FIT_URL}" target="_blank" rel="noopener noreferrer"><span>${esc(t(SVC_FIT[2]))}</span> <span aria-hidden="true">↗</span><span class="sr"> ${esc(t('(새 탭)'))}</span></a>`)}</ol>
    <div class="sx-svc-cast" data-in><p class="sx-small">${esc(t(SVC_CAST))}</p><ol class="sx-svc-faces" aria-hidden="true">${SVC_FACES.map(modelCard).filter(Boolean).map(m=>`<li><img data-src="${esc(m.image)}" alt="" width="540" height="720" loading="lazy" decoding="async"></li>`).join('')}</ol>${castingLink()}</div>`;
// 흰 룩북은 「새 광고 맡기기」 탭을 두지 않는다 — 바로 아래 「광고 의뢰하기」와 같은 말이었고, 「내 광고 방」은 머리 줄에 늘 서 있다. 머리 줄을 누르면 이 자리가 내 광고 방으로 바뀌고 「새 광고 맡기기」로 돌아온다.
const doorBook=({entryError,...rest})=>`<div class="sx-door" data-door>
      <div class="sx-door-panel" id="door-new" data-door-panel="new"${entryError?' hidden':''}>${doorUrl(rest)}</div>
      <div class="sx-door-panel" id="door-room" role="group" aria-labelledby="door-room-head" data-door-panel="room"${entryError?'':' hidden'}><div class="sx-door-room-head"><h2 class="sx-door-room-title" id="door-room-head">${esc(t('내 광고 방'))}</h2><button type="button" class="sx-small sx-door-back" data-door-back>${esc(t('새 광고 맡기기'))}</button></div>${doorRoom(entryError)}</div><p class="sr" role="status" data-door-say></p></div>`;
// 세 번 확인의 첫 판: 흰 룩북은 방향 두 안(12-16), 하늘 겉은 옛 모델 사진 넷이 돈다.
const paneCast=()=>`<div class="sx-pane sx-pane-cast is-on">${CHECK_CAST.map(modelCard).filter(Boolean).map(m=>`<figure><img data-src="${A}model-scene-${m.id.toLowerCase()}.webp" data-srcset="${sceneSet(`${A}model-scene-${m.id.toLowerCase()}.webp`)}" sizes="${HOME_SCENE_SIZES}" data-cap alt="" loading="lazy" decoding="async" width="960" height="1285"><figcaption><b>${esc(t(m.name,null,'model'))}</b> ${esc(t(m.line))}</figcaption></figure>`).join('')}</div>`;
const paneDirs=()=>`<div class="sx-pane sx-pane-dirs is-on"><p class="sx-small sx-pane-tag">${esc(t(CHECK_EXAMPLE))}</p>${CHECK_DIRS.map(([cut,title,text],i)=>`<figure><img data-src="${A}check-ondo-${cut}.webp" alt="" loading="lazy" decoding="async" width="540" height="960"><figcaption><span class="sx-pane-at">${esc(t(DIR_TAGS[i]))}</span><b>${esc(t(title))}</b><span>${esc(t(text))}</span></figcaption></figure>`).join('')}</div>`;
const shotPair=()=>`<div class="sx-shots" data-in><figure><img data-src="${A}how-ondo-pack.webp" alt="" width="600" height="800" decoding="async"><figcaption>${esc(t('보내신 사진'))}</figcaption></figure><figure><img data-src="${A}how-ondo-scene.webp" alt="" width="960" height="1200" decoding="async"><figcaption>${esc(t('그 사진으로 만든 장면 이미지'))}</figcaption></figure><p class="sx-small">${esc(t(CHECK_EXAMPLE))}</p></div>`;
// 「AI 모델」과 「SYNK PULSE」가 줄 끝에서 갈라지지 않게 붙임 빈칸을 쓴다.
const glue=html=>html.replaceAll('AI ','AI\u00a0').replaceAll('SYNK PULSE','SYNK\u00a0PULSE');
// 이력 줄은 작품 이름(「…」, 영어는 “…”)만 또렷하게 세운다.
const credit=line=>t(line).split(/(「[^」]+」|“[^”]+”)/).map((part,i)=>i%2?`<b>${prose(part)}</b>`:prose(part)).join('');
const pages=({start,demoHref,paused=null,customPaused=false,resume=false,entryError=null,real=false,custom=false,hasTrust=true,look='book'})=>{const sky=look==='sky',paper=sky?'sky':'paper',ink=sky?'sky':'ink';return [
  // 흰 룩북의 문서 차례는 제목 → 주소 칸 → 초안 예시다(12-16). 휴대폰이 이 차례로 쌓여 제목과 주소 칸이 첫 화면에 함께 선다. 하늘 겉은 제목 → 유리 판 → 예시 그대로다.
  {layer:paper,cls:'is-door',html:!sky?`${doorHero(false)}
    ${doorBook({start,paused,resume,hasTrust,entryError})}
    ${doorDraft()}`:`${doorHero(true)}
    <div class="sx-door" data-door><div class="sx-door-tabs" role="tablist" aria-label="${esc(t('바로 가기'))}" data-door-tabs data-on="${entryError?'room':'new'}"><button type="button" role="tab" id="door-tab-new" aria-controls="door-new" aria-selected="${entryError?'false':'true'}" tabindex="${entryError?'-1':'0'}" data-door-tab="new">${esc(t('새 광고 맡기기'))}</button><button type="button" role="tab" id="door-tab-room" aria-controls="door-room" aria-selected="${entryError?'true':'false'}" tabindex="${entryError?'0':'-1'}" data-door-tab="room">${esc(t('내 광고 방'))}</button></div>
      <div class="sx-door-panel" id="door-new" role="tabpanel" aria-labelledby="door-tab-new" data-door-panel="new"${entryError?' hidden':''}>${doorNew({start,paused,resume,hasTrust})}</div>
      <div class="sx-door-panel" id="door-room" role="tabpanel" aria-labelledby="door-tab-room" data-door-panel="room"${entryError?'':' hidden'}>${doorRoom(entryError)}</div><p class="sr" role="status" data-door-say></p></div>
    ${doorFilm(true)}`},
  // 2쪽: 흰 룩북은 「맡길 수 있는 일」(12-16), 하늘 겉은 출연진 그대로다.
  sky?{layer:paper,cls:'is-cast',html:doorCast({customPaused,custom,real:!!(custom&&real),pick:''})}:{layer:paper,cls:'is-services',html:services({paused,custom,customPaused,real:!!real,resume})},
  {layer:ink,cls:'is-works',html:`<header class="sx-side"><h2 class="sx-display" data-in>${esc(t('완성 작품'))}</h2><p class="sx-lead" data-in>${esc(t('공모전 수상작과 저희 버추얼 아이돌의 최근 영상이에요. 누르면 소리와 함께 크게 볼 수 있어요.'))}</p>${sky?'':`<p class="sx-works-act" data-in><button type="button" class="sx-go is-solid" data-entry="start-works"${paused?' hidden':''}><span data-start-label>${esc(start)}</span>${arrow}</button></p>`}</header>
    <ol class="sx-works">${WORKS.map(workCard(sky)).join('')}</ol>`},
  {layer:paper,cls:'is-check',html:`<div class="sx-side"><h2 class="sx-display" data-in>${esc(t('영상 전에 세 번 확인해요'))}</h2><p class="sx-lead" data-in>${esc(t(CHECK_LEAD))}</p>
      <ol class="sx-check-list" data-in>${CHECK_THREE.map((text,i)=>`<li><button type="button" data-check="${i}"><span class="sx-check-no">${i+1}/3</span><span>${esc(t(text))}</span></button></li>`).join('')}</ol>
      <p class="sx-small" data-in>${esc(t('장면 이미지는 그 컷의 첫 화면이라 움직이는 동안 작은 부분은 달라질 수 있고, 제품과 로고, 글자는 합성이라 달라지지 않아요.'))}</p></div>
    <div class="sx-check-stage sx-glass" aria-hidden="true">
      ${sky?paneCast():paneDirs()}
      <div class="sx-pane sx-pane-word"><p class="sx-small sx-pane-tag">${esc(t(CHECK_EXAMPLE))}</p><p class="sx-pane-one">${esc(t(CHECK_WORD.one))}</p><ol>${CHECK_WORD.rows.map(([at,text])=>`<li><span class="sx-pane-at">${at}</span><span>${esc(t(text))}</span></li>`).join('')}</ol></div>
      <div class="sx-pane sx-pane-cuts"><p class="sx-small sx-pane-tag">${esc(t(CHECK_EXAMPLE))}</p>${CHECK_CUTS.map((cut,i)=>`<figure><img data-src="${A}check-ondo-${cut}.webp" alt="" loading="lazy" decoding="async" width="540" height="960"><figcaption class="sx-pane-at">${CHECK_WORD.rows[i][0]}</figcaption></figure>`).join('')}</div>
    </div>`},
  // 12-15 「장면 이미지 → 완성된 영상」 한 쌍은 RIVET 카린의 한 컷이다: 영상을 굽기 전에 만든 장면 이미지(정지 R02)와 그 그림이 움직인 받은 판(R02) 그대로라 첫 프레임이 그림과 같다.
  {layer:paper,cls:'is-promise',html:`<div class="sx-side"><h2 class="sx-display" data-in>${esc(t('이렇게 만들어요'))}</h2>
      <div class="sx-pair" data-in><figure><img data-src="${A}how-still-rivet.webp" alt="" width="720" height="900" decoding="async"><figcaption>${esc(t('장면 이미지'))}</figcaption></figure><figure data-pair><img data-src="${A}how-still-rivet.webp" alt="" width="720" height="900" decoding="async"><video data-clip="${A}how-film-rivet.mp4" muted playsinline loop preload="none" tabindex="-1" aria-hidden="true"></video><figcaption>${esc(t('완성된 영상'))}</figcaption></figure></div></div>
    <ul class="sx-rows sx-glass">${INTRO_PROMISES.map(([title,text,link])=>`<li data-in><h3>${esc(t(title))}</h3><p class="sx-body">${esc(t(text))}${link?` ${link()}`:''}</p></li>`).join('')}</ul>`},
  // 6쪽 왼쪽 아래: 보내 주신 제품 사진 한 장(작게)과 그 사진으로 만든 장면 이미지(크게). 1쪽 「사진 한 장 보내면 광고가 돼요」를 눈으로 보이는 자리다(흰 룩북만).
  {layer:paper,cls:'is-stages',html:`<div class="sx-side"><h2 class="sx-display" data-in>${esc(t('맡기면 이렇게 진행돼요'))}</h2><p class="sx-lead" data-in>${esc(t('맡기신 뒤에는 한 방에서 시안을 보고 의견을 남기고, 완성본까지 받아요.'))}</p>${demoOn()?`<a class="sx-pill" href="${esc(demoHref)}" data-entry-demo data-in>${DEMO_LABEL.after}</a>`:''}${sky?'':shotPair()}</div>
    <ol class="sx-rows is-steps sx-glass">${STAGES.map(([title,text],i)=>`<li data-in><span class="sx-step-no" aria-hidden="true">${i+1}</span><h3>${esc(t(title))}</h3><p class="sx-body">${esc(t(text))}</p></li>`).join('')}</ol>`},
  {layer:ink,cls:'is-maker',html:`<div class="sx-side sx-maker"><p class="sx-kicker" data-in>${esc(t('만드는 사람'))}</p><h2 class="sx-display" data-in>${glue(esc(t('현장 10년의 눈으로 AI 모델의 연기를 연출해요')))}</h2><p class="sx-lead" data-in>${glue(esc(t('AI 광고가 어색해지는 곳은 대개 표정과 호흡, 말이 끝나는 타이밍이에요. SYNK PULSE는 엔터테인먼트와 제작사에서 10년 일한 대표 유호가 연출해요.')))}</p><ul class="sx-maker-credits">${MAKER_CREDITS.map(line=>`<li class="sx-small" data-in>${credit(line)}</li>`).join('')}</ul></div>
    <figure class="sx-maker-shot" data-in><img data-src="${esc(MAKER_STILL.src)}" alt="" width="720" height="1280" decoding="async"><figcaption>${prose(t(MAKER_STILL.cap))}</figcaption></figure>`},
  {layer:sky?'end':'ink',cls:'is-end',html:`<div class="sx-end"><p class="sx-display">${lines(HERO_TITLE)}</p><div class="sx-end-act"><button type="button" class="sx-go is-solid" data-entry="start" data-in${paused?' hidden':''}><span data-start-label>${esc(start)}</span>${arrow}</button>${pausedSlot(paused)}<p class="sx-small" data-start-note data-in${paused?' hidden':''}>${esc(t(HERO_NOTE))}</p></div>
    <footer class="sx-foot" data-in><p class="sx-small" data-entry-foot>${esc(t(real?FOOT_NOTE_REAL:FOOT_NOTE))}</p><a class="sx-small sx-foot-link" href="?mode=staff">${esc(t('제작자 공간'))}</a></footer></div>`},
];};
// 무대는 하늘 한 장이고, 끝 쪽에서만 같은 들판의 밤이 그 위에 살며시 덮인다. 흰 룩북 겉은 무대 그림이 없다(종이 바탕만).
const LAYERS=[{id:'sky',image:`${A}sky-opalin.webp`},{id:'end',image:`${A}end.webp`}];
const lookOf=look=>look==='sky'?'sky':'book';
// 쪽 종류(그린 쪽의 is-* 이름). mountEntry가 그려진 쪽에서 읽어 도는 장면 · 세 번 확인을 그 쪽에서만 켠다.
const PAGE_KINDS=['is-door','is-cast','is-services','is-works','is-check','is-promise','is-stages','is-maker','is-end'];
// 흰 룩북의 머리 줄에 서는 쪽 이름 넷. 이름이 많으면 머리 줄이 빽빽해져서 세 번 확인 · 만드는 법 · 진행 순서는 「제작 과정」 한 이름으로 묶는다(data-go 첫 쪽 ~ data-to 끝 쪽). 1쪽은 로고가, 끝 쪽은 의뢰 단추가 맡는다. 지금 쪽은 먹색, 나머지는 회색이다(밑줄은 쓰지 않는다).
const PAGE_NAMES=[['is-services','is-services',k('맡길 수 있는 일')],['is-works','is-works',k('완성 작품')],['is-check','is-stages',k('제작 과정')],['is-maker','is-maker',k('만드는 사람')]];
const pageNames=list=>{const at=cls=>list.findIndex(page=>page.cls===cls);return `<nav class="sx-nums is-names" aria-label="${esc(t('쪽'))}">${PAGE_NAMES.map(([from,to,name])=>`<button type="button" data-go="${at(from)}" data-to="${at(to)}">${esc(t(name))}</button>`).join('')}</nav>`;};
const startLabel=resume=>resume?t('쓰던 의뢰서 이어 쓰기'):t('광고 의뢰하기');

export function entryView({demoHref='?demo=film',entryError=null,resume=false,paused=null,real=false,custom=false,look='book'}={}){
  const items=trustItems({real}),hasTrust=items.length>0,sky=lookOf(look)==='sky';
  const list=pages({start:startLabel(resume),demoHref,paused:paused&&!resume?paused:null,customPaused:!!paused,resume,entryError,real:!!real,custom:!!custom,hasTrust,look:lookOf(look)});
  return `<div class="sx-home${sky?'':' is-book'}${entryError?' has-entry-error':''}"${paused?' data-entry-paused="1"':''}${sky?'':` data-door-on="${entryError?'room':'new'}"`}>
    ${sky?`<div class="sx-stage" aria-hidden="true">${LAYERS.map(layer=>`<div class="sx-layer sx-layer-${layer.id}" data-layer="${layer.id}"><img data-src="${layer.image}" alt="" decoding="async"></div>`).join('')}</div>`:''}
    <header class="sx-top"><a class="sx-logo" href="./" aria-label="${esc(t('SYNK PULSE 처음으로'))}">${sky?'<img src="./assets/request/logo-white.webp" alt="SYNK PULSE" width="164" height="44">':'<img src="./assets/request/logo-ink.webp" alt="SYNK PULSE" width="1031" height="144">'}</a>${sky?'':pageNames(list)}<nav class="sx-top-nav" aria-label="${esc(t('바로 가기'))}"><button type="button" data-entry="open">${esc(t('내 광고 방'))}</button>${demoOn()?`<a href="${esc(demoHref)}" data-entry-demo>${DEMO_LABEL.top}</a>`:''}${localeMenu()}</nav></header>
    <p class="sr" role="status" data-paused-say></p>
    <div class="sx-reel" tabindex="-1">${list.map((page,i)=>`<section class="sx-p ${page.cls||''}" data-i="${i}" data-layer="${page.layer}">${page.html}</section>`).join('')}</div>
    ${sky?`<nav class="sx-nums" aria-label="${esc(t('쪽'))}">${list.map((_,i)=>`<button type="button" data-go="${i}" aria-label="${esc(t('{n}쪽',{n:i+1}))}"><span>${i+1}</span></button>`).join('')}<i class="sx-nums-bar" aria-hidden="true"></i></nav>`:''}${hasTrust?`\n    <dialog class="sx-trust-dialog" data-trust-dialog aria-labelledby="trust-dialog-title"><div class="sx-trust-sheet"><header class="sx-trust-head"><h2 class="sx-trust-title" id="trust-dialog-title">${esc(t('권리와 안전 안내'))}</h2><button type="button" class="sx-small sx-trust-close" data-trust-close>${esc(t('닫기'))}</button></header><p class="sx-small sx-trust-lead">${esc(t('맡기기 전에 가장 많이 물어보시는 다섯 가지를 먼저 적어 두었어요.'))}</p><dl class="sx-trust-list" data-trust-list>${trustListHtml({real})}</dl></div></dialog>`:''}
  </div>`;
}

// 듣개는 화면과 함께 사라지는 래퍼에 걸고, 창에 건 것은 unmount에서 뗀다. 앱은 첫 화면을 다시 그리지 않고 update로 글만 바꾼다(보던 쪽과 쓰던 글이 처음으로 돌아가지 않게).
// onModels(판 4): 「내 모델」 입구. 단추는 앱이 스위치 myModels를 확인한 뒤 showModels()로 붙인다(꺼져 있으면 첫 화면이 판 4 전과 같다).
export function mountEntry(root,{onStart,onStartCustom,onInvite,onDemo,onModels,onTrustOpen,animate=true,demoHref='?demo=film',held=false}={}){
  const host=root.querySelector('.sx-home');if(!host)return {unmount(){},update(){}};
  const $=selector=>host.querySelector(selector),$$=selector=>[...host.querySelectorAll(selector)];
  // 쪽 목록은 그려진 쪽에서 읽는다 — 겉(흰 룩북 · 하늘)마다 층 이름이 다르다.
  const list=$$('.sx-p').map(section=>({cls:PAGE_KINDS.find(name=>section.classList?.contains?.(name))||'',layer:section.dataset?.layer||''}));
  if(!animate)host.classList.add('no-enter');
  document.documentElement.classList.add('view-entry');
  let hold=held;
  // 도는 장면: 1쪽 예시(흰 룩북), 완성 작품 칸, 「이렇게 만들어요」의 짝. 그 쪽에 있는 동안만 돈다.
  const doorClip=mountClips($$('.sx-door-play'),{lean:slowData}),clips=mountClips($$('.sx-work')),pair=mountClips($$('[data-pair]'));
  const layers=new Map($$('.sx-layer').map(el=>[el.dataset.layer,el]));
  const numbers=$$('.sx-nums button'),sections=$$('.sx-p'),reel=$('.sx-reel');
  let current=-1,screening=null;
  const smooth=()=>reduced()?'auto':'smooth';
  // 쪽이 창보다 길면(휴대폰 · 낮은 창) 내릴 때 글이 위 줄 밑으로 지나간다 — 위 줄에 걸린 쪽이 창보다 길고 그 안을 내린 동안만 남색 띠를 깐다(film.css .is-scrolled, 의뢰서와 같은 띠).
  // 쪽이 창에 꼭 맞는 넓은 화면은 깔지 않는다(다음 쪽으로 넘어가는 사이에 띠가 깜박였다).
  const markScroll=()=>{const y=reel.scrollTop,at=sections.find(section=>y+30<section.offsetTop+section.offsetHeight)||sections[0];host.classList.toggle('is-scrolled',y>at.offsetTop+4&&at.offsetHeight>reel.clientHeight+4);};
  reel.addEventListener('scroll',markScroll,{passive:true});
  // 첫 방문 무게(11-11): 끝 쪽의 밤 그림과 2 · 3 · 6쪽의 그림은 data-src로 그려 두고 가까이 왔을 때 붙인다 — 지금 쪽부터 두 쪽 앞까지의 무대 그림, 지금 쪽과 다음 쪽 안의 그림.
  // 다음 쪽 그림은 문서가 다 불러진 뒤부터 붙여 첫 쪽의 글 · 글꼴과 대역을 나누지 않는다. 덮개(의뢰서 · 예시) 뒤에서는 붙이지 않는다.
  // 느리지 않은 연결이면 문서 load 뒤 쉴 때 남은 그림을 다 붙여 둔다(쪽 번호로 건너뛰어도 비지 않게). 느린 연결은 지금 쪽 둘레만 붙인다.
  let gone=false,idleTimer=0,onLoad=null;
  const hydrate=node=>{if(!node||gone)return;for(const img of node.querySelectorAll('img[data-src]')){if(img.closest?.('[data-draft-shot]'))continue;if(img.dataset.srcset){img.srcset=img.dataset.srcset;img.removeAttribute('data-srcset');}img.src=img.dataset.src;img.removeAttribute('data-src');}};
  const warm=i=>{if(hold||i<0)return;for(let k=i;k<=i+2&&k<list.length;k++)hydrate(layers.get(list[k].layer));hydrate(sections[i]);if(pageLoaded())hydrate(sections[i+1]);};
  const warmAll=()=>{if(hold)return;if(slowData())warm(current);else hydrate(host);};
  const later=()=>{clearTimeout(idleTimer);idleTimer=setTimeout(()=>{if(typeof requestIdleCallback==='function')requestIdleCallback(warmAll,{timeout:4000});else warmAll();},1200);};
  if(pageLoaded())later();else{onLoad=()=>{onLoad=null;later();};addEventListener('load',onLoad,{once:true});}
  // 세 번 확인: 줄마다 오른쪽 화면이 바뀐다. 쪽에 머무는 동안 천천히 저절로 넘어가고, 손을 대면 멈춘다.
  const panes=$$('.sx-pane'),rows=$$('[data-check]');
  let checkAt=0,checkTimer=0;
  const setCheck=at=>{checkAt=at;panes.forEach((pane,i)=>pane.classList.toggle('is-on',i===at));rows.forEach((row,i)=>{row.classList.toggle('is-now',i===at);row.setAttribute('aria-pressed',i===at?'true':'false');});};
  const autoCheck=on=>{clearInterval(checkTimer);if(on&&!reduced())checkTimer=setInterval(()=>setCheck((checkAt+1)%panes.length),3400);};
  rows.forEach(row=>{const pick=()=>{autoCheck(false);setCheck(Number(row.dataset.check));};row.addEventListener('pointerenter',pick);row.addEventListener('focus',pick);row.addEventListener('click',pick);});
  setCheck(0);
  // 1쪽 초안 예시(12-16): 컷 그림과 장면 줄이 함께 바뀐다. 1쪽에 있는 동안만 돌고, 움직임 줄이기에서는 첫 컷에, 덮개와 상영 중에는 보던 컷에 선다.
  const draftAt=$('[data-draft-at]'),draftScene=$('[data-draft-scene]');
  const draft=mountShots($$('[data-draft-shot] img'),{onShow(i){const row=CHECK_WORD.rows[i];if(!row)return;if(draftAt)draftAt.textContent=row[0];if(draftScene)draftScene.textContent=t(row[1]);}});
  const runDraft=on=>{if(on&&!reduced())draft.play();else draft.pause();};
  const runClips=()=>{const here=screening||hold?'':list[current]?.cls;for(const [set,cls] of [[doorClip,'is-door'],[clips,'is-works'],[pair,'is-promise']]){if(cls===here)set.play();else set.pause();}runDraft(here==='is-door');};
  function activate(i){
    if(i===current)return;current=i;
    warm(i);
    const page=list[i],id=page.layer;
    layers.forEach((el,key)=>el.classList.toggle('is-on',key==='sky'||key===id));
    runClips();
    autoCheck(page.cls==='is-check');
    // 하늘 겉은 쪽마다 숫자가, 흰 룩북은 이름 넷이 있다 — 순번이 아니라 가리키는 쪽(data-go, 묶은 이름은 data-to까지)으로 맞춘다.
    numbers.forEach(button=>{const from=Number(button.dataset.go),on=i>=from&&i<=Number(button.dataset.to??from);button.classList.toggle('is-now',on);if(on)button.setAttribute('aria-current','true');else button.removeAttribute('aria-current');});
    $('.sx-nums-bar')?.style.setProperty('--x',String(i));
    // data-tone: 지금 쪽의 종이 색(흰 룩북의 paper · ink, 하늘 겉의 sky · end). 머리 띠와 쪽 번호가 따라 바뀐다.
    host.dataset.page=String(i);host.dataset.tone=id||'';host.dispatchEvent?.(new Event('sx-tone',{bubbles:true}));markScroll();
  }
  // 화면 가운데 줄에 걸린 쪽을 켠다. 창보다 긴 쪽도 놓치지 않는다.
  const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){entry.target.classList.add('is-in');activate(Number(entry.target.dataset.i));}},{root:reel,rootMargin:'-50% 0px -50% 0px',threshold:0}):null;
  sections.forEach(section=>{observer?.observe(section);section.querySelectorAll('[data-in]').forEach((node,k)=>node.style.setProperty('--d',`${k*60+160}ms`));section.querySelectorAll('.sx-ln > span').forEach((node,k)=>node.style.setProperty('--d',`${k*90+40}ms`));});
  numbers.forEach(button=>button.addEventListener('click',()=>sections[Number(button.dataset.go)].scrollIntoView({behavior:smooth()})));
  const typing=()=>{const overlay=document.querySelector('#request-root');return /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName||'')||!!document.querySelector('dialog[open],.sx-q')||!!(overlay&&!overlay.hidden);};
  const onKey=event=>{
    if(screening||typing()||event.altKey||event.ctrlKey||event.metaKey)return;
    if(['ArrowDown','PageDown'].includes(event.key)){event.preventDefault();sections[Math.min(current+1,sections.length-1)].scrollIntoView({behavior:smooth()});}
    if(['ArrowUp','PageUp'].includes(event.key)){event.preventDefault();sections[Math.max(current-1,0)].scrollIntoView({behavior:smooth()});}
  };
  addEventListener('keydown',onKey);
  // 마우스 휠 한 번(트랙패드 손짓 한 번)에 한 쪽씩. 쪽 넘김 맞물림은 작은 휠 눈금을 제자리로 되돌려 버리기 때문이다.
  let wheelLock=0,armed=true,prevAbs=0,wheelIdle=0;
  reel.addEventListener('wheel',event=>{
    // Ctrl + 휠과 두 손가락 벌리기는 브라우저 확대다.
    if(screening||event.ctrlKey)return;
    const page=sections[current],rect=page.getBoundingClientRect(),dir=Math.sign(event.deltaY);
    // 1쪽 유리 판(12-08 출연진 3축)이 창보다 길어 안에서 내릴 수 있으면 그 판을 먼저 내린다 — 끝에 닿은 뒤에 쪽을 넘긴다.
    const door=event.target.closest?.('[data-door]');
    if(door&&door.scrollHeight>door.clientHeight+1&&(dir>0?door.scrollTop+door.clientHeight<door.scrollHeight-1:door.scrollTop>0))return;
    // 화면보다 긴 쪽(낮은 창)은 그 쪽 끝까지 평소처럼 내린다.
    if(rect.height>innerHeight+4&&!((dir>0&&rect.bottom<=innerHeight+2)||(dir<0&&rect.top>=-2)))return;
    const to=Math.max(0,Math.min(sections.length-1,current+dir));
    if(to===current)return;
    event.preventDefault();
    // Firefox의 마우스 휠은 줄 단위(deltaMode 1)로 온다. 픽셀로 환산한다.
    const now=performance.now(),abs=Math.abs(event.deltaY)*(event.deltaMode===1?16:event.deltaMode===2?innerHeight:1);
    clearTimeout(wheelIdle);wheelIdle=setTimeout(()=>{armed=true;prevAbs=0;},150);
    const notch=event.wheelDeltaY&&event.wheelDeltaY%120===0;
    if(!armed&&now>wheelLock&&(notch||(abs>40&&abs>prevAbs*1.6)))armed=true;
    prevAbs=abs;
    if(!armed||now<wheelLock||abs<4)return;
    armed=false;wheelLock=now+780;
    sections[to].scrollIntoView({behavior:smooth()});
  },{passive:false});
  // 작품 칸에 마우스를 올리거나 글쇠로 고르면 그 작품의 장면이 돈다. 손가락은 누르면 바로 본편이 열리니 따로 받지 않는다.
  $$('.sx-work').forEach(card=>{card.addEventListener('pointerenter',event=>{if(event.pointerType!=='touch')clips.pick(card.dataset.work);});card.addEventListener('focus',()=>{if(card.matches(':focus-visible'))clips.pick(card.dataset.work);});});
  // 출연진 무대: 얼굴을 누르면 그 사람이 무대에 선다. 사진을 다 받은 뒤에 사진 · 이름 · 단추를 한 번에 바꿔 이름과 얼굴이 어긋나는 순간이 없고, 빨리 여럿을 누르면 마지막에 누른 사람만 선다.
  // 무대 사진을 못 받으면(끊긴 연결) 이미 받아 둔 작은 얼굴 사진으로 세운다. 가리키거나 초점이 가면 그 사진을 미리 받아 둔다(느린 연결은 누를 때만).
  const castBox=$('[data-cast-now]'),castWarm=new Set();
  // castId는 무대에 서 있는 사람, castWant는 마지막에 누른 사람이다. 사진이 아직 오는 중에 의뢰를 눌러도 방금 누른 사람으로 연다.
  let castId=castBox?.dataset.castNow||'',castWant=castId,castSeq=0;
  const castImage=(m,small=false)=>{const box=document.createElement('div');box.innerHTML=castShot(m,'');const img=box.firstElementChild;if(small){img.removeAttribute('srcset');img.src=m.image;}return img;};
  const warmCast=id=>{const m=castBox&&!slowData()&&!castWarm.has(id)?modelCard(id):null;if(m){castWarm.add(id);castImage(m);}};
  const showCast=async id=>{
    const m=castBox?modelCard(id):null;if(!m)return;
    castWant=id;const seq=++castSeq;$$('[data-cast]').forEach(face=>face.setAttribute('aria-pressed',face.dataset.cast===id?'true':'false'));
    const line=$('.sx-cast-line'),face=$(`[data-cast="${id}"]`);
    if(line&&face&&line.scrollWidth>line.clientWidth+1){const a=line.getBoundingClientRect(),b=face.getBoundingClientRect();line.scrollBy({left:b.left+b.width/2-a.left-a.width/2,behavior:smooth()});}
    if(id===castId)return;
    let next=castImage(m);try{await next.decode();}catch{next=castImage(m,true);}
    if(gone||seq!==castSeq)return;
    castId=id;castBox.dataset.castNow=id;
    $('[data-cast-say]').innerHTML=castSay(m);$('[data-cast-go-label]').textContent=castGo(m);
    const shot=castBox,last=shot.lastElementChild;next.classList.add('is-next');shot.append(next);void next.offsetWidth;next.classList.add('is-on');
    setTimeout(()=>{if(shot.lastElementChild===next)shot.replaceChildren(next);else last?.remove();},reduced()?0:420);
  };
  $$('[data-cast]').forEach(face=>{face.addEventListener('pointerenter',event=>{if(event.pointerType!=='touch')warmCast(face.dataset.cast);});face.addEventListener('focus',()=>warmCast(face.dataset.cast));});
  const TRUST_OPEN_WAIT_MS=450;
  const trustDialog=$('[data-trust-dialog]'),trustOpen=$('[data-trust-open]');
  let trustOpenSeq=0,trustWaitTimer=null;
  const cancelTrustWait=()=>{trustOpenSeq++;clearTimeout(trustWaitTimer);trustWaitTimer=null;trustOpen?.removeAttribute('aria-busy');};
  // 실제 인물 스위치(real)가 바뀔 때: 다이얼로그 목록과 맨 아래 한 줄을 한 기준(trustReal)에서 함께 고치고 둘 다에 data-trust-real을 남긴다.
  // 같은 값이 다시 오면(늦은 응답 · resume 재확인) 다시 쓰지 않는다 — 열린 창의 글이 깜박이거나 읽던 자리가 처음으로 튀지 않게. 열린 채 바뀌면 읽던 자리(scrollTop)를 지킨다.
  let trustReal=null;
  const applyTrustReal=real=>{
    const on=!!real,box=trustDialog?.querySelector('[data-trust-list]'),foot=$('[data-entry-foot]'),mark=String(on);
    if(on===trustReal&&(!box||box.getAttribute('data-trust-real')===mark)&&(!foot||foot.getAttribute('data-trust-real')===mark))return;
    trustReal=on;
    const sheet=trustDialog?.querySelector('.sx-trust-sheet'),top=sheet?.scrollTop;
    if(box){box.innerHTML=trustListHtml({real:on});box.setAttribute('data-trust-real',mark);}
    if(foot){foot.textContent=t(on?FOOT_NOTE_REAL:FOOT_NOTE);foot.setAttribute('data-trust-real',mark);}
    trustDialog?.setAttribute('data-trust-real',mark);
    if(sheet&&typeof top==='number')sheet.scrollTop=top;
  };
  const watch=film=>{cancelTrustWait();screening=openScreening(film,{onClose:()=>{screening=null;runClips();}});runClips();};
  // 다시 열기 칸(1쪽 유리 판의 「내 광고 방」): 메일 양식이 먼저고, 받은 링크 칸은 「초대코드로 열기」를 누르거나 메일로 열기가 꺼졌거나 오류가 있을 때 펼친다.
  // 머리의 「내 광고 방」과 메일의 ?open=mail은 1쪽으로 올라가 보이는 첫 칸에 초점을 둔다.
  const invite=$('[data-entry-invite]'),linkForm=$('form[data-form="invite"]'),linkButton=$('[data-door-link]');
  // 1쪽 유리 판의 두 칸(12-04 하늘): 고른 칸만 흰 젤리 알약이다. 좌우 화살표 · Home · End로 옮겨 간다.
  const doorTabs=$$('[data-door-tab]'),doorPanels=$$('[data-door-panel]'),doorTabBox=$('[data-door-tabs]');
  const showTab=(id,{focus=false}={})=>{cancelTrustWait();doorTabs.forEach(tab=>{const on=tab.dataset.doorTab===id;tab.setAttribute('aria-selected',on?'true':'false');tab.tabIndex=on?0:-1;if(on&&focus)tab.focus();});doorPanels.forEach(panel=>{panel.hidden=panel.dataset.doorPanel!==id;});doorTabBox?.setAttribute('data-on',id);host.dataset.doorOn=id;delete host.dataset.doorWent;};
  // 흰 룩북의 「내 광고 방」에서 새 광고로 돌아오기: 사라진 단추의 초점은 의뢰 단추(쉬는 중이면 그 안내)가 받는다.
  $('[data-door-back]')?.addEventListener('click',()=>{showTab('new');const start=$('.sx-door-start');(start&&!start.hidden?start:$('[data-paused]'))?.focus({preventScroll:true});});
  doorTabs.forEach((tab,at)=>{tab.addEventListener('click',()=>showTab(tab.dataset.doorTab));tab.addEventListener('keydown',event=>{const to={ArrowLeft:at-1,ArrowRight:at+1,Home:0,End:doorTabs.length-1}[event.key];if(to===undefined)return;event.preventDefault();showTab(doorTabs[(to+doorTabs.length)%doorTabs.length].dataset.doorTab,{focus:true});});});
  // 「광고 의뢰하기」 · 「초안 만들기」: 접수를 쉬는 동안(버튼 숨김)은 열지 않고, 아니면 바로 의뢰서를 연다.
  // 흰 룩북 1쪽의 주소 칸(12-16)에 주소를 적었으면 의뢰서가 그 주소를 바로 읽는다. 비었으면 의뢰서의 묻는 화면으로, 주소 꼴이 아니면 칸 아래에 알린다.
  const urlBox=$('[data-door-url]'),urlField=$('#door-url'),urlErr=$('[data-door-url-err]');
  const urlSay=text=>{if(!urlErr)return;urlErr.textContent=text||'';urlErr.hidden=!text;urlField?.setAttribute('aria-invalid',text?'true':'false');};
  urlField?.addEventListener('input',()=>{if(urlErr&&!urlErr.hidden)urlSay('');});
  $('[data-entry-start]')?.addEventListener('submit',event=>{
    event.preventDefault();cancelTrustWait();if($('.sx-door-start')?.hidden)return;
    if(!urlBox||urlBox.hidden||!urlField){onStart?.();return;}
    const raw=urlField.value.trim();
    if(!raw){urlSay('');onStart?.();return;}
    if(!reqData.startUrlOf?.(raw)){urlSay(t('주소를 확인해 주세요. 예) https://example.com/products/12'));urlField.focus();return;}
    urlSay('');onStart?.({startUrl:raw});
  });
  const showLink=(open,{focus=false}={})=>{linkForm.hidden=!open;linkButton.setAttribute('aria-expanded',open?'true':'false');if(open&&focus)linkForm.querySelector('input')?.focus();};
  // 손님이 눌러 연 칸(data-door-went)은 휴대폰의 뒤로 가기로 처음 칸에 돌아간다(app.mjs backLayers). 메일이나 끝난 링크가 열어 둔 칸에는 표시하지 않는다.
  const goDoor=()=>{cancelTrustWait();showTab('room');host.dataset.doorWent='1';const mail=$('[data-entry-mail]');if(!mail||mail.hidden)showLink(true);const field=mail&&!mail.hidden?mail.querySelector('[data-mail-step]:not([hidden]) input'):linkForm.querySelector('input');writeIn(field,{show:sections[0],block:'start',smooth:true});};
  host.addEventListener('click',event=>{
    if(!event.target.closest?.('[data-trust-open]'))cancelTrustWait();
    if(onDemo&&event.target.closest('[data-entry-demo]')){event.preventDefault();onDemo();return;}
    const work=event.target.closest('[data-work]');if(work){watch(filmOf(work.dataset.work));return;}
    const face=event.target.closest('[data-cast]');if(face){showCast(face.dataset.cast);return;}
    const castGoButton=event.target.closest('[data-cast-go]');if(castGoButton){if(!castGoButton.hidden)onStart?.({castPick:castWant});return;}
    const what=event.target.closest('[data-entry]')?.dataset.entry;
    if(what==='start'){if(event.target.closest('[data-entry-start]'))return;onStart?.();return;}
    if(what==='start-works'){if(!event.target.closest('[data-entry]').hidden)onStart?.();return;}
    // 12-16 「주소가 없나요?」는 의뢰서를 이름 적기부터 연다. 2쪽 광고 줄의 「초안 만들기」는 1쪽 주소 칸으로 올라가 초점을 둔다(주소 칸이 숨었으면 바로 의뢰서).
    // 머리 줄로 「내 광고 방」을 열어 둔 채 누르면 1쪽이 방 칸이라 주소 칸이 숨어 있으니, 새 광고 칸으로 되돌린 뒤 올라간다(12-16 카본 A1).
    if(what==='start-nourl'){if(!event.target.closest('[data-entry]').hidden)onStart?.({startNoUrl:true});return;}
    if(what==='start-svc'){if(event.target.closest('[data-entry]').hidden)return;if(urlBox&&!urlBox.hidden&&urlField){showTab('new');writeIn(urlField,{show:sections[0],block:'start',smooth:true});}else onStart?.();return;}
    // 브랜드 맞춤 전속 제작(12-08): 접수를 쉬는 동안(단추 숨김)은 열지 않는다. 앱이 맞춤 전속 제작을 고른 채 의뢰서를 연다.
    if(what==='start-custom'){if(event.target.closest('[data-entry]').hidden)return;(onStartCustom||onStart)?.();return;}
    if(what==='models'){onModels?.();return;}
    if(what==='works'){(host.querySelector('.sx-p.is-works')||sections[1])?.scrollIntoView({behavior:smooth()});return;}
    if(what==='wait'){const end=$('.sx-end');end?.setAttribute('data-wait-on','');writeIn($('.sx-end form[data-form="waitlist"] input[name="email"]'),{show:end?.closest('.sx-p')||end,block:'start',smooth:true});return;}
    if(what==='open'){goDoor();return;}
    if(event.target.closest('[data-door-link]'))showLink(linkForm.hidden,{focus:true});
  });
  // 링크 칸에서 Esc는 칸을 접는다(메일 양식이 있을 때만 — 꺼졌으면 링크 칸이 유일한 길이다).
  linkForm.addEventListener('keydown',event=>{if(event.key!=='Escape'||$('[data-entry-mail]')?.hidden)return;showLink(false);linkButton.focus();});
  if(onInvite)$('[data-entry-invite]').addEventListener('submit',event=>{if(event.target.dataset.form!=='invite')return;event.preventDefault();cancelTrustWait();onInvite(event.target.invite.value);});
  // 권리와 안전 안내(12-04): 1쪽 단추가 네이티브 다이얼로그를 연다. 닫기 · 바깥 누름 · Esc로 닫히고, 닫히면 연 단추로 초점이 돌아간다.
  // 최신 스위치 동기화는 최대 450ms만 기다리고 넘기면 안전 기본값(false)으로 먼저 연다(뒤늦게 응답이 오면 제자리에서 갱신). 대기 중 다른 조작이나 pause가 들어오면 열기를 취소한다.
  // showModal이 없는 브라우저(구형 Safari 15.4 전 등 — <dialog>를 모르거나 모달을 못 띄운다): open 속성으로 열고, 네이티브 모달이 하던 일을 직접 맡는다.
  // 뒤 판(.sx-trust-veil, 누르면 닫힘) · 뒤 화면 막기(inert + aria-hidden, 연 동안만) · 초점 가두기(Tab · Shift+Tab 순환, 밖으로 나간 초점 되돌리기) · Esc 닫기 · 뒤 화면 스크롤 잠금.
  // 닫을 때는 막았던 것을 모두 되돌린 뒤 close 이벤트를 내어(onTrustClose) 연 단추로 초점이 돌아간다.
  const TRUST_FOCUSABLE='button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  let trustFallback=null;
  const trustFocusFirst=()=>(trustDialog.querySelector('[data-trust-close]')||trustDialog.querySelector('#trust-dialog-title'))?.focus();
  const trustInside=node=>!!node&&(node===trustDialog||!!trustDialog.contains?.(node));
  const openTrustFallback=()=>{
    trustDialog.setAttribute('open','');trustDialog.setAttribute('data-fallback','');
    if(!trustDialog.hasAttribute('role'))trustDialog.setAttribute('role','dialog');
    trustDialog.setAttribute('aria-modal','true');
    const veil=document.createElement('div');veil.className='sx-trust-veil';veil.setAttribute('aria-hidden','true');veil.setAttribute('data-trust-veil','');
    if(trustDialog.parentNode?.insertBefore)trustDialog.parentNode.insertBefore(veil,trustDialog);
    const shut=[];
    for(let node=trustDialog;node?.parentElement&&node!==document.body;node=node.parentElement){
      for(const sib of node.parentElement.children||[]){
        if(sib===node||sib===veil||sib.hasAttribute?.('inert'))continue;
        shut.push({el:sib,hidden:sib.getAttribute?.('aria-hidden')});sib.setAttribute('inert','');sib.setAttribute('aria-hidden','true');
      }
    }
    const onKey=event=>{
      if(event.key==='Escape'||event.key==='Esc'){event.preventDefault();event.stopPropagation?.();closeTrust();return;}
      if(event.key!=='Tab')return;
      const items=[...trustDialog.querySelectorAll(TRUST_FOCUSABLE)],now=document.activeElement;
      if(!items.length){event.preventDefault();return;}
      const first=items[0],last=items[items.length-1];
      if(event.shiftKey&&(now===first||!trustInside(now))){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&(now===last||!trustInside(now))){event.preventDefault();first.focus();}
    };
    const onFocus=event=>{if(!trustInside(event.target))trustFocusFirst();};
    const onVeil=event=>{event.preventDefault?.();closeTrust();};
    veil.addEventListener('click',onVeil);
    document.addEventListener('keydown',onKey,true);document.addEventListener('focusin',onFocus,true);
    document.documentElement.classList.add('sx-trust-lock');
    trustFallback={veil,shut,onKey,onFocus,onVeil};
  };
  const closeTrustFallback=()=>{
    const f=trustFallback;if(!f)return;trustFallback=null;
    document.removeEventListener('keydown',f.onKey,true);document.removeEventListener('focusin',f.onFocus,true);
    f.veil.removeEventListener('click',f.onVeil);f.veil.remove?.();
    for(const {el,hidden} of f.shut){el.removeAttribute('inert');if(hidden==null)el.removeAttribute('aria-hidden');else el.setAttribute('aria-hidden',hidden);}
    document.documentElement.classList.remove('sx-trust-lock');
    trustDialog.removeAttribute('data-fallback');trustDialog.removeAttribute('aria-modal');trustDialog.removeAttribute('open');
  };
  const closeTrust=()=>{cancelTrustWait();if(!trustDialog)return;if(trustFallback){closeTrustFallback();trustDialog.dispatchEvent(new Event('close'));return;}if(typeof trustDialog.close==='function'&&trustDialog.open)trustDialog.close();else if(trustDialog.hasAttribute('open')){trustDialog.removeAttribute('open');trustDialog.dispatchEvent(new Event('close'));}};
  const openTrust=()=>{if(hold||screening||!trustDialog||trustDialog.open||trustDialog.hasAttribute('open')||trustOpen?.getAttribute('aria-busy')==='true')return;cancelTrustWait();const seq=trustOpenSeq;const show=()=>{if(seq!==trustOpenSeq||gone||hold||screening||!trustDialog||trustDialog.open||trustDialog.hasAttribute('open'))return;cancelTrustWait();if(typeof trustDialog.showModal==='function')trustDialog.showModal();else openTrustFallback();trustFocusFirst();};const wait=onTrustOpen?.();if(wait&&typeof wait.then==='function'){trustOpen?.setAttribute('aria-busy','true');trustWaitTimer=setTimeout(()=>{if(seq!==trustOpenSeq||gone||hold||screening)return;applyTrustReal(false);show();},TRUST_OPEN_WAIT_MS);wait.then(show,show);}else show();};
  const onTrustClick=event=>{if(event.target===trustDialog||event.target.closest?.('[data-trust-close]'))closeTrust();};
  const onTrustClose=()=>{cancelTrustWait();if(!gone&&!hold)trustOpen?.focus();};
  trustOpen?.addEventListener('click',openTrust);
  if(trustDialog)trustDialog.sxShut=closeTrust; // 휴대폰의 뒤로 가기(app.mjs backLayers)가 닫을 때도 같은 길로 닫는다.
  trustDialog?.addEventListener('click',onTrustClick);
  trustDialog?.addEventListener('close',onTrustClose);
  activate(0);sections[0].classList.add('is-in');
  // 접수 상태(운영 조각 3): 앱이 이어 쓰기 · 접수 상태를 읽은 뒤 update로 알려 준다.
  // 처음 그려진 안내의 열쇠에서 시작한다 — 쉬는 채로 그려진 화면에 같은 안내가 다시 오면 다시 쓰지 않는다.
  const intake={resume:false,paused:null,key:$('[data-paused]')?.dataset.key??null};
  let customOn=!!$('[data-door-custom]')&&!$('[data-door-custom]').hidden;
  // 맞춤 전속 제작 단추는 접수 일시정지 중에는 이어 쓰기가 있어도 숨고, personaRequest 스위치가 켜졌을 때만 보인다.
  const syncCustomButtons=()=>{const off=!customOn||!!intake.paused;$$('[data-entry="start-custom"]').forEach(button=>{button.hidden=off;});};
  let customPaused=host.dataset.entryPaused==='1';
  const syncCustom=()=>{syncCustomButtons();if(customPaused)$$('[data-entry="start-custom"]').forEach(button=>{button.hidden=true;});};
  const applyCustom=({request=false,real=false}={})=>{
    customOn=!!request;const showReal=customOn&&!!real;
    const box=$('[data-door-custom]');if(box)box.hidden=!customOn;
    const text=$('[data-door-custom-text]');if(text)text.textContent=t(showReal?DOOR_CUSTOM_REAL:text.dataset.doorCustomText==='svc'?SVC_CUSTOM[1]:DOOR_CUSTOM_VIRTUAL);
    syncCustom();
  };
  // 작품 쪽의 의뢰 단추는 안내 칸과 짝이 없다(안내는 1쪽과 끝 쪽에만 선다) — 쉬는 동안 숨기기만 하고, 초점이 거기 있었으면 첫 작품으로 옮긴다. 출연진 무대의 의뢰 단추도 같다(얼굴은 쉬는 동안에도 골라 볼 수 있다).
  const syncWorks=()=>{const off=!!intake.paused&&!intake.resume;$$('[data-entry="start-works"],[data-entry="start-svc"]').forEach(button=>{const held=off&&!button.hidden&&document.activeElement===button;button.hidden=off;if(held)(button.dataset.entry==='start-svc'?$('.sx-svc a.sx-svc-go'):$('.sx-work'))?.focus({preventScroll:true});});$$('[data-cast-go]').forEach(button=>{const held=off&&!button.hidden&&document.activeElement===button;button.hidden=off;if(held)$('[data-cast][aria-pressed="true"]')?.focus({preventScroll:true});});};
  // 12-16 주소 칸과 「주소가 없나요?」는 이어 쓰기나 접수 쉼에 숨는다. 숨는 순간 초점이 거기 있었으면 1쪽 단추(쉬면 안내)로 옮긴다.
  const syncDoorUrl=()=>{const off=!!intake.resume||!!intake.paused;for(const node of [urlBox,$('[data-entry="start-nourl"]')]){if(!node)continue;const held=off&&!node.hidden&&node.contains(document.activeElement);node.hidden=off;if(held){const start=$('.sx-door-start');(start&&!start.hidden?start:$('[data-paused]'))?.focus({preventScroll:true});}}if(off)urlSay('');};
  const syncStart=()=>{syncWorks();syncDoorUrl();applyEntryIntake({starts:$$('[data-entry="start"]'),notes:$$('[data-start-note]'),slots:$$('[data-paused]'),say:$('[data-paused-say]')},intake);syncCustom();};
  // 메일로 여는 길이 꺼진 서버인지. 끝난 링크 안내는 그때 메일 이야기를 뺀 글(plain)로 선다 — 안내가 먼저 서든 확인이 먼저 끝나든 같다(12-24).
  let mailOff=false;
  return {
    // 메일의 「?open=mail」로 왔을 때 앱이 다시 열기 판을 열어 둔다(판 4).
    openInvite(){goDoor();delete host.dataset.doorWent;},
    // 메일로 열기 확인이 끝났을 때(app.mjs applyMailOpen). 꺼졌으면 메일 양식을 숨기고 링크 칸을 편다.
    // 연결이 끊겨 묻지 못했다가 이어져 다시 켜지면(12-26) 바꿔 둔 안내 글을 되돌리고 링크 칸을 접는다. 적던 글이 있거나 손님이 그 칸을 짚고 있으면(카톡에서 코드를 복사해 돌아온 때) 접지 않고, 위에 메일 칸이 서도 보던 자리에 그대로 둔다.
    mail(available){
      const again=available&&mailOff,field=again?linkForm.querySelector('input'):null,at=field&&document.activeElement===field?field.getBoundingClientRect().top:null;
      if(again){const lead=$('[data-door-lead]');if(lead)lead.textContent=t('의뢰서에 적은 메일만 넣으면 열려요. 가입도 비밀번호도 없어요.');if(!field?.value&&at===null)showLink(false);}
      mailOff=!available;const box=$('[data-entry-mail]');if(!box)return;box.removeAttribute('data-checking');
      box.hidden=!available;linkButton.hidden=!available;if(!available){showLink(true);const lead=$('[data-door-lead]');if(lead)lead.textContent=t('담당자에게 받은 초대코드나 링크를 넣으면 열려요.');const said=$('.sx-invite-alert [data-plain]');if(said)said.innerHTML=prose(said.dataset.plain);}
      if(at!==null)reel.scrollBy({top:field.getBoundingClientRect().top-at,behavior:'instant'});
    },
    // 들어가는 순간(11-24 복도)은 12-04 하늘 1쪽에서 복도와 함께 걷었다. 앱은 기다리지 않고 바로 방을 그린다.
    arrive(){return Promise.resolve();},
    // 「내 모델」 입구(PULSE 인물 판 4): 넓은 화면 머리(다시 열기 옆)와 휴대폰 1쪽(다시 열기 아래)에 한 번만 붙인다.
    // 흰 룩북은 머리 줄에 붙이지 않는다 — 맡긴 손님에게만 뜻이 있는 말이라 어느 폭에서나 「내 광고 방」 칸 안에 둔다(12-15).
    showModels(){
      if($('[data-entry="models"]'))return;
      const top=document.createElement('button');top.type='button';top.dataset.entry='models';top.textContent=t('내 모델');
      if(!host.classList?.contains?.('is-book'))$('.sx-top-nav [data-entry="open"]')?.after(top);
      // 휴대폰(머리 단추가 숨는 폭)은 유리 판 「내 광고 방」 칸의 링크 칸 뒤 — 「초대코드로 열기」와 그 칸 사이를 가르지 않는다.
      const phone=document.createElement('button');phone.type='button';phone.className='sx-door-link sx-small sx-models-m';phone.dataset.entry='models';phone.textContent=t('내 모델');
      linkForm.after(phone);
    },
    hideModels(){$$('[data-entry="models"]').forEach(node=>node.remove());},
    // 실제 인물 출연 스위치(personaRequest && personaReal)에 맞춰 첫 화면 권리 안내와 맨 아래 한 줄을 의뢰서 확인 단계와 같은 기준으로 맞춘다.
    setTrustReal(real){applyTrustReal(real);},
    // 브랜드 맞춤 전속 제작 카드와 문구도 공개 스위치(personaRequest · personaReal)에 맞춰 숨기거나 문구를 바꾼다.
    setCustomFeatures(flags){applyCustom(flags);},
    // 받은 링크 오류 · 이어 쓰기는 첫 화면을 다시 그리지 않고 글만 바꾼다.
    // 예시 · 의뢰서 덮개가 열리고 닫힐 때(app.mjs overlayState).
    pause(){hold=true;closeTrust();doorClip.suspend();clips.suspend();pair.suspend();runDraft(false);},
    resume(){hold=false;warm(current);later();onTrustOpen?.();runClips();},
    update({resume,entryError,busy,paused}={}){
      if(resume!==undefined||paused!==undefined){if(resume!==undefined)intake.resume=!!resume;if(paused!==undefined){intake.paused=paused||null;customPaused=!!paused;}syncStart();}
      if(busy!==undefined){const send=$('[data-form="invite"] button[type=submit]');if(send){send.disabled=!!busy;send.querySelector('span').textContent=busy?t('확인하고 있어요'):t('열기',null,'open');}}
      if(resume!==undefined){$$('[data-start-label]').forEach(node=>{node.textContent=startLabel(resume);});$$('[data-door-start-label]').forEach(node=>{node.textContent=doorStart(resume);});$$('[data-door-ask]').forEach(node=>{node.textContent=doorAsk(resume);});}
      if(entryError!==undefined){
        host.classList.toggle('has-entry-error',!!entryError);
        const form=$('[data-entry-invite]');form.querySelector('.sx-invite-alert')?.remove();
        if(entryError){const box=document.createElement('div');box.className='sx-invite-alert';box.setAttribute('role','alert');const title=document.createElement('strong');title.textContent=entryError.title;const text=document.createElement('p');text.innerHTML=prose(mailOff&&entryError.plain||entryError.text);if(entryError.plain)text.dataset.plain=entryError.plain;box.append(title,text);form.prepend(box);showLink(true);showTab('room');}
      }
    },
    unmount(){
      document.documentElement.classList.remove('view-entry');
      gone=true;clearTimeout(idleTimer);if(onLoad)removeEventListener('load',onLoad);
      observer?.disconnect();clearInterval(checkTimer);draft.stop();clearTimeout(wheelIdle);reel.removeEventListener('scroll',markScroll);
      removeEventListener('keydown',onKey);
      trustDialog?.removeEventListener('close',onTrustClose);closeTrust();trustDialog?.removeEventListener('click',onTrustClick);trustOpen?.removeEventListener('click',openTrust);
      screening?.close();doorClip.stop();clips.stop();pair.stop();
    },
  };
}

// 완성 광고 칸: 이름에 손을 올리면 오른쪽 스크린이 그 작품으로, 누르면 소리와 함께 상영한다.
// 앱은 화면을 그릴 때마다 부른다. 목록이 사라진 화면(다른 곳으로 옮김)에서는 그 목록에서 연 상영을 닫는다.
let listScreening=null;
export function mountFilmList(root){
  const host=root.querySelector('.sx-films');if(!host){listScreening?.close();return;}
  const poster=host.querySelector('[data-film-poster]'),play=host.querySelector('[data-film-play]');
  const open=id=>{listScreening?.close();listScreening=openScreening(filmOf(id),{onClose:()=>{listScreening=null;}});};
  play?.addEventListener('click',()=>open(play.dataset.filmOpen));
  // 포스터는 새 그림을 다 받은 뒤에 주소와 넓은 판 표시(data-pano)를 함께 바꾼다 — 먼저 표시만 바꾸면 받는 동안 앞 그림이 잘리거나 띠로 줄어 보였다(11-18 검수).
  // 받는 사이 지금 보이는 작품 줄로 되돌아오면 기다리던 그림을 버리고(want를 지금 그림으로) 표시를 그 줄에 맞춘다 — 늦게 온 그림이 켜진 줄과 다른 작품을 띄우지 않게(11-18 다시 검수).
  const show=row=>{const film=filmOf(row.dataset.filmOpen);if(poster&&film?.poster&&poster.dataset.want!==film.poster){const want=film.poster,pano=film.orientation==='pano',tall=film.orientation==='portrait';poster.dataset.want=want;const swap=()=>{if(poster.dataset.want!==want)return;poster.src=want;poster.toggleAttribute('data-pano',pano);poster.toggleAttribute('data-tall',tall);};if(poster.getAttribute('src')===want){swap();}else{const next=new Image();next.onload=swap;next.onerror=swap;next.src=want;if(next.complete)swap();}}if(play&&film){play.dataset.filmOpen=film.id;play.setAttribute('aria-label',t('{title} 상영',{title:filmTitle(film)}));}host.querySelectorAll('.sx-film-row').forEach(item=>item.classList.toggle('is-on',item===row));};
  host.querySelectorAll('.sx-film-row').forEach(row=>{row.addEventListener('pointerenter',()=>show(row));row.addEventListener('focus',()=>show(row));row.addEventListener('click',()=>open(row.dataset.filmOpen));});
}
