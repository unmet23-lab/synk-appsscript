import {esc,prose,safeUrl,saveUrl,downloadName,stamp,clock,day,keepDots} from './api.mjs';
import {deliverablesView} from './deliverables-view.mjs';
import {samplesPanel,animaticPanel,draftKitPanel} from './preview-view.mjs';
import {feedbackRoundsPanel,feedbackRoundsColumn,feedbackRoundSheet} from './feedback-rounds-view.mjs';
import {fixedOf} from './fixed-look.mjs';
import {confirmationScope,previewApprovalState,underlyingStatus,TEAM_REVIEW_REASON} from './production-context.mjs';
import {kickoffView} from './kickoff-view.mjs';
import {changesView} from './changes-view.mjs';
import {scheduleView} from './schedule-view.mjs';
import {sceneRequestsSummary,sceneRequestView} from './scene-requests-view.mjs';
import {strategyView,strategySummary,strategyHistory,strategyConfirmDialog,strategyNext,sceneStrategyFields,sceneStrategyContext,sceneDurationNote} from './strategy-view.mjs';
import {FINISHED_FILMS,filmLine,filmNote,filmsView,hasFinishedFilms,filmTitle} from './films-view.mjs';
import {arrow} from './film-home.mjs';
import {entryView,roomView,roomHead,exampleHead,draftView,directionView as directionScreen,journalView,briefView,headBrief,whoMark,HEAD_ICON,shareLine,addonsCard,roomCopy} from './film-views.mjs';
import {keepDay,usesRoom,roomModel,roomState,roomStage,roomTab,draftModel,deskModel,draftSendOpen,deskQueue,journalModel,journalNew,staffBoard,marketingLine,peopleRequests,openRequest,mainFinal,finalGroups,inCurrentBundle,awaitsNewFinal,payAccount,payCardUrl,payGuideParts,payTriesAccount,replyText} from './room-view.mjs';
import {ACTIVE_ROSTER_MODELS,rosterWith} from './casting-catalog.mjs';
import {MODEL_LINES,PACKAGES,BOLD,noticeLabel,ratioOf} from './request-data.mjs';
import {t,k} from './i18n.mjs';
import {BONUS_PRACTICE_URL} from './bonus-plan.mjs';
import {localeMenu} from './locale-menu.mjs';
import {decideSlide} from './slide-decide.mjs';
import {giftRows,giftState} from './room-door.mjs';
// 방향 제안의 「비슷한 작품 id」 칸(11-09): 완성 광고 목록에서 고르게 한다 — 손님에게는 그 작품이 「비슷한 작품 보기」로 보인다.
const WORK_IDS=()=>'<datalist id="pulse-work-ids">'+FINISHED_FILMS.map(film=>'<option value="'+esc(film.id)+'">'+esc(film.title)+' · '+esc(filmLine(film))+'</option>').join('')+'</datalist>';

// 번역(다국어 판 2): 의뢰 흐름 손님 길(머리 · 고객 방 · 영상 확인 · 납품 · 완성 광고 · 알림함 · 대화상자)의 글만 t()로 옮긴다.
// 옛 탭(의뢰 흐름이 아닌 프로젝트) · 체험 · 직원 화면의 글은 한국어 그대로 두고 i18n-skip으로 표시한다. 한국어 결과 바이트는 그대로다.
// 실제 의뢰는 synk.im/studio(광고 쪽 · 「광고 의뢰하기」에서 이 앱의 의뢰서로)로 보낸다 — 초대 없이 들어온 예비 고객과 체험을 마친 사람이 갈 곳(11-02, 옛 /pulse/는 11-30에 지움).
export const PULSE_INQUIRY_URL='https://synk.im/studio/';
// 체험에서만 쓴다(체험은 영어에서 숨긴다).
const inquiryLink=(cls='inquiry-link')=>`<a class="${cls}" href="${PULSE_INQUIRY_URL}" target="_blank" rel="noopener noreferrer">영상 제작 문의하기 <span aria-hidden="true">↗</span><span class="sr-only"> (새 탭)</span></a>`; // i18n-skip

// 밝은 스튜디오 판 · 작업물이 주인공인 틀(2026-10-17): 얇은 머리 막대(프로젝트·단계·전달일) · 왼쪽 단계 레일(휴대폰은 접는 한 줄) · 처음 현황판(지금 할 일 = 그 단계의 실제 작업물을 크게) · 영상 승인은 아래 떠 있는 막대.
// data-action·data-form·필드 이름·id는 app.mjs와 시험이 쓰는 계약이라 그대로 둔다.
// 옛 탭 이름 · 단계 이름 · 단계 머리 글은 옛 흐름(의뢰 흐름이 아닌 프로젝트)과 직원 화면만 쓴다 — 한국어 그대로.
// i18n-skip-start
export const tabs=[['strategy','01','제작 설계'],['direction','02','취향 보드'],['concepts','03','콘셉트 비교'],['storyboard','04','장면 구성'],['review','05','영상 확인'],['history','06','이력·납품']];
const stages={received:'접수',planning:'내용·일정 협의',producing:'제작 중',review:'시안 확인',delivered:'최종 전달',archived:'보관됨'};
// 단계 정보: 단계 머리의 두 줄 제목·설명, 작업물이 아직 없을 때 현황판에 놓는 펠트 물건(화면마다 다르게).
const STAGE={
  strategy:{no:'01',en:'CREATIVE STRATEGY',word:'설계',art:'stage-strategy',w:387,h:397,title:['만들기 전에,','같은 목표를 봐요.'],text:'아는 내용만 적고 나머지는 비워 둬도 괜찮아요. 메시지·근거·행동은 담당자가 정리해서 제안해요.'},
  direction:{no:'02',en:'REFERENCE BOARD',word:'취향',art:'stage-direction',w:443,h:379,title:['어떤 광고를','떠올리고 있나요?'],text:'좋아하는 느낌과 꼭 담을 이야기를 알려 주세요. 참고자료는 어디가 좋은지 한 줄만 적어 줘도 큰 도움이 돼요.'},
  concepts:{no:'03',en:'CONCEPTS',word:'콘셉트',art:'stage-concepts',w:226,h:344,title:['같은 목표,','다른 표현.'],text:'이미지와 이야기를 나란히 비교해 보세요. 고른 콘셉트와 의견은 담당자에게 그대로 전달돼요.'},
  storyboard:{no:'04',en:'STORYBOARD',word:'장면',art:'stage-storyboard',w:403,h:391,title:['광고의 흐름을','미리 보세요.'],text:'장면마다 무엇을 보여 주고 어떤 문구가 나오는지 확인해 주세요. 그림이 아직 없는 장면도 설명으로 먼저 볼 수 있어요.'},
  review:{no:'05',en:'VIDEO REVIEW',word:'영상',art:'stage-review',w:383,h:416,title:['이제 영상으로','확인해요.'],text:'영상을 멈추고 의견을 쓰면 그 장면의 시간이 같이 붙어요. 수정본은 이전 시안과 나란히 볼 수 있어요.'},
  history:{no:'06',en:'DELIVERY & HISTORY',word:'납품',art:'stage-history',w:404,h:372,title:['함께 정한 이야기가','남아요.'],text:'고른 것과 남긴 의견, 승인한 시안, 최종 파일이 모두 여기 모여 있어요.'},
  manage:{no:'↗',en:'PROJECT SETTINGS',word:'관리',art:'',title:['고객과의 약속을','정리해요.'],text:'단계와 전달일, 고객이 다음에 할 일을 적고 초대 링크를 만들어요.'},
  // 완성 광고(2026-10-22): 제작 단계가 아닌 따로 된 공간. 단계 진행·막대에 세지 않는다.
  films:{no:'',en:'FINISHED FILMS',word:'완성',art:'',title:['SYNK가 끝까지','만든 광고예요.'],text:'기획부터 마지막 편집까지 마친 작품만 모았어요. 새 광고가 완성되면 여기에 더해요.'}
};
// i18n-skip-end
// 결제 확인 창의 운영판 칸(운영 조각 8-A — 서버가 paymentLedger를 알릴 때만): 받은 곳 · 금액(요청 금액이 있으면 그것으로) · 실수령(선택).
// 금액을 비우면 운영판이 「금액 없음」으로 따로 센다. 숫자는 원 단위 정수 — 서버가 범위를 다시 본다(1만~1억 원, 실수령은 금액 이하).
const payLedgerFields=item=>`<fieldset class="field desk-pay-channel"><legend>받은 곳</legend><label class="desk-check"><input type="radio" name="channel" value="direct" checked><span>직접(계좌, 카드)</span></label><label class="desk-check"><input type="radio" name="channel" value="kmong"><span>크몽</span></label></fieldset>${Array.isArray(item.amounts)&&item.amounts.length>1?field(`받은 금액(원) · 이번에 ${item.amounts.map(won=>`${Number(won).toLocaleString('ko-KR')}원`).join(', ')}으로 안내했어요. 실제로 받은 금액을 적어 주세요`,'amount','','number',{required:true,attrs:'min="10000" max="100000000" step="1" inputmode="numeric"'}):item.requested?field(`받은 금액(원) · 요청한 ${Number(item.requested).toLocaleString('ko-KR')}원과 다르게 받았으면 고쳐 주세요`,'amount',String(item.requested),'number',{required:true,attrs:'min="10000" max="100000000" step="1" inputmode="numeric"'}):field('확인 금액(원) · 비우면 운영판에 「금액 없음」으로 따로 세요','amount',Number.isSafeInteger(item.amount)?String(item.amount):'','number',{attrs:'min="10000" max="100000000" step="1" inputmode="numeric"'})}${field('실수령(원) · 선택 — 수수료를 뺀 받은 돈','net','','number',{attrs:'min="0" max="100000000" step="1" inputmode="numeric"'})}`; // i18n-skip
const field=(label,name,value='',type='text',{required=false,max=3000,placeholder='',help='',attrs=''}={})=>`<label class="field">${esc(label)}${type==='textarea'?`<textarea name="${esc(name)}" rows="3" maxlength="${max}" placeholder="${esc(placeholder)}" ${required?'required':''}>${esc(value)}</textarea>`:`<input name="${esc(name)}" type="${type}" value="${type==='file'?'':esc(value)}" ${type==='file'?'accept="image/png,image/jpeg"':`maxlength="${max}"`} placeholder="${esc(placeholder)}" ${required?'required':''} ${attrs}>`}${help?`<small>${esc(help)}</small>`:''}</label>`;
const btn=(text,action,extra='',cls='')=>`<button type="button" class="button ${cls}" data-action="${esc(action)}" ${extra}>${esc(text)}</button>`;
const submit=(text=t('저장'))=>`<button type="submit" class="button primary" data-mutate>${esc(text)}</button>`;
const targetAttrs=(id)=>`data-id="${esc(id)}"`;
const imageSource=item=>safeUrl(item?.media?.url||item?.imageUrl||'',{media:!!item?.media});
const emptyVisual=label=>`<div class="empty-visual"><div><svg viewBox="0 0 40 40" aria-hidden="true"><rect x="3" y="5" width="34" height="29" rx="4"/><circle cx="13" cy="14" r="3"/><path d="m4 28 9-8 7 6 6-10 10 14"/></svg>${esc(label)}</div></div>`;
const visual=(item,cls='concept-image')=>imageSource(item)?`<button type="button" class="${cls}" data-action="image" data-src="${esc(imageSource(item))}" data-label="${esc(item.title||item.label||'참고 이미지')}"><img src="${esc(imageSource(item))}" alt="${esc(item.title||item.label||'참고 이미지')}" loading="lazy" referrerpolicy="${new URL(imageSource(item)).origin!==location.origin?'origin':'no-referrer'}"></button>${item.imageUrl&&safeUrl(item.imageUrl)?`<a class="text-button image-source-link" href="${esc(safeUrl(item.imageUrl))}" target="_blank" rel="noopener noreferrer">원본 이미지 열기 ↗</a>`:''}`:emptyVisual('이미지를 준비하고 있어요'); // i18n-skip
// 단계 머리는 projectView의 포스터가 맡는다. 탭 안에는 제작자용 도구 단추만 남긴다.
export {downloadName};
const tools=action=>action?`<div class="stage-tools">${action}</div>`:'';
const pageIntro=(eyebrow,title,description,action='')=>`<header class="section-intro page-intro"><div><span class="eyebrow">${esc(eyebrow)}</span><h2>${esc(title)}</h2><p>${esc(description)}</p></div>${action}</header>`;
const studio=p=>p?.studio||{preferences:{},assets:[],references:[],concepts:[],scenes:[],sceneReviews:[],comments:[]};
const isImage=asset=>asset?.mimeType?.startsWith('image/');
// 직원 편집 칸(자료 · 공개 범위) — 직원 화면만 쓴다.
// i18n-skip-start
const assetFields=(s,item={})=>`${field('새 이미지 올리기','file','','file',{help:'PNG·JPEG, 100MB까지. 이미 올린 이미지는 아래에서 다시 고를 수 있어요.'})}<label class="field">이미 올린 이미지<select name="assetId"><option value="">선택하지 않음</option>${(s.assets||[]).filter(isImage).map(a=>`<option value="${esc(a.id)}" ${item.assetId===a.id?'selected':''}>${esc(a.fileName)}</option>`).join('')}</select></label>${field('또는 이미지 주소','imageUrl',item.imageUrl||'','url',{max:2000,placeholder:'https://…',help:'고객도 열 수 있는 주소여야 해요.'})}`;
const visibility=value=>`<label class="field">공개 범위<select name="visibility"><option value="internal" ${value!=='customer'?'selected':''}>제작자만 보기 · 준비 중</option><option value="customer" ${value==='customer'?'selected':''}>고객에게 보이기</option></select></label>`;
// 체험 머리 · 직원 이름표 — 체험은 영어에서 숨기고 직원 화면은 한국어다.
const demoHeader=()=>'<span class="tag berry demo-tag">고객 체험</span>'+btn('처음부터','demo-reset','','quiet')+'<a class="button quiet" href="./">체험 나가기</a>';
const STAFF_HEAD={space:'작업실',projects:'제작 보드',performance:'성과 · 매출',admin:'관리',results:'결과',ledger:'운영판',brands:'고객 브랜드',roster:'채널 명단',notify:'알림',logout:'로그아웃',install:'앱 설치',intake:'새 의뢰',open:'받는 중',pause:'쉬기',paused:'접수 쉬는 중'};
// 직원 머리 띠(통합 작업실 · 2026-12-07): 검정 띠 하나에 갈 곳 셋(제작 보드 · 성과 · 매출 · 관리)과 알림 · 새 의뢰 접수 스위치를 둔다.
// 스위치는 어느 직원 화면에서나 보인다(잊고 쉬어 둔 채 판매가 멈추지 않게). 바꾸기는 관리자만 — 「쉬기」는 첫 화면에 쉬는 칸을 열고(폼은 본문에 둬야 실시간 갱신에 쓰던 글이 남는다),
// 쉬는 동안 「받는 중」은 그 자리에서 다시 받는다. 크루에게는 상태 글만 보인다.
const staffNotify=s=>{const n=s.live?.unreadCount||0;return `<button type="button" class="button quiet notify-button staff-tab" data-action="notifications" aria-controls="pulse-notifications" aria-expanded="${String(!!s.live?.open)}">${staffNotifyLabel(n)}</button>`;};
export const staffNotifyLabel=n=>`<span>${STAFF_HEAD.notify}</span>${n?`<b class="staff-count">${esc(n)}</b><span class="sr">개 새 소식</span>`:''}`;
function staffIntakeHead(s){
  const c=s.staffIntake;if(!c||!s.user)return '';
  const paused=c.state==='paused';
  if(!c.canEdit)return `<span class="staff-intake is-readonly${paused?' is-paused':''}" data-intake-head><span class="staff-intake-label">${STAFF_HEAD.intake}</span><span class="staff-intake-now">${paused?STAFF_HEAD.paused:STAFF_HEAD.open}</span></span>`;
  return `<div class="staff-intake${paused?' is-paused':''}" role="group" aria-label="새 의뢰 접수" data-intake-head><span class="staff-intake-label">${STAFF_HEAD.intake}</span><button type="button" class="staff-intake-on" aria-pressed="${String(!paused)}"${paused?' data-action="intake-open" data-mutate':''}>${STAFF_HEAD.open}</button><button type="button" class="staff-intake-off" data-action="intake-sheet" aria-pressed="${String(paused)}" title="${paused?'쉬는 안내 · 다시 여는 날 고치기':'새 의뢰 쉬기'}">${STAFF_HEAD.pause}</button></div>`;
}
function staffHeader(s){
  // 앱 설치는 로그인 전에도 둔다(PC 앱 창은 설치 안내가 없다). 아이콘은 staff.css가 그리고 글은 단추 이름으로 남는다(좁은 폭에서는 글을 숨긴다).
  const install=s.desktopApp?'':btn(STAFF_HEAD.install,'install',`title="${STAFF_HEAD.install}"`,'quiet install-button');
  if(!s.user)return install; // 로그인 전: 띠 설명 글 「작업실」(app.mjs)이 이름표를 대신한다.
  const home=!s.project&&!s.brands&&!s.ledger&&!s.board&&!s.roster&&!s.admin,perf=!s.project&&(!!s.board||!!s.ledger),adm=!s.project&&(!!s.admin||!!s.brands||!!s.roster),me=[...(s.user.name||STAFF_HEAD.space)][0];
  return `<nav class="staff-nav" aria-label="작업실">${btn(STAFF_HEAD.projects,'projects',home?'aria-current="page"':'','quiet staff-tab')}${btn(STAFF_HEAD.performance,'results-board',perf?'aria-current="page"':'','quiet staff-tab')}${btn(STAFF_HEAD.admin,'admin',adm?'aria-current="page"':'','quiet staff-tab')}${staffNotify(s)}</nav>${staffIntakeHead(s)}${install}<span class="staff-me" title="${esc(s.user.name||'')}" aria-hidden="true">${esc(me)}</span><span class="user-label small">${esc(s.user.name||STAFF_HEAD.space)}</span>${btn(STAFF_HEAD.logout,'logout','','quiet staff-logout')}`;
}
// i18n-skip-end
// PC 앱의 PULSE 창(s.desktopApp)은 앱 설치·기기 알림을 쓸 수 없어 설치 안내 단추를 두지 않는다. 새 소식은 「알림」(앱 안 알림)으로 본다.
// 언어 메뉴는 손님 머리 끝에 — 첫 화면과 의뢰 흐름 손님만(옛 흐름 프로젝트 · 직원 화면은 한국어). 허락 언어가 하나면 빈 글자다.
// 의뢰 흐름 손님 방(2판 ①, 11-24): 머리 오른쪽은 아이콘 셋 — 「의뢰서」(서랍) · 「나눈 말」 · 「더 보기」(SYNK 작품 · 마케팅 성과 · 인플루언서 광고 · 내 모델 · 알림 · 앱 설치 · 언어).
export function header(s){if(s.shareView)return '';if(s.demo)return demoHeader();if(s.mode==='staff')return staffHeader(s);if(s.project&&isCustomerRoom(s))return headBrief(!!s.briefOpen)+headJournal(s)+headMore(s);return `${s.desktopApp?'':btn(t('앱 설치'),'install','','install-button')}${!s.project?`<a class="button quiet creator-link" href="https://workspace.synk.im/pulse-app/?mode=staff" target="_blank" rel="noopener noreferrer">${esc(t('제작자 공간 ↗'))}</a>`:''}${s.project?btn(s.live?.unreadCount?t('알림 {count}',{count:s.live.unreadCount}):t('알림'),'notifications','aria-controls="pulse-notifications" aria-expanded="'+String(!!s.live?.open)+'"','quiet notify-button'):''}${s.project&&!isCustomerRoom(s)?'':localeMenu()}`;}
// 머리 막대 가운데: 열린 프로젝트의 이름·지금 단계·전달 예정일(app.mjs가 #header-crumb에 넣는다).
// 의뢰 흐름 손님(판 3, 11-08): 머리 하나 — 프로젝트 이름(내 광고 방으로) · 접수 번호 · 단계 다섯. 화면 안에는 단계 줄을 두지 않는다.
// 오른쪽 「나눈 말」(판 3b): 새 말 숫자(이 기기에서 일지를 본 뒤 온 담당자 줄) · 답할 되묻기가 있으면 점. 누르면 그 화면의 일지로.
export const headJournal=(s,j=journalModel(s.project))=>{const n=journalNew(j,s.journalSeen),ask=j.pinned.asks.length;return `<button type="button" class="sx-head-ask sx-head-icon" data-room-do="journal" aria-controls="room-journal" data-journal-count>${HEAD_ICON.talk}<span>${esc(t('나눈 말'))}</span>${n?` <b class="sx-no">${n}</b><span class="sr">${esc(t('개 새 말',{count:n}))}</span>`:''}${ask?`<i class="sx-head-dot" aria-hidden="true"></i><span class="sr">${esc(t(', 답할 것이 있어요'))}</span>`:''}</button>`;};
// 「더 보기」 차림(2판 ①): 누르면 아래로 작은 목록(aria-expanded). 열림은 s.moreOpen — 머리(#header-actions)는 render()와 앱 설치 안내가 통째로 다시 쓴다.
// 입구 조건은 지금 그대로다(SYNK 작품 · 스위치가 켜진 손님의 마케팅 성과 · 인플루언서 광고 · 스위치 myModels가 켜진 손님의 내 모델). 앱 설치는 PC 앱 창에서 뺀다.
// 알림 · 인플루언서 광고(값 안내가 온 의뢰)에 새 것이 있으면 아이콘에 다홍 점 하나(알림 수가 바뀌면 app.mjs renderLive가 점만 고친다).
// 내 모델은 위 인물 칸이 이미 「내 모델 열기」를 그린 방(브랜드 회원 · 다시 쓰기 — 인물이 끝난 방은 빼고)에서는 두지 않는다(판 4 운영 시험 P3 · 최종 검수 F4 그대로).
const keptModels=s=>{const p=s.project,persona=roomModel(p).persona,mine=s.keep?.projectId===p.id?s.keep.state:'';return persona?persona.turn!=='end'&&['member','reuse'].includes(mine):mine==='reuse';};
export const moreNew=s=>!!s.live?.unreadCount||isCustomerRoom(s)&&peopleOn(s)&&peopleRequests(s.project).some(item=>item.status==='quoted');
export function headMore(s){
  const open=!!s.moreOpen,info=roomInfo(s),p0=s.project?.mail,here=roomTab(s.tab),go=(id,label)=>`<button type="button" class="sx-more-item${here===id?' is-now':''}" data-room-go="${id}"${here===id?' aria-current="page"':''}>${esc(label)}</button>`;
  const items=[info.films&&go('films',t('SYNK 작품')),info.marketing&&go('marketing',t('마케팅 성과')),info.people&&go('people',t('인플루언서 광고')),
    s.mode==='customer'&&!s.demo&&s.myModelsOn===true&&!keptModels(s)&&`<button type="button" class="sx-more-item" data-room-do="my-models">${esc(t('내 모델'))}</button>`,
    btn(s.live?.unreadCount?t('알림 {count}',{count:s.live.unreadCount}):t('알림'),'notifications','aria-controls="pulse-notifications" aria-expanded="'+String(!!s.live?.open)+'"','quiet notify-button sx-more-item'),
    s.mode==='customer'&&!s.demo&&(p0?.ask===true||p0?.change===true)&&`<button type="button" class="sx-more-item" data-action="mail-leave">${esc(p0.mailOn?t('소식 받는 메일'):t('메일로 소식 받기'))}</button>`,
    !s.desktopApp&&btn(t('앱 설치'),'install','','install-button sx-more-item'),localeMenu()].filter(Boolean);
  return `<div class="sx-head-more"><button type="button" class="sx-head-icon" data-room-do="more" aria-expanded="${open?'true':'false'}" aria-controls="room-more">${HEAD_ICON.more}<span>${esc(t('더 보기'))}</span><i class="sx-head-new" data-more-new aria-hidden="true"${moreNew(s)?'':' hidden'}></i></button><div class="sx-more" id="room-more"${open?'':' hidden'}>${items.join('')}</div></div>`;
}
export function headerCrumb(s){if(s.shareView)return '';const p=s.project;if(!p)return '';if(isCustomerRoom(s))return roomHead(roomInfo(s),{tab:s.tab});return `<b class="crumb-title">${esc(p.title)}</b>${p.studio?.request?.number?`<span class="crumb-no mono">${esc(p.studio.request.number)}</span>`:''}<span class="crumb-stage stage-${esc(p.stage)}">${esc(stages[p.stage]||p.stage)}</span>${p.dueDate?`<span class="crumb-due">전달 예정 <time datetime="${esc(p.dueDate)}">${esc(day(p.dueDate))}</time></span>`:''}`;} // i18n-skip
// 12-15 첫 화면 겉은 흰 룩북이 기본이고, ?look=sky는 하늘 겉을 그린다(겉 비교용).
// 앱이 시작하면서 주소 꼬리를 지우므로(app.mjs) 이 모듈을 읽을 때 한 번 읽어 둔다 — app.mjs가 이 모듈을 먼저 불러온다.
const HOME_LOOK=typeof location!=='undefined'&&new URLSearchParams(location.search).get('look')==='sky'?'sky':'book';
const homeLook=()=>HOME_LOOK;
// 방을 쓰던 기기에서 켤 때 연결이 막힌 화면(app.mjs holdRoom). 기다리던 하늘 그대로라 그림이 바뀌지 않고, 글과 다시 여는 단추만 선다(12-26).
const roomHeld=()=>`<section class="loading is-held" role="alert"><span class="loading-mark"></span><h1 class="sx-display">${esc(t('프로젝트를 열지 못했어요'))}</h1><p class="sx-held-why">${esc(t('인터넷 연결을 확인한 뒤 다시 불러와 주세요.'))}</p><p class="sx-held-act"><button type="button" class="sx-go is-solid" data-action="retry"><span>${esc(t('다시 불러오기'))}</span></button><button type="button" class="sx-quiet" data-action="room-home">${esc(t('SYNK PULSE 처음으로'))}</button></p></section>`;
export function welcome(s){if(s.roomHeld)return roomHeld();return entryView({demoHref:'?demo=film',entryError:s.entryError,resume:s.requestResume,paused:s.intake?.state==='paused'||s.intake?.state==='full'?s.intake:null,custom:s.publicCustom===true,real:s.publicReal===true,look:homeLook()});}
// 직원 로그인 · 프로젝트 고르기 — 직원 화면.
// i18n-skip-start
export function login(){return `<section class="login-wrap"><div class="login-copy"><span class="eyebrow">PULSE 작업실 · 직원 전용</span><h1>고객 프로젝트를<span>여기서 준비해요.</span></h1><p class="muted">SYNK 제작자 계정으로 로그인해 주세요.</p></div><div class="login-forms"><section class="panel-card"><h3>SYNK ID로 로그인</h3><p>워크스페이스 로그인 화면이 열려요. 거기서 들어오면 이 화면으로 바로 돌아와요.</p><div class="button-row"><a class="button primary" href="/?after=pulse-staff" data-staff-login>SYNK ID로 로그인</a></div><p class="form-note">회사 비밀번호로 들어가려면 열린 화면에서 「회사 비밀번호로 로그인」을 눌러 주세요. 고객 초대 링크는 고객 화면에서 열어 주세요.</p><a class="text-button" href="./">고객 화면으로 돌아가기</a></section></div></section>`;}
// 새 의뢰 접수(운영 조각 3 · 2026-11-11 → 11-13 작업실 판): 스위치는 머리 띠(staffIntakeHead)에 늘 있고, 첫 화면에는 쉬는 동안의 베리 줄 · 쉬는 칸 · 날짜 줄의 상태만 둔다.
// 서버가 이 설정을 알 때만 그린다(app.mjs loadWorkspace). 바꾸는 것은 관리자만이고 크루에게는 상태만 보인다.
// 쉬면 공개 의뢰서의 「광고 의뢰하기」 자리에 안내가 서고 새 의뢰서 시작만 막힌다 — 쓰던 의뢰서 · 진행 중인 프로젝트는 그대로다.
// 쉬는 동안 다시 쉬기를 내면 서버가 안내 · 다시 여는 날만 바꾼다(pulse-capacity.mjs configure) — 「안내 · 날짜 고치기」가 같은 폼을 지금 값으로 연다.
const intakeDay=value=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value||'');return m?`${Number(m[2])}월 ${Number(m[3])}일`:'';};
const intakeTomorrow=()=>new Date(Date.now()+9*3600000+86400000).toISOString().slice(0,10);
function intakeParts(s){
  const c=s.staffIntake;if(!c)return {block:'',line:''};
  const paused=c.state==='paused',sheet=!!(c.canEdit&&s.intakeSheet);
  const status=paused?(c.pausedUntil?`새 의뢰를 쉬는 중 · ${intakeDay(c.pausedUntil)}에 저절로 다시 열려요`:'새 의뢰를 쉬는 중 · 다시 열 때까지 쉬어요'):c.reopened?`새 의뢰를 받는 중 · ${intakeDay(c.reopened)}에 저절로 다시 열렸어요`:'새 의뢰를 받는 중';
  const form=sheet?`<form data-form="intake-pause">${field('다시 여는 날(비우면 직접 열 때까지 쉬어요)','pausedUntil',paused?c.pausedUntil||'':'','date',{max:10,attrs:`min="${intakeTomorrow()}"`})}${field('손님에게 보일 안내(안 적어도 돼요)','pauseNote',paused?c.pauseNote||'':'','text',{max:200,placeholder:'예: 11월 셋째 주까지 제작 일정이 찼어요.'})}${field('영어 화면에 보일 안내(안 적어도 돼요)','pauseNoteEn',paused?c.pauseNoteEn||'':'','text',{max:300,placeholder:'e.g. We are fully booked until late November.',attrs:'lang="en"'})}<div class="button-row">${submit(paused?'이대로 쉬기':'접수 쉬기')}${btn(paused?'고치지 않기':'그대로 받기','intake-sheet-close')}</div></form>`:'';
  if(paused){
    const note=`손님에게 보이는 안내: ${c.pauseNote?esc(c.pauseNote):'따로 적지 않았어요(기본 문장 「지금은 잠시 접수를 쉬어요」와 다시 여는 날만 보여요).'}${c.pauseNoteEn?` · 영어 화면: ${esc(c.pauseNoteEn)}`:''}`;
    const acts=c.canEdit?`${sheet?'':btn('안내 · 날짜 고치기','intake-sheet','','quiet')}${btn('지금 다시 받기','intake-open','data-mutate','primary')}`:'<small>바꾸기는 관리자만 할 수 있어요.</small>';
    return {line:'',block:`<section class="staff-paused" data-intake aria-label="새 의뢰 접수"><div class="staff-paused-copy"><h2>${esc(status)}</h2><p>${note}</p></div><div class="staff-paused-acts">${acts}</div>${form?`<div class="staff-sheet-form">${form}</div>`:''}</section>`};
  }
  if(sheet)return {line:status,block:`<section class="staff-sheet" data-intake aria-label="새 의뢰 쉬기"><div class="staff-sheet-copy"><h2>새 의뢰 접수를 잠시 쉬어요</h2><p>쉬면 공개 의뢰서의 「광고 의뢰하기」 자리에 쉬는 안내가 서요. 쓰던 의뢰서와 진행 중인 프로젝트는 그대로예요.</p></div><div class="staff-sheet-form">${form}</div></section>`};
  return {line:status,block:''};
}
// 제작 자리(운영 조각 6-B · 2026-11-13, 서버 pulse-capacity.mjs): 첫 화면 큰 숫자 아래 한 줄 — 종류마다 제작 중/자리와 대기/자리. 숫자는 직원에게만 보인다(손님에게는 상태 · 날짜만).
// 관리자는 「자리 고치기」로 자리 수 셋과 손으로 잡은 자리(의뢰서 없이 하는 일 · 옛 흐름 건)를 고친다. 서버가 자리 몫을 알릴 때만 그린다(seatsNow).
const SEAT_KIND={video:'영상',photo:'사진'};
function seatParts(s){
  const c=s.staffIntake,now=c?.seatsNow;if(!now?.video||!now?.photo||!now?.queue)return {line:'',block:''};
  const kind=key=>{const k=now[key];return `${SEAT_KIND[key]} ${k.used}/${k.total}${k.state==='open'?'':k.state==='queue'?' 찼어요(대기로 받는 중)':' 대기까지 찼어요'}`;};
  const sheet=!!(c.canEdit&&s.seatsSheet);
  const line=`<p class="staff-seats" data-seats><span>제작 자리 · ${esc(kind('video'))} · ${esc(kind('photo'))} · 대기 ${now.queue.used}/${now.queue.total}${c.held?.length?` · 손으로 잡은 자리 ${c.held.length}`:''}</span>${c.canEdit&&!sheet?btn('자리 고치기','seats-sheet','','quiet'):''}</p>`;
  if(!sheet)return {line,block:''};
  const seats=c.seats||{},number=(label,name)=>field(label,name,String(seats[name]??''),'number',{required:true,attrs:'min="0" max="50" step="1"'});
  const held=(c.held||[]).map(item=>`<li><span>${esc(SEAT_KIND[item.kind]||item.kind)}${item.note?` · ${esc(item.note)}`:''}</span>${btn('풀기','seat-held-remove',`data-id="${esc(item.id)}" data-mutate`,'quiet')}</li>`).join('');
  const block=`<section class="staff-sheet staff-seat-sheet" data-seats aria-label="제작 자리"><div class="staff-sheet-copy"><h2>제작 자리</h2><p>결제를 확인한 건이 제작 자리를, 담당자가 확인했고 결제 전인 건(14일 안에 움직인 것)이 대기 자리를 차지해요. 제작 자리가 차면 손님의 의뢰서 첫 질문과 결제 카드에 「결제 안내는 ○일쯤」이 서고, 대기까지 차면 새 의뢰서 시작이 막혀요.</p></div><div class="staff-sheet-form"><form data-form="pulse-seats">${number('영상 제작 자리','video')}${number('사진 제작 자리','photo')}${number('대기 자리(영상 · 사진 함께)','queue')}<div class="button-row">${submit('자리 수 저장')}${btn('닫기','seats-sheet-close')}</div></form><div class="staff-held"><h3>손으로 잡은 자리 · 의뢰서 없이 하는 일이 그 종류의 제작 자리를 하나씩 차지해요</h3>${held?`<ul>${held}</ul>`:'<p>잡아 둔 자리가 없어요.</p>'}<form data-form="pulse-held"><label class="field">종류<select name="kind"><option value="video">영상</option><option value="photo">사진</option></select></label>${field('메모(꼭) · 직원만 봐요','note','','text',{required:true,max:80,placeholder:'예: 도담 건 · 의뢰서 없이 받은 일'})}<div class="button-row">${submit('자리 하나 잡기')}</div></form></div></div></section>`;
  return {line,block};
}
// 작업실 첫 화면(11-13 B안 「제작 보드」): 큰 숫자 셋(새 의뢰 · 우리 차례 · 사흘 안 전달) → 단계 다섯 칸 보드(카드마다 손님 제품 사진 · 우리 장면 그림) → 끝남 · 보관 접기.
// 나누기는 room-view.mjs staffBoard 한 곳. 휴대폰은 단계 탭 하나를 고르면 그 칸만 보인다(s.staffStage). 카드 단추는 옛 계약 그대로 data-action="open-project".
const WEEKDAY=['일','월','화','수','목','금','토'];
const kstNow=(ms=Date.now())=>new Date(ms+9*3600000);
const kstToday=()=>{const d=kstNow();return `${d.getUTCMonth()+1}월 ${d.getUTCDate()}일 ${WEEKDAY[d.getUTCDay()]}요일`;};
function staffAgo(at,now=Date.now()){
  const ms=Date.parse(at||'');if(!Number.isFinite(ms))return '';
  const minutes=Math.max(0,Math.round((now-ms)/60000)),d=kstNow(ms),today=kstNow(now).toISOString().slice(0,10),day=d.toISOString().slice(0,10),time=d.toISOString().slice(11,16);
  if(minutes<1)return '방금';if(minutes<60)return `${minutes}분 전`;
  if(day===today)return `${Math.floor(minutes/60)}시간 전`;
  if(day===kstNow(now-86400000).toISOString().slice(0,10))return `어제 ${time}`;
  return `${d.getUTCMonth()+1}월 ${d.getUTCDate()}일`;
}
// 문의가 기다린 시간(돌봄 꼬리표): 「12분째 · 3시간째 · 2일째」.
function staffSince(at,now=Date.now()){const ms=Date.parse(at||'');if(!Number.isFinite(ms))return '';const minutes=Math.max(1,Math.round((now-ms)/60000));return minutes<60?`${minutes}분째`:minutes<1440?`${Math.floor(minutes/60)}시간째`:`${Math.floor(minutes/1440)}일째`;}
// 돌봄 꼬리표(room-view careOf): 답할 문의는 어느 차례든, 소식 없이 지난 평일은 우리 차례에 이틀부터(새 의뢰는 접수 시각이 이미 보인다),
// 인플루언서 의뢰는 담당자 차례(값 안내 · 결제 요청을 보낼 차례)인 의뢰가 있을 때 — 납품한 건에서도 선다.
function staffCares(item){
  const since=item.asks?staffSince(item.askSince):'';
  return [
    item.asks?`<span class="staff-care is-ask">답할 문의 ${item.asks}${since?` · ${esc(since)}`:''}</span>`:'',
    item.addons>0?`<span class="staff-care is-ask">추가 서비스 ${item.addons}</span>`:'',
    item.uploads>0?`<span class="staff-care is-ask">통계 도착 ${item.uploads}</span>`:'',
    item.people>0?`<span class="staff-care is-ask">인플루언서 의뢰 ${item.people}</span>`:'',
    item.turn==='us'&&!item.fresh&&item.quiet>=2?`<span class="staff-care is-quiet">소식 없이 평일 ${item.quiet}일째</span>`:'',
    item.dormant?`<span class="staff-care ${item.dormantHot?'is-ask':'is-quiet'}">${item.dormantHot?'오래 대기':'안부 필요'}</span>`:'',
  ].filter(Boolean).join('');
}
const staffDue=item=>item.left===null||item.turn==='done'?'':item.left<0?`${-item.left}일 지남`:item.left===0?'오늘 전달':`D-${item.left}`;
const STAGE_SHORT={check:'확인',draft:'1차안',make:'제작',review:'영상',deliver:'납품'};
function staffCard(item){
  const due=staffDue(item),pic=item.picture?`<img src="${esc(item.picture.src)}" alt="" loading="lazy" decoding="async" data-staff-pic>`:`<span class="staff-pic-none" aria-hidden="true">${esc([...item.title.trim()][0]||'')}</span>`;
  const turn=item.turn==='us'?`<span class="staff-turn is-us"><i aria-hidden="true"></i><span><b>우리 차례</b> · ${esc(item.fresh?'의뢰서를 확인할 차례':item.state)}</span></span>`:item.turn==='done'?`<span class="staff-turn is-done"><i aria-hidden="true"></i><span><b>끝</b> · ${esc(item.state)}</span></span>`:`<span class="staff-turn is-them"><i aria-hidden="true"></i><span><b>손님 차례 · ${item.waited?`${item.waited}일째`:'오늘'}</b> · ${esc(item.state)}</span></span>`;
  const line=item.fresh?(item.missing.length?`빠진 것 ${item.missing.length} · ${item.missing[0]}`:'자동 점검 · 빠진 것 없음'):item.note;
  const cares=staffCares(item),received=item.fresh?staffAgo(item.at):'',who=[esc(item.who),received?esc(received+' 접수'):'',item.number?`<span class="mono">${esc(item.number)}</span>`:''].filter(Boolean).join(' · ');
  const card=`<button type="button" class="project-tile staff-card is-${item.turn}${item.fresh?' is-fresh':''}" data-action="open-project" data-id="${esc(item.id)}"><span class="staff-pic">${pic}${item.fresh?'<span class="staff-flag">새 의뢰</span>':''}${due?`<span class="staff-due${item.left<=2?' is-hot':''}">${due}</span>`:''}</span><span class="staff-card-t">${esc(item.title)}</span>${who?`<span class="staff-card-w">${who}</span>`:''}${turn}${cares?`<span class="staff-cares">${cares}</span>`:''}${line?`<span class="staff-card-note">${esc(line)}</span>`:''}</button>`;
  return item.dormant?`<div class="staff-card-box">${card}<button type="button" class="staff-nudge" data-action="board-nudge" data-id="${esc(item.id)}">안부 톡 복사</button></div>`:card;
}
const newProjectForm=()=>`<section class="staff-sheet" aria-label="새 프로젝트"><div class="staff-sheet-copy"><h2>새 프로젝트</h2><p>의뢰서 없이 직접 만드는 프로젝트예요. 만든 뒤 자료를 올리고 고객에게 초대코드나 링크를 보내요. 크몽에서 결제한 주문이면 아래 칸을 채워 주세요.</p></div><form class="staff-sheet-form project-create" data-form="new-project">${field('프로젝트 이름','title','','text',{required:true,max:160,placeholder:'예: 여름 신제품 30초 광고'})}${field('고객 이름 또는 회사','customerName','','text',{required:true,max:100})}${field('무엇을 함께 만들까요?','summary','','textarea',{placeholder:'이번 광고의 목적과 전달할 내용을 적어 주세요.'})}<fieldset class="staff-kmong" data-kmong-new><legend>크몽에서 결제한 주문이면</legend><p class="staff-kmong-note">채우면 손님 방에 결제 차례 없이 크몽 결제 확인과 산 구성이 서고, 만든 뒤 바로 초대코드가 나와요. 크몽 주문이 아니면 비워 두세요.</p>${field('크몽 주문 번호','kmongOrderNo','','text',{max:40,placeholder:'크몽 주문 관리의 주문 번호',attrs:'autocomplete="off" spellcheck="false"'})}<label class="field">산 구성<select name="kmongPackage"><option value="">고르기</option>${[['s15','15초 한 편'],['s30','30초와 편집본'],['s60','60초'],['corp','기업 홍보영상'],['photo','사진 5장']].map(([id,label])=>`<option value="${id}">${label}</option>`).join('')}</select></label>${field('결제한 날 · 선택','kmongPaidOn','','date',{help:'비워 두면 오늘로 적어요.'})}</fieldset><div class="button-row">${submit('프로젝트 만들기')}${btn('취소','cancel-new')}</div></form></section>`;
// 옛 흐름 카드의 차례는 그 프로젝트를 열었을 때 현황이 말하는 차례와 같게(turnOf · nextDecision — 직원 화면이라 최종 준비 갈래로 읽는다).
// 다만 제작 설계를 아직 쓰지 않은 갈래는 판정을 비워 단계 표(우리 차례)로 돌린다 — 막 만든 프로젝트가 「손님 차례」로 빠지지 않게.
// 설계 전이라도 손님에게 보낸 확인 요청이 답을 기다리면 손님 차례(그 요청은 현황의 설계 갈래에 가려 보이지 않는다): 납품 규격 확인 요청,
// 준비 자료는 꼭 받을 자료 가운데 아직 오지 않은 것(missing)이 있을 때만 — kickoff.status는 설계 · 확인 칸까지 세어 설계 전이면 늘 waiting이고, 받은 자료(received)는 우리가 볼 차례다.
const STAFF_TURN={team:'us',customer:'them',done:'done'};
const kickoffAsked=p=>p.kickoff?.enabled===true&&(Array.isArray(p.kickoff.requirements)?p.kickoff.requirements:[]).some(item=>item?.required===true&&item.status==='missing');
const staffLegacyTurn=p=>{const next=nextDecision(p,true);if(next.title!=='광고에서 남길 한 가지부터 맞춰요')return STAFF_TURN[turnOf({project:p,demo:false,mode:'staff'},next)];return deliverablesNext(p)||kickoffAsked(p)?'them':undefined;};
export function picker(s){
  const projects=s.workspace?.projects||[],b=staffBoard(projects,Date.now(),{legacyTurn:staffLegacyTurn}),intake=intakeParts(s),canWrite=!!s.workspace?.canWrite;
  // 끝난 프로젝트는 2주 동안만 납품 칸에 남기고, 그 뒤는 보관과 함께 접는다(칸이 끝없이 길어지지 않게).
  const recent=item=>item.turn!=='done'||item.asks>0||item.people>0||item.addons>0||item.uploads>0||(item.waited??99)<=14,cols=b.stages.map(stage=>({...stage,items:stage.items.filter(recent)}));
  const older=b.done.filter(item=>!recent(item)),folded=[...older,...b.archived];
  const active=cols.some(col=>col.id===s.staffStage)?s.staffStage:b.fresh.length?'check':cols.find(col=>col.items.length)?.id||'check';
  const soon=b.soon[0],asking=b.asking[0],meters=[[b.fresh.length,'새 의뢰','의뢰서를 확인할 차례',b.fresh.length?' is-hot':''],[b.asks,'답할 문의',asking?`${asking.title}${b.asking.length>1?` 외 ${b.asking.length-1}`:''}`:'없어요',b.asks?' is-hot':''],[b.ours.length,'우리 차례','만들거나 고칠 것',''],[b.soon.length,'사흘 안 전달',soon?`${soon.title}${b.soon.length>1?` 외 ${b.soon.length-1}`:''}`:'없어요','']];
  const top=`<header class="staff-top"><div class="staff-top-copy"><p class="staff-date"${intake.line?' data-intake':''}>${esc(kstToday())}${intake.line?` · ${esc(intake.line)}`:''}${b.dormant.length?` · 확인 대기 3일+ ${b.dormant.length}건`:''}</p><div class="staff-meters">${meters.map(([n,label,sub,cls])=>`<p class="staff-meter${cls}"><b>${n}</b><span>${label}<small>${esc(sub)}</small></span></p>`).join('')}</div></div><div class="staff-top-acts"><a class="staff-demo-link" href="?demo=gift" target="_blank" rel="noopener noreferrer">손님 화면 예시 ↗</a>${canWrite?btn('새 프로젝트','new-project','','primary staff-new'):''}</div></header>`;
  const tabs=`<div class="staff-stage-tabs" role="group" aria-label="단계 고르기">${cols.map((col,index)=>`<button type="button" data-action="staff-stage" data-stage="${col.id}" aria-pressed="${String(col.id===active)}"><span class="mono">0${index+1}</span><span>${STAGE_SHORT[col.id]}</span><b>${col.items.length}</b></button>`).join('')}</div>`;
  const board=`<div class="staff-board" data-stage="${active}">${cols.map((col,index)=>`<section class="staff-col${col.id==='check'&&b.fresh.length?' is-new':''}" data-col="${col.id}" aria-labelledby="staff-col-${col.id}"><header class="staff-col-h"><h2 id="staff-col-${col.id}"><span class="mono">0${index+1}</span>${col.name}</h2><span class="staff-col-n" aria-label="${col.items.length}개">${col.items.length}</span></header>${col.items.length?col.items.map(staffCard).join(''):'<p class="staff-empty">비었어요</p>'}</section>`).join('')}</div>`;
  const fold=folded.length?`<details class="staff-fold"><summary><span><b>끝난 프로젝트 ${older.length}</b> · 보관 ${b.archived.length}</span><span class="staff-fold-hint" aria-hidden="true"></span></summary><div class="staff-fold-list">${folded.map(item=>`<button type="button" class="project-tile staff-row" data-action="open-project" data-id="${esc(item.id)}"><span class="staff-row-t">${esc(item.title)}</span><span>${esc(item.who)}</span><span>${item.turn==='archived'?'보관됨':esc(item.state)}</span></button>`).join('')}</div></details>`:'';
  const empty=!projects.length?`<div class="staff-none"><h2>아직 프로젝트가 없어요.</h2><p>새 의뢰가 들어오면 「확인」 칸 맨 위에 서요.${canWrite?' 의뢰서 없이 시작하려면 「새 프로젝트」를 눌러요.':''}</p></div>`:'';
  return `<section class="project-picker staff-home" aria-label="제작 보드">${intake.block}${top}${s.newProject?newProjectForm():''}${projects.length?tabs+board:empty}${fold}</section>`;
}
// i18n-skip-end
const sceneConfirmed=(st,scene)=>(st.sceneReviews||[]).filter(r=>r.sceneId===scene.id&&r.current).at(-1)?.status==='confirmed';
// 담당자가 확인을 요청한 납품 규격이 아직 확인 전이면 고객 차례다. 글은 한국어 값으로 두고(옛 흐름이 그대로 그리고 TEAM_TURN이 제목을 견준다) 고객 방이 그릴 때 옮긴다.
function deliverablesNext(p){const d=p?.studio?.deliverables;if(!d?.revision||d.request?.deliverableRevision!==d.revision||d.confirmation?.deliverableRevision===d.revision)return null;return {title:k('납품 규격 확인을 부탁드려요'),text:k('받을 파일과 쓸 곳, 길이를 살펴보고 확인해 주세요.'),tab:'strategy',button:k('납품 규격 확인'),scroll:'deliverables'};}
// 「지금 할 일」 · 진행 · 단계 레일 · 현황판(nextDecision부터 overviewView까지)은 옛 흐름과 직원 화면만 쓴다 — 한국어 그대로.
// i18n-skip-start
// 단계 설명(text)은 늘 그 단계에 맞는 글이다. 담당자가 관리 화면에 적은 안내(nextStep)는 note로 따로 실어 현황판에 「담당자 안내」로 보인다(10-19 검수: 옛 안내가 다른 단계 설명을 덮었다).
export function nextDecision(p,canPrepareFinal=false){const s=studio(p),latest=(p.versions||[]).filter(v=>v.kind==='preview').at(-1),finals=(p.versions||[]).filter(v=>v.kind==='final'),currentFinal=latest?.approvedAt&&finals.some(v=>v.approvedPreviewId===latest.id),note=String(p.nextStep||'').trim(),out=decision=>note&&note!==decision.text?{...decision,note}:decision;
  if(currentFinal&&p.stage==='delivered'){if(p.closeout?.deliveryKey&&p.closeout.approvedPreviewId===latest.id&&p.closeout.receipt?.confirmedAt)return out({title:'완성본을 받으셨어요',text:'완성본과 사용 안내, 그동안의 기록은 언제든 다시 볼 수 있어요.',tab:'history',button:'파일·기록 보기'});return out({title:'완성된 파일이 도착했어요',text:'파일을 저장해 보시고 「잘 받았어요」를 눌러 주세요.',tab:'history',button:'완성본 보기'});}
  const approval=previewApprovalState(p);
  if(latest&&!latest.approvedAt&&!(s.strategy?.request&&Number(s.strategy.request.strategyRevision)===Number(s.strategy.revision)&&Number(s.strategy.confirmation?.strategyRevision)!==Number(s.strategy.revision))&&approval.waitingFor==='team')return out({title:'보낸 의견을 반영하고 있어요',text:approval.reason,tab:'review',button:'영상과 의견 보기'});
  const strategyRequested=s.strategy?.request&&Number(s.strategy.request.strategyRevision)===Number(s.strategy.revision),reviewLatest={title:'새 시안이 도착했어요',text:latest?`「${latest.label}」 영상을 보고 의견을 남기거나 확정해 주세요.`:'',tab:'review',button:'영상 확인하기'};
  if(latest&&!latest.approvedAt&&!strategyRequested)return out(reviewLatest);
  const strategyDecision=strategyNext(p),deliverablesDecision=deliverablesNext(p);
  if(strategyDecision&&!(deliverablesDecision&&TEAM_TURN.has(strategyDecision.title)))return out(strategyDecision);
  if(deliverablesDecision)return out(deliverablesDecision);
  if(latest&&!latest.approvedAt)return out(reviewLatest);
  if(p.kickoff?.enabled&&p.kickoff.status==='waiting')return out({title:'제작 전에 준비할 자료가 있어요',text:'필요한 자료를 보내고, 아직 정하지 않은 내용을 확인해 주세요.',tab:'strategy',button:'준비 자료 확인'});
  if(latest?.approvedAt&&!currentFinal)return out(canPrepareFinal?{title:'승인한 시안으로 납품을 준비해요',text:'최종 파일과 사용 안내를 올리고 납품 규격에 연결해 주세요.',tab:'review',button:'최종 납품 준비'}:{title:'확정을 마쳤어요',text:'완성본을 준비하고 있어요. 준비가 끝나면 사용 안내와 함께 보내 드려요.',tab:'review',button:'확정한 시안 보기'});
  if(s.scenes?.length){if(!latest&&s.scenes.every(scene=>sceneConfirmed(s,scene)))return out({title:'장면 확인을 마쳤어요',text:'확인한 장면으로 시안 영상을 만들고 있어요. 시안이 오면 알려 드릴게요.',tab:'storyboard',button:'확인한 장면 보기'});return out({title:'광고의 흐름을 먼저 맞춰요',text:'장면마다 그림과 문구를 보고 확인하거나 의견을 남겨 주세요.',tab:'storyboard',button:'장면 확인하기'});}
  if(s.concepts?.length&&(!s.selectedConcept||!s.selectedConcept.current))return out({title:'마음에 가까운 방향을 골라 주세요',text:'콘셉트를 나란히 비교하고 하나를 골라 주세요.',tab:'concepts',button:'콘셉트 비교하기'});
  if(s.selectedConcept?.current&&!s.scenes?.length&&!latest&&!finals.length)return out({title:'선택한 콘셉트로 장면을 준비하고 있어요',text:'고른 콘셉트로 장면을 하나씩 짜고 있어요. 준비되면 알려 드릴게요.',tab:'concepts',button:'고른 콘셉트 보기'});
  if(!s.concepts?.length&&(Object.values(s.preferences||{}).some(v=>String(v||'').trim())||(s.references||[]).some(r=>r.author==='customer')))return out({title:'보내 주신 취향으로 콘셉트를 준비하고 있어요',text:'좋아하는 느낌과 참고자료를 바탕으로 콘셉트를 만들고 있어요. 준비되면 알려 드릴게요.',tab:'direction',button:'보낸 취향 보기'});
  return out({title:'원하는 광고를 알려 주세요',text:'참고자료와 꼭 담을 내용을 전해 주세요.',tab:'direction',button:'취향 보드 열기'});}
