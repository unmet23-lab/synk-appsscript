import {esc,prose,dropSrcset,aboutDay,copyOut} from './api.mjs';
import {t,k,locale,intlLocale,htmlLang} from './i18n.mjs';
import {localeMenu,offeredLocales,LOCALE_EVENT} from './locale-menu.mjs';
import {ACTIVE_ROSTER_MODELS,ALL_CASTING_MODELS,IDOL_TEAMS,ACTIVE_SOLO_MODELS,ORIGINAL_CHARACTERS,isOriginalCharacter} from './casting-catalog.mjs';
import {KINDS,CHANNELS,PACKAGES,slotsFor,WATCH_WORDS,claimText,ACTIONS,WIN,BOLD,NOTICE_KINDS,noticeLabel,noticeOn,VOICES,referencePoints,MODEL_LINES,MODEL_PICKS,STEPS,PAGE_STEP,applyPageRead,alignPagePhotos,effectiveAction,slotsShown,OLD_STEPS,GROUPS,groupOf,guessGroup,ENDS,FEEL_LABELS,emptyAnswers,slotPhotoAdvice,price,priceText,DRAFT_FILES_GONE,pkgOf,kindOf,channelText,modelOf,modelList,filesOf,slotCount,briefRows,ratioOf,termsOf,dueDay,revisionNote,PERSONA_SLOTS,isPersonaSlot,PERSONA_KINDS,PERSONA_KEEPS,PERSONA_RELATIONS,PERSONA_CONSENTS,personaKindLabel,sceneSet,hasPage,needOf,pageLinkOk} from './request-data.mjs';
import * as reqData from './request-data.mjs';
const trustItems=({real=false}={})=>typeof reqData.trustGuideFor==='function'?reqData.trustGuideFor({real}):[];
import {rise,riseAll,sink,splitWords,revealWords,typeIn,play,ease,reduced} from './motion.mjs';
import {backSteps} from './back-steps.mjs';
import {inSight} from './touch.mjs';

// 고객이 초대 없이 직접 시작하는 의뢰서(2026-11-04 — 의뢰 → 준비할 것 작성 → 함께 확인 → 1차 전달 뒤 수정 → 제작).
// 시사실 판(2026-11-05): 왼쪽은 묻는 말 하나, 오른쪽은 온 화면 스크린이다. 고른 답이 스크린에서 바로 어떻게 되는지 보이고, 답은 크레딧처럼 스크린 아래에 쌓인다. 어떤 칸도 보내기를 막지 않고, 없으면 무엇이 달라지는지만 말한다.
// 다국어 판 2(11-09): 글은 모두 t()를 지난다(한국어 화면은 글자 그대로다). 의뢰서가 열려 있는 동안 언어를 바꾸면(LOCALE_EVENT) 지금 단계를 그 자리에서 다시 그린다 — 답 · 단계 · 고른 모델 · 사진은 그대로다.
// 올리기에 실패한 파일 줄 → 그 파일(켜기 전 후속 · 판 6 D, 11-11). 연결이 끊김 · 서버 오류 · 시간 초과처럼 같은 파일을 다시 보내면 될 수 있는 실패만 담는다 —
// 형식 · 크기가 맞지 않는 파일(415 · 413 · 400)은 「지우기」 뒤 다른 파일을 고른다. 항목 객체에는 칸을 더하지 않는다(답은 서버 허용 목록 그대로 저장된다).
const retryable=new WeakMap();
// 접힌 파일 칸(11-21): 손님이 펼친 것을 다른 화면에 다녀와도 기억한다(이 탭 안에서만).
const RARE_SLOTS=['label','sound'];let slotsMoreOpen=false;
// 접힌 줄의 이름은 안에 든 칸대로(사진 상품은 소리 칸이 없어 라벨 칸만 남는다 — 카본 A1).
const moreLabel=more=>{const label=more.some(slot=>slot.id==='label'),sound=more.some(slot=>slot.id==='sound');return label&&sound?t('라벨 인쇄 파일이나 브랜드 음악도 있어요'):label?t('라벨이나 패키지 인쇄 파일도 있어요'):t('브랜드 음악이나 로고 소리도 있어요');};
// 진행 중인 그림 바꾸기(img → {src}) — 늦게 끝난 앞 바꾸기가 나중에 고른 그림을 덮지 않게(crossfade).
const swaps=new WeakMap();
// 파일 줄마다 바뀌지 않는 표(data-key) — 다시 그린 뒤 초점을 줄 번호가 아니라 그 파일로 되찾는다(최종 검수 -c P1: 위 줄이 지워져 번호가 당겨지면 초점이 다른 파일의 「지우기」로 옮겨져 이어 누른 Enter가 고르지 않은 파일을 지우던 길).
const fileKeys=new WeakMap();let fileSeq=0;
const fileKey=file=>{if(!fileKeys.has(file))fileKeys.set(file,'f'+(++fileSeq));return fileKeys.get(file);};
const canRetry=error=>{const status=Number(error?.status)||0;return !status||status>=500||status===408||status===429;};
const ASSET='./assets/request/';
const still=name=>`${ASSET}${name}.webp`;
const RATIO_STILL={'9:16':'shard','16:9':'w-dodam','1:1':'shard'};
// 업종을 고르기 전에 서는 그림: 남긴 작품(도담중공업)의 포스터. 꼴은 KINDS 「브랜드 · 기업 전체」와 같은 wide다.
const FIRST_SHOT=KINDS.find(kind=>kind.id==='brand');
const arrow='<svg class="sx-arw" viewBox="0 0 40 16" aria-hidden="true"><path d="M0 8h38M31 1l7 7-7 7" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
// 개발자가 읽는 HTML 주석(손님 화면에 보이지 않는 글이라 번역하지 않는다).
const ORDER_NOTE='<!-- 이전 · 다음은 화면 칸 뒤에 둔다: 모델 단계는 고르는 칸이 화면 칸에 있어 Tab · 읽는 차례가 「고르기 → 다음」이어야 한다. 보이는 자리는 CSS가 정한다. -->'; // i18n-skip
// 언어 이름은 그 언어로 쓴다(언어 메뉴와 같다 — 어느 화면에서든 자기 언어를 찾게 번역하지 않는다).
const LANG_NAMES=Object.freeze({ko:'한국어',en:'English',ja:'日本語'}); // i18n-skip
// 문장 안 한 자리만 굵게(받으실 날): 그 자리에 표시를 넣어 번역하고 → 문장을 이스케이프 → 표시 자리에 굵은 값(값도 이스케이프).
const MARK='\u0001';
const boldAt=(text,value)=>esc(text).replace(MARK,()=>`<b>${esc(value)}</b>`);
// 값 칸의 「부터」: 한국어는 값 뒤(39만원 부터), 영어는 값 앞(from KRW 390,000).
const fromBefore=()=>locale()==='en';
// 손님이 올린 첫 사진. 있으면 스크린에 남의 작품 대신 이 사진을 놓는다.
// 맞춤 인물 사진 칸(판 3)은 제품 자료가 아니라 이 자리에 쓰지 않는다.
const ownPhoto=a=>Object.entries(a.slots).filter(([id])=>!isPersonaSlot(id)).flatMap(([,slot])=>slot.files||[]).find(file=>file.preview&&!file.error)?.preview||'';
// 맞춤 인물 칸에 올린 첫 사진: 출연하실 분의 사진이 먼저, 없으면 분위기 참고 사진. 어느 칸 사진인지도 돌려준다(스크린 밑줄이 다르다).
const personaPhoto=a=>{for(const slot of PERSONA_SLOTS){const file=(a.slots[slot.id]?.files||[]).find(item=>item.preview&&!item.error);if(file)return {src:file.preview,identity:slot.id==='persona-identity'};}return null;};
const sceneOf=item=>item.photos?.find(photo=>photo.kind==='scene')?.src||item.image;
// 오리지널 캐릭터(12-08)는 장면 사진이 없다 — 스튜디오 정본 그림(16:9)이 큰 칸에 선다(없는 model-scene-ip01.webp를 부르지 않는다).
const bigScene=item=>isOriginalCharacter(item.id)?item.image:`${ASSET}model-scene-${String(item.id).toLowerCase()}.webp`;
// 큰 칸의 장면 사진(폭 960)을 실제 화소의 1.5배 넘게 늘릴 화면(화소비가 높은 큰 화면)만 큰 판(폭 1600)을 받는다.
// sizes = cover로 그려지는 폭 ÷ 1.47 — 브라우저는 작은 판으로 1.47배를 넘을 때 큰 판을 고른다. 넓은 창은 칸 폭((창 − min(46%,680px)) × 3/5)과
// 창 높이 × 0.805(사진 비율) 가운데 큰 쪽, 세로 창(820px 이하 · 정사각보다 좁음)은 창 폭과 62vh × 0.805 가운데 큰 쪽.
export const SCENE_SIZES='(max-width:820px) max(68.1vw,34vh), (max-aspect-ratio:1/1) max(68.1vw,34vh), max(22.1vw,calc(40.8vw - 277px),54.8vh)';
export {sceneSet}; // 두 판 고르기는 request-data.mjs에 있다(첫 화면 3쪽 · 고객 방과 같이 쓴다).
// 업종 작품 그림(KINDS shotShape — 세로 9:16 · 가로 16:9)은 큰 판이 없다(작품 원본 720p). 큰 칸은 늘리지 않고 그 꼴(data-shot)대로 놓는다(film.css):
// 세로 작품은 4초 영상과 같은 규칙, 가로 작품은 자르지 않고 어두운 방의 스크린처럼 폭에 맞춘다. 큰 판(srcset)이 있는 모델 장면 사진은 큰 칸에서 꼴 없이 채우던 그대로, 크기를 모르는 손님 사진 · 내 모델 그림은 채우되 실제 화소의 1.47배까지만 칸을 쓴다(data-cap — api.mjs capPixels · film.css, 11-13).
export const shotShape=src=>KINDS.find(kind=>kind.shot===src)?.shotShape||'';
const portraitImg=src=>{const set=sceneSet(src),shape=set?'':shotShape(src);return `<img data-portrait src="${esc(src)}"${set?` srcset="${esc(set)}" sizes="${SCENE_SIZES}"`:''}${shape?` data-shot="${shape}"`:''}${set||shape?'':' data-cap'} alt="" decoding="async">`;};
// 모델이 움직이는 4초(11-10): 캐스팅북(synk.im/pulse/casting) 모델 벽의 사람별 한 컷(장소 · 옷 · 동작이 사람마다 다르다)을 그 주소에서 그대로 받는다.
// 영상을 회사 서버에 두 벌 두지 않는다 — 캐스팅북 빌드가 정본이고(pulse-model-films 시험이 대조한다), 고객 앱 보안 정책(media-src · img-src https:)이 받는다.
// 세로 9:16 · 720p라 세로로 긴 칸(큰 칸 · 모델 벽 칸)에서만 돌리고, 큰 칸에서도 실제 화소의 1.5배 넘게 키우지 않는다(film.css).
// 가로로 넓은 넷 칸에는 잘라 넣지 않는다. 영상이 없는 모델(M03) · 움직임 줄이기 · 데이터 절약은 사진 그대로. 계속 도는 영상이라 큰 칸에 멈춤 단추를 둔다.
export const MODEL_FILM_BASE='https://synk.im/pulse/casting/';
// 2026-12-09: 걷는 한 컷이 있던 옛 스톡모델 열두 명을 지워 지금은 영상이 있는 모델이 없다(현행 아이돌 · 솔로 · M03은 사진으로 선다). 새 한 컷이 생기면 여기에 더한다.
export const MOVING_MODELS=Object.freeze([]);
export const modelFilm=item=>item&&!isOriginalCharacter(item.id)&&MOVING_MODELS.includes(item.id)?{src:`${MODEL_FILM_BASE}video/${item.id}-wall.mp4`,poster:`${MODEL_FILM_BASE}img/${item.id}/wall.webp`}:null;
const stillOnly=()=>reduced()||!!globalThis.navigator?.connection?.saveData;
const canHover=()=>typeof matchMedia==='function'&&matchMedia('(hover:hover)').matches;
// 계속 도는 영상(큰 칸 lead · 예시 작품 win)의 멈춤 · 재생 단추. 보이는 글은 「멈춤」 · 「재생」, 읽는 이름에는 무엇을 멈추는지까지 담는다.
const holdName=(kind,paused)=>kind==='lead'?(paused?t('모델 영상 재생'):t('모델 영상 멈춤')):(paused?t('예시 작품 영상 재생'):t('예시 작품 영상 멈춤'));
const holdButton=(kind,paused)=>`<button type="button" class="sx-film-hold sx-small" data-do="filmhold" data-hold="${kind}"${paused?' data-paused':''} aria-label="${esc(holdName(kind,paused))}">${esc(paused?t('재생'):t('멈춤'))}</button>`;

const part=(step,index,total)=>`<p class="sx-q-part"><span class="sx-no">${String(index+1).padStart(2,'0')} / ${String(total).padStart(2,'0')}</span><b>${esc(t(step.part))}</b></p>`;
// 세 막(11-26): 질문 머리(.sx-q-head — 단계 · 제목 · 한 줄)와 답하는 칸(.sx-q-body)을 나눠 그린다. 막마다 둘의 자리가 다르다(film.css .sx-q[data-act]).
const ask=(step,index,total,title,lead,body)=>`<div class="sx-q-head">${part(step,index,total)}<h1 class="sx-q-title sx-serif" tabindex="-1" data-title>${esc(title)}</h1>${lead?`<p class="sx-body sx-q-lead" data-in>${esc(lead)}</p>`:''}</div><div class="sx-q-body">${body}</div>`;
// 이름 뒤에 붙는 작은 글(딱지 · 「꼭」)의 사이. 여백이 아니라 빈칸이라 줄이 바뀌면 사라지고, 화면 낭독도 두 낱말로 읽는다.
const GAP='<span class="sx-gap"> </span>';
const badge=on=>on?`${GAP}<span class="sx-badge">${esc(t('추천'))}</span>`:'';
// 보내기 전 확인의 받으실 날 · 수정 한 줄(결정 11-07). 날은 달력 기준이고 서버(pulse-requests payment_confirm)처럼 결제한 날부터 센다.
// 12-03: 「자료가 다 모인 날부터」라 적고 「오늘 다 모이면」 날짜를 크게 보였는데 서버는 결제일부터 다시 세어, 손님이 처음 본 날보다 일주일쯤 늦게 받았다.
// 오늘 보내면 받는 날은 결제 전에 방향 · 글 콘티(사진은 첫 장)를 주고받는 일주일(PAY_LEAD)을 더한 어림이라 「쯤」으로만 말한다. 달력의 넉넉한 날 · 추천 날짜도 같은 셈이다.
const PAY_LEAD=7;
const dueLine=(a,ctx={})=>{const pkg=pkgOf(a);/* GB3(v4): 크몽 선결제는 결제 뒤 안내 · 오늘 기준 날을 보이지 않고 결제 확인 때 정한 날을 보인다. */if(ctx.prepaid){const note=revisionNote(pkg),more=note?` ${prose(t('수정은 {note}.',{note}))}`:'';return `<p class="sx-small sx-q-due" data-in>${ctx.paidDue?`${esc(t('크몽 결제가 확인됐어요. 받으실 날은 {day}이에요.',{day:dayLabel(ctx.paidDue)}))}${more}`:pkg?.days?`${prose(t('크몽 결제가 확인됐어요. 받으실 날은 결제와 필수 자료 확인이 모두 끝난 날부터 {days}일이에요(주말 · 공휴일 포함).',{days:pkg.days}))}${more}`:esc(t('크몽 결제가 확인됐어요. 받으실 날과 수정 횟수는 구성에 맞춰 함께 정해요.'))}</p>`;}if(!pkg)return '';return `<p class="sx-small sx-q-due" data-in>${pkg.days?`${prose(t('받으실 날은 결제한 날부터 {days}일이에요(주말 · 공휴일 포함).',{days:pkg.days}))} ${boldAt(pkg.photo?t('결제는 첫 장을 보신 뒤에 해서, 오늘 보내시면 {day}쯤 받으실 수 있어요.',{day:MARK}):t('결제는 방향과 글 콘티를 보신 뒤에 해서, 오늘 보내시면 {day}쯤 받으실 수 있어요.',{day:MARK}),dueDay({days:pkg.days+PAY_LEAD}))} ${prose(t('수정은 {note}.',{note:revisionNote(pkg)}))}`:esc(t('받으실 날과 수정 횟수는 구성에 맞춰 함께 정해요.'))}</p>`;};
const row=({i,label,note,on,attr,meta='',rec=false})=>`<button type="button" class="sx-row ${on?'is-on':''}" role="radio" aria-checked="${on?'true':'false'}" ${attr} data-in><span class="sx-no">${String(i+1).padStart(2,'0')}</span><span class="sx-row-main"><b class="sx-serif">${esc(label)}${badge(rec)}</b>${note?`<small class="sx-small">${esc(note)}</small>`:''}</span>${meta?`<span class="sx-row-meta">${meta}</span>`:''}<span class="sx-row-mark" aria-hidden="true"></span></button>`;
const field=({bind,label,value,placeholder='',help='',type='text',rows=0,max=400,auto='',big=false,disabled=false})=>`<label class="sx-field${big?' is-big':''}" data-in><span class="sx-small">${esc(label)}</span>${rows?`<textarea data-bind="${bind}" rows="${rows}" maxlength="${max}" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`:`<input data-bind="${bind}" type="${type}" value="${esc(value)}" maxlength="${max}" placeholder="${esc(placeholder)}" ${auto?`autocomplete="${auto}"`:''}${disabled?' disabled':''}>`}${help?`<small class="sx-small">${prose(help)}</small>`:''}</label>`;
// 칩 글은 부르는 자리에서 번역해 넘긴다(저장값 칩은 data-id에 한국어 값 그대로).
const chip=(label,on,attr)=>`<button type="button" class="sx-chip ${on?'is-on':''}" aria-pressed="${on?'true':'false'}" ${attr}>${esc(label)}</button>`;
// 모델 고르기: 제작사가 이 광고에 고른 넷을 크게 보여 준다. 고른 모델이 넷 밖이면 앞에 세우고, 손을 올리거나 고른 한 명이 크게 선다. 29명은 손님이 열 때만 펼친다.
// 이름 · 한 줄은 카탈로그의 한국어를 그리는 자리에서 번역한다(이름은 문맥 model).
const nameOf=item=>t(item.name,null,'model');
const castLine=item=>t(MODEL_LINES[item.id]?.line||item.description);
const castLabel=(item,fit)=>[nameOf(item),castLine(item),fit&&t('이 업종에 잘 맞아요')].filter(Boolean).join(', ');
// 후보 넷 칸의 사진(11-13): 넓은 창의 큰 칸 옆 칸(큰 칸 자리의 2/5 폭 × 창 높이의 1/4)에서 캐스팅 context 사진(높이 720)이 화소비가 높은 큰 화면에서
// 2.6 ~ 2.8배로 늘었다. context는 그 모델의 장면 사진(960 · 1600)과 같은 그림이라(11-13 화소 대조 — F09만 다른 장이라 빼고 칸 줄이기만) 장면 사진 두 판을 srcset에 더한다.
// context 폭은 장면 사진 비율로 정해진다(960×1192 무리 580 · 960×1285 무리 538). 휴대폰 · 기준 화면은 context 그대로 받는다(받는 무게 그대로).
// sizes = cover 폭 ÷ 1.47 — 넓은 창은 칸 폭((창 − min(46%,680px)) × 2/5)과 창 높이 ÷ 4 × 0.805 가운데 큰 쪽, 세로 창은 넷이 한 줄(창 폭 ÷ 4, 3:4 칸 → 창 폭 × 0.269).
// 모델 벽(넓은 창 6열 · 휴대폰 3열)은 칸이 작아 context 그대로도 1.5배 안이다.
// 12-08 RIVET(F12~F15, 12-15부터 F08이 F15 자리) · NOCTIN(M11~M14)의 context도 3:4 원본을 줄인 540 × 720이다(실측).
const CONTEXT_WIDE=new Set(['M03']),CONTEXT_540=new Set(['F08','F09','F10','F11','M07','M08','M09','M10','F12','F13','F14','F15','M11','M12','M13','M14']),OWN_CONTEXT=new Set([]);
export const CAST_SIZES='(max-width:820px) 18.3vw, (max-aspect-ratio:1/1) 18.3vw, max(14.7vw,calc(27.2vw - 185px),13.7vh)';
export const castSet=item=>{if(isOriginalCharacter(item.id))return '';const src=sceneOf(item),scene=sceneSet(bigScene(item));return !OWN_CONTEXT.has(item.id)&&/-context\.webp$/.test(src)&&scene?`${src} ${CONTEXT_WIDE.has(item.id)?580:CONTEXT_540.has(item.id)?540:538}w, ${scene}`:'';};
const castImg=(item,lead)=>{const set=lead?castSet(item):'',char=isOriginalCharacter(item.id);return `<img${char?' class="is-char-img"':''} src="${esc(sceneOf(item))}"${set?` srcset="${esc(set)}" sizes="${CAST_SIZES}"`:''}${lead?' data-cap':''} alt="" loading="lazy" decoding="async" width="${char?1400:538}" height="${char?788:720}">`;};
const castTile=(a,item,fit,lead=false)=>`<button type="button" class="sx-cast ${a.models.includes(item.id)?'is-on':''}" aria-pressed="${a.models.includes(item.id)?'true':'false'}" aria-label="${esc(castLabel(item,fit))}" data-do="model" data-id="${item.id}">${castImg(item,lead)}<span class="sx-cast-name sx-small">${esc(nameOf(item))}</span><i class="sx-cast-mark sx-no" aria-hidden="true">${a.models.indexOf(item.id)+1||''}</i></button>`;
const picksOf=a=>(MODEL_PICKS[a.kind]||MODEL_PICKS.brand).map(modelOf).filter(Boolean);
// 모델 칸에서 「추천해 주세요」 · 「사람 없이 제품만」을 골랐을 때 이름 칸 · 큰 사진 밑줄에 쓰는 말(판 4 B6).
// 「맞춤 인물 요청하기」(판 3)는 인물 칸 사진이 있으면 그 사진을, 없으면 업종 작품 그림을 크게 둔다 — 밑줄은 어떤 사진인지에 맞춘다.
const personaCaption=a=>{const photo=personaPhoto(a);return photo?.identity?t('보내 주신 사진이에요. 이 분의 기준 얼굴을 먼저 만들어 보여 드려요'):photo?t('보내 주신 참고 사진이에요. 이 분위기로 새 얼굴을 만들어 보여 드려요'):t('맞춤 인물이에요. 기준 얼굴과 동작 시안을 먼저 보여 드려요');};
// 「내 모델」(PULSE 인물 판 4)에서 고른 인물: 이름 · 그림은 내 모델 화면이 넘긴 a.personaPick(화면에만 — 서버로 보내지 않는다). 이어 쓰는 초안이면 이름이 없을 수 있다.
const pickedName=a=>a.personaPick?.name||'';
// 칩 · 큰 사진 밑줄 · 적은 내용 · 접수증 한 줄: 이름을 알면 「내 모델 · 이름」, 모르면(화면 메모리가 없는 이어 쓰는 초안) 「내 모델」 — 「내 모델 · 내 모델」로 겹치지 않게.
const pickedLabel=a=>pickedName(a)?t('내 모델: {name}',{name:pickedName(a)}):t('내 모델');
const choiceText=a=>a.modelChoice==='ask'?{name:t('추천해 주세요'),line:t('방향 두 안과 함께 어울리는 모델을 골라 보내 드려요.'),caption:t('어울리는 모델 후보예요. 담당자가 방향과 함께 추천해요')}:a.modelChoice==='none'?{name:t('사람 없이 제품만'),line:t('제품 · 손 · 공간만으로 만들어요.'),caption:t('모델 없이 만드는 광고예요')}:a.modelChoice==='custom'?{name:t('맞춤 인물'),line:t('이 광고에 맞는 인물을 새로 만들어요.'),caption:personaCaption(a)}:a.modelChoice==='persona'?{name:pickedName(a)||t('내 모델의 모델'),line:t('내 모델에서 고른 모델로 만들어요. 사진을 다시 보내지 않아도 돼요.'),caption:pickedLabel(a)}:null;
// 그때 큰 사진 자리에는 한 사람 대신 고른 업종의 작품 그림을 둔다(B7과 같은 그림, 판 4 화면 검수 F4). 내 모델은 그 인물의 기준 얼굴.
const choiceShot=a=>a.modelChoice==='custom'&&personaPhoto(a)?.src||a.modelChoice==='persona'&&a.personaPick?.image||kindOf(a)?.shot||FIRST_SHOT.shot;
// 출연진 무대(12-08 3축 개편): 탭 셋(버추얼 아이돌 · 오리지널 캐릭터 · 브랜드 맞춤 제작). 대표 기반 모델 M03과 퇴역한 여섯 명은 어디에도 서지 않는다.
// 아이돌 탭은 큰 칸 + 대표 팀(RIVET · NOCTIN)과 그 바로 아래 펼친 전속 솔로 모델 두 명(노아 · 시우, 12-15 2팀 + 솔로 2인 체제 — 접는 칸 없음).
// 캐릭터 탭은 큰 칸 + 여섯 칸, 맞춤 제작 탭은 브랜드 맞춤 전속 제작 안내다. ui: {tab} — 화면에만 있는 값(서버로 보내지 않는다).
const CAST_TABS=Object.freeze([{id:'idol',label:k('아이돌과 솔로 모델')},{id:'character',label:k('오리지널 캐릭터')},{id:'custom',label:k('브랜드 맞춤 제작')}]);
const ACTIVE_MODEL_IDS=new Set(ACTIVE_ROSTER_MODELS.map(item=>item.id));
export const cleanSelectableModels=models=>Array.isArray(models)?models.filter(id=>ACTIVE_MODEL_IDS.has(id)):[];
const castTabsFor=ctx=>ctx?.flags?.request?CAST_TABS:CAST_TABS.filter(item=>item.id!=='custom');
// 솔로 묶음은 팀 칸과 같은 꼴로 선다: 이름 줄은 SOLO(팀 이름처럼 옮기지 않는다)와 쓰임 한 줄, 아래에 두 칸.
const SOLO=Object.freeze({id:'SOLO',name:'SOLO',label:k('전속 솔로 모델 2인'),tagline:k('음료, 카페, 뷰티, 라이프스타일 광고 모델')});
// 브랜드 맞춤 전속 제작의 세 갈래와 설명(스위치 real에 따라 실제 인물 안내를 가린다).
const CUSTOM_KINDS_VIRTUAL=Object.freeze([k('브랜드 전용 AI 모델'),k('가게 마스코트'),k('내 광고 방 보관과 시리즈 재사용')]);
const CUSTOM_KINDS_REAL=Object.freeze([k('브랜드 전용 AI 모델'),k('가게 마스코트'),k('대표나 직원 디지털 모델')]);
const CUSTOM_DESC_VIRTUAL=k('브랜드 전용 AI 모델과 가게 마스코트를 새로 제작해 드려요. 승인 후 내 광고 방에 저장되어 시리즈로 계속 쓸 수 있어요.');
const CUSTOM_DESC_REAL=k('브랜드 전용 AI 모델, 가게 마스코트, 대표나 직원 디지털 모델을 새로 제작해 드려요. 승인 후 내 광고 방에 저장되어 시리즈로 계속 쓸 수 있어요.');
const MODEL_LEAD_CUSTOM=k('버추얼 아이돌 2팀, 전속 솔로 모델 2인, 오리지널 캐릭터 6종, 브랜드 맞춤 전속 제작 가운데 고르실 수 있어요. 출연진은 두 명까지 함께 고를 수 있어요.');
const MODEL_LEAD_ROSTER=k('버추얼 아이돌 2팀, 전속 솔로 모델 2인, 오리지널 캐릭터 6종 가운데 고르실 수 있어요. 출연진은 두 명까지 함께 고를 수 있어요.');
const fitOf=(a,item)=>!!MODEL_LINES[item.id]?.fits.includes(a.kind);
// 솔로 모델(사람)은 아이돌 탭에 선다 — 캐릭터만 캐릭터 탭이다.
export const castTabOf=(a,ctx={})=>a.modelChoice==='custom'&&ctx?.flags?.request!==false?'custom':isOriginalCharacter(a.models[0])?'character':'idol';
// 큰 칸에 먼저 서는 사람: 고른 사람이 이 탭에 있으면 그 사람, 아니면 업종 추천 넷 가운데 이 탭의 첫 사람, 없으면 탭의 첫 사람.
const leadOf=(a,tab)=>{const inTab=item=>!!item&&(tab==='character')===isOriginalCharacter(item.id);return a.models.map(modelOf).find(inTab)||picksOf(a).find(inTab)||(tab==='character'?ORIGINAL_CHARACTERS[0]:modelOf(IDOL_TEAMS[0].members[0]));};
const tabChoice=(a,tab)=>a.modelChoice==='custom'&&tab!=='custom'?null:choiceText(a);
const castLead=(a,lead,tab='idol')=>{const c=tabChoice(a,tab);return `<figure class="sx-casting-lead" role="presentation">${portraitImg(c?choiceShot(a):bigScene(lead))}<video data-portrait-film muted loop playsinline preload="none" disablepictureinpicture disableremoteplayback aria-hidden="true"></video><figcaption class="sx-small" data-portrait-name aria-hidden="true">${esc(c?c.caption:`${nameOf(lead)} · ${castLine(lead)}`)}</figcaption>${holdButton('lead',false)}</figure>`;};
const TEAM_LOGOS={RIVET:{src:'./assets/casting/logo-rivet.svg',w:640,h:129},NOCTIN:{src:'./assets/casting/logo-noctin.svg',w:545,h:164}};
const safeHttps=url=>typeof url==='string'&&/^https:\/\//i.test(url)?url:'';
const castTeamTeaser=team=>{const href=safeHttps(team.teaserUrl);return href?`<a class="sx-team-teaser" href="${esc(href)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(t('데뷔 필름 보기: {team} (새 탭)',{team:team.name}))}">${esc(t('데뷔 필름 보기'))} <span aria-hidden="true">↗</span></a>`:'';};
const castTeamHead=team=>{const logo=TEAM_LOGOS[team.id],teaser=castTeamTeaser(team);return logo?`<p class="sx-cast-team-head is-branded"><img class="sx-team-logo is-${team.id.toLowerCase()}" src="${logo.src}" alt="" width="${logo.w}" height="${logo.h}" decoding="async"><b>${esc(team.name)}</b><span class="sx-small">${esc(t(team.tagline))}</span>${teaser}</p>`:`<p class="sx-cast-team-head"><b>${esc(team.name)}</b><span class="sx-small">${esc(t(team.tagline))}</span>${teaser}</p>`;};
const castTeam=(a,team)=>`<div class="sx-cast-team" role="group" aria-label="${esc(team.name)}">${castTeamHead(team)}<div class="sx-cast-row">${team.members.map(modelOf).filter(Boolean).map(item=>castTile(a,item,fitOf(a,item))).join('')}</div></div>`;
const castTabs=(tab,ctx={})=>`<div class="sx-cast-tabs" role="tablist" aria-label="${esc(t('광고에 나올 출연진'))}">${castTabsFor(ctx).map(item=>`<button type="button" role="tab" id="cast-tab-${item.id}" aria-controls="cast-panel" aria-selected="${tab===item.id?'true':'false'}" tabindex="${tab===item.id?'0':'-1'}" data-do="casttab" data-id="${item.id}">${esc(t(item.label))}</button>`).join('')}</div>`;
const castSolos=a=>`<div class="sx-cast-team is-solos" role="group" aria-label="${esc(t(SOLO.label))}"><p class="sx-cast-team-head"><b>${esc(SOLO.name)}</b><span class="sx-small">${esc(t(SOLO.tagline))}</span></p><div class="sx-cast-row is-solos">${ACTIVE_SOLO_MODELS.map(item=>castTile(a,item,fitOf(a,item))).join('')}</div></div>`;
const idolBoard=a=>{
  const lead=leadOf(a,'idol');
  return `<div class="sx-casting is-roster is-idols" id="cast-panel" role="tabpanel" aria-labelledby="cast-tab-idol">${castLead(a,lead,'idol')}<div class="sx-cast-list">`+
    `<p class="sx-cast-group sx-small">${esc(t('대표 팀'))}</p>${IDOL_TEAMS.map(team=>castTeam(a,team)).join('')}`+
    `<p class="sx-cast-group sx-small">${esc(t(SOLO.label))}</p>${castSolos(a)}</div></div>`;
};
const charBoard=a=>{
  const lead=leadOf(a,'character');
  return `<div class="sx-casting is-roster is-chars" id="cast-panel" role="tabpanel" aria-labelledby="cast-tab-character">${castLead(a,lead,'character')}<div class="sx-cast-list"><p class="sx-cast-group sx-small">${esc(t('오리지널 캐릭터 6종'))}</p><div class="sx-cast-row is-chars">${ORIGINAL_CHARACTERS.map(item=>castTile(a,item,fitOf(a,item))).join('')}</div></div></div>`;
};
// 맞춤 제작 탭: 스위치 personaRequest가 켜졌을 때만 탭이 보이고, real 스위치에 따라 실제 인물 문구를 가린다.
const customBoard=(a,ctx={})=>{
  const on=a.modelChoice==='custom',real=!!ctx.flags?.real,kinds=real?CUSTOM_KINDS_REAL:CUSTOM_KINDS_VIRTUAL,desc=real?CUSTOM_DESC_REAL:CUSTOM_DESC_VIRTUAL;
  return `<div class="sx-cast-custom" id="cast-panel" role="tabpanel" aria-labelledby="cast-tab-custom"><div class="sx-cast-custom-card${on?' is-on':''}"><span class="sx-cast-custom-badge">${esc(t('전속 제작'))}</span><h2 class="sx-cast-custom-title">${esc(t('우리 브랜드만의 전속 모델이나 마스코트가 필요하신가요?'))}</h2><p class="sx-cast-custom-text">${esc(t(desc))}</p>`+
    `<ol class="sx-cast-custom-kinds">${kinds.map((label,i)=>`<li><span class="sx-no">${String(i+1).padStart(2,'0')}</span><b>${esc(t(label))}</b></li>`).join('')}</ol>`+
    `${ctx.flags?.request?`<button type="button" class="sx-cast-custom-go${on?' is-on':''}" aria-pressed="${on?'true':'false'}" data-do="modelchoice" data-id="custom"><span>${esc(on?t('브랜드 맞춤 전속 제작 선택됨'):t('브랜드 맞춤 전속 제작 신청'))}</span>${arrow}</button>`:''}</div></div>`;
};
const castStage=(a,ui,ctx={})=>{
  const tabs=castTabsFor(ctx),tab=tabs.some(item=>item.id===ui.tab)?ui.tab:'idol';
  return `<div class="sx-cast-stage" data-cast-tab="${tab}">${castTabs(tab,ctx)}${tab==='custom'?customBoard(a,ctx):tab==='character'?charBoard(a):idolBoard(a)}</div>`;
};
// 의뢰서 왼쪽 판의 브랜드 맞춤 전속 제작 카드(맞춤 인물 스위치가 켜졌을 때만): 누르면 고르고 단추가 골랐다고 말한다. 다시 눌러도 풀리지 않고, 다른 모델이나 「추천해 주세요」를 고르시면 풀린다(12-26).
const customAppeal=(a,ctx={})=>{const on=a.modelChoice==='custom',desc=ctx.flags?.real?CUSTOM_DESC_REAL:CUSTOM_DESC_VIRTUAL;return `<div class="sx-custom-appeal${on?' is-on':''}" data-custom-appeal data-in><span class="sx-custom-appeal-badge">${esc(t('전속 제작'))}</span><b class="sx-custom-appeal-title">${esc(t('우리 브랜드만의 전속 모델이나 마스코트가 필요하신가요?'))}</b><p class="sx-small">${esc(t(desc))}</p><button type="button" class="sx-custom-appeal-go${on?' is-on':''}" aria-pressed="${on?'true':'false'}" data-do="modelchoice" data-id="custom">${esc(on?t('브랜드 맞춤 전속 제작 선택됨'):t('브랜드 맞춤 전속 제작 신청'))}</button></div>`;};
// 안내 · 메일 언어(허락 언어가 둘 이상일 때만 — 하나면 칸도 값도 없다). 언어 이름은 그 언어로 쓴다. 고르기 전의 값(지금 화면 언어)은 mount가 채운다.
const contactLocaleView=a=>{
  const list=offeredLocales();if(list.length<2)return '';
  return `<div class="sx-sub" data-in><span class="sx-small">${esc(t('안내와 메일 언어'))}</span><div class="sx-chips" role="group" aria-label="${esc(t('안내와 메일 언어'))}">${list.map(value=>`<button type="button" class="sx-chip ${a.contactLocale===value?'is-on':''}" aria-pressed="${a.contactLocale===value?'true':'false'}" lang="${htmlLang(value)}" data-do="contactlocale" data-id="${value}">${esc(LANG_NAMES[value]||value)}</button>`).join('')}</div></div>`;
};
// 확인 단계 요약의 한 줄(허락 언어가 둘 이상일 때만).
const contactLocaleRow=a=>offeredLocales().length>1&&LANG_NAMES[a.contactLocale]?[{key:k('안내와 메일 언어'),step:'who',value:LANG_NAMES[a.contactLocale],missing:'',lang:htmlLang(a.contactLocale)}]:[];

