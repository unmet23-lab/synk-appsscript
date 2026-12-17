import {MEMBER_BENEFITS} from './benefits.mjs';
export const INSTALLABLE_IDS=['world','messenger'];
export const APPS={
  world:{name:'SYNK LEVEL',short:'SYNK LEVEL',icon:'world.png',category:'KOREAN · TOPIK · PLAY',description:'TOPIK 진단부터 쓰기 연습, 한국어 게임까지 들어 있어요.',cover:'world-annyeong.webp',alt:'크림색 별이 붙은 연보라색 펠트 K팝 응원봉과 둥근 숯색 받침',caption:'SYNK LEVEL · 싱크 레벨',stage:'development',audience:'한국어를 배우는 학생',keywords:'월드 학습 게임 학생 토픽 TOPIK 진단 쓰기 듣기 읽기 한글 바람길 리듬 튜터 옷장 싱크타운',summary:'진단에서 본 내 위치에 맞춰 이번 주 연습과 게임이 차례로 이어져요.',features:[['TOPIK 준비','TOPIK I 짧은 진단으로 내 위치를 보고, 듣기·읽기 연습과 TOPIK II 쓰기 연습을 해요.'],['한국어 놀이','바람길·말의 리듬·한글 만나기 같은 게임으로 소리와 글자를 익혀요.'],['튜터와 옷장','노야, 유주, 몽글 중 고른 친구가 튜터로 같이 다녀요. 옷장에서 친구들 옷도 골라 입혀요.']]},
  messenger:{name:'SYNK Workspace',short:'WORKSPACE',icon:'messenger.png',category:'CHAT · TASKS · CLASS',description:'SYNK 팀이 대화하고 일하는 업무 앱이에요.',cover:'laptop.webp',alt:'SYNK의 파란 펠트 노트북',caption:'SYNK WORKSPACE · 싱크 워크스페이스',stage:'development',audience:'SYNK 회사 구성원·담당 교사',keywords:'워크스페이스 Workspace 싱크 내 수업 교사 학급 학생 과제 메신저 사내 회사 팀 업무 할일 알림 내 작업실 제작 콘텐츠 스튜디오 Studio SHIFT 시프트 인공지능 AI 연습 검토',summary:'팀 대화, 오늘 할 일, 작업실과 제작 도구, 교사의 「내 수업」이 들어 있어요.',features:[['팀 대화','개인·팀 대화방에서 이야기하고 파일을 주고받아요.'],['내 업무','오늘 할 일과 기한, 내 차례인 검토와 알림을 한 화면에서 챙겨요.'],['작업실','트렌드·레퍼런스를 모으고, 제작 데스크에서 기획부터 게시 전 점검까지 해요. AI 업무 연습도 여기서 해요.']]},
  teacher:{name:'워크스페이스 · 내 수업',short:'워크스페이스 / 내 수업',icon:'world.png',category:'TEACH · GUIDE · GROW',description:'학생 기록으로 다음 수업을 준비해요.',cover:'world.png',alt:'SYNK의 펠트 책',caption:'SYNK WORKSPACE · 내 수업',stage:'preview',audience:'한국어 교사·교육기관 운영자',keywords:'교사 선생님 기관 학원 학교 수업 숙제 평가 교육',summary:'워크스페이스 안의 「내 수업」이에요. 담당 반 학생이 공유한 학습 기록을 보고, 과제를 보내고, 챙길 일을 정해요.',boundary:'학생이 공유한 기록만 보여요. 담당 반 권한과 회사 자료 권한은 따로 확인해요.',features:[['담당 반','반마다 학생의 최근 활동과 문항 기록을 한눈에 봐요.'],['기록과 과제','학생이 공유한 학습 기록을 보고, 읽기·게임 과제를 보내 결과를 봐요.'],['관찰과 챙길 일','수업에서 본 것은 관찰로 남기고, 학생마다 챙길 일을 정해요.']]},
  path:{name:'SYNK PATH',short:'PATH',icon:'world.png',category:'STUDY IN KOREA',description:'대학 비교부터 서류, 입학 면접까지 챙기는 한국 유학 준비 앱이에요.',cover:'world.png',alt:'진로 준비를 나타내는 승인 펠트 책',caption:'PATH · 한국 유학 준비',stage:'preview',previewLabel:'웹에서 열림',audience:'한국 유학·진로·취업을 준비하는 학습자',keywords:'패스 유학 대학 입학 서류 장학금 면접 진로 취업',summary:'내 한국어와 성적, 준비한 돈을 넣으면 대학 모집 요강의 조건과 나란히 보여 줘요.',boundary:'휴대폰과 PC의 브라우저에서 바로 열려요. 로그인하지 않아도 둘러볼 수 있어요.',features:[['대학 비교','내 조건을 대학 모집 요강과 견주고, 한 해 비용과 장학금을 함께 봐요.'],['서류 준비','고른 과정에 낼 서류와 마감일을 모아 보고, 준비한 것을 표시해요.'],['입학 면접 연습','학부 과정을 고르면 그 대학의 입학 면접을 미리 연습해요.']]},
  pulse:{name:'SYNK PULSE',short:'PULSE',icon:'messenger.png',category:'AI ADS · CAST · REVIEW',description:'엔터테인먼트와 제작사에서 10년, 그 눈으로 AI 모델을 연출합니다.',cover:'laptop.webp',alt:'고객과 작품 협업을 나타내는 승인 펠트 노트북',caption:'SYNK PULSE · 싱크펄스',stage:'preview',previewLabel:'전용 창',audience:'광고 제작 고객·창작자·파트너',keywords:'펄스 싱크펄스 pulse partners 파트너 창작자 외부 고객 작품 프로젝트 발주 피드백 영상 브랜드 콘텐츠 포트폴리오 모델 캐스팅 광고 제작 진행 수정 의견 승인 AI 컷 장면 시안 연출',summary:'넷플릭스 · tvN에 출연하고 웹드라마 주연(페이스북 1,000만 회)을 맡은 대표가 시선, 제품을 쥔 손, 웃음이 나오는 타이밍까지 직접 연출해요. 맡기신 뒤에는 초대 링크 하나로 진행 단계와 시안을 보고 의견을 남기고, 승인한 뒤 최종 파일까지 한곳에서 받아요.',boundary:'초대 링크로 연결한 프로젝트만 보여요. 남긴 의견과 승인은 담당자에게 전해져요. 영상 속 사람과 목소리는 모두 AI로 만들고, 실존 인물을 닮게 만드는 요청은 받지 않아요.',maker:{title:'카메라 앞에 서 본 사람이 AI 모델의 연기를 연출해요',body:'AI 광고가 어색해지는 곳은 대개 표정과 호흡, 말이 끝나는 타이밍이에요. SYNK PULSE는 엔터테인먼트·광고 업계에서 10년 일한 대표 유호가 연출해요.',credits:'2026 한국지속가능발전학회 유스업(Youth UP!) SDGs 공모전 숏츠 부문 대상 「잠깐」 · 2026 CTS 국제 AI 단편영화 제작지원사업 최종 선정 「문 밖에 서서」 · 2026 서울로미디어캔버스 단편 애니메이션 공모 당선 「다리가 기억하는 것」(2026년 12월~2027년 2월 서울로미디어캔버스 전시) · 넷플릭스 공개 「보라! 데보라」 1화 오프닝 시퀀스 출연 · tvN 「코미디빅리그」 코너 출연 · 웹드라마 「알바왕 98과 99사이」 주연(페이스북 조회수 1,000만 회) · 부활 「너의 모습」 뮤직비디오 주연'},features:[['컷마다 장면 먼저','대표 그림 한두 장이 아니라 들어갈 모든 컷을 완성 화질로 먼저 보여 드려요. 장면 이미지는 그 컷의 첫 화면이라 움직이는 동안 작은 부분은 달라질 수 있고, 제품·로고·글자는 합성이라 달라지지 않아요.'],['출연자는 캐스팅','이름과 얼굴이 정해진 AI 모델 21명 가운데 고르시면 다음 편도 같은 모델과 같은 자막 규격으로 이어요.'],['진행·시안·승인','초대받은 프로젝트가 어느 단계인지 보고, 시안의 버전·장면마다 의견을 남겨요. 마지막 시안을 승인하면 승인한 버전과 시각이 남고, 최종 파일을 받을 수 있어요.']]},
};
for(const benefit of MEMBER_BENEFITS){
  // 화면 안에 들어가는 것(내 성향 — 11-13부터 맞춤 정보, AI 구독 관리 — 솔리오)은 그 화면 안에서만 열리며 앱 목록·실행 권한과 연결하지 않는다.
  // 10-14 insight가 이 조건 없이 아래 마지막 분기로 떨어져 「가족 앨범」 이름의 앱으로 목록에 들어갔었다.
  if(benefit.embedded)continue;
  if(benefit.id==='care'){
    APPS.care={name:'SYNK 플레저',short:'플레저',icon:benefit.asset,category:'DATES · LEDGER · CONTACT',description:benefit.headline,cover:benefit.asset,alt:benefit.alt,caption:'RELATIONSHIP CARE · WEB',stage:'preview',previewLabel:'웹에서 열림',audience:'생일·경조사와 연락을 챙기고 싶은 사람',keywords:'플레저 챙김 관계 생일 경조사 기념일 결혼 부고 연락 말투 녹음 대화',summary:benefit.description,boundary:benefit.availability,features:benefit.steps.map(step=>[step.title,step.body])};
    continue;
  }
  if(benefit.id==='fortune'){
    APPS.fortune={name:'SYNK 무료 운세',short:'무료 운세',icon:benefit.asset,category:'TODAY · TAROT · SAJU',description:benefit.headline,cover:benefit.asset,alt:benefit.alt,caption:'SYNK FOR YOU · WEB',stage:'preview',previewLabel:'웹에서 열림',audience:'재미로 운세를 보고 싶은 사람',keywords:'운세 무료 오늘 이번주 별자리 zodiac horoscope 한국 사주 saju 만세력 생년월일 출생시각 일간 오행 행운 색 숫자 일상 계정 저장 보관함 메모 실천 기록 내보내기',summary:benefit.description,boundary:benefit.availability,features:benefit.steps.map(step=>[step.title,step.body])};
    continue;
  }

}
// Division colours: docs/디자인_토큰.json, SNS키트/README.md and approved palette.
// Studio and SHIFT are workroom features in Messenger, not separate apps.
export const BRAND_PRESENTATION={
  world:{brand:'LAB · 학생',accent:'#F96859',ink:'#AE322A'},
  messenger:{brand:'SYNK · 팀',accent:'#000000',ink:'#000000'},
  teacher:{brand:'LAB · 교사',accent:'#F96859',ink:'#AE322A',icon:'teacher-cover.png',cover:'teacher-object.webp',alt:'수업 내용을 정리한 코럴색 펠트 발표 보드와 연단'},
  path:{brand:'PATH · 한국 유학 준비',accent:'#526956',ink:'#526956',icon:'path-cover.png',cover:'path-vr-felt.webp',alt:'초록 펠트 VR 고글'},
  pulse:{brand:'PULSE · AI 광고 제작',accent:'#99295D',ink:'#99295D',icon:'pulse-cover.png',cover:'pulse-object.webp',alt:'작품을 담은 베리색 펠트 레코드와 사용 범위 서류'},
  care:{brand:'SYNK · 회원 혜택',accent:'#3D6BC9',ink:'#24448C'},
  fortune:{brand:'SYNK · 회원 혜택',accent:'#F5C445',ink:'#7E5A10'},
};
// 2026-10-06 platform redesign: each app is shown as a big Hangul word (the homepage 싱ㅋ idea)
// and a one-syllable tile. Display only; ids, names and entitlements are unchanged.
const DISPLAY_WORDS={world:['월드','월'],messenger:['워크\n스페이스','워'],teacher:['내 수업','수'],path:['패스','패'],pulse:['펄스','펄'],care:['플레저','플'],fortune:['운세','운']};
// 회원 혜택 목록에서 내린 것(10-30 무료 운세)은 앱 칸이 없으니 꾸밈도 건너뛴다.
for(const [id,presentation] of Object.entries(BRAND_PRESENTATION)){if(!APPS[id])continue;const short=String(APPS[id].short||APPS[id].name),[word,mark]=DISPLAY_WORDS[id]||[short,short.slice(0,1)];Object.assign(APPS[id],presentation,{word,mark});}
export const APP_IDS=Object.keys(APPS);
// 3차 A 진열대(2026-11-08): 회색 선반 위에 세우는 물건은 모두 누끼다. 흰 바탕 사진 표지였던 PULSE · 교사도
// 지금 그림을 오린 누끼(pulse-object · teacher-object)로 바꿨다. 그림 색은 다시 칠하지 않는다.
export function appArt(id){const cover=APPS[id]?.cover;return cover?{src:'/assets/launcher/'+cover,alt:APPS[id].alt||''}:null;}
export function josa(word,withFinal,withoutFinal){const text=String(word||'').replace(/[^가-힣A-Za-z0-9]+$/,''),last=text.at(-1)||'';if(/[가-힣]/.test(last))return ((last.charCodeAt(0)-0xAC00)%28?withFinal:withoutFinal);return /[LMNlmn136780]$/.test(last)?withFinal:withoutFinal;}
// 목록에서 잠시 내린 앱(10-30 무료 운세). 화면·새 기록에는 안 나오지만, 이미 저장된 기록을 읽고 지키는 검사에서는 아는 앱으로 친다.
export const PAUSED_APP_IDS=Object.freeze(['fortune']);
export function clientRows(snapshot=[],{native=true}={}){return APP_IDS.map(id=>{const app=APPS[id];if(app.stage==='planned')return {id,status:'planned',canLaunch:false,reason:'PRODUCT_PLANNED'};if(app.stage==='preview')return {id,status:'preview',canLaunch:false,reason:'LOCAL_PREVIEW'};return snapshot.find(row=>row?.id===id)||{id,status:'unavailable',reason:native?'CHECKING':'BROWSER_PREVIEW'};});}
export function matchesLibrary(id,{search='',filter='all',favorites=[],client,teacherAvailable=false}={}){const app=APPS[id];if(!app)return false;const text=[app.name,app.keywords,app.audience,app.summary,...(id==='messenger'&&teacherAvailable?[APPS.teacher.name,APPS.teacher.keywords,APPS.teacher.summary]:[])].join(' ').toLowerCase();if(search.trim()&&!text.includes(search.trim().toLowerCase()))return false;if(filter==='installed'&&!client?.canLaunch)return false;if(filter==='favorites'&&!favorites.includes(id))return false;if(filter==='planned'&&app.stage!=='planned')return false;if(filter==='development'&&app.stage==='planned')return false;return true;}
export function bytes(value){if(!Number.isFinite(value)||value<0)return '—';if(value<1024)return `${value} B`;if(value<1024**2)return `${(value/1024).toFixed(1)} KB`;return `${(value/1024**2).toFixed(1)} MB`;}
export function statusLabel(client){if(!client)return '확인 중';if(APPS[client.id]?.stage==='planned'||client.status==='planned')return '준비 중';if(client.publicWebAvailable===true&&['care','fortune','path'].includes(client.id))return '웹에서 열림';if(APPS[client.id]?.stage==='preview'||client.status==='preview')return APPS[client.id]?.previewLabel||'교사·기관용 미리보기';if(client.reason==='CHECKING')return '확인 중';if(client.reason==='BROWSER_PREVIEW')return 'PC 앱에서';if(client.canLaunch)return client.updateAvailable?'업데이트 가능':'설치됨';if(client.status==='not-installed')return '설치되지 않음';if(client.reason==='INVALID_INSTALLATION')return '다시 설치 필요';return '준비 중';}
export function primaryAction(client,{native=true,busy=false,teacherPreviewAvailable=false,productPreviewsAvailable=[],publicAppsAvailable=[]}={}){
  if(client?.id&&!APP_IDS.includes(client.id))return {label:'이용할 수 없음',action:'none',disabled:true};
  if(client?.id==='pulse')return {label:'PULSE 열기',action:'pulse-app',disabled:busy};
  if(busy)return {label:'확인 중…',action:'none',disabled:true};
  if(APPS[client?.id]?.stage==='planned'||client?.status==='planned')return {label:'준비 중',action:'none',disabled:true};
  if(client?.id==='teacher')return native&&teacherPreviewAvailable?{label:'내 수업 열기',action:'teacher-preview',disabled:false}:{label:'내 수업 준비 중',action:'none',disabled:true};
  if(client?.id==='path'&&native&&Array.isArray(publicAppsAvailable)&&publicAppsAvailable.includes('path'))return {label:'PATH 열기',action:'public-web',disabled:false};
  if(['path','care','fortune'].includes(client?.id)){
    if(native&&Array.isArray(productPreviewsAvailable)&&productPreviewsAvailable.includes(client.id))return {label:APPS[client.id].short+' 열기',action:'product-preview',disabled:false};
    if(native&&['care','fortune'].includes(client.id)&&Array.isArray(publicAppsAvailable)&&publicAppsAvailable.includes(client.id))return {label:'웹에서 열기',action:'public-web',disabled:false};
    return {label:native?'준비 중':'PC 앱에서만',action:'none',disabled:true};
  }
  if(!native)return {label:'PC 앱에서 설치',action:'none',disabled:true};
  if(!client)return {label:'확인 중…',action:'none',disabled:true};
  if(client.canLaunch)return {label:({world:'SYNK LEVEL',messenger:'워크스페이스'})[client.id]?({world:'SYNK LEVEL',messenger:'워크스페이스'})[client.id]+' 열기':'열기',action:'launch',disabled:false};
  const installer=client.installer||{};
  if(installer.status==='preparing')return {label:'설치 파일 준비 중',action:'none',disabled:true};
  if(installer.status==='opening')return {label:'설치 파일 확인 중',action:'none',disabled:true};
  if(installer.status==='installer-opened')return {label:'설치 상태 확인',action:'refresh',disabled:false};
  if(installer.canOpen)return {label:'설치 시작',action:'open',disabled:false};
  if(installer.canPrepare)return {label:installer.status==='error'?'다시 준비':'설치 준비',action:'prepare',disabled:false};
  return {label:'준비 중',action:'none',disabled:true};
}
export function installerLabel(installer={}){return ({idle:'설치 가능',preparing:'설치 파일 준비 중',opening:'설치 프로그램 여는 중',ready:'설치 파일 준비됨','installer-opened':'설치 창 열림',cancelled:'준비 취소됨',error:'설치 파일 준비 실패',unavailable:'설치 파일 없음'})[installer.status]||'설치 파일 없음';}
export function progressValue(installer={}){if(Number.isFinite(installer.progress))return Math.max(0,Math.min(installer.status==='preparing'?99:100,installer.progress));const total=Number(installer.totalBytes),done=Number(installer.transferredBytes);return total>0&&Number.isFinite(done)?Math.max(0,Math.min(installer.status==='preparing'?99:100,done/total*100)):0;}
export function parsePreferences(raw){
  try{
    const value=JSON.parse(raw),activeId=id=>id==='partners'?'pulse':id;
    const selected=activeId(value?.selected),favorites=Array.isArray(value?.favorites)?value.favorites.map(activeId):[];
    return {selected:APP_IDS.includes(selected)?selected:'world',favorites:[...new Set(favorites)].filter(id=>APP_IDS.includes(id)),density:value?.density==='compact'?'compact':'comfortable',lastLaunch:Object.fromEntries(APP_IDS.map(id=>[id,APPS[id].stage!=='planned'&&Number.isFinite(value?.lastLaunch?.[id])&&value.lastLaunch[id]>0&&value.lastLaunch[id]<=8640000000000000?value.lastLaunch[id]:null]))};
  }catch{return {selected:'world',favorites:[],density:'comfortable',lastLaunch:{}};}
}