// 단계마다 끝났는지·볼 것이 있는지. 여정 막대와 포스터 상태 칩이 같은 값을 쓴다.
const current=(record,revision)=>!!record&&Number(revision)>0&&Number(record.strategyRevision??record.revision)===Number(revision)&&record.current!==false;
function stageStatus(p,key){
  const st=studio(p),strategy=st.strategy||{},versions=p.versions||[],latest=versions.filter(v=>v.kind==='preview').at(-1),finals=versions.filter(v=>v.kind==='final'),scenes=st.scenes||[];
  const prefs=Object.values(st.preferences||{}).some(v=>String(v||'').trim());
  const sceneDone=scene=>(st.sceneReviews||[]).filter(r=>r.sceneId===scene.id&&r.current).at(-1)?.status==='confirmed';
  const map={
    strategy:{done:current(strategy.confirmation,strategy.revision),has:Number(strategy.revision)>0,doneLabel:'확인 완료'},
    direction:{done:prefs||(st.references||[]).length>0||(st.previews?.sampleChoices||[]).length>0,has:true,doneLabel:'공유 완료'},
    concepts:{done:!!st.selectedConcept?.current,has:(st.concepts||[]).length>0,doneLabel:'선택 완료'},
    storyboard:{done:scenes.length>0&&scenes.every(sceneDone),has:scenes.length>0,doneLabel:'확인 완료'},
    review:{done:!!latest?.approvedAt,has:versions.length>0,doneLabel:'확정 완료'},
    history:{done:!!p.closeout?.receipt,has:finals.length>0,doneLabel:'받기 완료'},
    manage:{done:false,has:true,doneLabel:''}
  };
  return map[key]||map.manage;
}
// 「지금 할 일」의 차례: nextDecision·strategyNext 제목으로 고객 차례·제작팀 차례·끝을 나눈다.
const TEAM_TURN=new Set(['제작 설계를 함께 다듬고 있어요','승인한 시안으로 납품을 준비해요','확정을 마쳤어요','선택한 콘셉트로 장면을 준비하고 있어요','장면 확인을 마쳤어요','보내 주신 취향으로 콘셉트를 준비하고 있어요']);
function turnOf(s,next){
  if(s.demo)return 'customer';
  if(next.title==='완성본을 받으셨어요')return 'done';
  if(TEAM_TURN.has(next.title))return 'team';
  const p=s.project,latest=(p.versions||[]).filter(v=>v.kind==='preview').at(-1);if(next.tab==='review'&&previewApprovalState(p,{demo:s.demo}).waitingFor==='team')return 'team';
  if(next.tab==='review'&&latest&&!latest.approvedAt&&(p.messages||[]).some(m=>m.author==='customer'&&m.action==='feedback'&&!m.resolved&&m.versionId===latest.id))return 'team';
  return 'customer';
}
const turnLabel=(s,turn)=>turn==='done'?'모두 끝났어요':turn==='team'?(s.mode==='staff'?'우리 차례':'제작팀 차례'):(s.mode==='staff'?'고객 차례':'내 차례');
function stageState(s,key,next,turn){const status=stageStatus(s.project,key);if(key==='desk')return {state:'idle',label:'의뢰서 · 자동 점검'};if(key==='manage')return {state:'idle',label:'제작자 전용'};if(key==='results')return {state:'idle',label:'전용 주소 · 판매 숫자'};if(key===next.tab&&(!status.done||s.demo))return turn==='team'?{state:'team',label:s.mode==='staff'?'우리 차례':'제작팀이 준비 중'}:{state:'now',label:s.mode==='staff'?'고객과 확인할 일':'지금 할 일'};if(status.done)return {state:'done',label:status.doneLabel};if(passedStage(s.project,key))return {state:'passed',label:'건너뜀'};return status.has?{state:'open',label:'둘러보기'}:{state:'wait',label:'준비 중'};}
// 단계 머리: 왼쪽은 큰 숫자·두 줄 제목·설명, 오른쪽은 그 단계의 파스텔 판(펠트 물건 + 상태 칩 + 「지금 할 일」 카드).
// 단계 머리: 번호·단계 이름 → 두 줄 제목(둘째 줄 회색) → 한 줄 설명. 오른쪽에 최신 내용 불러오기.
function canvasHead(s,key,tools=''){
  const info=STAGE[key]||STAGE.strategy,label=key==='manage'?'프로젝트 관리':key==='films'?'완성 광고':tabs.find(t=>t[0]===key)?.[2]||'',no=info.no==='↗'||!info.no?'':info.no+' · ';
  return `<header class="canvas-head"><div class="canvas-copy"><p class="canvas-kicker">${esc(no)}${esc(label)}</p><h1>${esc(info.title[0])} <span>${esc(info.title[1])}</span></h1><p class="canvas-lead">${keepDots(esc(info.text))}</p></div>${tools?`<div class="canvas-tools">${tools}</div>`:''}</header>`;
}
// 단계 레일(넓은 화면)과 접는 한 줄 단계 막대(휴대폰)는 같은 단추 목록을 쓴다. 단추는 기존 data-action="tab" 계약 그대로.
const HOME_ICON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1Z"/></svg>';
const CHEVRON='<svg class="chev" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>';
const FILM_ICON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M10.5 9.5v5l4-2.5Z"/></svg>';
// 단계 목록 아래의 따로 된 공간: 완성 광고(보일 작품이 있을 때만).
const filmsNav=s=>hasFinishedFilms()?`<p class="rail-label">SYNK 작품</p><button type="button" class="rail-home rail-films" data-action="tab" data-tab="films" aria-current="${s.tab==='films'?'page':'false'}">${FILM_ICON}<span>완성 광고</span></button>`:'';
// 직원만: 「결과」(11-30, 전용 주소와 판매 숫자 — 담당자 결과 칸 가 판)를 「프로젝트 관리」 앞에 둔다. 손님 단계 줄은 그대로다.
const stepList=s=>[...(s.mode==='staff'&&s.project?.studio?.request?[['desk','◎','의뢰 확인']]:[]),...tabs,...(s.mode==='staff'?[['results','◉','결과'],['manage','↗','프로젝트 관리']]:[])];
// 고객이 뒤 단계에서 실제로 결정한 앞 단계(예: 장면 확인 없이 시안을 승인)는 「건너뜀」 — 진행에서는 끝난 것으로 센다.
// 결정은 콘셉트 선택·장면 전부 확인·시안 승인·수령만이다. 제작자가 먼저 올린 참고 자료로 02가 끝나도 01을 건너뛴 것으로 보지 않는다.
const DECIDED=new Set(['concepts','storyboard','review','history']);
function passedStage(p,key){const i=tabs.findIndex(t=>t[0]===key);return i>=0&&!stageStatus(p,key).done&&tabs.slice(i+1).some(([k])=>DECIDED.has(k)&&stageStatus(p,k).done);}
const finished=(p,key)=>stageStatus(p,key).done||passedStage(p,key);
const doneCount=p=>tabs.filter(([key])=>finished(p,key)).length;
function stepNav(s,next,turn){
  return `<button type="button" class="rail-home" data-action="tab" data-tab="overview" aria-current="${s.tab==='overview'?'page':'false'}">${HOME_ICON}<span>현황</span></button><p class="rail-label">제작 단계</p><ol class="steps done-${doneCount(s.project)}">${stepList(s).map(([key,no,label])=>{const state=stageState(s,key,next,turn);return `<li><button type="button" data-action="tab" data-tab="${key}" aria-current="${s.tab===key?'page':'false'}" class="step is-${state.state}"><span class="dot" aria-hidden="true">${esc(no)}</span><span class="step-txt"><b>${esc(label)}</b><small>${esc(state.label)}</small></span></button></li>`;}).join('')}</ol>${filmsNav(s)}`;
}
function rail(s,next,turn){
  const p=s.project,initial=[...(p.ownerName||'담')][0];
  const staff=s.mode==='staff',who=staff?[...(p.customerName||'고')][0]:initial;
  return `<aside class="rail" aria-label="프로젝트 단계">${stepNav(s,next,turn)}<div class="rail-contact"><div class="person"><span class="face" aria-hidden="true">${esc(who)}</span><div><b>${staff?`고객 ${esc(p.customerName||'확인 중')}`:`담당 ${esc(p.ownerName||'확인 중')}`}</b><small>${esc(staff?(p.ownerName?`담당 ${p.ownerName}`:''):'PULSE 제작팀')}</small></div></div>${s.mode==='staff'?'':btn('문의 남기기','tab','data-tab="review" data-scroll="inquiry"','soft small-button')}</div></aside>`;
}
function mobileSteps(s,next,turn){
  const p=s.project,cur=stepList(s).find(t=>t[0]===s.tab),nowStep=tabs.find(t=>t[0]===next.tab),state=cur?stageState(s,cur[0],next,turn):null;
  const head=cur?`<span class="mstep-no">${esc(cur[1])}</span><span class="mstep-txt"><b>${esc(cur[2])}</b><small>${esc(state.label)}</small></span>`:s.tab==='films'?`<span class="mstep-no is-home">${FILM_ICON}</span><span class="mstep-txt"><b>완성 광고</b><small>SYNK가 끝까지 만든 광고</small></span>`:`<span class="mstep-no is-home">${HOME_ICON}</span><span class="mstep-txt"><b>현황</b><small>${nowStep?`지금 ${esc(nowStep[1])} ${esc(nowStep[2])}`:'단계 보기'}</small></span>`;
  return `<details class="mstep"><summary>${head}<span class="mstep-bar" aria-hidden="true">${tabs.map(([key])=>`<i class="${finished(p,key)?'done':key===next.tab&&turn!=='done'?'now':''}"></i>`).join('')}</span>${CHEVRON}<span class="sr-only">단계 목록 펼치기</span></summary><nav class="msheet" aria-label="제작 단계">${stepNav(s,next,turn)}${s.mode==='staff'?'':`<div class="msheet-contact"><span class="face" aria-hidden="true">${esc([...(p.ownerName||'담')][0])}</span><span><b>담당 ${esc(p.ownerName||'확인 중')}</b><small>PULSE 제작팀</small></span>${btn('문의 남기기','tab','data-tab="review" data-scroll="inquiry"','soft small-button')}</div>`}</nav></details>`;
}
// 처음 현황판: 프로젝트 이름 → 지금 할 일(그 단계의 실제 작업물을 크게 + 판단할 내용) → 진행 → 고른 콘셉트·장면·최근 소식.
function overviewMedia(s,next){
  const p=s.project,st=studio(p),versions=p.versions||[],latest=versions.filter(v=>v.kind==='preview').at(-1),final=versions.filter(v=>v.kind==='final').at(-1);
  const frame=(inner,tags,label)=>`<button type="button" class="focus-media" data-action="tab" data-tab="${esc(next.tab)}" data-scroll="content" aria-label="${esc(label)}">${inner}${tags}</button>`;
  const still=(src,alt)=>`<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async">`;
  const clip=version=>{const url=safeUrl(version?.media?.url,{media:true});if(!url)return '';return version.media.mimeType?.startsWith('video/')?`<video src="${esc(url)}#t=0.5" preload="metadata" muted playsinline tabindex="-1" aria-hidden="true"></video><span class="play" aria-hidden="true"><span><svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5Z"/></svg></span></span>`:version.media.mimeType?.startsWith('image/')?still(url,version.label):'';};
  if(next.tab==='review'&&latest){const inner=clip(latest);if(inner)return frame(inner,`<span class="media-tag">${esc(latest.label)}</span>${latest.approvedAt?'':'<span class="media-tag is-new">새 시안</span>'}`,latest.label+' 영상 확인하기');}
  if(next.tab==='history'&&final){const inner=clip(final);if(inner)return frame(inner,`<span class="media-tag">${esc(final.label)}</span><span class="media-tag is-new">최종 전달</span>`,final.label+' 확인하기');}
  if(next.tab==='concepts'){const c=(st.concepts||[]).find(item=>imageSource(item));if(c)return frame(still(imageSource(c),c.title||'콘셉트 이미지'),`<span class="media-tag">콘셉트 ${(st.concepts||[]).length}개</span>`,'콘셉트 비교하기');}
  if(next.tab==='storyboard'){const scene=(st.scenes||[]).find(item=>imageSource(item));if(scene)return frame(still(imageSource(scene),scene.title||'장면 이미지'),`<span class="media-tag">장면 ${(st.scenes||[]).length}개</span>`,'장면 확인하기');}
  const info=STAGE[next.tab]||STAGE.strategy;
  return info.art?`<button type="button" class="focus-media studio-board" data-stage="${esc(next.tab)}" data-action="tab" data-tab="${esc(next.tab)}" data-scroll="content" aria-label="${esc(info.title.join(' '))}"><img class="cut" src="./assets/stage/${info.art}.webp" alt="" width="${info.w}" height="${info.h}" decoding="async"></button>`:'';
}
function overviewChanges(p,next){
  if(next.tab!=='review')return '';
  const previews=(p.versions||[]).filter(v=>v.kind==='preview'),latest=previews.at(-1),previous=previews.length>1?previews.at(-2):null;if(!latest)return '';
  const fixed=previous?(p.messages||[]).filter(m=>m.versionId===previous.id&&m.author==='customer'&&m.action==='feedback'&&m.resolved):[];
  return `${latest.guide?`<p class="focus-memo"><span>제작팀 메모</span>${esc(latest.guide)}</p>`:''}${fixed.length?`<p class="changes-title">${esc(previous.label)}에 남긴 의견 ${fixed.length}개를 반영했어요</p><ul class="changes">${fixed.slice(0,3).map(m=>`<li><time>${Number.isFinite(m.seconds)?esc(clock(m.seconds)):'전체'}</time><p>${esc(m.text)}</p><span class="check" role="img" aria-label="반영"></span></li>`).join('')}</ul>`:''}`;
}
// 문의에 붙은 사진 수(운영 조각 8-B) — 글 뒤에 붙이고, 사진만 보낸 문의는 사진 수만.
const photoNote=m=>[m.text,Array.isArray(m.photos)&&m.photos.length?`사진 ${m.photos.length}장`:''].filter(Boolean).join(' · ');
function overviewTiles(s){
  const p=s.project,st=studio(p),concepts=st.concepts||[],chosen=concepts.find(c=>c.id===st.selectedConcept?.conceptId),scenes=st.scenes||[];
  const confirmed=scenes.filter(scene=>(st.sceneReviews||[]).filter(r=>r.sceneId===scene.id&&r.current).at(-1)?.status==='confirmed').length,total=scenes.reduce((sum,c)=>sum+(Number(c.duration)||0),0);
  const go=(tab,label)=>btn(label,'tab',`data-tab="${tab}"`,'quiet small-button');
  const concept=chosen?`<article class="tile"><div class="tile-head"><b>고른 콘셉트</b>${go('concepts','보기')}</div>${imageSource(chosen)?`<img src="${esc(imageSource(chosen))}" alt="${esc(chosen.title)}" loading="lazy" decoding="async">`:''}<h3>${esc(chosen.title)}</h3>${chosen.tagline?`<p>${esc(chosen.tagline)}</p>`:''}</article>`:`<article class="tile is-quiet"><div class="tile-head"><b>콘셉트</b>${concepts.length?go('concepts','비교하기'):''}</div><p>${concepts.length?`콘셉트 ${concepts.length}개 중 하나를 골라 주세요.`:'콘셉트가 준비되면 여기에 보여요.'}</p></article>`;
  const film=scenes.length?`<article class="tile"><div class="tile-head"><b>장면 ${scenes.length}개${total?` · ${total}초`:''}</b>${go('storyboard','장면 보기')}</div><div class="film">${scenes.slice(0,4).map((c,i)=>`<figure>${imageSource(c)?`<img src="${esc(imageSource(c))}" alt="${esc(c.title)}" loading="lazy" decoding="async">`:'<span class="film-empty" aria-hidden="true"></span>'}<figcaption>${i+1} · ${Number(c.duration)||0}초</figcaption></figure>`).join('')}</div><p class="${confirmed===scenes.length?'ok-line':'small'}">${confirmed===scenes.length?`${scenes.length}개 모두 확인했어요`:`${scenes.length}개 중 ${confirmed}개 확인`}</p></article>`:`<article class="tile is-quiet"><div class="tile-head"><b>장면</b></div><p>콘셉트를 고르면 여기에 장면이 이어져요.</p></article>`;
  const kind={feedback:'수정 의견',support:'문의',approve:'시안 확정'};
  // 최근 소식은 주고받은 글에 더해 제작팀이 고객에게 보낸 시안·최종 파일·콘셉트·장면도 센다(10-19 검수: 알림은 3개인데 「소식 없음」이었다).
  const shared=card=>card.visibility==='customer',sharedScenes=scenes.filter(shared);
  const items=[
    ...(p.messages||[]).filter(m=>s.mode==='staff'||m.visibility!=='internal').map(m=>({at:m.at,label:kind[m.action]||(m.author==='staff'?(m.automated?'자동 안내':'담당자 답변'):'메모'),text:photoNote(m),who:m.automated?'':m.authorName||'',staff:m.author==='staff'})),
    ...(p.versions||[]).map(v=>({at:v.createdAt,label:v.kind==='final'?'최종 파일':'새 시안',text:v.label,who:'제작팀',staff:true})),
    ...concepts.filter(shared).map(c=>({at:c.at,label:Number(c.revision)>1?'고친 콘셉트':'새 콘셉트',text:c.title,who:'제작팀',staff:true})),
    ...(sharedScenes.length?[{at:sharedScenes.map(c=>String(c.at||'')).sort().at(-1),label:'장면 구성',text:`장면 ${sharedScenes.length}개`,who:'제작팀',staff:true}]:[]),
  ].filter(item=>item.at).sort((x,y)=>String(y.at).localeCompare(String(x.at))).slice(0,5);
  const news=`<article class="tile feed-tile"><div class="tile-head"><b>최근 소식</b>${go('review','전체')}</div>${items.length?`<ol class="feed">${items.map((item,i)=>`<li class="${i===0&&item.staff?'new':''}"><div><b>${esc(item.label)} · ${esc(String(item.text||'').slice(0,60))}${String(item.text||'').length>60?'…':''}</b><small>${item.who?esc(item.who)+' · ':''}${esc(stamp(item.at))}</small></div></li>`).join('')}</ol>`:'<p class="small">아직 주고받은 소식이 없어요.</p>'}</article>`;
  return `<div class="bento">${concept}${film}${news}</div>`;
}
function overviewView(s,next,turn,nextBlock,tools){
  const p=s.project,done=doneCount(p),items=tabs.map(([key,,label])=>({label,done:finished(p,key),now:key===next.tab&&turn!=='done'}));
  const media=overviewMedia(s,next);
  return `<header class="hello"><div><p class="canvas-kicker">현황${p.customerName?` · ${esc(p.customerName)}`:''}</p><h1>${esc(p.title)}</h1><p class="canvas-lead">${esc(stages[p.stage]||p.stage)} · 6단계 중 ${done}단계 끝${p.dueDate?` · 전달 예정 ${esc(day(p.dueDate))}`:''}</p></div>${tools?`<div class="canvas-tools">${tools}</div>`:''}</header><section class="focus${media?'':' no-media'}" aria-label="지금 할 일">${media}<div class="focus-panel">${nextBlock}${next.note?`<p class="focus-memo"><span>담당자 안내</span>${esc(next.note)}</p>`:''}${overviewChanges(p,next)}</div></section>${s.rememberOffer&&s.mode==='customer'&&!s.demo?rememberOffer(s):''}<section class="progress-card" aria-label="진행"><div class="progress-head"><b>${done} / 6 단계 끝</b><span>${esc(stages[p.stage]||p.stage)}</span></div><div class="bar" aria-hidden="true">${items.map(i=>`<i class="${i.done?'done':i.now?'now':''}"></i>`).join('')}</div><ol class="bar-labels">${items.map(i=>`<li class="${i.done?'done':i.now?'now':''}">${esc(i.label)}</li>`).join('')}</ol></section>${overviewTiles(s)}`;
}
// i18n-skip-end
// 초대 링크 없이 다시 열 수 있게 고객이 직접 고르는 기기 기억(30일). 여러 사람이 쓰는 컴퓨터에서는 넘어가도록 안내한다.
// 「이 PC 앱 · 이 브라우저」는 문장째 둘로 나눠 옮긴다(조각을 잇지 않게).
const rememberOffer=s=>`<aside class="sx-offer remember-offer" aria-label="${esc(t('이 기기 기억하기'))}"><strong>${esc(t('다음에도 이 기기에서 바로 열까요?'))}</strong><p class="sx-small">${prose(s.desktopApp?t('「이 기기 기억하기」를 누르면 30일 동안 링크 없이 이 PC 앱에서 프로젝트가 열려요. 여러 사람이 쓰는 컴퓨터라면 넘어가 주세요.'):t('「이 기기 기억하기」를 누르면 30일 동안 링크 없이 이 브라우저에서 프로젝트가 열려요. 여러 사람이 쓰는 컴퓨터라면 넘어가 주세요.'))}</p><div class="sx-offer-actions"><button type="button" class="sx-small sx-link" data-action="remember-device">${esc(t('이 기기 기억하기'))}</button><button type="button" class="sx-small sx-link" data-action="remember-dismiss">${esc(t('괜찮아요'))}</button></div></aside>`;
// 문 방(12-25)의 짧은 꼴: 물음 한 줄과 단추 하나, 닫기 하나. 누르는 일은 위와 같다.
// 번호만 적은 손님께 메일을 여쭙는 줄(12-25): 서버가 물어도 된다고 할 때만(mail.ask). 기기 기억 안내와 같은 자리이고, 둘이 겹치면 이쪽이 먼저다(소식이 저절로 가지 않는 쪽이 더 급하다).
const mailLine=()=>`<aside class="sx-offer remember-offer is-line" data-mail-line aria-label="${esc(t('진행 알림을 메일로 받을까요?'))}"><p><strong>${esc(t('진행 알림을 메일로 받을까요?'))}</strong> <span>${esc(t('확인할 것이 오면 바로 알려 드려요'))}</span></p><button type="button" class="sx-offer-yes" data-action="mail-leave">${esc(t('메일 남기기'))}</button><button type="button" class="sx-offer-no" data-action="mail-dismiss" aria-label="${esc(t('괜찮아요'))}"></button></aside>`;
const mailOffer=()=>`<aside class="sx-offer remember-offer" data-mail-line aria-label="${esc(t('진행 알림을 메일로 받을까요?'))}"><strong>${esc(t('진행 알림을 메일로 받을까요?'))}</strong><p class="sx-small">${esc(t('확인할 것이 도착할 때마다 메일로 알림이 가고, 어느 기기에서든 이 방을 다시 열 수 있어요.'))}</p><div class="sx-offer-actions"><button type="button" class="sx-small sx-link" data-action="mail-leave">${esc(t('메일 남기기'))}</button><button type="button" class="sx-small sx-link" data-action="mail-dismiss">${esc(t('괜찮아요'))}</button></div></aside>`;
const rememberLine=()=>`<aside class="sx-offer remember-offer is-line" aria-label="${esc(t('이 기기 기억하기'))}"><p><strong>${esc(t('다음에도 바로 열까요?'))}</strong> <span>${esc(t('여럿이 쓰는 기기면 넘어가 주세요'))}</span></p><button type="button" class="sx-offer-yes" data-action="remember-device">${esc(t('30일 기억하기'))}</button><button type="button" class="sx-offer-no" data-action="remember-dismiss" aria-label="${esc(t('괜찮아요'))}"></button></aside>`;
// 의뢰 흐름의 고객 방(2026-11-04): 지금 차례 · 되묻기 · 모델 확인 · 1차안은 새 화면, 영상 확인 · 납품 · 준비 자료는 옛 화면을 새 레일 안에 둔다.
const isCustomerRoom=s=>s.mode==='customer'&&!s.demo&&usesRoom(s.project);
const strategyRequested=p=>{const st=studio(p).strategy;return !!st?.request&&Number(st.request.strategyRevision)===Number(st.revision)&&Number(st.confirmation?.strategyRevision)!==Number(st.revision);};
function roomExtras(p){
  const out=[],deliver=deliverablesNext(p);
  // 고객 방 손님은 옛 제작 설계 폼(입력 100여 개)으로 가지 않는다(의뢰 흐름 9절 「뒷문」). 물을 것은 되묻기로 받는다.
  if(deliver)out.push({...deliver,paper:'deliverables'});
  if(p.kickoff?.enabled&&p.kickoff.status==='waiting')out.push({title:k('제작 전에 준비할 자료가 있어요'),text:k('필요한 자료를 보내고, 아직 정하지 않은 내용을 확인해 주세요.'),paper:'kickoff',button:k('준비 자료 확인')});
  if(p.changes?.enabled&&!['clean','reviewed'].includes(p.changes.status))out.push({title:k('확인한 뒤 바뀐 것이 있어요'),text:k('바뀐 내용을 보고 다시 확인해 주세요.'),paper:'changes',button:k('바뀐 내용 보기')});
  return out;
}
// 방 아래 준비 칸: 바뀐 내용 · 준비 자료 · 납품 규격(옛 「제작 설계」 탭에 있던 셋). 의뢰 흐름 손님에게는 제작 설계가 없으므로 그리로 가는 단추는 뺀다.
function roomPrep(s){
  const p=s.project,parts=[p.changes?.enabled?['changes',changesView(s,{room:true})]:null,p.kickoff?.enabled?['kickoff',kickoffView(s,{room:true})]:null,studio(p).deliverables?.revision?['deliverables',deliverablesView(s)]:null].filter(part=>part&&part[1]);
  return parts.length?`<section class="sx-legacy sx-room-prep" data-room-extra aria-label="${esc(t('준비 자료'))}">${parts.map(([key,html])=>`<div data-paper-for="${key}">${html}</div>`).join('')}</section>`:'';
}
// 직원 내부 확인 화면의 알림 줄.
const roomAlert=s=>s.error?`<div class="inline-alert" role="alert"><strong>${s.conflict?'처리하지 못했어요.':s.reloadFailed?'화면을 새로 고치지 못했어요.':'저장하지 못했어요.'}</strong><div>${esc(s.error)}</div>${s.conflict?btn('최신 내용 불러오기','refresh','','small-button'):''}</div>`:''; // i18n-skip
// ── 고객 · 체험 화면(2026-11-05 시사실 판) ──
// 직원 화면은 아래 옛 함수를 그대로 쓰고, 고객과 체험은 여기로 온다. 폼 이름 · data-action · id는 app.mjs와 서버 계약 그대로다.
const go=(label,action,attrs='')=>`<button type="button" class="sx-go is-solid" data-action="${esc(action)}" ${attrs}><span>${esc(label)}</span>${arrow}</button>`;
const lnk=(label,action,attrs='')=>`<button type="button" class="sx-small sx-link" data-action="${esc(action)}" ${attrs}>${esc(label)}</button>`;
// 받침이 있는 말인가. 괄호 · 문장부호는 건너뛰고 마지막 글자로, 숫자와 영문은 읽는 소리로 본다.
const isYi=word=>{const last=String(word).trim().replace(/[^0-9A-Za-z가-힣]+$/,'').slice(-1),code=last.charCodeAt(0);if(code>=0xAC00&&code<=0xD7A3)return (code-0xAC00)%28!==0;if(/[0-9]/.test(last))return '013678'.includes(last);if(/[A-Za-z]/.test(last))return /[lmnr]/i.test(last);return true;};
// 조사는 값에 붙는 한국어 글자라 옮기지 않는다 — 문장 자리표 {josa} · {eul}로 넘기고, 영어 사전은 그 자리표를 뺀다.
const ieyo=word=>isYi(word)?'이에요':'예요'; // i18n-skip
const eulOf=word=>isYi(word)?'을':'를'; // i18n-skip
const igaOf=word=>isYi(word)?'이':'가'; // i18n-skip
// 오류 글(s.error)은 app.mjs가 언어를 입혀 넘긴다 — 여기서 한 번 더 t()로 감싸도 이미 옮긴 글은 그대로다.
const alertBox=s=>s.error?`<div class="sx-alert" role="alert"><strong>${esc(s.conflict?t('처리하지 못했어요.'):s.reloadFailed?t('화면을 새로 고치지 못했어요.'):t('저장하지 못했어요.'))}</strong><div>${esc(t(s.error))}</div>${s.conflict?lnk(t('최신 내용 불러오기'),'refresh'):''}</div>`:'';
function roomPreview(p){
  const versions=p?.versions||[],finals=versions.filter(v=>v.kind==='final'),previews=versions.filter(v=>v.kind==='preview');
  const labelOf=v=>v?.label||(v?.kind==='final'?t('완성본'):t('전달 파일'));
  const pickPlayable=list=>{
    for(const prefix of ['video/','image/'])for(const v of list){
      const url=safeUrl(v?.media?.url,{media:true}),mime=v?.media?.mimeType||'';
      if(url&&mime.startsWith(prefix))return {kind:prefix==='video/'?'video':'image',src:url,label:labelOf(v),go:'review',version:v.id};
    }
    return null;
  };
  const pickFallback=list=>{
    for(const v of list)if(safeUrl(v?.media?.url,{media:true})||safeUrl(v?.url))return {kind:'media',html:mediaView(v),label:labelOf(v),go:'review',version:v.id};
    return null;
  };
  // 지금 묶음부터 본다(재검수 GC2): 납품했으면 이번 납품의 본편이 먼저이고 그다음은 올린 차례, 시안 없이 최종본만 올린 옛 프로젝트는 최근 순, 확인 차례면 가장 최근 시안이다.
  // 앞 묶음의 재생되는 파일이 링크로만 준 새 본편이나 새 시안을 밀어내지 않는다. 거기에 열 것이 없을 때만 앞의 것을 최근 순으로 본다.
  const delivered=finals.length?!awaitsNewFinal(p):p?.stage==='delivered',bundle=finals.filter(v=>inCurrentBundle(p,v)),now=!delivered?previews.slice(-1):previews.length?[mainFinal(p),...bundle].filter(Boolean):[...bundle].reverse();
  for(const list of [now,...(delivered?[finals,previews]:[previews,finals]).map(items=>[...items].reverse())]){const hit=pickPlayable(list)||pickFallback(list);if(hit)return hit;}
  return null;
}
// keep(판 4): 「내 모델로 모아 두기」 회원 상태(app.mjs가 그 프로젝트에서 읽은 것만 — 스위치가 꺼져 있으면 없다).
// 모아 두고 아직 보내지 않은 고칠 곳(영상은 서버의 초안, 장면 이미지는 이 기기의 쓰던 글)과, 이번 시안이 고친 곳의 수.
const marksOf=s=>({marks:s.project?.studio?.feedbackRounds?.canDraft!==false&&(s.project?.studio?.feedbackRounds?.drafts||[]).find(draft=>draft.current)?.items?.length||s.stillMarks||0,fixed:fixedOf(s.project)?.items.length||0});
const roomInfo=s=>{const preview=roomPreview(s.project);return {...roomModel(s.project),...marksOf(s),...(preview?{preview}:{}),films:hasFinishedFilms(),...(s.keep?.projectId===s.project?.id&&s.keep?.state?{keep:s.keep}:{}),...(marketingOn(s)?{marketing:true}:{}),...(peopleOn(s)?{people:true}:{}),...(peopleRequests(s.project).some(openRequest)?{peopleOpen:true}:{})};};
// 마케팅 성과(11-16 계약): 스위치(features.marketing)를 읽어 켜져 있는 의뢰 흐름 손님에게만 칸을 그린다. 상태는 app.mjs가 프로젝트마다 s.marketing에 둔다.
const marketingOn=s=>isCustomerRoom(s)&&s.marketing?.projectId===s.project?.id&&s.marketing.on===true;
// 인플루언서 광고(11-21 조각 ① · 11-23 조각 ②): 스위치(features.people — 서버가 고를 채널이 있을 때만 참)가 켜진 손님 방에서 결제를 마친 뒤(제작 · 영상 단계),
// 또는 보낸 의뢰가 있으면 단계 · 스위치와 상관없이(보낸 것을 잃지 않게). 상태는 app.mjs의 s.people.
// 제작을 승인한 뒤 고친 판을 다시 확인하는 동안(reopened)에도 이미 결제를 마친 방이라 그대로 둔다(12-19).
const peopleStage=m=>m.reopened||['make','review'].includes(m.stage);
const peopleOn=s=>isCustomerRoom(s)&&s.people?.projectId===s.project?.id&&(s.people.on===true&&peopleStage(roomModel(s.project))||peopleRequests(s.project).length>0);
function peopleEntry(s){const open=peopleRequests(s.project).filter(openRequest).length;return `<section class="sx-extra sx-ppl-entry" data-room-in><div><h2>${esc(t('인플루언서 광고'))}</h2><p class="sx-small">${esc(open?t('진행 중인 의뢰가 {count}건 있어요. 어디까지 왔는지 보세요.',{count:open}):t('이 영상을 다른 채널에도 실어 보세요. 채널을 골라 의뢰하시면 담당자가 값과 일정을 확인해 드려요.'))}</p></div><button type="button" class="sx-go" data-room-go="people"><span>${esc(t('채널 보기',null,'list'))}</span>${arrow}</button></section>`;}
// 인플루언서 광고 칸: 화면 모듈(people-view.mjs)은 처음 열 때 app.mjs가 불러 s.peopleView로 둔다. 오기 전에는 기다림 한 줄.
function peopleRoom(s){
  const p=s.people,status=p.status==='ready'?'ready':p.status==='error'||s.peopleViewFailed?'error':'loading';
  const body=s.peopleView?s.peopleView({status,entries:p.entries,kind:s.project.studio?.request?.answers?.kind||'',filter:p.filter,requests:peopleRequests(s.project),hasVideo:(s.project.versions||[]).length>0,sheet:p.sheet||'',past:!!p.past,rosterOn:p.on===true}):status==='error'?`<div class="sx-ppl-page"><p class="sx-kicker">${esc(t('인플루언서 광고'))}</p><h1 class="sx-display" data-room-title>${esc(t('채널을 불러오지 못했어요'))}</h1><p class="sx-body">${esc(t('인터넷 연결을 확인한 뒤 다시 불러와 주세요.'))}</p><button type="button" class="sx-go is-solid" data-ppl-do="retry"><span>${esc(t('다시 불러오기'))}</span>${arrow}</button></div>`:`<div class="sx-ppl-page"><p class="sx-kicker">${esc(t('인플루언서 광고'))}</p><p class="sx-small" role="status">${esc(t('채널을 불러오고 있어요.'))}</p></div>`;
  return `<div class="sx-shell sx-room sx-ppl" data-mode="customer" data-tab="people" data-state="people">${body}${journalOf(s,'drawer',{tab:'people'})}</div>`;
}
// 고객 방 왼쪽 단의 입구 한 줄: 이번 달 한 장의 결론(없으면 가장 최근 리포트의 한 문장)과 「리포트 보기」. 휴대폰은 머리의 칸 이름이 숨으므로 이 줄이 입구다.
function marketingEntry(s){
  const m=s.marketing,uploadOnly=m?.wantedUpload&&!m?.wantedReports;
  const line=uploadOnly?t('가게 판매 통계 파일이나 캡처를 올려 주시면 담당자가 판매 결과표로 정리해 드려요.'):m.status==='ready'?marketingLine(m.heads)||t('아직 리포트가 없어요. 첫 조사가 끝나면 여기에 올라와요.'):t('SYNK가 조사해 올린 리포트를 여기에서 읽으실 수 있어요.');
  const cta=uploadOnly?t('판매 통계 올리기'):t('리포트 보기');
  return `<section class="sx-extra sx-mk-entry" data-room-in><div><h2>${esc(t('마케팅 성과'))}</h2><p class="sx-small">${esc(line)}</p></div><button type="button" class="sx-go" data-room-go="marketing"><span>${esc(cta)}</span>${arrow}</button></section>`;
}
// 마케팅 성과 칸: 화면 모듈(marketing-view.mjs)은 처음 열 때 app.mjs가 불러 s.marketingView로 둔다. 오기 전에는 기다림 한 줄.
function marketingRoom(s){
  const m=s.marketing,body=s.marketingView?s.marketingView({...m,canUpload:s.mode==='customer'&&!s.demo&&!s.example&&m.wantedUpload===true},{failed:!!s.marketingViewFailed}):s.marketingViewFailed?`<div class="sx-mk-page"><p class="sx-kicker">${esc(t('마케팅 성과'))}</p><h1 class="sx-display" data-room-title>${esc(t('리포트를 불러오지 못했어요'))}</h1><p class="sx-body">${esc(t('인터넷 연결을 확인한 뒤 다시 불러와 주세요.'))}</p><button type="button" class="sx-go is-solid" data-mk-do="retry"><span>${esc(t('다시 불러오기'))}</span>${arrow}</button></div>`:`<div class="sx-mk-page"><p class="sx-kicker">${esc(t('마케팅 성과'))}</p><p class="sx-small sx-mk-wait" role="status">${esc(t('리포트를 불러오고 있어요.'))}</p></div>`;
  return `<div class="sx-shell sx-room sx-mk" data-mode="customer" data-tab="marketing" data-state="marketing">${body}${journalOf(s,'drawer',{tab:'marketing'})}</div>`;
}
// 담당자 이름은 서버가 언어에 맞게 내려준다. 이름이 없을 때의 「담당자」만 화면 글이다.
// 사진 붙이기는 실제 손님 방에서, 서버가 문의 사진을 받는다고 알릴 때만(체험 · 직원 미리 보기 · 옛 서버는 글만).
const journalOf=(s,place,here,extra={})=>journalView(journalModel(s.project),{place,here,open:!!s.journalOpen,all:!!s.journalAll,talk:!!s.journalTalk,owner:s.project.ownerName||t('담당자'),attach:s.mode==='customer'&&!s.demo&&!!s.project?.studio?.request?.messagePhotos,...extra});
// 옛 흐름 단계 줄 · 「지금 할 일」 · 체험 안내(legacySteps부터 demoCredit까지)는 옛 흐름과 체험만 쓴다 — 한국어 그대로.
// i18n-skip-start
// 옛 흐름(체험 · 담당자가 만든 프로젝트)의 단계 낱말 줄. 단추는 기존 data-action="tab" 계약 그대로.
function legacySteps(s,next){
  const p=s.project,list=[['overview','현황'],...tabs.map(([key,,label])=>[key,label])],turn=next?turnOf(s,next):'team',note=key=>key==='overview'||!next?'':stageState(s,key,next,turn).label;
  return `<nav class="sx-steps" aria-label="제작 단계"><div class="sx-steps-run">${list.map(([key,label])=>`<button type="button" class="sx-step ${s.tab===key?'is-now':key!=='overview'&&finished(p,key)?'is-done':''}${key===next?.tab?' is-next':''}" data-action="tab" data-tab="${key}" ${s.tab===key?'aria-current="page"':''} ${note(key)?`title="${esc(note(key))}"`:''}>${esc(label)}</button>`).join('')}</div><div class="sx-steps-foot sx-small">${hasFinishedFilms()?`<button type="button" class="${s.tab==='films'?'is-now':''}" data-action="tab" data-tab="films" ${s.tab==='films'?'aria-current="page"':''}>완성 광고</button>`:''}${s.demo?'':'<button type="button" data-action="tab" data-tab="review" data-scroll="inquiry">담당자에게 묻기</button>'}</div></nav>`;
}
const stepsOf=(s,next)=>legacySteps(s,next);
const nextOf=(s)=>s.demo?{title:s.demoGuide.title,text:s.demoGuide.description,tab:s.demoGuide.tab,button:'이 단계 해 보기'}:nextDecision(s.project,false);
// 체험 안내: 크레딧처럼 조용히, 할 일 하나만.
function demoCredit(s){const g=s.demoGuide;return `<section class="sx-guide" data-demo-guide data-demo-action="${esc(g.action)}" aria-label="고객 체험 안내"><p class="sx-small"><b class="sx-no">${esc(g.step)} / ${esc(g.total)}</b> <span class="sx-guide-about">체험 프로젝트, 도담중공업 기업 홍보영상(가상 브랜드로 만든 자체 작품)</span></p><h2 class="sx-guide-title">${esc(g.title)}</h2><p class="sx-small">${esc(g.description)}</p><p class="sx-small sx-guide-note">${s.demoPersistent?`체험 기록은 ${s.desktopApp?'이 PC 앱':'이 브라우저'}에만 남고, 실제 의뢰나 승인으로 이어지지 않아요.`:s.desktopApp?'이 PC 앱에서는 체험 기록을 저장할 수 없어 창을 닫으면 사라져요. 실제 의뢰나 승인으로 이어지지 않아요.':'체험 기록을 저장할 수 없는 브라우저라 창을 닫으면 사라져요. 실제 의뢰나 승인으로 이어지지 않아요.'}</p><div class="sx-guide-act">${g.complete?`${inquiryLink('sx-go is-solid')}${lnk('처음부터 다시 체험','demo-reset')}<span class="sx-small">체험한 방식 그대로 실제 광고를 함께 만들어요.</span>`:`${go(g.canAdvance?g.button:'이 단계 해 보기','demo-next')}<span class="sx-small">로그인 없이 마음껏 눌러 보세요.</span>`}</div></section>`;}
// i18n-skip-end