// ── 의뢰서 탭(11-13): 꼭 붙일 표시. 눌러 고르고, 고르지 않아도 넘어간다. ──
// 같은 탭의 느낌 · 과감함 · 목소리는 3판(12-05, 진단 12-03 「방향에서 고를 질문은 방향으로」)에서 의뢰서에서 뺐다. 방향 두 안이 그 고름을 담아 오고,
// 손님은 방향을 고르며 정한다. 옛 초안에 남은 값은 서버로 그대로 가고 담당자 메모(pulse-requests.mjs finishLines)에 실린다.
const noticeMore=a=>a.notice==='unsure'?`<small class="sx-small sx-q-hint">${esc(t('괜찮아요. 저희가 확인해 보고, 필요하면 그때 여쭤볼게요.'))}</small>`:!noticeOn(a)?'':`<small class="sx-small sx-q-hint">${esc(t('표시나 심의가 따로 정해진 업종이에요. 들어갈 문구와 자리를 미리 넣어 보여 드리고, 최종 문구는 확인을 받아요.'))}</small>${field({bind:'noticeText',label:t('이미 쓰시는 고지 문구나 심의 번호(선택)'),value:a.noticeText,placeholder:t('예) 늘 넣으시는 안내 문구, 받아 두신 심의 번호'),max:300})}`;
// 광고할 것의 종류에 맞는 갈래만 보인다. 종류를 바꾸기 전에 고른 갈래는 맨 앞에 그대로 둔다(고른 것이 안 보이면 풀 수도 없다).
const noticeIds=a=>{const ids=NOTICE_KINDS[a.kind]||NOTICE_KINDS.brand;return noticeOn(a)&&!ids.includes(a.notice)?[a.notice,...ids]:ids;};
// 매장 · 공간 손님에게는 카페 · 식당도 많아, 업종 전체를 묻지 않고 표시가 정해진 곳인지만 묻는다(진단 12-03 「카페에 병의원 칩」).
const noticeAsk=a=>groupOf(a.kind)?.id==='place'?t('병원이나 학원처럼 광고 표시가 정해진 곳인가요?'):t('광고에 꼭 붙여야 하는 표시가 있는 업종인가요?');
const noticeBlock=a=>`<div class="sx-sub" data-in><span class="sx-small">${esc(noticeAsk(a))}</span><div class="sx-chips" role="group" aria-label="${esc(t('꼭 붙일 표시'))}">${[...noticeIds(a).map(id=>[id,t(noticeLabel(id))]),['none',t('해당 없어요')],['unsure',t('잘 모르겠어요')]].map(([id,label])=>chip(label,a.notice===id,`data-do="notice" data-id="${esc(id)}"`)).join('')}</div><div data-notice-more>${noticeMore(a)}</div></div>`;

// 세 막의 그림 칸(11-26): 올릴 곳은 그 화면 비율의 판, 길이는 막대 길이, 사진은 작은 장 다섯.
const screenPic=item=>item.id==='screen'?'<span class="sx-stand"><span class="sx-scr is-169"></span><i></i><u></u></span>':`<span class="sx-scr is-${item.ratio.replace(':','')}"></span>`;
const LEN_BARS={s15:[25],s30:[50,25,10],s60:[100],corp:[100,50,25]};
const lenPic=pkg=>pkg.photo?'<span class="sx-shots"><i></i><i></i><i></i><i></i><i></i></span>':`<span class="sx-bars">${(LEN_BARS[pkg.id]||[50]).map(width=>`<i class="w${width}"></i>`).join('')}</span>`;
const tile=({on,attr,pic,label,note,meta='',rec=false})=>`<button type="button" class="sx-tile ${on?'is-on':''}" ${attr}><span class="sx-tile-pic" aria-hidden="true">${pic}</span><b>${esc(label)}${badge(rec)}</b>${note?`<small>${esc(note)}</small>`:''}${meta?`<span class="sx-tile-meta">${meta}</span>`:''}</button>`;
const groupPrice=group=>Math.min(...group.packages.map(id=>PACKAGES.find(item=>item.id===id)?.price).filter(Number.isFinite));
// 자료 화면의 제목 · 이름 칸 · 이름 칸 예시 · 「누가 찾나요」 칸(3판 12-05: 이름 화면을 자료 화면 맨 위로 합쳤다). 갈래마다 말이 다르다(진단 12-03 — 카페 손님에게 「이 제품은」을 묻지 않게).
const NAME_ASK={product:[k('광고할 제품을 알려 주세요'),k('제품 이름'),k('포장에 적힌 그대로'),k('이 제품은 누가, 언제 찾나요?')],place:[k('광고할 매장을 알려 주세요'),k('매장 이름'),k('간판에 적힌 그대로'),k('이 매장은 누가, 언제 찾나요?')],app:[k('광고할 서비스를 알려 주세요'),k('서비스 이름'),k('앱스토어에 적힌 그대로'),k('이 서비스는 누가, 언제 쓰나요?')],brand:[k('광고할 회사를 알려 주세요'),k('회사 이름'),k('정식 표기 그대로'),k('이 광고는 누가 보면 좋을까요?')]};
const nameAsk=a=>NAME_ASK[groupOf(a.kind)?.id||'product'];
// 「어떤 걸 골라야 할지 모르겠어요」(11-26 추천): 하시는 일 한 줄 → 맞는 갈래에 「추천」. 못 찾으면 가장 가까운 것을 고르시라고만 한다.
const guessView=guess=>guess.open?`<div class="sx-guess" data-in><input data-guess value="${esc(guess.text||'')}" maxlength="60" placeholder="${esc(t('무엇을 하시나요? 예) 강아지 옷을 팔아요'))}" aria-label="${esc(t('하시는 일'))}"><button type="button" class="sx-chip" data-do="guessgo">${esc(t('추천받기'))}</button></div><p class="sx-small sx-q-hint" data-guess-out role="status" tabindex="-1">${guess.tried?esc(guess.group?t('{group} 쪽이 맞아 보여요.',{group:t(GROUPS.find(item=>item.id===guess.group).label)}):t('딱 맞는 것을 못 찾았어요. 가장 가까운 것을 고르시면 담당자가 다시 맞춰 드려요.')):''}</p>`:`<button type="button" class="sx-link sx-small sx-q-guess-open" data-do="guessopen" data-in>${esc(t('어떤 걸 골라야 할지 모르겠어요'))}</button>`;
// 받고 싶은 날 달력(11-26): 이번 주 일요일부터 다섯 주. 지난 날은 고를 수 없고, 고른 길이의 제작 기간(PACKAGES.days)이 지난 날부터 넉넉한 날로 칠한다.
const DAY_MS=86400000;
const todayKst=()=>{const now=new Date(Date.now()+9*3600000);return Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate());};
const isoOf=time=>new Date(time).toISOString().slice(0,10);
const dayLabel=iso=>{const at=new Date(iso+'T00:00:00Z');return Number.isFinite(at.getTime())?new Intl.DateTimeFormat(intlLocale(locale()),{month:'long',day:'numeric',weekday:'long',timeZone:'UTC'}).format(at):iso;};
const needDays=a=>{const days=pkgOf(a)?.days;return days?days+PAY_LEAD:0;};
const recDay=a=>needDays(a)?isoOf(todayKst()+needDays(a)*DAY_MS):'';
function calendarView(a,page){
  const today=todayKst(),first=today-new Date(today).getUTCDay()*DAY_MS+page*35*DAY_MS,need=needDays(a);
  const months=new Intl.DateTimeFormat(intlLocale(locale()),{month:'long',timeZone:'UTC'}),last=first+34*DAY_MS;
  // 머리는 다섯 주가 걸친 달의 처음과 끝이다(「11월 ~ 1월」, 한 달 안이면 「12월」). 12-03 첫 고침은 가운데 달 하나만 적어 첫 줄의 지난달 날이
  // 그 달로 읽혔다(화면 검수 A4). 칸에는 첫 칸과 달이 바뀌는 날에 「11.29」 「12.1」처럼 달을 함께 적는다.
  const head=typeof months.formatRange==='function'?months.formatRange(new Date(first),new Date(last)):[...new Set([first,last].map(time=>months.format(new Date(time))))].join(' ~ ');
  const week=Array.from({length:7},(_,i)=>new Intl.DateTimeFormat(intlLocale(locale()),{weekday:'narrow',timeZone:'UTC'}).format(new Date(Date.UTC(2026,10,22+i))));
  const days=Array.from({length:35},(_,i)=>{const time=first+i*DAY_MS,iso=isoOf(time),n=Math.round((time-today)/DAY_MS),d=new Date(time).getUTCDate(),tag=n===0?t('오늘'):need&&n===need?t('{days}일 뒤',{days:need}):'';
    return `<button type="button" class="sx-cal-day${need&&n>=need?' is-ok':''}${tag?' has-tag':''}" data-do="day" data-id="${iso}" aria-pressed="${a.date===iso?'true':'false'}" aria-label="${esc(dayLabel(iso))}"${n<=0?' disabled':''}>${d===1||i===0?`${new Date(time).getUTCMonth()+1}.${d}`:d}${tag?`<small>${esc(tag)}</small>`:''}</button>`;}).join('');
  return `<div class="sx-cal" data-cal data-in><div class="sx-cal-head"><b>${esc(head)}</b><span><button type="button" class="sx-cal-move" data-do="calmove" data-id="-1" aria-label="${esc(t('앞 다섯 주'))}"${page<=0?' disabled':''}>‹</button><button type="button" class="sx-cal-move" data-do="calmove" data-id="1" aria-label="${esc(t('다음 다섯 주'))}"${page>=3?' disabled':''}>›</button></span></div><div class="sx-cal-grid" role="group" aria-label="${esc(t('받고 싶은 날'))}">${week.map(day=>`<span class="sx-cal-wd" aria-hidden="true">${esc(day)}</span>`).join('')}${days}</div></div>`;
}
// 확인 단계는 손님이 고친 것을 다시 찾는 줄만 둔다(11-26 세 막). 전체 의뢰서는 위 「적은 내용」에 그대로 있다.
// 받고 싶은 날은 3판(12-05)부터 이 화면에서 바로 고르므로 줄에서 뺀다.
// 핵심 세 칸(12-18)은 채워져 있으면 보낸다. 상세페이지 읽기가 미리 채운 값도 손님이 보내기 전에 한 번 보게 한다.
const REVIEW_KEYS=[k('광고할 것'),k('올릴 곳'),k('길이와 구성'),k('받은 자료'),k('마무리'),k('모델'),k('연락처')];
// 받고 싶은 날(3판 12-05 — 날짜 화면을 확인 화면에 합쳤다): 추천 날짜와 「정해진 날짜는 없어요」 두 알약을 먼저 두고, 다른 날은 접힌 달력에서 고른다.
// 추천 날짜가 아닌 날을 골라 두었거나 손님이 펼쳤으면 달력을 펼친 채 그린다. 제작 자리 한 줄도 날짜 아래에 둔다(결제 안내가 언제쯤인지와 같은 이야기라).
// 이름표와 알약만 .sx-sub에 둔다. 도움말 줄까지 .sx-sub 바로 아래에 두면 이름표 차림(굵은 흰 글)을 받는다.
const whenBlock=(a,ctx={})=>{const rec=recDay(a),open=ctx.calOpen||!!a.date&&a.date!==rec;
  return `<div class="sx-q-when" data-in><div class="sx-sub"><span class="sx-small">${esc(t('받고 싶은 날'))}</span>`+
    `<div class="sx-duo${rec?' is-picks':''}">${rec?chip(t('추천 날짜: {date}',{date:dayLabel(rec)}),!!a.date&&a.date===rec,'data-do="recdate"'):''}${chip(t('정해진 날짜는 없어요'),a.dateFree,'data-do="datefree"')}</div></div>`+
    `<details class="sx-q-cal" data-cal-box${open?' open':''}><summary class="sx-small">${esc(t('달력에서 고르기'))}</summary>${calendarView(a,ctx.page||0)}</details>`+
    `<p class="sx-small sx-q-advice" data-date-advice role="status"></p>`+
    (ctx.seat?`<p class="sx-small sx-q-seat">${esc(seatText(ctx.seat))}</p>`:'')+`</div>`;};
const reviewRows=(a,hasModel,hadInactive=false,paid=false)=>briefRows(a,{paid}).filter(item=>(REVIEW_KEYS.includes(item.key)||(item.key===k('무엇으로')&&!!a.win)||(item.key===k('남길 것')&&!!a.oneThing)||(item.key===k('믿게 할 사실')&&!!a.facts)||(item.key===k('보고 나서')&&!!a.action))&&(item.key!==k('모델')||hasModel&&(a.modelChoice||a.models.length||hadInactive)));
// 단계의 그림(12-04 하늘 한 벌 — docs/디자인/PULSE고객앱_다시짓기_20261203/하늘_짓기.md): 모든 단계의 바탕은 하늘 사진 한 장이다.
// 고르기 단계 왼쪽에는 남긴 작품 「시스루」의 한 장면(11-26 결정: 내린 작품은 쓰지 않는다), 보내기 단계에는 고른 날이 선다. 11-26 세 막의 솔리오와 문 장면은 걷었다.
const EXAMPLE_AD='./assets/request/still-opalin.webp';
const stageMedia=()=>`<div class="sx-q-media" aria-hidden="true"><figure class="sx-q-ex"><img src="${EXAMPLE_AD}" alt="" width="960" height="1706" decoding="async"><figcaption class="sx-small" data-ex-note>${prose(t('저희가 만든 뮤직비디오 「시스루」의 한 장면이에요'))}</figcaption></figure><p class="sx-q-skydate" data-sky-date></p></div>`;
// 메일 주소 오타(11-26): 흔한 메일 주소와 한두 글자만 다르면 고친 주소를 돌려준다.
// 끝이 두 글자 나라 주소(hotmail.ca · outlook.cl)는 .com과 두 글자만 달라도 실제 주소라, 두 글자 차이로는 고치지 않는다(11-27 후속 P2).
const MAIL_DOMAINS=['gmail.com','naver.com','daum.net','hanmail.net','kakao.com','nate.com','outlook.com','icloud.com','hotmail.com','yahoo.com']; // i18n-skip
const MAIL_OK=new Set([...MAIL_DOMAINS,'mail.com','me.com','live.com','msn.com','aol.com','gmx.com','proton.me','protonmail.com','korea.com','hanmir.com','ymail.com','email.com']); // i18n-skip
const editDistance=(x,y)=>{const row=Array.from({length:y.length+1},(_,j)=>j);for(let i=1;i<=x.length;i++){let prev=row[0];row[0]=i;for(let j=1;j<=y.length;j++){const keep=row[j];row[j]=Math.min(row[j]+1,row[j-1]+1,prev+(x[i-1]===y[j-1]?0:1));prev=keep;}}return row[y.length];};
export const mailSuggest=value=>{const m=/^([^@\s]+)@([^@\s]+)$/.exec(String(value||'').trim());if(!m)return '';const domain=m[2].toLowerCase();if(MAIL_OK.has(domain))return '';const parts=domain.split('.'),same=parts.length===2&&(parts[1].length>2||parts[1]==='co')&&MAIL_DOMAINS.find(item=>item.split('.')[0]===parts[0]);if(same)return `${m[1]}@${same}`;const best=MAIL_DOMAINS.map(item=>[item,editDistance(domain,item)]).sort((x,y)=>x[1]-y[1])[0];return best[1]===1||best[1]===2&&domain.length>=9&&!/\.[a-z]{2}$/.test(domain)?`${m[1]}@${best[0]}`:'';};
// 같은 이름(11-26 중복 확인): 이 기기에서 보낸 의뢰의 이름과 날을 남겨 두고(최근 20개 · 이 브라우저에만), 같은 이름을 다시 쓰면 그 날을 알린다.
const SENT_KEY='pulse-sent-requests';
const nameKey=value=>String(value||'').toLowerCase().replace(/[\s·.,'"「」()\-]/g,'');
function sentBefore(name){const key=nameKey(name);if(key.length<2)return '';try{const hit=(JSON.parse(localStorage.getItem(SENT_KEY)||'[]')||[]).find(item=>item?.key===key);if(!hit)return '';const at=new Date(hit.at);return Number.isFinite(at.getTime())?new Intl.DateTimeFormat(intlLocale(locale()),{month:'long',day:'numeric'}).format(at):'';}catch{return '';}}
// 12-14 새 의뢰서(request-draft.mjs)도 보낸 뒤 같은 기록을 남긴다(같은 이름 알림이 두 의뢰서에서 같게 돈다).
export function rememberSent(name,at){const key=nameKey(name);if(key.length<2)return;try{const list=(JSON.parse(localStorage.getItem(SENT_KEY)||'[]')||[]).filter(item=>item?.key!==key);list.unshift({key,at:at||new Date().toISOString()});localStorage.setItem(SENT_KEY,JSON.stringify(list.slice(0,20)));}catch{}}
// 마무리 「추천대로」의 목록(11-26 세 막, 설계 검토). 맡기는 것은 저희 기본값으로, 손님이 「직접」에서 이미 고른 것(느낌 · 과감함 · 목소리 · 화면 글자)은 「고르신 그대로」 보인다 —
// 담당자 제작 메모(서버 pulse-requests.mjs finishLines · carryToStrategy)가 그 고름을 그대로 옮기므로, 손님이 본 목록과 메모가 같다. 사진 주문에는 마지막 화면 · 문구가 없고 첫 장으로 맞춘다.
// 세 번째 칸이 참이면 값은 손님이 쓴 글(번역하지 않는다).
export const recList=(a,photo,ctx={})=>{
  const win=FEEL_LABELS[a.win],bold=BOLD.find(item=>item.id===a.bold),voice=!photo&&VOICES.find(item=>item.id===a.voice);
  return [...(photo?[]:[[k('마지막 화면'),k('로고 + 한 줄')],[k('문구 한 줄'),k('담당자가 써서 미리 보여 드려요')]]),
    [k('느낌'),win||(photo?k('첫 장을 먼저 보여 드리고 맞춰요'):k('두 가지 안으로 미리 제안해요'))],
    ...(bold?[[k('과감함'),bold.label]]:[]),...(voice?[[k('목소리'),voice.label]]:[]),...(a.screenText?[[k('화면 글자'),a.screenText.split('\n')[0],true]]:[]),
    [k('나올 모델'),a.modelChoice==='persona'?k('내 모델에서 고르신 모델'):a.modelChoice==='custom'?k('요청하신 맞춤 인물'):a.models.length?k('고르신 모델'):k('저희가 골라 먼저 보여 드려요')]];
};
// 60초 진단(studio-fit)에서 이어받은 느낌은 값이 있을 때만 고치거나 비울 수 있게 보인다(일반 의뢰서는 묻지 않는다).
// 진단에서 넘어온 참고 연출(oneThing)은 12-18부터 핵심 세 칸의 「기억했으면 하는 한 가지」 칸에서 고친다(coreBlock).
function fitCarryBlock(a){
  const feelChips=a.win?Object.entries(FEEL_LABELS).map(([id,label])=>chip(t(label),a.win===id,`data-do="fitfeel" data-id="${id}"`)).join(''):'';
  return feelChips?`<div class="sx-sub" data-in><span class="sx-small">${esc(t('느낌(다시 누르면 비워요)'))}</span><div class="sx-chips" role="group" aria-label="${esc(t('느낌'))}">${feelChips}</div></div>`:'';
}
// 핵심 세 칸(12-18, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/초대손님_상세페이지읽기_설계_20261218.md 4절): 제작 설계의 필수 세 칸
// (기억했으면 하는 한 가지 → primaryPromise, 믿게 할 사실 → evidence1, 보고 나서 → desiredAction)을 마무리 장 맨 위에 늘 보인다.
// 상세페이지에서 읽은 한마디가 있으면 칸 아래 고르는 단추로 둔다(ctx.readLines). 비워 보내도 담당자가 써서 미리 보여 준다.
// 보고 나서 칩은 ctx.action(비어 있으면 갈래 기본값까지 푼 행동)으로 켠다. 답에는 손님이 누른 값만 남는다(설계 검토 1절 나).
function coreBlock(a,ctx={}){
  const lines=(ctx.readLines||[]).filter(Boolean);
  return field({bind:'oneThing',label:t('보는 사람이 기억했으면 하는 한 가지'),value:a.oneThing,placeholder:t('예) 집에 가는 길에 들르기 좋은 동네 카페'),help:ctx.custom?t('광고가 끝나도 남았으면 하는 말이에요. 화면에 그대로 넣을 글은 아래 「꼭 들어갈 말」에 적어 주세요.'):t('광고가 끝나도 남았으면 하는 말이에요.'),max:300})+
    (lines.length?`<div class="sx-chips sx-core-lines" role="group" aria-label="${esc(t('읽어 온 한마디'))}" data-in>${lines.map((line,i)=>chip(line,a.oneThing===line,`data-do="coreline" data-id="${i}"`)).join('')}</div>`:'')+
    field({bind:'facts',label:t('믿게 할 사실'),value:a.facts,placeholder:t('예) 누적 판매 12만 개, ○○ 인증'),rows:2,max:300})+
    `<div class="sx-sub" data-in><span class="sx-small">${esc(t('보고 나서 무엇을 하면 좋을까요?'))}</span><div class="sx-chips" role="group" aria-label="${esc(t('보고 나서 무엇을 하면 좋을까요?'))}">${ACTIONS.map(item=>chip(t(item.label),(ctx.action??a.action)===item.id,`data-do="action" data-id="${item.id}"`)).join('')}</div></div>`;
}
// 방 안 의뢰서 첫 장의 읽기(12-18). 진행 세 줄과 못 읽은 까닭은 공개 새 의뢰서(request-draft.mjs)와 같은 뜻을 이 의뢰서 말투로 쓴다.
const READ_LIMIT_MS=35000;
const READ_STEPS=Object.freeze([k('페이지 열기'),k('사진과 이름 읽기'),k('특징과 한마디 고르기')]);
const READ_WHY=Object.freeze({
  blocked:k('이 쇼핑몰은 바깥에서 내용을 읽는 것을 막아 두었어요.'),timeout:k('페이지가 열리는 데 너무 오래 걸렸어요.'),busy:k('지금 읽기 요청이 몰려 있어요.'),
  unreachable:k('연결이 잠시 불안정해 읽지 못했어요.'),http_404:k('그 주소에서 페이지를 찾지 못했어요.'),address:k('주소에 닿지 못했어요. 주소를 한 번 더 확인해 주세요.'),
  empty:k('이 페이지에서는 제품 정보를 찾지 못했어요.'),
});
const readWhy=code=>/^http_(40[13]|429)$/.test(code)?'blocked':['network','dns','private','redirects'].includes(code)?'address':Object.hasOwn(READ_WHY,code)?code:'empty';
// 스마트스토어 · 쿠팡처럼 바깥 읽기를 늘 막는 쇼핑몰은 기다리지 않고 바로 「직접 적기」로 잇는다(공개 새 의뢰서의 CAPTURE_FIRST와 같은 목록).
const READ_BLOCKED=/(^|\.)(smartstore\.naver\.com|brand\.naver\.com|coupang\.com)$/i;
const hostOf=url=>{try{return new URL(url).hostname.replace(/^www\./,'');}catch{return '';}};
// 첫 장 주 단추가 할 일(설계 검토 1절 가): 단추의 말(pageNextLabel)과 하는 일(actions.next)이 이 하나만 본다.
// reading 읽는 중, read 아직 읽거나 해 보지 않은 주소, next 읽어 왔거나 해 본 주소, empty 주소 없음.
export const pageIntent=(r,raw)=>{const url=String(raw||'').trim();return r?.phase==='reading'?'reading':r?.phase!=='done'&&url&&url!==r?.url?'read':url||r?.phase==='done'?'next':'empty';};
// 읽어 온 것: 읽기가 붙인 사진(정면 사진 넷까지와 로고)과 이름 · 종류 · 특징 · 한마디. 이름과 종류는 지금 답에서 읽어 손님이 고친 것도 그대로 보인다.
function readGot(a,r){
  // 읽은 사진은 갈래에 맞는 사진 칸(정면, 공간, 화면, 장면)과 로고 칸에 붙는다. 어느 칸이든 읽어 온 것만 사진 먼저, 로고 나중으로 보인다.
  const page=Object.entries(a.slots||{}).flatMap(([id,slot])=>(slot.files||[]).map(file=>({...file,logo:id==='logo'}))).filter(file=>file.source==='page'&&file.preview);
  const shots=[...page.filter(file=>!file.logo),...page.filter(file=>file.logo)].slice(0,5),kind=kindOf(a);
  const rows=[[k('제품'),[a.name||r.name,kind&&t(kind.label)].filter(Boolean).join(', ')],[k('특징'),(r.feats||[]).filter(Boolean).slice(0,4).join(', ')],[k('한마디'),r.lines?.[0]?.t||'']].filter(([,value])=>value);
  return (shots.length?`<div class="sx-read-shots" data-in>${shots.map(file=>`<img src="${esc(file.preview)}" alt="" loading="lazy" decoding="async">`).join('')}</div>`:`<p class="sx-small sx-read-none" data-in>${esc(t('사진은 찾지 못했어요. 자료 장에서 올려 주세요.'))}</p>`)+
    `<dl class="sx-rec" data-in>${rows.map(([key,value])=>`<div><dt>${esc(t(key))}</dt><dd>${prose(value,9.5)}</dd></div>`).join('')}</dl>`;
}
const views={
  // 방 안 의뢰서 첫 장(12-18 초대 손님, 설계 3절): 상세페이지 주소를 읽어 의뢰서를 미리 채운다. 주 단추가 읽기와 넘기기를 함께 맡는다(updateNext).
  // ctx.read: {phase:'ask'|'reading'|'done'|'failed', url, at, reason, result}. 못 읽어도 다음 장부터 직접 적고, 넣은 주소는 자료의 주소 칸으로 남는다.
  page(a,step,i,n,ctx={}){
    const r=ctx.read||{};
    if(r.phase==='reading')return ask(step,i,n,t('상세페이지를 읽고 있어요'),hostOf(r.url),
      `<ol class="sx-read-steps" data-read-steps data-in>${READ_STEPS.map((label,at)=>`<li class="${at<(r.at||0)?'is-done':at===(r.at||0)?'is-now':''}">${esc(t(label))}</li>`).join('')}</ol>`+
      `<div class="sx-chips" data-in><button type="button" class="sx-link sx-small" data-do="readstop">${esc(t('멈추기'))}</button></div>`);
    if(r.phase==='done'&&r.result)return ask(step,i,n,t('상세페이지에서 읽어 왔어요'),t('틀린 곳은 다음 장들에서 바로 고치시면 돼요.'),readGot(a,r.result)+
      `<div class="sx-chips" data-in><button type="button" class="sx-link sx-small" data-do="readagain">${esc(t('다른 주소로 다시 읽기'))}</button></div>`);
    // 시간 넘김, 붐빔, 연결 끊김처럼 잠시 못 읽은 주소는 같은 주소로 한 번 더 읽을 수 있다. 주 단추는 그대로 다음 장으로 간다(설계 검토 2절).
    const retry=r.phase==='failed'&&['timeout','busy','unreachable'].includes(r.reason)?`<div class="sx-chips" data-in><button type="button" class="sx-link sx-small" data-do="readretry">${esc(t('다시 읽기'))}</button></div>`:'';
    const fail=r.phase==='failed'?`<div class="sx-q-note" role="status" data-read-fail data-in><b>${esc(t('이 주소는 읽지 못했어요'))}</b><p class="sx-small">${esc(t(READ_WHY[r.reason]||READ_WHY.empty))} ${esc(t('다음 장부터 직접 적어 주시면 돼요. 넣으신 주소는 담당자가 열어 볼게요.'))}</p></div>`:'';
    return ask(step,i,n,t('상세페이지 주소가 있으면 먼저 넣어 주세요'),t('사진과 특징을 읽어 의뢰서를 미리 채워 드려요. 틀린 곳만 고치시면 돼요.'),
      fail+retry+field({bind:'pageUrl',label:t('스마트스토어나 홈페이지, 인스타그램 주소'),value:a.pageUrl,placeholder:'https://',help:t('주소가 없으면 비워 두고 넘어가셔도 돼요.'),type:'url',max:1000,big:true}));
  },
  what(a,step,i,n,ctx={}){
    /* 12-18 결제가 확인된 의뢰서(크몽 주문으로 연 방 포함)는 갈래 카드에 「…부터」 가격을 보이지 않는다. 이미 낸 손님에게 값을 다시 묻는 것처럼 읽히지 않게. */
    const group=ctx.group||groupOf(a.kind)?.id||(a.pendingProduct?'product':''),guess=ctx.guess||{},product=GROUPS[0];
    return ask(step,i,n,t('무엇을 만들까요?'),t('고르신 것에 따라 준비하실 것이 달라져요.'),
      `<div class="sx-rows is-groups" role="radiogroup" aria-label="${esc(t('만들 것'))}">${GROUPS.map((item,index)=>row({i:index,label:t(item.label),note:t(item.note),on:group===item.id,rec:guess.tried&&guess.group===item.id,attr:`data-do="group" data-id="${item.id}"`,meta:ctx.paid?'':`<span class="sx-small">${esc(t('{price}부터',{price:price(groupPrice(item))}))}</span>`})).join('')}</div>`+
      (group==='product'?`<div class="sx-sub" data-in data-kind-more><span class="sx-small">${esc(t('어떤 제품인가요?'))}</span><div class="sx-chips" role="group" aria-label="${esc(t('제품 업종'))}">${product.kinds.map(id=>chip(t(KINDS.find(item=>item.id===id).label),a.kind===id,`data-do="kind" data-id="${id}"`)).join('')}</div></div>`:'')+
      guessView(guess));
  },
  where(a,step,i,n,ctx={}){
    /* 12-18 결제가 확인된 구성(크몽 주문으로 연 방 포함)은 그 구성 하나만 값 없이 보이고, 추천 · 사진 상품 권유를 빼서 다시 고르는 장처럼 읽히지 않게 한다. 서버와 package()가 바꾸기를 막는 것은 그대로다. */
    const locked=ctx.paidPackage||'';
    const group=groupOf(a.kind)||GROUPS[0],ids=locked?[locked]:[...new Set([...(a.package&&a.package!=='ask'&&!group.packages.includes(a.package)?[a.package]:[]),...group.packages])],pkgs=ids.map(id=>PACKAGES.find(item=>item.id===id)).filter(Boolean);
    const shape=item=>item.ratio==='9:16'?t('세로 화면'):item.ratio==='1:1'?t('정사각 화면'):t('가로 화면');
    return ask(step,i,n,locked?t('어디에 올릴까요?'):t('어디에 올리고, 얼마나 길게 할까요?'),locked?t('결제하신 구성 그대로 만들어요.'):t('모르시면 추천대로 두셔도 돼요.'),
      `<p class="sx-small sx-q-sub" data-in>${esc(t('올릴 곳(여러 곳을 고를 수 있어요)'))}</p><div class="sx-tiles is-four" data-in role="group" aria-label="${esc(t('올릴 곳'))}">${CHANNELS.map(item=>tile({on:a.channels.includes(item.id),attr:`data-do="channel" data-id="${item.id}" aria-pressed="${a.channels.includes(item.id)?'true':'false'}"`,pic:screenPic(item),label:t(item.label),note:shape(item),rec:group.channel===item.id})).join('')}</div>`+
      `<p class="sx-small sx-q-sub" data-in>${esc(locked?t('결제하신 구성'):t('길이'))}</p><div class="sx-tiles${pkgs.length===4?' is-four':''}" data-in role="radiogroup" aria-label="${esc(locked?t('결제하신 구성'):t('길이와 구성'))}">${pkgs.map(item=>tile({on:a.package===item.id,attr:`data-do="package" data-id="${item.id}" role="radio" aria-checked="${a.package===item.id?'true':'false'}"`,pic:lenPic(item),label:t(item.label),note:t(item.title),meta:`${locked?'':`<span class="sx-small">${esc(priceText(item))}</span>`}<span class="sx-small sx-row-terms">${esc(termsOf(item))}</span>`,rec:!locked&&group.package===item.id})).join('')}</div>`+
      (locked?'':`<p class="sx-small sx-q-why" data-in>${esc(t(group.why))}</p>`)+
      (!locked&&pkgs.some(item=>item.photo)?`<p class="sx-small sx-q-starter" data-in>${esc(t('영상이 처음이라 부담되시면 사진 상품으로 제품 느낌부터 먼저 확인해 보실 수 있어요. 첫 장을 먼저 보신 뒤 나머지를 만들어요.'))}</p>`:'')+
      `<label class="sx-tick" data-in><input type="checkbox" data-bind="paid" ${a.paid?'checked':''}><span>${esc(t('광고비를 써서 돌릴 거예요'))}</span><small class="sx-small">${esc(t('심사에 필요한 표시와 규격까지 함께 챙겨 드려요.'))}</small></label>`);
  },
  // 광고할 것(3판 12-05): 이름 화면(칸 하나)을 자료 화면 맨 위로 합쳤다. 이름 → 주소 → 파일 칸 차례라, 주소만 적은 손님은 사진 칸이 「있으면」으로 바뀐 것을 바로 본다.
  files(a,step,i,n,ctx={}){
    const [q,label,hint]=nameAsk(a);
    return ask(step,i,n,t(q),t('이름과 주소만 있어도 시작할 수 있어요. 로고와 사진은 AI로 다시 그리지 않고 보내 주신 원본을 그대로 얹어요. 지금 없는 건 나중에 보내도 돼요.'),
      field({bind:'name',label:t(label),value:a.name,placeholder:t(hint),help:t('광고 첫 화면에 이 이름이 나와요.'),max:120,big:true})+
      (ctx.sameName?`<div class="sx-q-note" data-same-name data-in role="status" tabindex="-1"><b>${esc(t('{date}에 같은 이름으로 보낸 의뢰가 있어요',{date:ctx.sameName}))}</b><p class="sx-small">${esc(t('같은 광고라면 받으신 메일의 링크로 그 프로젝트 방에서 이어 가시면 돼요. 다른 광고라면 새 의뢰로 계속하세요.'))}</p><button type="button" class="sx-chip" data-do="nameok">${esc(t('새 의뢰로 계속'))}</button></div>`:'')+
      field({bind:'pageUrl',label:t('스마트스토어나 홈페이지, 인스타그램 주소'),value:a.pageUrl,placeholder:'https://',help:t('여기서 볼 수 있는 사진과 설명은 다시 보내지 않으셔도 돼요.'),type:'url',max:1000})+
      slotsArea(a)+
      ((KINDS.find(item=>item.id===a.kind)?.group||'product')==='product'?field({bind:'size',label:t('손에 들면 어느 정도 크기인가요?'),value:a.size,placeholder:t('예) 355ml 캔, 손바닥 안에 들어와요'),max:120}):'')+
      field({bind:'driveUrl',label:t('파일이 크면 드라이브 링크로'),value:a.driveUrl,placeholder:'https://',type:'url',max:1000}));
  },
  // 마무리(11-26): 기본은 「추천대로」 — 고를 것을 저희가 맡는다. 「직접 고를게요」를 누르면 마지막 화면 · 꼭 들어갈 말 · 꼭 붙일 표시가 열리고,
  // 옛 의뢰서의 나머지 칸(누가 찾는지 · 믿게 할 사실 · 보고 나서 · 자주 걸리는 말 · 참고 광고)은 그 아래 접힌 칸에 그대로 둔다(직원이 쓰는 답이라 지우지 않는다).
  // 꼭 붙일 표시는 법으로 정한 업종이 있어 추천대로여도 묻는다.
  // 3판(12-05, 진단 12-03 「같은 질문 세 번」): 문구 한 줄 · 바뀌면 안 되는 표기 · 딱 하나만 남긴다면을 「꼭 들어갈 말」 한 칸(screenText — 담당자 사실 확인까지 이어지는 칸)으로 합쳤다.
  // 느낌 · 과감함 · 목소리는 방향 두 안을 보고 고르는 편이 쉬워 뺐다(위 「의뢰서 탭」). 끝 문구(endLine)와 남길 한 가지(oneThing)는 옛 초안 값만 서버로 간다.
  more(a,step,i,n,ctx={}){
    const photo=!!pkgOf(a)?.photo;
    // 12-18 핵심 세 칸: 추천대로여도 세 칸은 맨 위에 보이고, 그 아래 「나머지는 추천대로」 목록이 선다.
    if(a.finish!=='custom')return ask(step,i,n,t('광고의 중심만 확인해 주세요'),t('비워 두셔도 담당자가 써서 미리 보여 드려요. 나머지는 아래처럼 추천대로 정해요.'),
      coreBlock(a,ctx)+
      field({bind:'audience',label:t('누가 보나요? (선택)'),value:a.audience,placeholder:t('예) 운동 끝나고 목마른 20대, 출근 전 시간이 없는 직장인'),max:300})+
      `<p class="sx-small sx-rec-head" data-in>${esc(t('나머지는 추천대로'))}</p>`+
      `<dl class="sx-rec" data-in>${recList(a,photo,ctx).map(([key,value,own])=>`<div><dt>${esc(t(key))}</dt><dd>${prose(own?value:t(value),9.5)}</dd></div>`).join('')}</dl>`+
      `<div class="sx-chips" data-in><button type="button" class="sx-link sx-small" data-do="finish" data-id="custom">${esc(t('직접 고를게요'))}</button>${a.win?`<button type="button" class="sx-link sx-small" data-do="clearfit">${esc(t('미리 채운 느낌 비우기'))}</button>`:''}</div>`+noticeBlock(a));
    const watch=WATCH_WORDS[a.kind]||WATCH_WORDS.brand,ref=a.refs[0]||{url:'',points:[],why:''};
    // 사진 주문에는 방향 두 안도 목소리도 없고 첫 장을 먼저 보여 드린다(3판 검수 A1 · P1, 추천 목록 · 확인 화면과 같은 약속).
    return ask(step,i,n,t('원하시는 것만 골라 주세요'),photo?t('비워 두신 것은 저희가 골라 첫 장으로 먼저 보여 드려요.'):t('비워 두신 것은 저희가 골라 보여 드려요. 느낌과 목소리는 방향 두 안을 보신 뒤에 정하셔도 돼요.'),
      coreBlock(a,{...ctx,custom:true})+
      (photo?'':`<div class="sx-sub" data-in><span class="sx-small">${esc(t('마지막 화면'))}</span><div class="sx-chips" role="group" aria-label="${esc(t('마지막 화면'))}">${ENDS.map(item=>chip(t(item.label),a.endCard===item.id,`data-do="end" data-id="${item.id}"`)).join('')}</div></div>`)+
      fitCarryBlock(a)+
      // 옛 초안에 적어 둔 끝 문구는 요약과 서버로 가므로, 값이 있을 때만 그 칸을 남겨 고치거나 지울 수 있게 한다(3판 검수 P2).
      // 「로고만」이면 쓰이지 않아 숨겨 두고, 「마지막 화면」 알약을 바꾸면 actions.end가 같이 켜고 끈다(3판 다시 검수 P2). .sx-field의 display가 hidden을 이기므로 감싼 div에 단다.
      (!photo&&a.endLine?`<div data-end-line${a.endCard==='logo'?' hidden':''}>${field({bind:'endLine',label:t('문구 한 줄(비워 두면 담당자가 써요)'),value:a.endLine,max:80})}</div>`:'')+
      field({bind:'screenText',label:t('꼭 들어갈 말'),value:a.screenText,placeholder:t('예) 2,500원, 12월 한정, 한 캔에 맛이 다섯 번 바뀐다'),help:t('적어 주신 글은 한 글자도 바꾸지 않고 넣어요. 비워 두시면 담당자가 써서 미리 보여 드려요.'),rows:2,max:300})+
      noticeBlock(a)+
      // sx-q-more(12-03): 방 머리 「더 보기」 차림(.sx-more — 절대 위치 · 검은 판)과 이름이 같아 넓은 화면에서는 칩 위 검은 상자로, 휴대폰에서는 「다음」 밑에 깔려 열리지 않았다.
      `<details class="sx-q-more" data-in><summary class="sx-small">${esc(t('더 알려 주실 것(선택)'))}</summary>`+
        field({bind:'audience',label:t(nameAsk(a)[3]),value:a.audience,placeholder:t('예) 운동 끝나고 목마른 20대, 출근 전 시간이 없는 직장인'),rows:2,max:300})+
        `<div class="sx-sub"><span class="sx-small">${esc(t('업종마다 자주 걸리는 말이에요. 쓰면 안 되는 말을 눌러 주세요.'))}</span><div class="sx-chips">${watch.map(word=>chip(claimText(word),a.avoid.includes(word),`data-do="avoid" data-id="${esc(word)}"`)).join('')}</div></div>`+
        field({bind:'avoidNote',label:t('그 밖에 쓰면 안 되는 말'),value:a.avoidNote,placeholder:t('예) 경쟁사 이름, 이제 쓰지 않는 제품 이름'),max:300})+
        field({bind:'refUrl',label:t('이런 광고면 좋겠어요(링크)'),value:ref.url,placeholder:'https://',type:'url',max:1000})+
        `<div class="sx-sub"><span class="sx-small">${esc(t('그 광고의 어디가 좋았나요?'))}</span><div class="sx-chips">${referencePoints(photo,ref.points).map(point=>chip(t(point),ref.points.includes(point),`data-do="refpoint" data-id="${esc(point)}"`)).join('')}</div></div>`+
        field({bind:'avoidFeel',label:t('이런 느낌은 피해 주세요(선택)'),value:a.avoidFeel,placeholder:t('예) 홈쇼핑 같은 느낌, 과한 표정'),max:200})+
      `</details>`+
      `<button type="button" class="sx-link sx-small" data-do="finish" data-id="rec" data-in>${esc(t('추천대로 할게요'))}</button>`);
  },
  // ctx(판 3): {flags:{request,real} — 서버가 허락한 맞춤 인물 스위치, photos — 인물 사진을 받는 길(공개 의뢰서)}. 스위치가 꺼져 있으면 판 3 전과 같은 화면이다.
  model(a,step,i,n,ctx={}){
    return ask(step,i,n,t('누가 나올까요?'),t(ctx.flags?.request?MODEL_LEAD_CUSTOM:MODEL_LEAD_ROSTER),
      `${ctx.flags?.request?customAppeal(a,ctx):''}<div class="sx-chips" data-in role="group" aria-label="${esc(t('모델을 어떻게 정할지'))}">${a.modelChoice==='persona'?chip(pickedLabel(a),true,'data-do="modelchoice" data-id="persona"'):''}${chip(t('추천해 주세요'),a.modelChoice==='ask','data-do="modelchoice" data-id="ask"')}${chip(t('사람 없이 제품만'),a.modelChoice==='none','data-do="modelchoice" data-id="none"')}</div>`+
      modelDetail(a,ctx));
  },
  who(a,step,i,n,ctx={}){
    return ask(step,i,n,t('누구에게 연락드릴까요?'),'',
      `<div class="sx-duo">${field({bind:'contactName',label:t('성함'),value:a.contactName,auto:'name',max:80})}${field({bind:'company',label:t('회사나 브랜드(선택)'),value:a.company,auto:'organization',max:120})}</div>`+
      `<div class="sx-duo">${field({bind:'email',label:t('이메일'),value:a.email,type:'email',auto:'email',max:254,disabled:!!ctx.sending})}${field({bind:'phone',label:t('휴대폰(선택)'),value:a.phone,type:'tel',auto:'tel',max:30})}</div>`+
      `<p class="sx-small sx-q-hint sx-q-mailfix" data-mail-fix role="status" hidden></p>`+
      `<div class="sx-sub" data-in><span class="sx-small">${esc(t('최종 확인은 누가 하나요?'))}</span><div class="sx-chips">${chip(t('제가 정해요'),a.approver==='one','data-do="approver" data-id="one"')}${chip(t('여러 명이 봐요'),a.approver==='many','data-do="approver" data-id="many"')}</div><div data-approver-more>${approverMore(a)}</div></div>`+
      contactLocaleView(a));
  },
  review(a,step,i,n,ctx={}){
    // 보고 나서 줄은 보낼 값(ctx.action)으로 보인다. 확인 장에 보인 행동과 실제로 보내는 행동이 같다(설계 검토 3절).
    const rows=withPersonaRow(a,[...reviewRows({...a,action:ctx.action??a.action},ctx.hasModel,ctx.hadInactiveModels,!!ctx.paid),...contactLocaleRow(a)],ctx);
    return ask(step,i,n,t('이대로 보낼까요?'),pkgOf(a)?.photo?t('보내 주시면 저희가 내용을 확인하고 첫 장을 먼저 보내 드려요. 첫 장으로 방향을 맞춘 뒤 나머지 사진을 만들어요.'):t('보내 주시면 저희가 내용을 확인하고 방향 두 안과 값 · 받으실 날을 보내 드려요. 영상을 만들기 전에 방향 · 글 콘티 · 컷마다 장면 이미지를 먼저 보여 드리고, 확인하시기 전에는 영상을 만들지 않아요.'),
      `<div class="sx-q-brief" data-in>${rows.map(item=>`<div class="sx-brief-row ${item.missing?'is-missing':''}"><span class="sx-small">${esc(t(item.key))}</span><span class="sx-brief-val"${item.lang?` lang="${item.lang}"`:''}>${item.missing?`<em>${esc(t(item.missing))}</em>`:prose(item.value,9.5)}</span><button type="button" class="sx-small sx-brief-edit" data-do="goto" data-id="${item.step}" aria-label="${esc(t('{label} 고치기',{label:t(item.key)}))}">${esc(t('고치기'))}</button></div>`).join('')}</div>`+
      whenBlock(a,ctx)+
      `${dueLine(a,ctx)}${a.modelChoice==='custom'?`<p class="sx-small sx-q-due" data-in>${esc(t('맞춤 인물 값은 검토한 뒤 따로 견적을 보내 드려요. 견적을 확인하시기 전에는 비용이 생기지 않아요.'))}</p>`:a.modelChoice==='persona'?`<p class="sx-small sx-q-due" data-in>${esc(t('내 모델로 의뢰하면 사진을 다시 보내지 않아도 돼요. 이번 광고에 쓸 범위는 담당자가 정리해 따로 확인받아요.'))}</p>`:''}`+
      `<label class="sx-tick" data-in><input type="checkbox" data-bind="consent" ${a.consent?'checked':''}><span>${esc(t('이 내용과 연락처를 의뢰 확인과 제작에 쓰는 데 동의해요'))}</span><small class="sx-small">${esc(t('제작으로 이어지지 않으면 90일 뒤 지워요.'))}</small></label>`+
      `<label class="sx-tick" data-in><input type="checkbox" data-bind="rights" ${a.rights?'checked':''}><span>${esc(t('보내는 사진 · 로고 · 음악 · 문구를 쓸 권리가 있어요'))}</span><small class="sx-small">${esc(pkgOf(a)?.photo?(ctx.flags?.real?t('사진 속 사람은 모두 AI로 만들어요. 실제 인물은 출연하실 분의 동의를 확인한 뒤에만 만들어요.'):t('사진 속 사람은 모두 AI로 만들어요. 실존 인물을 닮게 만드는 요청은 받지 않아요.')):ctx.flags?.real?t('영상 속 사람과 목소리는 모두 AI로 만들어요. 실제 인물은 출연하실 분의 동의를 확인한 뒤에만 만들어요.'):t('영상 속 사람과 목소리는 모두 AI로 만들어요. 실존 인물을 닮게 만드는 요청은 받지 않아요.'))}</small></label><label class="sx-tick is-optional" data-in><input type="checkbox" data-bind="marketingConsent" ${a.marketingConsent?'checked':''}${ctx.sending?' disabled':''}><span>${prose(t('제작 완료 후 후속 활용 안내와 새 소식을 메일로 받아 볼게요 (선택)'))}</span><small class="sx-small">${esc(t('고르지 않으셔도 접수와 제작은 똑같이 진행돼요.'))}</small></label><p class="sx-small sx-q-terms" data-in>${prose(ctx.prepaid&&a.package==='photo'?t('크몽에서 먼저 결제하신 주문이라 첫 장을 확인하신 뒤 나머지 사진을 만들어요.')+' '+t('첫 장을 승인하시기 전에 그만두시면 전액 돌려드리고, 나머지 장을 만들기 시작한 뒤에는 맞춤 제작이라 환불 대신 수정 횟수 안에서 고쳐 드려요. 완성한 사진은 공개하신 뒤에 SYNK PULSE 작품으로 소개할 수 있어요. 원하지 않으시면 담당자에게 알려 주세요.'):a.package==='photo'?t('결제는 첫 장을 보신 뒤에 해요. 결제 안내는 그때 담당자가 「내 광고 방」에 남겨 드려요. 첫 장을 승인하시기 전에 결제하셨다면 그만두실 때 전액 돌려드리고, 나머지 장을 만들기 시작한 뒤에는 맞춤 제작이라 환불 대신 수정 횟수 안에서 고쳐 드려요. 완성한 사진은 공개하신 뒤에 SYNK PULSE 작품으로 소개할 수 있어요. 원하지 않으시면 담당자에게 알려 주세요.'):ctx.prepaid?t('크몽에서 먼저 결제하신 주문이라 글 콘티를 확인하신 뒤 바로 장면 이미지를 만들어요.')+' '+t('장면 이미지를 확정하시기 전에 그만두시면 전액 돌려드리고, 제작을 시작한 뒤에는 맞춤 제작이라 환불 대신 수정 횟수 안에서 고쳐 드려요. 완성한 광고는 공개하신 뒤에 SYNK PULSE 작품으로 소개할 수 있어요. 원하지 않으시면 담당자에게 알려 주세요.'):t('결제는 글 콘티를 보신 뒤에 해요. 결제 안내는 그때 담당자가 「내 광고 방」에 남겨 드려요. 결제 뒤 장면 이미지를 확정하시기 전에 그만두시면 전액 돌려드리고, 제작을 시작한 뒤에는 맞춤 제작이라 환불 대신 수정 횟수 안에서 고쳐 드려요. 완성한 광고는 공개하신 뒤에 SYNK PULSE 작품으로 소개할 수 있어요. 원하지 않으시면 담당자에게 알려 주세요.'))}</p>${(()=>{const items=trustItems({real:!!ctx.flags?.real});return items.length?`<details class="sx-trust-box" data-trust-box data-in><summary class="sx-small">${esc(t('권리와 안전 안내 보기'))}</summary><dl class="sx-trust-list">${items.map(item=>`<div class="sx-trust-item" data-trust-id="${esc(item.id)}"><dt>${prose(t(item.q))}</dt><dd>${prose(t(item.a))}</dd></div>`).join('')}</dl></details>`:'';})()}`);
  },
};
// 시험이 단계 화면을 그려 보는 창(읽기 전용). 앱은 쓰지 않는다.
export const stepView=(id,...args)=>views[id](...args);
// 시험이 출연진 무대(탭 셋)를 그려 보는 창(읽기 전용). ui: {tab:'idol' | 'character' | 'custom'}.
export const castStageView=(a,ui,ctx={})=>castStage(a,ui,ctx);
// 모델 칸 아래: 고른 사람 · 고른 길(추천 · 사람 없이)의 설명. 맞춤 인물을 고르면 그 자리가 요청 칸으로 바뀐다(판 3).
function modelDetail(a,ctx={}){
  if(a.modelChoice==='custom'&&ctx.flags?.request)return personaBlock(a,ctx);
  const first=modelOf(a.models[0])||picksOf(a)[0]||ACTIVE_ROSTER_MODELS[0];
  return choiceText(a)?`<div class="sx-q-who" data-in><b class="sx-serif" data-cast-name>${esc(choiceText(a).name)}</b><span class="sx-body" data-cast-line>${esc(choiceText(a).line)}</span><small class="sx-small" data-cast-desc></small></div>`:`<div class="sx-q-who" data-in><b class="sx-serif" data-cast-name>${esc(nameOf(first))}</b><span class="sx-body" data-cast-line>${esc(MODEL_LINES[first.id]?.line?t(MODEL_LINES[first.id].line):'')}</span><small class="sx-small" data-cast-desc>${isOriginalCharacter(first.id)?'':esc(t(first.description))}</small></div>`;
}
// 맞춤 인물 요청(판 3): 인물 종류(실제 인물은 personaReal일 때만) · 원하는 인상 · 쓰임 · 이번만/다음에도 · 사진 칸(공개 의뢰서만) · 사진 쓰임 · 비용이 생기는 때.
// 국적 · 신체 치수 · 학습 설정은 묻지 않는다(기획 4절). 사진 몇 장으로 같은 얼굴을 약속하지 않는다(칸 설명). 출연하실 분의 사진 칸은 실제 인물일 때만(또는 이미 올린 사진이 있을 때 — 지울 수 있게) 연다.
function personaBlock(a,ctx){
  const p=a.personaRequest,real=p.kind==='real'&&!!ctx.flags.real;
  const group=(label,name,list,value)=>`<div class="sx-sub" data-in><span class="sx-small">${esc(label)}</span><div class="sx-chips" role="group" aria-label="${esc(label)}">${list.map(item=>chip(t(item.label),value===item.id,`data-do="${name}" data-id="${item.id}"`)).join('')}</div></div>`;
  const slots=PERSONA_SLOTS.filter(slot=>slot.id!=='persona-identity'||real||filesOf(a,slot.id).length);
  return `<div class="sx-q-persona">`+
    (ctx.flags.real?group(t('어떤 인물인가요?'),'personakind',PERSONA_KINDS,real?'real':'virtual'):'')+
    field({bind:'persona.look',label:real?t('출연하실 분과 참고할 점'):t('원하는 인상 · 나이대 · 헤어'),value:p.look,placeholder:real?t('예) 대표님 본인, 매장에서 일하시는 모습 그대로'):t('예) 20대 후반, 단정한 단발, 웃으면 눈이 접히는 인상'),rows:2,max:600})+
    (real?group(t('출연하실 분과는 어떤 사이인가요?'),'personarelation',PERSONA_RELATIONS,p.relation)+group(t('출연하실 분의 동의는 어떻게 확인할까요?'),'personaconsent',PERSONA_CONSENTS,p.consentWay)+`<p class="sx-small sx-q-hint" data-in>${esc(t('출연하실 분께 따로 확인을 받아요. 여기서 고르시는 것만으로 동의가 끝나지는 않아요.'))}</p>`:'')+
    field({bind:'persona.use',label:t('어디에 쓰고 싶으세요?'),value:p.use,placeholder:t('예) 이번 광고와 매장 화면'),max:300})+
    group(t('다음 광고에도 쓰실 건가요?'),'personakeep',PERSONA_KEEPS,p.keep)+
    (ctx.photos?`<div class="sx-slots">${slots.map(slotView.bind(null,a)).join('')}</div>`:`<p class="sx-small sx-q-hint" data-in>${esc(t('사진은 의뢰서를 보내신 뒤 고객 방에서 올려 주세요.'))}</p>`)+
    `<p class="sx-small sx-q-hint" data-in>${esc(t('사진은 PULSE 제작팀만 보고, 이 인물을 검토하고 만드는 데만 써요.'))} ${esc(t('견적을 확인하시기 전에는 비용이 생기지 않아요.'))}</p>`+
    // 보관(11-11 결정 표 ① · ④ · ⑤ · ⑥, 판 4 설계 11-4): 이 의뢰에만 · 의뢰 기록과 함께 둠(지우기는 담당자에게) · 다시 쓰기는 브랜드 관리자의 12개월 동의 · 백업 최대 13개월 · 금고 제외.
    // 90일 시계(11-12, 판 4 설계 11-6): 공개 의뢰서 · 방 안 의뢰서 모두 같은 문장 — 원 프로젝트가 제작으로 이어지지 않은 채 90일 움직이지 않으면
    // 사진과 인물을 지운다(서버 pulse-workspaces sweepRetention의 origin_stopped · 공개 의뢰서 정리의 origin_retired). 의뢰 기록 자체의 정리는 이 문장이 약속하지 않는다.
    `<p class="sx-small sx-q-hint" data-in>${esc(t('사진과 만들어 드린 인물은 이 의뢰에만 쓰고, 이 의뢰의 기록과 함께 둬요. 지우기를 원하시면 담당자에게 알려 주세요.'))} ${esc(t('제작으로 이어지지 않고 90일 동안 진행이 없으면 사진과 인물을 지워요.'))} ${esc(t('다음 광고에도 쓰려면 브랜드 관리자가 12개월 보관에 따로 동의해야 해요. 지운 뒤에도 서버 백업 사본에는 최대 13개월 남았다가 지워지고, 오래 두는 별도 보관 사본에는 넣지 않아요.'))}</p>`+
  `</div>`;
}
// 확인 단계: 맞춤 인물이면 「모델」 줄 다음에 인물 사진 줄(공개 의뢰서는 올린 장수, 프로젝트 길은 고객 방에서 올린다는 말).
function withPersonaRow(a,rows,ctx){
  if(a.modelChoice!=='custom')return rows;
  const count=PERSONA_SLOTS.reduce((sum,slot)=>sum+filesOf(a,slot.id).length,0),at=rows.findIndex(row=>row.key===k('모델'))+1||rows.length;
  const row={key:k('인물 사진'),step:'model',value:count?t('{count}장',{count}):'',missing:count?'':ctx.photos?k('보내신 뒤 고객 방에서도 보내실 수 있어요'):k('보내신 뒤 고객 방에서 올려 주세요')};
  return [...rows.slice(0,at),row,...rows.slice(at)];
}
const approverMore=a=>a.approver==='many'?`<small class="sx-small sx-q-hint">${esc(t('의견을 모아 한 번에 보내 주시면 수정이 크게 줄어요. 컷마다 의견을 모아 보낼 수 있어요.'))}</small>${field({bind:'approverName',label:t('최종 결정하시는 분(선택)'),value:a.approverName,max:80})}`:'';
// 「꼭」은 needOf(3판): 주소를 적었으면 거기서 볼 수 있는 사진 칸은 「있으면」이고 「지금 없어요」 알약도 없다.
// 그 칸에 전에 눌러 둔 「지금 없어요」는 「있으면」인 동안 차림과 상태 줄에 쓰지 않는다(주소를 지우면 다시 선다, 3판 검수 P2).
// 자료 장의 사진 칸 묶음. 장을 그릴 때와 제자리에서 맞출 때(syncSlots)가 이 한 함수를 쓴다 — 어느 칸을 어떤 차례로 두는지가 한 곳에만 있게(12-19 설계 검토).
function slotsArea(a){
  // 사진 상품에는 소리 파일 칸을 두지 않는다 — 이미 올린 소리 파일이 있으면 볼 수 있고 지울 수 있게 남긴다.
  const slots=slotsShown(a).filter(slot=>slot.id!=='sound'||!pkgOf(a)?.photo||filesOf(a,slot.id).length);
  // 가진 손님이 드문 칸(라벨 인쇄 파일 · 브랜드 음악)은 접힌 줄 안에 둔다(11-21 의뢰서 칸 정리). 파일을 올렸거나 손님이 펼쳤으면 펼친 채 그린다.
  const main=slots.filter(slot=>!RARE_SLOTS.includes(slot.id)),more=slots.filter(slot=>RARE_SLOTS.includes(slot.id));
  const open=slotsMoreOpen||more.some(slot=>filesOf(a,slot.id).length);
  return `<div class="sx-slots" data-slots>${main.map(slotView.bind(null,a)).join('')}</div>`+
    (more.length?`<details class="sx-slots-more" data-slots-more data-in${open?' open':''}><summary class="sx-small">${esc(moreLabel(more))}</summary><div class="sx-slots">${more.map(slotView.bind(null,a)).join('')}</div></details>`:'');
}
function slotView(a,slot){
  const files=filesOf(a,slot.id),need=needOf(a,slot),none=need&&!!a.slots[slot.id]?.none,label=t(slot.label);
  return `<article class="sx-slot ${files.length?'has-file':''} ${none?'is-none':''}" data-slot="${slot.id}" data-in>
    <label class="sx-slot-frame"><input type="file" class="sr" data-file="${slot.id}" accept="${esc(slot.accept)}" aria-label="${esc(t('{label} 파일 고르기',{label}))}" ${slot.multiple?'multiple':''}>${files.length?files.slice(0,3).map(fileThumb).join(''):'<span class="sx-slot-plus" aria-hidden="true">+</span>'}</label>
    <div class="sx-slot-text"><h3>${esc(label)}${GAP}<span class="sx-small">${esc(need?t('꼭'):t('있으면'))}</span></h3><p class="sx-small">${prose(t(pkgOf(a)?.photo&&slot.photoWhy||slot.why))}</p>
      <div class="sx-small sx-slot-status" data-status="${slot.id}">${slotStatus(a,slot)}</div>
      ${files.length?`<ul class="sx-slot-files">${files.map((file,i)=>`<li class="sx-small"><span>${esc(file.fileName)}</span>${file.uploading?'':retryable.has(file)?`<span class="sx-slot-file-act"><button type="button" class="sx-link" data-do="retryfile" data-slot-id="${slot.id}" data-at="${i}" data-key="${fileKey(file)}" aria-label="${esc(t('{name} 다시 올리기',{name:file.fileName}))}">${esc(t('다시 올리기'))}</button>${`<button type="button" class="sx-link" data-do="removefile" data-slot-id="${slot.id}" data-at="${i}" data-key="${fileKey(file)}" aria-label="${esc(t('{name} 지우기',{name:file.fileName}))}">${esc(t('지우기',null,'file'))}</button>`}</span>`:`<button type="button" class="sx-link" data-do="removefile" data-slot-id="${slot.id}" data-at="${i}" data-key="${fileKey(file)}" aria-label="${esc(t('{name} 지우기',{name:file.fileName}))}">${esc(t('지우기',null,'file'))}</button>`}</li>`).join('')}</ul>`:''}
      ${slot.note?`<input class="sx-slot-note" data-bind="useNote" value="${esc(a.useNote)}" maxlength="200" placeholder="${esc(t(slot.note))}" aria-label="${esc(t('{label} 한 줄로 적기',{label}))}">`:''}
      ${need?`<button type="button" class="sx-chip is-small ${none?'is-on':''}" data-do="none" data-id="${slot.id}" aria-pressed="${none?'true':'false'}">${esc(t('지금 없어요'))}</button>`:''}
    </div></article>`;
}
const fileThumb=file=>file.preview?`<img src="${esc(file.preview)}" alt="${esc(file.fileName)}">`:`<span class="sx-slot-doc sx-no">${esc((file.fileName.split('.').pop()||'FILE').toUpperCase().slice(0,4))}</span>`;
function slotStatus(a,slot){
  const files=filesOf(a,slot.id);
  if(needOf(a,slot)&&a.slots[slot.id]?.none)return `<i class="sx-led is-wait"></i>${esc(t('나중에 보내 주세요. 받기 전까지는 자리만 잡아 둘게요.'))}`;
  if(!files.length)return '';
  const last=files.find(file=>file.uploading)||[...files].reverse().find(file=>file.error)||files[files.length-1];
  if(last.uploading)return `<i class="sx-led is-busy"></i>${esc(t('올리는 중 {percent}%',{percent:Math.round((last.progress||0)*100)}))}`;
  if(last.error)return `<i class="sx-led is-wait"></i>${esc(last.error)}`;
  const advice=slot.persona?null:slotPhotoAdvice(files,slot.kind);
  return `<i class="sx-led ${advice?.state==='note'?'is-wait':'is-ok'}"></i>${esc(advice?.text||t('{count}개 받았어요',{count:files.length}))}`;
}
// 스크린 아래 크레딧: 고른 것이 한 줄씩 쌓인다.
function slateRows(a,paid=false){
  const pkg=pkgOf(a),rows=[];
  // 줄 이름은 한국어 키로 두고(줄을 알아보는 이름이기도 하다 — 그리는 자리에서 번역) 값의 고정 낱말만 여기서 번역한다. 손님이 쓴 글은 그대로.
  if(a.name)rows.push([k('광고할 것'),a.name]);
  if(a.kind)rows.push([k('종류'),kindOf(a)?t(kindOf(a).label):undefined]);
  if(a.channels.length)rows.push([k('올릴 곳'),a.channels.map(id=>CHANNELS.find(item=>item.id===id)?.label).filter(Boolean).map(label=>t(label)).join(', ')]);
  // 결제를 이미 확인했으면 값을 빼고 구성과 조건만(초대코드 검수 GA6).
  if(a.package)rows.push([k('길이'),pkg?paid?t('{label} · {terms}',{label:t(pkg.label),terms:termsOf(pkg)}):t('{label} · {price} · {terms}',{label:t(pkg.label),price:priceText(pkg),terms:termsOf(pkg)}):t('추천해 주세요')]);
  if(slotCount(a))rows.push([k('받은 자료'),t('{count}개',{count:slotCount(a)})]);
  if(a.oneThing)rows.push([k('남길 것'),a.oneThing]);
  if(a.screenText)rows.push([k('화면 글자'),a.screenText.split('\n')[0]]);
  if(a.win)rows.push([k('무엇으로'),t(WIN.find(item=>item.id===a.win)?.label||k('맡길게요'))]);
  if(BOLD.find(item=>item.id===a.bold))rows.push([k('과감함'),t(BOLD.find(item=>item.id===a.bold).label)]);
  if(a.models.length||a.modelChoice)rows.push([k('모델'),a.modelChoice==='none'?t('사람 없이 제품만'):a.modelChoice==='ask'?t('추천해 주세요'):a.modelChoice==='custom'?t('맞춤 인물'):a.modelChoice==='persona'?pickedLabel(a):a.models.map(modelOf).filter(Boolean).map(nameOf).join(', ')]);
  if(!pkg?.photo&&VOICES.find(item=>item.id===a.voice))rows.push([k('목소리'),t(VOICES.find(item=>item.id===a.voice).label)]);
  if(a.date||a.dateFree)rows.push([k('받고 싶은 날'),a.dateFree?t('미정'):a.date]);
  return rows;
}

// 제작 자리가 찬 동안(운영 조각 6-B — 앱이 공개 접수 상태로 정한 backend.seat): 첫 질문에 한 줄. 의뢰서는 그대로 받고 결제 안내가 미뤄진다.
// 찬 종류가 하나면 그 종류를 말한다(손님은 아직 무엇을 고를지 정하지 않았다). 날짜는 결제 안내 예정일 — 모르면 「자리가 나는 대로」.
export const seatText=seat=>{const kinds=seat.kinds||[],what=kinds.length===1?(kinds[0]==='photo'?t('지금은 사진 제작 자리가 차 있어요.'):t('지금은 영상 제작 자리가 차 있어요.')):t('지금은 제작 자리가 차 있어요.'),when=aboutDay(seat.noticeDate);return `${what} ${when?t('의뢰서는 그대로 받고, 결제 안내는 {date}쯤 드려요.',{date:when}):t('의뢰서는 그대로 받고, 결제 안내는 자리가 나는 대로 드려요.')}`;};
export function mountRequestFlow(root,{backend,onRoom,onExit}){
  const a=backend.answers||emptyAnswers();if(!a.refs?.length)a.refs=[{url:'',points:[],why:''}];
  // 맞춤 인물 스위치(판 3, 서버가 허락한 값 — request-backend). 꺼져 있으면 저장돼 있던 「맞춤 인물」 고름은 비운다(서버가 보내기를 409로 막는다).
  // 실제 인물 출연은 그 스위치가 켜져 있을 때만 — 꺼져 있으면 새 가상 인물로 돌린다. photos: 인물 사진을 받는 길(공개 의뢰서)인가.
  const ctx={flags:backend.personaFlags?.()||{request:false,real:false,models:false},photos:!!backend.personaPhotos,prepaid:!!backend.prepaid,paid:!!(backend.paid||backend.prepaid),paidDue:backend.paidDue||'',paidPackage:backend.paidPackage||''};
  if(!a.personaRequest||typeof a.personaRequest!=='object')a.personaRequest=emptyAnswers().personaRequest;
  // 꺼진 스위치로 비우는 것은 공개 초안 길(photos)뿐이다 — 프로젝트 길 의뢰서는 진행 중인 인물 요청 · 내 모델 다시 쓰기를 그대로 둔다(판 3 화면 검수 F3, 판 4 D8).
  if(ctx.photos&&a.modelChoice==='custom'&&!ctx.flags.request)a.modelChoice='';
  if(ctx.photos&&a.modelChoice==='persona'&&!ctx.flags.models)a.modelChoice='';
  // 내 모델에서 붙인 인물의 이름 · 그림(화면에만). 붙임이 없으면 비운다.
  a.personaPick=a.modelChoice==='persona'?backend.personaPick||null:null;
  if(ctx.flags.request&&a.personaRequest.kind==='real'&&!ctx.flags.real)a.personaRequest.kind='virtual';
  // 세 막(11-26): 모델 단계는 내 모델 · 맞춤 인물로 들어온 의뢰서만 보인다(11-25 결정). 옛 단계 이름으로 저장된 초안은 새 단계에서 연다.
  // 12-15 2팀 + 솔로 2인 체제(GA1 · 최종 검수 F1): 공개 초안(ctx.photos)만 여는 순간 퇴역 · 구 모델 ID를 걸러 낸다.
  // 방 안 의뢰서(이미 보낸 의뢰서 「고치기」, ctx.photos===false)는 기존 선택을 보존하고, 손님이 새 모델을 누를 때만 model(el)의 cleanSelectableModels로 정리한다.
  // 첫 모델이 바뀌면 그 모델에 맞춰 고른 헤어 · 옷은 새 첫 모델과 맞지 않으니 비운다(C1 · GC5).
  const prevFirst=Array.isArray(a.models)?a.models[0]||'':'';
  const hadInactiveModels=ctx.photos&&Array.isArray(a.models)&&a.models.some(id=>!ACTIVE_MODEL_IDS.has(id));
  if(hadInactiveModels){a.models=cleanSelectableModels(a.models);if((a.models[0]||'')!==prevFirst){a.hair='';a.outfit='';}}
  // 방 안 의뢰서도 카탈로그에서 아예 사라진 모델 ID(지운 모델)는 걸러 낸다 — 퇴역 모델은 카탈로그에 남아 있어 그대로 둔다.
  // 걸러 낸 뒤 모델이 비어도 모델 단계는 열어 두어 손님이 새 모델을 고를 수 있게 한다. 이미 걸러 저장한 뒤 다시 열 때는 서버의 modelStepOpen이 같은 일을 한다(GA4).
  const hadRemovedModels=!ctx.photos&&Array.isArray(a.models)&&a.models.some(id=>!ALL_CASTING_MODELS.some(m=>m.id===id));
  if(hadRemovedModels){a.models=a.models.filter(id=>ALL_CASTING_MODELS.some(m=>m.id===id));if((a.models[0]||'')!==prevFirst){a.hair='';a.outfit='';}}
  // 12-08: 첫 화면 「맞춤 전속 제작으로 의뢰하기」로 열면(backend.customExclusive) 출연진 단계를 세우고, 스위치가 켜져 있으면 브랜드 맞춤 전속 제작을 고른 채 시작한다(쓰던 고름이 있으면 그대로).
  if(backend.customExclusive&&ctx.flags.request&&backend.step==='draft'&&!a.modelChoice)a.models=[]; // 새 의뢰서가 저절로 채워 둔 모델은 손님의 고름이 아니다. 그대로 두면 맞춤 전속으로 들어오신 의뢰가 그 모델로 접수된다(12-26 검수)
  if(backend.customExclusive&&ctx.flags.request&&!a.modelChoice&&!a.models.length)a.modelChoice='custom';
  const savedStep=OLD_STEPS[backend.step]||backend.step;
  // 12-18: 서버가 읽기를 아는 방 안 의뢰서는 맨 앞에 상세페이지 읽기 장(PAGE_STEP)을 둔다.
  const steps=[...(backend.canRead?.()?[PAGE_STEP]:[]),...STEPS].filter(item=>item.id!=='model'||!!a.modelChoice||(Array.isArray(a.models)&&a.models.length>0)||hadInactiveModels||hadRemovedModels||!!backend.modelStepOpen||savedStep==='model'||!!backend.customExclusive),hasModel=steps.some(item=>item.id==='model');
  let index=Math.max(0,steps.findIndex(step=>step.id===savedStep));
  let aim=index,trail=null; // aim: 가고 있는 장(다 넘기면 index와 같다). trail: 뒤로 가기에 넣어 둔 기록
  // 제작 자리 한 줄은 이번에 열어 처음 서는 단계에 — 쓰던 의뢰서는 저장된 단계에서 열린다(6-B 화면 최종 검수 F2).
  const seatAt=index;
  let busy=false,saveTimer=0,saving=null,saveAgain=false,sent=null,closed=false,warned=false,unsure=false; // warned: 저장하지 못했다는 알림이 떠 있다. unsure: 보냈는데 받았는지 모른다.
  // 12-16 적은 내용 판(data-slate)은 미리 보기 칸(.sx-q-screen) 밖, 의뢰서 맨 위 층에 둔다. 칸 안에 있을 때는 칸의 층(z-index 1)에 갇혀
  // 답하는 칸(z-index 2)과 머리줄 밑에 깔려 글이 겹쳐 보였고, 휴대폰에서는 칸이 숨어 판이 아예 열리지 않았다.
  root.innerHTML=`<div class="sx-q" data-step="">
    <header class="sx-q-top"><a class="sx-logo" href="./" data-do="exit" aria-label="${esc(t('SYNK PULSE 처음으로'))}"><img src="./assets/request/logo-paper.webp" alt="SYNK PULSE" width="164" height="44"><img class="sx-logo-ink" src="./assets/request/logo-ink.webp" alt="" width="164" height="44"><img class="sx-logo-white" src="./assets/request/logo-white.webp" alt="" width="164" height="44"></a>
      <ol class="sx-q-parts sx-small" aria-hidden="true">${[...new Set(steps.map(step=>step.part))].map(name=>`<li data-part="${name}">${esc(t(name))}</li>`).join('')}</ol>
      <div class="sx-q-top-right sx-small">${localeMenu()}<span class="sx-q-saved" data-saved></span><button type="button" class="sx-q-open-credits" data-do="sheet">${esc(t('적은 내용'))} <b class="sx-no" data-slate-count>0</b></button><button type="button" data-do="later">${esc(t('나중에 이어서'))}</button></div>
      <i class="sx-q-progress" aria-hidden="true"><i data-progress></i></i></header>
    <div class="sx-q-stage">
      <section class="sx-q-ask"><form class="sx-q-form" data-ask novalidate></form></section>
      <aside class="sx-q-screen" aria-label="${esc(t('미리 보기'))}">${stageMedia()}<div class="sx-q-view" data-mon></div></aside>
      ${ORDER_NOTE}
      <footer class="sx-q-foot"><button type="button" class="sx-small sx-q-back" data-do="back">${esc(t('이전'))}</button><p class="sx-small sx-q-error" role="alert" data-error hidden></p><button type="button" class="sx-go is-solid" data-do="next"><span data-next-label>${esc(t('다음',null,'step'))}</span>${arrow}</button></footer>
    </div>
    <div class="sx-q-credits" data-slate><button type="button" class="sx-small sx-q-credits-head" data-do="sheet">${esc(t('의뢰서'))}</button><div class="sx-q-lines" data-lines></div></div>
    <p class="sr" role="status" aria-live="polite" data-live></p>
  </div>`;
  // 듣개는 이 화면과 함께 사라지는 래퍼에 건다. root는 앱 전체가 다시 쓰는 칸이라 여기에 걸면 다시 그릴 때마다 겹친다.
  const host=root.querySelector('.sx-q'),$=selector=>host.querySelector(selector),form=$('[data-ask]'),mon=$('[data-mon]'),lines=$('[data-lines]');
  // 세 막의 손님 상태: 고른 갈래(제품은 업종을 고르기 전까지 pendingProduct로 저장한다) · 갈래 추천 · 같은 이름 알림 · 달력 쪽.
  // calOpen: 확인 화면의 접힌 달력을 손님이 펼쳤는가(3판). hadPage: 자료 화면의 주소 칸에 주소가 있었는가 — 바뀌면 사진 칸의 「꼭」 · 「있으면」을 다시 그린다.
  const view={group:groupOf(a.kind)?.id||(a.pendingProduct?'product':backend.fitGroup||''),peek:'',guess:{},sameName:'',nameOk:false,page:0,calOpen:false,hadPage:hasPage(a),sending:!!backend.sending};
  // 상세페이지 읽기(12-18): 앞서 읽어 둔 결과가 있으면 첫 장이 「읽어 온 것」으로 열린다. result는 마지막으로 읽은 결과(다시 읽을 때 앞 읽기가 넣은 값만 바꾸는 기준).
  const firstRead=backend.pageRead?.ok?backend.pageRead:null;
  view.read={phase:firstRead?'done':'ask',url:firstRead?.url||'',result:firstRead};
  // 읽기는 서버가 적고 채운 답은 화면이 따로 저장한다. 저장 전에 창이 닫혔으면 다시 열 때 한 번 더 채운다. 채울 세 칸이 모두 비었을 때만(손님이 일부러 지운 칸을 되살리지 않게, 설계 검토 CA8).
  const fillBlank=read=>{if(a.name||a.facts||a.oneThing)return false;const moved=applyPageRead(a,read,null,{locked:ctx.paid||!!ctx.paidPackage});if(moved)view.group=moved;if(!a.pageUrl&&read.url)a.pageUrl=read.url;return true;};
  if(firstRead&&backend.canRead?.()&&fillBlank(firstRead))queueMicrotask(()=>saved());
  const readLines=()=>(view.read.result?.lines||[]).map(item=>String(item?.t||'').slice(0,300)).filter(Boolean).slice(0,3);
  alignPagePhotos(a);
  const blobs=new Set();
  const step=()=>steps[index];
  const say=text=>{$('[data-live]').textContent=text;};
  // 휴대폰 의뢰서 시트: 닫힌 시트는 초점 밖(CSS visibility)이라, 열면 시트 머리로 초점을 넣고 닫으면 시트 안에 있던 초점을 여는 단추로 돌린다.
  const setSheet=open=>{host.classList.toggle('sheet-open',open);const sheet=$('[data-slate]');if(open)sheet.querySelector('[data-do="sheet"]')?.focus({preventScroll:true});else if(sheet.contains(document.activeElement))$('.sx-q-open-credits')?.focus({preventScroll:true});trail?.soon();};
  // 안내 · 메일 언어: 허락 언어가 둘 이상일 때만 정한다. 손님이 고르기 전에는 지금 화면 언어를 따르고, 고르면 그 값을 지킨다. 하나뿐이면 손대지 않아 보내지도 않는다(지금 운영 그대로).
  let contactPicked=!!a.contactLocale;
  // 보고 나서 할 일(설계 검토 1절 나): 비어 있으면 갈래 기본값으로 보이고 그 값으로 보낸다. 이미 보낸 의뢰서를 고칠 때(backend.firstSend가 거짓)는 풀지 않아,
  // 12-18 전에 빈 채 보낸 행동은 담당자가 정한다. 보내기의 두 자리(처음 보내기, 받았는지 확인한 뒤 잇기)가 sendValues로 같은 값을 보낸다.
  const shownAction=()=>backend.firstSend===false?a.action:effectiveAction(a,view.group);
  const sendValues=()=>({...a,action:shownAction()});
  const defaultContactLocale=()=>{const list=offeredLocales();if(list.length<2||contactPicked&&list.includes(a.contactLocale)||a.contactLocale===locale())return false;a.contactLocale=locale();return true;};

  // 초안이 기한으로 사라졌을 때: 글은 그대로 두고, 함께 지워진 파일만 칸에서 빼고 알린다. 올리는 중인 파일은 새 초안으로 간다.
  backend.onExpired=()=>{
    let gone=0;
    for(const slot of Object.values(a.slots)){const files=slot.files||[],kept=files.filter(file=>!file.id);gone+=files.length-kept.length;slot.files=kept;}
    if(!gone)return 0;
    if(['files','review'].includes(step().id)||step().id==='model'&&a.modelChoice==='custom')render(1);else renderSlate();
    showError(t(DRAFT_FILES_GONE));
    return gone;
  };
  // 다른 기기나 창에서 고치신 칸을 받아들였을 때(request-backend.mjs catchUp): 보이는 장도 그 값으로 맞춘다. 적는 중이면 장을 갈아 끼우지 않고 나머지 칸만 맞춘다(adoptLate와 같다).
  // 받아들인 칸(keys)은 초점이 가 있어도 새 값을 먼저 적는다. 적는 칸은 화면의 값이 답이라(patchStep), 그냥 두면 방금 받은 새 메일을 화면의 옛 메일로 되돌렸다(12-27 검수). 손대신 칸은 keys에 들지 않는다.
  const showMoved=keys=>form.querySelectorAll('[data-bind]').forEach(el=>{const bind=el.dataset.bind;if(!keys.includes(bind))return;if(el.type==='checkbox')el.checked=a[bind]===true;else if(typeof a[bind]==='string'&&el.value!==a[bind])el.value=a[bind];});
  backend.onMoved=(keys=[])=>{if(closed||sent)return;view.group=groupOf(a.kind)?.id||view.group;if(typing()){showMoved(keys);patchStep();updateNext();}else if(!busy)render(0,{focus:false,stay:true});renderSlate();};
  // 저장은 한 번에 하나씩, 도는 동안 바뀐 것은 끝난 뒤 한 번 더. 실패는 화면에 보이고 저절로 다시 한다.
  // 머리줄의 저장 글이 숨는 휴대폰에서는 처음 실패한 때와 다시 저장된 때 한 번씩 토스트로 알린다(12-26).
  let lost=false;const tell=mark=>{if(mark.getClientRects?.().length===0)toast(mark.textContent);};
  function writeNow(){
    clearTimeout(saveTimer);saveTimer=0;if(sent)return Promise.resolve(true);
    if(saving){saveAgain=true;return saving;}
    saving=(async()=>{
      const mark=$('[data-saved]');let ok=true;
      try{/* GA2(v4-r2): 저장을 보낸 그 구성만 잠근다 — 저장하는 동안 바꾼 화면 선택은 서버에 잠긴 구성으로 되돌린다. */const savedPkg=a.package;await backend.save?.(a,step().id);if(ctx.paid&&!ctx.paidPackage&&savedPkg&&savedPkg!=='ask'){ctx.paidPackage=savedPkg;if(a.package!==savedPkg){const prevPkg=a.package;a.package=savedPkg;/* GA4(v4-r5): 확인 화면(review)과 사진↔영상 전환(files 슬롯 변경)만 본문을 다시 그리고, 같은 슬롯의 입력 단계는 포커스를 지킨다. */const slotChanged=Boolean(pkgOf({package:prevPkg})?.photo)!==Boolean(pkgOf(a)?.photo);if(step().id==='where')setRows('package',a.package);else if((step().id==='review'||step().id==='files'&&slotChanged)&&!busy)render(0,{focus:false});renderSlate();}}/* 결제 구성이 바뀌면 그 장을 다시 그린다. 직접 고르기 장(more)도 같다(초대코드 검수 GA5). 글을 적는 중에는 장을 갈아 끼우지 않고 제자리에서 맞춘다(37bd993b5와 같은 규칙). */if(syncPaid()){if(!busy&&['what','where','review','files','more'].includes(step().id))renderKeep();renderSlate();}adoptLate();mark.classList.remove('is-error');mark.textContent=t('저장됨');if(lost){lost=false;tell(mark);}mark.getAnimations?.().forEach(item=>item.cancel());play(mark,[{opacity:0},{opacity:1,offset:.2},{opacity:1,offset:.8},{opacity:0}],{duration:1600});}
      catch(error){if(elsewhere(error))saveAgain=false;else{ok=false;mark.getAnimations?.().forEach(item=>item.cancel());mark.classList.add('is-error');mark.textContent=t('저장하지 못했어요. 다시 시도할게요');if(!lost){lost=true;tell(mark);}if(!closed)saveTimer=setTimeout(writeNow,8000);}}
      saving=null;
      if(saveAgain){saveAgain=false;return writeNow();}
      return ok;
    })();
    return saving;
  }
  function saved(){warned=false;clearTimeout(saveTimer);saveTimer=setTimeout(writeNow,500);}
  // 접수증으로 가는 길은 이 하나다(12-26 검수). 이 창에서 보내셨든, 다른 창에서 먼저 보내신 것을 저장과 파일과 보내기에서 알게 되었든 같다. receipt.answers는 다른 창에서 보내신 의뢰의 답과 파일이라, 이 창에 남은 값 대신 그것을 말한다.
  function finish(receipt){
    if(sent)return;
    clearTimeout(saveTimer);saveTimer=0;saveAgain=unsure=warned=false;if(receipt.answers)Object.assign(a,receipt.answers);
    sent=receipt;view.sending=false;rememberSent(a.name,receipt.at);syncPaid();showReceipt(receipt);
  }
  // 다른 창에서 먼저 보내신 의뢰서였으면(request-backend.mjs sent) 접수증을 세우고 참을 돌려준다. 이 창에서 보내는 중이면 그 답이 접수증을 세운다.
  function elsewhere(error){
    if(!error?.sent)return false;
    if(!closed&&!sent&&(!view.sending||unsure)){finish(error.sent);toast(t('이미 보낸 의뢰서예요.'));}
    return true;
  }
  // 받았는지 모르는 채 나가실 때: 벌써 받았으면 접수증을 보여 드리고, 아직이면 적으신 것을 저장한다.
  async function settleSent(){
    if(await backend.sentState?.()==='sent')try{finish(await backend.submit(sendValues()));return true;}catch{return false;}
    try{await backend.save?.(a,step().id);return true;}catch(error){return elsewhere(error);}
  }
  // 마지막에 적으신 것을 저장하지 못했으면 한 번은 붙잡는다. 알림이 떠 있는 동안 한 번 더 누르시면 그대로 나간다(새 의뢰서와 같다. 12-26 검수).
  async function leave(){
    // 보내는 중에는 답을 기다렸다가 접수증을 보신다. 그냥 닫으면 받은 의뢰를 쓰던 것으로 알고 또 보내시게 된다(12-26 검수). 알림이 떠 있는 동안 한 번 더 누르시면 나간다.
    if(view.sending&&!sent&&!warned){toast(t('보내는 중'));warned=true;return;}
    if((saveTimer||saving||unsure||jobs.size)&&!warned){
      const slow=setTimeout(()=>{if(!closed)toast(t('저장하는 중'));},600),kept=await within(Promise.all([unsure?settleSent():writeNow(),...jobs]).then(([ok,...lost])=>ok&&!lost.some(Boolean)),6000);clearTimeout(slow);if(closed||sent)return;
      if(!kept){toast(t('마지막에 고친 내용을 저장하지 못했어요. 한 번 더 누르면 저장하지 않고 나가요.'));warned=true;return;}
    }
    onExit?.();
  }

  // focus:false는 언어를 바꿔 다시 그릴 때 — 초점을 언어 메뉴에 둔다.
  // stay: 같은 장에서 하나를 고르거나 글을 적는 사이 다시 그릴 때. 보던 자리를 지키고 글도 다시 떠오르지 않는다(작은 휴대폰에서 고른 칸이 「다음」 뒤로 숨었다. 12-25 리허설).
  function render(direction=1,{focus=true,stay=false}={}){
    const s=step(),boxes=[form,$('.sx-q-ask'),$('.sx-q-stage')],held=stay&&host.dataset.step===s.id?boxes.map(box=>box.scrollTop):null,more=!!form.querySelector('[data-kind-more]');
    host.dataset.step=s.id;
    $('.sx-q-screen').setAttribute('aria-label',s.id==='model'?t('모델 고르기'):t('미리 보기'));
    showError('');
    if(s.id==='who'||s.id==='review')defaultContactLocale();
    if(s.id==='files')view.hadPage=hasPage(a);
    host.dataset.act=String(s.act||1);
    form.innerHTML=views[s.id](a,s,index,steps.length,{...ctx,read:view.read,readLines:readLines(),hasModel,hadInactiveModels:hadInactiveModels||hadRemovedModels||!!backend.modelStepOpen,group:view.group,action:shownAction(),guess:view.guess,sameName:view.sameName,page:view.page,calOpen:view.calOpen,seat:s.id==='review'?backend.seat:null,sending:!!view.sending});
    if(s.id==='files')checkSavedPhotos();
    // 제작 자리 한 줄: 확인 화면은 받고 싶은 날 아래에 그 줄이 있어(whenBlock) 머리에 다시 얹지 않는다.
    if(index===seatAt&&backend.seat&&s.id!=='review')(form.querySelector('.sx-q-lead')||form.querySelector('[data-title]'))?.insertAdjacentHTML('afterend',`<p class="sx-small sx-q-seat" data-seat data-in>${esc(seatText(backend.seat))}</p>`);
    if(index===0&&backend.fitApplied)(form.querySelector('.sx-q-lead')||form.querySelector('[data-title]'))?.insertAdjacentHTML('afterend',`<p class="sx-small sx-fit-banner" data-fit-banner data-in>${esc(t('60초 진단 결과를 미리 채워 두었어요. 자유롭게 바꾸실 수 있어요.'))}</p>`);
    // 휴대폰은 질문 칸이 아니라 바깥 칸(.sx-q-stage)이 스크롤된다 — 단계를 바꾸면 그것도 처음으로(모델 단계에서 내린 채 「이전」을 누르면 제목이 위 막대 밑에 있었다).
    boxes.forEach((box,i)=>{box.scrollTop=held?held[i]:0;});
    const title=form.querySelector('[data-title]');
    if(held){splitWords(title);const kinds=more?null:form.querySelector('[data-kind-more]');if(kinds){rise(kinds,{y:8});kinds.scrollIntoView?.({block:'nearest',behavior:reduced()?'auto':'smooth'});}}
    else{revealWords(title,{delay:40});riseAll(form.querySelectorAll('[data-in]'),{start:120,gap:34,y:14*direction});}
    if(focus)title.focus({preventScroll:true});
    const parts=[...new Set(steps.map(item=>item.part))],now=parts.indexOf(s.part),inPart=steps.filter(item=>item.part===s.part),fill=(inPart.indexOf(s)+1)/inPart.length;
    host.querySelectorAll('[data-part]').forEach(li=>{const at=parts.indexOf(li.dataset.part);li.classList.toggle('is-now',at===now);li.classList.toggle('is-done',at<now);li.style.setProperty('--fill',String(at<now?1:at===now?fill:0));});
    const bar=$('[data-progress]'),to=(index+1)/steps.length;
    bar.animate?.([{transform:`scaleX(${bar.dataset.at||0})`},{transform:`scaleX(${to})`}],{duration:620,easing:ease.move,fill:'forwards'});bar.dataset.at=to;
    $('[data-do="back"]').hidden=index===0;
    renderMonitor(s.id);renderSlate();updateDateAdvice();updateNext();if(s.id==='who')mailFix();trail?.soon();
    say(t('{n}번째 질문: {title}',{n:index+1,title:form.querySelector('[data-title]').getAttribute('aria-label')}));
  }
  function go(to,direction,after){
    // 상세페이지를 읽는 동안에는 장을 옮기지 않는다. 읽기가 끝나며 채운 답과 사진을 첫 장이 그린다(구현 검수 CA3).
    if(busy||view.read?.phase==='reading'||to<0||to>=steps.length)return;busy=true;aim=to;trail?.soon();
    // 넘기는 사이에 뒤로 가기가 또 왔으면(aim이 더 앞) 이어서 간다.
    Promise.all([...form.children].map(el=>sink(el,{duration:150}))).then(()=>{const next=aim;index=aim=to;render(direction);busy=false;saved();after?.();if(next!==to)go(next,-1);});
  }
  // 보내기 단추는 막지 않는다. 빠진 게 있으면 단추에 무엇인지 쓰고, 누르면 그 칸으로 데려간다.
  // 주소 칸은 서버가 보낼 때 읽지 못하는 글(빈칸 섞인 검색어 따위)이면 거절하므로, 보내기 전에 자료 화면 맨 위 그 칸으로 데려간다(3판 검수 P2).
  const missing=()=>view.sending?null:!a.name?{step:'files',bind:'name',text:k('광고할 것의 이름을 알려 주세요')}:!pageLinkOk(a.pageUrl)?{step:'files',bind:'pageUrl',text:k('적어 주신 주소를 다시 확인해 주세요')}:!(a.contactName&&(a.email||a.phone))?{step:'who',bind:a.contactName?'email':'contactName',text:k('성함과 연락받을 곳을 알려 주세요')}:!(a.consent&&a.rights)?{step:'review',bind:a.consent?'rights':'consent',text:k('동의 칸을 확인해 주세요')}:null;
  function updateNext(){
    const gap=step().id==='review'?missing():null;
    const id=step().id,later=id==='files'&&slotsFor(a.kind).some(slot=>needOf(a,slot)&&!filesOf(a,slot.id).length&&!a.slots[slot.id]?.none);
    $('[data-next-label]').textContent=id==='review'?(view.waiting?t('올리는 중'):gap?t(gap.text):t('의뢰서 보내기')):id==='page'?pageNextLabel():id==='more'&&a.finish!=='custom'?t('추천대로 할게요'):later?t('나중에 보낼게요'):t('다음',null,'step');
    $('[data-do="next"]').classList.toggle('is-gap',!!gap);
    // 읽는 동안에는 주 단추를 잠근다. 잠근 표시(data-read-lock)가 있는 단추만 풀어, 보내는 동안의 잠금(lock)은 건드리지 않는다.
    const nextButton=$('[data-do="next"]'),reading=id==='page'&&view.read.phase==='reading';
    if(reading){nextButton.disabled=true;nextButton.dataset.readLock='1';}else if(nextButton.dataset.readLock){nextButton.disabled=false;delete nextButton.dataset.readLock;}
  }
  // 첫 장의 주 단추: 읽는 중 · 읽어 옴 · 아직 읽지 않은 주소 · 읽지 못한 주소 · 빈 칸에 따라 말이 바뀐다.
  function pageNextLabel(){const intent=pageIntent(view.read,a.pageUrl);return intent==='reading'?t('읽는 중이에요'):intent==='read'?t('읽어서 채우기'):intent==='next'?t('다음',null,'step'):t('주소 없이 직접 쓸게요');}
  // 읽은 사진을 칸에 맞춘다: 뗀 앞 읽기 사진(dropped)을 빼고 붙인 사진(files)을 더한다. 올리는 중인 파일(id 없음)은 건드리지 않는다.
  function syncPageFiles(files,dropped){
    const gone=new Set(dropped||[]);
    for(const slot of Object.values(a.slots||{}))slot.files=(slot.files||[]).filter(file=>!file.id||!gone.has(file.id));
    for(const file of files||[]){const slot=a.slots[file.slot]||(a.slots[file.slot]={files:[]});if(!slot.files.some(item=>item.id===file.id))slot.files.push(file);if(slot.none)slot.none=false;}
  }
  function paintReadSteps(){const list=form.querySelector('[data-read-steps]');if(!list)return;[...list.children].forEach((li,at)=>{li.className=at<view.read.at?'is-done':at===view.read.at?'is-now':'';});}
  // 서버에 선 읽기를 화면이 받아들이는 한 길(설계 검토 1절 가). 읽기 요청이 응답 없이 끝난 뒤(멈춤, 시간 넘김, 연결 끊김)와 저장 응답 뒤에 쓴다.
  // 서버의 읽기가 화면이 아는 마지막 읽기(known)보다 새것일 때만 받는다. 늦게 온 옛 저장 응답이 새 읽기를 되돌리지 않게 적은 시각으로 견준다.
  // 돌려주는 값은 받은 읽기, 서버의 쪽 사진, 칸에서 뗄 쪽 사진 id(서버 목록에 없는 것)다. 받을 것이 없으면 null이다.
  const readAt=read=>Date.parse(read?.at||'')||0;
  function newerRead(live,known){
    if(!live?.read?.ok||readAt(live.read)<=readAt(known))return null;
    const keep=new Set((live.files||[]).map(file=>file.id));
    return {read:live.read,files:live.files||[],dropped:Object.values(a.slots||{}).flatMap(slot=>slot.files||[]).filter(file=>file.source==='page'&&file.id&&!keep.has(file.id)).map(file=>file.id)};
  }
  // 저장 응답 뒤: 읽기 응답이 끊긴 사이 서버가 적은 읽기가 있으면 「읽어 온 것」과 칸 사진을 서버에 맞춘다. 답은 읽는 중에 다시 맞출 때(startPageRead)와 같은 규칙으로,
  // 앞 읽기가 넣은 값 그대로인 칸과 빈 칸만 새 읽기로 바꾼다. 그래야 다음 읽기가 견줄 앞 읽기(result)와 답을 채운 읽기가 같다(3회차 CA4).
  // 손님이 첫 장에 다른 주소를 적고 있으면 그 주소 칸은 그대로 두고 읽은 결과만 바꿔 두며, 적는 칸의 초점을 지키려고 다시 그리지 않는다(3회차 CA5).
  // 다른 장에 있으면 바뀐 갈래, 사진 칸, 한마디 고르기 줄, 요약이 보이게 그 장을 다시 그린다(3회차 카본 A1). 글을 적는 중이면 장을 갈아 끼우지 않고
  // 다른 칸과 칩만 그 자리에서 맞추며, 적는 칸은 화면에 보이는 값을 답으로 둔다(4회차 CA1 · 카본 A1, 6회차 CA1). 휴대폰 한글 자판은 조합 신호를 내지 않고
  // 저장 응답 뒤의 초점 옮기기는 자판을 내리므로 적는 중에는 다시 그리지 않으며(7회차 CA1 · CA4), 초점이 빠질 때 다시 그리는 길은 누르던 단추를 지워
  // 쓰지 않는다(5회차 CA1 · CA2). 갈래가 바뀐 장의 짜임과 사진 칸은 장을 옮길 때 맞는다.
  function adoptLate(){
    const r=view.read;if(closed||r.phase==='reading'||!backend.readNow)return;
    const got=newerRead(backend.readNow(),r.result);if(!got)return;
    syncPageFiles(got.files,got.dropped);const moved=applyPageRead(a,got.read,r.result,{locked:ctx.paid||!!ctx.paidPackage});if(moved)view.group=moved;
    const raw=String(a.pageUrl||'').trim(),shown=!raw||raw===got.read.url||raw===r.url;
    if(shown){a.pageUrl=got.read.url||a.pageUrl;view.read={phase:'done',url:got.read.url||'',result:got.read};}else view.read={...r,result:got.read};
    if(step().id!=='page'&&typing()){patchStep();updateNext();}
    else if((step().id==='page'?shown:true)&&!busy)render(0,{focus:false});else updateNext();
    renderSlate();saved();
  }
  // 글을 적는 중: 장을 갈아 끼우지 않고 같은 장의 나머지 칸과 칩만 답으로 고쳐 쓴다. 적는 칸은 화면에 보이는 값을 답으로 둔다.
  function patchStep(){
    const at=document.activeElement;
    form.querySelectorAll('[data-bind]').forEach(el=>{const bind=el.dataset.bind;if(el===at){if(typeof a[bind]==='string'&&el.value!==a[bind])a[bind]=el.value;return;}if(bind==='refUrl'||bind.startsWith('persona.')||!['INPUT','TEXTAREA'].includes(el.tagName)||['checkbox','radio','file'].includes(el.type))return;const value=a[bind];if(typeof value==='string'&&el.value!==value)el.value=value;});
    const mark=(sel,on)=>form.querySelectorAll(sel).forEach(item=>{const yes=on(item);item.classList.toggle('is-on',yes);item.setAttribute('aria-pressed',yes?'true':'false');});
    mark('[data-do="kind"]',item=>item.dataset.id===a.kind);mark('[data-do="action"]',item=>item.dataset.id===shownAction());mark('[data-do="coreline"]',item=>item.textContent===a.oneThing);
    updateCopy();syncSlots();
  }
  // 결제가 바뀌어 장의 짜임(구성 칩 · 끝 화면 칩 · 시작가)이 달라질 때: 적는 중이어도 장을 다시 그리고, 적던 칸과 커서를 그대로 돌려준다(12-19 검수 GA2).
  function renderKeep(){const at=typing()?document.activeElement:null,bind=at?.dataset?.bind||'',from=at?.selectionStart,to=at?.selectionEnd;if(bind&&typeof a[bind]==='string'&&at.value!==a[bind])a[bind]=at.value;render(0,{focus:false,stay:true});if(!bind)return;const el=form.querySelector(`[data-bind="${bind}"]`);if(!el)return;el.focus?.({preventScroll:true});try{if(Number.isInteger(from))el.setSelectionRange?.(from,to);}catch{}}
  const typing=()=>{const el=document.activeElement;return !!el&&!!form.contains?.(el)&&(el.tagName==='TEXTAREA'||el.tagName==='INPUT'&&!['checkbox','radio','button'].includes(el.type));};
  // 응답을 기다리는 짧은 한도: 서버 상태를 다시 읽다 걸려도 첫 장이 「읽고 있어요」에 머물지 않게 한다. 한도가 지나면 그 요청도 끊어(ctrl),
  // 늦게 온 옛 프로젝트가 그사이 저장한 새 프로젝트를 덮지 않게 한다(3회차 카본 A3).
  const within=(work,ms,ctrl)=>new Promise(resolve=>{const timer=setTimeout(()=>{ctrl?.abort();resolve(null);},ms);Promise.resolve(work).then(value=>{clearTimeout(timer);resolve(value);},()=>{clearTimeout(timer);resolve(null);});});
  async function startPageRead(url){
    const ctrl=new AbortController(),before=view.read,r={phase:'reading',url,at:0,ctrl,stopped:false,result:before.result};
    view.read=r;showError('');render(0,{focus:false});say(t('상세페이지를 읽고 있어요'));
    const started=Date.now(),tick=setInterval(()=>{const spent=Date.now()-started,at=spent<3000?0:spent<9000?1:2;if(at!==r.at){r.at=at;if(step().id==='page')paintReadSteps();}},400);
    const timer=setTimeout(()=>ctrl.abort(),READ_LIMIT_MS);
    let got=null,error=null;
    try{got=await backend.read({url},{signal:ctrl.signal});}catch(err){error=err;}
    clearTimeout(timer);clearInterval(tick);
    if(closed||view.read!==r)return;
    const onPage=step().id==='page',done=next=>{view.read=next;if(onPage)render(0,{focus:false});else updateNext();renderSlate();};
    // 앞서 읽어 둔 것이 있으면 서버도 그것을 그대로 둔다. 화면도 그 주소와 「읽어 온 것」으로 돌아가, 넣은 주소와 붙은 사진이 어긋나지 않게 한다(설계 검토 CA5 · A3).
    // 앞서 읽은 것이 없으면 넣은 주소를 「해 본 주소」(url)로 둔다. 주 단추가 같은 주소를 다시 읽지 않고 다음 장으로 가며, 주소를 고치면 다시 읽는다(구현 검수 CA1).
    const back=message=>{if(r.result?.ok){a.pageUrl=r.result.url||a.pageUrl;done({phase:'done',url:r.result.url||'',result:r.result});}else{a.pageUrl=url;done({phase:'ask',url,result:r.result});}saved();if(message)showError(message);};
    // 응답 없이 끝난 읽기(멈춤, 시간 넘김, 연결 끊김)는 서버가 이미 적었을 수 있다. 프로젝트를 다시 읽어 더 새 읽기가 서 있으면 그것을 받는다(구현 검수 CA2 · 2회차 CA3, 설계 검토 1절 가).
    // 서버가 상태 코드로 답한 거절(400, 409, 429 따위)은 적지 않은 것이 확실해 다시 읽지 않는다.
    if(!got?.read?.ok&&(r.stopped||error&&!error.status)){
      r.sync=new AbortController();
      const late=newerRead(await within(backend.readState?.({signal:r.sync.signal}),8000,r.sync),r.result);
      if(closed||view.read!==r)return;
      if(late)got=late;
      else if(r.stopped){back('');toast(t('읽기를 멈췄어요.'));return;}
    }
    if(got?.read?.ok){
      // 주소는 서버가 적은 주소(옮겨진 뒤의 주소)로 맞춘다. 다시 열 때와 늦게 받을 때도 같은 주소를 써서, 그대로 넘어가도 같은 쪽을 또 읽지 않는다(3회차 카본 A4).
      syncPageFiles(got.files,got.dropped);const group=applyPageRead(a,got.read,r.result,{locked:ctx.paid||!!ctx.paidPackage});if(group)view.group=group;const at=got.read.url||url;a.pageUrl=at;
      done({phase:'done',url:at,result:got.read});saved();say(t('상세페이지에서 읽어 왔어요'));
      return;
    }
    // 서버가 요청을 돌려보냈으면(주소 꼴, 이미 보낸 의뢰서, 화면을 새로 고쳐야 함) 그 말을 그대로 알리고 주소 칸으로 돌아간다.
    if(error&&[400,403,404,409].includes(error.status)){back(error.message||t('지금은 읽지 못했어요. 다음 장부터 직접 적어 주세요.'));return;}
    const reason=got?.read?.reason||(error?.name==='AbortError'?'timeout':error?.status===429?'busy':'unreachable');
    if(r.result?.ok){back(t('새 주소는 읽지 못해서 앞서 읽은 내용을 그대로 뒀어요.'));return;}
    a.pageUrl=url;done({phase:'failed',url,reason:readWhy(reason),result:r.result});saved();say(t('이 주소는 읽지 못했어요'));
  }
  function showError(text){const box=$('[data-error]');box.textContent=text;box.hidden=!text;}
  let toastTimer=0;
  function toast(text){warned=false;let box=host.querySelector('.sx-q-toast');if(!box){box=document.createElement('p');box.className='sx-q-toast sx-small';box.setAttribute('role','status');host.append(box);}box.textContent=text;box.classList.add('is-on');inSight(box);clearTimeout(toastTimer);toastTimer=setTimeout(()=>{box.classList.remove('is-on');warned=false;},4200);}
  // ── 모니터: 지금 답이 화면에서 어떻게 되는지 ──
  function frame(a2,inner=''){return `<div class="sx-q-frame" data-frame data-ratio="${ratioOf(a2)}">${inner}</div>`;}
  function monSwap(html){
    const old=mon.firstElementChild;mon.innerHTML=html;
    [...mon.children].forEach(child=>play(child,[{opacity:0},{opacity:1}],{duration:520}));
    return old;
  }
  // 출연진 무대의 탭(화면에만). 단계를 다시 열면 고른 것에 맞는 탭에서 선다.
  let castTab=castTabOf(a,ctx);
  function renderMonitor(id){
    if(id!=='model')castTab=castTabOf(a,ctx);
    if(id==='model'){monSwap(castStage(a,{tab:castTab},ctx));if(castTab!=='custom'&&!tabChoice(a,castTab))leadFilm(leadOf(a,castTab));stage();return;}
    monSwap('');stage();
  }
  function stage(){skyDate();}
  function skyDate(){const box=$('[data-sky-date]');if(!box)return;box.dataset.label=t('받고 싶은 날');const on=!!a.date&&!a.dateFree;box.classList.toggle('is-on',on);if(on){const [y,m,d]=a.date.split('-').map(Number);box.textContent=`${m}.${String(d).padStart(2,'0')}`;}}
  function updateCopy(){const box=$('[data-copy]');if(!box)return;const text=step().id==='words'?(a.screenText||a.name||''):(a.oneThing||a.name||'');box.textContent='';text.split('\n').slice(0,3).forEach((line,i)=>{const p=document.createElement('p');p.textContent=line;box.append(p);});}
  // 의뢰서 탭(11-13): 글자 화면 광고 틀 아래쪽의 고지 문구 자리.
  function updateNoticeLine(){const line=$('[data-notice-line]');if(!line)return;const on=noticeOn(a);line.hidden=!on;line.textContent=on?(a.noticeText||t('고지 문구가 들어갈 자리')):'';}
  // 주소 칸(3판): 주소가 생기거나 지워지면 사진 칸만 다시 그려 「꼭」 · 「있으면」과 「지금 없어요」 알약을 맞춘다. 초점은 주소 칸에 그대로 있다.
  function updateDateAdvice(){
    const note=$('[data-date-advice]');if(!note)return;
    const need=needDays(a);note.hidden=false;note.classList.remove('is-tight');
    if(a.dateFree){note.textContent=t('날짜는 저희가 먼저 제안할게요.');return;}
    // 3판: 달력이 접혀 있으면 색 이야기는 보이지 않는 것을 가리키고, 걸리는 날수는 바로 아래 줄(dueLine)이 이미 말한다.
    if(!a.date&&need&&!$('[data-cal-box]')?.open){note.hidden=true;note.textContent='';return;}
    if(!a.date){note.textContent=need?(pkgOf(a).photo?t('색이 칠해진 날은 넉넉해요. 첫 장을 주고받는 데 일주일쯤, 결제하신 뒤 만드는 데 {days}일을 잡았어요.',{days:pkgOf(a).days}):t('색이 칠해진 날은 넉넉해요. 방향과 글 콘티를 주고받는 데 일주일쯤, 결제하신 뒤 만드는 데 {days}일을 잡았어요.',{days:pkgOf(a).days})):t('기간은 담당자와 정해요. 원하시는 날을 골라 주세요.');return;}
    const days=Math.round((Date.parse(a.date+'T00:00:00Z')-todayKst())/DAY_MS);
    if(!need){note.textContent=days<0?t('지난 날짜예요. 다시 골라 주세요.'):t('{date}로 받아 두고, 기간은 담당자와 정해요.',{date:dayLabel(a.date)});return;}
    note.classList.toggle('is-tight',days<need);
    note.textContent=days<0?t('지난 날짜예요. 다시 골라 주세요.'):days<need?t('{date}은 빠듯해요. 맞출 수 있는지 먼저 말씀드릴게요.',{date:dayLabel(a.date)}):t('{date}, 넉넉한 날이에요.',{date:dayLabel(a.date)});
  }
  // 메일 주소 오타(11-26 추천): 흔한 메일 주소와 한두 글자 다르면 고친 주소를 제안한다. 누르면 바꾼다.
  function mailFix(){
    const box=$('[data-mail-fix]');if(!box)return;const fix=mailSuggest(a.email);box.hidden=!fix;
    box.innerHTML=fix?`${esc(t('혹시 {mail}인가요?',{mail:fix}))} <button type="button" class="sx-link" data-do="fixmail" data-id="${esc(fix)}">${esc(t('바꾸기'))}</button>`:'';
  }
  function renderSlate(){
    const rows=slateRows(a,!!ctx.paid);
    $('[data-slate-count]').textContent=rows.length;
    const known=new Map([...lines.querySelectorAll('[data-k]')].map(el=>[el.dataset.k,el]));
    rows.forEach(([key,value],i)=>{
      let el=known.get(key);
      if(!el){el=document.createElement('div');el.className='sx-q-line sx-small';el.dataset.k=key;el.innerHTML=`<span class="k">${esc(t(key))}</span><span class="v"></span>`;lines.append(el);el.querySelector('.v').textContent=value;typeIn(el.querySelector('.v'),value);play(el,[{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'translateY(0)'}],{duration:320});}
      else{const label=el.querySelector('.k'),name=t(key);if(label.textContent!==name)label.textContent=name;if(el.querySelector('.v').dataset.v!==value){typeIn(el.querySelector('.v'),value);}}
      el.querySelector('.v').dataset.v=value;known.delete(key);
    });
    known.forEach(el=>el.remove());
    const box=lines;box.scrollTop=box.scrollHeight;
  }
  function toggleIn(list,value,max=99){const at=list.indexOf(value);if(at>=0)list.splice(at,1);else{if(list.length>=max)list.shift();list.push(value);}}
  function setRows(group,id){form.querySelectorAll(`[data-do="${group}"]`).forEach(el=>{const on=el.dataset.id===id;el.classList.toggle('is-on',on);el.setAttribute('aria-checked',on?'true':'false');const mark=el.querySelector('.sx-row-mark');/* 고른 표시의 움직임은 끝 모습을 붙들고 있어(fill both), 다른 줄을 고르면 거둬야 옛 줄의 표시가 사라진다. */mark?.getAnimations?.().forEach(animation=>animation.cancel());if(on)play(mark,[{transform:'scale(0)'},{transform:'scale(1)'}],{duration:320});});}
  function setChip(el,on){el.classList.toggle('is-on',on);el.setAttribute('aria-pressed',on?'true':'false');play(el,[{transform:'scale(.96)'},{transform:'scale(1)'}],{duration:220});}
  // 그림 바꾸기(사람 · 업종 그림): 새 그림을 다 받은 뒤 srcset · 꼴(data-shot) · src를 한 번에 바꾼다 — 브라우저는 새 그림이 올 때까지 옛 그림을 그리므로,
  // 먼저 바꾸면 옛 사람 사진이 작품 그림의 꼴(검정 여백)로 줄어 보인다. 받는 사이 다른 그림을 고르면 앞 바꾸기는 버리고, 지금 그림으로 되돌아오면 흐림만 걷는다.
  function crossfade(img,src,set=''){if(!img)return;const pending=swaps.get(img);if(img.getAttribute('src')===src){if(pending){swaps.delete(img);play(img,[{opacity:.25},{opacity:1}],{duration:300});}return;}if(pending?.src===src)return;const token={src};swaps.set(img,token);const next=new Image();if(set){next.sizes=SCENE_SIZES;next.srcset=set;}next.src=src;Promise.all([play(img,[{opacity:1},{opacity:.25}],{duration:120}).finished,next.decode?next.decode().catch(()=>{}):null]).then(()=>{if(swaps.get(img)!==token)return;swaps.delete(img);if(set){img.sizes=SCENE_SIZES;img.srcset=set;}else dropSrcset(img);const shape=set?'':shotShape(src);if(shape)img.dataset.shot=shape;else delete img.dataset.shot;img.toggleAttribute('data-cap',!set&&!shape);img.src=src;play(img,[{opacity:.25,transform:'scale(1.035)'},{opacity:1,transform:'scale(1)'}],{duration:620});});}

  const actions={
    exit(event){event.preventDefault();void leave();},
    next(){
      // 첫 장(12-18): 아직 읽지 않은 주소가 있으면 읽고, 그 밖에는 다음 장으로 간다. 바깥 읽기를 늘 막는 쇼핑몰은 기다리지 않고 바로 「직접 적기」로 잇는다.
      if(step().id==='page'){
        const r=view.read,intent=pageIntent(r,a.pageUrl);if(intent==='reading')return;
        if(intent==='read'){
          const url=reqData.startUrlOf(String(a.pageUrl||'').trim());
          if(!url){showError(t('주소를 확인해 주세요. 예) https://example.com/products/12'));form.querySelector('[data-bind="pageUrl"]')?.focus();return;}
          if(READ_BLOCKED.test(hostOf(url))&&r.result?.ok){a.pageUrl=r.result.url||url;view.read={phase:'done',url:r.result.url||'',result:r.result};render(0,{focus:false});saved();showError(t('새 주소는 읽지 못해서 앞서 읽은 내용을 그대로 뒀어요.'));return;}
          if(READ_BLOCKED.test(hostOf(url))){a.pageUrl=url;view.read={phase:'failed',url,reason:'blocked',result:r.result};render(0,{focus:false});saved();say(t('이 주소는 읽지 못했어요'));return;}
          startPageRead(url);return;
        }
        // 「다른 주소로 다시 읽기」를 눌렀다가 읽은 주소 그대로 넘어가면 「읽어 온 것」으로 돌려 둔다. 돌아왔을 때 주소 칸 대신 읽은 내용이 선다.
        // 읽은 뒤의 주소는 어디서나 서버가 적은 주소(result.url)라 꼴이 갈리지 않는다(3회차 CA7 · 카본 A4).
        if(r.phase==='ask'&&r.result?.ok&&String(a.pageUrl||'').trim()===r.result.url)view.read={phase:'done',url:r.result.url,result:r.result};
        go(index+1,1);return;
      }
      if(step().id==='review'){
        const gap=missing();if(!gap)return submit();
        const focusGap=()=>form.querySelector(`[data-bind="${gap.bind}"]`)?.focus();
        if(gap.step==='review')return focusGap();
        const to=steps.findIndex(item=>item.id===gap.step);go(to,-1,focusGap);return;
      }
      // 같은 이름(11-26 중복 확인): 이 기기에서 같은 이름으로 보낸 의뢰가 있으면 한 번 알리고, 「새 의뢰로 계속」을 누르면 넘어간다. 3판부터 이름 칸은 자료 화면 맨 위다.
      // 이미 보낸 의뢰서를 방 안에서 고치실 때(firstSend가 거짓)는 묻지 않는다. 그 이름은 고치고 계신 그 의뢰서다(12-26 검수).
      if(step().id==='files'&&!view.nameOk&&backend.firstSend!==false){const at=sentBefore(a.name);if(at&&view.sameName!==at){view.sameName=at;render(0,{focus:false});form.querySelector('[data-same-name]')?.focus?.({preventScroll:true});return;}}
      if(step().id==='what'&&view.group==='product'&&!a.kind){showError(t('어떤 제품인지 하나 골라 주세요'));form.querySelector('[data-do="kind"]')?.focus({preventScroll:true});return;}
      if(step().id==='more'&&!a.finish){a.finish='rec';saved();}
      go(index+1,1);
    },
    back(){go(index-1,-1);},
    nameok(){view.nameOk=true;view.sameName='';go(index+1,1);},
    // 갈래(11-26): 제품이면 업종 칩이 열리고, 다른 갈래는 그 업종으로 바로 정한다. 고른 것이 없으면 그 갈래의 추천 올릴 곳 · 길이를 미리 골라 둔다.
    group(el){
      const group=GROUPS.find(item=>item.id===el.dataset.id);if(!group)return;
      const changed=view.group!==group.id;view.group=group.id;view.peek='';
      if(group.id!=='product')a.kind=group.kinds[0];else if(!group.kinds.includes(a.kind))a.kind='';
      a.pendingProduct=group.id==='product'&&!a.kind;alignPagePhotos(a);
      if(changed||!a.package||!a.channels.length){a.channels=[group.channel];/* GB2(v4): 결제가 확인된 구성은 갈래를 바꿔도 그대로 둔다. GA24(v4-r2): 구성이 미정인 결제 건은 추천값으로 채우지 않고 손님이 고르게 한다. */if(!ctx.paidPackage&&!ctx.paid)a.package=group.package;}
      render(0,{focus:false,stay:true});form.querySelector(`[data-do="group"][data-id="${group.id}"]`)?.focus({preventScroll:true});writeNow();
    },
    guessopen(){view.guess={...view.guess,open:true};render(0,{focus:false,stay:true});form.querySelector('[data-guess]')?.focus();},
    guessgo(){const box=form.querySelector('[data-guess]'),text=box?.value.trim()||'';if(!text)return;view.guess={open:true,text,tried:true,group:guessGroup(text)};view.peek=view.guess.group;render(0,{focus:false,stay:true});form.querySelector('[data-guess-out]')?.focus({preventScroll:true});},
    finish(el){a.finish=el.dataset.id;render(0,{focus:false});form.querySelector(`[data-do="finish"]`)?.focus({preventScroll:true});saved();},
    fitfeel(el){a.win=a.win===el.dataset.id?'':el.dataset.id;form.querySelectorAll('[data-do="fitfeel"]').forEach(item=>setChip(item,item.dataset.id===a.win));renderSlate();saved();},
    // 12-18: 참고 연출(oneThing)은 핵심 세 칸에서 고치니 「비우기」는 느낌만 비운다.
    clearfit(){a.win='';render(0,{focus:false});form.querySelector('[data-do="finish"]')?.focus({preventScroll:true});renderSlate();saved();},
    readstop(){const r=view.read;if(r.phase!=='reading')return;r.stopped=true;r.ctrl?.abort();r.sync?.abort();},
    // 다시 읽기: 못 읽은 주소를 한 번 더 읽는다. 손님이 칸의 주소를 고쳤으면 주 단추와 같이 고친 주소를 읽는다(3회차 CA2).
    readretry(){const r=view.read;if(r.phase!=='failed')return;const raw=String(a.pageUrl||'').trim();if(raw&&raw!==r.url)return actions.next();if(r.url)startPageRead(r.url);},
    readagain(){view.read={phase:'ask',url:view.read.url||view.read.result?.url||'',result:view.read.result};render(0,{focus:false});const input=form.querySelector('[data-bind="pageUrl"]');input?.focus();input?.select?.();},
    // 칩에 보이는 글을 그대로 답으로 둔다. 글을 적는 중 늦게 받은 읽기로 읽기 결과가 바뀌어도 누른 칩과 다른 문구가 저장되지 않게(상세페이지 읽기 검수 GA3).
    coreline(el){const line=String(el.textContent||'').slice(0,300);if(!line)return;a.oneThing=line;if(Array.isArray(a.readFilled)&&a.readFilled.includes('oneThing'))a.readFilled=a.readFilled.filter(key=>key!=='oneThing');const input=form.querySelector('[data-bind="oneThing"]');if(input)input.value=line;form.querySelectorAll('[data-do="coreline"]').forEach(item=>setChip(item,item===el));updateCopy();renderSlate();saved();},
    end(el){a.endCard=a.endCard===el.dataset.id?'':el.dataset.id;form.querySelectorAll('[data-do="end"]').forEach(item=>setChip(item,item.dataset.id===a.endCard));const line=form.querySelector('[data-end-line]');if(line)line.hidden=a.endCard==='logo';renderSlate();saved();},
    day(el){if(el.disabled)return;a.date=el.dataset.id;a.dateFree=false;form.querySelectorAll('[data-do="day"]').forEach(item=>item.setAttribute('aria-pressed',item===el?'true':'false'));syncDatePicks();updateDateAdvice();skyDate();renderSlate();saved();},
    calmove(el){view.page=Math.max(0,Math.min(3,view.page+Number(el.dataset.id)));const cal=form.querySelector('[data-cal]');if(cal){
      // 화살표는 쓰던 것을 새 달력에 옮겨 단다. 잇달아 누르는 단추라, 새로 그리면 곧바로 이은 누름을 다른 단추로 본다(press.mjs).
      const box=document.createElement('div'),moves='[data-do="calmove"]',was=[...cal.querySelectorAll(moves)];box.innerHTML=calendarView(a,view.page);
      box.querySelectorAll(moves).forEach((item,i)=>{was[i].disabled=item.disabled;item.replaceWith(was[i]);});cal.replaceWith(box.firstElementChild);el.focus({preventScroll:true});}},
    recdate(){a.date=recDay(a);a.dateFree=false;const at=Math.floor((Date.parse(a.date+'T00:00:00Z')-todayKst())/DAY_MS/35);if(at!==view.page){view.page=Math.max(0,Math.min(3,at+0));const cal=form.querySelector('[data-cal]');if(cal){const box=document.createElement('div');box.innerHTML=calendarView(a,view.page);cal.replaceWith(box.firstElementChild);}}form.querySelectorAll('[data-do="day"]').forEach(item=>item.setAttribute('aria-pressed',item.dataset.id===a.date?'true':'false'));syncDatePicks();updateDateAdvice();skyDate();renderSlate();saved();},
    fixmail(el){/* GA15(v4-r2): 보내는 중 · 응답 확인 중에는 동의 값을 바꾸지 않는다. GA2(v4-r3): 이메일도 바꾸지 않는다. */if(view.sending)return;if(a.email!==el.dataset.id&&!view.sending)a.marketingConsent=false;a.email=el.dataset.id;const input=form.querySelector('[data-bind="email"]');if(input)input.value=a.email;mailFix();input?.focus({preventScroll:true});renderSlate();saved();},
    goto(el){const to=steps.findIndex(item=>item.id===el.dataset.id);if(to>=0)go(to,-1);},
    async later(){const ok=await writeNow();if(sent)return;if(ok){backend.later?.(a,step().id);toast(t('저장했어요. 이 기기에서 다시 열면 여기부터 이어서 쓸 수 있어요.'));}else toast(t('지금은 저장하지 못했어요. 인터넷 연결을 확인해 주세요.'));},
    sheet(){setSheet(!host.classList.contains('sheet-open'));},
    kind(el){a.kind=el.dataset.id;a.pendingProduct=false;alignPagePhotos(a);showError('');form.querySelectorAll('[data-do="kind"]').forEach(item=>setChip(item,item.dataset.id===a.kind));renderSlate();saved();},
    channel(el){toggleIn(a.channels,el.dataset.id);setChip(el,a.channels.includes(el.dataset.id));renderSlate();saved();},
    package(el){if(ctx.paidPackage&&el.dataset.id!==ctx.paidPackage){showError(t('이미 결제가 확인된 의뢰는 패키지를 바꿀 수 없어요.'));return;}a.package=el.dataset.id;setRows('package',a.package);renderSlate();saved();},
    // 보고 나서 할 일은 고르는 칩이다. 누른 칩이 손님이 고른 행동이 되고 다시 눌러도 꺼지지 않는다(설계 검토 1절 나: 빈 행동으로 보내지 않는다).
    action(el){if(!ACTIONS.some(item=>item.id===el.dataset.id))return;a.action=el.dataset.id;a.actionPicked=true;form.querySelectorAll('[data-do="action"]').forEach(item=>setChip(item,item.dataset.id===a.action));renderSlate();saved();},
    avoid(el){toggleIn(a.avoid,el.dataset.id);setChip(el,a.avoid.includes(el.dataset.id));saved();},
    // 계속 도는 영상(모델의 4초 · 예시 작품)의 멈춤 · 재생. 큰 칸에서 멈춰 두면 사람을 바꿔도 첫 장면에 선다. 글은 play · pause 사건이 맞춘다.
    filmhold(el){const lead=el.dataset.hold==='lead',film=$(lead?'[data-portrait-film]':'[data-win-film]');if(!film)return;if(lead)filmHeld=!film.paused;if(film.paused)film.play().catch(()=>{});else film.pause();},
    notice(el){a.notice=a.notice===el.dataset.id?'':el.dataset.id;form.querySelectorAll('[data-do="notice"]').forEach(item=>setChip(item,item.dataset.id===a.notice));const more=$('[data-notice-more]');if(more){more.innerHTML=noticeMore(a);if(more.firstElementChild)rise(more,{y:6});}updateNoticeLine();saved();},
    refpoint(el){const ref=a.refs[0];toggleIn(ref.points,el.dataset.id);setChip(el,ref.points.includes(el.dataset.id));saved();},
    // 출연진 탭(12-08): 탭 이동은 둘러보기 전용이라 기존 선택(내 모델 · 아이돌 · 캐릭터)을 건드리지 않는다. 아직 아무것도 안 골랐으면 왼쪽 소개도 새 탭 대표에 맞춘다.
    casttab(el){const id=el.dataset.id;if(!castTabsFor(ctx).some(item=>item.id===id))return;castTab=id;renderMonitor('model');if(!choiceText(a)&&!a.models.length&&id!=='custom')showModel(leadOf(a,id)?.id);$(`[data-do="casttab"][data-id="${id}"]`)?.focus({preventScroll:true});},
    model(el){a.models=cleanSelectableModels(a.models);toggleIn(a.models,el.dataset.id,2);a.modelChoice='';dropPick();swapDetail();if(isOriginalCharacter(a.models[0]))a.hair=a.outfit='';syncAppeal();host.querySelectorAll('[data-do="model"]').forEach(item=>{const on=a.models.includes(item.dataset.id);item.classList.toggle('is-on',on);item.setAttribute('aria-pressed',on?'true':'false');const mark=item.querySelector('.sx-cast-mark');if(mark)mark.textContent=on?String(a.models.indexOf(item.dataset.id)+1):'';});form.querySelectorAll('[data-do="modelchoice"]').forEach(item=>setChip(item,false));showModel(el.dataset.id);renderSlate();saved();},
    // 붙인 「내 모델」 칩은 다시 눌러도 꺼지지 않는다 — 끄면 붙임이 풀려 의뢰서 안에서는 되돌릴 길이 없다(판 4 화면 최종 검수 F1). 다른 칩 · 모델을 고를 때만 푼다.
    modelchoice(el){if(['persona','custom'].includes(el.dataset.id)&&a.modelChoice===el.dataset.id)return;/* 맞춤 전속은 신청이라 다시 눌러도 풀리지 않는다. 첫 화면에서 맞춤 전속으로 들어온 손님이 이 단추를 누르면 신청이 풀렸다(12-26 검수) */a.modelChoice=a.modelChoice===el.dataset.id?'':el.dataset.id;a.models=[];if(a.modelChoice!=='persona')dropPick();if(a.modelChoice==='none'&&a.voice==='model')a.voice='';host.querySelectorAll('[data-do="model"]').forEach(item=>{item.classList.remove('is-on');item.setAttribute('aria-pressed','false');item.querySelector('.sx-cast-mark').textContent='';});syncChoice();swapDetail();if(a.modelChoice==='custom'||castTab==='custom'){if(a.modelChoice==='custom'&&ctx.flags.request)castTab='custom';renderMonitor('model');}showChoice();renderSlate();saved();},
    // 맞춤 인물 요청 칸(판 3). 종류를 바꾸면 묻는 칸이 달라져 그 칸만 다시 그리고 누른 단추에 초점을 둔다.
    personakind(el){a.personaRequest.kind=el.dataset.id;redrawPersona(`[data-do="personakind"][data-id="${el.dataset.id}"]`);showChoice();saved();},
    personarelation(el){pickPersona('relation','personarelation',el);},
    personaconsent(el){pickPersona('consentWay','personaconsent',el);},
    personakeep(el){pickPersona('keep','personakeep',el);},
    datefree(el){a.dateFree=!a.dateFree;if(a.dateFree){a.date='';form.querySelectorAll('[data-do="day"]').forEach(item=>item.setAttribute('aria-pressed','false'));}setChip(el,a.dateFree);syncDatePicks();updateDateAdvice();skyDate();renderSlate();saved();},
    approver(el){a.approver=el.dataset.id;form.querySelectorAll('[data-do="approver"]').forEach(item=>setChip(item,item.dataset.id===a.approver));const sub=el.closest('.sx-sub');const more=sub.querySelector('[data-approver-more]');more.innerHTML=approverMore(a);if(more.firstElementChild)rise(more,{y:6});saved();},
    contactlocale(el){a.contactLocale=el.dataset.id;contactPicked=true;form.querySelectorAll('[data-do="contactlocale"]').forEach(item=>setChip(item,item.dataset.id===a.contactLocale));saved();},
    none(el){const id=el.dataset.id,slot=a.slots[id]||(a.slots[id]={files:[]});slot.none=!slot.none;setChip(el,slot.none);el.closest('.sx-slot').classList.toggle('is-none',slot.none);updateSlotStatus(id);saved();},
    // 사진 줄의 단추는 순번이 아니라 그 파일의 열쇠(data-key)로 찾는다. 글을 적는 중 늦게 받은 읽기로 칸의 파일이 바뀌고 줄은 옛 모양이면,
    // 옛 단추가 다른 파일(손님이 올린 사진)을 지우거나 다시 올리지 않게 — 찾지 못하면 줄만 다시 그린다(상세페이지 읽기 검수 GA1).
    async retryfile(el){
      const id=el.dataset.slotId,state=a.slots[id],file=state?.files?.find(item=>fileKey(item)===el.dataset.key),slot=slotOf(id),held=file&&retryable.get(file);if(!slot){clearGoneSlot();return;}if(!file){redrawSlot(slot);return;}if(!held||file.uploading)return;
      delete file.error;file.uploading=true;file.progress=0;redrawSlot(slot);updateSlotStatus(id);
      await track(uploadEntry(id,file,held).then(()=>!!file.error));
      if(sent||!state.files.includes(file))return;
      updateSlotStatus(id);redrawSlot(slot);renderSlate();saved();if(step().id==='files')renderMonitor('files');if(slot.persona)showChoice();
      // 초점은 잃었을 때만(누른 단추가 다시 그려져 사라진 경우 — body) 되돌린다. 손님이 둔 자리는 redrawSlot이 지킨다(최종 검수 F1 · Q1).
      // 올리기에 성공했으면 상태 줄로 — 지우는 단추로 저절로 옮기지 않는다(반응이 없어 다시 누른 Enter · Space가 「지우기」가 되어 방금 올린 파일이 지워지던 키보드 길). 실패해 다시 올리기가 남았을 때만 그 단추로.
      // 코드가 둔 자리(body, 또는 누른 단추가 사라질 때 redrawSlot이 옮긴 그 칸의 상태 줄)에 그대로 있으면 잃은 것으로 본다 — 또 실패했을 때 「다시 올리기」로 돌아오게(최종 검수 -d P2).
      const box=host.querySelector(`[data-slot="${slot.id}"]`),now=document.activeElement,lost=!now||now===document.body||!!box&&box.contains(now)&&now.dataset?.status===slot.id;
      if(lost&&box){if(retryable.has(file))box.querySelector(`[data-do="retryfile"][data-key="${fileKey(file)}"]`)?.focus({preventScroll:true});else{const status=box.querySelector(`[data-status="${slot.id}"]`);if(status){status.setAttribute('tabindex','-1');status.focus({preventScroll:true});}}}
    },
    async removefile(el){
      const id=el.dataset.slotId,state=a.slots[id],file=state?.files?.find(item=>fileKey(item)===el.dataset.key),slot=slotOf(id);if(!slot){clearGoneSlot();return;}if(!file){redrawSlot(slot);return;}
      el.disabled=true;
      try{if(file.id&&!file.error)await backend.remove?.(file.id);}
      catch(error){if(elsewhere(error))return;el.disabled=false;showError(error.message||t('지우지 못했어요. 다시 시도해 주세요.'));return;}
      const at=state.files.indexOf(file);if(at>=0)state.files.splice(at,1);if(file.preview?.startsWith('blob:')){URL.revokeObjectURL(file.preview);blobs.delete(file.preview);}
      if(!slotOf(slot.id)){clearGoneSlot();saved();return;}
      redrawSlot(slot);renderSlate();saved();if(step().id==='files')renderMonitor('files');if(slot.persona)showChoice();
    },
  };
  // 추천 날짜 알약도 「정해진 날짜는 없어요」처럼 고른 차림(is-on)을 바꾼다. 3판 전에는 aria-pressed만 바뀌어 눌러도 고른 것이 보이지 않았다.
  function syncDatePicks(){const rec=form.querySelector('[data-do="recdate"]');if(rec){const on=!!a.date&&a.date===recDay(a);rec.classList.toggle('is-on',on);rec.setAttribute('aria-pressed',on?'true':'false');}const free=form.querySelector('[data-do="datefree"]');if(free){free.classList.toggle('is-on',a.dateFree);free.setAttribute('aria-pressed',a.dateFree?'true':'false');}}
  // 칸 찾기: 업종 준비물 칸, 또는 맞춤 인물 사진 칸(판 3).
  const slotOf=id=>slotsShown(a).find(item=>item.id===id)||PERSONA_SLOTS.find(item=>item.id===id);
  // 내 모델 인물을 풀면(다른 모델 · 다른 길을 고르면) 그 칩을 뺀다 — 저장하면 서버가 붙임을 지우므로 이 화면에서 다시 고를 수 없다. 다시 쓰려면 내 모델에서 다시 고른다(설계 5-4).
  // 브랜드 맞춤 전속 제작 카드(왼쪽 판 · 맞춤 제작 탭)의 고름 표시: 배지 글과 단추의 눌림을 지금 고름에 맞춘다.
  function syncAppeal(){const on=a.modelChoice==='custom';host.querySelectorAll('[data-custom-appeal]').forEach(box=>{box.classList.toggle('is-on',on);});host.querySelectorAll('.sx-custom-appeal-go,.sx-cast-custom-go').forEach(item=>{item.classList.toggle('is-on',on);item.setAttribute('aria-pressed',on?'true':'false');(item.querySelector('span')||item).textContent=on?t('브랜드 맞춤 전속 제작 선택됨'):t('브랜드 맞춤 전속 제작 신청');});}
  function syncChoice(){host.querySelectorAll('[data-do="modelchoice"]').forEach(item=>setChip(item,item.dataset.id===a.modelChoice));syncAppeal();}
  function dropPick(){if(!a.personaPick&&!form.querySelector('[data-do="modelchoice"][data-id="persona"]'))return;a.personaPick=null;form.querySelector('[data-do="modelchoice"][data-id="persona"]')?.remove();}
  // 모델 칸 아래 설명 ↔ 맞춤 인물 요청 칸을 그 자리에서 바꾼다(단계를 다시 그리지 않아 읽던 자리 · 초점이 그대로다). 같은 종류면 그대로 둔다.
  function swapDetail(){
    const old=form.querySelector('.sx-q-who,.sx-q-persona');if(!old)return;
    if((a.modelChoice==='custom'&&ctx.flags.request)===old.classList.contains('sx-q-persona'))return;
    const box=document.createElement('div');box.innerHTML=modelDetail(a,ctx);const next=box.firstElementChild;old.replaceWith(next);rise(next,{y:6});
  }
  function redrawPersona(focus=''){
    const old=form.querySelector('.sx-q-persona');if(!old)return;
    const box=document.createElement('div');box.innerHTML=modelDetail(a,ctx);const next=box.firstElementChild;old.replaceWith(next);
    if(focus)next.querySelector(focus)?.focus({preventScroll:true});
  }
  function pickPersona(key,group,el){const p=a.personaRequest;p[key]=p[key]===el.dataset.id?'':el.dataset.id;form.querySelectorAll(`[data-do="${group}"]`).forEach(item=>setChip(item,item.dataset.id===p[key]));saved();}
  // 판 4 B6: 「추천해 주세요」 · 「사람 없이」를 고르면 카린 같은 한 사람의 이름 · 큰 사진을 남기지 않는다. 고른 것을 풀면 첫 후보로 돌아간다.
  function showChoice(){const text=choiceText(a);if(!text){const first=leadOf(a,castTab)?.id;if(first)showModel(first);return;}const name=$('[data-cast-name]');if(name){name.textContent=text.name;$('[data-cast-line]').textContent=text.line;$('[data-cast-desc]').textContent='';}const leadChoice=tabChoice(a,castTab);if(!leadChoice){const item=leadOf(a,castTab);if(item){crossfade($('[data-portrait]'),bigScene(item),sceneSet(bigScene(item)));leadFilm(item);const lead=$('[data-portrait-name]');if(lead)lead.textContent=`${nameOf(item)} · ${castLine(item)}`;}return;}leadFilm(null);const lead=$('[data-portrait-name]');if(lead)lead.textContent=leadChoice.caption;crossfade($('[data-portrait]'),choiceShot(a),sceneSet(choiceShot(a)));}
  function showModel(id){const item=modelOf(id);if(!item)return;crossfade($('[data-portrait]'),bigScene(item),sceneSet(bigScene(item)));leadFilm(item);const lead=$('[data-portrait-name]');if(lead)lead.textContent=`${nameOf(item)} · ${castLine(item)}`;const name=$('[data-cast-name]');if(name){name.textContent=nameOf(item);$('[data-cast-line]').textContent=MODEL_LINES[id]?.line?t(MODEL_LINES[id].line):'';$('[data-cast-desc]').textContent=isOriginalCharacter(id)?'':t(item.description);}}
  // 큰 칸의 4초. 첫 장면 포스터를 받은 뒤에 영상 칸이 사진(장면)을 덮는다(has-film) — 그 전에 덮으면 검정 칸이 먼저 보인다.
  // 못 받으면(error) 사진으로 돌아가고, 자동 재생이 막히거나 손님이 멈춰 두었으면(filmHeld) 첫 장면에 선다.
  // 사람을 바꿀 때는 지금 영상을 먼저 걷고(0.32초) 새 것을 건다. 넷을 빠르게 훑으면 마지막 사람 것만 받는다.
  let filmTimer=0,filmHeld=false;
  function leadFilm(item){
    const film=$('[data-portrait-film]');if(!film)return;
    const next=stillOnly()?null:modelFilm(item),src=next?.src||'',box=film.parentElement;
    if(src&&film.dataset.src===src)return;
    clearTimeout(filmTimer);box.classList.remove('has-film');film.dataset.src=src;
    filmTimer=setTimeout(()=>{
      if(!film.isConnected||film.dataset.src!==src)return;
      film.pause();
      if(!next){if(film.hasAttribute('src')){film.removeAttribute('src');film.removeAttribute('poster');film.load();}return;}
      const show=()=>{if(film.isConnected&&film.dataset.src===src&&!film.error)box.classList.add('has-film');};
      const still=new Image();still.src=next.poster;(still.decode?still.decode():Promise.reject()).then(show,()=>{if(film.readyState>=2)show();else film.addEventListener('loadeddata',show,{once:true});});
      film.preload=filmHeld?'auto':'none';film.poster=next.poster;film.src=src;if(!filmHeld)film.play().catch(()=>{}).finally(()=>syncHold(film));else syncHold(film);
    },film.hasAttribute('src')?320:0);
  }
  // 모델 벽: 마우스를 올린 칸만 그 사람의 4초를 돌린다(올려 둔 동안만 받는다). 터치 화면 · 움직임 줄이기 · 데이터 절약은 사진 그대로.
  let tileTimer=0;
  function stopTile(film){film.pause();film.removeAttribute('src');film.load();film.remove();}
  function startTile(tile){
    const next=tile.isConnected&&!tile.querySelector('video')&&!stillOnly()&&canHover()?modelFilm(modelOf(tile.dataset.id)):null;if(!next)return;
    mon.querySelectorAll('.sx-wall video').forEach(stopTile);
    const film=document.createElement('video');film.defaultMuted=film.muted=true;film.loop=film.playsInline=true;film.preload='auto';film.poster=next.poster;film.dataset.film='';film.setAttribute('aria-hidden','true');film.src=next.src;
    const name=tile.querySelector('.sx-cast-name');if(name)name.before(film);else tile.append(film);
    film.play().catch(()=>{});
  }
  function updateSlotStatus(id){const box=form.querySelector(`[data-status="${id}"]`),slot=slotOf(id);if(box&&slot)box.innerHTML=slotStatus(a,slot);updateNext();}
  // jobs: 지금 올리는 일. 보내기와 나가기는 이것이 끝나기를 기다린다. 기다리지 않으면 아직 올라가지 않은 파일이 말없이 빠진 채 접수된다(12-26 검수).
  const jobs=new Set(),track=job=>{jobs.add(job);return job.finally(()=>jobs.delete(job));};
  const addFiles=(id,list)=>track(takeFiles(id,list));
  // 못 올린 것이 있으면 참을 돌려준다.
  async function takeFiles(id,list){
    let lost=false;const slot=slotOf(id);if(!slot){clearGoneSlot();toast(t('방금 칸이 바뀌었어요. 지금 보이는 칸에 다시 넣어 주세요.'));return lost;}const state=a.slots[id]||(a.slots[id]={files:[]});
    const shown=new Set([...slotsShown(a),...(a.modelChoice==='custom'?PERSONA_SLOTS:[])].map(item=>item.id));
    for(const file of list){
      const twin=Object.entries(a.slots).find(([key,other])=>shown.has(key)&&(other.files||[]).some(item=>!item.error&&(item.fileName===file.name&&item.byteSize===file.size||item.picked?.name===file.name&&item.picked.size===file.size)));
      if(twin){const where=slotOf(twin[0]);toast(t('이미 「{slot}」에 넣은 파일이에요',{slot:where?t(where.label):''}));continue;}
      if(state.none){state.none=false;const chip=form.querySelector(`[data-do="none"][data-id="${id}"]`);if(chip){setChip(chip,false);chip.closest('.sx-slot')?.classList.remove('is-none');}}
      const entry={fileName:file.name,byteSize:file.size,mimeType:file.type,uploading:true,progress:0};
      if(file.type.startsWith('image/')&&file.type!=='image/heic'&&file.type!=='image/heif'){try{const url=URL.createObjectURL(file),image=await loadImage(url);blobs.add(url);entry.preview=url;entry.width=image.naturalWidth;entry.height=image.naturalHeight;}catch{}}
      state.files.push(entry);redrawSlot(slot);
      await uploadEntry(id,entry,file);if(sent)return lost;
      lost||=!!entry.error;updateSlotStatus(id);redrawSlot(slot);renderSlate();saved();
    }
    if(step().id==='files')renderMonitor('files');
    if(slot.persona)showChoice();
    return lost;
  }
  async function uploadEntry(id,entry,file){
    retryable.delete(entry);
    try{const {preview,...stored}=await backend.upload(id,file,progress=>{entry.progress=progress;updateSlotStatus(id);});Object.assign(entry,stored,{uploading:false});if(preview&&!entry.preview)entry.preview=preview;}
    catch(error){if(elsewhere(error))return;entry.uploading=false;entry.error=error.message||t('올리지 못했어요. 다시 시도해 주세요.');if(canRetry(error))retryable.set(entry,file);}
  }
  // 주소 칸을 고치는 동안 사진 칸의 「꼭 · 있으면」을 제자리에서 다시 그린다(주소 칸 초점은 그대로).
  function redrawNeeds(){
    const now=hasPage(a);
    if(now===view.hadPage)return;
    view.hadPage=now;
    if(step().id!=='files')return;
    slotsFor(a.kind).filter(slot=>slot.need&&slot.kind==='photo').forEach(redrawSlot);
    updateNext();
  }
  // 종류를 바꾼 뒤 남은 다른 종류 칸(slotsShown의 덧칸)은 마지막 사진이 빠지면 없는 칸이다. 칸만 다시 그리면 받을 곳 없는 업로드 칸이 남으므로 묶음을 다시 그려 뺀다 —
  // 마지막 사진을 지웠을 때, 그리고 글을 적는 중 늦게 받은 읽기가 먼저 비워 화면에 옛 줄만 남았을 때(지우기 · 다시 올리기 · 파일 놓기)에 쓴다(12-19 검수 GA5).
  function clearGoneSlot(){renderSlate();if(step().id!=='files')return;syncSlots(true);renderMonitor('files');updateNext();}
  // 자료 장의 사진 칸 묶음만 답에 맞춰 제자리에서 다시 그린다. 글을 적는 중 늦게 받은 읽기가 칸의 파일을 바꿨을 때와 누른 칸이 없어졌을 때 쓴다.
  // 장 전체를 다시 그리지 않아 적는 칸과 자판, 스크롤, 오류 글이 그대로다. 사진을 올린 직후처럼 초점이 파일 고르기 칸에 있어도 읽어 온 사진이 바로 보인다(12-19 설계 검토).
  // 파일 고르기 칸은 옛 것을 새 묶음으로 옮긴다 — 고르는 창이 열린 사이에 묶음이 갈려도 고른 파일이 그 칸으로 들어온다.
  // 묶음 안의 한 줄 적기를 적는 중이면 그대로 둔다(force가 아닐 때). 그동안 남는 옛 단추는 처리기가 막고, 장을 옮기면 맞는다.
  function syncSlots(force=false){
    const main=step().id==='files'?form.querySelector('[data-slots]'):null;if(!main)return;
    const more=form.querySelector('[data-slots-more]'),at=document.activeElement,inside=!!at&&(main.contains(at)||!!more?.contains(at)),ds=inside?at.dataset||{}:{};
    if(ds.bind&&!force)return;
    const own=inside?at.closest('[data-slot]')?.dataset.slot:'',pickers=[main,more].flatMap(box=>box?[...box.querySelectorAll('[data-file]')]:[]);
    const spot=ds.bind?`[data-bind="${ds.bind}"]`:ds.file?`[data-file="${ds.file}"]`:ds.key?`[data-do="${ds.do}"][data-key="${ds.key}"]`:ds.do&&ds.id?`[data-do="${ds.do}"][data-id="${ds.id}"]`:'';
    view.hadPage=hasPage(a);more?.remove();main.outerHTML=slotsArea(a);
    for(const old of pickers)form.querySelector(`[data-file="${old.dataset.file}"]`)?.replaceWith(old);
    if(!inside)return;
    // 초점이 묶음 안에 있었을 때만 같은 자리로 돌려준다. 그 줄이나 칸이 없어졌으면 그 칸의 상태 줄, 칸도 없으면 장 제목이다.
    const target=(spot&&form.querySelector(spot))||(own&&form.querySelector(`[data-status="${own}"]`))||form.querySelector('[data-title]');
    if(target){if(target.dataset.status!==undefined)target.setAttribute('tabindex','-1');target.focus({preventScroll:true});}
  }
  function redrawSlot(slot){
    const old=form.querySelector(`[data-slot="${slot.id}"]`);if(!old)return;
    // 그 칸 안에서 손님 초점이 있던 자리(글 칸 data-bind · 파일 고르기 data-file · 칩 · 줄 단추 data-do)는 새 칸의 같은 자리로 옮긴다 — 글 칸은 커서까지(최종 검수 F1 · Q1, 다시 그리기가 손님 초점을 없애지 않게).
    const active=old.contains(document.activeElement)?document.activeElement:null,ds=active?.dataset||{},caret=ds.bind&&typeof active.selectionStart==='number'?[active.selectionStart,active.selectionEnd]:null;
    // 줄 단추는 줄 번호가 아니라 그 파일의 표(data-key)로 찾는다 — 그 파일이 없어졌으면(지움) 지우는 단추가 아니라 상태 줄로 둔다. 상태 줄에 있던 초점도 새 상태 줄로(최종 검수 -c P1 · P3).
    const spot=ds.bind?`[data-bind="${ds.bind}"]`:ds.file?`[data-file="${ds.file}"]`:ds.key?`[data-do="${ds.do}"][data-key="${ds.key}"]`:ds.status!==undefined?`[data-status="${ds.status}"]`:ds.do?`[data-do="${ds.do}"]${ds.id?`[data-id="${ds.id}"]`:''}`:'';
    const box=document.createElement('div');box.innerHTML=slotView(a,slot);const next=box.firstElementChild;old.replaceWith(next);
    if(active){const again=spot?next.querySelector(spot):null,target=again||next.querySelector(`[data-status="${slot.id}"]`);if(target){if(target.dataset.status!==undefined)target.setAttribute('tabindex','-1');target.focus({preventScroll:true});if(again&&caret)try{again.setSelectionRange(caret[0],caret[1]);}catch{}}}
    const last=next.querySelector('.sx-slot-frame img:last-of-type');if(last)play(last,[{opacity:0,transform:'scale(1.06)'},{opacity:1,transform:'scale(1)'}],{duration:560});
  }
  // 다시 열린 자료와 상세페이지 사진은 서버가 크기를 주지 않으므로 미리보기에서 잰다.
  const measuring=new WeakSet();
  function checkSavedPhotos(){
    for(const slot of slotsShown(a))for(const file of filesOf(a,slot.id)){
      if(!file.preview||file.width||measuring.has(file)||file.uploading)continue;
      measuring.add(file);
      loadImage(file.preview).then(image=>{
        if(closed)return;
        file.width=image.naturalWidth;file.height=image.naturalHeight;
        if(step().id==='files'&&filesOf(a,slot.id).includes(file))updateSlotStatus(slot.id);
      },()=>{}).finally(()=>measuring.delete(file));
    }
  }
  const loadImage=url=>new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=reject;image.src=url;});
  /* 구현 검수 B1: 쓰는 중에 담당자가 크몽 결제를 적으면 서버가 쥔 결제 구성으로 화면을 맞춘다 — 값을 감추고 산 구성 하나만 보인다. 바뀐 것이 있으면 참. */
  // 쓰는 중에 담당자가 결제를 취소했으면 구성 잠금과 결제 안내를 푼다(초대코드 검수 GA3). 다시 적으면 아래 줄이 새 구성으로 맞춘다.
  function syncPaid(){if(ctx.paid&&backend.paidLive&&!backend.paidLive()){ctx.paid=false;ctx.paidPackage='';ctx.prepaid=false;ctx.paidDue='';return true;}const live=backend.paidNow?.()||'',prepaid=!!backend.prepaidNow?.();if(!live||ctx.paid&&ctx.paidPackage===live&&a.package===live&&ctx.prepaid===prepaid)return false;ctx.paid=true;ctx.paidPackage=live;ctx.prepaid=prepaid;a.package=live;return true;}
  // 파일이 올라가는 중에 보내기를 누르셨으면 다 올라간 뒤에 이어서 보낸다. 그사이 다른 장으로 가시면 그만두고, 못 올린 것이 있으면 보내지 않고 그것부터 알린다. 한 번 더 누르시면 올라간 것만 보낸다.
  async function sendAfterUploads(){
    if(view.waiting)return;view.waiting=true;showError('');updateNext();
    const lost=(await Promise.all(jobs)).some(Boolean);view.waiting=false;
    if(closed||sent||busy||step().id!=='review')return;
    render(0,{focus:false,stay:true});if(lost){showError(t('올리지 못했어요. 다시 시도해 주세요.'));return;}
    actions.next();
  }
  async function submit(){
    if(jobs.size)return sendAfterUploads();
    /* 보내는 동안(GB1)에는 후속 안내 동의 칸도 잠근다 — 보낸 값과 화면의 값이 갈리지 않게. 잠금은 화면 상태(view.sending)라 언어를 바꿔 다시 그려도 그대로다(GB1 v3). */ const button=$('[data-do="next"]'),lock=on=>{view.sending=on;const marketing=form.querySelector('[data-bind="marketingConsent"]');if(marketing)marketing.disabled=on;const email=form.querySelector('[data-bind="email"]');if(email)email.disabled=on;};button.disabled=true;lock(true);$('[data-next-label]').textContent=t('보내는 중');showError('');clearTimeout(saveTimer);saveTimer=0;
    defaultContactLocale();
    // 확인 화면을 다시 보이고, 손님이 살펴본 뒤 다시 보내게 한다.
    const askAgain=text=>{lock(false);if(!busy)render(0,{focus:false});renderSlate();const again=$('[data-do="next"]');if(again)again.disabled=false;$('[data-next-label]').textContent=t('다시 보내기');showError(text);};
    try{finish(await backend.submit(sendValues()));}
    catch(error){
      if(error?.fresh){unsure=false;alignPagePhotos(a);askAgain(error.message);saved();return;} // 보내지 않았다. 쪽 사진 칸이 화면에 보인 것과 달라져 맞춰 두었다(request-backend.mjs)
      // 응답이 끊긴 실패(GB2 v3 — 서버 상태 코드 없음)는 서버가 이미 받았는지 먼저 본다: 받았으면 같은 보내기를 한 번 더 해 접수증을 받고(서버가 같은 접수로 잇는다),
      // 아직이라고 확인될 때만 동의 칸을 푼다. 알 수 없으면 동의 칸은 잠근 채 「다시 보내기」만 연다(보낸 값과 같은 값으로 다시 보낸다).
      /* CB4(v4): 409도 서버 상태를 확인해 아직 보내지 않았다고 확인될 때만 동의 칸을 푼다. */ const state=error?.unsure?'':(!error?.status||error.status===409||error.status>=500)&&backend.sentState?await backend.sentState():'draft'; // unsure: 다른 창에서 이미 보내셨는지 확인하지 못했다(request-backend.mjs). 아직이라고 보지 않는다
      if(state==='sent')try{finish(await backend.submit(sendValues()));return;}catch{}
      unsure=state!=='draft';
      /* 구현 검수 B1: 결제 구성과 달라 돌아온 보내기는 결제 구성으로 맞춘 확인 화면을 다시 보이고, 손님이 확인한 뒤 다시 보내게 한다. */ if(state==='draft'&&error?.status===409&&syncPaid()){askAgain(t(error.message));return;}
      $('[data-next-label]').textContent=t('다시 보내기');button.disabled=false;if(state==='draft'){lock(false);saved();/* 보내느라 거둔 저장을 다시 건다 */}showError(error.message||t('보내지 못했어요. 다시 시도해 주세요.'));
    }
  }
  // 접수증(언어를 바꾸면 같은 틀로 다시 그린다 — 접수 시각은 처음 연 때 값).
  let sentAt=null;
  function receiptHtml(receipt){
    const pkg=pkgOf(a),when=sentAt||new Date(receipt.at||Date.now()),due=receipt&&Object.hasOwn(receipt,'paidDue')?receipt.paidDue:ctx.paidDue,isPrepaid=receipt&&Object.hasOwn(receipt,'prepaid')?receipt.prepaid:ctx.prepaid;
    const stamp=locale()==='ko'?`${when.getFullYear()}.${String(when.getMonth()+1).padStart(2,'0')}.${String(when.getDate()).padStart(2,'0')} ${String(when.getHours()).padStart(2,'0')}:${String(when.getMinutes()).padStart(2,'0')}`:Number.isFinite(when.getTime())?new Intl.DateTimeFormat(intlLocale(locale()),{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(when):'';
    // 맞춤 인물이면 「모델」 다음에 보낸 인물 사진 장수(판 3 화면 검수 F2 — 확인 단계 요약과 같은 줄).
    const personaCount=a.modelChoice==='custom'?PERSONA_SLOTS.reduce((sum,slot)=>sum+filesOf(a,slot.id).length,0):0;
    const rows=[[k('광고할 것'),a.name],[k('길이'),pkg?(ctx.paid||isPrepaid)?t(pkg.label):t('{label} · {price}',{label:t(pkg.label),price:priceText(pkg)}):t('추천해 주세요')],[k('받으실 날'),/* GA16(v4-r2): 결제가 확인된 날 · 크몽 선결제 기준을 접수증에도 같게 보인다. *//* GA3 · GA6(v4-r4): 제출 응답에 실린 최신 납품일(빈 값 포함)과 선결제 여부가 먼저다. */due?dayLabel(due):isPrepaid&&pkg?.days?t('결제와 필수 자료 확인이 모두 끝난 날부터 {days}일',{days:pkg.days}):pkg?.days?t('결제한 날부터 {days}일',{days:pkg.days}):pkg?t('구성에 맞춰 함께 정해요'):''],[k('수정'),pkg&&!pkg.days?t('구성에 맞춰 함께 정해요'):revisionNote(pkg)],[k('올릴 곳'),channelText(a)||t('제안해 주세요')],[k('모델'),a.modelChoice==='none'?t('사람 없이 제품만'):a.modelChoice==='custom'?t('맞춤 인물 요청: {kind}',{kind:personaKindLabel(a)}):a.modelChoice==='persona'?pickedLabel(a):modelList(a)||t('추천해 주세요')],[k('인물 사진'),personaCount?t('{count}장',{count:personaCount}):''],[k('받은 자료'),t('{count}개',{count:slotCount(a)})],[k('연락받을 곳'),a.email||a.phone||'']].filter(([,value])=>value);
    // 다음에 일어날 일: 사진 상품은 첫 장 → 나머지, 영상은 방향 두 안 → 제작.
    // 맞춤 인물(판 3)은 확인 다음에 인물 검토 한 걸음 — 견적 전에는 비용이 생기지 않고, 기준 얼굴 · 동작 시안을 확인받은 인물만 광고에 쓴다.
    const next=[[k('저희가 내용을 확인해요'),k('평일 10~19시에 보고, 빠진 게 있으면 그 칸만 다시 여쭤요.')],...(a.modelChoice==='custom'?[[k('맞춤 인물을 검토해요'),k('보내 주신 글과 사진으로 만들 수 있는지 보고 견적을 보내 드려요. 기준 얼굴과 동작 시안을 확인하신 인물만 광고에 써요.')]]:a.modelChoice==='persona'?[[k('내 모델 연결을 확인해요'),k('브랜드와 고르신 모델을 확인하고, 이번 광고에 쓸 범위를 정리해 보내 드려요. 그 범위를 확인하신 뒤에 만들어요.')]]:[]),...(pkg?.photo?[[k('첫 장을 먼저 보내 드려요'),a.modelChoice==='none'?k('제품만 담은 첫 장으로 방향을 맞춰요. 의견을 주시면 그 결로 나머지를 만들어요.'):k('모델이 제품을 든 첫 장으로 방향을 맞춰요. 의견을 주시면 그 결로 나머지를 만들어요.')],[k('나머지 사진을 보내 드려요'),k('사진이 나온 뒤에도 정해진 횟수만큼 고칠 수 있어요.')]]:[[k('방향 두 안을 보내 드려요'),k('무엇으로 기억에 남길지 두 방향과 모델, 값 · 받으실 날 · 수정 횟수예요. 고르시면 한 문장과 글 콘티, 컷마다 장면 이미지를 차례로 보내 드려요. 장면 이미지는 그 컷의 첫 화면이라 움직이는 동안 작은 부분은 달라질 수 있어요.')],[k('의견을 반영한 뒤 제작해요'),k('확인하시기 전에는 영상을 만들지 않아요.')]])];
    return `<div class="sx-rc-wrap"><article class="sx-rc-paper" tabindex="-1" aria-label="${esc(t('의뢰 접수증'))}"><header><img src="./assets/request/logo-paper.webp" alt="SYNK PULSE" width="120" height="32"><h2 class="sx-serif">${esc(t('의뢰 접수증'))}</h2></header><dl class="sx-rc-rows"><div><dt>${esc(t('접수 번호'))}</dt><dd class="sx-no">${esc(receipt.number)}</dd></div><div><dt>${esc(t('접수 시각'))}</dt><dd class="sx-no">${esc(stamp)}</dd></div>${rows.map(([key,value])=>`<div><dt>${esc(t(key))}</dt><dd>${prose(value,9.5)}</dd></div>`).join('')}</dl><ol class="sx-rc-next">${next.map(([title,text])=>`<li><b>${esc(t(title))}</b><span>${esc(t(text))}</span></li>`).join('')}</ol></article></div><div class="sx-rc-actions"><button type="button" class="sx-go is-solid" data-rc="room"><span>${esc(t('내 의뢰 보기'))}</span>${arrow}</button>${receipt.link?`<button type="button" class="sx-small sx-link" data-rc="copy">${esc(t('이 의뢰로 돌아올 링크 복사'))}</button><p class="sx-small" data-rc-note>${prose(t('이 링크로 30일 안에 어느 기기에서든 돌아올 수 있어요. 메일을 적으셨다면 첫 화면 「내 광고 방」에 그 메일을 넣어도 열려요.'))}</p>`:''}</div>`;
  }
  function showReceipt(receipt){
    sentAt=new Date(receipt.at||Date.now());
    host.classList.add('is-sent');$('[data-next-label]').textContent=t('보냈어요');trail?.soon();
    host.querySelectorAll('.sx-q-top,.sx-q-stage,[data-live]').forEach(node=>{node.inert=true;});
    const overlay=document.createElement('div');overlay.className='sx-rc';
    overlay.innerHTML=receiptHtml(receipt);
    host.append(overlay);
    play(overlay,[{opacity:0},{opacity:1}],{duration:360});
    const paper=overlay.querySelector('.sx-rc-paper');
    play(paper,[{transform:'translateY(-101%)'},{transform:'translateY(0)'}],{duration:1100,delay:320,easing:ease.move}).finished.then(()=>{paper.focus({preventScroll:true});overlay.classList.add('is-done');});
    overlay.addEventListener('click',async event=>{const what=event.target.closest('[data-rc]')?.dataset.rc;if(what==='room')onRoom?.(receipt,a);if(what==='copy'){try{await copyOut(receipt.link||location.href);overlay.querySelector('[data-rc-note]').textContent=t('링크를 복사했어요. 메모나 메신저에 넣어 두세요.');}catch{overlay.querySelector('[data-rc-note]').textContent=receipt.link||'';}}});
  }
  // 머리 · 발의 고정 글: 처음에는 위 틀이 그리고, 언어를 바꾸면 이 함수가 그 자리에서 고쳐 쓴다(저장 표시 · 진행 막대 같은 상태는 그대로).
  function paintChrome(){
    $('.sx-logo')?.setAttribute('aria-label',t('SYNK PULSE 처음으로'));
    host.querySelectorAll('[data-part]').forEach(li=>{li.textContent=t(li.dataset.part);});
    const open=$('.sx-q-open-credits');if(open?.firstChild)open.firstChild.nodeValue=t('적은 내용')+' ';
    $('[data-do="later"]').textContent=t('나중에 이어서');
    $('.sx-q-credits-head').textContent=t('의뢰서');
    const exNote=$('[data-ex-note]');if(exNote)exNote.textContent=t('저희가 만든 뮤직비디오 「시스루」의 한 장면이에요');
    $('[data-do="back"]').textContent=t('이전');
    const mark=$('[data-saved]');if(mark?.textContent)mark.textContent=mark.classList.contains('is-error')?t('저장하지 못했어요. 다시 시도할게요'):t('저장됨');
    const menu=$('.locale-menu');if(menu)menu.outerHTML=localeMenu();
  }
  // 언어를 바꾸면(언어 메뉴 → LOCALE_EVENT) 지금 단계를 그 자리에서 다시 그린다. 답 · 단계 · 고른 모델 · 사진은 그대로이고, 메뉴에서 골랐으면 초점을 고른 언어 단추에 둔다.
  // 메뉴 클릭은 앱이 문서 전체에서 받는다(data-set-locale) — 이 화면은 그 클릭을 막지 않는다.
  const onLocale=()=>{
    if(closed)return;
    const fromMenu=!!document.activeElement?.closest?.('.locale-menu');
    paintChrome();
    if(sent){$('[data-next-label]').textContent=t('보냈어요');const overlay=host.querySelector('.sx-rc');if(overlay){overlay.innerHTML=receiptHtml(sent);overlay.classList.add('is-done');}return;}
    if(defaultContactLocale())saved();
    if(!busy)render(0,{focus:!fromMenu,stay:true});
    if(fromMenu)host.querySelector(`.locale-menu [data-set-locale="${locale()}"]`)?.focus({preventScroll:true});
  };
  addEventListener(LOCALE_EVENT,onLocale);
  host.addEventListener('click',event=>{
    // 12-16 열린 적은 내용 판은 판 밖을 누르면 닫는다(누른 칸의 일은 그대로 한다). 여는 단추는 제 일(여닫기)을 한다.
    if(host.classList.contains('sheet-open')&&!event.target.closest?.('[data-slate],.sx-q-open-credits'))setSheet(false);
    const el=event.target.closest('[data-do]');if(!el)return;
    const what=el.dataset.do;if(actions[what]){if(what==='exit')return actions.exit(event);actions[what](el);}
  });
  host.addEventListener('input',event=>{
    const el=event.target;const bind=el.dataset?.bind;if(!bind)return;
    /* GA14(v4-r3): 보내는 동안(응답 미확정 포함)에는 이메일 · 동의 값을 바꾸지 않는다 — 화면을 고쳐도 보낸 값으로 되돌린다. */ if(view.sending&&(bind==='email'||bind==='marketingConsent')){if(bind==='email')el.value=a.email;else el.checked=!!a.marketingConsent;return;}
    if(bind==='refUrl')a.refs[0].url=el.value;
    else if(bind.startsWith('persona.'))a.personaRequest[bind.slice(8)]=el.value;
    else if(el.type==='checkbox'){/* GA3(v4-r2): 보내는 동안에는 동의 칸이 잠긴다. */if(!(bind==='marketingConsent'&&view.sending))a[bind]=el.checked;}
    else a[bind]=el.value;
    if(Array.isArray(a.readFilled)&&a.readFilled.includes(bind))a.readFilled=a.readFilled.filter(key=>key!==bind);
    if(bind==='email'){if(!view.sending)a.marketingConsent=false;const box=$('[data-mail-fix]');if(box&&!box.hidden){box.hidden=true;box.textContent='';}}
    if(bind==='name'&&view.sameName){view.sameName='';form.querySelector('[data-same-name]')?.remove();}
    if(bind==='screenText'||bind==='oneThing'||bind==='name')updateCopy();
    if(bind==='noticeText')updateNoticeLine();
    if(bind==='pageUrl')redrawNeeds();
    if(step().id==='page')updateNext();
    if(bind==='oneThing')form.querySelectorAll('[data-do="coreline"]').forEach(item=>{const on=item.textContent===a.oneThing;item.classList.toggle('is-on',on);item.setAttribute('aria-pressed',on?'true':'false');});
    if(step().id==='review')updateNext();
    if(!['consent','rights','marketingConsent'].includes(bind))renderSlateSoon();
    saved();
  });
  let slateTimer=0;const renderSlateSoon=()=>{clearTimeout(slateTimer);slateTimer=setTimeout(renderSlate,260);};
  host.addEventListener('change',event=>{if(event.target.dataset?.bind==='email')mailFix();});
  host.addEventListener('change',event=>{const id=event.target.dataset?.file;if(id&&event.target.files?.length){addFiles(id,[...event.target.files]);event.target.value='';}});
  host.addEventListener('dragover',event=>{const slot=event.target.closest?.('.sx-slot');if(slot){event.preventDefault();slot.classList.add('is-over');}});
  host.addEventListener('dragleave',event=>{event.target.closest?.('.sx-slot')?.classList.remove('is-over');});
  host.addEventListener('drop',event=>{const slot=event.target.closest?.('.sx-slot');if(slot&&event.dataTransfer?.files?.length){event.preventDefault();slot.classList.remove('is-over');addFiles(slot.dataset.slot,[...event.dataTransfer.files]);}});
  // 후보를 가리키면 큰 칸에 그 사람을 미리 보인다. 고른 것(추천 · 사람 없이 · 맞춤 인물 · 내 모델 · 고른 모델)이 있으면 후보 밖으로 나갈 때 큰 칸을 고른 것으로 되돌린다
  // (11-13 — 「추천해 주세요」를 고른 채 가리켰다 떼면 큰 칸이 그 사람 이름 · 사진으로 남았다). 아무것도 안 골랐으면 마지막에 본 사람 그대로(둘러보기).
  // 후보 사이 틈을 지날 때 깜빡이지 않게 잠깐 기다렸다가, 그사이 다른 후보를 가리키면 되돌리지 않는다.
  let castBack=0;
  const previewCast=event=>{const cast=event.target.closest?.('.sx-cast');if(cast){clearTimeout(castBack);showModel(cast.dataset.id);}};
  const leaveCast=event=>{if(!event.target.closest?.('.sx-cast')||event.relatedTarget?.closest?.('.sx-cast'))return;clearTimeout(castBack);if(!choiceText(a)&&!a.models.length)return;castBack=setTimeout(()=>{if(host.isConnected)showChoice();},160);};
  host.addEventListener('mouseover',previewCast);host.addEventListener('focusin',previewCast);
  host.addEventListener('mouseout',leaveCast);host.addEventListener('focusout',leaveCast);
  // 출연진 탭은 화살표 · Home · End로 옮긴다(탭 목록의 키 규칙). 옮긴 탭을 누른 것과 같다.
  host.addEventListener('keydown',event=>{const tab=event.target.closest?.('[data-do="casttab"]');if(!tab||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const list=[...host.querySelectorAll('[data-do="casttab"]')],at=list.indexOf(tab),next=event.key==='Home'?list[0]:event.key==='End'?list.at(-1):list[(at+(event.key==='ArrowRight'?1:-1)+list.length)%list.length];next?.click();});
  host.addEventListener('mouseover',event=>{const tile=event.target.closest?.('.sx-wall .sx-cast');if(!tile||tile.contains(event.relatedTarget))return;clearTimeout(tileTimer);tileTimer=setTimeout(()=>startTile(tile),150);});
  host.addEventListener('mouseout',event=>{const tile=event.target.closest?.('.sx-wall .sx-cast');if(!tile||tile.contains(event.relatedTarget))return;clearTimeout(tileTimer);tile.querySelectorAll('video').forEach(stopTile);});
  // 영상을 못 받으면 사진으로 돌아간다. 미디어 이벤트는 거품이 없어 붙잡기 단계로 듣는다.
  mon.addEventListener('error',event=>{const film=event.target;if(film.matches?.('[data-portrait-film]')&&film.dataset.src&&film.dataset.src===film.getAttribute('src'))film.parentElement.classList.remove('has-film');else if(film.matches?.('video[data-film]'))stopTile(film);},true);
  // 단추 글은 영상 상태에서 읽는다 — play · pause 사건만으로는 자동 재생이 막힌 기기 · 재생 중 src 교체(사건 없이 멈춤)에서 글이 거꾸로 선다.
  function syncHold(film){const kind=film?.matches?.('[data-portrait-film]')?'lead':film?.matches?.('[data-win-film]')?'win':'',hold=kind&&$(`[data-hold="${kind}"]`);if(!hold)return;hold.textContent=film.paused?t('재생'):t('멈춤');hold.toggleAttribute('data-paused',film.paused);hold.setAttribute('aria-label',holdName(kind,film.paused));}
  const holdLabel=event=>{if(event.target.tagName==='VIDEO')syncHold(event.target);};
  mon.addEventListener('play',holdLabel,true);mon.addEventListener('pause',holdLabel,true);
  form.addEventListener('submit',event=>event.preventDefault());
  // 휴대폰에서 내린 동안 위 로고 줄에 바탕을 깐다(film.css .is-scrolled). 단계를 바꾸면 render가 처음으로 올려 걷힌다.
  $('.sx-q-stage').addEventListener('scroll',event=>host.classList.toggle('is-scrolled',event.currentTarget.scrollTop>24),{passive:true});
  form.addEventListener('toggle',event=>{if(event.target.matches?.('[data-slots-more]'))slotsMoreOpen=event.target.open;},true);
  form.addEventListener('toggle',event=>{if(event.target.matches?.('[data-cal-box]')){view.calOpen=event.target.open;updateDateAdvice();}},true);
  form.addEventListener('toggle',event=>{if(event.target.matches?.('[data-trust-box]')&&event.target.open)event.target.scrollIntoView?.({block:'start',behavior:reduced()?'auto':'smooth'});},true);
  host.addEventListener('keydown',event=>{
    if(!['ArrowDown','ArrowUp'].includes(event.key)||event.target.getAttribute?.('role')!=='radio')return;
    const items=[...event.target.closest('[role=radiogroup]').querySelectorAll('[role=radio]')],next=items[(items.indexOf(event.target)+(event.key==='ArrowDown'?1:-1)+items.length)%items.length];
    event.preventDefault();next.focus();next.click();
  });
  // 다시 올리기가 끝나 초점을 둔 상태 줄(data-status)에서 누른 Enter는 다음 단계로 넘기지 않는다 — 반응을 기다리다 다시 누른 키보드 손님이 단계를 건너뛰지 않게(최종 검수 Q1).
  // 12-16 적은 내용 판의 Esc는 창(window)에 건다 — 판 안의 글이나 바탕을 누르면 초점이 문서(body)로 빠져, 의뢰서(host)에 건 듣개에는 키가 닿지 않았다(교차 검수 A1 · GA1).
  // 뒤로 가기(popstate)처럼 창에 걸고 의뢰서를 닫을 때 뗀다.
  // 초점이 판 밖(문서)으로 빠져 있었으면 판을 여는 단추로 돌려 둔다.
  // 앱의 그림 크게 보기처럼 판 위에 모달 대화상자가 떠 있으면 Esc는 그 대화상자 몫이다. 뒤의 판은 그대로 둔다.
  const onSheetKey=event=>{if(event.key!=='Escape'||event.defaultPrevented||!host.classList.contains('sheet-open')||document.querySelector('dialog[open]'))return;event.preventDefault();setSheet(false);if(!host.contains(document.activeElement))$('.sx-q-open-credits')?.focus({preventScroll:true});};
  addEventListener('keydown',onSheetKey);
  const onHide=()=>{if(document.hidden&&saveTimer)void writeNow();};document.addEventListener?.('visibilitychange',onHide); // 다른 앱으로 넘어가면 휴대폰이 이 쪽을 비우기도 한다. 걸어 둔 저장을 그 앞에 마친다
  host.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.isComposing&&event.target.matches?.('[data-guess]')){event.preventDefault();actions.guessgo();return;}if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing&&!['TEXTAREA','BUTTON','A'].includes(event.target.tagName)&&!['file','checkbox'].includes(event.target.type)&&event.target.dataset?.status===undefined&&step().id!=='review'){event.preventDefault();actions.next();}});
  // 휴대폰 뒤로 가기는 앞 질문으로 간다. 적은 내용 판이 열려 있으면 그것부터 닫는다. 기록을 넣고 빼는 일은 back-steps.mjs가 한다.
  // 장을 넘기는 사이에 또 누르면 갈 곳만 한 장 더 물려 두고, 다 넘긴 뒤에 이어서 간다(go).
  const sheetOn=()=>!!host.classList?.contains?.('sheet-open');
  trail=backSteps({
    depth:()=>sent?0:aim+(sheetOn()?1:0),
    close(){if(sheetOn())setSheet(false);else if(busy)aim-=1;else go(index-1,-1);},
    leave(){if(sent){onRoom?.(sent,a);return;}void leave();}}); // 고치신 것이 없으면 저장하지 않는다. 맞춤 전속을 열어만 보고 나오셔도 빈 초안이 생겨, 다음에 넣은 주소가 말없이 버려졌다(12-26 검수)
  render(1);
  // 방 안 의뢰서(고치기)에서 지운 모델을 비웠을 때도 까닭을 알린다. 방 안은 자동 저장하지 않는 규칙 그대로 토스트만 띄운다(F3).
  if(hadInactiveModels||hadRemovedModels){if(hadInactiveModels)saved();if(typeof host.append==='function')toast(t('종료된 모델 선택을 비워 두었어요. 현재 출연진에서 다시 골라 주세요.'));}
  // 첫 화면 출연진에서 모델을 고르고 열었는데 쓰던 초안이 지금 의뢰서 몫이면(fitsDraft 거짓) 초안은 그대로 두고 까닭만 알린다(화면 검수 3회차 F1).
  if(!(hadInactiveModels||hadRemovedModels)&&backend.castPick&&!(a.models||[]).includes(backend.castPick)&&typeof host.append==='function')toast(t('쓰던 의뢰서를 먼저 열었어요. 고르신 모델은 모델 단계에서 바꿀 수 있어요.'));
  return {answers:a,goto:id=>{if(view.read?.phase==='reading')return;const to=steps.findIndex(item=>item.id===(OLD_STEPS[id]||id));if(to>=0){index=aim=to;render(1);}},receipt:showReceipt,
    unmount(){closed=true;removeEventListener('keydown',onSheetKey);document.removeEventListener?.('visibilitychange',onHide);trail.stop();removeEventListener(LOCALE_EVENT,onLocale);if(view.read.phase==='reading'){view.read.ctrl?.abort();view.read.sync?.abort();}if(saveTimer)writeNow();clearTimeout(slateTimer);clearTimeout(toastTimer);blobs.forEach(url=>URL.revokeObjectURL(url));blobs.clear();}};
}