// 의뢰서 서랍(2판 ①): 모든 방 화면에서 main 밖 한 자리(#room-brief)에 그린다(app.mjs render). 열림은 s.briefOpen — 실시간 다시 그리기 뒤에도 열린 채다.
// 준비 칸(바뀐 내용 · 준비 자료 · 납품 규격)도 여기 — 「준비 자료 확인」 같은 단추는 서랍을 열고 그 칸으로 굴린다(app.mjs showRoomPaper).
export function roomBriefView(s){if(!s.project||!isCustomerRoom(s))return '';return briefView(roomInfo(s),{open:!!s.briefOpen,prep:roomPrep(s)});}
// 고객 방(의뢰 흐름)
// 손님이 스스로 여는 읽기 전용 링크: 진짜 방에서만 만들 수 있다.
const ownShare=s=>s.mode==='customer'&&!s.demo&&!s.example?(s.customerShare?.projectId===s.project.id?s.customerShare:{active:false,url:''}):null;
function customerRoom(s){
  const p=s.project;
  // 1차안(2판 ③): 방 틀 그대로 — 나눈 말은 서랍(옛 왼쪽 단 side를 거뒀다), 차례 · 고른 방향 · 결제 · 받으실 날은 방 자료(roomInfo)에서.
  if(roomTab(s.tab)==='draft'){const d=draftModel(p);if(d)return draftView(d,{top:alertBox(s),journal:journalOf(s,'drawer',{tab:'draft'}),room:roomInfo(s)});}
  // 방향과 모델: 열린 제안이면 늘, 고른 뒤에는 「다시 고르기」(판이 오기 전까지)로 연다.
  // 제안이 바뀌었으면(안 id가 다르면) 옛 화면 상태(모델 · 펼침 · 둘 다 아니에요)를 그리기 전에 버린다(11-07 검수).
  const info=roomInfo(s);if(info.direction&&(info.state==='direction'||s.tab==='pick'&&info.direction.canPick)){const key=info.direction.options.map(o=>o.id).join(',');return directionScreen(info,{top:alertBox(s),ui:s.directionUi?.key===key?s.directionUi:{},journal:journalOf(s,'drawer',{tab:'pick'})});}
  const extras=roomExtras(p);
  const after=extras.map(item=>`<section class="sx-extra" data-room-in><div><h2>${esc(t(item.title))}</h2><p class="sx-small">${esc(t(item.text))}</p></div><button type="button" class="sx-go" data-room-do="paper" data-paper="${esc(item.paper)}"><span>${esc(t(item.button))}</span>${arrow}</button></section>`).join(''),entries=`${info.marketing?marketingEntry(s):''}${info.people?peopleEntry(s):''}`;
  // 기기 기억 안내는 지금 칸 그대로(안내 글 · 「이 기기 기억하기」 · 「괜찮아요」) — 넓은 화면은 무대 아래 띠, 휴대폰은 왼쪽 판 끝(2판 ①, 맹검 11-07 「시스템 안내가 내용 자리에 들어옴」).
  // 나눈 말은 서랍 하나(2판 ①): 되묻기 차례의 답 칸은 왼쪽 판 상태 카드에 있어 서랍 맨 위에 다시 두지 않는다. 의뢰서 · 받은 자료 · 준비 칸은 의뢰서 서랍(roomBriefView — main 밖).
  const customerShare=ownShare(s);info.out=s.passOn===true&&!s.demo; // 앱 안 화면에서 기기의 브라우저로 이 방을 들고 나갈 수 있는 서버인가(app.mjs goOutside)
  return roomView(info,{bar:false,top:alertBox(s),after,entries,tail:s.mode==='customer'&&!s.demo&&p.mail?.ask===true&&!s.mailQuiet?(info.persona||info.state==='model'?mailOffer():mailLine()):s.rememberOffer?(info.persona||info.state==='model'?rememberOffer(s):rememberLine()):'',journal:journalOf(s,'drawer',{tab:'overview'},{pin:info.state!=='ask'}),share:customerShare,addonOpen:s.addonOpen||'',ui:info.proposal?.key&&s.proposeUi?.key===info.proposal.key?s.proposeUi:{}});
}
// 옛 흐름의 현황 · 옛 탭(overviewScreen부터 legacyStage까지)은 의뢰 흐름이 아닌 프로젝트와 체험만 쓴다 — 한국어 그대로.
// i18n-skip-start
// 옛 흐름의 현황: 고객 방과 같은 짜임. 왼쪽 지금 할 일, 오른쪽 지금 단계의 실제 작업물, 아래 인화지에 고른 것과 소식.
function overviewScreen(s,next){
  const p=s.project,st=studio(p),versions=p.versions||[],previews=versions.filter(v=>v.kind==='preview'),finals=versions.filter(v=>v.kind==='final'),latest=previews.at(-1),final=finals.at(-1);
  const clip=version=>{const url=safeUrl(version?.media?.url,{media:true});return url&&version.media.mimeType?.startsWith('video/')?`<video class="sx-q-fill" src="${esc(url)}" preload="metadata" muted playsinline aria-hidden="true" data-hold></video>`:'';};
  if(s.demo){
    if(next.tab==='review'&&latest){const inner=clip(latest);if(inner)return {preview:true,html:`${inner}<p class="sx-small sx-room-cap">${esc(latest.label)}</p>`};}
    if(next.tab==='history'&&final){const inner=clip(final);if(inner)return {preview:true,html:`${inner}<p class="sx-small sx-room-cap">${esc(final.label)}</p>`};}
    const shownDemo=item=>item.visibility!=='internal',demoConcepts=(st.concepts||[]).filter(shownDemo),demoScenes=(st.scenes||[]).filter(shownDemo);
    if(next.tab==='concepts'){const c=demoConcepts.find(item=>imageSource(item));if(c)return {preview:true,html:`<img class="sx-q-fill" src="${esc(imageSource(c))}" data-cap alt="" decoding="async"><p class="sx-small sx-room-cap">콘셉트 ${demoConcepts.length}개</p>`};}
    const demoScene=demoScenes.find(item=>imageSource(item));
    if(demoScene)return {preview:true,html:`<img class="sx-q-fill" src="${esc(imageSource(demoScene))}" data-cap alt="" decoding="async"><p class="sx-small sx-room-cap">장면 ${demoScenes.length}개. 장면 이미지는 그 컷의 첫 화면이라 움직이는 동안 작은 부분은 달라질 수 있어요.</p>`};
    return {preview:true,html:`<img class="sx-q-fill" src="./assets/request/sheet-dodam-04.webp" data-cap alt="" decoding="async"><p class="sx-small sx-room-cap">다음에 받으실 장면 이미지의 예시예요. 장면 이미지는 그 컷의 첫 화면이라 움직이는 동안 작은 부분은 달라질 수 있어요.</p>`};
  }
  const pickVersion=list=>{for(let i=list.length-1;i>=0;i--){const v=list[i],url=safeUrl(v?.media?.url,{media:true}),mime=v?.media?.mimeType||'';if(url||safeUrl(v?.url))return {v,url,mime};}return null;};
  const chosen=(p.stage==='delivered'||next.tab==='history')?pickVersion(finals)||pickVersion(previews):pickVersion(previews)||pickVersion(finals);
  if(chosen){
    const {v,url,mime}=chosen,tab=v.kind==='final'?'history':'review',label=v.label||(v.kind==='final'?'완성본':'시안');
    if(url&&mime.startsWith('video/'))return {preview:true,html:`<video class="sx-q-fill" src="${esc(url)}" preload="metadata" muted playsinline aria-hidden="true" data-hold></video><button type="button" class="sx-room-play" data-action="tab" data-tab="${tab}"><span class="sr">${esc(label)} 보기</span></button><p class="sx-small sx-room-cap">${esc(label)}</p>`};
    if(url&&mime.startsWith('image/'))return {preview:true,html:`<img class="sx-q-fill" src="${esc(url)}" data-cap alt="${esc(label)}" decoding="async"><button type="button" class="sx-room-play" data-action="tab" data-tab="${tab}"><span class="sr">${esc(label)} 보기</span></button><p class="sx-small sx-room-cap">${esc(label)}</p>`};
    return {preview:true,html:`<div class="sx-room-media">${mediaView(v)}</div><p class="sx-small sx-room-cap"><button type="button" class="sx-link" data-action="tab" data-tab="${tab}">${esc(label)} · 열기</button></p>`};
  }
  const shown=item=>item.visibility!=='internal',concepts=(st.concepts||[]).filter(shown),sceneList=(st.scenes||[]).filter(shown);
  if(next.tab==='concepts'){const c=concepts.find(item=>imageSource(item));if(c)return {preview:false,html:`<img class="sx-q-fill" src="${esc(imageSource(c))}" data-cap alt="" decoding="async"><p class="sx-small sx-room-cap">콘셉트 ${concepts.length}개</p>`};}
  const scene=sceneList.find(item=>imageSource(item));
  if(scene)return {preview:false,html:`<img class="sx-q-fill" src="${esc(imageSource(scene))}" data-cap alt="" decoding="async"><p class="sx-small sx-room-cap">장면 ${sceneList.length}개. 장면 이미지는 그 컷의 첫 화면이라 움직이는 동안 작은 부분은 달라질 수 있어요.</p>`};
  const concept=concepts.find(item=>imageSource(item));
  if(concept)return {preview:false,html:`<img class="sx-q-fill" src="${esc(imageSource(concept))}" data-cap alt="" decoding="async"><p class="sx-small sx-room-cap">콘셉트 ${concepts.length}개</p>`};
  return {preview:false,html:''};
}
function legacyTalk(p){
  const list=(p.messages||[]).filter(m=>m.action==='support'||m.author==='staff'),recent=list.slice(-4).reverse();
  return `<aside class="sx-journal sx-legacy-talk" aria-label="담당자와 나눈 말">
    <header class="sx-j-head"><h2 class="sx-serif">담당자와 나눈 말</h2>${list.length>4?'<button type="button" class="sx-quiet" data-action="tab" data-tab="review" data-scroll="inquiry">전체 보기</button>':''}</header>
    <form class="sx-j-say" data-form="support"><textarea name="text" rows="1" maxlength="3000" required placeholder="담당자에게 물어보세요" aria-label="담당자에게 물어보기" data-grow></textarea><button type="submit" class="sx-go" data-mutate><span>보내기</span>${arrow}</button></form>
    ${recent.length?`<ol class="sx-j-list" aria-label="지난 말">${recent.map(m=>`<li class="sx-j-row is-talk" data-who="${esc(m.author||'')}"><p class="sx-j-meta"><b>${esc(m.authorName||(m.author==='staff'?p.ownerName||'담당자':'고객'))}</b>${m.at&&stamp(m.at)?` <time datetime="${esc(m.at)}">${esc(stamp(m.at))}</time>`:''}</p><p class="sx-body sx-j-text">${esc(m.text)}</p></li>`).join('')}</ol>`:'<p class="sx-small sx-j-empty">궁금한 점을 남기시면 담당자가 이곳에 답해 드려요.</p>'}
  </aside>`;
}
function legacyOverview(s){
  const p=s.project,next=nextOf(s),turn=turnOf(s,next),screen=overviewScreen(s,next),heroCls=screen.preview?' is-preview-first':screen.html?'':' is-no-screen';
  return `<div class="sx-shell sx-room" data-mode="${esc(s.mode)}" data-tab="overview" data-state="overview" data-demo-overview="${s.demo?'true':'false'}">
    <section class="sx-room-hero${heroCls}">
      <div class="sx-room-left">
        <div class="sx-room-main">
          ${alertBox(s)}
          <section class="sx-next-block">${s.demo?`<p class="sx-small sx-demo-line">체험 프로젝트예요. 도담중공업 기업 홍보영상은 가상 브랜드로 만든 자체 작품이에요. ${s.demoPersistent?`체험 기록은 ${s.desktopApp?'이 PC 앱':'이 브라우저'}에만 남고, 실제 의뢰나 승인으로 이어지지 않아요.`:'체험 기록은 창을 닫으면 사라지고, 실제 의뢰나 승인으로 이어지지 않아요.'}</p>`:''}<p class="sx-kicker sx-turn"><i class="${turn==='customer'?'is-you':''}" aria-hidden="true"></i>${s.demo?`${esc(s.demoGuide.step)} / ${esc(s.demoGuide.total)}`:esc(turnLabel(s,turn))}<span>${esc(stages[p.stage]||p.stage)} · 6단계 중 ${doneCount(p)}단계 끝${p.dueDate?` · 전달 예정 ${esc(day(p.dueDate))}`:''}</span></p>
          <h1 class="sx-display">${esc(next.title)}</h1>
          <p class="sx-body sx-room-lead">${esc(next.text)}</p>
          <div>${s.demo?(s.demoGuide.complete?`${inquiryLink('sx-go is-solid')}`:go(s.demoGuide.canAdvance?s.demoGuide.button:'이 단계 해 보기','demo-next')):go(next.button,'tab',`data-tab="${esc(next.tab)}"${next.scroll?` data-scroll="${esc(next.scroll)}"`:''}`)}</div></section>
          ${next.note?`<p class="sx-note"><span>담당자 안내</span>${esc(next.note)}</p>`:''}
          ${s.rememberOffer&&s.mode==='customer'&&!s.demo?rememberOffer(s):''}
          ${legacySteps(s,next)}
        </div>
        ${!s.demo&&!screen.preview?legacyTalk(p):''}
      </div>
      ${screen.html?`<div class="sx-room-screen">${screen.html}</div>`:''}
    </section>
    <section class="sx-legacy sx-overview-paper">${overviewChanges(p,next)}${overviewTiles(s)}</section>
  </div>`;
}
// 옛 탭(제작 설계 · 취향 보드 · 콘셉트 · 장면, 의뢰 흐름 손님의 준비 자료 · 규격표 · 바뀐 내용): 위는 검정 제목, 아래는 불을 켠 인화지 문서. 그림이 주인공인 콘셉트 · 장면은 끝까지 어둡게.
function legacyStage(s){
  const p=s.project,room=isCustomerRoom(s),next=room?null:nextOf(s),here=next?.tab===s.tab,info=STAGE[s.tab]||STAGE.strategy,label=tabs.find(t=>t[0]===s.tab)?.[2]||'';
  const body=room&&s.tab==='strategy'?'':({strategy:strategyView,direction:directionView,concepts:conceptView,storyboard:storyboardView}[s.tab]||strategyView)(s);
  const nextRow=!room&&!s.demo&&!here&&next?`<p class="sx-next sx-small"><b>${esc(turnLabel(s,turnOf(s,next)))}</b> ${esc(next.title)} <button type="button" class="sx-link" data-action="tab" data-tab="${esc(next.tab)}"${next.scroll?` data-scroll="${esc(next.scroll)}"`:' data-scroll="content"'}>${esc(next.button)}</button></p>`:'';
  return `<div class="sx-shell${s.demo?' is-demo':''}" data-mode="${esc(s.mode)}" data-tab="${esc(s.tab)}">
    <header class="sx-shell-head">
      <div class="sx-shell-copy"><p class="sx-kicker">${esc(info.no?info.no+' · ':'')}${esc(label)}</p><h1 class="sx-display">${esc(info.title[0])} ${esc(info.title[1])}</h1><p class="sx-body">${keepDots(esc(info.text))}</p>${nextRow}${s.demo?'':lnk('최신 내용 불러오기','refresh')}</div>
      ${s.demo?demoCredit(s):''}
      ${stepsOf(s,next)}
    </header>
    <section class="tab-panel sx-legacy" data-current-tab="${esc(s.tab)}" data-here="${here}">${alertBox(s)}${!room&&(here||s.mode!=='customer')?confirmationScope(s):''}${scheduleView(s)}<div class="stage-content" data-stage-content>${s.tab==='strategy'?changesView(s)+kickoffView(s):''}${body}${s.tab==='strategy'&&!s.demo?deliverablesView(s):''}${s.tab==='direction'&&!s.demo?samplesPanel(s):''}</div></section>
  </div>`;
}
// i18n-skip-end
// 영상 확인: 어두운 방. 가운데 영상, 왼쪽 크레딧, 오른쪽 기둥(비교 문장 · 의견 · 승인), 아래 프레임 띠.
const isFilm=v=>!!(v?.media?.mimeType?.startsWith('video/')&&safeUrl(v.media.url,{media:true}));
// 사진 상품(모델이 제품을 든 사진 — 2026-11-12): 보이는 판이 영상이 아니면 시각 · 재생이 없다. 그때는 「영상 · 그 순간 · 길이」 대신 사진 말을 쓴다(영상 상품은 그대로).
const isPhoto=p=>p?.studio?.request?.answers?.package==='photo';
// 사진 상품의 그림 판(photo): 사진은 불러와지면 자기 비율로 상자를 맞추고(film-review.mjs — data-photo-shot), 누르면 크게 본다. 영상 상품의 그림 판은 mediaView 그대로다.
const reviewFilm=(v,photo=false)=>{const url=safeUrl(v?.media?.url,{media:true});if(url&&v.media.mimeType?.startsWith('video/'))return `<video id="review-video" playsinline preload="metadata" src="${esc(url)}" data-version="${esc(v.id)}" aria-label="${esc(v.label)}"></video>`;if(photo&&url&&v.media.mimeType?.startsWith('image/'))return `<button type="button" class="sx-dr-zoom" data-action="image" data-src="${esc(url)}" data-label="${esc(v.label)}" data-close="${esc(t('닫기'))}" data-zoom="${esc(t('확대해서 보기'))}" aria-label="${esc(t('{name} 크게 보기',{name:v.label}))}"><img src="${esc(url)}" alt="${esc(v.label)}" data-photo-shot></button>`;return mediaView(v);};
// 영상이 오기 전 한 장(판 3c): 첫 프레임이 서기까지 검은 상자 대신 깐다 — film-review가 프레임이 서면 걷는다. 예시는 판에 붙은 poster,
// 실제 손님은 마지막 장면 이미지 판에서 멈춰 서는 자리(film-review POSTER_AT, 끝 컷 쪽)의 컷 — 영상의 그 순간과 같은 컷의 첫 화면이다. 없으면 비운다.
const STILL_AT=.84;
function filmStill(p,v){
  const own=safeUrl(v?.poster||'',{media:true});if(own)return own;
  const cuts=draftModel(p)?.cuts||[],total=cuts.reduce((sum,cut)=>sum+cut.seconds,0);if(!total)return '';
  let end=0;const at=total*STILL_AT,hit=cuts.find(cut=>(end+=cut.seconds)>at);
  return safeUrl((hit?.src?hit:cuts.findLast(cut=>cut.src))?.src||'',{media:true});
}
function reviewMarks(p,current,messages){
  const rounds=p.studio?.feedbackRounds||{},marks=[];
  for(const d of rounds.drafts||[])if(d.current&&d.versionId===current.id)for(const i of d.items||[])if(Number.isFinite(i.seconds))marks.push({t:i.seconds,text:i.text,kind:'draft',label:t('초안',null,'mark')});
  for(const r of rounds.rounds||[])if(r.versionId===current.id)for(const i of r.items||[])if(Number.isFinite(i.seconds))marks.push({t:i.seconds,text:i.text,kind:i.resolved?'done':'sent',label:t('{n}차',{n:r.number})});
  for(const m of messages)if(m.versionId===current.id&&Number.isFinite(m.seconds))marks.push({t:m.seconds,text:m.text,kind:m.resolved?'done':'sent',label:m.authorName||t('의견',null,'mark')});
  return marks.sort((a,b)=>a.t-b.t);
}
function reviewLine(p,current,latest,previews){
  // 판 이름에 담당자가 붙인 설명(「2차 시안 · 뚜껑 접사 더함」)은 시안 탭에 보이고 문장에는 앞말만 쓴다.
  const name=String(current.label).split(' · ')[0],josa=ieyo(name);
  if(current.kind==='final')return t('{name}{josa}.',{name,josa});
  const at=previews.findIndex(v=>v.id===current.id),prior=at>0?previews[at-1]:null;
  if(current.id!==latest?.id)return t('{name}{josa}. 지금 보고 계신 판은 수정 전이에요.',{name,josa});
  if(current.approvedAt)return t('{name}{eul} 확정하셨어요. 완성본을 준비해 드려요.',{name,eul:eulOf(name)});
  const open=()=>t('{name}{josa}. 바꿀 곳이 있으면 그 순간에 의견을 남겨 주세요.',{name,josa});
  if(!prior)return open();
  const asked=(p.messages||[]).filter(m=>m.versionId===prior.id&&m.author==='customer'&&m.action==='feedback'),fixed=asked.filter(m=>m.resolved||m.demoResultVersionId===current.id);
  return asked.length?t('{name}{josa}. 지난 의견 {count}개 중 {fixed}개를 반영했어요.',{name,josa,count:asked.length,fixed:fixed.length}):open();
}
// 문의 글 줄 — 옛 흐름 · 체험의 묻기 칸만 쓴다(의뢰 흐름 손님은 일지가 맡는다).
const threadRow=m=>`<article class="sx-thread-row" data-author="${esc(m.author||'')}" data-message-id="${esc(m.id)}" tabindex="-1"><p class="sx-small"><b>${esc(m.authorName)}</b> ${esc(stamp(m.at))}${m.resolved?' · 처리됨':''}</p><p class="sx-body">${esc(m.text)}</p>${Number.isFinite(m.seconds)?lnk(clock(m.seconds)+' 장면 보기','seek',`data-version="${esc(m.versionId)}" data-seconds="${esc(m.seconds)}"`):''}</article>`; // i18n-skip
// 옛 흐름 · 체험의 영상 확인 갈래(왼쪽 크레딧 · 묻기 칸 · 묻기 단추) — 의뢰 흐름 손님은 쓰지 않는다. 한국어 그대로.
// i18n-skip-start
const legacyCredit=(s,p,current,next)=>`<div class="sx-dr-credit"><h1 class="sx-serif">${esc(p.title)}</h1><p class="sx-small">${esc(tabs.find(t=>t[0]==='review')[2])}, ${esc(current.label)}</p>${current.guide?`<p class="sx-body sx-dr-memo"><span class="sx-small">담당 ${esc(p.ownerName||'')}</span>${esc(current.guide)}</p>`:''}${next&&next.tab!=='review'?`<p class="sx-next sx-small"><b>${esc(turnLabel(s,turnOf(s,next)))}</b> ${esc(next.title)} <button type="button" class="sx-link" data-action="tab" data-tab="${esc(next.tab)}"${next.scroll?` data-scroll="${esc(next.scroll)}"`:' data-scroll="content"'}>${esc(next.button)}</button></p>`:''}</div>`;
const legacyAsk=(s,p,latest,staleDraft,panel,messages)=>`<div class="sx-panel" data-panel="ask" ${panel==='ask'?'':'hidden'}>
        <form class="review-form sx-say is-open" data-form="feedback" id="review-feedback">${staleDraft?`<div class="sx-alert"><strong>이 글은 이전 시안을 보며 쓴 의견이에요.</strong><div>새 시안으로 저절로 옮겨지지 않아요. 옮겨 쓰면 영상 시간은 다시 넣어 주세요.</div>${lnk('최신 시안으로 옮겨 쓰기','move-feedback-draft')}</div>`:''}<input type="hidden" name="action" value="support"><label class="sx-small" for="review-ask">${latest?.approvedAt?'일정이나 파일에 대해 궁금한 점':'일정이나 파일에 대해 궁금한 점을 적어 주세요. 영상을 고칠 의견은 의견 칸으로 돌아가 그 장면에서 남겨 주세요.'}</label><textarea id="review-ask" name="text" rows="2" required maxlength="3000" placeholder="궁금한 점을 적어 주세요." data-grow></textarea><div class="sx-say-tools"><button type="submit" class="sx-go" data-mutate ${s.feedbackDraftVersion&&s.feedbackDraftVersion!==latest?.id&&s.feedbackDraftAction!=='support'?'disabled':''}><span>문의 보내기</span>${arrow}</button>${lnk('의견으로 돌아가기','review-panel','data-panel="note"')}</div><p class="sx-small">보내면 담당자에게 바로 보여요.</p></form>
        <div class="sx-thread">${messages.slice().reverse().map(threadRow).join('')}</div>${comments(p.studio?.comments||[],'project',null,s.notificationCommentId)}
      </div>`;
const legacyAskLink=()=>lnk('담당자에게 묻기','review-panel','data-panel="ask"');
// i18n-skip-end
function reviewRoom(s){
  // 의뢰 흐름 손님(판 3, 11-08)은 영상 확인과 납품이 화면 하나다(watchRoom). 최종본이 오면 처음 보이는 판은 최종본이다.
  const p=s.project,room=isCustomerRoom(s),versions=p.versions||[],previews=versions.filter(v=>v.kind==='preview'),finals=versions.filter(v=>v.kind==='final'),latest=previews.at(-1),current=versions.find(v=>v.id===s.versionId)||(room?mainFinal(p):null)||latest||versions.at(-1);
  if(!current)return room?customerRoom(s):askRoom(s);
  const approval=previewApprovalState(p,{demo:s.demo}),latestActive=current.id===latest?.id,rounds=p.studio?.feedbackRounds;
  const messages=(p.messages||[]).filter(m=>!(rounds?.rounds||[]).some(r=>r.items?.some(i=>i.messageId===m.id))).filter(m=>m.versionId===current.id||m.action==='support'||m.author==='staff');
  const previous=previews.length>1&&isFilm(current)&&isFilm(previews.at(-2))?previews.at(-2):null,comparing=!!(s.compare&&previous&&latestActive);
  const draftCount=s.demo?0:(rounds?.drafts||[]).filter(d=>d.current&&d.versionId===latest?.id).reduce((n,d)=>n+(d.items?.length||0),0);
  const past=approval.status==='superseded',approved=!!latest?.approvedAt&&!past,collect=!approved&&!past&&draftCount>0,video=isFilm(current),photo=isPhoto(p)&&!video;
  const marks=video?reviewMarks(p,current,messages):[],still=video?filmStill(p,current):'';
  const scenes=(p.studio?.scenes||[]).filter(scene=>scene.visibility!=='internal'&&Number(scene.duration)>0);
  let from=0;const sceneRows=scenes.map(scene=>{const row={title:scene.title,from,to:from+Number(scene.duration)};from=row.to;return row;});
  if(room)return watchRoom(s,{versions,previews,finals,latest,current,latestActive,approval,approved,past,previous,comparing,draftCount,collect,video,photo,marks,still,sceneRows,sceneEnd:from});
  // 여기부터 의뢰 흐름이 아닌 프로젝트와 체험의 영상 확인이다.
  const next=nextOf(s),staleDraft=!s.demo&&!!s.feedbackDraftVersion&&s.feedbackDraftVersion!==latest?.id&&s.feedbackDraftAction!=='support';
  const url=safeUrl(current.media?.url,{media:true}),panel=s.reviewPanel==='ask'||staleDraft?'ask':'note';
  // 승인 사유(approval.reason)는 서버가 정한 문장이거나 production-context의 같은 문장이다 — 그리는 자리에서 옮긴다.
  const decideHint=!latest?'':approved?'':collect?t('보내기 전까지는 저희에게 보이지 않아요.'):!approval.canApprove?t(approval.reason):!latestActive?t('최신 시안을 고른 뒤 확정해 주세요.'):t('이 시안으로 완성본을 만들까요?');
  const decideButton=!latest?'':approved?`<p class="sx-review-done">${esc(t('확정을 마쳤어요'))} <span class="sx-small">${esc(latest.label)}, ${esc(stamp(latest.approvedAt))}</span></p>`:collect?go(t('의견 {count}개 보내기',{count:draftCount}),'open-round-submit'):`<button type="button" class="sx-go is-solid" data-action="approve" data-id="${esc(latest.id)}" ${!approval.canApprove||!latestActive?'disabled':''}><span>${esc(t('이 시안 확정하기'))}</span>${arrow}</button>`;
  const statusLine=approved&&latestActive?'':reviewLine(p,current,latest,previews);
  return `<div class="sx-review sx-dr sx-shell${comparing?' is-compare':''}${s.demo?' is-demo':''}" data-mode="${esc(s.mode)}" data-tab="review" data-shape="tall">
    <figure class="sx-dr-films${comparing?' compare-grid':''}"><div class="sx-dr-box" data-film-box>${reviewFilm(current)}${still?`<img class="sx-dr-still" src="${esc(still)}" alt="" decoding="async" data-film-still><span class="sx-small sx-dr-wait" aria-hidden="true">${esc(t('영상을 불러오고 있어요'))}</span>`:''}${video?`<button type="button" class="sx-dr-play" data-film-toggle><i aria-hidden="true"></i><span>${esc(t('재생'))}</span></button>`:''}${comparing?`<figcaption class="sx-small sx-film-label">${esc(current.label)}</figcaption>`:''}</div>${comparing?`<div class="sx-dr-box is-other"><video playsinline muted preload="metadata" src="${esc(safeUrl(previous.media?.url,{media:true}))}" data-version="${esc(previous.id)}" aria-label="${esc(previous.label)}"></video><figcaption class="sx-small sx-film-label">${esc(previous.label)}</figcaption></div>`:''}</figure>
    <header class="sx-dr-left">
      ${s.demo?demoCredit(s):legacyCredit(s,p,current,next)}
      <div class="sx-dr-left-foot">${stepsOf(s,next)}</div>
    </header>
    <aside class="sx-dr-right">
      ${alertBox(s)}
      <div class="sx-vers sx-small" role="group" aria-label="${esc(t('시안',null,'versions'))}">${versions.filter(v=>v.kind==='preview'||v.id===current.id||v.kind==='final').map(v=>`<button type="button" class="${v.id===current.id?'is-now':''}" aria-pressed="${v.id===current.id}" data-action="version-pick" data-id="${esc(v.id)}">${esc(v.label)}</button>`).join('')}${previous&&latestActive&&video?`<button type="button" class="sx-vs" data-action="compare">${esc(comparing?t('한 편만 보기'):t('나란히 보기'))}</button>`:''}</div>
      ${statusLine?`<p class="sx-review-line">${esc(statusLine)}</p>`:''}
      ${!latestActive&&latest&&current.kind==='preview'&&!s.demo?`<p class="sx-small sx-review-new">${esc(t('새 시안이 도착했어요. 보던 영상과 쓰던 의견은 그대로 있어요.'))} ${lnk(t('최신 시안 보기'),'latest-version')}</p>`:''}
      <p id="video-error" class="sx-small sx-review-error" hidden>${esc(t('영상을 재생하지 못했어요. 인터넷 연결을 확인하고, 계속 안 되면 담당자에게 알려 주세요.'))}</p>
      <div class="sx-panel" data-panel="note" ${panel==='note'?'':'hidden'}>${s.demo?demoNotes(s,current,latest,latestActive,messages):feedbackRoundsColumn(s)}</div>
      ${s.demo?'':legacyAsk(s,p,latest,staleDraft,panel,messages)}
      <section class="sx-review-decide" id="review-approval" tabindex="-1" aria-label="${esc(t('시안 확정'))}">
        ${decideHint?`<p class="sx-small">${esc(decideHint)}</p>`:''}
        ${decideButton}
        <div class="sx-review-sub sx-small">${url?`<a class="sx-link" href="${esc(saveUrl(url,s.embedded))}" download="${esc(downloadName(p,current))}">${esc(t('파일 받기',null,'download'))}</a>`:''}${s.demo||panel==='ask'?'':legacyAskLink()}</div>
        ${reviewOpen(s)}
      </section>
    </aside>
    ${video?`<div class="sx-dr-bottom sx-review-bottom">
      <div class="sx-diff sx-small" data-diff hidden>${esc(t('달라진 곳'))} <span class="sx-no"></span></div>
      <div class="sx-line" data-line>
        <i class="sx-line-thumb" data-slider role="slider" tabindex="0" aria-label="${esc(t('영상 시간'))}" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"></i>
        <div class="sx-cells" data-cells aria-hidden="true"></div>
        <i class="sx-head" data-head aria-hidden="true"></i>
        ${marks.map(m=>`<button type="button" class="sx-mark is-${m.kind}" data-action="seek" data-version="${esc(current.id)}" data-seconds="${m.t}" data-mark-at="${m.t}" data-text="${esc(m.label+' · '+String(m.text||'').slice(0,80))}" aria-label="${esc(t('{time} {label} 의견 장면 보기',{time:clock(m.t),label:m.label}))}"></button>`).join('')}
        <figure class="sx-peek" data-peek hidden><canvas></canvas><figcaption class="sx-no"></figcaption></figure>
      </div>
      <div class="sx-review-under"><span class="sx-small sx-review-tc" data-tc>0:00</span>${sceneRows.length>1?`<ol class="sx-scenes sx-small" data-scenes data-total="${from}" hidden>${sceneRows.map(row=>`<li data-scene-from="${row.from}" data-scene-to="${row.to}" data-w="${row.to-row.from}"><button type="button" data-seek="${row.from}">${esc(row.title)}</button></li>`).join('')}</ol>`:''}</div>
    </div>`:''}
  </div>`;
}
// 수령 확인 뒤 짧은 후기(12-05): 받았다고 누른 고객에게만 후기 단추를 둔다. 이미 남겼으면 보고 고치는 단추가 된다.
// 지금 묶음을 수령 확인했거나, 최종본이 더해지기 전 묶음에 남긴 후기가 있으면(v2-r3 GA8) 후기 창을 연다. 후속 시안이 올라 지금 묶음이 없거나(deliveryKey null) 시안 검토 중이어도 이전 후기 단추는 남긴다(v2-r4 GA10).
export const reviewOpen=s=>{const c=s.project?.closeout;if(s.mode!=='customer'||!c)return '';const current=!!(c.receipt&&c.canReview),earlier=Array.isArray(c.earlierReviews)&&c.earlierReviews.length>0;if(!current&&!earlier)return '';return `<button type="button" class="sx-quiet sx-review-open" data-action="open-delivery-review">${esc(current?(c.review?t('남긴 후기 보기'):t('짧은 후기 남기기')):t('이전 납품 후기 보기'))}</button>`;};
// 의뢰 흐름 손님의 영상 확인과 납품(하늘 한 벌, 2026-12-04 — 설계 docs/디자인/PULSE고객앱_다시짓기_20261203/하늘_짓기.md 「방」):
// 방 틀(data-room-a) 그대로 왼쪽은 글과 영상, 오른쪽 유리 판은 의견과 승인이다. 최종본을 볼 때는 판이 받을 파일이 된다.
// 고칠 곳을 찾는 화면이라 영상 위에는 아무것도 얹지 않는다. 재생 · 시간줄 · 의견 표시 · 크게 보기는 영상 옆(휴대폰 · 가로 영상은 아래)의 유리 판에 있고, 영상 가운데의 재생 표는 처음 한 번만 보인다. 듣개는 film-review.mjs가 옛 화면과 같이 단다.
// 차례 · 제목 · 이끄는 글: 누가 할 차례인지는 승인 판정(approval — 서버가 정한 값)을 따른다. 손님이 초안을 적는 동안에도 밑 판정(underlyingStatus)으로 고치는 중 · 확인하는 중을 그대로 말한다.
// 차례는 보고 있는 탭이 아니라 이 건의 지금 차례다 — 지난 시안이나 승인한 시안을 눌러 봐도 방 첫 화면과 같은 차례이고, 받으신 뒤에는 어느 탭이든 마쳤어요다(12-05 검수).
// 최종본이 왔는지는 지금 묶음(승인한 최신 시안의 최종본)으로 본다(GB4): 앞 묶음의 파일이 있어도 새 시안의 최종본이 없으면 준비하는 중이다.
// 시안 뒤에 고친 판을 다시 확인하거나 그 판대로 새 시안을 만드는 동안(past, 12-19)은 방 첫 화면과 같은 차례를 말하고, 보고 있는 시안은 고치기 전 판이라고 한다. 승인 단추와 의견 칸 대신 지금 차례의 글과 그리로 가는 단추를 둔다.
function watchCopy(p,{previews,latest,current,latestActive,approval,approved,past,now,photo}){
  const name=String(current.label).split(' · ')[0],phase=underlyingStatus(approval),received=!!p.closeout?.receipt,ready=!!mainFinal(p);
  const turn=received?'done':past?now.turn:approved?(ready?'you':'us'):phase==='feedback_pending'||phase==='team_review'?'us':'you';
  // 다시 납품했거나 고친 시안이 올라온 뒤에 연 앞 납품 파일은 받을 완성본이 아니라 지난 판이다.
  if(current.kind==='final'&&inCurrentBundle(p,current))return received?{turn:'done',title:t('완성본을 받으셨어요'),text:t('받으신 파일은 언제든 꺼내 쓰실 수 있도록 따로 보관해 주세요.')}:{turn:'you',title:t('완성본을 받으세요'),text:t('올릴 곳에 맞는 파일을 내려받으실 수 있어요.')};
  if(past&&current.kind!=='final')return {turn,title:name,text:t('고치기 전 시안이에요. 고친 판대로 만든 새 시안이 오면 여기에서 보실 수 있어요.')};
  if(!latestActive)return {turn,title:name,text:t('지금 보고 계신 판은 수정 전이에요.')};
  if(approved)return ready?{turn,title:t('확정을 마쳤어요'),text:photo?t('완성본이 도착했어요',null,'photo'):t('완성본이 도착했어요')}:{turn:'us',title:t('확정을 마쳤어요'),text:t('완성본을 준비하고 있어요. 올라오면 알려 드릴게요.')};
  if(phase==='feedback_pending')return {turn,title:t('의견을 반영하고 있어요'),text:t('보내 주신 의견대로 고쳐서 다시 보내 드려요.')};
  // 지난 의견이 이 시안에 다 들어간 뒤에만 승인할 수 있다(approval) — 그때 몇 개였는지 알린다.
  const prior=previews.at(-2),asked=prior?(p.messages||[]).filter(m=>m.versionId===prior.id&&m.author==='customer'&&m.action==='feedback').length:0;
  const text=phase==='team_review'?t(TEAM_REVIEW_REASON):asked?t('지난 의견 {count}개를 반영했어요.',{count:asked}):photo?t('바꿀 곳이 있으면 의견을 남겨 주세요.'):t('바꿀 곳이 있으면 그 순간에 의견을 남겨 주세요.');
  return {turn,title:t('{name}{josa} 왔어요',{name,josa:igaOf(name)}),text};
}
function watchRoom(s,view){
  const p=s.project,{versions,finals,latest,current,latestActive,approval,approved,past,previous,comparing,draftCount,collect,video,photo,marks,still,sceneRows,sceneEnd}=view,final=current.kind==='final',now=past?roomCopy(roomInfo(s)):null,copy=watchCopy(p,{...view,now}),ratio=draftModel(p)?.ratio||ratioOf(p.studio?.request?.answers||{});
  // 판 고르기: 시안은 모두, 최종본은 지금 납품 묶음만 — 다시 납품한 뒤 같은 이름이 두 번 서지 않는다(앞 파일을 열어 본 때도 같다, 재검수 GC6). 앞 묶음의 파일은 납품 칸의 접힌 줄과 「나눈 말」에서 연다.
  const receiving=final&&inCurrentBundle(p,current);
  // 판 고르기에 함께 서는 최종본: 「나눈 말」의 「지금 화면」은 이 파일들의 줄에만 붙는다(195 핵심 검수 GB4). 지금 묶음을 볼 때는 그 묶음 전부이고,
  // 앞 묶음의 파일을 열어 본 때는 그 파일 하나다. 같은 앞 묶음의 다른 파일은 판 고르기에 없으니 「나눈 말」에서 「열기」로 연다(다시 검수 카본 A1).
  const groups=finalGroups(p),together=receiving?finals.filter(v=>groups.get(v.id)===groups.get(current.id)).map(v=>v.id):final?[current.id]:[];
  const shown=versions.filter(v=>v.kind==='preview'||v.kind==='final'&&inCurrentBundle(p,v)),solid=(label,attrs)=>`<button type="button" class="sx-go is-solid" ${attrs}><span>${esc(label)}</span></button>`;
  // 판 아래 줄: 지금 할 일 하나만. 의견을 담아 두었으면 보내기, 없으면 승인, 지난 판을 보고 있으면 최신 판으로, 승인한 뒤에는 최종본으로.
  const reviewBtn=!receiving?reviewOpen(s):'';
  const opening=approved?mainFinal(p):null;
  const foot=(receiving?receiptBlock(s):approved?(opening?solid(photo?t('완성본 보기',null,'photo'):t('완성본 보기'),`data-action="version-pick" data-id="${esc(opening.id)}"`):''):now?`<button type="button" class="sx-go${now.turn==='you'?' is-solid':''}" data-room-go="${esc(now.go.id)}"><span>${esc(now.go.label)}</span></button>`:!latestActive&&latest?solid(t('최신 시안 보기'),'data-action="latest-version"'):collect?solid(t('의견 {count}개 보내기',{count:draftCount}),'data-action="open-round-submit"'):approval.canApprove?`<p class="sx-small sx-watch-ok">${esc(photo?t('이 시안으로 완성본을 만들까요?',null,'photo'):t('이 시안으로 완성본을 만들까요?'))}</p>${solid(t('이 시안 확정하기'),`data-action="approve" data-id="${esc(latest.id)}"`)}`:'')+reviewBtn+(final||now||collect?'':shareLine(ownShare(s)));
  const bar=video?`<div class="sx-watch-bar">
            <div class="sx-watch-line" data-line>
              <i class="sx-watch-slide" data-slider role="slider" tabindex="0" aria-label="${esc(t('영상 시간'))}" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"></i>
              <i class="sx-watch-head" data-head aria-hidden="true"></i>
              ${marks.map(m=>`<button type="button" class="sx-pin is-${m.kind}" data-action="seek" data-version="${esc(current.id)}" data-seconds="${m.t}" data-mark-at="${m.t}" aria-label="${esc(t('{time} {label} 의견 장면 보기',{time:clock(m.t),label:m.label}))}"></button>`).join('')}
              <figure class="sx-watch-peek" data-peek hidden><canvas></canvas><figcaption class="sx-no"></figcaption></figure>
            </div>
            <div class="sx-watch-under"><button type="button" class="sx-watch-go" data-film-toggle aria-label="${esc(t('재생'))}"><i aria-hidden="true"></i></button><span class="sx-no" data-tc>0:00</span><button type="button" class="sx-watch-full" data-review-full>${esc(t('크게 보기',null,'fullscreen'))}</button></div>
          </div>`:'';
  return `<div class="sx-room sx-watch" data-room-a data-mode="${esc(s.mode)}" data-tab="review" data-state="${receiving?'receive':'watch'}" data-ratio="${esc(ratio)}" data-shape="${['16:9','21:9','4:3'].includes(ratio)?'wide':ratio==='1:1'?'square':'tall'}">
    ${s.example?exampleHead(roomInfo(s),{tab:s.tab}):''}
    <section class="sx-room-a">
      <div class="sx-room-intro">
        ${alertBox(s)}
        <p class="sx-kicker sx-turn"><i class="${copy.turn==='you'?'is-you':copy.turn==='done'?'is-done':''}" aria-hidden="true"></i>${esc(copy.turn==='you'?t('내 차례'):copy.turn==='done'?t('마쳤어요'):t('저희 차례'))}<span>${esc(final?t('납품'):photo?t('사진 확인'):t('영상 확인'))}</span></p>
        <h1 class="sx-display" data-room-title>${esc(copy.title)}</h1>
        <p class="sx-body sx-room-lead" data-room-in>${prose(copy.text)}</p>
      </div>
      <div class="sx-room-stage"><div class="sx-watch-set">
        <div class="sx-watch-films${comparing?' compare-grid':''}">
          <div class="sx-watch-film" data-film-box>${reviewFilm(current,photo)}${still?`<img class="sx-watch-still" src="${esc(still)}" alt="" decoding="async" data-film-still><span class="sx-watch-tag is-wait" aria-hidden="true">${esc(t('영상을 불러오고 있어요'))}</span>`:''}${comparing?`<span class="sx-watch-tag">${esc(current.label)}</span>`:''}${video?`<button type="button" class="sx-watch-play" data-film-toggle tabindex="-1" aria-hidden="true"><i></i></button>`:''}</div>
          ${comparing?`<div class="sx-watch-film is-other"><video playsinline muted preload="metadata" src="${esc(safeUrl(previous.media?.url,{media:true}))}" data-version="${esc(previous.id)}" aria-label="${esc(previous.label)}"></video><span class="sx-watch-tag">${esc(previous.label)}</span></div>`:''}
        </div>
        ${bar}
      </div></div>
      <div class="sx-room-side">
        <div class="sx-room-main">
          ${now?`<div class="sx-watch-now" data-room-in><p class="sx-small">${esc(t('지금'))}</p><h2>${esc(now.title)}</h2><p class="sx-body">${prose(now.text)}</p></div>`:''}
          ${shown.length>1?`<div class="sx-vers-row"><div class="sx-vers" role="group" aria-label="${esc(t('시안',null,'versions'))}">${shown.map(v=>`<button type="button" class="${v.id===current.id?'is-now':''}" aria-pressed="${v.id===current.id}" data-action="version-pick" data-id="${esc(v.id)}">${esc(v.label)}</button>`).join('')}</div>${previous&&latestActive&&video?`<button type="button" class="sx-quiet sx-vs" data-action="compare">${esc(comparing?t('한 편만 보기'):t('나란히 보기'))}</button>`:''}</div>`:''}
          ${photo?`<p id="video-error" class="sx-small sx-review-error" data-photo-error role="alert" hidden>${esc(t('사진을 불러오지 못했어요. 인터넷 연결을 확인하고, 계속 안 되면 담당자에게 알려 주세요.'))}</p>`:`<p id="video-error" class="sx-small sx-review-error" hidden>${esc(t('영상을 재생하지 못했어요. 인터넷 연결을 확인하고, 계속 안 되면 담당자에게 알려 주세요.'))}</p>`}
          ${!final&&current.guide&&(!latestActive||underlyingStatus(approval)!=='feedback_pending')?`<figure class="sx-room-say" data-room-in><blockquote class="sx-body">${prose(current.guide)}</blockquote><figcaption class="sx-small"><b>${esc(p.ownerName||t('담당자'))}</b></figcaption>${whoMark(p.ownerName)}</figure>`:''}
          ${video&&!final?`<button type="button" class="sx-watch-diff" data-diff data-seek="" hidden>${esc(t('달라진 곳'))} <b class="sx-no"></b></button>`:''}
          ${final?deliverBlock(s,finals,current,receiving):`<div class="sx-watch-notes">${feedbackRoundsColumn(s,{sheet:false})}</div>`}
          ${video&&!final&&sceneRows.length>1?`<ol class="sx-watch-scenes" data-scenes data-total="${sceneEnd}" aria-label="${esc(t('장면'))}" hidden>${sceneRows.map(row=>`<li data-scene-from="${row.from}" data-scene-to="${row.to}" data-w="${row.to-row.from}"><button type="button" data-seek="${row.from}"><span class="sx-no">${esc(clock(row.from))}</span><span>${esc(row.title)}</span></button></li>`).join('')}</ol>`:''}
        </div>
        ${foot?`<section class="sx-room-side-foot" ${receiving?`aria-label="${esc(t('완성본 받기'))}"`:`id="review-approval" tabindex="-1" aria-label="${esc(t('시안 확정'))}"`}>${foot}</section>`:''}
        ${final?'':feedbackRoundSheet(s)}
      </div>
    </section>
    ${journalOf(s,'drawer',{tab:'review',versionId:current.id,finals:together},{video:current.kind==='preview'&&!current.approvedAt&&!past,...(photo?{photo:true}:{})})}
  </div>`;
}
// 같은 사용 안내를 파일마다 되풀이하지 않는다(P2-2 · 195 핵심 검수 GB8): 안내가 같은 파일끼리 모아 그 글을 위에 한 번만 쓴다. 한 파일에만 있는 안내는 그 파일 줄에 남긴다.
// 모은 묶음은 처음 나온 파일의 차례를 따르므로 본편이 든 묶음이 맨 위다.
export const guideParts=list=>{
  const files=Array.isArray(list)?list:[],byGuide=new Map();for(const v of files){const guide=String(v?.guide||'');if(!byGuide.has(guide))byGuide.set(guide,[]);byGuide.get(guide).push(v);}
  const parts=[];for(const [guide,group] of byGuide){if(guide&&(group.length>1||group.length===files.length)){parts.push({guide,files:group});continue;}const last=parts.at(-1);if(last&&!last.guide)last.files.push(...group);else parts.push({guide:'',files:[...group]});}
  return parts;
};
// 묶음마다 따로 본다(195 검수 GB7): 앞 시안의 최종본과 새 시안의 최종본을 한 배열로 보면 같은 안내도 묶음 위에 못 올라가 파일마다 되풀이된다.
// 묶음은 room-view finalGroups(승인한 시안, 옛 기록은 그 앞의 시안)로 가르고, 다시 납품했으면 새 묶음을 맨 위에 둔다(앞 파일을 새 파일로 알고 받지 않게). 묶음 안의 차례는 올린 그대로다.
const guideGroups=(p,finals)=>{const groups=finalGroups(p),byKey=new Map();for(const v of finals){const key=groups.get(v.id)??'';if(!byKey.has(key))byKey.set(key,[]);byKey.get(key).push(v);}return [...byKey.values()].reverse().map(list=>({list,parts:guideParts(list)}));};
// 손님 전체 받기(12-18 · 설계 docs/마케팅/PULSE_의뢰흐름_20261104/납품보너스_전체받기_설계_20261218.md 3절 「화면」): 납품 칸 맨 위 한 줄.
// 지금 묶음의 최종 파일(파일로 준 것)이 하나라도 있고 서버 요약을 받았을 때만 단추를 그린다(링크로만 준 납품 · 체험 · 예시는 그리지 않는다).
// 요약을 못 받으면 그리지 않고, 파일이 너무 많을 때(413)만 하나씩 받으라는 한 줄. 받기 시작이 확인되면 app.mjs가 수령 확인 단추를 흰색으로 바꾼다(실패하면 바꾸지 않는다).
function archiveLine(s,now){
  // 요약은 손님 프로젝트 보기에 같은 기록 순간으로 실린다(p.deliveryArchive, 3회차 설계 검토 B). s.deliveryArchive는 이 방의 받는 중 표시만.
  const p=s.project,sum=p?.deliveryArchive,deliveryKey=p?.closeout?.deliveryKey||'',a=s.deliveryArchive?.projectId===p?.id?s.deliveryArchive:null;
  if(s.mode!=='customer'||s.demo||s.example||!now)return '';
  if(!now.list.some(v=>safeUrl(v.media?.url,{media:true})))return '';
  const note=text=>`<p class="sx-small sx-get-all-note" data-get-all-note>${esc(text)}${s.embedded&&s.passOn===true?` <button type="button" class="sx-link" data-room-do="outside">${esc(t('다른 브라우저로 열기'))}</button>`:''}</p>`,many=!!(deliveryKey&&sum?.many),zip=!!(deliveryKey&&/^[a-f0-9]{64}$/.test(sum?.fingerprint||'')&&sum.counts?.finals>0);
  // 앱 안 브라우저(12-23)는 눌러도 묶음이 저장되지 않는다. 눌러 보고 실패하기 전에 되는 길을 먼저 말한다. 받을 파일이 하나뿐이거나 요약을 못 받았으면 묶음 이야기만 빼고, 파일이 안 받아질 때의 다른 길은 남긴다(앱마다 실제 휴대폰으로 확인하지는 못했다).
  if(s.embedded){const elsewhere=t('앱 안에서 파일을 받기 어려울 때는 받으신 링크를 Safari나 Chrome, 컴퓨터에서 열어 주세요.');return note(many?`${t('파일이 많아 하나씩 받아 주세요.')} ${elsewhere}`:zip&&sum.counts.files>1?t('한 번에 ZIP으로 받으실 때나 앱 안에서 파일을 받기 어려울 때는 받으신 링크를 Safari나 Chrome, 컴퓨터에서 열어 주세요.'):elsewhere);}
  if(many)return note(t('파일이 많아 하나씩 받아 주세요.'));
  if(!zip)return '';
  // SYNK PC 앱의 PULSE 창은 숨은 프레임으로 받는 묶음을 막는다. 눌러도 아무 일이 없는 단추 대신 되는 길을 말한다.
  if(s.desktopApp)return sum.counts.files>1?note(t('한 번에 ZIP으로 받으시려면 받으신 링크를 Chrome이나 Edge에서 열어 주세요.')):'';
  // 선물 문을 열기 전에는 파일이 몇 개인지 말하지 않는다. 아래 목록보다 많은 수가 선물을 먼저 알려 버린다.
  const bytes=Number(sum.totalBytes)||0,size=bytes<1048576?`${Math.max(1,Math.ceil(bytes/1024))} KB`:`${(bytes/1048576).toFixed(1)} MB`,hush=['shut','later'].includes(giftState(roomInfo(s)));
  return `<p class="sx-get-all" data-get-all="${esc(deliveryKey)}"><button type="button" class="sx-go" data-room-do="delivery-archive" data-fingerprint="${esc(sum.fingerprint)}"${a?.busy?' disabled aria-busy="true"':''}><span>${esc(a?.busy?t('묶는 중이에요'):t('전체 받기'))}</span></button><span class="sx-small">${hush?'':`${esc(t('파일 {count}개',{count:sum.counts.files}))}, `}ZIP ${esc(size)}${sum.bonus&&!hush?`, ${esc(t('선물 포함'))}`:''}</span></p>`;
}
// 선물(12-18 납품보너스 설계 2-5, 12-25 문 무대): 문 안에서 열어 보신 것과 같은 목록, 같은 이름이다(room-door.mjs giftRows). 영상은 한 줄씩, 그림은 장마다, 글은 한 편마다 따로 받는다(글과 해시태그를 함께 복사).
// 칸은 위아래 헤어라인으로만 가르고 그림은 원래 비율 그대로 둔다(film.css .sx-bonus).
function giftsBlock(s){
  // 문을 열기 전에는 무엇이 들었는지 여기서 먼저 보이지 않는다(12-25). 파일을 받으신 뒤에만 문으로 가는 한 줄이 선다. 꾸러미 없이 선물만 온 방도 같다.
  const info=roomInfo(s),box=giftState(info);if(box==='shut'||box==='later')return `<p class="sx-gift-wait${box==='shut'?' is-on':''}"><span>${esc(t('내 광고 방에 선물이 와 있어요.'))}</span> <button type="button" class="sx-go" data-room-go="room"><span>${esc(t('선물 열러 가기'))}</span></button></p>`;
  const rows=giftRows(info);if(!rows.length)return '';
  const words=rows.find(row=>row.kind==='words'),replies=rows.find(row=>row.kind==='replies');
  const get=(file,cls,label)=>`<a class="${cls}" href="${esc(saveUrl(safeUrl(file.url,{media:true}),s.embedded))}" download="${esc(file.name)}">${label}</a>`;
  const line=(row,button)=>`<li><div class="sx-get-t"><b>${esc(row.name)}</b><p class="sx-small">${esc(row.say)}</p></div>${button}</li>`;
  const films=rows.filter(row=>row.clip).map(row=>line(row,get(row.files[0],'sx-go',`<span>${esc(t('파일 받기',null,'download'))}</span>`))).join('');
  const stills=rows.filter(row=>!row.clip&&row.files.length).map(row=>{
    const many=row.items.length>1,called=i=>many?`${row.name} ${i+1}`:row.name;
    return `<div class="sx-bonus-part"><p class="sx-small">${esc(many?t('{name} {count}장',{name:row.name,count:row.items.length}):row.name)}</p><ul class="sx-bonus-thumbs${row.kind==='sheet'?' is-wide':''}">${row.items.map((item,i)=>`<li><img src="${esc(safeUrl(item.src,{media:true}))}" alt="${esc(called(i))}" loading="lazy" decoding="async">${get(row.files[i],'sx-link',esc(t('받기')))}</li>`).join('')}</ul></div>`;
  }).join('');
  const texts=words?`<div class="sx-bonus-part"><p class="sx-small">${esc(t('{name} {count}개',{name:words.name,count:words.items.length}))}</p><ol class="sx-bonus-captions">${words.items.map((item,i)=>`<li><p class="sx-bonus-text">${esc(item.words)}${item.tags?`<span class="sx-bonus-tags">${item.tags.split(/\s+/).map(tag=>`<i>${esc(tag)}</i>`).join(' ')}</span>`:''}</p><button type="button" class="sx-quiet" data-room-do="bonus-copy" data-index="${i}" aria-label="${esc(words.name)} ${i+1} ${esc(t('복사'))}"><span>${esc(t('복사'))}</span></button></li>`).join('')}</ol></div>`:'';
  return `<div class="sx-bonus" data-bonus role="group" aria-label="${esc(t('선물'))}">
              <p class="sx-bonus-h"><b>${esc(t('선물'))}</b><span class="sx-small">${esc(t('받자마자 올리실 수 있게 함께 드려요'))}</span></p>
              ${films?`<ul class="sx-bonus-files">${films}</ul>`:''}
              ${stills}
              ${texts}
              ${replies?`<ul class="sx-bonus-files">${line(replies,`<button type="button" class="sx-go" data-room-do="replies"><span>${esc(t('답변 모두 보기'))}</span></button>`)}</ul>`:''}
              ${words?`<p class="sx-small sx-bonus-practice">${esc(t('글을 내 말투로 고쳐 보고 싶다면'))} <a class="sx-link" href="${BONUS_PRACTICE_URL}" target="_blank" rel="noopener noreferrer">${esc(t('무료 1분 광고 문구 실습 열기'))}</a></p>`:''}
            </div>`;
}
// 납품 칸: 최종본을 볼 때 의견 자리에 받을 파일 줄(판 고르기와 같은 차례, 사용 안내는 펼친 채). 앞 납품의 파일은 아래에 접어 두고, 그 파일을 받아도 수령 확인 단추가 흰색이 되지 않는다(data-get 없음). 
// 수령 확인(receiptAsk)은 손님의 다음 할 일이라 파일과 보관 안내 바로 아래, 공유와 추가 서비스보다 앞에 있다(12-19). 확인한 뒤의 줄은 판 아래(receiptBlock)에 있다.
function deliverBlock(s,finals,current,receiving=false){
  const p=s.project,specs=!!studio(p).deliverables?.revision;
  const liveCustomer=s.mode==='customer'&&!s.demo&&!s.example;
  // 추가 서비스 이야기는 완성본을 받으신 뒤에만 꺼낸다(12-25). 이미 부탁하신 것이 있으면 그 일은 그대로 보인다.
  const info=liveCustomer?roomInfo(s):null,selling=info&&(info.state==='done'||(info.addons||[]).length>0);
  // 새 시안의 최종본이 아직 없으면 맨 위에 둘 묶음이 없다(재검수 GC5): 모든 묶음이 이전 파일이다.
  const groups=guideGroups(p,finals),lead=mainFinal(p),now=lead?groups.find(group=>group.list.some(v=>v.id===lead.id)):null,older=groups.filter(group=>group!==now);
  const row=(shared,old)=>v=>{const get=old?'':' data-get',media=safeUrl(v.media?.url,{media:true}),link=!media&&safeUrl(v.url);return `<li><div class="sx-get-t"><b>${esc(v.label)}</b>${v.guide&&v.guide!==shared?`<p class="sx-small sx-deliver-guide">${prose(v.guide)}</p>`:''}</div>${media?`<a class="sx-go" href="${esc(saveUrl(media,s.embedded))}" download="${esc(downloadName(p,v))}"${get}><span>${esc(t('파일 받기',null,'download'))}</span></a>`:link?`<a class="sx-go" href="${esc(link)}" target="_blank" rel="noopener noreferrer"${get}><span>${esc(t('자료 열기'))}</span></a>`:''}</li>`;};
  const part=({parts},old)=>parts.map(({guide,files})=>`${guide?`<p class="sx-small sx-deliver-guide" data-deliver-guide>${prose(guide)}</p>`:''}<ul>${files.map(row(guide,old)).join('')}</ul>`).join('');
  // 보관 기한(12-18 · 설계 4절): 서버가 날짜를 약속한 납품이면 수령 확인과 상관없이 늘 그 날짜를 쓴다. 날짜가 없으면 지금 문장(수령 확인 뒤에는 빠진다).
  const keep=keepDay(p.closeout?.keepUntil),foot=keep?t('이 파일은 {date}까지 보관해요. 그 뒤에는 정리될 수 있으니 받아서 따로 저장해 두세요.',{date:keep})+' ':p.closeout?.receipt?'':t('파일은 이 방이 열려 있는 동안 다시 받으실 수 있어요.')+' ';
  return `<section class="sx-gets" id="review-delivery" tabindex="-1" aria-label="${esc(t('납품'))}">
            <div class="sx-gets-now">${archiveLine(s,now)}
            ${now?part(now,false):''}
            ${older.length?`<details class="sx-pay-more sx-gets-old" data-gets-old${older.some(group=>group.list.some(v=>v.id===current?.id))?' open':''}><summary class="sx-small sx-link">${esc(t('이전 파일 {count}개',{count:older.reduce((sum,group)=>sum+group.list.length,0)}))}</summary>${older.map(group=>part(group,true)).join('')}</details>`:''}
            <p class="sx-small sx-deliver-foot">${esc(foot)}${esc(isPhoto(p)?t('다른 형식이나 크기가 필요하면 담당자에게 알려 주세요.'):t('다른 형식이나 길이가 필요하면 담당자에게 알려 주세요.'))}</p>
            ${receiving?receiptAsk(s):''}</div>
            ${liveCustomer?giftsBlock(s):''}
            <p class="sx-deliver-links"><button type="button" class="sx-quiet" data-room-do="journal">${esc(t('담당자에게 묻기'))}</button>${specs?`<button type="button" class="sx-quiet" data-room-do="paper" data-paper="deliverables">${esc(t('납품 규격 보기'))}</button>`:''}</p>
            ${shareLine(ownShare(s))}
            ${selling?addonsCard(info,{openAddon:s.addonOpen||'',compact:true}):''}
          </section>`;
}
// 수령 확인: 파일을 하나라도 받으면 이 단추가 흰색이 된다(film-review.mjs가 방 뿌리에 data-got을 단다). 받기 전에는 파일 받기가 흰색이다.
// GA2(v3): 의뢰서 없이 직원이 만든 옛 방도 수령 확인 뒤에 작품 소개 동의를 고르거나 바꾸고 거둘 수 있게 한다(의뢰 흐름 방은 끝맺음 카드가 맡는다).
export function portfolioLine(s){
  const p=s.project,c=p?.closeout;if(s.mode!=='customer'||!c?.receipt||typeof c.portfolioConsent!=='string'||usesRoom(p))return '';
  const v=c.portfolioConsent;
  if(v)return `<p class="sx-small sx-done-portfolio" data-done-portfolio>${esc(v==='allow'?t('작품 소개: 공개하신 뒤에 소개해도 좋다고 하셨어요'):t('작품 소개: 소개하지 않을게요'))} <button type="button" class="sx-link" data-action="portfolio-consent" data-value="${v==='allow'?'decline':'allow'}">${esc(v==='allow'?t('소개하지 말아 주세요'):t('공개하신 뒤에 소개해도 좋아요'))}</button></p>`;
  return `<div class="sx-done-portfolio" data-done-portfolio><p class="sx-small">${prose(t('완성한 광고를 SYNK PULSE 작품으로 소개해도 될까요? (선택)'))}</p><p class="sx-done-next"><button type="button" class="sx-quiet" data-action="portfolio-consent" data-value="allow">${esc(t('공개하신 뒤에 소개해도 좋아요'))}</button> <button type="button" class="sx-quiet" data-action="portfolio-consent" data-value="decline">${esc(t('소개하지 말아 주세요'))}</button></p></div>`;
}
function receiptAsk(s){
  const c=s.project.closeout;if(!c?.deliveryKey||c.receipt||s.mode!=='customer'||!c.canConfirm)return '';
  return `<div class="sx-get-ok" role="group" aria-label="${esc(t('완성본 받기'))}"><p class="sx-small">${esc(t('받아 보신 뒤 눌러 주세요. 확인한 시각을 담당자가 볼 수 있어요.'))}</p><button type="button" class="sx-go is-solid sx-receipt" data-action="confirm-delivery"><span>${esc(t('잘 받았어요'))}</span></button></div>`;
}
function receiptBlock(s){
  const c=s.project.closeout;if(!c?.deliveryKey)return reviewOpen(s);
  if(c.receipt)return `<p class="sx-small sx-receipt"><b>${esc(t('잘 받으셨어요'))}</b> <time datetime="${esc(c.receipt.confirmedAt)}">${esc(stamp(c.receipt.confirmedAt))}</time></p>${portfolioLine(s)}${reviewOpen(s)}`;
  return reviewOpen(s);
}
// 체험의 의견 칸 · 옛 흐름의 묻기 화면 · 옛 흐름의 납품 화면(demoNotes부터 deliveryRoom까지) — 의뢰 흐름 손님은 쓰지 않는다. 한국어 그대로.
// (askRoom의 first 갈래는 의뢰 흐름 손님이 이 화면에 오지 않아 지금은 닿지 않는다 — reviewRoom은 영상이 없으면 customerRoom으로 간다.)
// i18n-skip-start
// 체험의 의견 칸: 체험에는 모아 보내기가 없고 한 번에 하나씩 보낸다.
function demoNotes(s,current,latest,latestActive,messages){
  const open=latestActive&&!latest?.approvedAt;
  return `<form class="review-form sx-say" data-form="feedback" id="review-feedback"><input type="hidden" name="seconds" value=""><div class="sx-say-row"><output class="sx-no sx-say-clock" data-live-clock>0:00</output><textarea name="text" rows="1" required maxlength="3000" placeholder="${open?'이 순간에 남길 의견':'궁금한 점을 적어 주세요.'}" aria-label="${open?'이 순간에 남길 의견':'궁금한 점'}" data-grow></textarea><button type="submit" class="sx-small sx-say-send" data-mutate>${open?'의견 보내기':'문의 보내기'}</button></div><input type="hidden" name="action" value="${open?'feedback':'support'}"><p class="sx-small">체험 기록에만 남아요. 실제로 맡기거나 물어보려면 ${inquiryLink('sx-link')}</p></form>
    <div class="sx-notes">${messages.slice().sort((a,b)=>(a.seconds??1e9)-(b.seconds??1e9)).map(m=>`<article class="sx-note-row" ${Number.isFinite(m.seconds)?`data-note-at="${m.seconds}"`:''} data-message-id="${esc(m.id)}" tabindex="-1">${Number.isFinite(m.seconds)?`<button type="button" class="sx-no" data-action="seek" data-version="${esc(m.versionId)}" data-seconds="${m.seconds}">${esc(clock(m.seconds))}</button>`:'<span class="sx-no sx-ko">전체</span>'}<div><p class="sx-small">${esc(m.authorName)}${m.resolved?' · 처리됨':''}</p><p class="sx-body">${esc(m.text)}</p></div></article>`).join('')}</div>`;
}
// 영상이 아직 없을 때의 묻는 화면(고객 방의 「담당자에게 묻기」가 여기로 온다).
function askRoom(s){
  const p=s.project,messages=(p.messages||[]).filter(m=>m.action==='support'||m.author==='staff'),first=s.mode==='customer'&&!s.demo&&usesRoom(p),hasThread=messages.length>0||(p.studio?.comments||[]).some(m=>m.targetType==='project');
  return `<div class="sx-shell sx-room${s.demo?' is-demo':''}" data-mode="${esc(s.mode)}" data-tab="review" data-state="ask-only">
    <section class="sx-room-hero${hasThread?'':s.demo?' is-preview-first':' is-no-screen'}">
      <div class="sx-room-left">
        ${alertBox(s)}
        ${s.demo?demoCredit(s):''}
        <p class="sx-kicker">${first?'담당자에게 묻기':'영상 확인'}</p>
        <h1 class="sx-display">${first?'궁금한 점을 남겨 주세요':'시안이 오면 여기에 보여요'}</h1>
        <p class="sx-body sx-room-lead">${first?'일정이나 파일에 대해 물어보시면 담당자가 여기로 답해 드려요.':'앱에서 바로 재생하고, 멈춘 장면에 의견을 남길 수 있어요.'}</p>
        <form class="review-form sx-say is-open" data-form="feedback" id="review-feedback"><input type="hidden" name="action" value="support"><textarea name="text" rows="2" required maxlength="3000" placeholder="궁금한 점을 적어 주세요." aria-label="궁금한 점" data-grow></textarea><div class="sx-say-tools"><button type="submit" class="sx-go" data-mutate><span>문의 보내기</span>${arrow}</button></div><p class="sx-small">${s.demo?`체험 기록에만 남아요. 실제로 맡기거나 물어보려면 ${inquiryLink('sx-link')}`:'보내면 담당자에게 바로 보여요.'}</p></form>
        ${stepsOf(s,nextOf(s))}
      </div>
      ${hasThread?`<div class="sx-room-screen sx-ask-thread"><h2 class="sx-serif">문의와 답변</h2><div class="sx-thread">${messages.slice().reverse().map(threadRow).join('')}</div>${comments(p.studio?.comments||[],'project',null,s.notificationCommentId)}</div>`:s.demo?`<div class="sx-room-screen"><img class="sx-q-fill" src="./assets/request/w-dodam.webp" data-cap alt="" decoding="async"><p class="sx-small sx-room-cap">「이 아이를 보냅니다」 도담중공업, 가상 브랜드로 만든 자체 작품</p></div>`:''}
    </section>
  </div>`;
}
// 납품: 왼쪽 최종 파일 · 수령 확인, 오른쪽 완성본, 아래 인화지에 규격표와 기록.
// 여러 번 납품했으면 지금 묶음만 위에 두고 앞 파일은 접는다. 오른쪽에는 지금 묶음의 본편을 걸고, 바로 틀 수 없으면 같은 묶음의 첫 영상(없으면 첫 그림)을 건다(195 핵심 검수 GB2). 새 시안의 최종본을 기다리는 동안에는 모두 이전 파일이다.
function deliveryRoom(s){
  const nameOf=version=>version.label||'완성본';
  const p=s.project,st=studio(p),finals=(p.versions||[]).filter(v=>v.kind==='final'),groups=guideGroups(p,finals),lead=mainFinal(p),now=lead?groups.find(group=>group.list.some(v=>v.id===lead.id)):null,older=groups.filter(group=>group!==now),showing=lead?[lead,...((p.versions||[]).some(v=>v.kind==='preview')?now.list:now.list.slice().reverse())]:[],film=showing.find(v=>v.media?.mimeType?.startsWith('video/')&&safeUrl(v.media.url,{media:true})),shot=!film?showing.find(v=>v.media?.mimeType?.startsWith('image/')&&safeUrl(v.media.url,{media:true})):null,hasFinalMedia=!!(film||shot),c=p.closeout,received=!!c?.receipt,next=isCustomerRoom(s)?null:nextOf(s);
  const events=historyEvents(p);
  const fileRow=(guide,old)=>v=>`<li class="delivery"><div><h2>${esc(nameOf(v))}</h2>${v.guide&&v.guide!==guide?`<p class="sx-small">${prose(v.guide)}</p>`:''}</div>${safeUrl(v.media?.url,{media:true})?`<a class="sx-go${received||old?'':' is-solid'} download" href="${esc(saveUrl(safeUrl(v.media.url,{media:true}),s.embedded))}" download="${esc(downloadName(p,v))}"><span>파일 받기</span>${arrow}</a>`:safeUrl(v.url)?`<a class="sx-go${old?'':' is-solid'}" href="${esc(safeUrl(v.url))}" target="_blank" rel="noopener noreferrer"><span>자료 열기</span>${arrow}</a>`:''}</li>`;
  const fileGroup=({parts},old)=>parts.map(({guide,files})=>`${guide?`<p class="sx-small" data-deliver-guide>${prose(guide)}</p>`:''}<ul class="sx-files history-files">${files.map(fileRow(guide,old)).join('')}</ul>`).join('');
  return `<div class="sx-shell sx-room sx-delivery${s.demo?' is-demo':''}" data-mode="${esc(s.mode)}" data-tab="history" data-state="deliver">
    <section class="sx-room-hero${hasFinalMedia||s.demo?' is-preview-first':' is-no-screen'}">
      <div class="sx-room-left">
        ${alertBox(s)}
        ${s.demo?demoCredit(s):''}
        <p class="sx-kicker">납품</p>
        <h1 class="sx-display">${lead?'완성본을 받으세요':'완성본이 준비되면 여기에 올라와요'}</h1>
        <p class="sx-body sx-room-lead">${lead?'올릴 곳에 맞는 파일을 내려받으실 수 있어요.':'사용 안내와 함께 올려 드려요.'}</p>
        ${now?fileGroup(now,false):''}
        ${older.length?`<details class="sx-pay-more sx-gets-old" data-gets-old${now?'':' open'}><summary class="sx-small sx-link">이전 파일 ${older.reduce((sum,group)=>sum+group.list.length,0)}개</summary>${older.map(group=>fileGroup(group,true)).join('')}</details>`:''}
        ${c?.deliveryKey?(received?`<p class="sx-small sx-receipt" aria-label="완성본 받기"><b>잘 받으셨어요</b> <time datetime="${esc(c.receipt.confirmedAt)}">${esc(stamp(c.receipt.confirmedAt))}</time>. 파일은 여기서 언제든 다시 받을 수 있어요.</p>${portfolioLine(s)}${reviewOpen(s)}`:`<section class="sx-receipt" aria-label="완성본 받기">${s.mode==='customer'&&c.canConfirm?`<p class="sx-small">받아 보신 뒤 눌러 주세요. 확인한 시각을 담당자가 볼 수 있고, 파일은 여기서 언제든 다시 받으실 수 있어요.</p>${go('잘 받았어요','confirm-delivery')}`:'<p class="sx-small">파일은 여기서 언제든 다시 받으실 수 있어요.</p>'}</section>${reviewOpen(s)}`):reviewOpen(s)}
        ${finals.length?`<p class="sx-small">파일이 열리지 않거나 다른 형식·길이가 필요하면 알려 주세요. ${lnk('담당자에게 묻기','tab','data-tab="review" data-scroll="inquiry"')}</p>`:''}
        ${stepsOf(s,next)}
      </div>
      ${film?`<div class="sx-room-screen sx-final" data-final><video class="sx-q-fill" src="${esc(safeUrl(film.media.url,{media:true}))}" playsinline preload="metadata" data-film-player aria-label="${esc(nameOf(film))}"></video><button type="button" class="sx-dr-play" data-film-toggle><i aria-hidden="true"></i><span>재생</span></button><div class="sx-final-bar"><span class="sx-no" data-final-time>0:00</span><div class="sx-final-line" data-final-line role="slider" tabindex="0" aria-label="재생 위치" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"><i data-final-fill aria-hidden="true"></i></div><button type="button" class="sx-small" data-final-sound>소리 끄기</button><button type="button" class="sx-small" data-final-full>크게 보기</button></div></div>`:shot?`<div class="sx-room-screen"><img class="sx-q-fill" src="${esc(safeUrl(shot.media.url,{media:true}))}" data-cap alt="${esc(nameOf(shot))}" decoding="async"><p class="sx-small sx-room-cap">${esc(nameOf(shot))}</p></div>`:s.demo?`<div class="sx-room-screen"><img class="sx-q-fill" src="./assets/request/w-dodam.webp" data-cap alt="" decoding="async"><p class="sx-small sx-room-cap">「이 아이를 보냅니다」 도담중공업, 가상 브랜드로 만든 자체 작품</p></div>`:''}
    </section>
    <section class="sx-legacy sx-history-paper">
      ${s.demo||s.example||!(st.deliverables?.revision||(st.deliverables?.items||[]).length)?'':deliverablesView(s,{readOnly:true})}
      <section class="section-gap history-records"><div class="block-head"><h3>의견과 선택 기록</h3><span class="block-count">${events.length}</span></div><div class="history-list">${events.map(e=>`<article class="history-item"${e.sourceId?` id="${esc(e.sourceId)}" tabindex="-1"`:''}><time>${esc(stamp(e.at))}</time><div><strong>${esc(e.title)}</strong><p>${esc(e.text)}</p></div></article>`).join('')||'<p class="empty-note">남긴 의견과 고른 것이 여기에 쌓여요.</p>'}</div></section>
      ${!isCustomerRoom(s)&&strategyHistory(p)?`<section class="section-gap history-plan">${strategyHistory(p)}</section>`:''}
    </section>
  </div>`;
}
// i18n-skip-end
// 완성 광고: 첫 화면 작품 쪽과 같은 이름 목록. 이름에 손을 올리면 오른쪽 스크린이 그 작품으로, 누르면 소리와 함께 상영한다.
// 작품 이름은 고유 이름이라 그대로 두고, 한 줄 설명 · 출처는 films-view 자료를 그리는 자리에서 옮긴다(자료에 사전 키가 생기면 영어로 보인다).
// 의뢰 흐름 손님(하늘 한 벌, 2026-12-04)은 방 틀 그대로다: 왼쪽에 고른 작품의 그림(누르면 상영), 오른쪽 유리 판에 작품 목록.
function filmsRoom(s){
  const list=FINISHED_FILMS.filter(film=>film?.full?.src),first=list[0],about=film=>`${esc(t(filmLine(film)))}${filmNote(film)?`, ${esc(t(filmNote(film)))}`:''}`,next=isCustomerRoom(s)?null:nextOf(s);
  if(isCustomerRoom(s))return `<div class="sx-shell sx-room sx-films" data-room-a data-mode="customer" data-tab="films" data-state="films">
    <section class="sx-room-a">
      <div class="sx-room-intro">
        <p class="sx-kicker">${esc(t('SYNK 작품'))}</p>
        <h1 class="sx-display" data-room-title>${esc(t('SYNK가 끝까지 만든 작품이에요'))}</h1>
      </div>
      <div class="sx-room-stage"><img class="sx-q-fill" data-film-poster${first?.orientation==='pano'?' data-pano':''}${first?.orientation==='portrait'?' data-tall':''} src="${esc(first?.poster||'')}" alt="" decoding="async"><button type="button" class="sx-room-play" data-film-play data-film-open="${esc(first?.id||'')}" aria-label="${esc(t('{title} 상영',{title:filmTitle(first)}))}"></button></div>
      <div class="sx-room-side">
        <div class="sx-room-main"><ol class="sx-film-list">${list.map(film=>`<li><button type="button" class="sx-film-row${film===first?' is-on':''}" data-film-open="${esc(film.id)}"><img src="${esc(film.poster)}" alt="" loading="lazy" decoding="async"><span><b>${esc(filmTitle(film))}</b><span class="sx-small">${about(film)}</span></span></button></li>`).join('')}</ol></div>
        <section class="sx-room-side-foot"><button type="button" class="sx-go" data-room-go="room"><span>${esc(t('내 광고 방으로'))}</span></button></section>
      </div>
    </section>
    ${journalOf(s,'drawer',{tab:'films'})}
  </div>`;
  return `<div class="sx-shell sx-room sx-films${s.demo?' is-demo':''}" data-mode="${esc(s.mode)}" data-tab="films" data-state="films">
    <section class="sx-room-hero">
      <div class="sx-room-left">
        ${s.demo?demoCredit(s):''}
        <p class="sx-kicker">${esc(t('완성 광고'))}</p>
        <h1 class="sx-display">${esc(t('SYNK가 끝까지 만든 작품이에요'))}</h1>
        <ol class="sx-film-list">${list.map(film=>`<li><button type="button" class="sx-film-row" data-film-open="${esc(film.id)}"><span class="sx-serif">${esc(filmTitle(film))}</span><span class="sx-small">${about(film)}</span></button></li>`).join('')}</ol>
        ${stepsOf(s,next)}
      </div>
      <div class="sx-room-screen"><img class="sx-q-fill" data-film-poster${first?.orientation==='pano'?' data-pano':''}${first?.orientation==='portrait'?' data-tall':''} src="${esc(first?.poster||'')}" alt="" decoding="async"></div>
    </section>
  </div>`;
}
// i18n-skip-start
// 의뢰 흐름 직원 프로젝트 통합 3탭(2026-12-07): 진행 · 소통 / 컷 · 영상 / 마케팅 · 결과.
function staffProjectNav(s,active){
  const p=s.project,addons=(p?.studio?.addons?.requests||[]).filter(item=>['sent','reviewing','quoted','active'].includes(item?.status)).length;
  const mkCount=addons+(s.salesDesk?.projectId===p?.id?(s.salesDesk.uploads||[]).filter(u=>u.status==='pending').length:Number(p?.pendingSalesUploads||0));
  const talkOpen=deskModel(p)?.talk?.open||0;
  const scenesCount=(p?.studio?.scenes||[]).length,versionsCount=(p?.versions||[]).length,photoProj=p?.studio?.request?.answers?.package==='photo';
  const items=[
    ['desk','진행 · 소통',talkOpen?`문의 ${talkOpen}`:''],
    ['studio',photoProj?'컷 · 사진':'컷 · 영상',versionsCount?`${photoProj?'사진':'영상'} ${versionsCount}`:scenesCount?`장면 ${scenesCount}`:''],
    ['results','마케팅 · 결과',mkCount?`${mkCount}`:''],
  ];
  return `<nav class="staff-proj-nav" aria-label="프로젝트 작업 공간"><button type="button" class="staff-proj-back" data-action="projects">← 제작 보드</button><div class="staff-proj-tabs">${items.map(([key,label,badge])=>`<button type="button" class="staff-proj-tab${active===key?' is-on':''}" data-action="tab" data-tab="${key}"${active===key?' aria-current="page"':''}><span>${esc(label)}</span>${badge?`<b class="staff-proj-badge">${esc(badge)}</b>`:''}</button>`).join('')}</div>${btn('새로고침','refresh','','quiet small-button staff-proj-refresh')}</nav>`;
}
// 내부 확인(통합 「진행 · 소통」): 직원 화면에서만 불러온 desk-view가 그린다.
function deskScreen(s){
  if(!s.deskView)return '<div class="loading" role="status"><span class="loading-mark"></span>의뢰서를 불러오고 있어요.</div>';
  const model=deskModel(s.project);
  const manageAccordion=`<details class="desk-manage-fold"><summary>고급 · 프로젝트 설정과 제작 설계</summary><div class="desk-manage-body">${manageView(s)}<div class="desk-manage-links">${btn('제작 설계 원문 열기','tab','data-tab="strategy"','quiet small-button')}${btn('취향 · 콘셉트 원문','tab','data-tab="direction"','quiet small-button')}</div></div></details>`;
  const hasFinals=(s.project.versions||[]).some(v=>v?.kind==='final'),hasPreview=(s.project.versions||[]).some(v=>v?.kind==='preview');
  return s.deskView({...model,at:model.at?stamp(model.at):'',note:model.note?{...model.note,at:stamp(model.note.at)}:null,canEdit:s.canEdit,translation:s.project.translation,personas:s.project.personas||[],personaRemoved:s.project.personaRemoved||null,requestRetention:s.project.requestRetention||null,queue:deskQueue(s.workspace?.projects||[],stamp),projectNav:staffProjectNav(s,'desk'),links:false,showHelpers:true,projectRef:s.project,opsSettings:s.opsSettings||null,kakaoStage:s.kakaoStage||'',inviteUrl:s.inviteUrl||'',inviteCode:s.inviteCode||'',inviteActive:!!s.project.inviteActive,hasFinals,hasPreview,share:s.projectShare||null,manageAccordion},{bar:false,top:roomAlert(s)});
}
// 통합 「컷 · 영상」 화면: 장면 구성 + 시안 · 최종본 + 납품 기록을 한 화면에서 바로 처리한다.
function staffStudioScreen(s){
  const p=s.project,scenes=(p.studio?.scenes||[]).length,versions=(p.versions||[]).length,finals=(p.versions||[]).filter(v=>v.kind==='final').length;
  const focus=s.tab==='review'?'review':s.tab==='history'?'history':'storyboard';
  return `<div class="staff-studio" data-mode="staff" data-tab="${esc(s.tab)}" data-studio-focus="${focus}">
    ${staffProjectNav(s,'studio')}
    <div class="staff-studio-body">
      ${roomAlert(s)}
      <div class="staff-studio-jumps" role="navigation" aria-label="작업 구역 이동">
        <a href="#studio-scenes" class="${focus==='storyboard'?'is-on':''}">01 장면 구성 (${scenes})</a>
        <a href="#studio-review" class="${focus==='review'?'is-on':''}">02 시안 · 최종본 (${versions})</a>
        <a href="#studio-history" class="${focus==='history'?'is-on':''}">03 납품 · 기록 (${finals})</a>
        ${s.canEdit&&draftSendOpen(deskModel(p))?`<button type="button" class="button primary small-button" data-action="desk-send">${s.project?.studio?.request?.draftReview&&!s.project?.draftReviewer?'1차안 · 대표 검수 요청':'1차안 · 새 판 보내기'}</button>`:''}
      </div>
      <section class="staff-studio-sec" id="studio-scenes">
        <header class="staff-studio-sec-h"><span class="mono">01</span><h2>장면 구성 · 콘티</h2></header>
        ${storyboardView(s)}
      </section>
      <section class="staff-studio-sec" id="studio-review">
        <header class="staff-studio-sec-h"><span class="mono">02</span><h2>시안 · 최종본 확인</h2></header>
        ${reviewView(s)}
      </section>
      <section class="staff-studio-sec" id="studio-history">
        <details class="staff-studio-fold" ${focus==='history'||finals>0?'open':''}>
          <summary><span class="mono">03</span><h2>납품 파일 · 전체 기록</h2></summary>
          <div class="staff-studio-fold-body">${historyView(s)}${!s.demo?deliverablesView(s,{readOnly:false}):''}</div>
        </details>
      </section>
    </div>
  </div>`;
}
// 담당자 「마케팅 · 결과」 칸(11-30 + 2026-12-07 통합): 추가 서비스 요청 + 고객 통계 업로드 + 전용 주소 · 월간 판매 숫자 + 인플루언서 의뢰.
function resultsScreen(s){
  if(!s.resultsView)return '<div class="loading" role="status"><span class="loading-mark"></span>결과 칸을 불러오고 있어요.</div>';
  const steps=stepList(s).map(([key,,label])=>({key,label,current:key==='results'})),final=(s.project.versions||[]).filter(v=>v.kind==='final'&&v.media?.mimeType?.startsWith('video/')).at(-1);
  const isReq=!!s.project.studio?.request;
  return s.resultsView({...(s.salesDesk&&s.salesDesk.projectId===s.project.id?s.salesDesk:{status:'loading'}),project:{title:s.project.title||'',customer:s.project.customerName||''},steps,projectNav:isReq?staffProjectNav(s,'results'):'',addons:s.project.studio?.addons?.requests||[],people:peopleRequests(s.project),translation:s.project.translation||null,canEdit:s.canEdit,filmSrc:final?safeUrl(final.media.url,{media:true}):''});
}
// i18n-skip-end
// 손님 방에 실제로 서는 화면의 이름(12-24). 시안이 걷혔거나 꺼진 칸, 아직 없는 글 콘티와 방향은 방의 첫 화면으로 떨어진다. 뒤로 가기(app.mjs backLayers)도 이 이름으로 센다.
export function roomShown(s){
  const view=roomTab(s.tab);
  if(view==='marketing'&&!marketingOn(s)||view==='people'&&!peopleOn(s)||view==='review'&&!(s.project.versions||[]).length||view==='draft'&&!draftModel(s.project))return 'overview';
  if(view==='pick'){const info=roomInfo(s);if(info.state==='direction'||!info.direction?.canPick)return 'overview';}
  return view;
}
export function projectView(s){
  if(s.mode==='staff'&&s.project.studio?.request){
    if(s.tab==='desk')return deskScreen(s);
    if(['studio','storyboard','review','history'].includes(s.tab))return staffStudioScreen(s);
    if(s.tab==='results')return resultsScreen(s);
  }
  if(s.mode==='staff'&&s.tab==='results')return resultsScreen(s);
  if(s.mode!=='staff'){
    // 의뢰 흐름 손님(판 3): 방 · 1차안 · 방향 · 영상과 납품 · 묻기 · 완성 광고. 옛 탭 이름은 roomTab이 이 중 하나로 옮긴다.
    if(isCustomerRoom(s)){const view=roomShown(s);if(view==='films')return filmsRoom(s);if(view==='marketing')return marketingRoom(s);if(view==='people')return peopleRoom(s);if(view==='review')return reviewRoom(s);return customerRoom(s);}
    if(s.tab==='review')return reviewRoom(s);
    if(s.tab==='history')return deliveryRoom(s);
    if(s.tab==='films')return filmsRoom(s);
    if(s.tab==='overview')return legacyOverview(s);
    return legacyStage(s);
  }
  // 아래는 직원 화면이다. 옛 탭 화면(directionView부터 editorForm까지)도 옛 흐름 · 직원만 쓴다 — 한국어 그대로.
  // i18n-skip-start
  const room=false;
  const p=s.project,next=s.demo?{title:s.demoGuide.title,text:s.demoGuide.description,tab:s.demoGuide.tab,button:'이 단계 해 보기'}:nextDecision(p,s.mode==='staff'&&s.canEdit),here=s.tab===next.tab,turn=turnOf(s,next),nextStage=STAGE[next.tab]||STAGE.strategy,nextName=tabs.find(t=>t[0]===next.tab)?.[2]||'',overview=s.tab==='overview',films=s.tab==='films';
  const body=overview||films||room&&s.tab==='strategy'?'':({strategy:strategyView,direction:directionView,concepts:conceptView,storyboard:storyboardView,review:reviewView,history:historyView,manage:manageView}[s.tab]||strategyView)(s);
  const requestDesk=s.mode==='staff'&&p.studio?.request;
  const nextBlock=room?'':requestDesk?`<section class="next-decision"><div class="next-copy"><span class="next-label"><span class="next-where">의뢰 ${esc(p.studio.request.number)}</span></span><h3>이 프로젝트는 의뢰서로 들어왔어요</h3><p>고객과 주고받는 일은 의뢰 확인에서 해요. 여기서는 장면과 파일을 준비해요.</p></div>${btn('의뢰 확인으로','tab','data-tab="desk"','soft')}</section>`:`<section class="next-decision"><div class="next-copy turn-${turn}"><span class="next-label"><span class="turn-chip is-${turn}">${esc(turnLabel(s,turn))}</span><span class="next-where">${esc(nextStage.no)} · ${esc(nextName)}</span></span><h3>${esc(next.title)}</h3><p>${esc(next.text)}</p></div>${btn(next.button,'tab',`data-tab="${next.tab}"${next.scroll?` data-scroll="${next.scroll}"`:here||overview?' data-scroll="content"':''}`,turn==='customer'?'primary':'soft')}</section>`;
  const tools=btn('최신 내용 불러오기','refresh','title="최신 내용 불러오기"','quiet small-button refresh-button');
  const alert=s.error?`<div class="inline-alert" role="alert"><strong>${s.conflict?'처리하지 못했어요.':s.reloadFailed?'화면을 새로 고치지 못했어요.':'저장하지 못했어요.'}</strong><div>${esc(s.error)}</div>${s.conflict?btn('최신 내용 불러오기','refresh','','small-button'):''}</div>`:'';
  const askOnly=room&&s.tab==='review'&&!(p.versions||[]).some(v=>v.kind==='preview');
  return `<div class="project-shell${s.demo?' is-demo':''}${room?' is-room':''}" data-mode="${esc(s.mode)}" data-tab="${esc(s.tab)}">${room?roomRail({...roomModel(p),films:hasFinishedFilms()},{tab:askOnly?'overview':s.tab}):rail(s,next,turn)}<div class="canvas">${s.demo?demoGuide(s):''}${room?'':mobileSteps(s,next,turn)}<section class="tab-panel" data-current-tab="${esc(s.tab)}" data-here="${here}">${alert}${overview?overviewView(s,next,turn,nextBlock,tools):films?`${canvasHead(s,'films')}${nextBlock}<div class="stage-content" data-stage-content>${filmsView()}</div>`:`${askOnly?`<header class="canvas-head"><div class="canvas-copy"><p class="canvas-kicker">담당자에게 묻기</p><h1>궁금한 점을 남겨 주세요</h1><p class="canvas-lead">일정이나 파일에 대해 물어보시면 담당자가 여기로 답해 드려요.</p></div>${tools?`<div class="canvas-tools">${tools}</div>`:''}</header>`:canvasHead(s,s.tab,tools)}${nextBlock}${room||turn==='done'&&s.tab==='history'||!here&&s.mode==='customer'?'':confirmationScope(s)}${s.mode==='staff'?`<p class="staff-note">제작자 화면 · ${s.canEdit?'준비 중인 자료는 제작자만 보고, 「고객에게 보이기」로 저장한 자료만 고객에게 보여요.':'이 프로젝트는 보기만 할 수 있어요.'}</p>`:''}${scheduleView(s)}<div class="stage-content" data-stage-content>${s.tab==='strategy'?changesView(s)+kickoffView(s):''}${body}${s.tab==='strategy'&&!s.demo?deliverablesView(s):''}${s.tab==='direction'&&!s.demo?samplesPanel(s):''}${s.tab==='history'&&!s.demo?deliverablesView(s,{readOnly:s.mode!=='staff'}):''}</div>`}</section></div></div>`;
}
function directionView(s){const st=studio(s.project),p=st.preferences||{},editable=s.mode!=='staff'||s.canEdit;return `<div class="two-columns direction-layout"><form class="panel-card" data-form="preferences"><fieldset ${!editable?'disabled':''}><div class="card-head"><span class="card-no">01</span><h3>광고의 시작점</h3></div><div class="field-grid">${field('브랜드·제품','brand',p.brand||'','text',{max:300,placeholder:st.strategy?.data?.product?'제작 설계에 적은 내용: '+st.strategy.data.product:'무엇을 소개할까요?'})}${field('주로 볼 사람','audience',p.audience||'','text',{max:600,placeholder:st.strategy?.data?.audience?'제작 설계에 적은 내용: '+st.strategy.data.audience:'예: 첫 자취를 시작한 20대'})}</div>${field('광고를 보고 무엇이 달라지면 좋을까요?','goal',p.goal||'','textarea',{placeholder:'예: 새 제품이 나온 걸 알리고 출시 페이지까지 들어오게'})}${field('원하는 분위기','mood',p.mood||'','text',{max:1000,placeholder:'이미지나 영상의 어떤 느낌을 원하나요?'})}<div class="mood-options" aria-label="분위기 단어 넣기">${['자연스러운','감각적인','따뜻한','유쾌한','힘 있는','차분한'].map(m=>`<button type="button" data-action="mood" data-value="${m}" aria-pressed="${(p.mood||'').includes(m)}">${m}</button>`).join('')}</div>${field('꼭 담을 내용','mustHave',p.mustHave||'','textarea',{placeholder:'제품 특징, 로고, 핵심 문구, 화면에 보여야 할 정보'})}${field('피하고 싶은 것','avoid',p.avoid||'','textarea',{placeholder:'예: 과한 효과, 어려운 용어, 어두운 화면'})}${field('기타·메모','notes',p.notes||'','textarea')}<div class="button-row">${editable?submit('이 취향 저장'):''}</div><p class="form-note">${s.demo?'체험 기록에만 남아요.':'저장하면 담당자도 바로 볼 수 있어요.'}</p></fieldset></form><div class="stack"><section class="panel-card"><div class="card-head"><span class="card-no">02</span><h3>느낌을 보여 주는 자료</h3></div><p class="small">이미지나 링크를 남기고, 좋은 쪽인지 피할 쪽인지 표시해 주세요.</p>${references(st.references||[],editable,s.mode)}${editable?`<details class="form-panel"><summary>참고자료 추가</summary><form data-form="reference">${field('자료 이름','label','','text',{required:true,max:160,placeholder:'예: 이 영상의 빠른 시작'})}${field('참고 링크','url','','url',{max:2000,placeholder:'https://…'})}${s.demo?'<p class="small">체험에서는 파일을 올릴 수 없어요. 아래에서 이미지를 고르거나 링크를 넣어 보세요.</p>':field('또는 참고 이미지','file','','file',{help:'PNG·JPEG, 100MB까지'})}<label class="field">이미 올린 이미지<select name="assetId"><option value="">선택하지 않음</option>${(st.assets||[]).filter(isImage).map(a=>`<option value="${esc(a.id)}">${esc(a.fileName)}</option>`).join('')}</select></label><label class="field">이 자료는 어떤 쪽인가요?<select name="preference"><option value="like">이런 느낌이 좋아요</option><option value="avoid">이런 느낌은 피하고 싶어요</option><option value="neutral">참고만 해 주세요</option></select></label>${field('어떤 부분인가요?','reason','','textarea',{placeholder:'색감, 분위기, 장면의 움직임처럼 원하는 부분을 알려 주세요.'})}${submit('참고자료 올리기')}</form></details>`:''}</section><section class="panel-card scope-card"><div class="card-head"><span class="card-no">03</span><h3>함께 정한 범위</h3></div><p class="detail-copy">${esc(s.project.summary||'담당자와 이야기를 나눈 뒤 여기에 적어 둘게요.')}</p><p class="detail-copy">${esc(s.project.terms||'만들 범위와 수정 조건은 담당자와 정해요.')}</p></section></div></div>`;}
function references(items,editable,mode){return items.length?`<div class="reference-grid">${items.map(r=>`<article class="reference-card is-${esc(r.preference||'neutral')}">${r.media?.mimeType?.startsWith('image/')?visual({media:r.media,title:r.label},'reference-media'):`<div class="reference-file">${r.media?'첨부 파일':'참고 링크'} ↗</div>`}<div class="reference-copy"><div class="tags"><span class="tag ${r.preference==='avoid'?'warn':r.preference==='like'?'berry':''}">${{like:'좋은 방향',avoid:'피할 방향',neutral:'참고'}[r.preference]||'참고'}</span></div><h4>${esc(r.label)}</h4>${r.reason?`<p>${esc(r.reason)}</p>`:''}${safeUrl(r.url)?`<a href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener noreferrer">자료 열기 ↗</a>`:''}${r.media&&!r.media.mimeType?.startsWith('image/')?`<a href="${esc(safeUrl(r.media.url,{media:true}))}" download>첨부 받기</a>`:''}<div class="button-row">${editable?btn('생각 남기기','reference-opinion',targetAttrs(r.id),'quiet small-button'):''}${editable&&(mode==='staff'||r.author==='customer')?btn('지우기','remove-reference',targetAttrs(r.id),'quiet small-button'):''}</div></div></article>`).join('')}</div>`:'<p class="empty-note">아직 올린 참고자료가 없어요.</p>';}
function conceptView(s){const st=studio(s.project),picked=st.selectedConcept,chosen=(st.concepts||[]).find(c=>c.id===picked?.conceptId);return `${tools(s.mode==='staff'&&s.canEdit?btn('콘셉트 추가','edit-concept','','primary'):'')}${picked?`<div class="selection-note ${picked.current?'is-current':'is-stale'}"><span class="selection-mark" aria-hidden="true"></span><div><strong>${esc(chosen?.title||'선택한 콘셉트')}${picked.current?' · 고른 콘셉트':' · 고친 내용을 다시 봐 주세요'}</strong><p>${esc(picked.text||'이 콘셉트로 장면을 짜요.')}</p><p class="small">${esc(picked.authorName)} · ${esc(stamp(picked.at))}</p></div></div>`:''}<div class="concept-grid">${(st.concepts||[]).map((c,i)=>`<article class="concept-card ${picked?.conceptId===c.id&&picked.current?'is-selected':''}" id="concept-${esc(c.id)}">${visual(c)}<div class="concept-copy"><div class="tags"><span class="tag">콘셉트 ${String(i+1).padStart(2,'0')}</span>${c.visibility==='internal'?'<span class="tag warn">제작자만 보기</span>':''}${picked?.conceptId===c.id&&picked.current?'<span class="tag green">고른 콘셉트</span>':''}</div><h3>${esc(c.title)}</h3>${c.tagline?`<p class="tagline">${esc(c.tagline)}</p>`:''}<p class="detail-copy">${esc(c.description)}</p><div class="button-row">${s.mode==='staff'?(s.canEdit?btn('콘셉트 수정','edit-concept',targetAttrs(c.id)):''):btn(picked?.conceptId===c.id&&picked.current?'고른 이유 고치기':'이 콘셉트 고르기','choose-concept',`${targetAttrs(c.id)} ${!imageSource(c)?'disabled title="그림이 준비되면 고를 수 있어요"':''}`,'primary')}${btn('의견 남기기','comment',`data-target="concept" ${targetAttrs(c.id)}`,'quiet')}</div>${s.mode!=='staff'&&!imageSource(c)?'<p class="small">그림이 준비되면 이 콘셉트를 고를 수 있어요.</p>':''}${comments(st.comments||[],'concept',c.id,s.notificationCommentId)}</div></article>`).join('')}</div>${!st.concepts?.length?'<div class="empty-note"><h3>원하는 방향에 맞춰 콘셉트를 준비하고 있어요.</h3><p>이미지와 한 줄 메시지가 준비되면 여기서 나란히 비교할 수 있어요.</p></div>':''}${s.editor?.type==='concept'?editorForm(s,'concept'):''}`;}
const said=value=>value&&value!=='없음'?value:'';
const sceneWords=c=>said(c.narration)||said(c.screenText)?`<dl>${said(c.narration)?`<div><dt>전달할 말</dt><dd>${esc(c.narration)}</dd></div>`:''}${said(c.screenText)?`<div><dt>화면 문구</dt><dd>${esc(c.screenText)}</dd></div>`:''}</dl>`:'';
function storyboardView(s){const st=studio(s.project),scenes=st.scenes||[],total=scenes.reduce((sum,c)=>sum+(Number(c.duration)||0),0),done=c=>(st.sceneReviews||[]).filter(r=>r.sceneId===c.id&&r.current).at(-1)?.status==='confirmed',checked=scenes.filter(done).length;return `${tools(s.mode==='staff'&&s.canEdit?btn('장면 추가','edit-scene','','primary'):'')}${st.strategy?.revision?`<details class="scene-strategy-summary"><summary>제작 설계 요약 보기</summary>${strategySummary(s.project,{compact:true})}</details>`:''}${!s.demo?(st.request?draftKitPanel(s):animaticPanel(s)):''}${sceneDurationNote(s.project)}${sceneRequestsSummary(s)}${scenes.length?`<div class="scene-count"><span class="scene-progress"><strong>${checked}</strong> / ${scenes.length} 장면 확인</span><span class="scene-meter" aria-hidden="true">${scenes.map(c=>`<i class="${done(c)?'on':''}"></i>`).join('')}</span>${total?`<span class="tag">예상 길이 ${total}초</span>`:''}</div>`:''}<div class="scene-list">${scenes.map((c,i)=>{const reviews=(st.sceneReviews||[]).filter(r=>r.sceneId===c.id),last=reviews.filter(r=>r.current).at(-1),waiting=(s.project.sceneRequests?.items||[]).some(r=>r.sceneId===c.id&&r.status==='waiting_customer'&&r.resultRevision===c.revision);return `<article class="scene-card${last?.status==='confirmed'?' is-confirmed':''}" id="scene-${esc(c.id)}"><div class="scene-main">${visual(c,'scene-image')}<div class="scene-copy"><div class="scene-kicker"><span class="scene-number">장면 ${String(i+1).padStart(2,'0')}</span><span class="tag">${Number(c.duration)||0}초</span>${c.visibility==='internal'?'<span class="tag warn">제작자만 보기</span>':''}</div><h3>${esc(c.title)}</h3>${sceneStrategyContext(s.project,c)}<p class="detail-copy">${esc(c.description)}</p>${s.mode==='customer'?sceneWords(c):`<dl><div><dt>전달할 말</dt><dd>${esc(c.narration||'없음')}</dd></div><div><dt>화면 문구</dt><dd>${esc(c.screenText||'없음')}</dd></div></dl>`}</div></div><div class="scene-actions"><p>${last?`<span class="tag ${last.status==='confirmed'?'green':'warn'}">${{confirmed:'확인했어요',changes:'수정 의견 있음',comment:'의견 있음'}[last.status]}</span>`:s.mode==='staff'?'고객 확인을 기다리고 있어요.':'확인하거나 의견을 남겨 주세요.'}</p><div class="button-row">${s.mode==='staff'?(s.canEdit?`${btn('수정','edit-scene',targetAttrs(c.id))}${i?btn('앞으로','move-scene',`${targetAttrs(c.id)} data-direction="-1"`):''}${i<scenes.length-1?btn('뒤로','move-scene',`${targetAttrs(c.id)} data-direction="1"`):''}`:''):`${last?.status==='confirmed'&&!waiting?'':btn(waiting?'고친 장면 확인':'장면 확인했어요','confirm-scene',targetAttrs(c.id)+` data-revision="${esc(c.revision)}" data-project-revision="${esc(s.project.revision)}"`,'primary')}${btn('의견 남기기','review-scene',targetAttrs(c.id))}`}${s.mode==='staff'?btn('답변 남기기','comment',`data-target="scene" ${targetAttrs(c.id)}`,'quiet'):''}</div></div>${sceneRequestView(s,c)}${reviews.length?`<div class="scene-feedback">${reviews.filter(r=>!(s.project.sceneRequests?.items||[]).some(item=>item.id===r.id)).slice(-3).map(r=>`<p class="small"><strong>${esc(r.authorName)}</strong> · ${esc(stamp(r.at))}${!r.current?' · 고치기 전 장면':''}<br>${esc(r.text||'장면의 내용과 표현을 확인했어요.')}</p>`).join('')}</div>`:''}${(st.comments||[]).some(m=>m.targetType==='scene'&&m.targetId===c.id)?`<div class="scene-feedback">${comments(st.comments,'scene',c.id,s.notificationCommentId)}</div>`:''}</article>`;}).join('')}</div>${!scenes.length?'<div class="empty-note"><h3>아직 장면이 없어요.</h3><p>담당자가 콘티를 올리면 여기서 광고의 순서와 문구를 볼 수 있어요.</p></div>':''}${s.editor?.type==='scene'?editorForm(s,'scene'):''}`;}
function editorForm(s,type){const st=studio(s.project),item=(type==='concept'?st.concepts:st.scenes)?.find(c=>c.id===s.editor.id)||{};return `<form class="form-panel section-gap" id="creative-editor" data-form="${type}" data-id="${esc(item.id||'')}"><h3>${type==='concept'?'콘셉트':'장면'} ${item.id?'수정':'준비'}</h3>${field('이름','title',item.title||'','text',{required:true,max:160})}${field(type==='concept'?'어떤 아이디어인가요?':'화면에서 어떤 일이 일어나나요?','description',item.description||'','textarea')}${type==='scene'?sceneTrFields(s,item):''}${type==='concept'?field('한 줄 메시지','tagline',item.tagline||'','text',{max:300}):`${field('전달할 말·내레이션','narration',item.narration||'','textarea')}${field('화면 문구','screenText',item.screenText||'','textarea')}${field('장면 길이 (초)','duration',item.duration||3,'number',{required:true,max:8})}${sceneStrategyFields(s.project,item)}`}${assetFields(st,item)}${visibility(item.visibility)}<div class="button-row">${submit('저장')}${btn('닫기','close-editor')}</div><p class="form-note">고쳐서 저장하면 고객이 바뀐 내용을 다시 고르거나 확인해요.</p></form>`;}
// i18n-skip-end
// 영상이 아닌 판(그림 · 파일 · 링크)을 그린다 — 의뢰 흐름의 영상 확인(reviewFilm)과 옛 화면이 함께 쓴다.
export function mediaView(v,{compare=false}={}){const url=safeUrl(v?.media?.url,{media:true});if(url&&v.media.mimeType?.startsWith('video/'))return `<video ${compare?'':'id="review-video"'} controls playsinline preload="metadata" src="${esc(url)}" data-version="${esc(v.id)}" aria-label="${esc(v.label)}"></video>`;if(url&&v.media.mimeType?.startsWith('image/'))return `<img src="${esc(url)}" alt="${esc(v.label)}">`;if(url)return `<div class="empty-visual"><div><p>${esc(v.media.fileName||v.label||t('전달 파일'))}</p><a class="button" href="${esc(url)}" download>${esc(t('파일 받기',null,'download'))}</a><p class="small">${esc(t('파일을 받은 뒤 사용 안내도 읽어 주세요.'))}</p></div></div>`;const external=safeUrl(v?.url);return `<div class="empty-visual"><div><p>${esc(external?t('링크로 전달된 자료예요.'):t('재생할 파일이 아직 없어요.'))}</p>${external?`<a class="button" href="${esc(external)}" target="_blank" rel="noopener noreferrer">${esc(t('자료 열기 ↗'))}</a>`:''}<p class="small">${esc(t('담당자가 파일로 올리면 앱에서 바로 볼 수 있어요. 필요하면 담당자에게 말해 주세요.'))}</p></div></div>`;}
// 옛 영상 확인 · 직원 도구 · 옛 납품 · 관리 · 직원 대화상자(reviewTimeline부터 deskDirectionDialog까지) — 한국어 그대로.
// i18n-skip-start
// 의견 시점 타임라인: 이 버전에 시간이 붙은 의견(초안·보낸 의견·대화)을 점으로. 누르면 그 장면으로(기존 seek). 위치는 영상 길이를 안 뒤 app.mjs가 놓는다.
function reviewTimeline(p,current,messages){if(!current?.media?.mimeType?.startsWith('video/'))return '';const rounds=p.studio?.feedbackRounds||{},marks=[];
  for(const d of rounds.drafts||[])if(d.versionId===current.id)for(const i of d.items||[])if(Number.isFinite(i.seconds))marks.push({t:i.seconds,text:i.text,kind:'draft',label:'초안'});
  for(const r of rounds.rounds||[])if(r.versionId===current.id)for(const i of r.items||[])if(Number.isFinite(i.seconds))marks.push({t:i.seconds,text:i.text,kind:i.resolved?'done':'sent',label:r.number+'차'});
  for(const m of messages)if(m.versionId===current.id&&Number.isFinite(m.seconds))marks.push({t:m.seconds,text:m.text,kind:m.resolved?'done':'sent',label:m.authorName||'의견'});
  if(!marks.length)return '';marks.sort((a,b)=>a.t-b.t);
  const draftsOnly=marks.every(m=>m.kind==='draft');
  return `<div class="review-timeline" data-timeline aria-label="${draftsOnly?'의견 초안이 달린 장면':'의견이 달린 장면'}"><span class="timeline-label">${draftsOnly?'초안':'의견'} <b>${marks.length}</b></span><div class="timeline-track"><i class="timeline-head" aria-hidden="true"></i>${marks.map(m=>`<button type="button" class="timeline-mark is-${m.kind}" data-action="seek" data-version="${esc(current.id)}" data-seconds="${m.t}" data-text="${esc(m.label+' · '+String(m.text||'').slice(0,80))}" title="${esc(clock(m.t)+' · '+m.label+' · '+String(m.text||'').slice(0,60))}" aria-label="${esc(clock(m.t)+' '+m.label+' 의견 장면 보기')}"><span>${esc(clock(m.t))}</span></button>`).join('')}</div></div>`;}
function reviewConversationForm(s,latest,current,latestActive){return `<form class="review-form" data-form="feedback" id="review-feedback">${s.mode!=='staff'&&s.feedbackDraftVersion&&s.feedbackDraftVersion!==latest?.id?`<div class="inline-alert"><strong>이 글은 이전 시안을 보며 쓴 의견이에요.</strong><p>새 시안으로 저절로 옮겨지지 않아요. 옮겨 쓰면 영상 시간은 다시 넣어 주세요.</p>${btn('최신 시안으로 옮겨 쓰기','move-feedback-draft','','small-button')}</div>`:''}${s.mode!=='staff'&&!s.demo&&!latest&&usesRoom(s.project)?'':`<h3>${s.mode==='staff'?'고객에게 답변':s.demo&&latestActive&&!latest?.approvedAt?'이 장면에 의견 남기기':'후속 문의'}</h3><p class="small">${s.mode==='staff'?'고객의 문의에 답변을 남겨 주세요.':s.demo?(latestActive&&!latest?.approvedAt?'영상에서 바꾸고 싶은 부분을 알려 주세요.':'일정이나 파일에 대해 궁금한 점을 남겨 주세요.'):latest?.approvedAt?'일정이나 파일에 대해 궁금한 점을 남겨 주세요.':'일정이나 파일에 대해 궁금한 점을 남겨 주세요. 영상을 고칠 의견은 「의견은 모아서 한 번에 보내요」 칸에 모아 주세요.'}</p>`}${s.mode!=='staff'?(!s.demo||!latestActive||latest?.approvedAt?'<input type="hidden" name="action" value="support">':`<label class="field">의견 종류<select name="action"><option value="feedback">이 시안 수정 의견</option><option value="support">후속 문의</option></select></label>`):''}${field('내용','text','','textarea',{required:true,max:3000,placeholder:s.mode==='staff'?'고객에게 전할 답변을 적어 주세요.':s.demo&&latestActive&&!latest?.approvedAt?'어떤 부분이 어떻게 바뀌면 좋을까요?':'궁금한 점을 적어 주세요.'})}${s.mode!=='staff'&&s.demo?`<div class="time-chip"><label for="comment-seconds" class="small">영상 시간(초)</label><input id="comment-seconds" type="number" name="seconds" inputmode="decimal" min="0" max="86400" step="0.1" aria-label="영상 시간 초">${current?.media?.mimeType?.startsWith('video/')&&latestActive?btn('지금 장면 넣기','use-time','','small-button'):''}</div>`:''}${s.mode!=='staff'||s.canEdit?`<button type="submit" class="button primary" data-mutate ${s.mode!=='staff'&&s.feedbackDraftVersion&&s.feedbackDraftVersion!==latest?.id&&s.feedbackDraftAction!=='support'?'disabled':''}>${s.mode==='staff'?'답변 보내기':s.demo&&latestActive&&!latest?.approvedAt?'의견 보내기':'문의 보내기'}</button>`:''}<p class="form-note">${s.demo?`체험 기록에만 남아요. 실제로 맡기거나 물어보려면 ${inquiryLink()}`:s.mode==='staff'?'보내면 고객 화면에 바로 보여요.':'보내면 담당자에게 바로 보여요.'}</p></form>`;}
// 05 승인 카드(10-19): 지금 할 수 있는 일이 있을 때만 눈에 띄게 둔다(is-floating) — 바로 승인할 수 있거나, 모은 의견을 먼저 보내야 할 때(is-collect).
// 두 칸 화면에서는 오른쪽 칸 맨 위, 한 칸 화면에서는 화면 아래 막대(app.css).
// 제작팀 차례·이전 버전 보기·승인 뒤에는 오른쪽 칸의 조용한 카드로 남아 영상과 입력칸을 가리지 않는다.
function approvalCard(s,latest,approval,draftCount,latestActive){
  const approved=!!latest.approvedAt,collect=!approved&&draftCount>0,ready=!approved&&!collect&&approval.canApprove&&latestActive,floating=ready||collect;
  const title=approved?'확정을 마쳤어요':collect?`모은 의견 ${draftCount}개를 아직 보내지 않았어요`:'이 시안으로 완성본을 만들까요?';
  const text=approved?`${latest.label} · ${stamp(latest.approvedAt)}`:collect?approval.reason||'의견을 보내면 제작팀이 수정본을 준비해요. 고칠 것이 없으면 초안을 비운 뒤 확정할 수 있어요.':!approval.canApprove?approval.reason:`「${latest.label}」 그대로 괜찮으면 확정해 주세요. 바꿀 곳이 있으면 의견을 먼저 남겨 주세요.`;
  return `<section class="approval-card${approved?' is-approved':''}${floating?' is-floating':''}${collect?' is-collect':''}" id="review-approval" tabindex="-1" aria-label="시안 확정"><h3>${esc(title)}</h3><p>${esc(text)}</p>${!latestActive&&!approved?'<p class="small">이전 시안을 보고 있어요. 위 목록에서 최신 시안을 고른 뒤 확정해 주세요.</p>':''}${approved?'':collect?btn('모은 의견 보내러 가기','open-round-submit','','primary'):btn('이 시안 확정하기','approve',`${targetAttrs(latest.id)} ${!approval.canApprove||!latestActive?'disabled':''}`,'primary')}</section>`;
}
function reviewView(s){const p=s.project,approval=previewApprovalState(p,{demo:s.demo}),versions=p.versions||[],previews=versions.filter(v=>v.kind==='preview'),latest=previews.at(-1),current=versions.find(v=>v.id===s.versionId)||latest||versions.at(-1),latestActive=current?.id===latest?.id,pending=latest?(p.messages||[]).filter(m=>m.author==='customer'&&m.action==='feedback'&&!m.resolved&&m.versionId===latest.id):[],messages=(p.messages||[]).filter(m=>s.mode==='staff'||!(p.studio?.feedbackRounds?.rounds||[]).some(r=>r.items?.some(i=>i.messageId===m.id))).filter(m=>m.versionId===current?.id||m.action==='support'||m.author==='staff'||(s.mode==='staff'&&m.author==='customer'&&!m.resolved)),previous=previews.length>1?previews.at(-2):null,draftCount=s.mode==='customer'?(p.studio?.feedbackRounds?.drafts||[]).filter(d=>d.current&&d.versionId===latest?.id).reduce((n,d)=>n+(d.items?.length||0),0):0;return `${tools(s.mode==='staff'&&s.canEdit?btn('시안·최종본 올리기','show-version','','primary'):'')}${current?`${!latestActive&&latest&&current.kind==='preview'&&!s.demo?`<div class="new-version-note"><div><strong>새 시안이 도착했어요.</strong><p>보던 영상과 쓰던 의견은 그대로 있어요.</p></div>${btn('최신 시안 보기','latest-version','','small-button')}</div>`:''}<div class="video-layout"><div class="review-media"><header class="video-heading"><div><span class="tag ${current.approvedAt?'green':'berry'}">${current.kind==='final'?'최종 전달':current.approvedAt?'승인한 시안':latestActive?'최신 시안':'이전 시안'}</span><h3>${esc(current.label)}</h3></div><label class="field version-field">시안 고르기<select data-action="version" aria-label="볼 시안">${versions.slice().reverse().map(v=>`<option value="${esc(v.id)}" ${v.id===current.id?'selected':''}>${esc(v.label)}</option>`).join('')}</select></label></header><div class="video-frame">${mediaView(current)}</div>${reviewTimeline(p,current,messages)}<div class="review-toolbar">${s.mode!=='staff'?`<div class="review-quick-actions" aria-label="영상 확인 바로가기">${current.media?.mimeType?.startsWith('video/')&&latestActive&&!latest?.approvedAt?btn('이 장면에 의견 남기기',s.demo?'use-time':'round-use-time','data-focus-comment="true"','soft'):''}${latestActive&&latest&&!latest.approvedAt?btn('승인하러 가기','review-approval'):''}</div>`:''}<div class="button-row">${safeUrl(current.media?.url,{media:true})?`<a class="button small-button download" href="${esc(saveUrl(safeUrl(current.media.url,{media:true}),s.embedded))}" download="${esc(downloadName(p,current))}">파일 받기</a>`:''}${previous?btn(s.compare?'비교 닫기':'이전 시안과 비교','compare','','quiet small-button'):''}</div></div><p id="video-error" class="inline-alert" hidden>영상을 재생하지 못했어요. 인터넷 연결을 확인하고, 계속 안 되면 담당자에게 알려 주세요.</p><p class="video-note"><span class="note-label">제작팀 메모</span>${esc(current.guide||'영상을 보고 의견을 남겨 주세요.')}</p>${s.compare&&previous&&latest?`<div class="compare-grid"><div><h4>${esc(previous.label)}</h4>${mediaView(previous,{compare:true})}</div><div><h4>${esc(latest.label)}</h4>${mediaView(latest,{compare:true})}</div></div>`:''}</div><aside class="review-actions">${!s.demo?feedbackRoundsPanel(s):''}${reviewConversationForm(s,latest,current,latestActive)}${s.mode!=='staff'&&latest?approvalCard(s,latest,approval,draftCount,latestActive):''}</aside><section class="review-comments"><h3>후속 문의와 답변${messages.length?`<span class="count">${messages.length}</span>`:''}</h3>${versionComments(messages,s)}${comments(p.studio?.comments||[],'project',null,s.notificationCommentId)}</section></div>`:`${s.mode==='customer'&&!s.demo&&usesRoom(p)?'':'<div class="empty-note"><h3>시안이 오면 여기에 보여요.</h3><p>앱에서 바로 재생하고, 멈춘 장면에 의견을 남길 수 있어요.</p></div>'}${reviewConversationForm(s,latest,current,latestActive)}<section class="review-comments"><h3>${s.mode==='customer'&&!s.demo&&usesRoom(p)?'문의와 답변':'후속 문의와 답변'}</h3>${versionComments(messages,s)}${comments(p.studio?.comments||[],'project',null,s.notificationCommentId)}</section>`}${s.showVersion&&s.canEdit?versionForm(s):''}`;}
// 판 4 B2: 의뢰 흐름 프로젝트에 새 시안을 올리면 끝나지 않은 고객 의견이 그 시안에 묶인다(서버 기본). 반영하지 않은 의견은 여기서 빼면 그대로 남는다.
const RELINK_STATES=['open','in_progress','changes_requested','waiting_customer','review'];
// 옛 서버(결제 흐름 표식 없음)는 다시 묶지 않으므로 목록을 띄우지 않는다.
const relinkList=p=>{if(!p?.studio?.request?.paymentFlow)return '';const open=(p.messages||[]).filter(m=>m.author==='customer'&&m.action==='feedback'&&!m.resolved&&RELINK_STATES.includes(m.workflow?.status||'open'));return open.length?`<fieldset class="field relink"><legend>이 시안에 반영한 고객 의견 · 시안 승인 때 함께 닫혀요</legend>${open.map(m=>`<label class="desk-check"><input type="checkbox" name="relink" value="${esc(m.id)}" checked><span>${esc(String(m.text||'').slice(0,80))}</span></label>`).join('')}<small>반영하지 않은 의견은 체크를 풀면 열린 채 남아요.</small></fieldset>`:'';};
// 약속한 파일이 여럿인 상품은 승인한 시안마다 작업실 고객 관리의 「납품」에서 한 번에 보낸다(서버 client-projects addVersion과 같은 규칙, 상품 목록은 client-delivery promisesBundle과 같다). 그 시안의 최종본이 간 뒤 더 드릴 파일은 여기서 바로 올린다.
const BUNDLE_PACKAGES=['s15','s30','s60','photo'];
const needsBundle=p=>{const versions=p?.versions||[],latest=versions.filter(v=>v.kind==='preview').at(-1);return BUNDLE_PACKAGES.includes(p?.studio?.request?.answers?.package)&&!versions.some(v=>v.kind==='final'&&v.approvedPreviewId===latest?.id);};
const bundleNote=p=>`<div class="field" data-bundle-note><p class="small">이 상품은 약속한 파일이 여러 개라 작업실 고객 관리의 「납품」에서 모두 담아 한 번에 보내요. 보낸 뒤 더 드릴 파일은 여기서 올릴 수 있어요.</p><div><a class="button quiet small-button" href="/?tab=workroom&amp;section=clients&amp;project=${encodeURIComponent(p.id)}&amp;delivery=1" target="_blank" rel="noopener noreferrer">고객 관리에서 납품 열기 ↗</a></div></div>`;
function versionForm(s){const bundled=needsBundle(s.project);return `<form class="form-panel section-gap" id="version-form" data-form="version"><h3>시안·최종본 올리기</h3>${relinkList(s.project)}${field('이름','label','','text',{required:true,max:120,placeholder:'예: 30초 광고 · 1차 시안'})}<label class="field">종류<select name="kind"><option value="preview">고객 확인용 시안</option><option value="final"${bundled?' disabled':''}>최종 납품 파일</option></select></label>${bundled?bundleNote(s.project):''}<label class="field">영상 또는 이미지 파일<input type="file" name="file" accept="video/mp4,video/webm,image/png,image/jpeg"><small>MP4·WebM·PNG·JPEG, 100MB까지. 파일로 올리면 고객이 앱에서 바로 봐요.</small></label>${field('또는 자료 링크','url','','url',{max:2000,placeholder:'https://…'})}${field('고객에게 남길 메모·사용 안내','guide','','textarea',{max:1000,placeholder:'예: 이번에 바뀐 점, 최종본의 규격과 사용 안내'})}${versionTrFields(s)}<p class="small">최종 납품 파일은 고객이 최신 시안을 승인한 뒤에 올릴 수 있어요.</p>${isPhoto(s.project)?'<p class="small" data-photo-upload-note>사진 의뢰: 판 하나에 파일 하나예요. 시안을 장마다 따로 올리면 마지막 장만 최신 시안이 되고 앞 장은 수정 전 판으로 보여요 — 시안은 한 줄에 두 장씩 세로로 이어 한 장에 모아 올리고(가로로 길게 붙이면 휴대폰에서 장마다 너무 작아요), 최종본은 장마다 따로 올려요(고객 방에 여섯 장까지 나란히 걸려요).</p>':''}<div class="button-row">${submit('고객에게 보내기')}${btn('닫기','hide-version')}</div></form>`;}
function workflowActions(message,s){
  if(s.mode!=='staff'||message.author!=='customer'||message.action==='approve')return '';
  const item=(s.workflow||[]).find(row=>row.messageId===message.id&&row.projectId===s.project.id);
  if(!item)return message.resolved?'<span class="small">처리 완료</span>':'';
  const latest=s.project.versions.filter(v=>v.kind==='preview'&&v.id!==message.versionId&&!v.approvedAt).at(-1);
  return `<div class="workflow-actions"><p class="small">${esc(item.statusLabel)}${item.note?` · ${esc(item.note)}`:''}</p>${(item.actions||[]).map(a=>a.action==='submit_review'?`<details><summary>${esc(a.label)}</summary><form data-form="workflow" data-message-id="${esc(message.id)}"><input type="hidden" name="action" value="submit_review"><label class="field">이 요청을 반영한 최신 시안<select name="versionId" required><option value="">수정본 선택</option>${latest?`<option value="${esc(latest.id)}">${esc(latest.label)}</option>`:''}</select></label>${!latest?'<p class="small">수정본을 먼저 올린 뒤 이 요청에 연결해 주세요.</p>':''}${field('내부 검토 메모','note','','textarea')}<p class="small">검토 담당자가 있으면 내부 검토를 먼저 거쳐요.</p>${submit(a.label)}</form></details>`:a.action==='request_changes'?`<details><summary>내부 수정 요청</summary><form data-form="workflow" data-message-id="${esc(message.id)}"><input type="hidden" name="action" value="request_changes">${field('수정할 내용','note','','textarea',{required:true})}${submit('수정 요청 보내기')}</form></details>`:btn(a.label,'workflow',`${targetAttrs(message.id)} data-workflow="${esc(a.action)}"`,'quiet small-button')).join('')}</div>`;
}
// 손님 문의에 붙은 사진(운영 조각 8-B): 작은 띠, 누르면 원본을 새 창에. 직원은 직원 매체 주소로.
const commentPhotos=(s,m)=>{const ids=(Array.isArray(m.photos)?m.photos:[]).filter(id=>typeof id==='string'&&id);if(!ids.length)return '';const url=id=>s.mode==='staff'?`/api/client-projects/${encodeURIComponent(s.project.id)}/studio/media/${encodeURIComponent(id)}`:`/pulse/api/studio/media/${encodeURIComponent(id)}`;return `<div class="comment-photos">${ids.map((id,i)=>`<a href="${esc(url(id))}" target="_blank" rel="noopener noreferrer"><img src="${esc(url(id))}" alt="문의 사진 ${i+1}" loading="lazy" decoding="async" data-keep-pic></a>`).join('')}</div>`;};
function versionComments(items,s){return items.length?`<div class="comment-list">${items.slice().reverse().map(m=>`<article class="comment" data-author="${esc(m.author||'')}" data-message-id="${esc(m.id)}" tabindex="-1"><div class="comment-top"><strong>${esc(m.authorName)}</strong><time>${esc(stamp(m.at))}</time></div><div class="tags"><span class="tag ${m.action==='approve'?'green':''}">${{feedback:'수정 의견',support:'문의',approve:'시안 확정'}[m.action]||'답변'}</span>${m.resolved?'<span class="tag green">처리됨</span>':''}</div><p>${esc(m.text)}</p>${commentPhotos(s,m)}<div class="button-row">${Number.isFinite(m.seconds)?btn(clock(m.seconds)+' 장면 보기','seek',`data-version="${esc(m.versionId||'')}" data-seconds="${m.seconds}"`,'quiet'):''}${workflowActions(m,s)}</div></article>`).join('')}</div>`:'<p class="empty-note">아직 문의나 답변이 없어요.</p>';}
function comments(items,type,id,focusId=null){const all=items.filter(m=>m.targetType===type&&m.targetId===id),rows=type==='project'?all:all.filter((m,i)=>i>=all.length-4||m.id===focusId);return rows.length?`<div class="comment-list">${rows.map(m=>`<article class="comment" data-message-id="${esc(m.id)}" tabindex="-1"><div class="comment-top"><strong>${esc(m.authorName)}</strong><time>${esc(stamp(m.at))}</time></div><p>${esc(m.text)}</p></article>`).join('')}</div>`:'';}
export function deliveryReceiptView(s){const p=s.project,c=p.closeout;if(!c?.deliveryKey)return reviewOpen(s);const confirmed=!!c.receipt;return `${confirmed?`<section class="delivery-receipt panel-card section-gap is-confirmed" aria-label="완성본 받기"><span class="receipt-mark" aria-hidden="true"></span><div class="receipt-head"><p class="receipt-line"><strong>잘 받으셨어요</strong> <time datetime="${esc(c.receipt.confirmedAt)}">${esc(stamp(c.receipt.confirmedAt))}</time></p><p class="small">파일은 여기서 언제든 다시 받을 수 있어요.</p></div><ul class="receipt-list">${c.files.map(file=>`<li>${esc(file.label)}</li>`).join('')}</ul>${reviewOpen(s)}</section>`:`<section class="delivery-receipt panel-card section-gap" aria-label="완성본 받기"><div class="receipt-head"><h3>받은 파일을 확인했으면 알려 주세요</h3><p>위 파일을 받아 보고 사용 안내를 읽은 뒤 「잘 받았어요」를 눌러 주세요. 확인한 시각과 파일 목록이 담당자에게 가요.</p></div><ul class="receipt-list">${c.files.map(file=>`<li>${esc(file.label)}</li>`).join('')}</ul>${s.mode==='customer'&&c.canConfirm?btn('잘 받았어요','confirm-delivery','','primary'):''}${reviewOpen(s)}${s.mode==='staff'?'<p class="small">수령 확인은 고객이 고객 화면에서 남겨요.</p>':''}<p class="small">확인한 뒤에도 파일은 여기서 다시 받을 수 있어요.</p></section>`}`;}
function historyEvents(p){const st=studio(p);return [...(p.messages||[]).map(m=>({at:m.at,title:m.automated?'자동 안내 · 문의 답변':`${m.authorName} · ${m.action==='approve'?'시안 확정':m.author!=='customer'?'담당자 답변':m.action==='support'?'문의':m.action==='feedback'?'수정 의견':'의견'}`,text:photoNote(m)})),...(st.comments||[]).map(m=>({sourceId:'pulse-history-comment-'+m.id,at:m.at,title:`${m.authorName} · ${m.targetType==='concept'?'콘셉트':m.targetType==='scene'?'장면':'프로젝트'} 의견`,text:m.text})),...(st.sceneReviews||[]).map(r=>({sourceId:'pulse-history-review-'+r.id,at:r.at,title:`${r.authorName} · 장면 ${r.status==='confirmed'?'확인':'의견'}`,text:r.text||'장면의 내용과 표현을 확인했어요.'})),...(st.conceptSelections||[st.selectedConcept].filter(Boolean)).map(choice=>({at:choice.at,title:`${choice.authorName} · 콘셉트 선택`,text:((st.concepts||[]).find(c=>c.id===choice.conceptId)?.title||'고른 콘셉트')})),...(st.cardRevisions||[]).map(card=>({at:card.at,title:`고치기 전 ${card.type==='scene'?'장면':'콘셉트'}`,text:card.title+' — '+card.description}))].sort((a,b)=>new Date(b.at)-new Date(a.at));}
function historyView(s){const p=s.project,st=studio(p),finals=(p.versions||[]).filter(v=>v.kind==='final'),events=historyEvents(p);const received=!!p.closeout?.receipt;return `<section class="section-gap history-files"><div class="block-head"><span class="block-no">01</span><h3>최종 전달 파일</h3></div>${finals.length?guideGroups(p,finals).flatMap(group=>group.parts).map(({guide:shared,files:list})=>`${shared?`<p data-deliver-guide>${esc(shared)}</p>`:''}<div class="delivery-list">${list.map(v=>`<article class="delivery"><div><span class="tag green">최종 전달</span><h3>${esc(v.label)}</h3>${v.guide&&v.guide!==shared?`<p>${esc(v.guide)}</p>`:''}</div>${safeUrl(v.media?.url,{media:true})?`<a class="button ${received||s.mode==='staff'?'soft':'primary'} download" href="${esc(saveUrl(safeUrl(v.media.url,{media:true}),s.embedded))}" download="${esc(downloadName(p,v))}">파일 받기</a>`:safeUrl(v.url)?`<a class="button primary" href="${esc(safeUrl(v.url))}" target="_blank" rel="noopener noreferrer">자료 열기 ↗</a>`:''}</article>`).join('')}</div>`).join(''):'<div class="delivery-list"><div class="empty-note">완성본이 준비되면 사용 안내와 함께 여기에 올라와요.</div></div>'}</section>${deliveryReceiptView(s)}<div class="history-help section-gap"><p>파일이 열리지 않거나 다른 형식·길이가 필요하면 알려 주세요.</p>${btn('문의 남기기','tab','data-tab="review" data-scroll="inquiry"','soft small-button')}</div><section class="section-gap history-records"><div class="block-head"><span class="block-no">02</span><h3>의견과 선택 기록</h3><span class="block-count">${events.length}</span></div><div class="history-list">${events.map(e=>`<article class="history-item"${e.sourceId?` id="${esc(e.sourceId)}" tabindex="-1"`:''}><time>${esc(stamp(e.at))}</time><div><strong>${esc(e.title)}</strong><p>${esc(e.text)}</p></div></article>`).join('')||'<p class="empty-note">남긴 의견과 고른 것이 여기에 쌓여요.</p>'}</div></section><section class="section-gap history-plan"><div class="block-head"><span class="block-no">03</span><h3>제작 설계 기록</h3></div>${strategyHistory(s.project)||'<p class="empty-note">제작 설계를 저장하면 저장한 판과 확인 기록이 여기에 남아요.</p>'}</section>`;}
function manageView(s){if(s.mode!=='staff')return '';const p=s.project;return `<div class="settings-grid"><form class="panel-card" data-form="project"><fieldset ${!s.canEdit?'disabled':''}>${field('프로젝트 이름','title',p.title,'text',{required:true,max:160})}${field('고객 이름','customerName',p.customerName,'text',{required:true,max:100})}<label class="field">현재 단계<select name="stage">${Object.entries(stages).map(([key,label])=>`<option value="${key}" ${p.stage===key?'selected':''}>${label}</option>`).join('')}</select></label>${field('합의한 전달 예정일','dueDate',p.dueDate||'','date')}${field('고객이 다음에 할 일','nextStep',p.nextStep||'','textarea',{max:600})}${field('만들 내용','summary',p.summary||'','textarea')}${field('제작 범위·수정 조건','terms',p.terms||'','textarea')}${s.canEdit?submit('프로젝트 저장'):''}</fieldset></form><div class="stack"><section class="panel-card invite-box"><h3>고객 초대</h3><p class="small">초대코드나 링크로는 이 프로젝트만 열려요. 새로 만들면 전에 보낸 코드와 링크는 막혀요.</p>${s.canEdit?btn('새 초대코드와 링크 만들기','invite','','primary'):''}${s.inviteCode?`<p class="field-note">초대코드 <b translate="no">${esc(s.inviteCode)}</b> ${btn('코드 복사','copy-invite-code','','quiet small-button')}</p>`:''}${s.inviteUrl?`${field('고객에게 보낼 링크','invite-url',s.inviteUrl,'text',{max:3000})}<div class="button-row">${btn('복사','copy-invite')}<a class="button" href="${esc(s.inviteUrl)}" target="_blank" rel="noopener noreferrer">고객 화면 열기 ↗</a></div><p class="small">저절로 보내지지 않아요. 고객에게 직접 보내 주세요.</p>`:''}${s.canEdit?`<hr class="divider">${btn('고객 접근 끊기','revoke','','quiet danger')}`:''}</section><section class="panel-card"><h3>최신 내용 불러오기</h3><p class="small">고객이 남긴 선택과 의견은 저절로 들어와요. 무언가 쓰는 동안에는 기다렸다가 다 쓰면 보여 줘요.</p>${btn('불러오기','refresh')}</section></div></div>`;}
// 영어 프로젝트의 손님 언어 칸(직원 화면 · 다국어 판 2) — 직원 상태 project.translation이 있을 때만 그린다(한국어 프로젝트의 직원 화면은 그대로).
// 칸 이름은 한국어 칸 이름 + Tr이고 보낼 때 app.mjs가 translation으로 묶는다. 원문이 바뀐 번역에는 「원문이 바뀌었어요」를 붙인다.
const TR_LANG={en:'영어',ja:'일본어'};
const trLang=tr=>TR_LANG[tr.locale]||tr.locale;
function trField(tr,label,name,{key='',value,max=600,area=false,required=false,stale}={}){
  if(!tr)return '';
  const entry=key?tr.entries?.[key]:null,text=value??entry?.text??'',old=stale??(!!entry?.text&&!entry.fresh);
  const attrs=`name="${esc(name)}" maxlength="${max}" lang="${esc(tr.locale)}" data-tr-orig="${esc(text)}" ${required?'required':''}`;
  return `<label class="field tr-field">${esc(label)} · ${esc(trLang(tr))}${old?' <em class="tr-stale">원문이 바뀌었어요 · 다시 확인</em>':''}${area?`<textarea ${attrs} rows="3">${esc(text)}</textarea>`:`<input type="text" ${attrs} value="${esc(text)}">`}</label>`;
}
const trNote=tr=>tr?`<p class="small tr-note">${esc(trLang(tr))} 프로젝트예요. 손님에게는 ${esc(trLang(tr))} 칸의 글이 보이고, 한국어는 직원 기록으로 남아요.</p>`:'';
// 장면 고치기: 고객에게 보이는 장면이면 이 영어가 보인다. 영어 칸을 건드린 것만 보낸다(app.mjs) — 한국어만 고치면 옛 영어는 「원문이 바뀜」으로 남는다.
const sceneTrFields=(s,item)=>{const tr=s.mode==='staff'?s.project?.translation:null;return tr?`<div class="tr-box"><p class="tr-box-head">고객에게 보이는 장면이면 이 ${esc(trLang(tr))}가 보여요 · 1차안을 보내려면 꼭 있어야 해요</p>${trField(tr,'이름','titleTr',{key:item.id?`scene:${item.id}:title`:'',max:320})}${trField(tr,'화면에서 일어나는 일','descriptionTr',{key:item.id?`scene:${item.id}:description`:'',area:true,max:6000})}</div>`:'';};
// 시안 · 최종본 올리기: 이름 · 사용 안내의 영어(최종본은 사용 안내 영어가 꼭 있어야 한다).
const versionTrFields=s=>{const tr=s?.mode==='staff'?s.project?.translation:null;return tr?`<div class="tr-box"><p class="tr-box-head">손님에게 보일 ${esc(trLang(tr))} · 최종 납품 파일은 사용 안내도 꼭</p>${trField(tr,'이름','labelTr',{max:240,required:true})}${trField(tr,'메모·사용 안내','guideTr',{area:true,max:2000})}</div>`:'';};
// 1차안 보내기: 한 문장 · 함께 보낼 말의 영어와, 손님에게 보일 장면 중 확인한 영어가 없거나 원문이 바뀐 제목 · 설명 칸(보낼 때 그 칸부터 저장한다).
// 1차안 대표 검수(12-18): 직원이 올린 판을 손님 방과 같은 순서로 — 한 문장, 함께 보낼 말, 컷마다 그림과 초, 장면 설명, 대사, 화면 글자.
// 손님 언어 프로젝트는 손님이 실제로 받을 번역을 원문 아래에 함께 보인다(카본 설계 검토 A4). 올린 뒤 고친 컷은 표시만 하고, 보내는 것은 올린 때 모습이다.
// 대표 검수 창의 1차안 꾸러미(12-18): 손님 방에 보일 룩 보드와 가편집 소리. 승인하면 이 모습 그대로 손님 판에 실린다.
function deskReviewKit(pending,said,total){
  const board=pending.board?`<section class="desk-review-kit"><h3>룩 보드 ${pending.board.length}장</h3><ul class="desk-review-look">${pending.board.map(item=>`<li><img src="${esc(item.src)}" alt="" loading="lazy"><b>${esc(item.aspect)}</b>${item.note?`<p>${esc(item.note)}</p>`:''}${said(item.tr,'설명')}</li>`).join('')}</ul></section>`:'';
  const sound=pending.sound?`<section class="desk-review-kit"><h3>가편집 소리</h3><audio controls preload="metadata" src="${esc(pending.sound.src)}"></audio><p class="small">컷 ${pending.cuts.length}개, ${total.toFixed(1)}초에 맞춘 소리예요.</p>${pending.sound.note?`<p>${esc(pending.sound.note)}</p>`:''}${said(pending.sound.tr,'설명')}</section>`:'';
  return `${board}${sound}${pending.kitChanged?'<p class="small desk-review-warn">올린 뒤 꾸러미가 바뀌었어요. 올린 때 모습으로 보내요.</p>':''}`;
}
// 제목에 초점을 두고 연다(autofocus) — 첫 글칸(돌려보낼 때 까닭)으로 초점이 가면 휴대폰에서 창이 맨 아래부터 열리고 자판이 올라온다.
function deskReview(item){
  const pending=item.pending,unit=item.photo?'장':'컷',total=pending.cuts.reduce((sum,cut)=>sum+cut.seconds,0),lang=item.tr?trLang(item.tr):'';
  const kind=pending.kind==='images'?(item.photo?'첫 장':'장면 이미지'):'글 콘티';
  const said=(text,label='')=>text?`<p class="desk-review-tr">${label?`${esc(label)} · `:''}${esc(lang)}: ${esc(text)}</p>`:'';
  return `<span class="eyebrow ko">대표 검수 · ${item.round}판 ${esc(kind)}</span><h2 id="dialog-title" tabindex="-1" autofocus>${esc(pending.oneLine)}</h2>${said(pending.translation?.oneLine)}
    <p>${esc(pending.submittedBy||'담당')}님이 올린 판이에요. 손님 방에 보일 순서 그대로예요. ${pending.cuts.length}${unit}${item.photo?'':` · ${total.toFixed(1)}초`}.</p>
    ${pending.note?`<blockquote class="desk-review-note">${esc(pending.note)}${said(pending.translation?.note)}</blockquote>`:''}
    <ol class="desk-review-cuts">${pending.cuts.map((cut,i)=>`<li${cut.changed?' class="is-changed"':''}>${cut.src?`<img src="${esc(cut.src)}" alt="" loading="lazy">`:''}<div><b>${i+1}. ${esc(cut.title||cut.what)}</b><small>${cut.seconds}초${cut.changed?' · 올린 뒤 고쳐졌어요. 올린 때 모습으로 보내요':''}</small><p>${esc(cut.what)}</p>${cut.say?`<p>대사: ${esc(cut.say)}</p>`:''}${cut.text?`<p>화면 글자: ${esc(cut.text)}</p>`:''}${cut.tr?said(cut.tr.title,'제목')+said(cut.tr.what,'설명'):''}</div></li>`).join('')}</ol>
    ${deskReviewKit(pending,said,total)}
    <form data-form="desk-review"><input type="hidden" name="pendingId" value="${esc(pending.id)}">${field('돌려보낼 때 까닭','note','','textarea',{max:300,placeholder:'예: 2컷 하늘이 아직 어두워요.',help:'승인할 때는 비워 두세요. 돌려보내면 올린 직원에게 이 글이 가요.'})}
      <div class="button-row"><button type="submit" class="button primary" data-mutate name="decision" value="release">승인하고 보내기</button><button type="submit" class="button" data-mutate name="decision" value="return">돌려보내기</button>${btn('닫기','close-dialog')}</div></form>`;
}
// 보내기 창의 꾸러미 한 줄(12-18): 함께 올라가는 룩 보드 · 가편집 소리, 빠진 번역, 글 콘티 판에 컷 그림을 넣은 룩 보드.
function deskSendKit(item){
  const kit=item.kit;if(!kit)return '';
  const parts=[kit.look?`룩 보드 ${kit.look}장`:'',kit.sound?'가편집 소리':''].filter(Boolean);
  const line=parts.length?`<p class="desk-send-kit">${parts.join('과 ')}도 함께 ${item.review?'올려요':'보내요'}.</p>`:'<p class="desk-send-kit small">룩 보드와 가편집 소리는 없어요. 컷 구성 칸의 1차안 꾸러미에서 준비할 수 있어요.</p>';
  return `${line}${kit.trMissing?'<p class="small kit-warn">꾸러미 설명에 손님 언어 번역이 빠졌어요. 번역을 넣은 뒤 보내 주세요.</p>':''}${kit.cutInLook&&item.kind==='images'&&item.flow&&item.paid?'<p class="small">룩 보드에 컷 그림이 있어요. 글 콘티 판으로 보내기를 고르면 막혀요.</p>':''}${kit.cutInLook&&(item.kind!=='images'||item.flow&&!item.paid)?'<p class="small kit-warn">룩 보드에 컷 그림이 들어 있어 글 콘티 판으로는 보낼 수 없어요. 룩 보드에서 빼 주세요.</p>':''}`;
}
function deskSendTr(item){
  const tr=item.tr,missing=item.trMissing||[];
  // 다시 요청할 때는 앞서 올린 판의 번역을 채운다(카본 구현 검수 A3).
  const said=item.trSaid||{};
  return `${trNote(tr)}${trField(tr,'광고가 남길 한 문장','oneLineTr',{area:true,required:true,max:600,...(said.oneLine?{value:said.oneLine}:{})})}${trField(tr,'함께 보낼 말','noteTr',{area:true,max:1200,...(said.note?{value:said.note}:{})})}${missing.length?`<div class="tr-box"><p class="tr-box-head">장면 ${missing.length}칸 · 손님에게 보일 ${esc(trLang(tr))}가 아직 없거나 원문이 바뀌었어요</p>${missing.map((m,index)=>`<label class="field tr-field">${esc(m.label)} · ${esc(trLang(tr))}<small class="tr-source" lang="ko">${esc(m.source)}</small><textarea name="sceneTr${index}" data-tr-key="${esc(m.key)}" data-tr-label="${esc(m.label)}" rows="2" maxlength="${m.max}" lang="${esc(tr.locale)}" required>${esc(m.text)}</textarea></label>`).join('')}</div>`:''}`;
}
// 방향 제안 보내기(직원): 안 둘(셋째는 선택) · 모델 · 손님이 실제로 내는 값 · 받으실 날 · 수정. 그림 · 견본 파일은 보낼 때 프로젝트 자료로 먼저 올린다.
// 카탈로그 모델 없이 보내는 방향 제안의 안내(판 3 — 맞춤 인물 · 전용 인물도 모델 없이).
const NO_MODEL_NOTE={none:'사람 없이 제품만 나오는 의뢰라 모델은 보내지 않아요.',custom:'맞춤 인물을 만드는 의뢰라 카탈로그 모델은 보내지 않아요. 인물은 내부 확인의 맞춤 인물 칸에서 손님 확인을 받아요.',persona:'전용 인물이 붙은 의뢰라 카탈로그 모델은 보내지 않아요.'};
// 손님이 의뢰서에서 고른 것을 그 일을 하는 자리에 보인다(11-14). 방향 제안에는 「얼마나 과감하게」 — 두 안의 폭을 거기에 맞춘다(「조금 다르게」는 의뢰서에서 「방향 두 안 가운데 하나는 정석으로 함께 보내 드려요」라고 약속했다).
// 1차안 보내기에는 「꼭 붙일 표시」 — 의뢰서에서 「들어갈 문구와 자리를 1차안에 함께 넣어 보여 드려요」라고 약속했다.
const BOLD_GUIDE={safe:'두 안 모두 이 업종 광고가 익숙하게 쓰는 장면 안에서 잡아요.',twist:'한 안은 정석대로, 한 안은 같은 업종 광고가 잘 하지 않는 장면을 하나 넣은 안으로 잡아요. 의뢰서에서 하나는 정석으로 함께 보내 드린다고 약속했어요.',wild:'두 안 모두 말이 안 되는 설정까지 가 본 쪽으로 잡아요.'};
const boldGuide=id=>{const item=BOLD.find(b=>b.id===id);return item&&BOLD_GUIDE[id]?`<p class="desk-sum desk-guide">손님이 「${esc(item.label)}」를 골랐어요. ${BOLD_GUIDE[id]} 무엇을 고르든 제품 사실과 피할 말은 지켜요.</p>`:'';};
// 손님이 적은 글은 누구의 글인지 밝힌다(확인이 끝난 문구로 읽히지 않게). 사진 상품에는 문구가 나오는 「때」가 없다. 손님 글 뒤의 「예요/이에요」는 끝 글자의 받침에 맞춘다. 칸을 비운 의뢰도 의뢰서에 「저희가 확인해요」가 뜨니 같은 확인 줄을 띄운다 — 의뢰서 답이 없는 프로젝트(notice가 넘어오지 않음)에는 줄이 없다.
const noticeGuide=item=>{const label=noticeLabel(item.notice);
  if(label)return `<p class="desk-sum desk-guide">꼭 붙일 표시가 있는 의뢰예요(${esc(label)}).${item.noticeText?` 손님이 의뢰서에 적은 고지 문구나 심의 번호는 「${esc(item.noticeText)}」${ieyo(item.noticeText)}. 손님이 적은 그대로라 맞는 문구인지 확인이 필요해요.`:''} 의뢰서에서 들어갈 문구와 자리를 미리 넣어 보여 드리기로 했어요. ${item.photo?'사진에 문구가 들어갈 자리가 잡혀 있는지':'장면에 문구가 나오는 자리와 때가 들어 있는지'} 보고 보내요.</p>`;
  if(item.notice==='unsure')return '<p class="desk-sum desk-guide">손님이 꼭 붙일 표시가 있는 업종인지 모르겠다고 했어요. 의뢰서에서 저희가 확인하기로 했어요. 표시가 필요한 업종인지 확인한 뒤에 보내요.</p>';
  if(item.notice==='')return '<p class="desk-sum desk-guide">꼭 붙일 표시 칸이 비어 있는 의뢰예요. 의뢰서에서 비운 칸은 저희가 확인하기로 했어요. 표시가 필요한 업종인지 확인한 뒤에 보내요.</p>';
  return '';};
function deskDirectionDialog(item){
  const assets=item.assets||[],pick=(kind,name,value='')=>`<select name="${name}"><option value="">새 파일로</option>${assets.filter(asset=>asset.purpose!=='message'&&asset.mimeType?.startsWith(kind+'/')).map(asset=>`<option value="${esc(asset.id)}" ${asset.id===value?'selected':''}>${esc(asset.fileName)}</option>`).join('')}</select>`;
  const tr=item.tr,trKey=(o,part)=>o.id?`option:${o.id}:${part}`:'';
  const trFlow=o=>o.id?(o.flow||[]).map((line,index)=>`${line.at} ${tr.entries?.[`option:${o.id}:flow:${index}`]?.text||''}`.trim()).join('\n'):'';
  const trFlowStale=o=>!!o.id&&(o.flow||[]).some((line,index)=>{const entry=tr.entries?.[`option:${o.id}:flow:${index}`];return !!entry?.text&&!entry.fresh;});
  const trBox=(i,o={})=>tr?`<div class="tr-box"><p class="tr-box-head">${i+1}안 · 손님에게 보일 ${esc(trLang(tr))}</p>${trField(tr,'이름','nameTr'+i,{key:trKey(o,'name'),max:80,required:i<2})}${trField(tr,'한 문장','sentenceTr'+i,{key:trKey(o,'sentence'),max:320,required:i<2})}${trField(tr,'흐름 · 한국어와 같은 줄 수(0:00 내용)','flowTr'+i,{value:trFlow(o),stale:trFlowStale(o),area:true,max:1800,required:i<2})}${trField(tr,'왜 이 제품에 맞는지','whyTr'+i,{key:trKey(o,'why'),area:true,max:600})}${trField(tr,'견본 설명 · 견본이 있을 때','filmNoteTr'+i,{key:trKey(o,'filmNote'),max:160})}</div>`:'';
  const box=(i,o={})=>`<fieldset class="panel-card desk-option"><legend>${i+1}안${i===2?' · 선택':''}</legend>${field('이름','name'+i,o.name||'','text',{required:i<2,max:40,placeholder:'예) 아니, 잠깐'})}${field('한 문장','sentence'+i,o.sentence||'','text',{required:i<2,max:160})}${field('흐름 · 한 줄에 하나(0:00 내용)','flow'+i,(o.flow||[]).map(line=>`${line.at} ${line.text}`).join('\n'),'textarea',{required:i<2,max:900,placeholder:'0:00 경기가 끝나고 친구 폰 앞'})}${field('왜 이 제품에 맞는지','why'+i,o.why||'','textarea',{max:300})}<label class="field">장면 그림(PNG · JPEG)<input type="file" name="image${i}" accept="image/png,image/jpeg"></label><label class="field">또는 이미 올린 그림${pick('image','asset'+i,o.assetId)}</label><label class="field">움직임 견본 · 선택(MP4 · WebM)<input type="file" name="film${i}" accept="video/mp4,video/webm"></label><label class="field">또는 이미 올린 영상${pick('video','filmAsset'+i,o.filmAssetId)}</label>${field('견본 설명 · 선택','filmNote'+i,o.filmNote||'','text',{max:80,placeholder:'말을 바꾸다 캔을 뺏기기까지 · 12초'})}${trBox(i,o)}${field('비슷한 작품 id · 선택','workId'+i,o.workId||'','text',{max:40,placeholder:'jamkkan',attrs:'list="pulse-work-ids"'})}${i===0?WORK_IDS():''}<label class="field"><span><input type="radio" name="recommended" value="${i}" ${o.recommended||(!item.options&&i===0)?'checked':''}> 저희 추천</span></label></fieldset>`;
  return `<span class="eyebrow ko">${item.round>1?'두 번째 방향':'방향 제안'}</span><h2 id="dialog-title">${item.round>1?'새 방향을 보낼까요?':'고객에게 방향 두 안을 보낼까요?'}</h2>${item.prior?`<p>앞 회차 「${esc(item.prior.names.join(' · '))}」 — 손님 말: ${esc(item.prior.answer||'')}</p>`:''}<p>안 이름 · 한 문장 · 흐름 · 그림이 그대로 손님에게 보여요. 값은 손님이 결제하실 곳에서 실제로 내는 값으로 적어 주세요.</p>${boldGuide(item.bold)}${trNote(tr)}<div class="button-row"><button type="button" class="button soft small-button" data-action="desk-direction-autofill">의뢰서 기반 방향 2안 자동 채우기</button></div><form data-form="desk-direction">${field('한 줄 안내 · 선택','lead',item.lead||'','text',{max:200,placeholder:'요청하신 내용은 그대로 두고, 무엇으로 기억에 남길지만 두 방향으로 나눴어요.'})}${trField(tr,'한 줄 안내','leadTr',{key:item.lead&&item.round?`direction:${item.round}:lead`:'',max:400})}${[0,1,2].map(i=>box(i,item.options?.[i])).join('')}${item.noModel?`<p>${esc(NO_MODEL_NOTE[item.noModelKind]||NO_MODEL_NOTE.none)}</p>`:`<label class="field">모델<select name="modelId" required>${(item.models||[]).map(model=>`<option value="${esc(model.id)}" ${item.modelId===model.id?'selected':''}>${esc(model.name)} · ${esc(MODEL_LINES[model.id]?.line||model.description)}</option>`).join('')}</select></label>`}${field('값(원) · 손님이 실제로 내는 값','price',String(item.price||''),'number',{required:true,placeholder:item.packagePrice?'패키지 참고가 '+item.packagePrice.toLocaleString('ko-KR')+'원':'실제 금액 입력',attrs:'min="10000" max="100000000" step="1"'})}${item.undated||item.seat&&item.seatUndated?field('받으실 날 · 비워 두면 「결제한 날부터 며칠」로 보내요','dueDate',item.dueDate||'','date',{}):field('받으실 날','dueDate',item.dueDate||'','date',{required:true})}${item.seat?`<p class="form-note desk-seat-warn" role="note">${esc(item.seat)}</p>`:''}${field('수정 횟수','revisions',String(item.revisions??2),'number',{required:true,attrs:'min="0" max="9" step="1"'})}<div class="button-row">${submit('고객에게 보내기')}${btn('닫기','close-dialog')}</div></form>`;
}
// i18n-skip-end
// 대화상자: 손님 길(설치 · 수령 확인 · 시안 승인 · 모델 바꾸기 · 떠나기 · 확인)은 옮기고, 옛 탭 · 직원 대화상자는 한국어 그대로.
// 다른 모듈이 만들어 넘기는 글(설치 안내 guide, 확인 창의 제목 · 본문 · 단추)은 그리는 자리에서 t()로 감싼다 — 넘기는 쪽이 k()로 표시만 해도, 이미 옮겨 넘겨도 결과가 같다.
// i18n-skip-start
// 소식 쓰기 창의 미리 보기(조각 B2 · 11-21): 쓴 글과 고른 그림이 손님 방 첫 화면에 걸릴 모습. 글과 그림은 app.mjs progressPreview가 창 안에서 채운다(손님 자료와 섞이지 않게 이 창의 값만 쓴다).
const progressPreviewBox=item=>`<aside class="desk-preview" data-progress-preview aria-label="손님 방에 걸릴 모습"><p class="desk-preview-h">손님 방에 걸릴 모습</p><div class="desk-preview-room"><div class="desk-preview-say"><p class="desk-preview-turn"><i aria-hidden="true"></i>저희 차례</p><blockquote data-preview-text></blockquote><p><b>${esc(item.owner||'PULSE 담당자')}</b> · 올린 시각</p></div><div class="desk-preview-shelf" data-preview-shelf data-count="0"></div><p class="desk-preview-none" data-preview-none>그림을 붙이면 선반에 인화지로 서요.</p><p class="desk-preview-cap">작업 중인 화면이에요. 완성본이 아니에요</p></div>${item.tr?`<p class="desk-at" data-preview-tr>${esc(trLang(item.tr))} 프로젝트예요. 번역 칸에 글을 적으면 미리 보기도 그 글로 바뀌어요. 「저희 차례」 같은 화면 글은 손님에게 ${esc(trLang(item.tr))}로 보여요.</p>`:''}<p class="desk-at">저희 차례일 때 방 첫 화면에 이렇게 보여요. 글은 네 줄까지 보이고 전문은 「담당자와 나눈 말」에 있어요. 손님 차례에는 「담당자와 나눈 말」에만 보여요.</p></aside>`;
// i18n-skip-end
// 결제 안내 창의 한 줄(12-25 검수): 적는 동안 손님이 무엇을 복사하게 되는지 그대로 보여 준다. 틀린 번호로 받는 돈은 되돌리기 어려워, 보내기 전에 사람이 눈으로 한 번 본다. 영어로 보는 손님의 방은 영어 안내까지 견준다.
// card는 「카드 결제 주소」 칸의 값: 계좌를 적지 않고 카드로만 받는 안내면 나무라지 않는다(전화번호나 날짜가 있어도).
export function payReadNote(guide,english=null,card=''){ // i18n-skip
  const read=text=>payAccount(payGuideParts(text).text),own=read(guide),other=english===null?own:read(english); // i18n-skip
  if(own&&other)return own.replace(/-/g,'')===other.replace(/-/g,'')?{ok:true,number:other,text:'손님이 복사할 번호'}:{ok:false,text:'한국어 안내와 영어 안내의 계좌번호가 달라요. 같은 번호로 맞춰 주세요.'}; // i18n-skip
  if(!own&&!other&&payCardUrl(card)&&![guide,english].some(payTriesAccount))return {ok:null,text:'카드로만 받는 안내예요. 손님 방에는 「카드로 결제하기」 단추가 보여요.'}; // i18n-skip
  if(!/\d/.test(`${guide||''}${english||''}`))return {ok:null,text:'「받는 계좌: 은행 번호 예금주」처럼 한 줄로 적으면 손님이 번호를 눌러 바로 복사해요.'}; // i18n-skip
  return {ok:false,text:`${own?'영어 ':english!==null&&other?'한국어 ':''}안내에서 계좌번호를 하나로 찾지 못했어요. 이대로 보내면 손님 방에 번호 복사와 「입금했어요」 단추가 없어요. 「받는 계좌: 은행 번호 예금주」처럼 한 줄에 번호 하나만 적어 주세요.`}; // i18n-skip
}
export const payReadLine=note=>`${esc(note.text)}${note.number?` <b>${esc(note.number)}</b>`:''}`;
export function dialogContent(type,item={}){
  if(type==='install'){const guide=item.guide;return `<span class="eyebrow ko">${esc(t('앱과 알림'))}</span><h2 id="dialog-title">${esc(t(guide.title))}</h2>${item.installed?`<p class="install-success">${esc(t('설치했어요. 홈 화면의 PULSE를 열어 기기 알림을 켜 주세요.'))}</p>`:''}<p>${prose(t(guide.summary))}</p><ol class="install-steps">${guide.steps.map(step=>`<li><span>${prose(t(step))}</span></li>`).join('')}</ol><div class="install-notes">${guide.notes.map(note=>`<p class="small">${prose(t(note))}</p>`).join('')}</div><div class="button-row">${guide.canPrompt?btn(t('이 기기에 설치'),'install-now','','primary'):''}${guide.openNotifications?btn(t('기기 알림 설정'),'install-notifications','','primary'):''}${btn(t('닫기'),'close-dialog')}</div>`;}
  // 받았다고 알리는 창(12-25): 선물까지 연 뒤의 마지막 한 번이라 체크 칸 없이 단추 하나로 끝낸다. 눌러도 파일은 그대로 다시 받는다.
  // 사용 안내는 파일 칸과 「나눈 말」에, 작품 소개를 묻는 자리는 받은 뒤 방의 카드에 있어 여기서는 되풀이하지 않는다.
  // 파일 목록도 폼 안에 둔다. 밖에 두면 이름이 긴 사진 다섯 장에서 단추 줄이 창 아래로 밀려 나간다(12-26 검수).
  if(type==='delivery-confirm')return `<h2 id="dialog-title">${esc(t('완성본을 잘 받으셨나요?'))}</h2><form data-form="confirm-delivery" data-id="${esc(item.deliveryKey)}" data-revision="${esc(item.revision)}"><input type="hidden" name="confirmed" value="yes"><ul class="receipt-files">${item.files.map(file=>`<li>${esc(file.label)}</li>`).join('')}</ul><p class="small">${esc(t('누른 뒤에도 보관 기간 안에는 파일을 다시 받고, 담당자에게 물어볼 수 있어요.'))}</p><div class="button-row">${btn(t('다시 살펴보기'),'close-dialog')}${submit(t('네, 잘 받았어요'))}</div></form>`;
  if(type==='delivery-review'){const r=item.review||null,consent=['private','anonymous','named'].includes(r?.consent)?r.consent:'private',named=consent==='named',area=(label,name,max,value,required=false)=>`<label class="field">${esc(label)}<textarea name="${name}" rows="3" maxlength="${max}" ${required?'required':''}>${esc(value||'')}</textarea></label>`;
    // 이전 납품 후기(v2-r3 GA8): 새 최종본이 오면 비공개로 바뀐 이전 후기를 골라 고친다. 지금 고치는 대상(item.deliveryKey)이 지금 묶음(item.currentKey)이 아니면 안내와 돌아가기 단추를 둔다.
    const earlier=Array.isArray(item.earlierReviews)?item.earlierReviews:[],editingEarlier=!!item.deliveryKey&&item.deliveryKey!==item.currentKey;
    const consentNow=value=>value==='named'?t('브랜드 이름으로 공개 동의 중이에요'):value==='anonymous'?t('업종과 익명으로 공개 동의 중이에요'):t('지금은 비공개예요');
    const target=key=>`data-action="review-target" data-review-target="${esc(key)}"`;
    const editingNote=editingEarlier?`<p class="small sx-review-editing"><b>${esc(t('이전 납품 후기를 고치는 중이에요'))}</b>${item.canReviewCurrent&&item.currentKey?` <button type="button" class="sx-quiet" ${target(item.currentKey)}>${esc(t('현재 납품 후기로 돌아가기'))}</button>`:''}</p>`:'';
    const earlierBox=earlier.length?`<div class="sx-review-earlier"><p class="small">${esc(t('새 완성본이 올라오면 바로 직전 납품 후기는 저절로 비공개로 바뀌어요. 그렇게 비공개로 바뀐 뒤 여기서 다시 공개 동의하신 후기는 다음 완성본이 올라와도 유지되며, 언제든 직접 바꿀 수 있어요.'))}</p><ul>${earlier.map(entry=>`<li${entry.deliveryKey===item.deliveryKey?' aria-current="true"':''}><span><b>${esc(t('이전 납품 후기'))}</b> ${esc(consentNow(entry.consent))}${entry.updatedAt?` <time datetime="${esc(entry.updatedAt)}">${esc(stamp(entry.updatedAt))}</time>`:''}</span>${entry.deliveryKey===item.deliveryKey?'':` <button type="button" class="sx-quiet" ${target(entry.deliveryKey)}>${esc(t('이 후기 수정'))}</button>`}</li>`).join('')}</ul></div>`:'';
    // 받으신 뒤 저절로 이어 뜬 때는 제목에 초점을 둔다: 글칸으로 가면 쓰겠다고 하기도 전에 휴대폰 자판이 올라온다. 손님이 직접 여신 때는 바로 쓰시게 글칸으로 간다.
    return `<h2 id="dialog-title"${item.justConfirmed?' tabindex="-1" autofocus':''}>${esc(r?t('남긴 후기를 고칠까요?'):t('이번 작업은 어떠셨나요?'))}</h2><p class="small">${esc(t('한 칸만 적어 주셔도 충분해요. 남겨 주신 이야기는 다음 작업을 다듬는 데 써요.'))}</p>${editingNote}<form class="sx-review-form" data-form="delivery-review" data-id="${esc(item.deliveryKey)}" data-review-stamp="${esc(r?.stamp||r?.updatedAt||'')}">${area(t('진행하면서 가장 도움이 됐던 점'),'helpfulPoint',1000,r?.helpfulPoint,true)}<details class="sx-say-more sx-review-more"${r?.beforeWorry||r?.changeAfter?' open':''}><summary>${esc(t('더 적고 싶은 이야기'))}</summary>${area(t('처음 맡기실 때 가장 신경 쓰였던 점 (선택)'),'beforeWorry',600,r?.beforeWorry)}${area(t('결과물을 받거나 써 보신 뒤 달라진 점 (선택)'),'changeAfter',600,r?.changeAfter)}</details><fieldset class="field sx-review-consent"><legend>${esc(t('이 후기를 어디까지 소개해도 될까요?'))}</legend>${[['private',t('공개하지 말고 참고만 해 주세요')],['anonymous',t('이름 없이 업종만 밝혀 소개에 써도 돼요')],['named',t('브랜드 이름으로 소개에 써도 돼요')]].map(([value,label])=>`<label class="sx-review-choice" data-touch><input type="radio" name="consent" value="${value}" ${value===consent?'checked':''}><span>${esc(label)}</span></label>`).join('')}</fieldset><label class="field sx-review-name" data-review-display-name ${named?'':'hidden'}>${esc(t('공개할 브랜드 이름'))}<input name="displayName" type="text" maxlength="80" value="${esc(named?r.displayName||'':'')}" ${named?'required':''}></label>${earlierBox}<div class="button-row">${btn(item.justConfirmed?t('나중에 할게요'):t('닫기'),'close-dialog')}${submit(r?t('후기 저장하기'):t('후기 남기기'))}</div></form>`;}
  // 소식 받을 메일(12-25): 번호만 적은 손님이 나중에 적거나, 잘못 적은 주소를 스스로 고친다.
  if(type==='mail')return `<h2 id="dialog-title">${esc(item.mail?t('소식 받는 메일을 바꿀까요?'):t('진행 알림을 메일로 받을까요?'))}</h2><p>${esc(item.mail?t('지금은 {mail} 주소로 알려 드리고 있어요.',{mail:item.mail}):t('확인할 것이 도착할 때마다 메일로 알림이 가고, 어느 기기에서든 이 방을 다시 열 수 있어요.'))}</p><form data-form="room-mail">${field(t('메일 주소'),'email','','email',{required:true,max:254,autocomplete:'email'})}<div class="button-row">${btn(t('닫기'),'close-dialog')}${submit(t('저장'))}</div></form>`;
  // 댓글과 메시지 답변(12-25): 물음마다 답 한 칸, 누르면 그 답이 복사된다(계좌 안내의 줄과 같은 손짓). 의뢰서에 없던 것은 「확인하고 …」로 적혀 있으니 바꿔 쓰시라고 한 번만 말한다.
  if(type==='replies')return `<h2 id="dialog-title">${esc(t('댓글과 메시지 답변'))}</h2>${item.ask?`<p>${esc(t('의뢰서에 없던 가격이나 배송 날짜는 「확인하고 바로 알려 드릴게요」로 적어 두었으니, 아시는 내용으로 바꿔 쓰세요.'))}</p>`:''}<ol class="sx-replies">${item.rows.map(row=>`<li><button type="button" class="sx-reply" data-action="reply-copy" data-copy="${esc(row.answer)}"><span data-copy-name>${esc(row.ask)}</span><em data-label>${esc(t('복사'))}</em><b>${esc(row.answer)}</b></button></li>`).join('')}</ol><p class="sr" data-copy-say aria-live="polite"></p><div class="button-row">${btn(t('닫기'),'close-dialog')}<button type="button" class="button primary" data-action="reply-copy" data-copy="${esc(replyText(item.rows))}"><span data-label>${esc(t('모두 복사하기'))}</span></button></div>`;
  // 「다른 브라우저로 열기」를 눌렀는데 브라우저가 열리지 않은 앱: 링크를 복사해 직접 여신다(app.mjs goOutside).
  if(type==='outside')return `<h2 id="dialog-title">${esc(t('브라우저가 열리지 않았나요?'))}</h2><p>${esc(t('링크를 복사해 Safari나 Chrome 주소창에 붙여 넣어 주세요. 지금 보던 방이 그대로 열려요.'))}</p><p class="sr" data-copy-say aria-live="polite"></p><div class="button-row">${btn(t('닫기'),'close-dialog')}<button type="button" class="button primary" data-action="reply-copy" data-copy="${esc(item.url)}"><span data-label>${esc(t('링크 복사하기'))}</span></button></div>`;
  if(type==='strategy-confirm')return strategyConfirmDialog(item);
  // 옛 탭 대화상자(그림 크게 보기 · 참고자료 · 콘셉트 고르기 · 장면 의견 · 의견 남기기) — 의뢰 흐름 손님 화면에는 이 단추가 없다.
  // i18n-skip-start
  // 사진 상품의 사진 창(zoomLabel): 사진이 누르면 키워 보는 단추다(app.mjs photo-zoom). 다른 그림 창은 그림 그대로다.
  if(type==='image'){const picture=`<img src="${esc(item.src)}" alt="${esc(item.label)}" referrerpolicy="${new URL(item.src,location.origin).origin!==location.origin?'origin':'no-referrer'}">`;return `<button class="dialog-close" type="button" data-action="close-dialog" aria-label="${esc(item.closeLabel||'이미지 닫기')}">×</button>${item.zoomLabel?`<div class="dialog-photo-view"><button type="button" class="dialog-photo" data-action="photo-zoom" aria-pressed="false" aria-label="${esc(item.zoomLabel)}">${picture}</button></div>`:picture}<h2 id="dialog-title">${esc(item.label)}</h2>`;}
  if(type==='reference')return `<span class="eyebrow ko">참고자료</span><h2 id="dialog-title">${esc(item.label)}</h2><form data-form="reference-opinion" data-id="${esc(item.id)}"><label class="field">이 자료는 어떤 쪽인가요?<select name="preference"><option value="like" ${item.preference==='like'?'selected':''}>이런 느낌이 좋아요</option><option value="avoid" ${item.preference==='avoid'?'selected':''}>이런 느낌은 피하고 싶어요</option><option value="neutral" ${item.preference==='neutral'?'selected':''}>참고만 해 주세요</option></select></label>${field('어떤 부분인가요?','reason',item.reason||'','textarea')}<div class="button-row">${btn('닫기','close-dialog')}${submit('저장')}</div></form>`;
  if(type==='choose')return `<span class="eyebrow ko">콘셉트 선택</span><h2 id="dialog-title">이 콘셉트로 만들까요?</h2><div class="version-name">${esc(item.title)}</div><form data-form="select-concept" data-id="${esc(item.id)}" data-revision="${esc(item.revision)}">${field('마음에 드는 점이나 바꾸고 싶은 점','text','','textarea',{placeholder:'적어 주시면 장면을 짤 때 반영해요.'})}<div class="button-row">${btn('다시 비교하기','close-dialog')}${submit('이 콘셉트 고르기')}</div></form>`;
  if(type==='scene')return `<span class="eyebrow ko">장면 의견</span><h2 id="dialog-title">${esc(item.title)}</h2><form data-form="review-scene" data-id="${esc(item.id)}" data-revision="${esc(item.revision)}"><label class="field">의견 종류<select name="status"><option value="changes">바꾸고 싶은 부분이 있어요</option><option value="comment">참고만 해 주세요</option></select></label>${field('어떤 부분인가요?','text','','textarea',{required:true,placeholder:'바뀌면 좋을 부분과 이유를 알려 주세요.'})}<div class="button-row">${btn('닫기','close-dialog')}${submit('의견 보내기')}</div></form>`;
  if(type==='comment')return `<span class="eyebrow ko">의견 남기기</span><h2 id="dialog-title">${esc(item.title)}</h2><form data-form="comment" data-id="${esc(item.id)}" data-target="${esc(item.type)}" data-revision="${esc(item.revision)}">${field('남길 의견','text','','textarea',{required:true,placeholder:'좋은 점이나 바꾸고 싶은 점을 적어 주세요.'})}<div class="button-row">${btn('닫기','close-dialog')}${submit('의견 보내기')}</div></form>`;
  // i18n-skip-end
  if(type==='approve')return `<span class="eyebrow ko">${esc(t('시안 확정'))}</span><h2 id="dialog-title">${esc(t('이 시안을 확정할까요?'))}</h2><div class="version-name">${esc(item.label)}</div><p>${esc(item.photo?t('이 시안의 내용과 표현을 확인했고, 이 시안대로 완성본을 만드는 데 동의합니다.',null,'photo'):t('이 시안의 내용과 표현을 확인했고, 이 시안대로 완성본을 만드는 데 동의합니다.'))}</p><p class="small">${esc(t('확정한 시안과 시각은 기록에 남아요.'))}</p><div class="button-row">${btn(t('다시 살펴보기'),'close-dialog')}</div>${decideSlide({label:t('밀어서 확정하기'),tap:t('눌러서 확정할게요'),attrs:`data-action="approve-confirm" data-id="${esc(item.id)}" data-revision="${esc(item.revision)}" data-mutate`})}`;
  if(type==='recast'){/* 12-15: 아이돌 8명 · 솔로 2명 + 오리지널 캐릭터 6종(16종)만 — 예전 일반 모델과 퇴역한 여섯 명은 내놓지 않는다. */const cast=ACTIVE_ROSTER_MODELS.map(model=>`<label class="cast cast-pick"><input type="radio" class="sr" name="modelId" value="${esc(model.id)}"><img src="${esc(model.image)}" alt="" loading="lazy" width="300" height="400"><span class="cast-name"><b>${esc(t(model.name,null,'model'))}</b><small>${esc(t(MODEL_LINES[model.id]?.line||model.description))}</small></span></label>`).join('');return `<span class="eyebrow ko">${esc(t('모델 바꾸기'))}</span><h2 id="dialog-title">${esc(t('어떤 모델이 좋을까요?'))}</h2><form data-form="recast"><div class="casts">${cast}</div>${field(t('딱 맞는 모델이 없으면 말로 알려 주세요'),'note','','textarea',{max:300,placeholder:t('예) 조금 더 어린 느낌이면 좋겠어요')})}<div class="button-row">${submit(t('담당자에게 전하기'))}${btn(t('닫기'),'close-dialog')}</div></form>`;}
  // 직원 대화상자(desk-*) — 한국어 그대로.
  // i18n-skip-start
  if(type==='desk-ask')return `<span class="eyebrow ko">빠진 것 다시 묻기</span><h2 id="dialog-title">고객에게 무엇을 물을까요?</h2><p class="small">한 줄에 하나씩 적어 주세요. 「 — 」 뒤에는 왜 필요한지 적으면 고객에게 함께 보여요.</p><form data-form="desk-ask">${field('물을 것','items',item.suggested||'','textarea',{required:true,max:4000})}${item.tr?`${trNote(item.tr)}${trField(item.tr,'물을 것 · 한국어와 같은 순서로 한 줄에 하나(「 — 」 뒤에 이유)','itemsTr',{area:true,required:true,max:8000})}`:''}<div class="button-row">${submit('고객에게 묻기')}${btn('닫기','close-dialog')}</div></form>`;
  if(type==='desk-propose'){const fit=model=>Number(MODEL_LINES[model.id]?.fits?.includes(item.kind)||0),active=[...ACTIVE_ROSTER_MODELS].sort((a,b)=>fit(b)-fit(a)),models=[...active,...rosterWith(item.modelId).filter(model=>!active.includes(model))];return `<span class="eyebrow ko">모델 제안</span><h2 id="dialog-title">이 의뢰에 어떤 모델을 제안할까요?</h2><form data-form="desk-propose"><label class="field">모델<select name="modelId" required>${models.map(model=>`<option value="${esc(model.id)}" ${item.modelId===model.id?'selected':''}>${esc(model.name)} · ${esc(MODEL_LINES[model.id]?.line||model.description)}${MODEL_LINES[model.id]?.fits?.includes(item.kind)?' · 이 업종에 맞음':''}</option>`).join('')}</select></label>${field('왜 이 모델인지 · 선택','note','','textarea',{max:300,placeholder:'고객에게 그대로 보여요.'})}${trNote(item.tr)}${trField(item.tr,'왜 이 모델인지','noteTr',{area:true,max:600})}<div class="button-row">${submit('고객에게 제안하기')}${btn('닫기','close-dialog')}</div></form>`;}
  if(type==='desk-direction')return deskDirectionDialog(item);
  if(type==='desk-settle')return `<span class="eyebrow ko">방향 정리</span><h2 id="dialog-title">손님과 정한 안으로 정리할까요?</h2><p>두 번째 제안도 아니라고 하셨어요. 직접 이야기해 정한 안과 그 내용을 적으면 글 콘티를 보낼 수 있어요.</p><form data-form="desk-settle"><label class="field">정한 안<select name="optionId" required>${(item.options||[]).map(option=>`<option value="${esc(option.id)}">${esc(option.name)}</option>`).join('')}</select></label>${field('손님과 정한 내용','note','','textarea',{required:true,max:300,placeholder:'예) 「톡」으로 가되 끝 도망 장면은 빼기로 했어요.'})}<div class="button-row">${submit('정리하기')}${btn('닫기','close-dialog')}</div></form>`;
  // 결제 · 크몽(판 4, 직원 화면 — 한국어만).
  // 결제 안내(12-03 결제 카드): 이 서버가 결제 안내를 결제 상태의 칸으로 받으면(item.guided) 안내 글을 이 창에서 쓰고, 손님 방 결제 카드가 금액과 함께 그린다.
  // 다시 보내면(item.guide — 열린 요청의 안내) 고친 안내로 바뀌고 결제 요청한 날은 처음 그대로다. 옛 서버면 앞 판 창 그대로(「나눈 말」에 남긴 뒤 금액만 적어 누른다).
  if(type==='desk-pay-request'){const again=typeof item.guide==='string';const said=payGuideParts(item.guide);const initialGuide=again?said.text:(item.defaultGuide?`받는 계좌: ${item.defaultGuide}`:'받는 계좌: ');return item.guided?`<span class="eyebrow ko">결제</span><h2 id="dialog-title">${again?'결제 안내 고치기':'결제 안내 보내기'}</h2><p>${again?'고친 안내가 손님 방 결제 안내에 바로 보이고, 손님에게 「결제해 주세요」 알림이 다시 가요. 결제 요청한 날은 처음 보낸 날 그대로예요.':'아래 안내가 금액과 함께 손님 방 결제 안내에 보이고, 손님에게 「결제해 주세요」 알림과 메일이 가요. 메일에는 받는 계좌를 적지 않아요.'}</p>${item.seatWarn?`<p class="form-note desk-seat-warn" role="note">${esc(item.seatWarn)}</p>`:''}<form data-form="desk-pay-request">${item.seatWarn?'<input type="hidden" name="overSeat" value="1">':''}${field('결제할 금액(원)','amount',String(item.amount||''),'text',{required:true,max:12,attrs:'inputmode="numeric"'})}${field('손님 방에 보일 결제 안내','guide',initialGuide,'textarea',{required:true,max:1500,help:'금액과 접수 번호는 손님 방에 따로 보여요. 은행, 계좌 번호, 예금주를 적어 주세요.'})}${item.tr?trNote(item.tr)+trField(item.tr,'손님 방에 보일 결제 안내','guideTr',{key:'payment:guide',value:payGuideParts(item.tr.entries?.['payment:guide']?.text).text,area:true,required:true,max:3000}):''}<p class="form-note desk-pay-read" data-pay-read role="status"${(note=>`${note.ok===null?'':` data-ok="${note.ok}"`}>${payReadLine(note)}`)(payReadNote(initialGuide,item.tr?payGuideParts(item.tr.entries?.['payment:guide']?.text).text:null,said.card))}</p>${field('카드 결제 주소 · 선택','cardUrl',said.card,'text',{max:600,placeholder:'https://',attrs:'inputmode="url" autocomplete="off"',help:'결제 서비스에서 만든 이 손님의 결제 주소를 넣으면 손님 방에 「카드로 결제하기」 단추가 함께 보여요. 비워 두면 계좌만 보여요.'})}<div class="button-row">${submit(again?'고친 안내 보냄':'결제 안내 보냄')}${btn('닫기','close-dialog')}</div></form>`:`<span class="eyebrow ko">결제</span><h2 id="dialog-title">결제 안내를 남겼나요?</h2><p>손님 방 「나눈 말」에 결제할 금액과 받을 계좌를 남기고, 입금 메모에 접수 번호(${esc(item.number||'')})를 적어 달라고 한 뒤 눌러 주세요. 손님에게 「결제해 주세요」 알림과 메일이 가요.</p>${item.seatWarn?`<p class="form-note desk-seat-warn" role="note">${esc(item.seatWarn)}</p>`:''}<form data-form="desk-pay-request">${item.seatWarn?'<input type="hidden" name="overSeat" value="1">':''}${field('보낸 값(원)','amount',String(item.amount||''),'text',{required:true,max:12,attrs:'inputmode="numeric"'})}<div class="button-row">${submit('결제 안내 보냄')}${btn('닫기','close-dialog')}</div></form>`;} // i18n-skip
  // 운영판 칸(item.ledger)이 있으면 받은 곳을 크몽 · 직접 중에 고르므로 머리 · 안내 · 번호 칸도 크몽만 말하지 않는다.
  // 크몽 선결제(12-07): 의뢰서 확인 전에도 크몽 주문 번호로 결제를 확인한다 — 손님 방에 결제 안내 · 결제 메일이 다시 뜨지 않게.
  if(type==='desk-kmong-prepaid')return `<span class="eyebrow ko">크몽 선결제</span><h2 id="dialog-title">크몽에서 먼저 결제한 주문인가요?</h2><p>크몽 주문 관리에서 결제가 끝난 것을 본 뒤 눌러 주세요. 손님 방에는 「크몽 결제 확인됨」만 보이고, 글 콘티를 승인해도 결제 안내가 다시 뜨지 않아요.</p><form data-form="desk-kmong-prepaid">${field('크몽 주문 번호','kmongOrderNo','','text',{max:40,required:true,help:'숫자 · 영문 · 하이픈 4~40자'})}<label class="field">구매 구성(패키지)${item.needPackage?`<select name="package" required><option value="">구매한 구성을 골라 주세요</option>`:`<select name="package"><option value="">현재 의뢰서 구성 유지</option>`}${['s15','s30','s60','corp','photo'].map(id=>`<option value="${id}">${id}</option>`).join('')}</select><small>크몽에서 실제로 산 구성이에요. 손님이 아직 구성을 고르지 않았으면 이 구성으로 잠그고 납품일을 세요.</small></label>${field('결제 금액 · 원 · 선택','amount','','text',{max:12,help:'크몽에서 손님이 낸 금액. 비워 두면 금액 없이 적어요.'})}${field('결제한 날 · 선택','paidOn','','date',{help:'비워 두면 오늘로 적어요. 결제일과 필수 자료 확인일 중 늦은 날부터 패키지 기간을 세요.'})}${field('받으실 날 · 선택','dueDate','','date',{help:'비워 두면 자동으로 세요. 기본 납품일이 이미 지난 지난 결제만 손님과 정한 날을 적어 주세요.'})}<div class="button-row">${submit('크몽 선결제 확인')}${btn('닫기','close-dialog')}</div></form>`; // i18n-skip
  if(type==='desk-pay-confirm'){const where=item.ledger?'계좌나 카드, 크몽으로':'계좌로';return `<span class="eyebrow ko">결제</span><h2 id="dialog-title">결제를 확인했나요?</h2><p>${item.photo?`${where} 결제가 들어온 것을 본 뒤 눌러 주세요. 시안을 보낼 수 있게 되고(첫 장을 이미 승인받았으면 이때 제작이 시작돼요), 받으실 날은 결제한 날부터 다시 세요.`:`${where} 결제가 들어온 것을 본 뒤 눌러 주세요. 장면 이미지 판을 보낼 수 있게 되고, 받으실 날은 결제한 날부터 다시 세요.`}</p>${item.seatWarn?`<p class="form-note desk-seat-warn" role="note">${esc(item.seatWarn)}</p>`:''}<form data-form="desk-pay-confirm">${field(item.ledger?'입금 메모 · 크몽 주문 번호 · 선택':'입금 메모 · 선택','ref','','text',{max:40})}${item.guided?field('입금한 날','paidOn',item.paidOn||'','date',{attrs:item.paidOn?`max="${esc(item.paidOn)}"`:'',help:'비워 두면 오늘로 적어요.'})+field(item.payDays?'받으실 날 · 선택':'받으실 날','dueDate',item.dueDate||'','date',{help:item.payDays?`비워 두면 입금한 날부터 ${item.payDays}일 뒤로 정해져요.`:''}):field('받으실 날','dueDate',item.dueDate||'','date',{})}${item.ledger?payLedgerFields(item):''}<div class="button-row">${submit('결제 확인')}${btn('닫기','close-dialog')}</div></form>`;} // i18n-skip
  // 작업 소식(운영 조각 4, 직원 화면 — 한국어만): 초안 쓰기 · 고치기. 붙인 그림은 체크를 풀면 빠지고, 이 소식에만 올린 그림은 서버가 정리한다.
  if(type==='desk-bonus'){const b=item.bonus||{},plan=b.plan||{},reelLabel=plan.main?'짧은 판 · 본편 첫 3초를 바꾼 한 편(MP4)':plan.seconds?`짧은 판 · 첫 3초를 바꾼 ${plan.seconds}초(MP4 · 세로)`:'짧은 판 · 넣을 때만(MP4)',thumbLabel=plan.feed?'피드 사진 · 4:5로 잘라 둔 세 장(PNG · JPG)':'썸네일 · 세 장(PNG · JPG)';return `<span class="eyebrow ko">보너스 꾸러미</span><h2 id="dialog-title">보너스 꾸러미를 채워요</h2><p>초안으로 저장해요. 손님에게는 「손님에게 올리기」를 눌러야 보여요. 짧은 판의 길이와 비율은 서버가 재지 않으니 올리기 전에 직접 확인해 주세요. 꾸러미 파일은 프로젝트에 12개까지(지금 ${Number(b.used)||0}개).</p><form data-form="desk-bonus" class="desk-bonus-form">${plan.reel?`<fieldset class="field desk-bonus-slot"><legend>${esc(reelLabel)}</legend>${b.reel?`<label><input type="checkbox" name="keepReel" value="${esc(b.reel.id)}" checked> 지금 파일 ${esc(b.reel.name)}</label>`:''}<input type="file" name="reel" accept="video/mp4" aria-label="짧은 판 파일"></fieldset>`:''}<fieldset class="field desk-bonus-slot"><legend>${esc(thumbLabel)}</legend>${(b.thumbnails||[]).map((m,i)=>`<label><input type="checkbox" name="keepThumb" value="${esc(m.id)}" checked> <img src="${esc(m.src)}" alt="지금 그림 ${i+1}" width="72" height="54"></label>`).join('')}<input type="file" name="thumbs" accept="image/png,image/jpeg" multiple aria-label="${plan.feed?'피드 사진 파일':'썸네일 파일'}"></fieldset>${[0,1,2].map(i=>field(`캡션 ${i+1}`,`caption${i}`,(b.captions||[])[i]||'','textarea',{max:400,placeholder:i===0?'예) 한 캔에 맛이 다섯 번 바뀐다는 거, 직접 마셔 보면 알아요.':''})).join('')}${field('해시태그','hashtags',b.hashtags||'','text',{max:200,placeholder:'예) #오미자 #스파클링 #운동끝'})}${plan.replies?field(`손님 물음 답변 · 넣을 때만, ${plan.replies}개까지. 물음 한 줄, 그 아래 답을 적고 빈 줄로 나눠요`,'replies',replyText(b.replies||[]),'textarea',{max:5600,placeholder:'예) 이거 얼마예요?\n가격은 확인하고 바로 알려 드릴게요.'}):''}${b.old?`<label class="desk-bonus-fits"><input type="checkbox" name="fitsNow" value="${esc(b.approved||'')}"> 앞 시안으로 만든 꾸러미예요. 지금 확정한 시안에도 맞는 것을 확인했어요</label>`:''}<div class="button-row">${submit('초안 저장')}${btn('닫기','close-dialog')}</div></form>`;} // i18n-skip
  if(type==='desk-progress'){const stages=[['','단계 없이'],['check','확인'],['draft','1차안'],['make','제작'],['review',item.photo?'사진과 납품':'영상과 납품']];return `<span class="eyebrow ko">작업 소식</span><h2 id="dialog-title">${item.id?'작업 소식 초안을 고칠까요?':'손님에게 보일 작업 소식을 써요'}</h2><p>초안으로 저장해요. 손님에게는 「손님에게 올리기」를 눌러야 보여요. 그림은 결과물 프레임만 — 작업 도구 화면 캡처에는 다른 손님 파일이 함께 보일 수 있어요. ${item.clips?`PNG · JPG 그림과 MP4 · WebM 클립(15초 · 20MB까지, 5초 정도 권장)을 합해서 넷까지, 소식 파일은 프로젝트에 40개까지(지금 ${Number(item.used)||0}개, 클립은 12개까지)`:`PNG · JPG 넷까지, 소식 그림은 프로젝트에 40장까지(지금 ${Number(item.used)||0}장)`}.</p><div class="desk-progress-grid"><form data-form="desk-progress" data-id="${esc(item.id||'')}"${item.clips?' data-clips="1"':''}>${field('손님에게 보일 글','text',item.text||'','textarea',{required:true,max:600,placeholder:item.photo?'예) 둘째 장을 만들고 있어요. 손 모양을 다듬는 중이에요.':'예) 2번 컷 장면 이미지를 그리고 있어요. 손 모양을 다듬는 중이에요.'})}<label class="field">단계<select name="stage">${stages.map(([value,label])=>`<option value="${value}" ${value===(item.stage||'')?'selected':''}>${esc(label)}</option>`).join('')}</select></label>${item.clips&&item.steps?.length?`<label class="field" data-progress-step${(item.stage||'')==='make'?'':' hidden'}>제작 세부 단계 · 손님 방 띠의 이 칸에 자료가 걸려요<select name="step"><option value=""${item.step?'':' selected'}>세부 단계 없이</option>${item.steps.map(step=>`<option value="${esc(step.id)}" ${step.id===(item.step||'')?'selected':''}>${esc(step.name)}</option>`).join('')}</select></label>`:''}${item.tr?`${trNote(item.tr)}${trField(item.tr,'손님에게 보일 글','textTr',{key:item.id?`progress:${item.id}:text`:'',area:true,required:true,max:1200})}`:''}${item.pictures?.length?`<fieldset class="field desk-progress-keep"><legend>붙인 그림 · 빼려면 체크를 풀어요</legend>${item.pictures.map((picture,index)=>`<label><input type="checkbox" name="keep" value="${esc(picture.id)}" checked> ${picture.video?`<video src="${esc(picture.src)}" muted playsinline preload="metadata" width="72" height="54" aria-label="붙인 클립 ${index+1}"></video>`:`<img src="${esc(picture.src)}" alt="붙인 그림 ${index+1}" width="72" height="54">`}</label>`).join('')}</fieldset>`:''}<label class="field">${item.clips?'그림 · 클립 붙이기 · 합해서 넷까지':'그림 붙이기 · 넷까지'}<input type="file" name="files" accept="${item.clips?'image/png,image/jpeg,video/mp4,video/webm':'image/png,image/jpeg'}" multiple></label><div class="button-row">${submit('초안 저장')}${btn('닫기','close-dialog')}</div></form>${progressPreviewBox(item)}</div>`;}
  // 받으실 날 고치기(운영 조각 6-A, 직원 화면 — 한국어만): 까닭은 정해 둔 넷 중 하나(손님에게는 그 언어의 문장으로 보인다), 메모는 직원만.
  if(type==='desk-due')return `<span class="eyebrow ko">받으실 날</span><h2 id="dialog-title">받으실 날을 고칠까요?</h2><p>지금 받으실 날은 ${esc(item.dueDate||'정해지지 않음')}이에요. 고치면 손님 일지에 바뀐 날과 이유가 오르고 알림이 가요(메일 알림을 켠 손님은 메일로도). 메모는 손님에게 보이지 않아요.</p><form data-form="desk-due">${field('새 받으실 날','dueDate',item.dueDate||'','date',{required:true})}<fieldset class="field" data-due-why><legend>이유 · 고른 문장이 손님에게 보여요</legend>${[['waiting','손님 확인을 기다린 만큼','확인을 기다린 날만큼 날을 옮겼어요.'],['scope','고칠 범위가 바뀜','고칠 범위가 바뀌어 날을 다시 잡았어요.'],['agreed','손님과 정한 날','말씀 나눈 날로 맞췄어요.'],['ours','저희 사정','저희 쪽 사정으로 날을 다시 잡았어요. 양해 부탁드려요.']].map(([value,label,sentence])=>`<label class="desk-check"><input type="radio" name="reason" value="${value}" required><span><b>${esc(label)}</b><br>「${esc(sentence)}」</span></label>`).join('')}</fieldset>${field('메모 · 선택','note','','text',{max:300,placeholder:'직원만 봐요.'})}<div class="button-row">${submit('받으실 날 고치기')}${btn('닫기','close-dialog')}</div></form>`; // i18n-skip
  if(type==='desk-pay-cancel')return `<span class="eyebrow ko">결제</span><h2 id="dialog-title">결제 취소를 적을까요?</h2><p>결제 뒤 전액 환불했거나, 남긴 결제 안내를 거둘 때 적어요. ${item.photo?'첫 장 뒤의 판 · 시안':'장면 이미지 · 시안'}을 다시 보내려면 결제를 다시 요청 · 확인해야 해요.</p><form data-form="desk-pay-cancel">${field('이유','note','','text',{required:true,max:300})}<div class="button-row">${submit('취소 적기')}${btn('닫기','close-dialog')}</div></form>`; // i18n-skip
  if(type==='desk-send'&&!item.count)return `<span class="eyebrow ko">1차안 보내기</span><h2 id="dialog-title">아직 보낼 장면이 없어요</h2><p>고객에게 보이는 장면이 아직 없어요. 장면 구성에서 「고객에게 보이기」로 저장해 주세요.</p><div class="button-row">${btn('닫기','close-dialog')}</div>`;
  // 판 4: 장면 이미지 판은 크몽 결제를 확인한 뒤에만 보낸다. 그림이 다 붙어 있어도 글 콘티 판으로 보낼 수 있다(asScript).
  if(type==='desk-send')return `<span class="eyebrow ko">${item.review?'1차안 검수 요청':'1차안 보내기'}</span>${item.photo?`<h2 id="dialog-title">${item.review?`대표에게 ${item.kind==='images'?'첫 장':'글 콘티'} 검수를 요청할까요?`:`고객에게 ${item.kind==='images'?'첫 장을':'글 콘티를'} 보낼까요?`}</h2><p>${item.count}장을 ${item.review?'올려요':'보내요'}. ${item.kind==='images'?(item.paid?(item.confirmed?'모든 장에 그림이 있어요. 고객이 승인하면 제작을 시작해요.':'모든 장에 그림이 있어요. 고객이 승인해도 제작은 결제를 확인한 뒤에 시작해요.'):'모든 장에 그림이 있어요. 첫 장을 승인받은 뒤의 판은 결제를 확인한 뒤에 보낼 수 있어요 — 지금은 글 콘티 판으로 보내요.'):'그림이 빠진 장이 있어 글 콘티로 보내요. 고객이 확인하면 첫 장을 준비해요.'}</p>`:`<h2 id="dialog-title">${item.review?`대표에게 ${item.kind==='images'?'장면 이미지':'글 콘티'} 검수를 요청할까요?`:`고객에게 ${item.kind==='images'?'장면 이미지':'글 콘티'}를 보낼까요?`}</h2><p>${item.count}컷을 ${item.review?'올려요':'보내요'}. ${item.kind==='images'?(item.paid?'모든 컷에 장면 이미지가 있어요. 고객이 확인하면 제작 단계로 넘어가요.':'모든 컷에 장면 이미지가 있어요. 장면 이미지 판은 결제를 확인한 뒤에 보낼 수 있어요 — 지금은 글 콘티 판으로 보내요.'):'그림이 빠진 컷이 있어 글 콘티로 보내요. 고객이 확인하면 장면 이미지를 준비해요.'}</p>`}${item.review?'<p>대표가 손님 화면 순서로 보고 승인하면 그때 손님에게 가요. 그 전에는 손님에게 아무것도 보이지 않아요.</p>':''}${deskSendKit(item)}${noticeGuide(item)}<form data-form="desk-send">${item.kind==='images'&&item.flow?`<label class="desk-check"><input type="checkbox" name="asScript" value="1" ${item.paid?'':'checked disabled'}><span>그림은 두고 글 콘티 판으로 보내기${item.paid?'':' · 결제 확인 전'}</span></label>${item.paid?'':'<input type="hidden" name="asScript" value="1">'}`:''}${field('광고가 남길 한 문장','oneLine',item.oneLine||'','textarea',{required:true,max:300})}${field('함께 보낼 말 · 선택','note',item.note||'','textarea',{max:600,placeholder:'이번 판에서 바뀐 점을 적으면 고객에게 보여요.'})}${item.tr?deskSendTr(item):''}${item.preview&&item.later?'<p class="desk-tr-note" data-later-note>나중에 검수를 고르면 검수 창을 열지 않고 판만 올려 둬요. 대표님 알림함과 기기 알림을 켠 휴대폰으로 알려 드려요.</p>':''}<div class="button-row">${submit(item.review?'대표 검수 요청':item.preview?'손님 화면으로 확인':'고객에게 보내기')}${item.preview&&item.later?'<button type="submit" class="button" name="later" value="1" data-mutate>휴대폰으로 알림 받고 나중에 검수</button>':''}${btn('닫기','close-dialog')}</div></form>`;
  if(type==='desk-review')return deskReview(item);
  // i18n-skip-end
  if(type==='leave')return `<h2 id="dialog-title">${esc(t('아직 보내지 않은 글이 있어요.'))}</h2><p>${esc(t('이 화면을 떠나면 쓰던 글과 고른 파일이 사라져요.'))}</p><div class="button-row">${btn(t('돌아가서 계속 쓰기'),'leave-cancel')}${btn(t('버리고 이동'),'leave-confirm','','primary')}</div>`;
  // note · check(판 4): 제작 시작처럼 손님 동의를 남기는 확인은 안내 한 줄과 체크를 함께 둔다(체크해야 확인 단추가 듣는다 — app.mjs confirm-action).
  if(type==='confirm')return `<h2 id="dialog-title">${prose(t(item.title))}</h2><p>${prose(t(item.text))}</p>${item.note?`<p class="sx-small dialog-note">${prose(item.note)}</p>`:''}${item.check?`<label class="sx-tick dialog-check"><input type="checkbox" data-confirm-check><span>${prose(item.check)}</span></label>`:''}<div class="button-row">${btn(t('취소'),'close-dialog')}${btn(item.button?t(item.button):t('확인',null,'confirm'),'confirm-action','data-mutate','primary')}</div>`;
  return '';
}

// 알림함. PC 앱 창(s.desktopApp)에는 켤 수 없는 「기기 알림 켜기」를 두지 않고, 안내 글(deviceNote)이 휴대폰·브라우저에서 켜는 길을 알린다. 기억하기 줄도 그 창에서는 「이 PC 앱」이라 쓴다.
// 알림 글 · 알림 제목 · 본문은 서버가 언어에 맞게 내려준다. 기기 알림 안내(deviceNote · deviceProgress · deviceIssue)는 app.mjs가 넘긴 글을 그리는 자리에서 t()로 감싼다.
// 직원 알림함의 글은 한국어 그대로.
const STAFF_LIVE={help:'고객이 남긴 의견과 승인, 새 요청이 여기 와요.',empty:'상대방이 의견이나 새 자료를 남기면 알려 드릴게요.',logout:'로그아웃'}; // i18n-skip
export function liveView(s){const live=s.live||{},labels={connecting:k('연결하는 중'),connected:k('실시간 반영 중'),reconnecting:k('다시 연결하는 중'),offline:k('오프라인이에요. 연결되면 반영돼요')},items=live.notifications||[],device=live.deviceProgress||live.deviceNote;return `<div class="live-status is-${esc(live.status||'connecting')}" role="status"><span class="live-dot ${esc(live.status)}" aria-hidden="true"></span><span class="live-label">${esc(t(labels[live.status]||labels.connecting))}</span>${live.pending?`<span class="live-pending">${esc(t('새 내용이 왔어요. 쓰던 글을 마치면 보여 드릴게요.'))}</span>`:''}</div>${live.open?`<section id="pulse-notifications" class="notification-panel" aria-label="${esc(t('PULSE 알림함'))}"><header><h2 tabindex="-1">${esc(t('알림'))} <span>${esc(live.unreadCount||0)}</span></h2>${btn(t('닫기'),'close-notifications','','quiet small-button')}</header><p class="small">${esc(s.mode==='staff'?STAFF_LIVE.help:t('제작팀의 확인 요청과 답변, 새 자료가 여기 와요.'))}</p><div class="notification-tools">${btn(t('모두 읽음'),'read-notifications',!live.unreadCount?'disabled':'','quiet small-button')}${s.desktopApp?'':btn(live.deviceBusy?t('설정 중…'):live.deviceEnabled?t('기기 알림 끄기'):t('기기 알림 켜기'),'device-notifications',!live.deviceReady||live.deviceBusy?'disabled':'','quiet small-button')}${btn(s.mode==='staff'?STAFF_LIVE.logout:t('연결 닫기'),'logout','',s.mode==='staff'?'quiet small-button panel-logout':'quiet small-button panel-logout is-customer')}</div><p class="notification-help">${prose(device?t(device):t('기기 알림 상태를 확인하고 있어요.'))}</p>${s.mode==='customer'&&!s.demo&&live.rememberKnown?`<div class="remember-row">${live.remembered?`<p class="small">${esc(t('이 기기는 기억돼 있어요. 30일 동안 링크 없이 열려요.'))}</p>`:`<p class="small">${esc(s.desktopApp?t('이 PC 앱에서 30일 동안 링크 없이 열 수 있어요. 여러 사람이 쓰는 컴퓨터에서는 켜지 마세요.'):t('이 브라우저에서 30일 동안 링크 없이 열 수 있어요. 여러 사람이 쓰는 컴퓨터에서는 켜지 마세요.'))}</p>${btn(t('이 기기 기억하기'),'remember-device','','quiet small-button')}`}</div>`:''}${live.deviceIssue?`<p class="notification-help" role="status">${prose(t(live.deviceIssue))}</p>`:''}<div class="notification-list">${items.map(item=>`<button type="button" class="notification-item ${item.unread?'unread':''}" data-action="open-notification" data-id="${esc(item.id)}"><span class="notification-item-top">${item.unread?`<span class="notification-unread">${esc(t('새 소식'))}</span>`:`<span class="small">${esc(t('확인함',null,'seen'))}</span>`}<time>${esc(stamp(item.createdAt))}</time></span>${item.projectTitle?`<span class="notification-project">${esc(item.projectTitle)}</span>`:''}<strong>${esc(item.title)}</strong><span>${esc(item.body||t('눌러서 내용을 봐 주세요.'))}</span></button>`).join('')||`<p class="empty-note">${esc(t('아직 새 알림이 없어요.'))}<br>${esc(s.mode==='staff'?STAFF_LIVE.empty:t('담당자가 의견을 남기거나 새 자료를 보내면 알려 드릴게요.'))}</p>`}</div></section>`:''}`;}

// 체험 안내 띠. PC 앱 창(s.desktopApp)에서는 체험 기록이 남는 곳을 「이 PC 앱」이라 쓴다. 체험은 영어에서 숨긴다 — 한국어 그대로.
// i18n-skip-start
function demoGuide(s){const g=s.demoGuide;return `<section class="demo-guide" data-demo-guide data-demo-action="${esc(g.action)}" aria-label="고객 체험 안내"><div class="demo-guide-copy"><div class="demo-guide-top"><span class="tag berry">체험 프로젝트</span><span class="demo-step">${esc(g.step)} / ${esc(g.total)}</span><span class="small">도담중공업 기업 홍보영상 · 가상 브랜드로 만든 자체 작품</span></div><h2>${esc(g.title)}</h2><p>${esc(g.description)}</p><p class="demo-storage-note">${s.demoPersistent?`체험 기록은 ${s.desktopApp?'이 PC 앱':'이 브라우저'}에만 남고, 실제 의뢰나 승인으로 이어지지 않아요.`:s.desktopApp?'이 PC 앱에서는 체험 기록을 저장할 수 없어 창을 닫으면 사라져요. 실제 의뢰나 승인으로 이어지지 않아요.':'체험 기록을 저장할 수 없는 브라우저라 창을 닫으면 사라져요. 실제 의뢰나 승인으로 이어지지 않아요.'}</p></div><div class="demo-guide-actions">${g.complete?`${inquiryLink('button primary')}${btn('처음부터 다시 체험','demo-reset')}<span class="small">체험한 방식 그대로 실제 광고를 함께 만들어요.</span>`:`${btn(g.canAdvance?g.button:'이 단계 해 보기 →','demo-next','','primary')}<span class="small">로그인 없이 마음껏 눌러 보세요.</span>`}</div></section>`;}
// i18n-skip-end
