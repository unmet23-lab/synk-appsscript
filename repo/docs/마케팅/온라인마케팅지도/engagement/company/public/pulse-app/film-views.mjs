import {esc,prose,proseLead,safeUrl,stamp,copyOut,hasWord,toggleWord,wideOf} from './api.mjs';
import {t,k,locale,intlLocale} from './i18n.mjs';
import {rosterWith,modelLooks,outfitChoices,isOriginalCharacter} from './casting-catalog.mjs';
import {MODEL_PICKS,sceneSet,REVISION_BOUNDARY,MODEL_USE,RESPONSE_TIME} from './request-data.mjs';
import {ROOM_STAGES,ROOM_COPY,CONFIRM_OF,PAY_TURN,modelCard,roomTab,lookOf,lookLine,ADDON_CATALOG,ADDON_OPEN,ADDON_LIMITS,makeStepsOf,wonExact} from './room-view.mjs';
import {FINISHED_FILMS,filmNote,filmTitle} from './films-view.mjs';
import {putText,revealWords,riseAll,play,reduced} from './motion.mjs';
import {arrow,slowData,pageLoaded} from './film-home.mjs';
import {hallItems,hallView,hallModels,hallOne,mountHall,mountOne,sweepHalls} from './hall.mjs';
import {holdPoster} from './film-review.mjs';
import {FEEL,buzz,clamp,drag,keysRise,mover,project,pullDown,writeIn} from './touch.mjs';
import {doorHand,doorOf,doorSeat,doorFoot,doorSeen,giftRows,giftState,markSeen,mountDoor} from './room-door.mjs';
import {aimKeep,embedded,handheld,keepWith,resumeKeep,tellKeep,walled} from './keep-file.mjs';
import {premiere,premiereOpen} from './premiere.mjs';
import {mountWay,wayDoor,wayTabs} from './way-wipe.mjs';
import {personaCopy,personaCard,personaLine,personaScreen,personaKeep,personaReuseLine,personaRemovedLine} from './persona-view.mjs';
export {entryView,mountEntry} from './film-home.mjs';

// 시사실 판의 고객 화면(2026-11-05): 고객 방, 1차안. 자료 모양은 room-view.mjs가 프로젝트에서 옮겨 준다. 판단은 거기 있고 여기는 그리기만 한다.
const ASSET='./assets/request/';
const pad=(value,size=2)=>String(value).padStart(size,'0');
const secs=value=>t('{sec}초',{sec:Number(value).toFixed(value%1?2:0)});
const tenth=value=>String(Math.round(Number(value)*10)/10);
const cutName=(index,cut,react='',photo=false)=>{const vars={n:index+1,sec:tenth(cut.seconds)};if(photo)return react==='ok'?t('{n}번째 장, 좋아요',vars):react==='fix'?t('{n}번째 장, 고칠 곳 있음',vars):t('{n}번째 장',vars);return react==='ok'?t('{n}번 컷, {sec}초, 좋아요',vars):react==='fix'?t('{n}번 컷, {sec}초, 고칠 곳 있음',vars):t('{n}번 컷, {sec}초',vars);};
// 오리지널 캐릭터(12-08)는 장면 사진이 없어 스튜디오 정본 그림을 쓴다(없는 model-scene-ip01.webp를 부르지 않는다).
const modelScene=id=>isOriginalCharacter(id)?modelCard(id)?.image||'':`${ASSET}model-scene-${String(id).toLowerCase()}.webp`;
// 고객 방의 장면 사진(11-13, 12-05 다시 잼): 화소비가 높은 큰 화면만 큰 판(폭 1600)을 받는다. sizes = 그려지는 폭 ÷ 1.47, 사진 비율은 0.805다.
// 사진은 제 비율 그대로 선다. 넓은 창의 높이는 창 높이에서 머리와 제목(360px)을 뺀 만큼, 휴대폰은 창의 42%(많아도 310px)다.
// 큰 판으로도 모자란 화면(5K 같은)과 다른 그림(받은 자료 · 소식 그림)은 data-cap이 칸을 실제 화소의 1.47배 안으로 줄인다(api.mjs capPixels).
export const ROOM_SCENE_SIZES='(max-width:820px) min(23vh,170px), (max-aspect-ratio:1/1) min(23vh,170px), max(180px,54.8vh - 197px)';
const roomScene=src=>{const set=sceneSet(src);return `<img class="sx-q-fill" src="${esc(src)}"${set?` srcset="${esc(set)}" sizes="${ROOM_SCENE_SIZES}"`:''} data-cap alt="">`;};
// 모델 이름 · 한 줄은 카탈로그 한국어를 그리는 자리에서 번역한다.
const nameOf=name=>t(name,null,'model');
// 단계 이름(단계 문맥 — 의뢰서 칸 이름 「확인」과 영어가 갈린다).
const stageName=(id,photo=false)=>({request:t('의뢰서',null,'stage'),check:t('담당자 검토',null,'stage'),draft:photo?t('첫 장 확인',null,'stage'):t('영상 전 확인',null,'stage'),make:t('제작',null,'stage'),review:photo?t('사진과 납품',null,'stage'):t('영상과 납품',null,'stage')})[id]||'';
// 번역문 안의 자리표에 마크업을 넣는다: 번역문 전체를 먼저 이스케이프하고 자리표만 바꾼다(마크업은 자리표 밖 — 글은 늘 이스케이프된다).
const withMarks=(text,marks)=>Object.entries(marks).reduce((html,[name,mark])=>html.split(`{${name}}`).join(mark),esc(text));

// ── 고객 방 ──
// 단계 막대(2판 ①, 11-24 — 설계 docs/디자인/PULSE고객앱_다시짓기_20261124/방_설계.md 「머리」): 다섯 칸이 그대로 단추다(잠금 규칙 · aria-current 그대로).
// 단계 이름은 단추 안 글 그대로 둔다(자동 안내가 이 글로 단계를 읽는다) — 넓은 화면은 CSS가 글을 감추고 단추 바탕으로 막대를 그리고, 막대 옆에 지금 단계를 말로 한 번 더 쓴다(꾸밈이라 화면 읽기에서 뺀다).
// 줄 끝에 있던 입구 셋(SYNK 작품 · 마케팅 성과 · 인플루언서 광고)은 머리 오른쪽 「더 보기」 차림으로 옮겼다(views.mjs headMore).
export function roomRail(p,{tab='overview'}={}){
  const at=ROOM_STAGES.findIndex(item=>item.id===p.stage),view=roomTab(tab),now=['draft','review','films','marketing','people'].includes(view)?view:p.stage,away=view==='films'||view==='marketing'||view==='people';
  // 지금 단계보다 뒤의 칸을 열어 보는 동안(받은 시안, 12-19) 지금 단계도 지나온 막대로 켜 두고, 휴대폰에서 막대 옆에 쓰는 이름은 켜진 칸의 이름이다.
  const seen=ROOM_STAGES.findIndex(item=>item.id===now),here=seen<0?p.stage:now;
  // 판이 오기 전의 1차안 칸은 지금 단계여도 열지 않는다(모델을 정하기 전에 글 콘티로 넘어가지 않게).
  // 시안을 받은 뒤 고친 장면을 다시 확인하는 동안에도 받은 시안은 계속 볼 수 있다(12-19).
  const locked=(item,i)=>item.id==='draft'&&!p.hasRound||item.id!==now&&i>at&&!(item.id==='review'&&p.hasPreview);
  return `<nav class="sx-steps sx-head-steps" aria-label="${esc(t('단계'))}"><div class="sx-steps-run">${ROOM_STAGES.map((item,i)=>`<button type="button" class="sx-step ${item.id===now?p.state==='done'&&i===at?'is-now is-done':'is-now':i<at||i===at&&(seen>at||p.state==='done')?'is-done':''}" ${item.id===now&&!away?'aria-current="page"':''} ${locked(item,i)?'disabled':''} data-room-go="${item.id}">${esc(stageName(item.id,p.photo))}</button>`).join('')}</div><span class="sx-head-stage" aria-hidden="true">${esc(stageName(here,p.photo))}</span></nav>`;
}
// 머리 하나: 프로젝트 이름(누르면 고객 방) · 단계 막대. 앱에서는 앱 머리 칸에, 예시에서는 화면 안 머리에 같은 마크업을 그린다.
// 접수 번호는 의뢰서 서랍 맨 위와 결제 카드에만 있다(크몽 「문의하기」에 붙여 넣는 번호). 언어 메뉴는 「더 보기」 차림 안에 있다(views.mjs headMore).
export function roomHead(p,{tab='overview'}={}){
  return `<button type="button" class="sx-head-title" data-room-go="room" title="${esc(t('내 광고 방으로'))}"><b class="crumb-title">${esc(p.title)}</b></button><i class="sx-head-break" aria-hidden="true"></i>${roomRail(p,{tab})}`;
}
// 머리 오른쪽 아이콘(2판 ①): 의뢰서 · 나눈 말 · 더 보기. 그림은 가는 선 하나씩(꾸밈 — 이름은 그림 아래 글이 말한다).
export const HEAD_ICON={
  brief:'<svg class="sx-head-glyph" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M5.5 2.5h6l3 3v12h-9z M11.5 2.5v3h3 M8 9.5h4.5 M8 12.5h4.5"/></svg>',
  talk:'<svg class="sx-head-glyph" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M3.5 4.5h13v9h-7l-4 3v-3h-2z"/></svg>',
  more:'<svg class="sx-head-glyph is-fill" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M4 8.6h2.8v2.8H4z M8.6 8.6h2.8v2.8H8.6z M13.2 8.6H16v2.8h-2.8z"/></svg>',
};
// 「의뢰서」: 의뢰서 서랍을 연다(의뢰서가 아직 없는 쓰기 차례는 app.mjs가 의뢰서 쓰기를 연다).
export const headBrief=(open=false)=>`<button type="button" class="sx-head-icon" data-room-do="brief" aria-controls="room-brief-box" aria-expanded="${open?'true':'false'}">${HEAD_ICON.brief}<span>${esc(t('의뢰서'))}</span></button>`;
export const exampleHead=(p,{tab='overview'}={})=>`<header class="sx-room-bar is-head"><a class="sx-logo" href="./" aria-label="${esc(t('SYNK PULSE 처음으로'))}"><img src="./assets/request/logo-paper.webp" alt="SYNK PULSE" width="164" height="44"></a><div class="header-crumb">${roomHead(p,{tab})}</div><div class="header-actions">${headBrief()}<button type="button" class="sx-head-ask sx-head-icon" data-room-do="journal" aria-controls="room-journal">${HEAD_ICON.talk}<span>${esc(t('나눈 말'))}</span></button></div></header>`;
// ── 일지(판 3b) ──
// 한 화면에 하나만 그린다. 자리는 data-place와 CSS가 정한다: column(방 — 늘 흐름 안), side(1차안 · 영상 — 넓은 화면은 왼쪽 단, 휴대폰은 아래 시트),
// drawer(방향 · 완성 광고 — 넓은 화면은 오른쪽 서랍, 휴대폰은 아래 시트). 열고 닫기 · 「봤다」는 app.mjs가 맡는다.
export const JOURNAL_SHOWN=5;
const askForm=ask=>`<form class="sx-ask-reply" data-form="ask" data-id="${esc(ask.id||'')}"${ask.slot?` data-slot="${esc(ask.slot)}"`:''}><textarea name="text" rows="1" maxlength="1000" placeholder="${esc(t('글로 답하거나 파일을 보내 주세요'))}" aria-label="${esc(t('{label} 답',{label:ask.label}))}"></textarea><div class="sx-ask-tools"><label class="sx-quiet"><input type="file" class="sr" name="file" data-ask-file><span data-ask-name>${esc(t('파일 고르기'))}</span></label><button type="submit" class="sx-go" data-mutate><span>${esc(t('보내기',null,'send'))}</span>${arrow}</button></div></form>`;
// talk(「말만 보기」 — 운영 조각 4 · 설계 S1): 켜면 말 줄(문의 · 답 · 담당자 글)만 보인다 — 사건 · 소식 줄이 늘어도 문답이 묻히지 않게. 말 줄과 다른 줄이 함께 있을 때만 단추를 둔다.
// attach(운영 조각 8-B): 이 서버가 문의 사진을 받을 때만(messagePhotos) 묻기 칸에 「사진 붙이기」와 미리 보기 칸을 그린다. 고른 사진은 app.mjs가 메모리에 두고 칸을 채운다(sayPhotoChips).
// pin(2판 ①): 답할 되묻기를 맨 위에 둘지. 방은 되묻기 차례에 답 칸을 왼쪽 판(askList)에 두므로 서랍에는 다시 두지 않는다(같은 칸이 두 벌 서지 않게).
export function journalView(j,{place='column',here=null,video=false,photo=false,open=false,all=false,talk=false,owner=t('담당자'),attach=false,pin=true}={}){
  const overlay=place!=='column',isHere=go=>!!go&&!!here&&go.tab===here.tab&&(!go.versionId||go.versionId===here.versionId||!!go.final&&Array.isArray(here.finals)&&here.finals.includes(go.versionId));
  const when=at=>at&&stamp(at)?` <time datetime="${esc(at)}">${esc(stamp(at))}</time>`:'';
  // 「열기」 · 「이 화면」은 머리 줄 끝에. 지금 화면의 일감을 가리키는 인용은 그 글이 바로 옆에 있으니 머리 줄만 둔다(같은 말이 한 화면에 두 번 서지 않게).
  // 최종본을 볼 때는 판 고르기에 함께 선 최종본(here.finals) 줄이 모두 「지금 화면」이고, 나머지 최종본 줄은 「열기」다(195 핵심 검수 GB4). 서랍은 일감을 덮으므로 인용 글을 그대로 둔다.
  const row=item=>{
    const here=isHere(item.go),tail=item.go?(here?`<span class="sx-j-here">${esc(t('지금 화면'))}</span>`:`<button type="button" class="sx-quiet" data-journal-go="${esc(item.go.tab)}"${item.go.versionId?` data-version="${esc(item.go.versionId)}"`:''}>${esc(t('열기',null,'open'))}</button>`):'';
    // 제작 소식은 세부 단계 이름을 단계 뒤에 잇는다(12-18 — 「제작 · 내부 검수」).
    const stepName=item.kind==='progress'&&item.stage==='make'&&item.step?makeStepsOf(j.photo).find(step=>step.id===item.step)?.name:'';
    const meta=`<p class="sx-j-meta"><b>${esc(item.name)}</b>${item.what?` ${prose(item.what)}`:''}${item.kind==='progress'&&stageName(item.stage)?`, ${esc(stageName(item.stage,j.photo))}${stepName?`, ${esc(t(stepName))}`:''}`:''}${when(item.at)}</p>`;
    // 작업 소식(운영 조각 4): 글 전문 + 그림 넷까지, 그림 아래 「작업 중인 화면이에요. 완성본이 아니에요」.
    // 문의에 붙인 사진(운영 조각 8-B)도 같은 띠로 그린다 — 「작업 중」 안내는 소식 그림에만, 문의 사진 띠에는 「사진 N장」 이름.
    // 12-18: 소식의 그림과 클립은 단추다 — 누르면 그 소식의 묶음을 크게 보기로 연다(bindLightbox). 클립은 첫 장과 재생 표시로 선다.
    const progress=item.kind==='progress',media=progress?(Array.isArray(item.media)?item.media:Array.isArray(item.pictures)?item.pictures.map(src=>({src,kind:'image'})):[]).map(m=>({...m,src:safeUrl(m.src,{media:true})})).filter(m=>m.src):[],pics=progress?media.map(m=>m.src):item.kind==='talk'&&item.pictures?.length?item.pictures:[];
    const shots=pics.length?`<figure class="sx-j-shots" data-count="${pics.length}"${progress?' data-lightbox-set':` aria-label="${esc(t('사진 {count}장',{count:pics.length}))}"`}><div>${progress?media.map((m,i)=>lightboxButton(m,i,media.length,'sx-j-shot')).join(''):pics.map(src=>`<img src="${esc(src)}" alt="" loading="lazy" decoding="async" data-keep-pic>`).join('')}</div>${progress?`<figcaption class="sx-small sx-j-wip">${esc(t('작업 중인 화면이에요. 완성본이 아니에요'))}</figcaption>`:''}</figure>`:'';
    const body=(item.kind==='talk'||item.kind==='progress')&&item.text?`<p class="sx-body sx-j-text">${prose(item.text)}</p>${shots}`:item.kind==='quote'&&(!here||place==='drawer')?`<p class="sx-j-quote">${prose(item.text)}</p>`:shots;
    return `<li class="sx-j-row is-${esc(item.kind)}${tail?' has-tail':''}" data-who="${esc(item.who)}" data-journal-id="${esc(item.id)}" tabindex="-1">${meta}${tail}${body}</li>`;
  };
  const asks=(pin?j.pinned.asks:[]).map(ask=>`<section class="sx-j-ask" data-journal-id="a:${esc(ask.id)}" tabindex="-1"><p class="sx-j-meta"><b>${esc(owner)}</b> ${esc(t('물어봐요'))}${when(ask.at)}</p><h3 class="sx-serif">${esc(ask.label)}</h3>${ask.why?`<p class="sx-j-why">${prose(ask.why)}</p>`:''}${askForm(ask)}</section>`).join('');
  const talks=j.items.filter(item=>item.kind==='talk'),filter=talk||talks.length>0&&talks.length<j.items.length,items=talk?talks:j.items;
  const shown=all?items:items.slice(0,JOURNAL_SHOWN),rest=items.length-JOURNAL_SHOWN;
  return `${overlay?`<div class="sx-j-scrim" data-journal-do="close" data-place="${esc(place)}"${open?'':' hidden'}></div>`:''}<aside class="sx-journal${open?' is-open':''}" id="room-journal" data-journal data-place="${esc(place)}" aria-labelledby="room-journal-title"${place==='drawer'?' role="dialog"':''}>
    <header class="sx-j-head"><h2 class="sx-serif" id="room-journal-title">${esc(t('담당자와 나눈 말'))}</h2>${overlay?`<button type="button" class="sx-quiet sx-j-close" data-journal-do="close">${esc(t('닫기'))}</button>`:''}</header>
    ${asks?`<div class="sx-j-pin" aria-label="${esc(t('답해 주실 것'))}">${asks}</div>`:''}
    ${j.pinned.next?`<p class="sx-j-next"><span>${esc(t('지금 담당자 안내'))}</span><span>${prose(j.pinned.next)}</span></p>`:''}
    <form class="sx-j-say" data-form="support"><textarea name="text" rows="1" maxlength="12000"${attach?'':' required'} placeholder="${esc(t('담당자에게 물어보세요'))}" aria-label="${esc(t('담당자에게 물어보기'))}" data-grow></textarea><button type="submit" class="sx-go" data-mutate><span>${esc(t('보내기',null,'send'))}</span>${arrow}</button>${attach?sayAttach():''}${video?`<p class="sx-j-hint" data-when="typing">${photo?withMarks(t('사진에서 고칠 곳은 {where} 의견 칸에 남겨 주세요.'),{where:`<span class="is-wide">${esc(t('오른쪽',null,'where'))}</span><span class="is-phone">${esc(t('사진 아래',null,'where'))}</span>`}):withMarks(t('영상에서 고칠 곳은 {where} 의견 칸에, 그 장면에서 남겨 주세요.'),{where:`<span class="is-wide">${esc(t('오른쪽',null,'where'))}</span><span class="is-phone">${esc(t('영상 아래',null,'where'))}</span>`})}</p>`:''}</form>
    ${filter?`<p class="sx-j-tools"><button type="button" class="sx-quiet sx-j-filter" data-journal-do="talk" aria-pressed="${talk?'true':'false'}">${esc(t('대화만 보기'))}</button></p>`:''}
    ${items.length?`<ol class="sx-j-list" aria-label="${esc(t('지난 말'))}">${shown.map(row).join('')}</ol>`:talk?`<p class="sx-small sx-j-empty">${esc(t('나눈 말이 아직 없어요'))}</p>`:''}
    ${rest>0?`<button type="button" class="sx-quiet sx-j-more" data-journal-do="more" aria-expanded="${all?'true':'false'}">${esc(all?t('최근 것만 보기'):t('이전 기록 {count}개 더 보기',{count:rest}))}</button>`:''}
  </aside>`;
}
// 문의 사진(운영 조각 8-B): 고르기 단추(이름 없는 파일 칸 — 그리기 기억 · 되살리기가 건드리지 않는다, 보내는 동안 잠김 data-mutate — 카본 A1)와 고른 사진의 미리 보기 칸.
const sayAttach=()=>`<div class="sx-j-attach"><label class="sx-quiet sx-j-pick"><input type="file" class="sr" accept="image/png,image/jpeg,image/webp,image/avif" multiple data-say-photos data-mutate><span>${esc(t('사진 붙이기'))}</span></label><span class="sx-j-note" data-say-note role="status">${esc(t('사진 4장까지'))}</span></div><ul class="sx-j-chips" data-say-chips aria-label="${esc(t('붙인 사진'))}" hidden></ul>`;
const chipX='<svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2 2l8 8M10 2l-8 8"/></svg>';
// 고른 사진 미리 보기(items: {src} — blob 주소). 빼기 단추는 보내는 동안 잠긴다(data-mutate).
export const sayPhotoChips=items=>items.map((item,i)=>`<li><img src="${esc(item.src)}" alt="" decoding="async"><button type="button" class="sx-j-chip-x" data-say-photo-remove="${i}" data-mutate aria-label="${esc(t('사진 {n} 빼기',{n:i+1}))}">${chipX}</button></li>`).join('');
// 서랍 · 시트로 뜨는가: 방향 · 완성 광고는 늘, 1차안 · 영상은 휴대폰 · 세로 화면에서만. 방은 늘 흐름 안.
export const JOURNAL_SHEET='(max-width: 820px), (max-aspect-ratio: 1/1)';
export const journalOverlay=box=>!!box&&(box.dataset.place==='drawer'||box.dataset.place==='side'&&!!globalThis.matchMedia?.(JOURNAL_SHEET)?.matches);
// 휴대폰의 아래 판은 위에 그린 손잡이를 정말로 잡아 내려 닫는다(머리 줄 어디를 잡아도 된다. 12-25). 넓은 화면의 오른쪽 판은 그대로다. 닫는 일은 가림막을 누른 것과 같은 길로 간다.
function sheetPull(panel){
  const grip=panel?.firstElementChild,veil=panel?.previousElementSibling;if(!grip?.matches?.('.sx-j-head')||panel.sxPull||!veil?.matches?.('.sx-brief-scrim,.sx-j-scrim'))return;
  panel.sxPull=pullDown(panel,grip,{veil,allow:()=>!!globalThis.matchMedia?.(JOURNAL_SHEET)?.matches,close:()=>veil.click()});
}
// 연 상태를 그린다(가림막 · 문서 잠금 · 여는 단추의 aria-expanded). 열 때 초점은 일지 제목으로 — 묻기 칸에 바로 두면 휴대폰 자판이 줄기를 덮고, 영상 화면에서는 멈춘 그림이 풀린다.
export function journalSetOpen(root,on){
  const box=root.querySelector('[data-journal]'),overlay=journalOverlay(box),modal=!!on&&overlay;sheetPull(box);
  box?.classList.toggle('is-open',!!on);root.querySelectorAll('.sx-j-scrim').forEach(node=>{node.hidden=!on;});
  document.documentElement.classList.toggle('has-journal-open',modal);
  document.querySelectorAll('[data-room-do="journal"][aria-controls]').forEach(button=>{if(overlay)button.setAttribute('aria-expanded',on?'true':'false');else button.removeAttribute('aria-expanded');});
  // 떠 있는 동안은 대화상자다: 뒤 내용(머리 · 고르기 단추 …)에는 초점 · 화면 읽기가 닿지 않게 inert(의뢰서 덮개와 같은 방식), 닫으면 푼다.
  // 가림막(누르면 닫힘) · 알림 토스트 · 대화상자(<dialog>는 열릴 때 스스로 뒤를 잠근다)는 남긴다.
  journalRelease();
  if(box){
    if(modal){box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');for(let at=box;at?.parentElement&&at!==document.body;at=at.parentElement)for(const node of at.parentElement.children)if(node!==at&&!node.inert&&!node.matches('.sx-j-scrim,.notice,#notice,dialog,script,style,link')){node.inert=true;node.setAttribute('data-journal-inert','');}}
    else{box.removeAttribute('aria-modal');if(box.dataset.place!=='drawer')box.removeAttribute('role');}
  }
  return box;
}
export function journalRelease(){for(const node of document.querySelectorAll('[data-journal-inert]')){node.inert=false;node.removeAttribute('data-journal-inert');}}
export const journalFocus=box=>{const title=box?.querySelector('#room-journal-title');if(title){title.setAttribute('tabindex','-1');title.focus({preventScroll:true});}};
// 휴대폰에서만 보이는 「담당자에게 묻기」(넓은 화면은 같은 화면 왼쪽에 일지가 있다). 시트를 연다.
export const journalAsk=(cls='')=>`<button type="button" class="sx-quiet sx-j-ask-open ${cls}" data-room-do="journal">${esc(t('담당자에게 묻기'))}</button>`;
// ── 의뢰서 서랍(2판 ①, 11-24) ──
// 나눈 말 서랍과 같은 틀: 넓은 화면은 오른쪽 400px, 휴대폰 · 세로 화면은 아래 시트. 열리면 대화상자(뒤 내용 inert · 가림막 · Esc · 연 단추로 초점). 두 서랍은 함께 열리지 않는다(app.mjs).
// 앱은 모든 방 화면에서 main 밖 한 자리(#room-brief)에 그린다(듣개도 app.mjs 한 곳). 예시는 화면 안에 같은 마크업을 둔다(demo-film.mjs).
// 안: 맨 위 접수 번호와 복사(크몽 결제 안내가 「접수 번호를 보내 주시면」이라 묻는다), 의뢰서 칸, 받은 자료, 준비 칸(바뀐 내용 · 준비 자료 · 납품 규격 — 있을 때).
// 방에서 옮겨 온 두 칸(12-25): 제작 단계(띠와 칸마다의 자료)와 지난 결정(칩과 고른 방향 카드). 방의 「지금 …」 줄이 제작 단계 칸을 바로 연다(data-paper="make").
const briefMake=p=>{if(!p.make)return '';const items=makeItems(p),full=items.some(list=>list.length);return `<section class="sx-brief-doc sx-brief-make" data-paper-for="make"><h3>${esc(t('만드는 순서'))}</h3>${makeBand(p,items)}${full?`<div class="sx-room-stage" data-make-stage>${makeStage(p,items,'')}</div>`:''}</section>`;};
const briefFolds=p=>{const folds=p.state==='check'?'':roomFolds(p,{drawer:true});return folds?`<section class="sx-brief-doc sx-brief-folds"><h3>${esc(t('지금까지 정한 것'))}</h3>${folds}${p.direction?.chosen?`<div class="sx-room-chosen" id="room-chosen" hidden>${chosenCard(p.direction,{road:false})}</div>`:''}</section>`:'';};
export function briefView(p,{open=false,prep=''}={}){
  return `<div class="sx-brief-scrim" data-brief-do="close"${open?'':' hidden'}></div><aside class="sx-brief${open?' is-open':''}" id="room-brief-box" data-brief role="dialog" aria-modal="true" aria-labelledby="room-brief-title">
    <header class="sx-j-head"><h2 class="sx-serif" id="room-brief-title" tabindex="-1">${esc(t('보내 주신 의뢰서'))}</h2><button type="button" class="sx-quiet sx-brief-close" data-brief-do="close">${esc(t('닫기'))}</button></header>
    ${p.number?`<p class="sx-brief-no"><span class="sx-small">${esc(t('접수 번호'))}</span> <b class="sx-no">${esc(p.number)}</b> <button type="button" class="sx-quiet" data-room-do="copy-number" data-number="${esc(p.number)}">${esc(t('번호 복사'))}</button></p>`:''}
    ${briefMake(p)}${briefFolds(p)}<section class="sx-brief-doc">${paperRows(p)}</section>
    <section class="sx-brief-doc"><h3>${esc(t('받은 자료'))} <span class="sx-no">${p.files.length+(p.others?.length||0)}</span></h3>${paperFiles(p)}</section>
    ${/* GA7(v3): 방향 제안 · 맞춤 인물처럼 다른 판이 방을 차지해도 의뢰서 서랍에서 진단서를 다시 연다(접힌 채). */p.audit&&p.state!=='write'?`<div data-paper-for="audit">${auditCard(p.audit)}</div>`:''}
    ${prep}
  </aside>`;
}
// 연 상태를 그린다(가림막 · 문서 잠금 · 여는 단추의 aria-expanded · 뒤 내용 inert). 나눈 말과 표식이 달라(data-brief-inert) 한쪽을 풀어도 다른 쪽이 풀리지 않는다.
export function briefSetOpen(root,on){
  const box=root?.querySelector('[data-brief]'),open=!!on&&!!box;sheetPull(box);
  box?.classList.toggle('is-open',open);root?.querySelectorAll('.sx-brief-scrim').forEach(node=>{node.hidden=!open;});
  document.documentElement.classList.toggle('has-brief-open',open);
  document.querySelectorAll('[data-room-do="brief"][aria-controls]').forEach(button=>button.setAttribute('aria-expanded',open?'true':'false'));
  briefRelease();
  if(open)for(let at=box;at?.parentElement&&at!==document.body;at=at.parentElement)for(const node of at.parentElement.children)if(node!==at&&!node.inert&&!node.matches('.sx-brief-scrim,.notice,#notice,dialog,script,style,link')){node.inert=true;node.setAttribute('data-brief-inert','');}
  return box;
}
// 서랍 안 제작 단계의 넘기기 판을 붙인다(12-25 — 방에서 옮겨 왔다). 서랍은 main 밖이라 mountRoom이 닿지 않는다.
export const mountBrief=root=>{const box=root?.querySelector('[data-brief]');if(box)mountMake(box);};
export function briefRelease(){for(const node of document.querySelectorAll('[data-brief-inert]')){node.inert=false;node.removeAttribute('data-brief-inert');}}
// 열 때 초점은 서랍 제목으로(나눈 말과 같다). 준비 칸으로 열면(showRoomPaper) 그 칸으로 굴린다.
export function briefFocus(box,paper=''){
  const at=paper&&box?.querySelector(`[data-paper-for="${CSS.escape(paper)}"]`);
  // 「진단서 보기」를 눌러 온 손님에게 접힌 카드를 다시 누르게 하지 않는다.
  if(at&&paper==='audit')for(const fold of [at,...at.querySelectorAll('details.sx-audit')])if(fold.matches('details'))fold.open=true;
  if(at){at.setAttribute('tabindex','-1');at.scrollIntoView?.({block:'start'});at.focus({preventScroll:true});return;}
  box?.querySelector('#room-brief-title')?.focus({preventScroll:true});
}
function roomPreviewScreen(p){
  const filmSrc=safeUrl(p.film?.src,{media:true});
  if(filmSrc)return `<video class="sx-q-fill" src="${esc(filmSrc)}" muted loop playsinline preload="metadata" data-room-film aria-label="${esc(p.film.label)}"></video><button type="button" class="sx-room-play" data-room-go="${esc(p.film.go||'review')}"><span class="sr">${esc(t('{label} 보기',{label:p.film.label}))}</span></button><p class="sx-small sx-room-cap">${esc(p.film.label)}</p>`;
  const shots=Array.isArray(p.shots)?p.shots.map(shot=>({...shot,src:safeUrl(shot?.src,{media:true})})).filter(shot=>shot.src):[];
  // 누르면 걸려 있는 그 사진(여러 장이면 첫 장)을 연다: 적지 않으면 링크로 준 다른 파일이 열릴 수 있다(195 핵심 검수 GB3).
  const shotGo=`data-room-go="review"${shots[0]?.version?` data-version="${esc(shots[0].version)}"`:''}`;
  // 한 장이면 다른 그림처럼 제 비율 그대로 건다(세로 사진을 가로 칸에 채우면 제품이 잘려 나간다, 12-05). 여러 장만 격자로 모은다.
  if(shots.length===1)return `<img class="sx-q-fill" src="${esc(shots[0].src)}" data-cap alt="${esc(shots[0].label)}" decoding="async"><button type="button" class="sx-room-play" ${shotGo}><span class="sr">${esc(t('사진 보기'))}</span></button><p class="sx-small sx-room-cap">${esc(shots[0].label)}</p>`;
  if(shots.length)return `<div class="sx-room-files is-shots" data-count="${Math.min(shots.length,6)}">${shots.slice(0,6).map(shot=>`<img src="${esc(shot.src)}" data-cap alt="${esc(shot.label)}" decoding="async">`).join('')}</div><button type="button" class="sx-room-play" ${shotGo}><span class="sr">${esc(t('사진 보기'))}</span></button><p class="sx-small sx-room-cap">${esc(t('완성 사진 {count}장',{count:shots.length}))}</p>`;
  // 대신 건 판(본편이 링크라 방에서 틀 수 없을 때 등)은 누르면 그 판을 연다. 판을 적지 않으면 영상 화면이 본편부터 연다.
  const pv=p.preview,pvSrc=safeUrl(pv?.src,{media:true}),pvGo=`data-room-go="${esc(pv?.go||'review')}"${pv?.version?` data-version="${esc(pv.version)}"`:''}`;
  if(pv?.kind==='video'&&pvSrc)return `<video class="sx-q-fill" src="${esc(pvSrc)}" muted loop playsinline preload="metadata" data-room-film aria-label="${esc(pv.label)}"></video><button type="button" class="sx-room-play" ${pvGo}><span class="sr">${esc(t('{label} 보기',{label:pv.label}))}</span></button><p class="sx-small sx-room-cap">${esc(pv.label)}</p>`;
  if(pv?.kind==='image'&&pvSrc)return `<img class="sx-q-fill" src="${esc(pvSrc)}" data-cap alt="${esc(pv.label)}" decoding="async"><button type="button" class="sx-room-play" ${pvGo}><span class="sr">${esc(t('{label} 보기',{label:pv.label}))}</span></button><p class="sx-small sx-room-cap">${esc(pv.label)}</p>`;
  if(pv?.kind==='media'&&pv.html)return `<div class="sx-room-media">${pv.html}</div><p class="sx-small sx-room-cap"><button type="button" class="sx-link" ${pvGo}>${esc(pv.label)} ${esc(t('열기',null,'open'))}</button></p>`;
  return '';
}
// ── 방 무대(2판 ①, 설계 「무대」 · 「무대 대체 순서」) ──
// 올린 판(시안 · 최종본)이 있으면 어떤 상태든 그것을 먼저 건다(모델 제안 차례와 고친 판을 다시 확인하는 동안만 빼고). 없으면 상태마다 정한 그림, 그 그림이 없거나 못 받으면
// 고른 모델의 걷는 띠 → 받은 자료의 첫 사진 → 방향 그림 → 앱에 있는 모델 장면 그림 → 멈춘 복도 차례로 넘어간다. 무대는 접지 않는다.
// 다음 차례는 <template data-stage-next>로 두어 받지 않고 기다린다 — 지금 그림을 못 받으면 mountRoom이 다음 것을 꺼내 끼운다.
// 무대 그림 주소: 앱 안 그림(./assets — 예시 자료)은 그대로, 그 밖은 같은 출처의 매체 주소만(safeUrl).
const stageSrc=src=>typeof src==='string'&&/^\.\/assets\/[\w./-]+$/.test(src)?src:safeUrl(src,{media:true});
const stageImg=src=>`<img class="sx-q-fill" src="${esc(src)}" data-cap alt="" decoding="async">`;
// 멈춘 복도(의뢰서 쓰기 차례 · 마지막 대체): 입장의 복도 그대로, 넘기지 않고 영상 없이. 꾸밈이라 누르거나 Tab에 걸리지 않는다(inert).
const stoppedHall=()=>`<div class="sx-room-hall" inert>${hallView(hallItems(),{hold:false,key:'stopped'})}</div>`;
// 모델 제안 차례의 복도: 지금 모델 벽과 같은 모든 모델, 제안 모델(또는 손님이 가운데로 데려온 모델)이 가운데. 누르면 가운데로 올 뿐 정해지지 않는다 — 정하는 것은 왼쪽 판 주 단추다.
const modelHall=(m,ui)=>{const ids=rosterWith(m.id,ui.pick).map(item=>item.id),start=ids.includes(ui.pick)?ui.pick:m.id;return `${hallView(hallModels(ids),{start,key:`models:${m.key||m.id}`,hold:false,label:t('모델 고르기')})}<p class="sx-small sx-room-hint">${esc(t('사진을 누르면 그 모델이 가운데로 와요'))}</p>`;};
const draftCap=p=>`<p class="sx-small sx-room-cap">${esc(p.photo?t('첫 장 {round}판, {count}장',{round:String(p.draft.round),count:p.draft.cuts.length}):t('{round}판, {count}컷. 장면 이미지는 그 컷의 첫 화면이라 움직이는 동안 작은 부분은 달라질 수 있어요.',{round:String(p.draft.round),count:p.draft.cuts.length}))}</p>`;
function stageFall(p){
  const list=[],chosen=p.chosen?.id||'';
  if(p.state==='pay'&&p.firstShot){const src=stageSrc(p.firstShot);if(src)list.push(stageImg(src));}
  if(chosen)list.push(hallOne(chosen));
  // 받은 자료 사진은 저희 작업물로 읽히지 않게 이름표를 단다(작품 세 편 판 후속 F3).
  const file=stageSrc(p.files?.[0]?.src);if(file)list.push(`${stageImg(file)}<p class="sx-small sx-room-cap" data-room-file-cap><b>${esc(t('보내 주신 자료예요'))}</b></p>`);
  const d=p.direction,dir=stageSrc((d?.chosen||d?.options?.find(o=>o.recommended)||d?.options?.[0])?.src);if(dir)list.push(stageImg(dir));
  if(chosen)list.push(roomScene(modelScene(chosen)));
  list.push(stoppedHall());
  return list.filter(Boolean);
}
function roomStage(p,{main=false,ui={}}={}){
  const out=(kind,html)=>({kind,html});
  // 방의 문(12-25, room-door.mjs): 맞춤 인물이나 모델 복도가 지금 차례인 방과 밖의 주소로만 온 영상이 아니면 무대는 늘 들판의 문이다. 아래 옛 무대는 그 셋만 쓴다.
  const door=doorOf(p,{main});if(door)return {kind:'door',door,html:doorSeat(door)};
  // 시안을 받은 뒤 고친 판을 다시 확인하고 그 판대로 새 시안을 만드는 동안에는 앞 시안을 걸지 않는다(12-19) — 받은 시안은 「받은 시안 보기」와 단계 막대의 「영상과 납품」에서 열린다.
  if(!(p.state==='model'&&p.proposal)&&!p.pastPreview){const preview=roomPreviewScreen(p);if(preview)return out('preview',preview);}
  if(main){const html=personaScreen(p.persona);if(html)return out('persona',html);}
  if(p.state==='write')return out('hall',stoppedHall());
  if(p.state==='model'&&p.proposal)return out('models',modelHall(p.proposal,ui));
  // 장면 이미지 도착 · 의견 반영 · 장면 이미지 준비: 그 판의 컷 띠(읽기만, 모든 컷). 글만 든 판은 컷 카드.
  const cuts=['images','revise','prepare-images'].includes(p.state)?p.draft?.cuts||[]:[];
  const pictured=cuts.map(cut=>({...cut,src:safeUrl(cut?.src,{media:true})})).filter(cut=>cut.src);
  if(pictured.length)return out('cuts',`<ol class="sx-room-cutrow" data-count="${pictured.length}" aria-label="${esc(p.photo?t('사진 목록'):t('컷 목록'))}">${pictured.map((cut,i)=>`<li><img src="${esc(cut.src)}" alt="" loading="lazy" decoding="async"><span class="sx-no">${pad(i+1)}</span></li>`).join('')}</ol>${draftCap(p)}`);
  if(cuts.length)return out('script',`<div class="sx-room-word"><p class="sx-serif">${esc(p.draft.oneLine)}</p><ol>${cuts.slice(0,4).map((cut,i)=>`<li><span class="sx-no">${pad(i+1)}</span><span class="sx-small">${esc(cut.what)}</span></li>`).join('')}</ol></div>`);
  // 저희 차례: 소식 그림이 있으면(roomNews — 저희 차례에만 있다) 그 그림과 「작업 중인 화면이에요」. 맞춤 인물이 지금 차례인 방은 띄우지 않는다(그림이 없으면 대체 순서로).
  // 12-18: 클립만 붙인 소식도 건다(media — 클립은 소리 없이 되풀이, 첫 것만 mountRoom이 재생한다).
  // media가 없는 모델(이 판 전 모양)은 pictures를 그림으로 읽는다.
  const newsItems=main?[]:(Array.isArray(p.news?.media)?p.news.media:(p.news?.pictures||[]).map(src=>({src,kind:'image'}))).map(item=>({...item,src:safeUrl(item.src,{media:true})})).filter(item=>item.src);
  const pics=newsItems.map(item=>item.src),newsEl=(item,cls='')=>item.kind==='video'?`<video${cls} src="${esc(item.src)}" muted loop playsinline preload="metadata" data-room-film aria-hidden="true"></video>`:`<img${cls} src="${esc(item.src)}" data-cap alt="" decoding="async">`;
  const newsStage=newsItems.length?`${newsItems.length===1?(newsItems[0].kind==='video'?newsEl(newsItems[0],' class="sx-q-fill"'):`<img class="sx-q-fill" src="${esc(pics[0])}" data-cap alt="" decoding="async">`):`<div class="sx-room-files" data-count="${newsItems.length}">${newsItems.map(item=>newsEl(item)).join('')}</div>`}<p class="sx-small sx-room-cap" data-room-news="n:${esc(p.news.id)}"><b>${esc(t('작업 중인 화면이에요. 완성본이 아니에요'))}</b>${p.word?.id===p.news.id?'':` <button type="button" class="sx-link" data-room-do="journal" data-journal-target="n:${esc(p.news.id)}">${esc(t('소식 보기'))}</button>`}</p>`:'';
  // 제작 중(12-18): 세부 단계를 단 자료가 있는 칸마다 넘기기 판을 얹는다(makeStage). 판 아래 바탕은 지금까지의 무대 그대로다 —
  // 저희 차례 소식 그림이 있으면 그 소식(세부 단계가 없던 옛 소식 포함 — 설계 검수 CA7 · 카본 A3), 없으면 대체 그림. 판이 하나도 없으면 무대는 이 판 전과 같다.
  // 맞춤 인물이 지금 차례인 방은 위에서 인물 화면이 무대를 맡는다(띠만 선다).
  if(p.state==='make'&&p.make&&!main){const items=makeItems(p);if(items.some(list=>list.length))return out('make',makeStage(p,items,newsStage||stageFall(p)[0]||''));}
  if(newsStage)return out('news',newsStage);
  const [first,...rest]=stageFall(p);
  return out('fall',`${first}${rest.map(html=>`<template data-stage-next>${html}</template>`).join('')}`);
}
// ── 제작 세부 단계(12-18 제작 과정 공유 설계 7절) ──
// 띠: 칸 이름이 늘 보이고 지금 칸만 채워진다(도미노 피자 주문 추적과 같은 꼴). 칸 전체가 단추다 — 누르면 그 칸의 자료를 무대에 건다(mountMake가 미리 그려 둔 칸을 바꿔 끼운다).
// 칸 아래 한 줄도 칸마다 미리 그려 두고 고른 칸의 것만 보인다. 자동 안내가 읽는 제목과 첫 문장(ROOM_COPY.make)은 그대로다.
const makeDay=at=>{const date=new Date(at);if(!Number.isFinite(date.getTime()))return '';try{return new Intl.DateTimeFormat(intlLocale(locale()),{month:'long',day:'numeric',timeZone:'Asia/Seoul'}).format(date);}catch{return '';}};
// 칸마다 무대에 걸 자료: 그 칸에 세부 단계를 달아 올린 그림과 클립(시간 순).
function makeItems(p){
  const clean=list=>list.map(item=>({...item,src:safeUrl(item.src,{media:true})})).filter(item=>item.src);
  return p.make.steps.map(step=>clean(step.media));
}
// away: 넘기는 칸의 지금 장이 아닌 장 — 탭 순서에서 뺀다(넘기기가 지금 장만 0으로 맞춘다, 구현 검수 1218h GB1).
const journalLink=(id,away=false)=>`<button type="button" class="sx-link" data-room-do="journal" data-journal-target="n:${esc(id)}"${away?' tabindex="-1"':''}>${esc(t('소식 보기'))}</button>`;
function makeBand(p,items){
  const m=p.make;
  const cells=m.steps.map((step,i)=>`<li><button type="button" class="sx-make-cell is-${esc(step.state)}" data-make-pick="${esc(step.id)}" aria-pressed="${i===m.now?'true':'false'}"${i===m.now?' aria-current="step"':''}><i class="sx-make-bar" aria-hidden="true"></i><span class="sx-no">${esc(step.no)}</span><span class="sx-make-name">${esc(t(step.name))}</span></button></li>`).join('');
  // 칸 아래 한 줄: 그 칸이 하는 일, 마친 날 · 시작 전. 무대에 걸 자료가 없는 칸은 그 칸에 글로만 올린 마지막 소식을 잇고(카본 A7), 그것도 없으면 무대 대신 이 줄이 말한다.
  const says=m.steps.map((step,i)=>{
    const day=step.state==='done'&&step.doneAt?makeDay(step.doneAt):'',when=day?t('{date}에 마쳤어요',{date:day}):step.state==='next'?t('아직 시작 전이에요'):'';
    // 지금 칸에 제 자료가 없어도 무대가 저희 차례 소식 그림을 걸고 있으면 「올라오면」을 말하지 않는다.
    const note=items[i].length?null:step.notes.at(-1),newsShown=i===m.now&&(p.news?.media?.length||p.news?.pictures?.length)>0;
    const empty=items[i].length||note||newsShown||step.state==='next'?'':step.state==='done'?t('이 단계는 따로 올린 자료 없이 마쳤어요'):t('이 단계 자료는 올라오면 여기서 보여 드려요');
    return `<div class="sx-make-say" data-make-say="${esc(step.id)}"${i===m.now?'':' hidden'}><p><span class="sx-make-tag">${esc(i===m.now?t('지금'):step.no)}</span><b>${esc(t(step.name))}</b> <span>${esc(t(step.text))}</span>${when?` <span class="sx-make-when">${esc(when)}</span>`:''}</p>${note?`<p class="sx-small sx-make-note">${stamp(note.at)?`<time datetime="${esc(note.at)}">${esc(stamp(note.at))}</time> `:''}${esc(note.text)} ${journalLink(note.id)}</p>`:empty?`<p class="sx-small sx-make-note">${esc(empty)}</p>`:''}</div>`;
  }).join('');
  return `<nav class="sx-make" data-room-in data-make data-make-project="${esc(m.project)}" data-make-now="${m.now}" data-make-key="${esc(m.key)}" aria-label="${esc(t('제작 단계'))}"><ol class="sx-make-run" data-count="${m.steps.length}">${cells}</ol>${says}</nav>`;
}
const chevron=dir=>`<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="${dir<0?'M12.5 4.5 7 10l5.5 5.5':'M7.5 4.5 13 10l-5.5 5.5'}"/></svg>`;
// 크게 보기를 여는 단추(무대 · 일지): 그림은 그대로, 클립은 첫 장과 재생 표시(소리 없이). 묶음은 가장 가까운 [data-lightbox-set]이다(bindLightbox).
// eager: 지금 보이는 자리라 클립의 첫 장을 바로 받는다(숨은 칸은 고를 때 받는다 — mountMake). loop: 무대에서 보이는 동안 되풀이한다.
// 무대의 자료: 크기를 알면 상자를 그 비율로 맞춘다(세로는 양옆, 가로는 위아래의 검은 칸 없이 — 1차안의 카드와 같은 결). 한 번 잰 비율은 기억해 다시 그려도 상자가 넓어졌다 좁아지지 않는다. 비율은 붙일 때 코드로 넣는다(문서의 style 속성은 보안 정책이 막는다).
const SHELF_RATIO=new Map(),SHELF_FIT=new WeakMap();
function fitShelf(button,done){
  const media=button.querySelector('video,img'),src=button.dataset.lightboxSrc;if(!media||!src)return;
  const fit=()=>{const w=media.videoWidth||media.naturalWidth,h=media.videoHeight||media.naturalHeight;if(w>0&&h>0)SHELF_RATIO.set(src,(w/h).toFixed(4));const r=SHELF_RATIO.get(src);if(r){button.style.setProperty('--r',r);button.dataset.fit='';done();}};
  // 실시간 갱신은 틀던 영상을 새 화면으로 옮겨 온다(app.mjs) — 듣개는 자료마다 하나만 두고 지금 화면의 맞춤만 부른다.
  if(!SHELF_FIT.has(media))media.addEventListener(media.tagName==='VIDEO'?'loadedmetadata':'load',()=>SHELF_FIT.get(media)());
  SHELF_FIT.set(media,fit);fit();
}
// 휴대폰 무대의 높이: 보이는 칸의 자료 가운데 가장 높은 것의 비율. 하나라도 아직 모르면 두지 않는다(무대 높이는 전과 같다 — film.css --make-r).
function fitStage(stage,panel){
  const ratios=panel?[...panel.querySelectorAll('.sx-make-open')].map(button=>Number(SHELF_RATIO.get(button.dataset.lightboxSrc))||0):[];
  if(ratios.length&&ratios.every(r=>r>0))stage.style.setProperty('--make-r',String(Math.min(...ratios)));else stage.style.removeProperty('--make-r');
}
const lightboxButton=(m,i,count,cls,{eager=true,loop=false}={})=>`<button type="button" class="${cls}" data-lightbox data-lightbox-src="${esc(m.src)}" data-lightbox-kind="${m.kind==='video'?'video':'image'}" aria-label="${esc(m.kind==='video'?t('클립 크게 보기 {n} / {count}',{n:i+1,count}):t('크게 보기 {n} / {count}',{n:i+1,count}))}">${m.kind==='video'?`<video src="${esc(m.src)}" muted playsinline${loop?' loop':''} preload="${eager?'metadata':'none'}" data-make-clip aria-hidden="true" tabindex="-1"></video><i class="sx-clip-mark" aria-hidden="true"></i>`:`<img src="${esc(m.src)}" alt="" loading="lazy" decoding="async">`}</button>`;
// 무대: 자료가 있는 칸마다 넘기기 판을 미리 그려 두고 고른 칸의 판만 보인다(한 번에 하나, 넓은 화면은 좌우 단추와 「2 / 5」, 휴대폰은 손가락으로 넘긴다 — 가로 스크롤 붙임).
// 판들 앞에는 이 판 전 무대(저희 차례 소식, 없으면 stageFall의 첫 것)를 둔다. 고른 칸에 판이 있으면 CSS(:has)가 바탕을 감추고(바탕 클립은 mountMake가 멈춘다), 없으면 바탕이 서고 칸 아래 줄이 사정을 말한다.
// 대체 그림의 다음 차례(template)는 두지 않는다 — mountStage가 다음 차례로 넘어가며 무대의 다른 마디(판)를 지우기 때문이다.
function makeStage(p,items,fall){
  const m=p.make,time=at=>stamp(at)?`<time datetime="${esc(at)}">${esc(stamp(at))}</time>`:'';
  const panel=(step,i)=>{
    const list=items[i];if(!list.length)return '';
    const slides=list.map((item,n)=>`<li class="sx-make-slide">${lightboxButton(item,n,list.length,'sx-make-open',{eager:i===m.now,loop:true})}<p class="sx-small sx-make-cap"><span class="sx-make-line"><b>${esc(t('작업 중인 화면이에요. 완성본이 아니에요'))}</b> ${time(item.at)}${item.text?` <span class="sx-make-text">${prose(item.text)}</span>`:''}</span>${journalLink(item.newsId,n>0)}</p></li>`).join('');
    const nav=list.length>1?`<div class="sx-make-nav"><button type="button" class="sx-make-move" data-make-move="-1" aria-label="${esc(t('이전 자료'))}" disabled>${chevron(-1)}</button><span class="sx-no" data-make-count aria-hidden="true">1 / ${list.length}</span><button type="button" class="sx-make-move" data-make-move="1" aria-label="${esc(t('다음 자료'))}">${chevron(1)}</button></div>`:'';
    return `<div class="sx-make-panel" data-make-panel="${esc(step.id)}" data-lightbox-set${i===m.now?'':' hidden'}><ul class="sx-make-track" data-make-track tabindex="0" aria-label="${esc(t('{name} 자료 {count}개',{name:t(step.name),count:list.length}))}">${slides}</ul>${nav}</div>`;
  };
  return `${fall}${m.steps.map(panel).join('')}`;
}
// 크게 보기(12-18 설계 7절): 화면 전체를 덮는 대화상자(<dialog> — 뒤 화면은 잠기고 초점은 안에 머문다). 같은 묶음의 그림과 클립을 하나씩, 좌우 화살표 키와 단추로 넘긴다.
// 클립은 재생 막대와 함께 처음부터 재생한다(움직임 줄이기면 멈춘 채). Esc · 닫기 · 바깥 누르기로 닫으면 누른 자리로 초점이 돌아간다(그사이 다시 그려졌으면 같은 주소의 단추로).
// 방(mountRoom)과 앱 시작(app.mjs)이 한 번씩 부른다 — 문서에 한 번만 붙는다. 1차안 · 영상 화면의 일지처럼 mountRoom이 붙지 않는 자리도 같은 손잡이로 연다.
// 다시 그린 화면에서 크게 보던 묶음이 그대로가 아니면(거둔 소식 · 다른 방 · 칸의 자료가 바뀜) 닫는다 — 넘기기가 거둔 자료를 다시 부르지 않게(구현 검수 2회차 B1).
// 연 묶음의 이름(제작 칸 · 일지 소식 줄)으로 같은 묶음을 찾아 목록을 순서까지 견준다. 다른 묶음에 같은 자료가 남아 있어도 이 묶음이 바뀌었으면 닫는다(3회차 GA3).
export function syncLightbox(doc=globalThis.document){
  const box=doc?.querySelector?.('dialog.sx-lightbox');if(!box||typeof box.sxSrcs!=='function')return;
  const srcs=box.sxSrcs(),same=set=>{const now=[...set.querySelectorAll('[data-lightbox]')].map(el=>el.dataset.lightboxSrc);return now.length===srcs.length&&now.every((src,i)=>src===srcs[i]);};
  if(box.sxKey){if(![...doc.querySelectorAll('[data-lightbox-set]')].some(set=>!set.closest('dialog.sx-lightbox')&&lightboxSetKey(set)===box.sxKey&&same(set)))box.sxShut?.();return;}
  const live=new Set([...doc.querySelectorAll('[data-lightbox]')].filter(el=>!el.closest('dialog.sx-lightbox')).map(el=>el.dataset.lightboxSrc));
  if(!srcs.every(src=>live.has(src)))box.sxShut?.();
}
export function bindLightbox(doc=globalThis.document){
  if(!doc?.addEventListener||doc.sxLightbox)return;doc.sxLightbox=true;
  doc.addEventListener('click',event=>{const opener=event.target?.closest?.('[data-lightbox]');if(!opener||opener.closest('dialog.sx-lightbox'))return;event.preventDefault();openLightbox(opener);});
}
// 묶음의 이름: 제작 칸은 그 칸 id, 일지는 소식 줄 id. 다시 그린 화면에서 같은 이름의 묶음을 찾아 목록을 견준다(syncLightbox).
const lightboxSetKey=set=>set?.dataset?.makePanel?'make:'+set.dataset.makePanel:set?.closest?.('[data-journal-id]')?'journal:'+set.closest('[data-journal-id]').dataset.journalId:'';
function openLightbox(opener){
  const doc=opener.ownerDocument,set=opener.closest('[data-lightbox-set]')||opener.parentElement,list=[...set.querySelectorAll('[data-lightbox]')],items=list.map(el=>({src:el.dataset.lightboxSrc||'',kind:el.dataset.lightboxKind==='video'?'video':'image'})).filter(item=>safeUrl(item.src,{media:true}));
  if(!items.length)return;
  let index=Math.max(0,items.findIndex(item=>item.src===opener.dataset.lightboxSrc));
  const from=opener.dataset.lightboxSrc,box=doc.createElement('dialog');box.className='sx-lightbox';box.tabIndex=-1;box.setAttribute('aria-label',t('크게 보기'));
  box.innerHTML=`<div class="sx-lightbox-media" data-lightbox-media></div>${items.length>1?`<button type="button" class="sx-lightbox-move is-prev" data-lightbox-do="prev" aria-label="${esc(t('이전 자료'))}">${chevron(-1)}</button><button type="button" class="sx-lightbox-move is-next" data-lightbox-do="next" aria-label="${esc(t('다음 자료'))}">${chevron(1)}</button><p class="sx-no sx-lightbox-count" data-lightbox-count aria-live="polite"></p>`:''}<button type="button" class="sx-lightbox-close" data-lightbox-do="close">${esc(t('닫기'))}</button>`;
  const media=box.querySelector('[data-lightbox-media]'),count=box.querySelector('[data-lightbox-count]');
  const show=i=>{
    index=(i+items.length)%items.length;const item=items[index],src=safeUrl(item.src,{media:true});media.querySelector('video')?.pause();
    media.innerHTML=item.kind==='video'?`<video src="${esc(src)}" controls playsinline preload="auto"></video>`:`<img src="${esc(src)}" alt="" draggable="false" decoding="sync">`;
    for(const step of items.length>1?[1,-1]:[]){const beside=items[(index+step+items.length)%items.length],ahead=beside.kind==='image'&&safeUrl(beside.src,{media:true});if(ahead)doc.createElement('img').src=ahead;}
    const video=media.querySelector('video');if(video){segmentLoop(video,false);if(!reduced())video.play?.().catch(()=>{});}
    if(count)count.textContent=`${index+1} / ${items.length}`;
    if(box.isConnected&&!box.contains(doc.activeElement))box.focus({preventScroll:true});
  };
  // 닫기는 한 길로: 대화상자 API가 있으면 close(), 없으면(open 속성으로 연 대체 길) close 사건을 직접 내어 같은 정리를 돈다(구현 검수 2회차 B6).
  const native=typeof box.showModal==='function'&&typeof box.close==='function',shut=()=>{if(native)box.close();else if(box.isConnected)box.dispatchEvent(new Event('close'));};
  box.addEventListener('click',event=>{const act=event.target.closest?.('[data-lightbox-do]')?.dataset.lightboxDo;if(act==='close')return shut();if(act==='prev')return show(index-1);if(act==='next')return show(index+1);if(event.target===box||event.target===media)shut();});
  // 손으로(12-25): 옆으로 밀면 다음 장이 뒤따라 들어오고, 아래로 내리면 뒤의 방이 비치며 닫힌다. 두 손가락으로 키운 동안과 재생 막대 위에서는 브라우저가 맡는다.
  const view=doc.defaultView?.visualViewport,near=()=>!(view?.scale>1.02),zoom=()=>box.toggleAttribute('data-zoomed',!near());view?.addEventListener?.('resize',zoom);
  const hand=event=>near()&&!event.target.closest?.('button')&&!(event.target.closest?.('video')&&event.clientY>event.target.getBoundingClientRect().bottom-64);
  const slide=el=>mover(el,value=>({translate:`${value}px 0`}),{value:0,rest:0,feel:FEEL.sheet,settle:.6});let leaf=null,beside=null,wide=1;
  // 미는 쪽의 장을 바로 옆에 세워 함께 끈다. 영상은 첫 그림만 보인다.
  const stand=turn=>{if(beside?.turn===turn)return;beside?.el.remove();const item=items[(index+turn+items.length)%items.length],el=doc.createElement(item.kind==='video'?'video':'img');if(item.kind==='video'){el.muted=true;el.playsInline=true;el.preload='auto';}el.className='is-beside';el.src=safeUrl(item.src,{media:true});media.append(el);beside={turn,el,place:slide(el)};};
  drag(media,{axis:'x',allow:event=>items.length>1&&hand(event),start:()=>{wide=Math.max(1,box.offsetWidth);leaf=slide(media.firstElementChild);},
    move:way=>{stand(way<0?1:-1);leaf.hold(way);beside.place.hold(way+beside.turn*wide);},
    end:async(way,velocity,cancelled)=>{
      const far=way+project(velocity),turn=cancelled||!beside||Math.abs(far)<wide*.32||Math.sign(-far)!==beside.turn?0:beside.turn,last=beside;
      if(!turn){void last?.place.to(last.turn*wide,{velocity});await leaf.to(0,{velocity});if(beside===last){last?.el.remove();beside=null;}return;}
      buzz('tick');void leaf.to(-turn*wide,{velocity});await last.place.to(0,{velocity});
      if(box.isConnected&&beside===last){beside=null;show(index+turn);}
    }});
  pullDown(media,media,{veil:box,shade:ratio=>({backgroundColor:`rgba(10,10,10,${clamp(1-ratio*1.6,0,1).toFixed(3)})`}),allow:hand,far:()=>box.offsetHeight,give:.13,close:()=>shut()});
  // Esc는 대화상자가 스스로 닫는다 — 바깥(일지 서랍 · 앱)의 Esc 손잡이까지 올라가 서랍이 함께 닫히지 않게 멈춘다(구현 검수 A6). 대체 길에서는 직접 닫는다.
  box.addEventListener('keydown',event=>{if(event.key==='Escape'){event.stopPropagation();if(!native){event.preventDefault();shut();}return;}if(items.length<2)return;if(event.key==='ArrowLeft'){event.preventDefault();show(index-1);}else if(event.key==='ArrowRight'){event.preventDefault();show(index+1);}});
  // 닫으면 누른 단추로 초점을 돌려준다. 그사이 다시 그렸으면 같은 주소의 단추 가운데 보이고 누를 수 있는 것으로(숨은 칸 · 잠긴 서랍 제외, 구현 검수 A13).
  const reachable=el=>el.getClientRects().length>0&&!el.closest('[hidden],[inert]');
  // 넘기기 판 안의 단추면 그 장으로 판을 먼저 옮기고 탭 차례를 맞춘 뒤 초점을 준다 — 다시 그려 판이 첫 장으로 돌아갔어도 보이는 장과 초점이 같게(구현 검수 2회차 B3).
  box.addEventListener('close',()=>{media.querySelector('video')?.pause();view?.removeEventListener?.('resize',zoom);box.remove();doc.documentElement.classList.remove('has-lightbox');const back=opener.isConnected&&reachable(opener)?opener:[...doc.querySelectorAll('[data-lightbox]')].find(el=>el.dataset.lightboxSrc===from&&reachable(el));
    const track=back?.closest?.('[data-make-track]');if(track){const n=[...track.children].findIndex(slide=>slide.contains(back));if(n>=0){track.scrollLeft=n*track.clientWidth;for(const other of track.querySelectorAll('[data-lightbox],[data-journal-target]'))other.tabIndex=track.children[n].contains(other)?0:-1;}}
    back?.focus?.({preventScroll:true});},{once:true});
  box.sxCurrent=()=>items[index]?.src||'';box.sxSrcs=()=>items.map(item=>item.src);box.sxShut=shut;box.sxKey=lightboxSetKey(opener.closest('[data-lightbox-set]'));
  doc.body.append(box);doc.documentElement.classList.add('has-lightbox');show(index);
  if(native)box.showModal();else box.setAttribute('open','');
  box.querySelector('[data-lightbox-do="close"]')?.focus();
}
// 예시 클립처럼 주소에 구간(#t=시작,끝)이 붙은 클립은 그 구간만 되풀이한다(긴 예시 영상 하나에서 5초씩 — 새 파일을 더하지 않는다). loop: 끝에서 처음으로 돌아갈지.
function segmentLoop(video,loop=true){
  const m=/#t=([\d.]+),([\d.]+)$/.exec(video.getAttribute('src')||'');if(!m||video.dataset.segment)return;video.dataset.segment='1';
  const start=Number(m[1]),end=Number(m[2]);
  // 브라우저는 구간 끝에서 스스로 멈추기도 한다 — 그 멈춤(끝 바로 앞)도 같은 끝으로 본다. 숨은 칸의 클립은 다시 틀지 않는다.
  const back=()=>{video.currentTime=start;if(!(loop||video.loop)){video.pause();return;}if(video.paused&&!video.closest('[hidden]')&&!reduced())video.play?.().catch(()=>{});};
  video.addEventListener('timeupdate',()=>{if(video.currentTime>=end-0.08)back();});
  // 재생 막대로 구간 앞을 골라도 구간 시작으로 돌린다 — 긴 예시 영상의 다른 단계 장면이 섞이지 않게(구현 검수 1218h GB3).
  video.addEventListener('seeking',()=>{if(video.currentTime<start-0.05)video.currentTime=start;});
  video.addEventListener('pause',()=>{if(video.currentTime>=end-0.05)back();});
}
// 제작 띠 움직이기(mountRoom이 부른다): 고른 칸 바꾸기, 자료 넘기기, 고른 칸에서 지금 보이는 클립만 소리 없이 되풀이, 앞으로 넘어간 칸의 띠 채우기.
// 고른 칸은 실시간 다시 그리기에도 남는다(같은 방, 같은 지금 칸일 때 — makePicked). 앞으로 넘어갔는지는 이 기기에 방마다 마지막으로 본 칸 순번을 기억해 견준다.
let makePicked={key:'',step:''};
const MAKE_SEEN='synk-pulse-make-seen:';
// 움직임 줄이기로 멈춘 클립은 첫 장(밝은 장면)을 세워 둔다 — 한 영상에 한 번만, 구간 주소(#t=)는 브라우저가 이미 그 첫 장을 세운다.
const standStill=video=>{if(video.dataset.stillSet||/#t=/.test(video.getAttribute('src')||''))return;video.dataset.stillSet='1';holdPoster(video);};
// 무대 바탕의 소식 클립(roomStage newsStage): 첫 것만 소리 없이 되풀이하고, 나머지 · 움직임 줄이기 · 판에 덮인 동안은 멈춘다(멈춘 클립은 첫 장).
// 제작 중 방(mountMake)과 다른 단계의 방(mountRoom)이 같은 규칙을 쓴다(12-18 구현 검수 2회차 카본 B3).
const stageFilms=stage=>stage?[...stage.querySelectorAll(':scope>video[data-room-film],:scope>.sx-room-files>video[data-room-film]')]:[];
function playStageFilms(films,covered){
  films.forEach((video,i)=>{if(!covered&&i===0&&!reduced()){video.play?.().catch(()=>{});return;}video.pause?.();if(!covered)standStill(video);});
}
function mountMake(host){
  const band=host.querySelector('[data-make]');if(!band)return;
  const stage=host.querySelector('[data-make-stage]')||host.querySelector('[data-room-stage]'),now=Number(band.dataset.makeNow)||0,project=band.dataset.makeProject||'',key=`${project}|${band.dataset.makeKey||''}`,cells=[...band.querySelectorAll('[data-make-pick]')];
  // 띠 채우기: 이 기기에서 이 방의 앞 칸을 본 적이 있고 지금 칸이 더 뒤일 때만 지금 칸의 띠가 0에서 끝까지 찬다(움직임 줄이기면 CSS가 채운 채로 둔다). 처음 보는 방 · 되돌린 방은 채운 채로.
  try{const store=globalThis.localStorage;if(project&&store){const id=MAKE_SEEN+project,was=store.getItem(id);if(was!==null&&Number(was)<now)cells[now]?.classList.add('is-fresh');store.setItem(id,String(now));}}catch{}
  const panels=stage?[...stage.querySelectorAll(':scope>[data-make-panel]')]:[];
  const fitNow=()=>{if(stage)fitStage(stage,panels.find(panel=>!panel.hidden));};
  stage?.querySelectorAll('.sx-make-open').forEach(button=>fitShelf(button,fitNow));
  const at=track=>track.clientWidth?Math.round(track.scrollLeft/track.clientWidth):0;
  const sync=panel=>{
    const track=panel.querySelector('[data-make-track]');if(!track)return;
    const slides=[...track.children],i=Math.min(slides.length-1,Math.max(0,at(track)));
    const count=panel.querySelector('[data-make-count]');if(count)count.textContent=`${i+1} / ${slides.length}`;
    panel.querySelectorAll('[data-make-move]').forEach(button=>{button.disabled=button.dataset.makeMove==='-1'?i===0:i===slides.length-1;});
    // 지금 장의 단추(크게 보기 · 소식 보기)만 탭 순서에 둔다 — 다른 장의 「소식 보기」로 초점이 가면 엉뚱한 소식이 열린다(구현 검수 1218h GB1).
    slides.forEach((slide,n)=>{for(const el of slide.querySelectorAll('[data-lightbox],[data-journal-target]'))el.tabIndex=n===i?0:-1;const video=slide.querySelector('video[data-make-clip]');if(!video)return;if(n===i&&!panel.hidden&&!reduced())video.play?.().catch(()=>{});else{video.pause?.();if(n===i&&!panel.hidden)standStill(video);}});
  };
  // 판 아래 바탕(이 판 전 무대)의 클립: 판이 보이는 동안 멈추고, 판 없는 칸을 고르면 다시 튼다(움직임 줄이기면 멈춘 채).
  const fallFilms=stageFilms(stage);
  fallFilms.forEach(video=>segmentLoop(video));
  const select=id=>{
    if(!cells.some(cell=>cell.dataset.makePick===id))return;
    makePicked={key,step:id};
    for(const cell of cells)cell.setAttribute('aria-pressed',cell.dataset.makePick===id?'true':'false');
    band.querySelectorAll('[data-make-say]').forEach(line=>{line.hidden=line.dataset.makeSay!==id;});
    for(const panel of panels){
      const on=panel.dataset.makePanel===id;panel.hidden=!on;
      panel.querySelectorAll('video[data-make-clip]').forEach(video=>{if(on&&video.preload==='none')video.preload='metadata';if(!on)video.pause?.();});
      if(on){const track=panel.querySelector('[data-make-track]');if(track)track.scrollLeft=0;sync(panel);}
    }
    fitNow();
    const covered=panels.some(panel=>!panel.hidden);
    playStageFilms(fallFilms,covered);
  };
  band.addEventListener('click',event=>{const cell=event.target.closest('[data-make-pick]');if(cell)select(cell.dataset.makePick);});
  for(const panel of panels){
    const track=panel.querySelector('[data-make-track]');if(!track)continue;
    let frame=0;track.addEventListener('scroll',()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>sync(panel));},{passive:true});
    const move=(dir,focus=false)=>{const slides=[...track.children],i=Math.min(slides.length-1,Math.max(0,at(track)+dir));track.scrollTo({left:i*track.clientWidth,behavior:reduced()?'auto':'smooth'});
      // 키보드로 넘기면 초점도 그 자료의 단추로 옮긴다 — 화면만 넘어가고 Enter가 앞 자료를 여는 일이 없게.
      if(focus){const open=slides[i]?.querySelector('[data-lightbox]');if(open){for(const other of track.querySelectorAll('[data-lightbox],[data-journal-target]'))other.tabIndex=slides[i].contains(other)?0:-1;open.focus({preventScroll:true});}}};
    panel.addEventListener('click',event=>{const button=event.target.closest('[data-make-move]');if(button&&!button.disabled)move(Number(button.dataset.makeMove));});
    track.addEventListener('keydown',event=>{if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();move(event.key==='ArrowLeft'?-1:1,true);}});
  }
  stage?.querySelectorAll('video[data-make-clip]').forEach(video=>segmentLoop(video));
  select(makePicked.key===key&&cells.some(cell=>cell.dataset.makePick===makePicked.step)?makePicked.step:cells[now]?.dataset.makePick||'');
}
// ── 방향 고르기(영상 전 확인 1/3) ──
// 2판 ②(11-27, 설계 docs/디자인/PULSE고객앱_다시짓기_20261124/방_설계.md 「② 방향 고르기」, 시안 A.html #pick): 방 틀(data-room-a) 그대로 왼쪽 판과 오른쪽 무대.
// 하늘 한 벌(2026-12-04): 왼쪽은 차례 · 제목 · 이끄는 글과 큰 그림, 오른쪽 유리 판은 담당자 한 줄 · 안 카드 · 고를 것(모델 · 옷 · 머리 · 한마디) · 값 줄, 판 아래에 주 단추와 「둘 다 아니에요」.
// 왼쪽 큰 그림이 곧 모델 고르기(후보 넷의 복도 — 누르면 그 사람). 흐름 · 옷 · 머리 · 한마디 · 자세히는 유리 판을 덮는 판(휴대폰은 아래 시트).
// 「추천대로 맡기기」는 화면에 보이는 처음 값을 그대로 보낸다. 한 칸이라도 바꾸면 「이대로 정하기」. 보내는 양식 · 숨은 칸 · answer_direction은 그대로다.
// 화면 상태(보는 안 · 모델 · 옷 · 머리 · 덧붙인 말 · 열린 판 · 「둘 다 아니에요」)는 부른 쪽의 ui(app.mjs s.directionUi)에 두어 실시간 다시 그리기에도 남는다.
// 조사 도우미(한국어 문장에만 — 다른 언어 사전은 그 자리표를 쓰지 않는다).
const withRo=name=>{const said=String(name).trim().replace(/[^0-9A-Za-z가-힣]+$/,''),last=said.slice(-1),code=last.charCodeAt(0);const batchim=code>=0xAC00&&code<=0xD7A3?(code-0xAC00)%28:/[0-9]/.test(last)?('013678'.includes(last)?1:0):/(?:[mn]|ng)$/i.test(said)?1:0;return batchim&&batchim!==8?'으로':'로';}; // i18n-skip
// 값 · 받으실 날 · 수정(방향 화면과 고른 방향 칸이 같이 쓴다).
// 크몽 결제를 확인한 의뢰(12-07): 값 칸 대신 「결제 · 크몽 결제 확인됨」 — 크몽에서 낸 값과 다른 금액이 보여 직거래로 오해하지 않게.
const termsOf=d=>`<dl class="sx-dp-kv${d.undated?' is-undated':''}"><div><dt class="sx-small">${esc(d.kmong?t('결제'):t('값'))}</dt><dd class="sx-serif">${esc(d.kmong?t('크몽 결제 확인됨'):d.price)}</dd></div><div><dt class="sx-small">${esc(t('받으실 날'))}</dt><dd class="sx-serif">${esc(d.due)}</dd></div><div><dt class="sx-small">${esc(t('수정'))}</dt><dd class="sx-serif">${esc(t('{count}회',{count:d.revisions},'revisions'))}</dd></div></dl>${d.seatNote?`<p class="sx-small sx-dp-seat">${esc(t('제작 자리가 차 있어 결제 안내는 자리가 나는 대로 드려요.'))}</p>`:''}`;
const PLAY_MARK='<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 0.5 9.5 5 2 9.5z"/></svg>',STOP_MARK='<svg viewBox="0 0 10 10" aria-hidden="true"><rect x="1" y="1" width="8" height="8"/></svg>';
// 아이콘 줄의 그림(가는 선 하나씩 — 꾸밈. 이름은 그림 옆 글이 말한다).
const DP_ICON={
  outfit:'<svg class="sx-head-glyph" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M8.4 5.4a1.6 1.6 0 1 1 2.4 1.4c-.5.3-.8.7-.8 1.2v.6 M10 8.6 3 14h14z"/></svg>',
  hair:'<svg class="sx-head-glyph" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M5 16V9.5a5 5 0 0 1 10 0V16 M7.2 9.8c2-.4 4-1.7 5-3.6"/></svg>',
  note:'<svg class="sx-head-glyph" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M4 16l1-3.6 8.2-8.2 2.6 2.6-8.2 8.2z M11.6 5.8l2.6 2.6"/></svg>',
};
// 처음 값(설계 「처음 값」): 보는 안은 고른 안 → 추천 안 → 첫 안, 모델은 서버에 남은 고름(directionModel startModel) → 제안 모델,
// 옷 · 머리는 같은 모델로 앞서 고른 값(d.look), 덧붙인 말은 고른 상태의 그 말.
// 모델이 필요한 방향인데 제안 모델이 지워져(d.model===null) 서버에 남은 고름도 없으면 후보 복도의 첫 모델을 처음 값으로 세운다 —
// 「이대로 정하기」가 지금 고를 수 있는 모델을 함께 보내 서버가 막지 않게(GC3). 사람 없는 방향(noModel)은 그대로 비운다.
const dpFallback=d=>d.noModel||d.model||d.startModel?'':dpCandidates(d)[0]||'';
const dpStart=d=>({focus:(d.chosen&&d.options.find(o=>o.id===d.chosen.id)||d.options.find(o=>o.recommended)||d.options[0]).id,model:d.startModel||d.model?.id||dpFallback(d),outfit:d.look?.outfit||'',hair:d.look?.hair||'',note:d.status==='chosen'&&d.note?d.note:''});
// 앞서 고른 적이 있는가(고른 방향 · 서버에 남은 다른 모델 · 같은 모델의 옷 · 머리 · 덧붙인 말) — 있으면 처음부터 「이대로 정하기」.
const dpBefore=d=>!!d.chosen||!!(d.startModel&&d.startModel!==d.model?.id)||!!(d.look?.outfit||d.look?.hair)||!!(d.status==='chosen'&&d.note);
// ui.modelId는 제안 모델이면 ''(지금 숨은 칸 약속 — 서버가 제안 모델로 정한다), 다른 모델이면 그 id.
const dpModelId=(d,ui)=>ui.modelId||d.model?.id||dpFallback(d);
// 제안 모델이 지워져 고를 수 없는 방향(모델이 필요한데 d.model이 없다) — 담당자 추천처럼 읽히지 않게 따로 말한다(F1).
const dpUnavailable=d=>!d.noModel&&!d.model;
// 무대 아래 힌트: 제안 모델이 지워졌으면 먼저 세운 대체 모델인지 손님이 고른 모델인지 말한다.
const dpHint=(d,ui)=>dpUnavailable(d)?(dpModelId(d,ui)===dpFallback(d)?t('제안 모델 대신 먼저 세워 둔 모델이에요. 띠를 누르면 다른 모델로 바뀌어요.'):t('이 모델로 바꿔 장면 이미지에서 보여 드려요.'))
  :dpModelId(d,ui)!==(d.model?.id||'')?t('이 모델로 바꿔 장면 이미지에서 보여 드려요.'):t('띠를 누르면 그 사람으로 바뀌어요');
const focusOf=(d,ui)=>d.options.find(o=>o.id===ui.focus)||d.options[0];
// ui를 처음 값으로 채운다(한 번만 — 다시 그릴 때는 손님이 바꾼 값이 남는다).
function seedDirection(d,ui){
  if(ui.seeded)return;
  const start=dpStart(d);
  ui.seeded=true;
  if(!d.options.some(o=>o.id===ui.focus))ui.focus=start.focus;
  if(ui.modelId===undefined)ui.modelId=start.model&&start.model!==d.model?.id?start.model:'';
  if(ui.outfit===undefined)ui.outfit=start.outfit;if(ui.hair===undefined)ui.hair=start.hair;
  if(typeof ui.note!=='string')ui.note=start.note;
  if(ui.view!=='neither')ui.view='choose';
  ui.sheet=ui.sheet||'';
  // 추천 표시가 없는 제안(2회차에 흔함)은 방향 판을 먼저 연다 — 첫 안을 추천처럼 내세우지 않는다. 저절로 연 판은 뒤로 가기 기록을 넣지 않는다.
  if(!wayReady(d)&&!d.options.some(o=>o.recommended)&&!d.chosen&&!ui.sheet)ui.sheet='dir';
}
function dpChanged(d,ui){
  const start=dpStart(d);
  return ui.focus!==start.focus||!d.options.some(o=>o.recommended)&&!!ui.picked||dpModelId(d,ui)!==start.model||!!d.looks&&(ui.outfit!==start.outfit||ui.hair!==start.hair)||String(ui.note||'').trim()!==start.note.trim();
}
// 제목 · 이끄는 글 · 주 단추(설계 「주 단추」 표): 처음 고름 · 추천 있음 · 바꾼 것 없음이면 「추천대로 맡기기」, 그 밖은 「이대로 정하기」 + 방향 이름.
function dpCopy(d,ui){
  const o=focusOf(d,ui),m=d.noModel?null:modelCard(dpModelId(d,ui)),rec=d.options.some(item=>item.recommended),before=dpBefore(d),changed=dpChanged(d,ui),unavailable=dpUnavailable(d),ask=rec&&!before&&!changed&&!unavailable;
  const name=m?nameOf(m.name):'',vars={name,josa:name?josa(name):'',dir:o.name,ro:withRo(o.name)};
  const title=ask?t('추천대로 맡기시겠어요?'):before||changed?t('고르신 대로 정할까요?'):unavailable?t('모델과 방향을 함께 골라 주세요'):d.options.length>2?t('안 가운데 골라 주세요'):t('두 안 가운데 골라 주세요');
  // 제안 모델이 지워진 방향(F1): 추천대로 맡기기를 내지 않고, 먼저 세운 대체 모델을 밝힌다.
  const lede=unavailable&&!before&&!changed?(name?t('제안드렸던 모델은 지금 고를 수 없어 {name} 모델을 먼저 세워 두었어요. 띠를 눌러 다른 모델로 바꿀 수 있어요.',{name}):t('안마다 그림과 흐름을 보고 하나를 골라 주세요.'))
    :ask?(name?t('{name}{josa} 나오는 「{dir}」{ro} 추천드려요. 바꾸고 싶은 것만 눌러 고르세요.',vars):t('「{dir}」{ro} 추천드려요. 바꾸고 싶은 것만 눌러 고르세요.',vars))
    :before||changed?(name?t('{name}{josa} 나오는 「{dir}」{ro} 정해요. 다른 것도 눌러서 바꿀 수 있어요.',vars):t('「{dir}」{ro} 정해요. 다른 것도 눌러서 바꿀 수 있어요.',vars))
    :t('안마다 그림과 흐름을 보고 하나를 골라 주세요.');
  return {title,lede,go:ask?t('추천대로 맡기기'):t('이대로 정하기'),goName:ask?'':t('「{name}」',{name:o.name})};
}
// 무대 후보: 서버 고름 → 제안 모델 → 같은 결의 모델, 넷까지. 서버 고름은 후보 넷 밖이어도 맨 앞에 선다.
const dpCandidates=d=>[...new Set([d.startModel,d.model?.id,...(MODEL_PICKS[d.kind]||[])].filter(id=>id&&modelCard(id)))].slice(0,4);
const worksById=()=>Object.fromEntries(FINISHED_FILMS.map(film=>[film.id,film]));
const workOf=o=>{const film=o?.workId?worksById()[o.workId]:null;return film?{src:film.excerpt?.src||film.full?.src||'',poster:film.poster||'',title:filmTitle(film),note:filmNote(film)}:null;};
// 「미리 움직여 보기」(그 안의 첫 판 · 소리 있음)와 「비슷한 작품 보기」 — 방향 판의 카드와 모델 없는 의뢰의 무대 아래에 둔다.
const dpFilmButtons=o=>`${o.film?`<button type="button" class="sx-dp-taste" data-dp-film="taste" data-dp-for="${esc(o.id)}" aria-pressed="false"><span class="sx-dp-taste-mark">${PLAY_MARK}</span><span><b data-dp-taste-label>${esc(t('미리 움직여 보기'))}</b><span class="sx-small">${esc(t('{note}, 소리 있음',{note:o.filmNote||t('이 방향의 첫 판')}))}</span></span></button>`:''}${workOf(o)?`<button type="button" class="sx-quiet sx-dp-work" data-dp-film="work" data-dp-for="${esc(o.id)}" aria-pressed="false">${esc(t('비슷한 작품 보기'))}</button>`:''}`;
// 안 카드: 그림 · 이름 · 한 문장. 누르면 그 안으로 보고 큰 그림 · 제목 · 주 단추가 따라 바뀐다(보내지 않는다). 흐름과 까닭 · 견본은 「흐름 자세히 보기」가 여는 방향 판에 있다.
function dpOptions(d,ui){
  return `<div class="sx-dp-opts" role="group" aria-label="${esc(t('방향 고르기'))}" data-room-in data-dp-opts>${d.options.map(o=>{const on=o.id===ui.focus;return `<button type="button" class="sx-dp-opt${on?' is-on':''}" aria-pressed="${on?'true':'false'}" data-dp-pick="${esc(o.id)}">${o.src?`<img src="${esc(o.src)}" alt="" decoding="async">`:''}<span class="sx-dp-opt-t"><b>${esc(o.name)}</b>${o.recommended?`<em>${esc(t('추천'))}</em>`:''}<span>${prose(o.sentence)}</span></span></button>`;}).join('')}<button type="button" class="sx-link sx-dp-opts-more" data-dp-fold="dir" aria-controls="dp-sheet-dir" aria-expanded="${ui.sheet==='dir'?'true':'false'}">${esc(t('흐름 자세히 보기'))}</button></div>`;
}
// 고를 것 줄(방향은 위의 안 카드가 맡는다): 누르면 그 판이 열리고, 모델 칸은 왼쪽 복도로 간다. 바꾼 칸은 흰 테두리가 선다.
function dpFolds(d,ui){
  const start=dpStart(d),id=dpModelId(d,ui),m=d.noModel?null:modelCard(id),looks=d.looks&&!!modelLooks(lookModel(d,ui)),now=looks?lookOf(lookModel(d,ui),ui):null;
  const chip=(key,ico,label,value,set,extra='')=>`<button type="button" class="sx-fold${set?' is-set':''}" data-dp-fold="${key}"${extra}><span class="sx-fold-ico">${ico}</span><span class="sx-fold-t"><small>${esc(label)}</small><span title="${esc(value)}">${esc(value)}</span></span></button>`;
  const sheet=key=>` aria-controls="dp-sheet-${key}" aria-expanded="${ui.sheet===key?'true':'false'}"`;
  const out=[];
  if(m)out.push(chip('model',`<img src="${esc(m.image)}" alt="" loading="lazy" decoding="async">`,t('모델'),nameOf(m.name),id!==start.model,' aria-controls="dp-hall"'));
  else if(d.persona)out.push(`<span class="sx-fold is-status is-done"><span class="sx-fold-ico">${d.persona.image?`<img src="${esc(d.persona.image)}" alt="" loading="lazy" decoding="async">`:FOLD_ICON.look}</span><span class="sx-fold-t"><small>${esc(t('인물'))}</small><span>${esc(d.persona.name)}</span></span></span>`);
  if(now){
    const pic=(key,label,icon)=>{const src=key==='outfit'?now.outfitSrc:'';return chip(key,src?`<img src="${esc(src)}" alt="" loading="lazy" decoding="async">`:icon,label,now[key+'Label']?t(now[key+'Label']):t('맡김'),now[key]!==(id===start.model?start[key]:''),sheet(key));};
    out.push(pic('outfit',t('옷'),DP_ICON.outfit),pic('hair',t('머리'),DP_ICON.hair));
  }
  const said=String(ui.note||'').trim();
  out.push(chip('note',DP_ICON.note,t('한마디'),said||t('덧붙이기'),said!==start.note.trim(),sheet('note')));
  return `<div class="sx-folds sx-dp-folds" role="group" aria-label="${esc(t('고를 것'))}" data-room-in data-dp-folds>${out.join('')}</div>`;
}
// 무대: 모델이 있는 의뢰는 후보 복도(1판 복도와 같은 띠 — 저절로 넘기지 않고 고른 사람이 가운데에서 걷는다), 모델 없는 의뢰는 보는 방향의 그림,
// 맞춤 인물 · 전용 인물은 그 인물 그림 한 장(기준 얼굴이 아직 없으면 보는 방향의 그림).
// 복도의 열쇠: 제안이 바뀌면(안의 id가 새로 온다) 앞서 고른 사람이 가운데에 남지 않게 새 복도를 세운다.
const dpHallKey=(d,ids)=>`dp:${ids.join(',')}:${d.options.map(o=>o.id).join(',')}`;
const ZOOM_MARK='<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M11.5 4H16v4.5 M16 4l-5 5 M8.5 16H4v-4.5 M4 16l5-5"/></svg>';
const zoomButton=o=>`<button type="button" class="sx-dp-zoom" data-dp-zoom="${esc(o.id)}" aria-label="${esc(t('{name} 크게 보기',{name:o.name}))}" aria-haspopup="dialog"${o.src?'':' hidden'}><span aria-hidden="true">${ZOOM_MARK}</span></button>`;
function dpStage(d,ui,ids){
  if(ids.length)return `<div class="sx-dp-hall" id="dp-hall">${hallView(hallModels(ids),{start:dpModelId(d,ui),key:dpHallKey(d,ids),hold:false,label:t('모델 고르기')})}</div><p class="sx-small sx-room-hint" data-dp-hint>${esc(dpHint(d,ui))}</p>`;
  if(d.persona?.image)return `<img class="sx-q-fill" src="${esc(d.persona.image)}" data-cap alt="" decoding="async"><p class="sx-small sx-room-cap">${esc(d.persona.name)}</p>`;
  const o=focusOf(d,ui);
  return `<div class="sx-dp-still" data-dp-frame="${esc(o.id)}" data-dp-stage-frame>${o.src?`<img class="sx-q-fill" src="${esc(o.src)}" data-cap alt="" decoding="async" data-dp-still>`:'<img class="sx-q-fill" data-cap alt="" decoding="async" data-dp-still hidden>'}${zoomButton(o)}<p class="sx-small sx-room-cap" data-dp-still-name><span class="sx-no">${esc(o.no)}</span> ${esc(o.name)}</p></div><div class="sx-dp-stage-acts" data-dp-stage-acts>${dpFilmButtons(o)}</div>`;
}
// 방향 판의 카드: 그림 · 이름 · 문장 · 흐름 · 왜 · 견본 · 「추천」 또는 「다른 안」(추천이 없는 제안은 번호만). 「이 안으로」를 누르면 그 안으로 보고 판이 닫힌다.
function dpCard(d,o,ui){
  const on=o.id===ui.focus,rec=d.options.some(item=>item.recommended);
  return `<article class="sx-dp-card${on?' is-on':''}" data-dp-card="${esc(o.id)}"><div class="sx-dp-card-pic" data-dp-frame="${esc(o.id)}"${d.ratio==='16:9'?' data-dp-wide':''}>${o.src?`<img src="${esc(o.src)}" alt="" loading="lazy" decoding="async">`:''}${zoomButton(o)}</div><div class="sx-dp-card-body"><p class="sx-small sx-dp-card-tag"><span class="sx-no">${esc(o.no)}</span>${rec?` ${esc(o.recommended?t('추천'):t('다른 안'))}`:''}</p><h3 class="sx-serif">${esc(o.name)}</h3><p class="sx-body">${prose(o.sentence)}</p><ol class="sx-dp-flow">${o.flow.map(line=>`<li><span class="sx-no">${esc(line.at)}</span><span class="sx-small">${prose(line.text)}</span></li>`).join('')}</ol>${o.why?`<p class="sx-small sx-dp-why">${prose(o.why)}</p>`:''}<div class="sx-dp-card-acts">${dpFilmButtons(o)}</div><button type="button" class="sx-go${on?' is-solid':''} sx-dp-card-go" data-dp-pick="${esc(o.id)}" aria-pressed="${on?'true':'false'}">${dpPickLabel(on)}</button></div></article>`;
}
const dpPickLabel=on=>`<span>${esc(on?t('이 안을 보고 있어요'):t('이 안으로'))}</span>${on?'':arrow}`;
// 옷 · 머리 판: 「담당자에게 맡기기」(추천, 결정 11-10) + 그 모델의 세 가지. 누르면 고르고 판이 닫힌다.
function dpLookPicks(d,ui,key,note=true){
  const id=lookModel(d,ui),looks=modelLooks(id);if(!looks)return '';
  const now=lookOf(id,ui),items=key==='outfit'?outfitChoices(id,now.outfit):looks.hairs,keep=!now[key];
  const cell=item=>{const on=now[key]===item.id,name=t(item.label);return `<button type="button" class="sx-dp-pic${on?' is-on':''}" aria-pressed="${on?'true':'false'}" title="${esc(name)}" data-dp-look-pick="${key}" data-value="${esc(item.id)}"><img src="${esc(item.src)}" alt="" loading="lazy" decoding="async"><span class="sx-small">${esc(name)}</span></button>`;};
  return `<div class="sx-dp-picks" role="group" aria-label="${esc(key==='outfit'?t('옷'):t('머리'))}" data-model="${esc(id)}"><button type="button" class="sx-dp-keep${keep?' is-on':''}" aria-pressed="${keep?'true':'false'}" data-dp-look-pick="${key}" data-value=""><b>${esc(t('담당자에게 맡기기'))}</b><span class="sx-small">${esc(t('추천'))}, ${esc(t('방향에 맞춰 골라 드려요'))}</span></button>${items.map(cell).join('')}</div>${note?`<p class="sx-small sx-dp-look-note">${esc(t('고른 옷과 머리는 장면 이미지에서 이 사진 그대로 맞춰요.'))}</p>`:''}`;
}
// 포함 안내 여덟 칸(메일이 켜져 있으면 알림 칸 하나 더).
const dpMore=(p,d)=>`<dl class="sx-dp-more sx-small"><div><dt>${esc(t('만드는 법'))}</dt><dd>${esc(t('사람과 목소리는 모두 AI로 만들어요. 제품, 로고, 글자는 보내 주신 파일을 그대로 얹어요. 지금 그림은 방향을 보여 드리는 첫 그림이에요'))}</dd></div>${d.gets?`<div><dt>${esc(t('받으시는 것'))}</dt><dd>${prose(t(d.gets))}</dd></div>`:''}<div><dt>${esc(t('쓸 수 있는 곳'))}</dt><dd>${prose(t('온라인 광고, SNS, 자사몰, 상세페이지(음악, 목소리 포함). TV, 옥외, 극장, 인쇄는 따로 여쭤 주세요'))}</dd></div><div><dt>${esc(t('받으실 날'))}</dt><dd>${esc(d.kmong?t('주문 결제와 필수 자료 확인이 모두 끝난 날부터 세요. 주말과 공휴일을 포함한 날이고, 확인이 늦어지면 그만큼 함께 미뤄요'):t('결제한 날부터 세요. 주말과 공휴일을 포함한 날이고, 확인이 늦어지면 그만큼 함께 미뤄요'))}</dd></div><div><dt>${esc(t('수정'))}</dt><dd>${esc(d.photo?t('사진이 나온 뒤 {count}번. 글 콘티와 장면 이미지의 의견은 횟수에 세지 않아요',{count:d.revisions}):t('영상이 나온 뒤 {count}번. 글 콘티와 장면 이미지의 의견은 횟수에 세지 않아요',{count:d.revisions}))}</dd></div><div><dt>${esc(t('수정 경계'))}</dt><dd>${esc(t(REVISION_BOUNDARY))}</dd></div><div><dt>${esc(t('모델'))}</dt><dd>${esc(t(MODEL_USE))}</dd></div><div><dt>${esc(t('답변'))}</dt><dd>${esc(t(RESPONSE_TIME))}</dd></div><div><dt>${esc(t('결제'))}</dt><dd>${esc(d.kmong?t('크몽에서 결제를 마치셨어요. 이 방에서 따로 결제하실 일은 없어요'):d.paid?t('결제를 마치셨어요. 이 방에서 따로 결제하실 일은 없어요'):t('글 콘티를 보신 뒤, 장면 이미지 전에 해요. 담당자가 정해 드린 값과 기간, 수정 횟수 그대로 결제 안내를 이 방에 적어 드려요. 글 콘티까지는 값을 받지 않아요'))}</dd></div><div><dt>${esc(t('취소와 환불'))}</dt><dd>${esc(t('결제 뒤 장면 이미지를 확정하시기 전에 그만두시면 전액 돌려드려요. 제작을 시작한 뒤에는 맞춤 제작이라 수정 횟수 안에서 고쳐 드려요'))}</dd></div><div><dt>${esc(t('작품 소개'))}</dt><dd>${esc(t('완성한 광고는 공개하신 뒤에 SYNK PULSE 작품으로 소개할 수 있어요. 원하지 않으시면 담당자에게 알려 주세요'))}</dd></div>${p.mail?`<div><dt>${esc(t('알림'))}</dt><dd>${prose(t('글 콘티가 오면 메일({mail})로도 알려 드려요',{mail:p.mail}))}</dd></div>`:''}</dl>`;
// 판 다섯(방향 · 옷 · 머리 · 한마디 · 자세히). 넓은 화면은 무대 오른쪽을 덮는 판(모달 아님), 휴대폰은 아래에서 올라오는 시트(mountDirection이 대화상자로 바꾼다).
const dpBox=(ui,key,title,body)=>`<section class="sx-dp-panel is-${key}" id="dp-sheet-${key}" data-dp-sheet="${key}" aria-labelledby="dp-sheet-${key}-title"${ui.sheet===key?'':' hidden'}><header class="sx-dp-panel-head"><h2 class="sx-serif" id="dp-sheet-${key}-title" tabindex="-1">${esc(title)}</h2><button type="button" class="sx-quiet" data-dp-close>${esc(t('닫기'))}</button></header><div class="sx-dp-panel-body" data-dp-sheet-body>${body}</div></section>`;
const dpNoteBox=ui=>`<label class="sx-field sx-dp-note"><span class="sx-small">${esc(t('담당자에게 덧붙일 말이 있으면 적어 주세요. 200자까지예요.'))}</span><textarea name="note" form="dp-pick" rows="3" maxlength="200" placeholder="${esc(t('예) 「쌉쌀」은 빼 주세요'))}" data-dp-note>${esc(ui.note||'')}</textarea></label><p class="sx-dp-foot"><button type="button" class="sx-go" data-dp-close><span>${esc(t('적기'))}</span>${arrow}</button></p>`;
function dpSheets(p,d,ui){
  const box=(key,title,body)=>dpBox(ui,key,title,body);
  const view=ui.view==='neither'?'neither':'choose',several=d.options.length>2;
  const dir=`<div class="sx-dp-cards" data-dp-cards${view==='choose'?'':' hidden'}>${d.options.map(o=>dpCard(d,o,ui)).join('')}<p class="sx-dp-foot"><button type="button" class="sx-quiet" data-dp-do="neither">${esc(several?t('모두 아니에요'):t('둘 다 아니에요'))}</button></p></div>
    <form class="sx-dp-neither" data-form="direction-neither"${view==='neither'?'':' hidden'}><h3 class="sx-serif sx-dp-title" tabindex="-1">${esc(t('어떤 점이 아쉬웠나요?'))}</h3><label class="sx-field sx-dp-why-say"><span class="sx-small">${esc(d.last?t('한 줄이면 돼요. 담당자가 직접 연락드려 함께 정해요.'):t('한 줄이면 돼요. 같은 값으로 한 번 더 제안해 드려요.'))}</span><textarea name="note" rows="3" maxlength="300" required placeholder="${esc(t('예) 더 고급스러웠으면 좋겠어요'))}"></textarea></label><button type="submit" class="sx-go is-solid sx-dp-go" data-mutate><span>${esc(d.last?t('담당자와 이야기하기'):t('다시 제안받기'))}</span>${arrow}</button><p class="sx-dp-foot"><button type="button" class="sx-quiet" data-dp-do="back">${esc(t('돌아가기'))}</button></p></form>`;
  return `<div class="sx-dp-scrim" data-dp-close hidden></div>${box('dir',several?t('방향 {count}안',{count:d.options.length}):t('방향 두 안'),dir)}${d.looks?box('outfit',t('옷'),dpLookPicks(d,ui,'outfit'))+box('hair',t('머리'),dpLookPicks(d,ui,'hair')):''}${box('note',t('한마디'),dpNoteBox(ui))}${box('more',t('자세히'),dpMore(p,d))}`;
}
// 「이 방향으로 갈게요」 양식의 숨은 칸: 줄을 그릴 때만 두고, 그때는 빈 값(맡김)이라도 늘 보낸다(서버 규칙 — 칸이 없으면 건드리지 않음).
const lookFields=(d,ui)=>{if(!d.looks)return '';const now=lookOf(lookModel(d,ui),ui);return `<input type="hidden" name="outfit" value="${esc(now.outfit)}"><input type="hidden" name="hair" value="${esc(now.hair)}">`;};
// ── 방향 견주기(2026-12-25, 설계 손끝과선물_설계_20261224.md 7절) ──
// 안이 둘 이상이고 그림이 모두 있으면 문 안에서 겹쳐 밀며 견준다(way-wipe.mjs). 첫 화면에 남는 것은 큰 그림 하나, 방향 단추, 할 일 둘, 값과 날이다.
// 모델 · 옷 · 머리, 한마디, 자세한 비교는 누르면 판으로 선다. 보내는 양식 · 숨은 칸 · answer_direction은 옛 틀과 같다. 그림이 빠졌거나 제안 모델이 지워진 제안은 옛 틀로 그린다.
const wayReady=d=>d.options.length>1&&d.options.every(o=>o.src)&&!dpUnavailable(d);
const wayTitle=d=>d.round>1?t('새 방향이 도착했어요'):d.options.length>2?t('세 가지 방향이 도착했어요'):t('두 가지 방향이 도착했어요');
// 단추에 이름을 넣는 것은 가장 좁은 휴대폰에서도 한 줄에 서는 길이까지다.
const wayGo=o=>wideOf(o.name)>8?t('이 방향으로 할게요'):t('{name}{ro} 할게요',{name:o.name,ro:withRo(o.name)});
// 모델 알약: 지금 모델의 얼굴과 「모델 바꾸기」. 다른 사람이나 옷 · 머리를 고르면 그 이름이 선다. 전용 인물은 얼굴과 이름만.
function wayModel(d,ui){
  const start=dpStart(d),id=dpModelId(d,ui),m=d.noModel?null:modelCard(id),face=src=>src?`<img src="${esc(src)}" alt="" decoding="async">`:'';
  if(!m)return d.persona?`<span class="sx-way-model is-fixed" data-way-model>${face(d.persona.image)}<span>${esc(d.persona.name)}</span></span>`:'';
  const set=id!==start.model||!!d.looks&&(ui.outfit!==start.outfit||ui.hair!==start.hair);
  return `<button type="button" class="sx-way-model${set?' is-set':''}" data-way-model data-dp-fold="model" aria-controls="dp-sheet-model" aria-expanded="${ui.sheet==='model'?'true':'false'}">${face(m.image)}<span>${esc(set?nameOf(m.name):t('모델 바꾸기'))}</span></button>`;
}
const wayLooks=(d,ui)=>{const parts=d.looks?['outfit','hair'].map(key=>{const picks=dpLookPicks(d,ui,key,false);return picks?`<section class="sx-way-look is-${key}"><h3>${esc(key==='outfit'?t('옷'):t('머리'))}</h3>${picks}</section>`:'';}).join(''):'';return parts?`${parts}<p class="sx-small sx-dp-look-note">${esc(t('고른 옷과 머리는 장면 이미지에서 이 사진 그대로 맞춰요.'))}</p>`:'';};
// 아쉬운 점: 눌러 고르면 글 칸에 그대로 적힌다(보내는 것은 글 하나다).
const wayWishes=d=>[t('더 밝게'),t('더 차분하게'),t('제품이 더 크게'),...(d.noModel?[]:[t('모델 없이')])];
const wayNoteName=ui=>String(ui.note||'').trim()?t('적은 말 고치기'):t('한마디 덧붙이기');
// 바꿔 고를 수 있다는 말은 제 줄에 선다. 이어 쓰면 앞말이 「보신 뒤에 / 해요」로 갈라진다.
const wayPromise=d=>`${esc(d.kmong?t('어느 방향이든 값은 같아요. 크몽에서 먼저 결제하셔서, 글 콘티를 확인하시면 바로 장면 이미지를 만들어요.'):d.paid?t('어느 방향이든 값은 같아요.'):t('어느 방향이든 값은 같아요. 결제는 글 콘티를 보신 뒤에 해요.'))} <span>${esc(t('글 콘티를 받으시기 전까지는 바꿔 고를 수 있어요.'))}</span>`;
function waySheets(p,d,ui,ids){
  const several=d.options.length>2;
  const neither=`<form class="sx-way-neither" data-form="direction-neither"><p class="sx-small">${esc(d.last?t('한 줄이면 돼요. 담당자가 직접 연락드려 함께 정해요.'):t('한 줄이면 돼요. 같은 값으로 한 번 더 제안해 드려요.'))}</p><div class="sx-way-wishes" role="group" aria-label="${esc(t('아쉬운 점 고르기'))}">${wayWishes(d).map(word=>`<button type="button" data-way-wish="${esc(word)}" aria-pressed="false">${esc(word)}</button>`).join('')}</div><label class="sx-field"><span class="sr">${esc(t('직접 적기'))}</span><textarea name="note" rows="3" maxlength="300" required placeholder="${esc(t('예) 더 고급스러웠으면 좋겠어요'))}" data-way-say></textarea></label><button type="submit" class="sx-go is-solid" data-mutate><span>${esc(d.last?t('담당자와 이야기하기'):t('다시 제안받기'))}</span></button></form>`;
  const model=ids.length?`<div class="sx-way-hall"><div class="sx-dp-hall" id="dp-hall">${hallView(hallModels(ids),{start:dpModelId(d,ui),key:dpHallKey(d,ids),hold:false,label:t('모델 고르기')})}</div></div><p class="sx-small sx-way-hall-say" data-dp-hint>${esc(dpHint(d,ui))}</p><div data-way-looks>${wayLooks(d,ui)}</div><p class="sx-way-done"><button type="button" class="sx-go is-solid" data-dp-close><span>${esc(t('이렇게 할게요'))}</span></button></p>`:'';
  const cards=`${d.lead?`<p class="sx-way-say">${prose(d.lead)}</p>`:''}<div class="sx-dp-cards" data-dp-cards>${d.options.map(o=>dpCard(d,o,ui)).join('')}</div>`;
  return `<div class="sx-way-sheets"><div class="sx-dp-scrim" data-dp-close hidden></div>${dpBox(ui,'dir',several?t('방향 {count}안',{count:d.options.length}):t('방향 두 안'),cards)}${dpBox(ui,'neither',t('어떤 점이 아쉬웠나요?'),neither)}${model?dpBox(ui,'model',t('모델 바꾸기'),model):''}${dpBox(ui,'note',t('한마디'),dpNoteBox(ui))}${dpBox(ui,'more',t('자세히'),dpMore(p,d))}</div>`;
}
function wayView(p,d,{top,ui,journal,bar}){
  const o=focusOf(d,ui),ids=d.noModel?[]:dpCandidates(d),felt=!!ui.felt||!!doorSeen(p.projectId||'').way;
  const link=(key,name)=>`<button type="button" class="sx-quiet" data-dp-fold="${key}" aria-controls="dp-sheet-${key}" aria-expanded="${ui.sheet===key?'true':'false'}">${esc(name)}</button>`;
  return `<div class="sx-room is-direction" data-state="direction" data-room-a data-dp data-way data-ratio="${esc(d.ratio||'9:16')}"${ui.sheet?` data-sheet="${esc(ui.sheet)}"`:''}${felt?' data-felt':''}>
    ${bar?exampleHead(p,{tab:'pick'}):''}
    <section class="sx-room-a" data-stage="door">
      <div class="sx-room-intro">
        ${top}
        <p class="sx-kicker sx-turn"><i class="is-you" aria-hidden="true"></i>${esc(t('내 차례'))}<span>${esc(t('방향과 모델 확인'))} <b class="sx-no">1/3</b></span>${d.round>1?`<span>${esc(t('다시 보내 드린 안'))}</span>`:''}</p>
        <h1 class="sx-display" data-room-title data-dp-title>${esc(wayTitle(d))}</h1>
      </div>
      <div class="sx-way-info" data-room-in>
        <p class="sx-body sx-way-lead">${d.lead?`${prose(d.lead)} `:''}<span${d.lead?' class="is-more"':''}>${esc(t('그림을 옆으로 밀어 비교해 보세요.'))}</span></p>
        ${d.options.map(item=>`<div class="sx-way-line${item.id===o.id?' is-on':''}" data-way-line="${esc(item.id)}"><p class="sx-body">${prose(item.sentence)}</p><ol class="sx-way-flow">${item.flow.map(line=>`<li><span class="sx-no">${esc(line.at)}</span><span>${prose(line.text)}</span></li>`).join('')}</ol></div>`).join('\n        ')}
      </div>
      <div class="sx-room-stage" data-room-stage>${doorSeat(wayDoor(p,d.options,o.id))}<i class="sx-way-zoom" aria-hidden="true">${ZOOM_MARK}</i>${wayModel(d,ui)}</div>
      <div class="sx-gate-foot sx-way-foot" data-gate-foot data-room-in>${wayTabs(d.options,o.id)}</div>
      <div class="sx-room-side">
        <div class="sx-room-side-foot">
          <div class="sx-gate-two" data-room-in><button type="button" class="sx-go" data-dp-do="neither"><span>${esc(d.options.length>2?t('모두 아니에요'):t('둘 다 아니에요'))}</span></button><form class="sx-way-answer" id="dp-pick" data-form="direction-pick"><input type="hidden" name="optionId" value="${esc(o.id)}"><input type="hidden" name="modelId" value="${esc(ui.modelId||'')}">${lookFields(d,ui)}<button type="submit" class="sx-go is-solid" data-mutate><span data-dp-go>${esc(wayGo(o))}</span></button></form></div>
          <div class="sx-way-terms" data-room-in>${termsOf(d)}</div>
        </div>
        <div class="sx-way-tail" data-room-in><p class="sx-small">${wayPromise(d)}</p><p class="sx-way-links">${link('dir',t('자세히 비교하기'))}${link('note',wayNoteName(ui))}${link('more',t('포함된 것 보기'))}</p></div>
      </div>
      ${waySheets(p,d,ui,ids)}
    </section>
    ${journal}
  </div>`;
}
// bar: 예시(앱 밖)는 화면 안에 머리를 그린다(앱은 앱 머리 칸). 덧붙인 말 칸은 한마디 판 안에 있어도 form="dp-pick"으로 이 양식에 묶인다.
export function directionView(p,{top='',ui={},journal='',bar=false}={}){
  const d=p.direction;seedDirection(d,ui);
  if(wayReady(d))return wayView(p,d,{top,ui,journal,bar});
  const c=dpCopy(d,ui),o=focusOf(d,ui);
  const ids=d.noModel?[]:dpCandidates(d),stage=ids.length?'models':d.persona?.image?'persona':'still';
  return `<div class="sx-room is-direction" data-state="direction" data-room-a data-dp data-ratio="${esc(d.ratio||'9:16')}"${ui.sheet?` data-sheet="${esc(ui.sheet)}"`:''}>
    ${bar?exampleHead(p,{tab:'pick'}):''}
    <section class="sx-room-a" data-stage="${stage}">
      <div class="sx-room-intro">
        ${top}
        <p class="sx-kicker sx-turn"><i class="is-you" aria-hidden="true"></i>${esc(t('내 차례'))}<span>${esc(t('방향과 모델 확인'))} <b class="sx-no">1/3</b></span>${d.round>1?`<span>${esc(t('다시 보내 드린 안'))}</span>`:''}</p>
        <h1 class="sx-display" data-room-title data-dp-title>${esc(c.title)}</h1>
        <p class="sx-body sx-room-lead" data-room-in data-dp-lede>${proseLead(c.lede)}</p>
      </div>
      ${stage!=='still'?`<div class="sx-dp-hero" data-dp-hero${o.src?'':' hidden'}><img${o.src?` src="${esc(o.src)}"`:''} alt="" decoding="async">${zoomButton(o)}</div>`:''}
      <div class="sx-room-stage" data-room-stage data-dp-stage${d.ratio==='16:9'?' data-dp-wide':''}>${dpStage(d,ui,ids)}</div>
      <div class="sx-room-side">
        <div class="sx-room-main">
          ${d.lead?`<figure class="sx-room-say" data-room-in><blockquote class="sx-body">${prose(d.lead)}</blockquote><figcaption class="sx-small"><b>${esc(p.manager||t('담당자'))}</b></figcaption>${whoMark(p.manager)}</figure>`:''}
          ${dpOptions(d,ui)}
          ${dpFolds(d,ui)}
          <div class="sx-dp-terms" data-room-in>${termsOf(d)}<p class="sx-small sx-dp-incl">${esc(d.kmong?t('어느 방향이든 값은 같고, 모델, 목소리, 음악, 자막이 모두 들어 있어요.')+' '+t('크몽에서 먼저 결제하신 주문이라 글 콘티를 확인하신 뒤 바로 장면 이미지를 만들어요.'):d.paid?t('어느 방향이든 값은 같고, 모델, 목소리, 음악, 자막이 모두 들어 있어요.'):t('어느 방향이든 값은 같고, 모델, 목소리, 음악, 자막이 모두 들어 있어요. 결제는 글 콘티를 보신 뒤에 해요.'))} <button type="button" class="sx-link" data-dp-fold="more" aria-controls="dp-sheet-more" aria-expanded="${ui.sheet==='more'?'true':'false'}">${esc(t('자세히'))}</button></p></div>
        </div>
        <div class="sx-room-side-foot"><form class="sx-room-go sx-dp-answer" id="dp-pick" data-form="direction-pick" data-room-in><input type="hidden" name="optionId" value="${esc(o.id)}"><input type="hidden" name="modelId" value="${esc(ui.modelId||'')}">${lookFields(d,ui)}<button type="submit" class="sx-go is-solid sx-dp-go" data-mutate><span data-dp-go>${esc(c.go)}</span><span class="sx-dp-go-name" data-dp-go-name${c.goName?'':' hidden'}>${esc(c.goName)}</span>${arrow}</button></form><button type="button" class="sx-quiet sx-dp-none" data-dp-do="neither">${esc(d.options.length>2?t('모두 아니에요'):t('둘 다 아니에요'))}</button></div>
        ${dpSheets(p,d,ui)}
      </div>
    </section>
    ${journal}
  </div>`;
}
// history:false — 예시(demo-film.mjs)는 장면을 기록에 남기지 않고 뒤로 가기가 늘 예시 밖으로 가므로 판도 기록을 넣지 않는다.
// 들어올 때의 움직임은 같은 화면에 붙는 mountRoom이 맡는다(제목 어절 · data-room-in) — 여기서 한 번 더 움직이지 않는다.
// 방향 그림의 틀(12-22): 그림을 받으면 실제 비율(--dp-r)과 흐려지지 않는 가장 큰 폭(--dp-max — film.css img[data-cap]과 같은 실제 화소의 1.47배)을 틀에 적는다.
// 낮은 가로 그림은 단추를 쌓으면 그림을 덮으니, 의뢰의 비율이 아니라 지금 보이는 그림의 모양으로 가른다(data-dp-wide).
// 한 번 잰 그림은 기억해 다시 그려도 틀이 흔들리지 않는다. 받는 중에는 지금 보이는 틀 그대로 두고, 그림이 없거나 깨졌으면 의뢰의 올릴 곳 비율(data-ratio)로 돌아간다.
const SHOT_SIZE=new Map();
const setShot=(box,w,h,max)=>{if(!(w>0&&h>0))return;box.style.setProperty('--dp-r',(w/h).toFixed(4));box.toggleAttribute('data-dp-wide',w>h*1.4);if(max)box.style.setProperty('--dp-max',`${Math.round(w*1.47/(globalThis.devicePixelRatio||1))}px`);else box.style.removeProperty('--dp-max');};
export function fitShot(box,img,wide=false){
  if(!box||!img)return;
  const src=img.getAttribute('src');
  if(src&&img.complete&&img.naturalWidth>0)SHOT_SIZE.set(src,[img.naturalWidth,img.naturalHeight]);
  const size=SHOT_SIZE.get(src);
  if(size)setShot(box,size[0],size[1],true);
  else if(!src||img.complete){box.style.removeProperty('--dp-r');box.style.removeProperty('--dp-max');box.toggleAttribute('data-dp-wide',wide);}
}
export function openDirectionImage(opener,option){
  const dialog=document.createElement('dialog'),image=document.createElement('img'),close=document.createElement('button');
  dialog.className='sx-dp-lightbox';
  dialog.setAttribute('aria-label',t('{name} 크게 보기',{name:option.name}));
  image.src=option.src;image.alt=option.name;
  close.type='button';close.textContent=t('닫기');close.setAttribute('aria-label',t('닫기'));
  dialog.append(close,image);
  dialog.addEventListener('click',event=>{if(event.target===dialog||event.target===close)dialog.close();});
  dialog.addEventListener('close',()=>{
    dialog.remove();
    if(opener.isConnected)opener.focus({preventScroll:true});
  },{once:true});
  document.body.append(dialog);
  dialog.showModal(); // 기본 Esc 취소와 포커스 제한은 브라우저가 담당한다.
  return dialog;
}
export function mountDirection(root,d,{ui={},history:useHistory=true}={}){
  const host=root.querySelector('.sx-room[data-dp]');if(!host)return {unmount(){}};
  seedDirection(d,ui);
  const $=selector=>host.querySelector(selector),phone=()=>!!globalThis.matchMedia?.(JOURNAL_SHEET)?.matches,later=fn=>{clearTimeout(closeTimer);closeTimer=setTimeout(()=>{if(host.isConnected)fn();},reduced()?0:220);};
  let playing=null,closeTimer=0,lightbox=null,hall=null;
  const way=host.hasAttribute('data-way'),pulls=[];
  // 무대 복도: 다시 그려 옮겨 낀 복도는 이미 붙어 있어 그대로 걷는다(hall.mjs). 띠를 누르면 그 사람으로 바뀐다 — 보내는 것은 주 단추다.
  const ids=d.noModel?[]:dpCandidates(d),hallBox=$('[data-dp-stage] [data-hall]');
  sweepHalls();if(hallBox)mountHall(hallBox,{items:hallModels(ids),auto:false,center:true,still:stageStill});
  // 그림마다 제 틀: 무대, 휴대폰의 첫 그림, 카드. 늦게 오는 그림과 안을 바꿔 새로 받은 그림도 받는 대로 다시 맞춘다. 견본 영상을 트는 틀은 영상의 비율을 따르니 끝날 때까지 두고 간다.
  const shots=[[$('[data-dp-stage]'),$('[data-dp-still]')],[$('[data-dp-hero]'),$('[data-dp-hero] img')],...[...host.querySelectorAll('.sx-dp-card-pic')].map(box=>[box,box.querySelector('img')])].filter(([box,img])=>box&&img);
  const refit=()=>{for(const [box,img] of shots)if(!(playing&&box.contains(playing.video)))fitShot(box,img,d.ratio==='16:9');};
  for(const [,img] of shots)for(const when of ['load','error'])img.addEventListener(when,refit);refit();
  // 견주기 틀(way): 방향 단추 · 그 방향의 문장 · 주 단추 이름 · 모델 알약 · 한마디 단추가 고른 것을 따라 바뀐다.
  function syncWay(o){
    host.querySelectorAll('[data-way-tabs] [data-dp-pick]').forEach(button=>button.setAttribute('aria-pressed',button.dataset.dpPick===o.id?'true':'false'));
    host.querySelectorAll('[data-way-line]').forEach(line=>line.classList.toggle('is-on',line.dataset.wayLine===o.id));
    const go=$('[data-dp-go]'),name=wayGo(o);if(go.textContent!==name)go.textContent=name;
    const pill=$('[data-way-model]'),had=pill&&pill===document.activeElement;if(pill){const box=document.createElement('div');box.innerHTML=wayModel(d,ui);pill.replaceWith(box.firstElementChild);if(had)$('[data-way-model]').focus({preventScroll:true});}
    const note=$('.sx-way-links [data-dp-fold="note"]');if(note)note.textContent=wayNoteName(ui);
  }
  const sending=()=>{const form=$('[data-form="direction-pick"]'),o=focusOf(d,ui);form.elements.optionId.value=o.id;form.elements.modelId.value=ui.modelId||'';if(form.elements.outfit){const now=lookOf(lookModel(d,ui),ui);form.elements.outfit.value=now.outfit;form.elements.hair.value=now.hair;}};
  function sync(){
    if(way){syncWay(focusOf(d,ui));sending();const hint=$('[data-dp-hint]');if(hint)hint.textContent=dpHint(d,ui);return;}
    const c=dpCopy(d,ui),o=focusOf(d,ui);
    $('[data-dp-title]').textContent=c.title;$('[data-dp-lede]').innerHTML=prose(c.lede);
    host.querySelectorAll('[data-dp-opts] [data-dp-pick]').forEach(button=>{const on=button.dataset.dpPick===o.id;button.classList.toggle('is-on',on);button.setAttribute('aria-pressed',on?'true':'false');});
    $('[data-dp-go]').textContent=c.go;const goName=$('[data-dp-go-name]');goName.textContent=c.goName;goName.hidden=!c.goName;
    sending();
    // 아이콘 줄은 통째로 다시 그린다(값 · 그림 · 테두리). 초점이 칩에 있었으면 같은 칩으로 되돌린다.
    const folds=$('[data-dp-folds]'),had=folds?.contains(document.activeElement)?document.activeElement.dataset.dpFold:'';
    if(folds){const box=document.createElement('div');box.innerHTML=dpFolds(d,ui);folds.replaceWith(box.firstElementChild);if(had)host.querySelector(`[data-dp-folds] [data-dp-fold="${CSS.escape(had)}"]`)?.focus({preventScroll:true});}
    const hint=$('[data-dp-hint]');if(hint)hint.textContent=dpHint(d,ui);
  }
  const expanded=()=>host.querySelectorAll('[data-dp-fold]').forEach(button=>{if(button.hasAttribute('aria-expanded'))button.setAttribute('aria-expanded',button.dataset.dpFold===ui.sheet?'true':'false');});
  // 휴대폰 · 세로 화면의 판은 대화상자다: 가림막 · 뒤 내용 inert(나눈 말 서랍과 같은 방식) · 문서 잠금. 넓은 화면은 모달이 아니다.
  function modal(){
    for(const node of document.querySelectorAll('[data-dp-inert]')){node.inert=false;node.removeAttribute('data-dp-inert');}
    const box=ui.sheet?$(`[data-dp-sheet="${CSS.escape(ui.sheet)}"]`):null,on=!!box&&phone();
    const scrim=$('.sx-dp-scrim');if(scrim)scrim.hidden=!on;document.documentElement.classList.toggle('has-dp-sheet',on);
    host.querySelectorAll('[data-dp-sheet]').forEach(el=>{if(el===box&&on){el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');}else{el.removeAttribute('role');el.removeAttribute('aria-modal');}});
    if(on)for(let at=box;at?.parentElement&&at!==document.body;at=at.parentElement)for(const node of at.parentElement.children)if(node!==at&&!node.inert&&!node.matches('.sx-dp-scrim,.notice,#notice,dialog,script,style,link')){node.inert=true;node.setAttribute('data-dp-inert','');}
  }
  // 휴대폰 뒤로 가기(설계 「판의 동작」): 손님이 열 때 기록 한 칸을 넣고 뒤로 가기는 판만 닫는다. 단추 · 보내기 · 제안 바뀜으로 닫히면 넣은 기록을 뺀다.
  // 저절로 연 판(추천 없는 2회차)과 다시 그려 다시 연 판은 기록을 넣지 않는다. 넣은 칸은 기록 상태의 sxDpSheet 표식으로 알아본다.
  const pushed=()=>!!globalThis.history?.state?.sxDpSheet;
  function openSheet(key,{quiet=false}={}){
    const box=$(`[data-dp-sheet="${CSS.escape(key)}"]`);if(!box)return;
    clearTimeout(closeTimer);stopFilm();
    host.querySelectorAll('[data-dp-sheet]').forEach(el=>{el.hidden=el!==box;});
    if(key!=='dir'&&ui.view==='neither')setView('choose',{quiet:true});
    ui.sheet=key;host.dataset.sheet=key;expanded();modal();
    // 모델 판의 복도는 보일 때 붙인다(폭과 높이를 재서 선다). 닫혀 있는 동안에는 걷지 않는다.
    if(way&&key==='model'){const box=$('[data-dp-sheet="model"] [data-hall]');hall=mountHall(box,{items:hallModels(ids),auto:false,center:true,still:()=>stageStill()||ui.sheet!=='model'});hall?.refresh();swipeHall(box);}
    if(key==='neither')wishes();
    if(quiet)return;
    if(useHistory&&phone()&&!pushed()){try{history.pushState({...(history.state||{}),sxDpSheet:true},'');}catch{}}
    // 적으려고 연 판이면 바로 적게 한다. 화면 자판이 뜨는 기기에서는 고를 낱말이 자판에 덮이지 않게 제목이 초점을 받는다.
    const write=['neither','note'].includes(key)?box.querySelector('textarea'):null;(write&&!keysRise(write)?write:box.querySelector('h2'))?.focus({preventScroll:true});
    if(!reduced())play(box,[{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'none'}],{duration:300});
  }
  function closeSheet({focus=true,pop=false}={}){
    clearTimeout(closeTimer);if(!ui.sheet)return;
    const key=ui.sheet;stopFilm();
    $(`[data-dp-sheet="${CSS.escape(key)}"]`)?.setAttribute('hidden','');
    ui.sheet='';delete host.dataset.sheet;expanded();modal();if(key==='model')hall?.refresh();
    if(key==='dir'&&ui.view==='neither')setView('choose',{quiet:true});
    if(!pop&&pushed()){try{history.back();}catch{}}
    if(focus)host.querySelector(key==='neither'?'[data-dp-do="neither"]':`[data-dp-fold="${CSS.escape(key)}"]`)?.focus({preventScroll:true});
    if(way)doorHand()?.glide?.to(ui.focus); // 판에서 다른 방향을 골랐으면, 판이 어떻게 닫히든(저절로, 닫기, 뒤로 가기) 문 안의 그림도 그 방향으로 간다
  }
  // 모델 복도는 옆으로 밀어도 넘어간다: 띠가 손을 조금 따라오다가 다음 사람이 가운데에 선다.
  let swept=null; // 판을 몇 번 여닫아도 손은 한 번만 건다(거듭 걸면 한 번 민 것이 두 명, 세 명씩 건너뛴다)
  function swipeHall(box){
    if(!box||swept===box)return;swept=box;box.addEventListener('dragstart',event=>event.preventDefault()); // 마우스로 끌 때 브라우저가 그림을 집어 가지 않게
    const lean=mover(box.querySelector('[data-hall-track]'),x=>({translate:`${x}px 0`}),{value:0,rest:0,feel:FEEL.sheet,settle:.4});
    pulls.push(drag(box,{axis:'x',move:far=>lean.hold(far*.34),end:(far,velocity,cancelled)=>{
      void lean.to(0,{velocity:velocity*.34});if(cancelled||!(Math.abs(far)>42||Math.abs(velocity)>420&&Math.abs(far)>12))return;
      const next=box.querySelector('.sx-hall-strip.is-on')?.[far<0?'nextElementSibling':'previousElementSibling']?.dataset.hallId;if(next&&hall?.to(next)){buzz('tick');setModel(next);}
    }}));
  }
  // 아쉬운 점의 낱말: 눌린 표시는 글 칸에 적힌 것을 그대로 따른다(손님이 지우거나 고쳐 써도 어긋나지 않게).
  function wishes(){const text=$('[data-way-say]')?.value||'';host.querySelectorAll('[data-way-wish]').forEach(button=>button.setAttribute('aria-pressed',String(hasWord(text,button.dataset.wayWish))));}
  function wish(word){const area=$('[data-way-say]'),next=toggleWord(area.value,word,area.maxLength>0?area.maxLength:Infinity);if(next===area.value){area.focus();return;}area.value=next;area.dispatchEvent(new Event('input',{bubbles:true}));buzz('tick');}
  const onPop=()=>{if(ui.sheet&&!pushed())closeSheet({pop:true});};
  // Esc 차례(설계): 확인 창 → 나눈 말 · 의뢰서 서랍 → 「더 보기」 → 판. 앞의 것이 열려 있으면 그쪽(app.mjs)에 맡기고, 판만 열려 있으면 판을 닫는다.
  // 캡처 단계에서 먼저 듣고 판을 닫은 Esc는 더 퍼뜨리지 않는다(앱의 Esc 듣개가 같은 키로 다른 것을 닫지 않게).
  const onKey=event=>{
    if(event.key!=='Escape'||!ui.sheet||!host.isConnected)return;
    if(document.querySelector('dialog[open],.sx-round-sheet[open],[data-journal].is-open,[data-brief].is-open,.sx-more:not([hidden])'))return;
    event.stopPropagation();closeSheet();
  };
  function setView(view,{quiet=false}={}){
    stopFilm();ui.view=view;
    const cards=$('[data-dp-cards]'),neither=$('[data-form="direction-neither"]');if(cards)cards.hidden=view!=='choose';if(neither)neither.hidden=view!=='neither';
    if(quiet)return;
    if(view==='neither')writeIn(neither?.querySelector('textarea'));else cards?.querySelector('[data-dp-do="neither"]')?.focus({preventScroll:true});
  }
  // 보는 안: 카드의 눌림 · 모델 없는 의뢰의 무대 그림 · 아이콘 줄 · 왼쪽 글.
  function setFocus(id){
    if(!d.options.some(o=>o.id===id))return;
    stopFilm();ui.focus=id;
    host.querySelectorAll('[data-dp-card]').forEach(card=>{const on=card.dataset.dpCard===id,go=card.querySelector('[data-dp-pick]');card.classList.toggle('is-on',on);if(go){go.classList.toggle('is-solid',on);go.setAttribute('aria-pressed',on?'true':'false');go.innerHTML=dpPickLabel(on);}});
    const current=focusOf(d,ui),hero=$('[data-dp-hero]');
    if(hero){hero.hidden=!current.src;if(current.src)hero.querySelector('img').src=current.src;}
    for(const zoom of host.querySelectorAll('[data-dp-hero] [data-dp-zoom],[data-dp-stage-frame] [data-dp-zoom]')){
      zoom.hidden=!current.src;zoom.dataset.dpZoom=current.id;
      zoom.setAttribute('aria-label',t('{name} 크게 보기',{name:current.name}));
    }
    const frame=$('[data-dp-stage-frame]');
    if(frame){const o=focusOf(d,ui);frame.dataset.dpFrame=o.id;const img=frame.querySelector('[data-dp-still]');if(img){img.hidden=!o.src;if(o.src)img.src=o.src;else img.removeAttribute('src');}const name=frame.querySelector('[data-dp-still-name]');if(name)name.innerHTML=`<span class="sx-no">${esc(o.no)}</span> ${esc(o.name)}`;const acts=$('[data-dp-stage-acts]');if(acts)acts.innerHTML=dpFilmButtons(o);if(!reduced()&&img)play(img,[{opacity:.4},{opacity:1}],{duration:320});}
    refit();sync();
  }
  // 모델: 바뀌면 옛 모델의 옷 · 머리는 그 모델 몫으로 접어 두고, 바뀐 모델은 그 모델에서 고르던 값(처음이면 맡김 —
  // 처음 모델로 돌아오면 앞서 고른 값)으로 옷 · 머리 판을 다시 그린다. 다른 모델의 값이 넘어가지 않는다.
  function setModel(id){
    if(!ids.includes(id))return;
    const was=lookModel(d,ui);ui.modelId=id===d.model?.id?'':id;const now=lookModel(d,ui);
    if(d.looks&&now!==was){ui.picks={...ui.picks,[was]:{outfit:ui.outfit,hair:ui.hair}};const back=ui.picks[now]||(now===dpStart(d).model?d.look:null);ui.outfit=back?.outfit||'';ui.hair=back?.hair||'';drawLooks();}
    if(['outfit','hair'].includes(ui.sheet)&&!modelLooks(now))closeSheet({focus:false});
    sync();
  }
  function drawLooks(){const looks=$('[data-way-looks]');if(looks)looks.innerHTML=wayLooks(d,ui);for(const key of ['outfit','hair']){const body=$(`[data-dp-sheet="${key}"] [data-dp-sheet-body]`);if(body)body.innerHTML=dpLookPicks(d,ui,key);}bindPics();}
  // 옷 · 머리 사진을 못 받으면 사진만 숨기고 이름은 남긴다(글로는 늘 고를 수 있게).
  const bindPics=()=>host.querySelectorAll('.sx-dp-pic img').forEach(img=>img.addEventListener('error',()=>{img.hidden=true;},{once:true}));
  function setLook(key,value){
    ui[key]=value;const now=lookOf(lookModel(d,ui),ui);ui.outfit=now.outfit;ui.hair=now.hair;
    host.querySelectorAll(`[data-dp-look-pick="${key}"]`).forEach(button=>{const on=button.dataset.value===now[key];button.classList.toggle('is-on',on);button.setAttribute('aria-pressed',on?'true':'false');});
    sync();
  }
  // 견본 영상: 누른 카드(또는 모델 없는 무대)의 그림 칸에 겹친다. 미리 움직여 보기는 손님이 누른 순간이라 소리를 켜고 한 번만, 비슷한 작품은 소리 없이 되풀이.
  function stopFilm(){if(!playing)return;playing.video.pause?.();playing.video.remove();playing.cap.remove();playing=null;refit();syncFilmButtons();}
  function playFilm(button){
    const kind=button.dataset.dpFilm,o=d.options.find(item=>item.id===button.dataset.dpFor),frame=button.closest('[data-dp-card]')?.querySelector('[data-dp-frame]')||$('[data-dp-stage-frame]');
    const work=workOf(o),taste=kind==='taste',src=taste?o?.film:work?.src;if(!o||!frame||!src)return;
    stopFilm();
    const video=document.createElement('video');video.className=`sx-dp-film${taste?' is-taste':''}`;const poster=taste?o.src:work?.poster;if(poster)video.poster=poster;video.preload=taste?'auto':'metadata';video.src=src;video.playsInline=true;
    video.muted=!taste;video.loop=!taste;
    if(taste)video.addEventListener('ended',()=>{if(playing?.video===video)stopFilm();},{once:true});
    const cap=document.createElement('span');cap.className='sx-dp-film-cap sx-small';cap.textContent=taste?t('미리 움직여 본 첫 판, {note}, 소리 있음',{note:o.filmNote||''}).replace(', ,',','):`${t('「{name}」',{name:work.title})}${work.note?`, ${work.note}`:''}`;
    frame.append(video,cap);playing={video,cap,kind,id:o.id};
    // 무대에서 트는 영상은 무대가 그 영상의 비율을 따른다(비슷한 작품은 의뢰와 비율이 다를 수 있다). 카드 안에서는 카드의 틀 그대로 튼다.
    if(frame.matches('[data-dp-stage-frame]'))video.addEventListener('loadedmetadata',()=>{if(playing?.video===video)setShot($('[data-dp-stage]'),video.videoWidth,video.videoHeight);},{once:true});
    video.play?.().catch(()=>{video.muted=true;video.play?.().catch(()=>{});});
    syncFilmButtons();
  }
  function syncFilmButtons(){
    host.querySelectorAll('[data-dp-film]').forEach(button=>{const on=playing?.kind===button.dataset.dpFilm&&playing?.id===button.dataset.dpFor;button.setAttribute('aria-pressed',on?'true':'false');const mark=button.querySelector('.sx-dp-taste-mark');if(mark)mark.innerHTML=on?STOP_MARK:PLAY_MARK;const label=button.querySelector('[data-dp-taste-label]');if(label)label.textContent=on?t('그림으로 돌아가기'):t('미리 움직여 보기');if(button.dataset.dpFilm==='work')button.textContent=on?t('그림으로'):t('비슷한 작품 보기');});
  }
  // 모델 칩: 열린 판을 닫고 무대 복도의 가운데 띠로 간다(휴대폰은 무대가 화면 위라 그리로 굴린다).
  function toHall(){
    closeSheet({focus:false});
    const strip=host.querySelector('#dp-hall .sx-hall-strip.is-on');strip?.focus({preventScroll:true});
    if(phone())$('[data-dp-stage]')?.scrollIntoView?.({behavior:reduced()?'auto':'smooth',block:'start'});
    const hint=$('[data-dp-hint]');if(hint&&!reduced())play(hint,[{color:'#fff'},{color:''}],{duration:900});
  }
  host.addEventListener('click',event=>{
    if(event.target.closest('[data-journal],.sx-j-scrim'))return;
    const zoom=event.target.closest('[data-dp-zoom]')||event.target.closest('.sx-dp-opt img')?.closest('[data-dp-pick]');
    if(zoom){
      const option=d.options.find(item=>item.id===(zoom.dataset.dpZoom||zoom.dataset.dpPick));
      if(option?.src){clearTimeout(closeTimer);stopFilm();lightbox=openDirectionImage(zoom,option);}
      return;
    }
    const fold=event.target.closest('[data-dp-fold]');
    if(fold){const key=fold.dataset.dpFold;if(key==='model'&&!way){toHall();return;}if(ui.sheet===key)closeSheet();else openSheet(key);return;}
    if(event.target.closest('[data-dp-close]')){closeSheet();return;}
    const pick=event.target.closest('[data-dp-pick]');if(pick){const id=pick.dataset.dpPick;ui.picked=true;touched();setFocus(id);if(way&&!ui.sheet)doorHand()?.glide?.to(id);else later(()=>closeSheet());return;}
    const look=event.target.closest('[data-dp-look-pick]');if(look){setLook(look.dataset.dpLookPick,look.dataset.value);if(!way)later(()=>closeSheet());return;}
    const word=event.target.closest('[data-way-wish]')?.dataset.wayWish;if(word){wish(word);return;}
    const film=event.target.closest('[data-dp-film]');if(film){if(playing&&playing.kind===film.dataset.dpFilm&&playing.id===film.dataset.dpFor)stopFilm();else playFilm(film);return;}
    const act=event.target.closest('[data-dp-do]')?.dataset.dpDo;
    if(act==='neither'&&way)openSheet('neither');
    else if(act==='neither'){if(ui.sheet!=='dir')openSheet('dir');setView('neither');}
    if(act==='back')setView('choose');
  });
  host.addEventListener('input',event=>{if(event.target.matches('[data-dp-note]')){ui.note=event.target.value;sync();}else if(event.target.matches('[data-way-say]'))wishes();});
  // 문 안에서 밀어 방향이 바뀐 소식(way-wipe.mjs). 한 번이라도 만졌으면 첫 안내 대신 그 방향의 문장이 선다.
  function touched(){if(way&&!ui.felt){ui.felt=true;host.setAttribute('data-felt','');}}
  host.addEventListener('sx-way',event=>{const {id,felt}=event.detail||{};if(felt)touched();if(id&&id!==ui.focus){ui.picked=true;setFocus(id);}});
  // 휴대폰의 판은 머리를 잡고 끌어 내려도 닫힌다.
  if(way)for(const panel of host.querySelectorAll('[data-dp-sheet]')){const grip=panel.querySelector('.sx-dp-panel-head');pulls.push(pullDown(panel,grip,{close:()=>closeSheet()}));}
  host.addEventListener('sx-hall-pick',event=>{const id=event.detail?.id||'';if(id)setModel(id);});
  const onResize=()=>{modal();refit();};
  addEventListener('keydown',onKey,true);addEventListener('popstate',onPop);addEventListener('resize',onResize);
  bindPics();
  // 다시 그려도 열린 판은 그대로(기록 · 초점은 건드리지 않는다). 판이 닫힌 채인데 넣은 기록이 남았으면(보내기 · 제안 바뀜 뒤) 뺀다.
  if(ui.sheet)openSheet(ui.sheet,{quiet:true});else if(useHistory&&pushed()){try{history.back();}catch{}}
  return {closeSheet,unmount(){for(const stop of pulls)stop();if(lightbox?.open)lightbox.close();stopFilm();clearTimeout(closeTimer);removeEventListener('keydown',onKey,true);removeEventListener('popstate',onPop);removeEventListener('resize',onResize);for(const node of document.querySelectorAll('[data-dp-inert]')){node.inert=false;node.removeAttribute('data-dp-inert');}document.documentElement.classList.remove('has-dp-sheet');}};
}
// ── 옷 · 머리(2026-11-10, 설계 4-1) ──
// 모델마다 이미 있는 사진(옷 세 벌 · 머리 세 가지) 가운데 고른다. 기본 사진과 룩 1이 같은 옷이면 한 번만 보인다(outfitChoices). 기본은 「담당자에게 맡기기」(값 없음).
// 방향 화면은 옷 · 머리 판(dpLookPicks), 사진 상품의 모델 제안 카드는 아래 줄(lookBox)을 쓴다. 처음 값은 같은 모델로 앞서 고른 값.
const lookModel=(d,ui)=>(modelCard(ui.modelId)||d.model)?.id||'';
// 요약 줄: 고른 것이 있으면 「옷 … · 머리 …」(길면 둘째 줄까지 꺾여 이름이 다 보인다), 없으면 「담당자에게 맡기기」 + 뒤 설명(한 줄에 들 때만 보인다 — film.css .sx-dp-look-say).
const lookSum=look=>look.outfit||look.hair?lookLine(look):t('담당자에게 맡기기');
// 사진 상품의 모델 제안 카드(11-12) 줄 — 자리마다 다른 것(속성 이름 · 뒤 설명 · 안내 한 줄)만 at으로 받는다.
function lookBox(id,ui,at){
  const looks=modelLooks(id);if(!looks)return '';
  const now=lookOf(id,ui);
  // 이름은 칸 폭에 맞춰 줄여 보이므로 전체 이름을 title(마우스를 올리면)과 단추 이름에 둔다.
  const cell=(key,item)=>{const on=now[key]===item.id,name=t(item.label);return `<button type="button" class="sx-dp-pic${on?' is-on':''}" aria-pressed="${on?'true':'false'}" aria-label="${esc(name)}" title="${esc(name)}" ${at.pick}="${key}" data-value="${esc(item.id)}"><img src="${esc(item.src)}" alt="" loading="lazy" decoding="async"><span class="sx-small">${esc(name)}</span></button>`;};
  const set=(key,label,items)=>`<div class="sx-dp-look-set is-${key}" role="group" aria-label="${esc(label)}"><span class="sx-dp-label">${esc(label)}</span><div class="sx-dp-pics">${items.map(item=>cell(key,item)).join('')}</div></div>`;
  return `<div class="sx-dp-look sx-small" ${at.box} data-model="${esc(id)}"><p class="sx-dp-look-row"><span class="sx-dp-label">${esc(t('옷과 머리'))}</span><span class="sx-dp-look-say${now.outfit||now.hair?' is-picked':''}"><b ${at.sum} title="${esc(lookSum(now))}">${esc(lookSum(now))}</b><span class="sx-dp-look-hint" ${at.hint} ${now.outfit||now.hair?'hidden':''}>, ${esc(at.say)}</span></span><button type="button" class="sx-quiet sx-dp-look-open" ${at.toggle} aria-expanded="${ui.looks?'true':'false'}" aria-controls="${at.id}">${esc(ui.looks?t('접기'):t('직접 고르기'))}</button></p><div class="sx-dp-looks" id="${at.id}" ${at.panel} ${ui.looks?'':'hidden'}>${set('outfit',t('옷'),outfitChoices(id,now.outfit))}${set('hair',t('머리'),looks.hairs)}<p class="sx-dp-look-note">${esc(at.note)}</p></div></div>`;
}
// 사진 상품의 모델 제안 카드: 방향 화면이 없어 여기서 고른다(기본은 맡김). ui는 app.mjs s.proposeUi — 실시간으로 다시 그려도 고르던 값 · 펼침이 남는다.
const seedPropose=(m,ui)=>{if(ui.outfit===undefined)ui.outfit=m.look?.outfit||'';if(ui.hair===undefined)ui.hair=m.look?.hair||'';};
const proposeLooks=(m,ui,folded=false)=>lookBox(m.id,ui,{box:`data-room-look data-key="${esc(m.key||'')}"${folded?' hidden':''}`,pick:'data-room-look-pick',sum:'data-room-look-sum',hint:'data-room-look-hint',toggle:'data-room-do="looks"',panel:'data-room-looks',id:'room-looks',say:t('제품에 맞춰 골라 드려요'),note:t('고른 옷과 머리는 사진에서 이 모습 그대로 맞춰요.')});
// 고객 전용 인물(판 3, persona-view.mjs): 인물이 손님 차례이고 영상 쪽이 손님 차례가 아니면 인물이 「지금 차례」(머리 글 · 카드 · 무대)가 되고,
// 영상 쪽도 손님 차례면 인물 카드는 그 아래 제 머리를 단 카드로, 인물이 저희 차례 · 끝이면 작은 한 줄로 선다.
// ── 방 틀(2판 ①, 11-24 — 설계 docs/디자인/PULSE고객앱_다시짓기_20261124/방_설계.md, 시안 A.html #pick · #images) ──
// 왼쪽 판(위에서 아래로): 알림 → 차례 줄 → 제목 → 이끄는 글 → 담당자 한마디(옅은 판) → 지난 결정 아이콘 줄 → 상태 카드 → 주 단추 → 입구 칩 → 받으실 날.
// 오른쪽 무대(roomStage). 바탕은 A의 검정이고(11-20 낮 판을 거뒀다), 새 짜임의 CSS는 뿌리 data-room-a 안에서만 건다(옛 현황 · 묻기 · 납품 화면은 같은 칸 이름을 쓴다).
// 자동 안내가 읽는 마크업(차례 줄 · 제목 · 이끄는 글)과 상태마다 문구(ROOM_COPY · copyBase)는 글자 하나 바꾸지 않는다.
// 담당자 한마디: 저희 차례에 가장 최근에 올린 소식의 글. 넉 줄까지만 보이고(CSS가 자른다) 전문은 나눈 말의 그 줄에 있다 — 알림과 「소식 보기」가 가는 자리는 그대로 나눈 말이다.
export const whoMark=name=>`<span class="sx-who" aria-hidden="true">${esc(Array.from(String(name||t('담당자')).trim())[0]||'')}</span>`;
const wordCard=p=>p.word?`<figure class="sx-room-say" data-room-in data-room-say><blockquote class="sx-body">${prose(p.word.text)}</blockquote><figcaption class="sx-small"><b>${esc(p.manager)}</b>${stamp(p.word.at)?` <time datetime="${esc(p.word.at)}">${esc(stamp(p.word.at))}</time>`:''} <button type="button" class="sx-link" data-room-do="journal" data-journal-target="n:${esc(p.word.id)}">${esc(t('나눈 말에서 보기'))}</button></figcaption>${whoMark(p.manager)}</figure>`:'';
// 받으실 날: 결제를 확인하며 정한 날(room-view roomDue). 저희 차례에는 남은 날을 함께, 손님 차례에는 날짜만. 지난 날은 싣지 않아 이 줄이 없다. 왼쪽 판 맨 아래에 선다.
const dueDay=date=>{try{return new Intl.DateTimeFormat(intlLocale(locale()),{month:'long',day:'numeric',weekday:'long',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));}catch{return date;}};
const dueLine=p=>{
  const due=p.due;if(!due)return '';
  const date=dueDay(due.date),lead=due.left===null?'':due.left===0?t('오늘'):t('{count}일 뒤',{count:due.left});
  return `<p class="sx-room-due" data-room-in data-room-due>${lead?`<b>${esc(lead)}</b> `:''}<span>${esc(due.left===null?t('완성본 받으실 날 {date}',{date}):t('{date}에 받으세요',{date}))}</span>${due.changed?` <span class="sx-small">${esc(t('담당자가 다시 정한 날'))}</span>`:''}</p>`;
};
// 접수한 날의 아래 줄(12-25): 첫 답이 언제 오는지. 평일 10~19시, 두 시간 안(RESPONSE_TIME)을 실제 요일과 시각으로 셈한 것이고 그때가 지나면 말하지 않는다(room-view firstReply).
const replyLine=p=>{
  const at=p.reply;if(!at)return '';const lang=intlLocale(locale()),one=options=>new Intl.DateTimeFormat(lang,{timeZone:'Asia/Seoul',...options}).format(new Date(at.by));
  let day='',time='';try{day=at.today?t('오늘'):one({month:'long',day:'numeric',weekday:'long'});time=one({hour:'numeric',hour12:true,...(new Date(at.by).getUTCMinutes()?{minute:'2-digit'}:{})});}catch{return '';}
  if(locale()==='ko'&&time==='오후 12시')time='낮 12시'; // i18n-skip
  if(locale()==='en'&&/^12\s?PM$/.test(time))time='noon';
  return `<p class="sx-room-due sx-room-reply" data-room-in><b>${esc(t('{day} {time} 전에 첫 답이 와요',{day,time}))}</b></p>`;
};
// ── 지난 결정 아이콘 줄(2판 ①) ──
// 의뢰서 · 모델(얼굴) · 방향(그림) · 글 콘티 · 장면 이미지 · 결제(사진 상품은 의뢰서 · 모델 · 첫 장 · 결제). 고른 칩은 테두리만, 새로 도착한 판은 다홍 점 하나(A 색 역할).
// 의뢰서 칩은 의뢰서 서랍을, 모델 · 방향 칩은 고른 방향 카드를 연다. 지금 판(마지막 판)의 글 콘티 · 장면 이미지 칩은 1차안 화면으로 간다.
// 열 판이 없는 것(장면 이미지 판이 온 뒤의 글 콘티)과 아직 오지 않은 것은 누를 수 없는 표시다.
const FOLD_ICON={
  brief:HEAD_ICON.brief,
  script:'<svg class="sx-head-glyph" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M4.5 5.5h11 M4.5 9.5h11 M4.5 13.5h7"/></svg>',
  images:'<svg class="sx-head-glyph" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M3.5 4.5h4v11h-4z M8.5 4.5h8v11h-8z"/></svg>',
  pay:'<svg class="sx-head-glyph" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M3.5 5.5h13v9h-13z M3.5 8.5h13"/></svg>',
  look:'<svg class="sx-head-glyph" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M5.5 3.5h9v13h-9z"/></svg>',
};
const FOLD_AT={next:()=>t('다음',null,'fold'),new:()=>t('도착',null,'fold'),sent:()=>t('의견 보냄',null,'fold'),done:()=>t('확인함',null,'fold'),with:()=>t('장면 이미지와 함께',null,'fold')};
// 의뢰서를 확인하는 동안은 정할 것이 없다 — 판에 보내 주신 의뢰서를 그대로 보이고, 고칠 것이 있으면 여기서 고친다. 받은 자료는 의뢰서 서랍에 있다.
const briefCard=p=>`<section class="sx-room-brief" data-room-in><h2>${esc(t('보내 주신 의뢰서'))}</h2>${paperRows(p)}</section>`;
function roomFolds(p,{drawer=false}={}){
  if(p.state==='write')return '';
  if(p.state==='check'&&p.brief?.length)return briefCard(p);
  const d=p.direction,dir=d?.chosen||null,card=!!dir;
  const chip=({ico,label,value,attrs='',cls=''})=>{const body=`<span class="sx-fold-ico">${ico}</span><span class="sx-fold-t"><small>${esc(label)}</small><span>${esc(value)}</span></span>`;return attrs?`<button type="button" class="sx-fold${cls}" ${attrs}>${body}</button>`:`<span class="sx-fold is-status${cls}">${body}</span>`;};
  // 고른 방향 카드는 prepare 차례에만 처음부터 펼쳐 둔다(roomView) — 칩의 펼침 표시도 그 상태를 따른다(카본 A2).
  const toChosen=card?`data-room-do="fold" aria-controls="room-chosen" aria-expanded="${p.state==='prepare'&&!drawer?'true':'false'}"`:'';
  // 영상이 온 뒤에는 하지 않고 지나온 단계를 「다음」이라고 하지 않는다(글 콘티나 장면 이미지 없이 바로 시안을 올린 방).
  const arrived=['review','deliver','done'].includes(p.state);
  const round=(key,label,writing)=>{const r=p.rounds?.[key];if(!r||arrived&&r.at==='next')return '';const at=r.at==='writing'?writing:r.at==='fixing'?t('고치는 중',null,'fold'):FOLD_AT[r.at]?.()||'';return chip({ico:FOLD_ICON[key==='script'?'script':'images'],label,value:at,attrs:r.open&&!['next','writing','fixing'].includes(r.at)?'data-room-go="draft"':'',cls:r.at==='new'?' is-new':r.at==='done'?' is-done':''});};
  const out=drawer?[]:[chip({ico:FOLD_ICON.brief,label:t('의뢰서'),value:t('보기',null,'fold'),attrs:'data-room-do="brief" aria-controls="room-brief-box" aria-expanded="false"'})];
  if(p.chosen)out.push(chip({ico:`<img src="${esc(p.chosen.image)}" alt="" loading="lazy" decoding="async">`,label:t('모델'),value:nameOf(p.chosen.name),attrs:toChosen,cls:' is-done'}));
  if(dir)out.push(chip({ico:dir.src&&safeUrl(dir.src,{media:true})?`<img src="${esc(safeUrl(dir.src,{media:true}))}" alt="" loading="lazy" decoding="async">`:FOLD_ICON.look,label:t('방향'),value:dir.name,attrs:toChosen,cls:' is-done'}));
  if(p.photo)out.push(round('images',t('첫 장'),t('만드는 중',null,'fold')));
  else out.push(round('script',t('글 콘티'),t('쓰는 중',null,'fold')),round('images',t('장면 이미지'),t('만드는 중',null,'fold')));
  if(p.payStatus==='confirmed')out.push(chip({ico:FOLD_ICON.pay,label:t('결제'),value:p.kmong?t('크몽 결제 확인됨'):t('확인됨',null,'fold'),cls:' is-done'}));
  const rows=out.filter(Boolean);
  return rows.length?`<div class="sx-folds" role="group" aria-label="${esc(t('지난 결정'))}" data-room-in>${rows.join('')}</div>`:'';
}
// 모델 제안 차례의 주 단추: 가운데가 제안 모델이면 「이 모델로 할게요」(model-accept), 다른 모델이면 「{이름}으로 바꿀게요」(그 모델 값으로 answer_model).
// 무대 복도의 띠를 누르는 것은 가운데로 데려올 뿐이다 — 보내는 것은 이 단추 하나다(mountRoom이 복도 소식을 받아 이 단추만 다시 그린다).
// 제안 모델을 지금 고를 수 없는 방(m.unavailable)의 복도가 처음 가운데에 세우는 모델: modelHall이 start 없이(m.id '') 세우는 hallView 첫 칸과 같은 사람이다.
const unavailableFirst=()=>hallModels(rosterWith().map(item=>item.id))[0]?.id||'';
function modelGo(m,ui={}){
  // 고를 수 없는 방은 복도를 열자마자 가운데 선 모델을 곧 고른 모델로 삼아, 넘기지 않고도 「{이름}{로} 바꿀게요」로 바로 정할 수 있다.
  const id=ui.pick&&ui.pick!==m.id?ui.pick:m.unavailable?unavailableFirst():'';
  const pick=id?modelCard(id):null,name=pick?nameOf(pick.name):'';
  // 제안 모델을 지금 고를 수 없으면(m.unavailable — 지운 모델) 다른 모델을 고르기 전에는 받아들이는 단추를 두지 않는다.
  if(m.unavailable&&!pick)return '<div class="sx-room-go" data-room-in data-room-pick-go></div>';
  return `<div class="sx-room-go" data-room-in data-room-pick-go>${pick?`<button type="button" class="sx-go is-solid" data-room-model="${esc(pick.id)}"><span>${esc(t('{name}{ro} 바꿀게요',{name,ro:withRo(name)}))}</span>${arrow}</button>`:`<button type="button" class="sx-go is-solid" data-room-do="model-accept"><span>${esc(t('이 모델로 할게요'))}</span>${arrow}</button>`}</div>`;
}
// 문 안에 걸 파일이 없는 선물(함께 올릴 글과 답변)만 온 방의 칸(12-19): 무엇이 들었는지 한 줄과 납품 화면의 선물 자리로 가는 단추(app.mjs data-room-do="bonus"). 들어 있는 것만 적는다.
function giftCard(p){
  const inside=giftRows(p).map(row=>t('{name} {count}개',{name:row.name,count:row.items[0].rows?.length||row.items.length})).join(', ');
  return `<section class="sx-bonus-card" data-bonus-card data-room-in aria-labelledby="room-bonus-h"><div><h2 id="room-bonus-h">${esc(t('선물도 도착했어요'))}</h2><p class="sx-small">${esc(inside)}</p></div><button type="button" class="sx-go" data-room-do="bonus"><span>${esc(t('선물 보기'))}</span></button></section>`;
}
// ── 문 방(12-25, 설계 손끝과선물_설계_20261224.md 7절) ──
// 방에 남는 것은 넷이다: 누구 차례와 한 문장, 문 안의 내 광고, 지금 할 것 하나, 받으실 날. 지난 결정 · 제작 단계 · 진단서 · 의뢰서는 의뢰서 서랍(briefView)으로 옮겼다.
// 넓은 화면은 왼쪽 한 줄에 글과 할 일이 서고 문은 늘 오른쪽 같은 자리에 선다. 휴대폰은 글, 문, 띠, 할 일이 위에서 아래로 선다.
const gateGo=(label,attrs,solid=false)=>`<button type="button" class="sx-go${solid?' is-solid':''}" ${attrs}><span>${esc(label)}</span></button>`;
// 답을 기다리는 방의 글(12-25): 고친 영상이면 고친 곳부터 보인다고, 모아 둔 것이 있으면 보내기가 남았다고, 장면 이미지는 편하게 고쳐도 된다고 말한다.
function askCopy(p,door,copy){
  if(copy.turn!=='you'||p.reopened)return copy;
  if(p.state==='review'&&door.kind==='film'){
    if(p.marks&&!door.shut)return {...copy,title:k('고칠 곳을 모아 두었어요'),text:t('보내 주시면 고치기 시작해요. 더 있으면 이어서 골라 주세요.')};
    if(p.fixed)return {...copy,title:k('고친 영상이 도착했어요'),text:door.shut?p.fixed===1?t('말씀하신 곳을 고쳤어요. 고친 곳부터 보여 드려요.'):t('말씀하신 {count}곳을 고쳤어요. 고친 곳부터 보여 드려요.',{count:p.fixed}):t('고친 곳을 확인하시고, 마음에 드시면 그대로 확정해 주세요.')};
    return door.shut?copy:{...copy,text:t('고칠 곳이 있으면 화면을 눌러 알려 주세요. 마음에 드시면 그대로 확정해 주세요.')};
  }
  if(stillsAsk(p,door)){
    if(p.marks)return {...copy,title:k('고칠 곳을 모아 두었어요'),text:t('보내 주시면 고치기 시작해요. 더 있으면 이어서 골라 주세요.')};
    if(!p.photo)return {...copy,text:t('영상으로 만들기 전이라 편하게 고칠 수 있어요. 여기서 고치는 건 수정 횟수로 세지 않아요.')};
  }
  return copy;
}
// 문 앞에서 바로 답하는 장면 이미지 판. 분위기 그림이나 소리가 함께 온 판은 그것까지 한 화면에서 보고 답한다(확인 화면).
const stillsAsk=(p,door)=>p.state==='images'&&door.kind==='cuts'&&door.go==='draft'&&!!p.draft&&!p.draft.board&&!p.draft.sound&&!p.draft.approved&&!p.draft.feedbackAt;
function gateAction(p,door,copy){
  // 도착한 영상: 처음에는 문을 여는 단추, 이 기기에서 한 번 본 뒤에는 다시 보기와 답하기. 문을 못 여는 브라우저에서도 같은 단추가 영상 화면을 연다(data-room-go).
  // 확정하셨거나 저희가 고치는 중이면 다시 보기 하나다. 고치는 중에 더 짚어 두신 것이 있으면 그것을 보내는 단추가 함께 선다.
  if(p.state==='review'&&door.kind==='film'&&!p.reopened){
    const again=gateGo(t('다시 보기'),'data-gate-look'),mine=copy.turn==='you';if(door.shut)return gateGo(t('영상 보기'),'data-room-go="review" data-gate-open',true);if(!mine&&!p.marks)return again;
    return `<div class="sx-gate-two">${again}${p.marks?gateGo(t('고칠 곳 {count}개 보내기',{count:p.marks}),'data-room-go="review" data-gate-to="send"',true):gateGo(t('고치거나 확정하기'),'data-room-go="review" data-gate-to="ask"',true)}</div>${mine?`<button type="button" class="sx-quiet sx-gate-more" data-room-go="review">${esc(t('지난 의견과 시안 모두 보기'))}</button>`:''}`;
  }
  if(!p.reopened&&copy.turn==='you'&&stillsAsk(p,door))return `<div class="sx-gate-two">${gateGo(p.marks?t('더 고르기'):t('고칠 곳이 있어요'),'data-room-go="draft" data-gate-to="notes"')}${p.marks?gateGo(t('고칠 곳 {count}개 보내기',{count:p.marks}),'data-room-go="draft" data-gate-to="send"',true):gateGo(p.photo?t('이대로 진행해 주세요'):t('이대로 만들어 주세요'),'data-room-go="draft" data-gate-to="make"',true)}</div><button type="button" class="sx-quiet sx-gate-more" data-room-go="draft">${esc(p.photo?t('첫 장 자세히 보기'):t('컷마다 글과 함께 보기'))}</button>`;
  if(['deliver','done'].includes(p.state)&&(door.kind==='gift'||door.keep))return keepAction(p,door);
  if(p.state==='pay'&&paySent(p))return gateGo(paySent(p),'data-room-do="pay-notice"',true);
  if(copy.action)return `<button type="button" class="sx-go${copy.turn==='us'?'':' is-solid'}" data-room-go="${esc(copy.action.go)}"><span>${esc(t(copy.action.label))}</span>${arrow}</button>`;
  // 방향을 정하신 뒤에도 글 콘티가 오기 전까지는 바꿔 고르실 수 있다(directionModel canPick). 의뢰서 서랍의 고른 방향 카드와 같은 길이다.
  if(p.state==='prepare'&&p.direction?.chosen&&p.direction.canPick)return `<button type="button" class="sx-quiet sx-gate-more" data-room-go="pick">${esc(t('방향 다시 고르기'))}</button>`;
  if(p.state==='check'&&p.audit&&auditCard(p.audit))return `<button type="button" class="sx-quiet sx-gate-more" data-room-do="paper" data-paper="audit">${esc(t('내 제품 광고 진단서 보기'))}</button>`;
  return '';
}
const seenPieces=new Set(); // 이 창에서 한 번이라도 문에 걸어 본 컷(보지 않은 컷까지 이대로 만든다고 할 때 알려 준다)
// ── 완성본을 받는 차례(12-25, 설계 4절) ── 담기 하나로 시작하고, 담은 뒤에는 선물 문(있을 때)과 수령 확인이 선다. 담지 않고 수령 확인만 하신 방(done)에서도 문은 열린다.
// 이 기기에서 이번 납품을 받은 길: kept 끝까지 저장했다, sent 브라우저에 내려받기를 맡겼다, opened 밖의 주소로 드린 자료를 열어 보셨다.
const keptNow=p=>{const seen=doorSeen(p.projectId);return p.got&&seen.kept===p.got.key?(['sent','opened'].includes(seen.how)?seen.how:'kept'):'';};
// 카카오톡 같은 앱 안 화면에서 아직 저장하지 않은 완성본. 저장이 막힐 수 있다고 먼저 말하고, 이 방을 그대로 들고 기기의 브라우저로 나가는 단추를 준다.
// p.out은 서버가 그 열쇠를 만들 줄 안다는 표시다(/pulse/api/pass). 모르는 서버에서는 받으신 링크를 다시 여는 길을 말로만 알려 드린다.
const wallAhead=(p,door)=>p.state==='deliver'&&door.kind!=='gift'&&!!door.keep&&!['kept','sent'].includes(keptNow(p))&&walled();
const elsewhere=()=>t('앱 안에서 파일을 받기 어려울 때는 받으신 링크를 Safari나 Chrome, 컴퓨터에서 열어 주세요.');
// 저장해 본 뒤 파일이 안 보일 때 갈 길 한 줄. 아직 저장해 보지 않으신 동안에는 감춰 두고, 받다가 끊기면 드러낸다(mountRoom keep).
function outLine(p,door){
  if(!embedded()||door.kind!=='gift'&&!door.keep||p.out&&wallAhead(p,door))return '';
  const tried=p.state==='done'||door.kind==='gift'||!!keptNow(p);
  return `<p class="sx-small sx-gate-out" data-gate-out data-room-in${tried?'':' hidden'}>${p.out?`<span>${esc(t('저장된 파일이 안 보이나요?'))}</span> <button type="button" class="sx-link" data-room-do="outside">${esc(t('다른 브라우저로 열기'))}</button>`:esc(elsewhere())}</p>`;
}
function keepCopy(p,door,copy){
  const how=keptNow(p),saved=how==='sent'?k('내려받기를 시작했어요'):k('완성본을 잘 저장했어요');
  if(door.kind==='gift'&&door.shut)return {...copy,title:p.state==='done'||how==='opened'?k('문 안에 선물이 있어요'):saved,text:handheld()?t('무료 선물을 함께 넣었어요. 손으로 문을 밀어 보세요.'):t('무료 선물을 함께 넣었어요. 문을 누르거나 밀어서 열어 보세요.')};
  // 받았다고 하신 뒤에는 「마쳤어요」가 그대로 선다. 가짓수는 띠에 선 선물의 칸 수다(완성본은 뺀다).
  const kinds=door.kind==='gift'?door.pieces.filter(item=>item.cell===item.id&&item.kind!=='own').length:0;
  if(door.kind==='gift')return {...copy,...(p.state==='done'?{}:{chip:t('선물')}),title:kinds>1?t('선물을 {count}가지 더 넣었어요',{count:kinds}):k('선물을 하나 더 넣었어요'),text:door.pieces.find(item=>item.id===door.pick)?.say||'',say:true};
  if(p.state!=='deliver'||!door.keep)return copy;
  if(how&&how!=='opened')return {...copy,title:saved,text:t('파일이 잘 열리는지 확인하신 뒤에 눌러 주세요.')};
  if(wallAhead(p,door))return {...copy,text:p.out?t('카카오톡 같은 앱 안에서는 저장이 안 될 수 있어요. 다른 브라우저로 열어 저장해 주세요.'):elsewhere()};
  return {...copy,text:handheld()?t('한 번 누르면 이 휴대폰에 저장돼요.'):t('한 번 누르면 이 컴퓨터에 저장돼요.')};
}
function keepAction(p,door){
  const keep=(piece,label,solid=true)=>gateGo(label,`data-gate-keep="${esc(piece?.id||'')}"`,solid),ok=solid=>gateGo(t('잘 받았어요'),'data-action="confirm-delivery"',solid);
  if(door.kind==='gift'){
    if(door.shut)return gateGo(t('선물 열기'),'data-gate-open',true);
    const now=door.pieces.find(item=>item.id===door.pick),go=keep(now,now?.keep||'');
    return p.got?.confirm?`<div class="sx-gate-two">${ok(false)}${go}</div>`:go;
  }
  const own=door.pieces[0],how=keptNow(p);
  if(p.state==='deliver'&&how&&how!=='opened'&&p.got?.confirm)return `<div class="sx-gate-two">${keep(own,t('다시 저장하기'),false)}${ok(true)}</div>`;
  if(p.out&&wallAhead(p,door))return `${gateGo(t('다른 브라우저로 열어 저장하기'),'data-room-do="outside"',true)}<button type="button" class="sx-quiet sx-gate-more" data-gate-keep="${esc(own?.id||'')}"><span>${esc(t('여기서 저장해 보기'))}</span></button>`;
  return keep(own,handheld()?t('휴대폰에 저장하기'):t('컴퓨터에 저장하기'));
}
// 받는 차례의 조용한 한 줄: 파일 모두와 사용 안내를 보는 길, 팀원에게 보여 줄 링크. 선물 문을 여신 뒤에는 선물까지 센다(파일 화면의 「전체 받기」 줄과 같은 수). 열기 전에는 완성본만 센다.
// 같은 그림이 시트와 프로필에 함께 들었으면 묶음에는 한 번만 담기니 여기서도 한 번만 센다(12-26 검수).
const allFiles=p=>{const count=new Set([...p.got.ids,...(giftState(p)==='open'?p.gifts.filter(item=>item.src).map(item=>item.id.replace(/^gift:|#[a-z]+$/g,'')):[])]).size;return `<button type="button" class="sx-quiet" data-room-go="review">${esc(count>1?t('모든 파일 {count}개 보기',{count}):p.got.linked?t('모든 파일 보기'):p.keepFile?t('사용 안내 보기'):t('완성본 다시 보기'))}</button>`;};
// 문 안에 걸 파일이 없는 선물(글만 온 것)만 카드로 알린다. 문에 걸리는 선물은 여기서 미리 말하지 않고(받기 전), 받으신 뒤에는 문이 알린다.
const packCard=p=>p.gifts?.length&&!giftState(p)&&(p.state==='done'||p.state==='deliver'&&keptNow(p))?giftCard(p):'';
function doorRoom(p,door,{copy:said,confirm,bar,top,after,entries,journal,tail,share,addonOpen,below}){
  const copy=['deliver','done'].includes(p.state)?keepCopy(p,door,said):askCopy(p,door,said),gift=door.kind==='gift';
  const task=p.state==='ask'?askList(p):p.state==='pay'||p.pay?.phase==='open'?payCard(p,{foot:p.state==='pay'}):p.state==='done'?doneCard(p):'';
  // 추가 서비스와 다른 채널 이야기는 완성본을 받으신 뒤에만 꺼낸다(완성본을 받는 순간에 파는 말을 섞지 않는다). 이미 부탁하신 추가 서비스는 그 일이 끝날 때까지 보인다.
  // 닫힌 선물 문 앞에서는 할 일이 문 하나다: 파는 말과 다음 이야기는 문을 여신 뒤에 선다. 크몽에서 하실 일(구매확정)만은 그때도 남긴다.
  const waits=gift&&!!door.shut,addons=p.canAddon&&(p.state==='done'&&!waits||(p.addons||[]).length>0)?addonsCard(p,{openAddon:addonOpen}):'';
  const cards=[packCard(p),waits?(p.state==='done'&&p.kmong?kmongDone():''):task,below,after,addons,p.state==='done'&&!waits?entries:''].filter(Boolean).join('\n          ');
  const word=copy.turn==='us'&&p.word?wordCard(p):'',action=gateAction(p,door,copy),due=dueLine(p)||replyLine(p),mine=copy.turn!=='us';
  // 발 줄의 차례: 내 차례면 할 일이 먼저, 저희 차례면 언제 오는지가 먼저다. 기기 기억은 저희 차례(기다리는 동안)에만 묻는다.
  const go=action?`<div class="sx-room-go" data-room-in>${action}</div>`:'',foot=(mine?go+due:due+go)+(['deliver','done'].includes(p.state)?outLine(p,door)+shareLine(share,p.got&&(gift||door.keep)?allFiles(p):''):'')+(tail&&!mine?`<div class="sx-room-tail" data-room-in>${tail}</div>`:'');
  return `<div class="sx-room" data-state="${esc(p.state)}" data-room-a${task&&p.state!=='done'?' data-task':''}${p.fixed?` data-fixed="${p.fixed}"`:''}>
    ${bar?exampleHead(p):''}
    <section class="sx-room-a" data-stage="door">
      <div class="sx-room-intro">
        ${top}
        <p class="sx-kicker sx-turn"><i class="${copy.chip||copy.turn==='you'?'is-you':copy.turn==='done'?'is-done':''}" aria-hidden="true"></i>${esc(copy.chip||(copy.turn==='you'?t('내 차례'):copy.turn==='done'?t('마쳤어요'):t('저희 차례')))}${confirm?`<span>${esc(t('영상 전 확인'))} <b class="sx-no">${confirm}</b></span>`:''}</p>
        <h1 class="sx-display" data-room-title>${esc(t(copy.title))}</h1>
        <p class="sx-body sx-room-lead${word?' sr':''}" data-room-in${copy.say?' data-gate-say aria-live="polite"':''}>${copy.say?esc(copy.text):proseLead(copy.text)}</p>
        ${word}${p.pastPreview?`<button type="button" class="sx-quiet sx-room-past" data-room-go="review">${esc(t('받은 시안 보기'))}${arrow}</button>`:''}
      </div>
      <div class="sx-room-stage" data-room-stage>${doorSeat(door)}</div>
      ${doorFoot(door)}
      <div class="sx-room-side">
        ${cards?`<div class="sx-room-main">
          ${cards}
        </div>`:''}
        ${foot?`<div class="sx-room-side-foot">${foot}</div>`:''}
      </div>
    </section>
    ${journal}
  </div>`;
}
export function roomView(p,{bar=true,top='',after='',entries='',journal='',tail='',ui={},share=null,addonOpen=''}={}){
  const room=copyOf(p),pc=p.persona?.card?personaCopy(p.persona):null,main=!!pc&&room.turn!=='you',copy=main?pc:room,confirm=main||p.photo||p.reopened?'':CONFIRM_OF[p.state];
  // 판 4: 인물 칸 바로 아래 「내 모델로 모아 두기」(앱이 회원 상태를 읽어 넘긴 p.keep이 있을 때만 — 없으면 판 4 전과 같다).
  const keep=p.persona&&p.keep?personaKeep(p.persona,p.keep):'';
  // 내 모델로 맡긴 의뢰인데 서버가 인물을 싣지 않은 다시 쓰기 방(연결 확인 전 · 지금 쓸 수 없는 모델 — 켜기 전 후속 11-11)은 내 모델로 가는 한 줄만 둔다.
  // 90일 시계로 지운 인물(판 4 설계 11-6)은 지운 날 한 줄만(p.personaRemoved — 살아 있는 인물이 있으면 서버가 싣지 않는다).
  const below=!main&&p.persona?(p.persona.card?personaCard(p.persona):personaLine(p.persona))+keep:!p.persona&&p.keep?.state==='reuse'?personaReuseLine():!p.persona&&p.personaRemoved?personaRemovedLine(p.personaRemoved):'';
  const propose=!main&&p.state==='model'&&!!p.proposal,stage=roomStage(p,{main,ui});
  if(stage.kind==='door')return doorRoom(p,stage.door,{copy,confirm,bar,top,after,entries,journal,tail,share,addonOpen,below});
  // 고른 방향 카드: 방향을 정하고 글 콘티를 기다리는 동안은 펼치고, 그 밖에는 접어 두었다가 모델 · 방향 칩으로 편다.
  const chosen=p.direction?.chosen&&(!main||p.state==='prepare')?`<div class="sx-room-chosen" id="room-chosen"${p.state==='prepare'?'':' hidden'}>${chosenCard(p.direction,{road:p.state==='prepare'})}</div>`:'';
  const action=propose?modelGo(p.proposal,ui):copy.action?`<div class="sx-room-go" data-room-in><button type="button" class="sx-go${copy.turn==='us'?'':' is-solid'}" data-room-go="${esc(copy.action.go)}"><span>${esc(t(copy.action.label))}</span>${arrow}</button></div>`:'';
  const due=main?'':dueLine(p);
  // 지난 결정 줄: 칩이 펴는 고른 방향 카드는 늘 칩 줄 바로 뒤에 선다(칩 위에서 열리지 않게). 주 단추는 늘 보이는 판 아래 줄에 있다.
  const folds=main?'':roomFolds(p)+chosen;
  const showShare=!main&&share&&['review','deliver','done'].includes(p.state);
  const showAddons=!main&&p.canAddon&&(p.state==='done'||(p.addons||[]).length>0);
  // 손님 차례에 할 일 카드(되묻기 · 결제 안내)가 있으면 무대(모델 · 그림)를 판 뒤로 보낸다(P2-6). 넓은 화면은 칸 자리가 정해져 있어 그대로이고,
  // 휴대폰은 한 줄로 쌓여 할 일 카드가 첫 화면에 선다. 모델과 마스코트를 앞세우지 않는다.
  const taskFirst=!main&&copy.turn==='you'&&(p.state==='ask'||p.state==='pay'||p.pay?.phase==='open'),stageBox=`<div class="sx-room-stage" data-room-stage>${stage.html}</div>`;
  return `<div class="sx-room" data-state="${esc(p.state)}" data-room-a${propose?` data-propose-key="${esc(p.proposal.key||p.proposal.id)}"`:''}>
    ${bar?exampleHead(p):''}
    <section class="sx-room-a" data-stage="${esc(stage.kind)}">
      <div class="sx-room-intro">
        ${top}
        <p class="sx-kicker sx-turn"><i class="${copy.turn==='you'?'is-you':copy.turn==='done'?'is-done':''}" aria-hidden="true"></i>${esc(copy.turn==='you'?t('내 차례'):copy.turn==='done'?t('마쳤어요'):t('저희 차례'))}${confirm?`<span>${esc(t('영상 전 확인'))} <b class="sx-no">${confirm}</b></span>`:''}${main&&pc.confirm?`<span>${esc(t('맞춤 인물 확인'))} <b class="sx-no">${pc.confirm}</b></span>`:''}</p>
        <h1 class="sx-display" data-room-title>${esc(t(copy.title))}</h1>
        <p class="sx-body sx-room-lead" data-room-in>${proseLead(copy.text)}</p>
        ${p.make?makeBand(p,makeItems(p)):''}${p.pastPreview&&!main?`<button type="button" class="sx-quiet sx-room-past" data-room-go="review">${esc(t('받은 시안 보기'))}${arrow}</button>`:''}
      </div>
      ${taskFirst?'':stageBox}
      <div class="sx-room-side">
        <div class="sx-room-main">
          ${main?'':packCard(p)}
          ${main?'':wordCard(p)}
          ${p.state==='ask'?askList(p):''}${p.state==='pay'||p.pay?.phase==='open'?payCard(p):''}${p.state==='done'?doneCard(p):''}${propose?proposeCard(p.proposal,ui):''}${below}${!main&&p.audit&&p.state!=='write'?auditCard(p.audit):''}
          ${showShare?shareCard(share,{review:p.state==='review'}):''}
          ${showAddons?addonsCard(p,{openAddon:addonOpen}):''}
          ${after}
          ${main?personaCard(p.persona,{main:true})+keep+chosen:folds}
          ${entries}
          ${tail?`<div class="sx-room-tail">${tail}</div>`:''}
        </div>
        ${action||due?`<div class="sx-room-side-foot">${action}${due}</div>`:''}
      </div>
      ${taskFirst?stageBox:''}
    </section>
    ${journal}
  </div>`;
}
// 보내 주신 의뢰서 칸 · 받은 자료 칸: 의뢰서 서랍(briefView)이 쓴다(방향 화면 아래 인화지 쪽은 2판 ②에서 서랍으로 옮겼다).
const paperRows=p=>`<dl class="sx-kv">${p.brief.map(([key,value])=>`<div><dt>${esc(t(key))}</dt><dd>${prose(value,9.5)}</dd></div>`).join('')}</dl>${p.canEdit?`<button type="button" class="sx-quiet" data-room-do="edit">${esc(t('고치기'))}</button>`:''}`;
const paperFiles=p=>`<div class="sx-contact">${p.files.map(file=>`<figure><img src="${esc(file.src)}" alt="" loading="lazy" decoding="async"><figcaption class="sx-small">${esc(t(file.label))}</figcaption></figure>`).join('')}</div>${p.others?.length?`<ul class="sx-room-others-list">${p.others.map(name=>`<li class="sx-small">${esc(name)}</li>`).join('')}</ul>`:''}<label class="sx-quiet sx-room-more"><input type="file" class="sr" multiple data-room-file>${esc(t('자료 더 보내기'))}</label>`;
// 그 상태의 왼쪽 글. 방향을 고른 뒤 · 두 번째 제안도 거절한 뒤는 글이 다르다.
// 저희 차례인 글에는, 다음 손님 차례가 실제로 메일이 나가는 순간일 때만 그 이름과 함께 한 줄을 붙인다
// (장면 이미지 둘째 판부터 · 되묻기는 메일이 없다 — 서버 pulseMailMoment와 같은 약속).
// 조사 도우미(한국어 문장에만).
const josa=word=>{const c=word.charCodeAt(word.length-1)-0xac00;return c>=0&&c<=11171&&c%28?'이':'가';}; // i18n-skip
// 다음에 메일로 알릴 것의 이름(메일 문맥 — 「사진」 · 「영상」이 다른 화면의 같은 낱말과 영어가 갈린다). 조사는 이 한국어 낱말에서 고른다.
function mailNext(p){
  // 장면 이미지 판 메일은 판 4부터(서버가 알린 순간 목록 moments에 images_ready가 있을 때만 약속한다).
  const images=(p.moments||[]).includes('images_ready');
  if(p.state==='check')return p.photo?t('첫 장',null,'mail'):t('방향 제안',null,'mail');
  if(p.state==='redirect')return p.direction?.last?t('글 콘티',null,'mail'):t('새 방향',null,'mail');
  if(p.state==='prepare')return p.photo?t('첫 장',null,'mail'):t('글 콘티',null,'mail');
  if(p.state==='prepare-images')return images&&!p.photo?(p.reopened?t('고친 장면 이미지',null,'mail'):t('장면 이미지',null,'mail')):'';
  if(p.state==='revise')return p.lastKind==='script'?t('고친 글 콘티',null,'mail'):images?(p.photo?t('고친 첫 장',null,'mail'):t('고친 장면 이미지',null,'mail')):'';
  if(p.state==='make')return p.photo?t('사진',null,'mail'):t('영상',null,'mail');
  return '';
}
// 글은 여기서 그 언어로 옮긴다(제목 · 단추는 그리는 자리에서). 메일 한 줄은 문장 하나 — 조사는 한국어 낱말에서 고른다(다른 언어 사전은 조사 자리표를 쓰지 않는다).
// 영상 확인 방이 지난 시안을 보여 주는 동안 오른쪽 판에 방 첫 화면과 같은 글을 둔다(12-19, views.mjs watchRoom).
export const roomCopy=p=>{const copy=copyOf(p);return {turn:copy.turn,title:t(copy.title),text:copy.text,go:copy.action?.go==='draft'?{id:'draft',label:t(copy.action.label)}:{id:'room',label:t('내 광고 방으로')}};};
function copyOf(p){const base=copyBase(p),next=p.mail&&base.turn==='us'?mailNext(p):'',text=t(base.text);return next?{...base,text:`${text} ${t('{next}{josa} 오면 메일({mail})로도 알려 드려요.',{next,josa:josa(next),mail:p.mail})}`}:{...base,text};}
// 제작을 승인한 뒤 고쳐 보낸 판의 글(12-19). 장면 이미지 판은 확인하면 만들기를 잇고, 글 콘티 판은 확인하면 장면 이미지를 고친다.
const REOPENED_COPY={
  script:{film:{title:k('고친 글 콘티가 도착했어요'),text:k('제작을 시작한 뒤에 고친 글 콘티예요. 보시고 맞으면 확인해 주세요. 확인해 주시면 장면 이미지도 이 글에 맞춰 고쳐요.')}},
  images:{film:{title:k('고친 장면 이미지가 도착했어요'),text:k('제작을 시작한 뒤에 고친 판이에요. 컷마다 보고 괜찮으면 다시 확인해 주세요. 확인해 주시면 이 판대로 이어서 만들어요.')},
    photo:{title:k('고친 첫 장이 도착했어요'),text:k('제작을 시작한 뒤에 고친 첫 장이에요. 보고 괜찮으면 다시 확인해 주세요. 확인해 주시면 나머지 장도 이 결로 만들어요.'),action:{label:k('첫 장 보기'),go:'draft'}}},
  'prepare-images':{film:{title:k('장면 이미지를 고치고 있어요'),text:k('확인하신 글 콘티에 맞춰 장면 이미지를 고치고 있어요. 다 되면 다시 보여 드려요.')}},
};
// 상태마다 다른 글(변수로 들어가는 문장도 원문을 k로 표시한다 — 번역은 copyOf · roomView).
function copyBase(p){
  // 결제 차례(판 4): 결제 단계(room-view.mjs payPhase — 서버 pulse-room-facts.mjs와 같은 판정)로 글과 차례를 가른다(12-03 결제 카드 설계 검토).
  // open은 담당자가 이 방 결제 카드에 적은 안내, preparing은 받는 계좌를 기다리는 요청, legacy는 안내를 결제 상태로 받지 않는 앞 판 서버(안내는 「나눈 말」에).
  if(p.state==='pay'){
    const pay=p.pay||{},phase=pay.phase||'',turn=PAY_TURN[phase]||ROOM_COPY.pay.turn;
    if(phase==='cancelled')return {turn,title:k('결제가 취소됐어요'),text:p.photo?k('다시 진행하시려면 담당자에게 알려 주세요. 보내 주신 자료는 그대로 있어요.'):k('다시 진행하시려면 담당자에게 알려 주세요. 보내 주신 자료와 글 콘티는 그대로 있어요.')};
    // 「입금했어요」로 알린 뒤(12-24): 확인할 차례는 저희다. 돈이 확인된 것은 아니라 「확인하고 있어요」까지만 말한다.
    if(phase==='open'&&pay.notice?.current)return {turn:'us',title:k('입금을 확인하고 있어요'),text:p.mail?k('담당자가 확인하고 메일로 알려 드려요. 더 하실 일은 없어요.'):k('담당자가 확인하면 이 방에 바로 표시돼요. 더 하실 일은 없어요.')};
    if(phase==='open'&&pay.account)return {turn,title:k('결제해 주세요'),text:p.photo?k('안내대로 결제해 주시면 확인한 뒤 나머지 장을 만들기 시작해요.'):k('안내대로 결제해 주시면 확인한 뒤 장면 이미지를 만들기 시작해요.')};
    if(phase==='open')return {turn,title:k('결제해 주세요'),text:p.photo?k('결제 안내에 금액과 받는 계좌를 적어 두었어요. 안내대로 결제해 주시면 확인한 뒤 나머지 장을 만들어요.'):k('결제 안내에 금액과 받는 계좌를 적어 두었어요. 안내대로 결제해 주시면 확인한 뒤 장면 이미지를 만들기 시작해요.')};
    if(phase==='preparing')return {turn,title:k('결제 안내를 준비하고 있어요'),text:k('담당자가 받는 계좌를 곧 결제 안내에 적어 드려요. 그 안내대로 결제해 주시면 돼요.')};
    if(phase==='legacy')return {turn,title:k('결제해 주세요'),text:p.photo?k('결제 안내를 「나눈 말」에 남겨 드렸어요. 안내대로 결제해 주시면 확인한 뒤 나머지 장을 만들어요.'):k('결제 안내를 「나눈 말」에 남겨 드렸어요. 안내대로 결제해 주시면 확인한 뒤 장면 이미지를 만들기 시작해요.')};
    // 제작 자리 차례를 기다리는 건(운영 조각 6-B · 서버가 실은 project.seat): 「이제 결제해 주세요」 대신 결제 요청이 자리가 나는 대로 온다는 말(결제 카드 한 줄과 같은 뜻).
    if(phase==='seat')return {turn,title:p.photo?k('첫 장을 확인해 주셨어요'):k('글 콘티를 확인해 주셨어요'),text:k('지금은 제작 자리가 차 있어 결제 안내는 자리가 나는 대로 남겨 드려요.')};
    if(p.photo)return {turn,title:k('첫 장을 확인해 주셨어요'),text:k('결제 안내를 곧 이 방에 적어 드려요. 결제가 확인되면 나머지 장을 만들어요.')};
  }
  // 제작을 승인한 뒤 고쳐 보낸 판(12-19, room-view.mjs roomReopened): 처음 보낸 판과 다른 글로 새 판이 왔다고 알린다(서버 짝 pulse-room-facts.mjs copyOf).
  if(p.reopened&&REOPENED_COPY[p.state]){const again=REOPENED_COPY[p.state];return {...ROOM_COPY[p.state],...(p.photo&&again.photo||again.film)};}
  // 결제를 이미 확인한 방(먼저 결제한 주문)의 글 콘티: 확인하면 결제 안내가 아니라 바로 장면 이미지다(12-26, 서버 짝 pulse-room-facts.mjs copyOf).
  if(p.state==='script'&&p.payStatus==='confirmed')return {...ROOM_COPY.script,text:k('광고가 남길 한 문장과 컷마다 들어갈 내용을 봐 주세요. 확인해 주시면 바로 장면 이미지를 만들어요.')};
  // 크몽 선결제(12-07): 크몽에서 먼저 결제하고 들어온 주문은 「결제를 확인했어요」를 다시 알리지 않고 바로 장면 이미지로 간다(서버 짝 pulse-room-facts.mjs copyOf).
  if(p.state==='prepare-images'&&p.pay?.status==='confirmed'&&p.prepaid)return {turn:'us',title:k('글 콘티를 확인해 주셨어요'),text:k('크몽에서 먼저 결제하신 주문이라 바로 컷마다 장면 이미지를 만들어요. 다 되면 알려 드려요.')};
  if(p.state==='prepare-images'&&p.pay?.status==='confirmed')return {turn:'us',title:k('결제를 확인했어요'),text:k('확인하신 글 콘티대로 컷마다 장면 이미지를 만들어요. 다 되면 알려 드려요.')};
  if(p.state==='prepare'&&p.direction?.chosen&&p.payStatus==='confirmed')return {turn:'us',title:k('이 방향으로 정했어요'),text:k('광고가 남길 한 문장과 글 콘티를 만들어 보내 드려요. 결제는 이미 확인했으니 보시고 맞으면 바로 장면 이미지를 만들어요.')};
  if(p.state==='prepare'&&p.direction?.chosen)return {turn:'us',title:k('이 방향으로 정했어요'),text:k('광고가 남길 한 문장과 글 콘티를 만들어 보내 드려요. 보시고 마음에 드시면 그때 결제를 안내해 드려요.')};
  if(p.state==='redirect'&&p.direction?.last)return {turn:'us',title:k('담당자가 직접 연락드려요'),text:k('주신 의견을 바탕으로 담당자가 연락드려 함께 정해요. 정해지면 글 콘티를 보내 드려요.')};
  // 사진 상품의 모델 제안: 장면이 아니라 첫 장을 만들기 전이다.
  // 제안 모델이 지워져 고를 수 없는 모델 제안(F2): 「이 모델로 갈까요?」 대신 다시 골라 달라고 말한다.
  if(p.state==='model'&&p.proposal?.unavailable)return {...ROOM_COPY.model,title:k('모델을 다시 골라 주세요'),text:p.photo?k('전에 제안드렸던 모델은 지금 고를 수 없어요. 첫 장을 만들기 전에 다른 모델을 골라 주세요.'):k('전에 제안드렸던 모델은 지금 고를 수 없어요. 장면을 만들기 전에 다른 모델을 골라 주세요.')};
  if(p.state==='model'&&p.photo)return {...ROOM_COPY.model,text:k('첫 장을 만들기 전에 모델부터 정해요. 마음에 들면 그대로, 아니면 다른 모델을 골라 주세요.')};
  if(p.state==='images'&&p.photo)return {...ROOM_COPY.images,title:k('첫 장이 도착했어요'),text:k('첫 장을 보고 의견을 남겨 주세요. 방향이 맞으면 나머지 장을 만들어요.'),action:{label:k('첫 장 보기'),go:'draft'}};
  // 영상 확인에서 저희 차례인 때(room-view.mjs reviewPhase): 할 일이 없으니 단추는 조용한 「영상 보기」다(roomView).
  const watching=p.state==='review'&&['revising','checking','approved'].includes(p.review)?{turn:'us',action:{label:p.photo?k('사진 보기'):k('영상 보기'),go:'review'}}:null;
  if(watching&&p.review==='revising')return {...watching,title:k('의견을 반영하고 있어요'),text:k('보내 주신 의견대로 고쳐서 다시 보내 드려요.')};
  if(watching&&p.review==='approved')return {...watching,title:k('확정을 마쳤어요'),text:k('완성본을 준비하고 있어요. 올라오면 알려 드릴게요.')};
  if(watching)return {...watching,title:p.photo?k('사진이 도착했어요'):k('영상이 도착했어요'),text:k('보낸 의견이 이번 수정본에 잘 들어갔는지 제작팀이 보고 있어요. 끝나면 확정할 수 있어요.')};
  if(p.state==='review'&&p.photo)return {...ROOM_COPY.review,title:k('사진이 도착했어요'),text:k('사진을 살펴봐 주세요. 고칠 곳은 보면서 바로 남길 수 있어요.'),action:{label:k('사진 보기'),go:'review'}};
  if(p.state==='prepare'&&p.photo)return {turn:'us',title:k('첫 장을 만들고 있어요'),text:k('보내 주신 사진과 의뢰서대로 첫 장을 먼저 보내 드려요. 방향이 맞으면 나머지 장을 만들어요.')};
  // 만드는 방: 단계가 넘어가면 글도 지금 하는 일로 바뀐다(12-26). 첫 단계(목소리와 음악)는 처음 글이 그 일을 말한다. 서버 짝 pulse-room-facts.mjs copyOf.
  if(p.state==='make'&&!p.photo&&p.make?.now)return {...ROOM_COPY.make,text:`${t(p.make.steps[p.make.now].text)} ${t('다음에 받으실 것은 소리까지 들어간 영상이에요.')}`};
  if(p.state==='make'&&p.photo)return {turn:'us',title:k('확인하신 첫 장대로 만들고 있어요'),text:k('나머지 장을 같은 결로 만들고 있어요. 다음에 받으실 것은 완성 사진이에요.')};
  // 크몽 주문으로 연 방(12-18): 결제와 구성은 끝났으니 자료와 이야기만 받는다.
  if(p.state==='write'&&p.prepaid)return {...ROOM_COPY.write,title:k('크몽 결제를 확인했어요'),text:k('제품 사진과 로고, 광고에 담을 이야기를 적어 주시면 바로 시작해요. 주문하신 구성 그대로 만들어요.')};
  if(p.state==='check'&&p.prepaid&&!p.photo)return {...ROOM_COPY.check,text:k('크몽 결제를 확인했어요. 보내 주신 의뢰서를 평일 10~19시에 보고, 빠진 게 있으면 그 칸만 다시 여쭤요. 확인이 끝나면 방향 두 안을 보내 드려요.')};
  if(p.state==='check'&&p.photo)return {...ROOM_COPY.check,text:k('보내 주신 의뢰서를 확인하고 있어요. 평일 10~19시에 보고, 빠진 게 있으면 그 칸만 다시 여쭤요. 확인이 끝나면 첫 장을 먼저 보내 드려요.')};
  if(p.state==='direction'&&p.options>2)return {...ROOM_COPY.direction,title:k('세 방향 중 하나를 골라 주세요')};
  return ROOM_COPY[p.state]||ROOM_COPY.check;
}
// 결제 안내 카드(판 4): 값 · 받으실 날 · 수정, 세 걸음(담당자의 결제 안내 → 접수 번호를 적어 결제 → 확인 뒤 제작), 결제 · 취소 · 증빙.
// 직접 의뢰한 손님은 계좌 이체와 카드로 결제한다(12-24 결정). 담당자가 「결제 안내 보냄」 창에 적은 결제 안내(받는 계좌)를 이 카드가 금액과 함께 그리고,
// 카드 결제 주소가 있으면 「카드로 결제하기」 단추를 함께 둔다(결제 단계 open — 12-03 결제 카드 설계 검토).
// 받는 계좌 없이 열린 요청(preparing)은 담당자가 다시 적을 때까지 기다리라는 말만, 안내를 결제 상태로 받지 않는 앞 판 서버(legacy)는 앞 판 그대로 「나눈 말」로 가는 단추를 둔다.
// foot: 문 방에서는 보냈다고 알리는 단추가 늘 보이는 아래 줄에 선다(판이 길어 굴러가도 가려지지 않게).
function payCard(p,{foot=false}={}){
  const pay=p.pay||{};if(pay.status==='cancelled')return '';
  if(pay.account)return payAccountCard(p,{foot});
  const phase=pay.phase||'',open=phase==='open',legacy=phase==='legacy',requested=open||legacy,when=requested?pay.requestedDay:'';
  const step1=open?(when?t('담당자가 결제 안내를 적어 두었어요({day})',{day:when}):t('담당자가 결제 안내를 적어 두었어요')):legacy?(when?t('담당자가 결제 안내를 남겼어요({day})',{day:when}):t('담당자가 정해 드린 값과 기간, 수정 횟수 그대로 결제 안내를 「나눈 말」에 남겨 드려요')):phase==='preparing'?t('담당자가 받는 계좌를 곧 이 방에 적어 드려요'):t('담당자가 정해 드린 값과 기간, 수정 횟수 그대로 결제 안내를 이 방에 적어 드려요');
  const terms=[pay.price&&[t('값'),pay.price],pay.days&&[t('기간'),t('{count}일',{count:pay.days})],Number.isFinite(pay.revisions)&&[t('수정'),t('{count}회',{count:pay.revisions})]].filter(Boolean);
  return `<section class="sx-pay" data-room-in aria-label="${esc(t('결제 안내'))}">
    ${terms.length?`<dl class="sx-pay-terms">${terms.map(([key,value])=>`<div><dt class="sx-small">${esc(key)}</dt><dd class="sx-serif">${prose(value,9.5)}</dd></div>`).join('')}</dl>`:''}
    <p class="sx-small sx-pay-fee">${esc(pay.days?t('기간은 결제한 날부터 세요. 부가세는 따로 받지 않아요.'):t('부가세는 따로 받지 않아요.'))}</p>
    ${open&&pay.guide?`<div class="sx-pay-guide-wrap"><div class="sx-pay-guide" data-pay-guide><p class="sx-small">${esc(t('담당자의 결제 안내'))}</p><p class="sx-body sx-pay-guide-text">${prose(pay.guide)}</p></div><button type="button" class="sx-quiet sx-pay-copy" data-room-do="copy-guide" data-guide="${esc(pay.guide)}">${esc(t('계좌 안내 복사'))}</button></div>`:''}
    ${open&&pay.card?`<a class="sx-go is-solid sx-pay-card" data-pay-card href="${esc(pay.card)}" target="_blank" rel="noopener noreferrer"><span>${esc(t('카드로 결제하기'))}</span>${arrow}</a>`:''}
    ${pay.seat&&pay.status!=='requested'&&pay.status!=='confirmed'?`<p class="sx-small sx-pay-seat" data-seat>${esc(pay.seat.noticeDay?t('지금은 제작 자리가 차 있어요. 결제 안내는 {date}쯤 드려요.',{date:pay.seat.noticeDay}):t('지금은 제작 자리가 차 있어요. 결제 안내는 자리가 나는 대로 드려요.'))}</p>`:''}
    <ol class="sx-pay-steps sx-body">
      <li class="${requested?'is-done':''}"><span>${prose(step1)}</span></li>
      <li><span>${esc(open&&pay.card?t('계좌로 보내실 때는 접수 번호를 함께 적어 주세요'):t('안내대로 결제하실 때 접수 번호를 함께 적어 주세요'))}</span>${pay.number?` <b class="sx-no">${esc(pay.number)}</b> <button type="button" class="sx-quiet" data-room-do="copy-number" data-number="${esc(pay.number)}">${esc(t('번호 복사'))}</button>`:''}</li>
      <li><span>${esc(p.photo?t('결제하시면 확인한 뒤 나머지 장을 만들어요'):t('결제하시면 확인한 뒤 장면 이미지를 만들기 시작해요'))}</span></li>
    </ol>
    ${legacy?`<div class="sx-pay-act"><button type="button" class="sx-go is-solid" data-room-do="journal"><span>${esc(t('나눈 말에서 보기'))}</span>${arrow}</button></div>`:''}
    ${payTerms(p)}
  </section>`;
}
// 결제, 취소, 증빙 접기: 두 결제 카드가 함께 쓴다.
const payTerms=p=>{const legacy=p.pay?.phase==='legacy';return `<details class="sx-pay-more"><summary class="sx-small sx-link">${esc(t('결제, 취소, 증빙'))}</summary><dl class="sx-small"><div><dt>${esc(t('결제'))}</dt><dd>${prose(legacy?(p.photo?t('첫 장을 보시고 승인하시면 담당자가 정해 드린 값과 기간, 수정 횟수 그대로 결제 안내를 「나눈 말」에 남겨 드려요. 안내대로 결제해 주시면 확인한 뒤 나머지 장을 만들어요. 첫 장까지는 값을 받지 않아요.'):t('글 콘티를 보시고 승인하시면 담당자가 정해 드린 값과 기간, 수정 횟수 그대로 결제 안내를 「나눈 말」에 남겨 드려요. 안내대로 결제해 주시면 확인한 뒤 장면 이미지를 만들기 시작해요. 글 콘티까지는 값을 받지 않아요.')):p.photo?t('첫 장을 보시고 승인하시면 담당자가 정해 드린 값과 기간, 수정 횟수 그대로 결제 안내를 이 방에 적어 드려요. 안내대로 결제해 주시면 확인한 뒤 나머지 장을 만들어요. 첫 장까지는 값을 받지 않아요.'):t('글 콘티를 보시고 승인하시면 담당자가 정해 드린 값과 기간, 수정 횟수 그대로 결제 안내를 이 방에 적어 드려요. 안내대로 결제해 주시면 확인한 뒤 장면 이미지를 만들기 시작해요. 글 콘티까지는 값을 받지 않아요.'))}</dd></div><div><dt>${esc(t('취소와 환불'))}</dt><dd>${esc(p.photo?t('첫 장까지는 값을 받지 않아 그만두셔도 비용이 없어요. 첫 장을 승인하시기 전에 결제하셨다면 그만두실 때 전액 돌려드려요. 첫 장을 승인해 나머지 장을 만들기 시작한 뒤에는 맞춤 제작이라 환불 대신 패키지 수정 횟수 안에서 고쳐 드리고, 합의와 다르게 만든 부분은 횟수와 상관없이 바로잡아요.'):t('글 콘티까지는 값을 받지 않아 그만두셔도 비용이 없어요. 결제하신 뒤 장면 이미지를 확정하시기 전에 그만두시면 전액 돌려드려요. 장면 이미지를 확정해 제작을 시작한 뒤에는 맞춤 제작이라 환불 대신 패키지 수정 횟수 안에서 고쳐 드리고, 합의와 다르게 만든 부분은 횟수와 상관없이 바로잡아요.'))}</dd></div><div><dt>${esc(t('증빙'))}</dt><dd>${prose(t('결제 증빙이 필요하시면 결제하시기 전에 「나눈 말」로 알려 주세요. 받으실 수 있는 증빙을 안내해 드려요.'))}</dd></div></dl></details>`;};
// 계좌번호를 하나로 고를 수 있는 안내(12-24, 손끝과 선물 설계 5-3): 금액, 계좌, 접수 번호를 줄마다 하나씩 눌러 복사한다. 복사될 값이 그대로 보인다(금액만 은행 앱이 받는 숫자로).
// 보낸 뒤에는 「입금했어요」로 알린다. 결제 확인이 아니라 담당자에게 통장을 봐 달라는 말이다. 알린 뒤에는 안내를 접어 두고, 언제 확인하는지만 남긴다.
const payRow=({label,side='',value,copy=value,act})=>`<button type="button" class="sx-pay-row" data-room-do="copy-row" data-copy="${esc(copy)}"><span><small>${esc(label)}${side?` <i>${esc(side)}</i>`:''}</small><b>${esc(value)}</b></span><em data-label>${esc(act)}</em></button>`;
const paySent=p=>p.pay?.account&&p.pay.canNotice&&!p.pay.notice?.current?p.pay.card?t('결제했어요'):t('입금했어요'):'';
function payAccountCard(p,{foot=false}={}){
  const pay=p.pay,{number,bank,holder,rest}=pay.account,told=pay.notice;
  const rows=`<div class="sx-pay-rows">${pay.amount?payRow({label:t('보내실 금액'),value:wonExact(pay.amount),copy:String(pay.amount),act:t('금액 복사')}):''}${payRow({label:t('받는 계좌'),side:[bank,holder].filter(Boolean).join(' '),value:number,act:t('계좌 복사')})}${pay.number?payRow({label:t('접수 번호'),side:t('보내는 분 이름 뒤에 적어 주세요'),value:pay.number,act:t('번호 복사')}):''}</div>${rest?`<p class="sx-small sx-pay-rest">${prose(rest)}</p>`:''}<p class="sr" role="status" data-copy-say></p>`;
  const card=pay.card?`<a class="sx-go sx-pay-card" data-pay-card href="${esc(pay.card)}" target="_blank" rel="noopener noreferrer"><span>${esc(t('카드로 결제하기'))}</span>${arrow}</a>`:'';
  const terms=[pay.days?t('기간은 결제한 날부터 {count}일이에요.',{count:pay.days}):'',Number.isFinite(pay.revisions)&&pay.revisions>0?t('수정은 {count}회까지예요.',{count:pay.revisions}):'',t('부가세는 따로 받지 않아요.')].filter(Boolean).join(' ');
  return `<section class="sx-pay is-rows" data-room-in aria-label="${esc(t('결제 안내'))}">
    ${told?.current?`<p class="sx-pay-next"><b>${esc(t('평일 오전 10시부터 저녁 7시 사이, 두 시간 안에 확인해요'))}</b><span>${esc(p.photo?t('입금이 확인되면 나머지 장부터 만들어요'):t('입금이 확인되면 장면 이미지부터 만들어요'))}</span></p>
    <details class="sx-pay-more sx-pay-again"><summary class="sx-small sx-link">${esc(t('결제 안내 다시 보기'))}</summary>${rows}</details>`
    :`${told?`<p class="sx-pay-changed">${prose(t('결제 안내가 바뀌었어요. 앞 안내대로 이미 보내셨다면 다시 보내지 않으셔도 돼요.'))}</p>`:''}${rows}${card}
    ${!foot&&paySent(p)?`<button type="button" class="sx-go is-solid sx-pay-sent" data-room-do="pay-notice"><span>${esc(paySent(p))}</span></button>`:''}`}
    <p class="sx-small sx-pay-fee">${esc(terms)}</p>
    ${payTerms(p)}
  </section>`;
}
// 끝맺음(판 4 B4): 수령 확인 뒤. 받은 파일 확인 · 같은 모델로 다음 편, 받은 파일을 따로 두라는 말(마감해도 방은 닫히지 않으니 「방이 닫혀요」라고 하지 않는다, P2-4)(12-03 크몽 구매확정 · 후기 줄을 뺐다).
// 진행 중인 인플루언서 광고 의뢰가 있으면(peopleOpen) 서버가 보관을 막으므로 방이 광고가 끝날 때까지 열려 있다고 쓴다(조각 ②).
// 12-07 Track 1: 크몽 주문은 맨 앞에 크몽 구매확정 안내(후기는 바라는 말만 — 대가를 내걸지 않는다), 매체별 올리기 세 줄, 다음 주문(같은 자료로 이어 만들기 — 크몽 주문은 크몽 안전결제로),
// 그다음에 고르면 여는 무료 1분 실습(홍보 문구 쓰기) 한 줄. 실습 링크는 값 · 결제가 없는 무료 도구라 크몽 직거래로 보이지 않는다(외부 유료 결제 · 가격표 링크는 두지 않는다).
export const DONE_PRACTICE_URL='https://synk.im/shift/ai-one-task/?role=shop&task=adCopy';
// 매체별 올리기 안내(GA5): 실제로 받은 최종 파일(이름에 적힌 비율)과 패키지에 맞는 줄만 낸다. 15초 패키지는 세로 9:16이 기준이다.
// 비율을 알 수 없으면 받은 파일의 비율에 맞춰 올리라는 한 문장으로 쓴다(받지 않은 세로 · 가로 · 클린본을 지칭하지 않는다).
// 자막 없는 판은 파일 이름으로 짐작하지 않는다(195 셋째 검수 GA6): 「클린본 미제공」이나 제품 이름의 clean을 클린본으로 잘못 읽고 영어 이름은 놓친다. 납품 준비가 남긴 종류로 본 값(방 모델의 clean) 하나로만 말한다.
// 세로를 먼저 가른다(GB5): 「유튜브 쇼츠 9:16」은 세로이고, 가로는 세로가 아닌 파일에서만 「16:9 · 가로」로 읽는다(「유튜브」만으로는 가로라 하지 않는다). GA8(v3): 숫자 경계를 보고 x · × 꼴도 읽는다 — 「최종본 16x9」는 가로, 「19:16」 같은 다른 숫자는 세로로 읽지 않는다.
const isVertical=label=>/(?:^|[^\d])9\s*(?:[:：∶x×]|대)\s*16(?!\d)|세로|릴스|쇼츠|shorts|reels|vertical/i.test(label);
const isHorizontal=label=>!isVertical(label)&&/(?:^|[^\d])16\s*(?:[:：∶x×]|대)\s*9(?!\d)|가로|horizontal|landscape/i.test(label);
// 이름표에 적힌 화면 비율. 나눔 화면(share-view.mjs)이 영상의 자리를 잡을 때도 이 규칙으로 읽는다. 적힌 숫자가 먼저고(둘 이상이면 뒤의 것: 「원본 16:9, 최종 9:16」), 없으면 세로와 가로라는 말을 본다. 전각 콜론과 「16 대 9」도 읽고, 붙여 쓴 「1대1」은 상담이나 수업의 이름이라 비율로 보지 않는다.
const RATIO=/(?:^|[^\d])(?:9\s*(?:[:：∶x×]|대)\s*16|16\s*(?:[:：∶x×]|대)\s*9|4\s*(?:[:：∶x×]|대)\s*5|1\s*[:：∶x×]\s*1|1\s+대\s+1)(?!\d)/gi;
export const labelRatio=label=>{const text=String(label||''),mark=(text.match(RATIO)||[]).pop();return mark?mark.match(/\d+/g).join(':'):isVertical(text)?'9:16':isHorizontal(text)?'16:9':'';};
export function doneGuideLines(p){
  const labels=(Array.isArray(p?.finals)?p.finals:[]).map(label=>String(label||''));
  const vertical=labels.some(isVertical),horizontal=labels.some(isHorizontal);
  const lines=[];
  /* GA17(v4-r2): 비율을 모르는 파일 이름에는 9:16을 미루어 말하지 않는다 — 파일 이름이 아직 없는 15초 안내만 세로로 본다. */ if(vertical||p?.pkg==='s15'&&!labels.length)lines.push(t('릴스와 쇼츠: 9:16 세로 파일을 그대로 올려 주세요'));
  if(horizontal)lines.push(t('유튜브: 16:9 가로 파일을 올리고, 첫 3초 장면을 썸네일로 써 보세요'));
  // 비율을 하나도 모를 때는 아래 doneGuide의 한 문장이 자막 없는 판까지 함께 말한다.
  if(p?.clean===true&&lines.length)lines.push(t('상세페이지: 자막 없는 판을 넣고, 꼭 남길 문구는 페이지 글로 적어 주세요'));
  return lines;
}
function doneGuide(p){
  const lines=doneGuideLines(p);
  // 자막 없는 판은 이번 납품에 실제로 담겼을 때만 말하고(195 검수 GC6, 방 모델의 clean) 「있다면」으로 미루지 않는다. 담기지 않은 납품과 옛 방은 그 말을 하지 않는다(P2-7).
  if(!lines.length)return `<div class="sx-done-guide" data-done-guide><p class="sx-small">${esc(p?.clean?t('받으신 파일의 화면 비율에 맞춰 릴스와 쇼츠, 유튜브, 상세페이지에 바로 올려 보세요. 자막 없는 판은 상세페이지에 넣거나 다시 편집할 때 쓰실 수 있어요.'):t('받으신 파일의 화면 비율에 맞춰 릴스와 쇼츠, 유튜브, 상세페이지에 바로 올려 보세요.'))}</p></div>`;
  return `<div class="sx-done-guide" data-done-guide><p class="sx-small">${esc(t('올리실 곳마다 이렇게 쓰시면 좋아요'))}</p><ul class="sx-small">${lines.map(line=>`<li>${prose(line)}</li>`).join('')}</ul></div>`;
}
// 마지막 줄(12-18 · 설계 4절): 서버가 보관 날짜를 약속한 납품이면 그 날짜를 쓴다(납품 칸 · 묶음 안내 글과 같은 날). 진행 중인 인플루언서 광고가 있으면 지금 문장 그대로.
const kmongDone=()=>`<p class="sx-body sx-done-kmong" data-done-kmong>${esc(t('크몽에서 작업물 확인 후 구매확정을 눌러 주세요. 사용해 보신 솔직한 후기는 다음 개선에 큰 도움이 돼요.'))}</p>`;
function doneCard(p){
  const kmong=!!p?.kmong,photo=!!p?.photo;
  const lead=kmong?kmongDone():'';
  const guide=photo?'':doneGuide(p);
  // 끝난 방의 줄(12-25): 상자 안에 상자를 세우지 않는다. 한 줄에 이야기 하나, 누를 것은 그 줄 끝에 하나씩 둔다.
  const next=`<div class="sx-done-row"><p class="sx-body"><b>${esc(photo?t('다음 사진 이어 만들기'):t('다음 편 이어 만들기'))}</b> <span class="sx-small">${prose(photo?t('같은 모델로 다음 사진을 이어 만들 수 있어요. 담당자에게 알려 주세요'):t('이미 만든 모델과 제품 자료 그대로 첫 3초를 바꾸거나, 구매 전 자주 묻는 질문에 답하는 후속편을 이어 만들 수 있어요.'))}</span>${kmong&&!photo?` <span class="sx-small" data-done-reorder>${prose(t('다음 편은 크몽에서 안전결제로 다시 주문해 주시면 같은 자료로 바로 시작해요.'))}</span>`:''}</p><button type="button" class="sx-offer-yes" data-room-do="journal" data-journal-say="${esc(photo?t('다음 사진을 이어 만들고 싶어요.'):t('다음 편을 이어 만들고 싶어요.'))}">${esc(photo?t('다음 사진 묻기'):t('다음 편 묻기'))}</button></div>`;
  const review=p?.askReview?`<div class="sx-done-row" data-done-review><p class="sx-body"><b>${esc(t('작업 이야기 들려주기'))}</b> <span class="sx-small">${prose(t('한 칸만 적으면 돼요. 다음 작업을 다듬는 데 써요.'))}</span></p><button type="button" class="sx-offer-yes" data-action="open-delivery-review">${esc(t('후기 남기기'))}</button></div>`:'';
  // 작품 소개 공개 동의(12-07): 받았다고 알리는 일과 따로 고른다. 고르지 않았으면 두 단추, 골랐으면 지금 고름과 바꾸기.
  const portfolio=p?.portfolio===null||p?.portfolio===undefined?'':p.portfolio?`<p class="sx-small sx-done-portfolio" data-done-portfolio>${esc(p.portfolio==='allow'?t('작품 소개: 공개하신 뒤에 소개해도 좋다고 하셨어요'):t('작품 소개: 소개하지 않을게요'))} <button type="button" class="sx-link" data-action="portfolio-consent" data-value="${p.portfolio==='allow'?'decline':'allow'}">${esc(p.portfolio==='allow'?t('소개하지 말아 주세요'):t('공개하신 뒤에 소개해도 좋아요'))}</button></p>`:`<div class="sx-done-portfolio" data-done-portfolio><p class="sx-small">${prose(t('완성한 광고를 SYNK PULSE 작품으로 소개해도 될까요? (선택)'))}</p><p class="sx-done-next"><button type="button" class="sx-quiet" data-action="portfolio-consent" data-value="allow">${esc(t('공개하신 뒤에 소개해도 좋아요'))}</button> <button type="button" class="sx-quiet" data-action="portfolio-consent" data-value="decline">${esc(t('소개하지 말아 주세요'))}</button></p></div>`;
  // 꾸러미가 선 방(12-18)은 납품 칸의 꾸러미에 같은 실습 줄이 있어 여기서는 그리지 않는다(같은 링크가 두 번 서지 않게).
  const practice=photo||p?.bonus?'':`<p class="sx-small sx-done-practice" data-done-practice>${esc(t('받은 영상으로 인스타나 상세페이지 홍보 문구를 직접 써 보고 싶다면'))} <a class="sx-link" href="${DONE_PRACTICE_URL}" target="_blank" rel="noopener noreferrer">${esc(t('무료 1분 실습 열기'))}</a></p>`;
  return `<section class="sx-done" data-room-in>${lead}${next}${review}${guide}${practice}${portfolio}${p?.people?`<p class="sx-done-next"><button type="button" class="sx-quiet" data-room-go="people">${esc(t('이 영상을 다른 채널에도 실어 보기'))}</button></p>`:''}<p class="sx-small" data-done-keep>${esc(p?.peopleOpen?t('광고가 끝날 때까지 이 방은 열려 있어요. 받은 파일은 따로 보관해 주세요.'):p?.keepDay?t('받으신 파일은 {date}까지 이 방에 보관해요. 따로 저장해 두시면 언제든 쓰실 수 있어요.',{date:p.keepDay}):t('받으신 파일은 언제든 꺼내 쓰실 수 있도록 따로 보관해 주세요.'))}</p></section>`;
}
// 내 제품 광고 진단서 1장(12-07 Track 1): 접수 직후 서버가 만든 1차판, 담당자가 올린 정밀판. 접어 둔 채 요약 한 줄만 보이고 펼치면 세 칸.
// 강점 · 주의 표현 · 첫 3초 글은 서버가 만든 글(저장값)이라 그대로 보이고, 칸 이름 · 면책 고지만 번역한다.
const HOOK_LABEL={empathy:()=>t('공감형'),visual:()=>t('시각 임팩트형'),twist:()=>t('호기심 반전형')};
// 접수 직후 서버가 즉석에서 만든 판은 한국어 글뿐이라 다른 언어의 방에는 그리지 않는다. 손님 언어로 쓴 1차 분석판이나 담당자 확인판이 올라오면 그때 보인다.
// 담당자가 한국어로 확인한 판도 그 손님이 읽을 수 없으니 그리지 않는다(195 핵심 검수 GB10). 조심할 낱말(word)은 손님 글에서 딴 말이라 세지 않는다.
const auditInKorean=a=>{const said=[...a.strengths,...a.risks.flatMap(item=>[item.why,item.suggest]),...a.hooks.map(item=>item.line)].filter(Boolean).join(' ');return (said.match(/[가-힣]/g)||[]).length>(said.match(/[A-Za-z]/g)||[]).length;}; // i18n-skip
function auditCard(a){
  if(locale()!=='ko'&&(!a.ai||auditInKorean(a)))return '';
  const count={strong:a.strengths.length,risk:a.risks.length,hook:a.hooks.length};
  const summary=a.hooks.length?(a.risks.length?t('살릴 강점 {strong}가지, 조심할 표현 {risk}가지, 첫 3초 {hook}가지',count):t('살릴 강점 {strong}가지, 첫 3초 {hook}가지',count))
    :a.risks.length?t('살릴 강점 {strong}가지, 조심할 표현 {risk}가지',count):t('살릴 강점 {strong}가지',count);
  return `<details class="sx-audit" data-room-in data-audit><summary><span class="sx-small">${esc(a.ai?(a.manual?t('내 제품 광고 진단서(담당자 확인)'):t('내 제품 광고 진단서(1차 분석)')):t('내 제품 광고 진단서'))}</span><b class="sx-body">${esc(summary)}</b></summary>
    ${a.strengths.length?`<h3 class="sx-small">${esc(t('살릴 강점'))}</h3><ol class="sx-body">${a.strengths.map(item=>`<li>${prose(item)}</li>`).join('')}</ol>`:''}
    ${a.risks.length?`<h3 class="sx-small">${esc(t('조심할 표현'))}</h3><ul class="sx-small sx-audit-risks">${a.risks.map(item=>`<li><b>${esc(item.word)}</b>${item.why?` ${prose(item.why)}`:''}${item.suggest?` <span>${prose(item.suggest)}</span>`:''}</li>`).join('')}</ul>`:''}
    ${a.hooks.length?`<h3 class="sx-small">${esc(t('첫 3초 도입부'))}</h3><ul class="sx-body sx-audit-hooks">${a.hooks.map(item=>`<li><span class="sx-small">${esc((HOOK_LABEL[item.type]||HOOK_LABEL.empathy)())}</span> ${prose(item.line)}</li>`).join('')}</ul>`:''}
    ${a.note?`<p class="sx-small">${esc(t('페이지 자동 읽기가 제한되어 입력하신 설명 기준으로 진단했어요.'))}</p>`:''}
    <p class="sx-small sx-audit-note">${esc(t('이 진단서는 광고 기획을 돕기 위한 사전 참고용이며 법률 자문이 아닙니다.'))}</p></details>`;
}
// 팀원 · 대표님 읽기 전용 공유 카드(2026-12-07): 승인 · 수정 권한 없이 완성본과 판매 성과만 보여 준다.
export function shareCard(share,{review=false}={}){
  if(!share||typeof share!=='object')return '';
  const url=typeof share.url==='string'?share.url:'';
  const active=!!share.active||!!url;
  const desc=review?t('수정이나 확정 권한 없이 지금 시안과 담당자가 올린 성과 요약만 보여 주는 읽기 전용 링크예요.'):t('수정이나 확정 권한 없이 완성본과 담당자가 올린 판매 결과만 보여 주는 읽기 전용 링크예요.');
  return `<section class="sx-share-card" data-share-card data-room-in aria-label="${esc(t('팀원이나 대표님께 공유'))}">
    <div class="sx-share-card-head">
      <div><h2>${esc(t('팀원이나 대표님께 공유'))}</h2><p class="sx-small">${esc(desc)}</p></div>
      ${url?`<button type="button" class="sx-quiet" data-room-do="customer-share-revoke" data-mutate>${esc(t('공유 닫기'))}</button>`:''}
    </div>
    ${url
      ?`<div class="sx-share-card-row"><input class="sx-share-url" type="text" readonly value="${esc(url)}" aria-label="${esc(t('공유 링크'))}"><button type="button" class="sx-go is-solid sx-share-btn" data-room-do="customer-share-copy" data-url="${esc(url)}"><span>${esc(t('링크 복사'))}</span></button></div>`
      :share.loading
      ?`<p class="sx-small" role="status">${esc(t('공유 링크 상태를 확인하고 있어요.'))}</p>`
      :share.error
      ?`<p class="sx-small" role="alert">${esc(t('공유 링크 상태를 확인하지 못했어요. 새 링크를 만들면 기존 링크가 닫힐 수 있어요.'))}</p><div class="sx-share-card-acts"><button type="button" class="sx-go sx-share-btn" data-room-do="customer-share-retry"><span>${esc(t('다시 확인'))}</span></button><button type="button" class="sx-quiet" data-room-do="customer-share-issue" data-mutate>${esc(t('새 공유 링크 만들기'))}</button></div>`
      :active
      ?`<p class="sx-small sx-share-live">${esc(t('공유 링크가 열려 있어요. 새 링크를 만들면 이전 링크는 바로 닫혀요.'))}</p><div class="sx-share-card-acts"><button type="button" class="sx-go sx-share-btn" data-room-do="customer-share-issue" data-mutate><span>${esc(t('새 공유 링크 만들기'))}</span></button><button type="button" class="sx-quiet" data-room-do="customer-share-revoke" data-mutate>${esc(t('공유 닫기'))}</button></div>`
      :`<div class="sx-share-card-acts"><button type="button" class="sx-go sx-share-btn" data-room-do="customer-share-issue" data-mutate><span>${esc(t('공유 링크 만들기'))}</span></button></div>`}
  </section>`;
}
// 문 방(12-25)의 공유는 카드가 아니라 한 줄이다. 누르면 링크를 만들어 바로 복사하고(app.mjs customer-share-issue), 이미 있으면 복사하거나 닫는다. 하는 일과 권한은 위 카드와 같다.
export function shareLine(share,lead=''){
  if(!share||typeof share!=='object'||share.loading)return lead?`<p class="sx-share-line" data-room-in>${lead}</p>`:'';
  const url=typeof share.url==='string'?share.url:'',one=(label,what,attrs='')=>`<button type="button" class="sx-quiet" data-room-do="${what}"${attrs}>${esc(label)}</button>`;
  const body=url?`${one(t('공유 링크 복사'),'customer-share-copy',` data-url="${esc(url)}"`)}${one(t('공유 닫기'),'customer-share-revoke',' data-mutate')}`:share.error?one(t('공유 링크 다시 확인'),'customer-share-retry'):share.active?`${one(t('새 공유 링크 만들기'),'customer-share-issue',' data-mutate')}${one(t('공유 닫기'),'customer-share-revoke',' data-mutate')}`:one(t('공유 링크 만들기'),'customer-share-issue',' data-mutate');
  return `<p class="sx-share-line" data-share-card data-room-in>${lead}${body}</p>`;
}
// 납품 후 마케팅 추가 서비스 허브(2026-12-07): 기존 영상 납품 방 안에서 판매 추적 · 전환 보강 · 채널 확산 · 월간 관리를 자연스럽게 이어 간다.
const ADDON_STATUS={sent:k('요청함'),reviewing:k('검토 중'),quoted:k('안내 도착'),active:k('진행 중'),done:k('완료'),closed:k('닫힘')};
const addonAmount=n=>n===0?t('무료 포함'):locale()==='en'?`KRW ${n.toLocaleString('en-US')}`:`${n.toLocaleString('ko-KR')}원`; // i18n-skip
const ADDON_CANCELABLE=['sent','reviewing','quoted'];
export function addonsCard(p,{openAddon='',compact=false}={}){
  if(!p?.canAddon)return '';
  const list=Array.isArray(p.addons)?p.addons:[];
  const openCount=list.filter(r=>ADDON_OPEN.includes(r?.status)).length;
  // 누적 기록 20건 한도(GA2)가 동시 진행 4건 한도보다 우선한다 — 20건이 차면 취소·마무리해도 새 요청을 보낼 수 없다.
  const atTotalLimit=list.length>=ADDON_LIMITS.requests;
  const atOpenLimit=!atTotalLimit&&openCount>=ADDON_LIMITS.open;
  const atLimit=atTotalLimit||atOpenLimit;
  const latestOf=id=>{
    const hits=list.filter(r=>r.addonId===id);
    if(!hits.length)return null;
    const open=hits.filter(r=>ADDON_OPEN.includes(r.status)).at(-1);
    if(open)return open;
    // 진행 중 요청이 없으면 가장 최근에 갱신/요청된 완료·닫힘 건을 보여 준다(안내 메모 · 금액 유지).
    return hits.slice().sort((a,b)=>String(a.updatedAt||a.at||'').localeCompare(String(b.updatedAt||b.at||''))).at(-1)||null;
  };
  const storeDefault=typeof p.storeUrl==='string'&&/^https:\/\//i.test(p.storeUrl.trim())?p.storeUrl.trim():'';
  const card=item=>{
    const req=latestOf(item.id),isOpen=req&&ADDON_OPEN.includes(req.status),isDone=req&&req.status==='done',isClosed=req&&req.status==='closed';
    const expanded=!isOpen&&!atLimit&&openAddon===item.id;
    const statusText=req&&ADDON_STATUS[req.status]?t(ADDON_STATUS[req.status]):'';
    const canCancel=isOpen&&ADDON_CANCELABLE.includes(req.status);
    const actBtns=[
      canCancel?`<button type="button" class="sx-quiet" data-room-do="addon-cancel" data-id="${esc(req.id)}" data-name="${esc(t(item.name))}" data-mutate>${esc(t('요청 취소'))}</button>`:'',
      !isOpen&&!atLimit&&!expanded?`<button type="button" class="sx-go is-solid sx-addon-go" data-room-do="addon-open" data-addon="${esc(item.id)}" aria-expanded="false"><span>${esc(isDone||isClosed?t('다시 요청하기'):t('요청하기'))}</span></button>`:'',
    ].filter(Boolean).join('');
    const metaLines=req?[
      Number.isSafeInteger(req.amount)?`<p class="sx-small"><b>${esc(t('안내 금액'))}</b> ${esc(addonAmount(req.amount))}</p>`:'',
      // 다음에 숫자 볼 날(P1-3): 진행 중인 판매 추적 · 월간 점검에 담당자가 잡은 날. 그날 담당자에게 일감이, 손님에게 메일이 간다.
      req.status==='active'&&/^\d{4}-\d{2}-\d{2}$/.test(req.checkDate||'')?`<p class="sx-small" data-addon-check><b>${esc(t('다음 판매 결과 확인일'))}</b> ${esc(dueDay(req.checkDate))}</p>`:'',
      req.staffNote?`<p class="sx-small sx-addon-staff">${esc(req.staffNote)}</p>`:'',
      req.note?`<p class="sx-small">${esc(t('남기신 말: {note}',{note:req.note}))}</p>`:'',
    ].filter(Boolean).join(''):'';
    return `<article class="sx-addon-card${isOpen?' is-open':isDone?' is-done':isClosed?' is-closed':''}" data-addon-card="${esc(item.id)}">
      <div class="sx-addon-top"><span class="sx-addon-badge">${esc(t(item.badge))}</span>${statusText?`<span class="sx-addon-status is-${esc(req.status)}">${esc(statusText)}</span>`:`<span class="sx-addon-price">${esc(t(item.priceHint))}</span>`}</div>
      <h3 class="sx-addon-name">${esc(t(item.name))}</h3>
      <p class="sx-addon-sum">${prose(t(item.summary))}</p>
      ${metaLines?`<div class="sx-addon-meta">${metaLines}</div>`:''}
      ${actBtns?`<div class="sx-addon-act">${actBtns}</div>`:''}
      ${expanded?`<form class="sx-addon-form" data-form="addon-request" data-id="${esc(item.id)}" data-addon="${esc(item.id)}">
        ${item.needsStore?`<label class="sx-field"><span class="sx-small">${esc(t('가게 주소(선택)'))}</span><input type="url" name="storeUrl" maxlength="1000" value="${esc(storeDefault)}" placeholder="https://"></label>`:''}
        <label class="sx-field"><span class="sx-small">${esc(t('원하시는 점(선택)'))}</span><textarea name="note" rows="2" maxlength="500" placeholder="${esc(t('예) 이번 주 안에 적용해 보고 싶어요'))}"></textarea></label>
        <div class="sx-addon-form-act"><button type="submit" class="sx-go is-solid" data-mutate><span>${esc(t('요청 보내기'))}</span></button><button type="button" class="sx-quiet" data-room-do="addon-close" data-addon="${esc(item.id)}">${esc(t('닫기'))}</button></div>
      </form>`:''}
    </article>`;
  };
  // 펼쳐 둘 것(P3-8): 무료 판매 추적과 이 가게에 맞는 두 가지(room-view addonPicks), 그리고 이미 요청한 적이 있는 서비스. 나머지는 「더 보기」에 접어 둔다.
  // 고르는 목록을 모르는 옛 방 모델이면 아홉 가지를 모두 펼친다. 접힌 서비스의 요청 칸을 연 동안에는 접힌 칸도 열어 둔다.
  // 펼친 카드는 방이 고른 차례 그대로 세우고, 그 밖에 요청한 서비스가 뒤를 잇는다(195 핵심 검수 GB7).
  const picks=Array.isArray(p.addonPicks)&&p.addonPicks.length?[...new Set(p.addonPicks)].map(id=>ADDON_CATALOG.find(item=>item.id===id)).filter(Boolean):null;
  const shown=picks?[...picks,...ADDON_CATALOG.filter(item=>!picks.includes(item)&&latestOf(item.id))]:[...ADDON_CATALOG],folded=ADDON_CATALOG.filter(item=>!shown.includes(item));
  const more=folded.length?`<details class="sx-pay-more" data-addon-more${folded.some(item=>item.id===openAddon)?' open':''}><summary class="sx-small sx-link">${esc(t('다른 추가 서비스 {count}가지 더 보기',{count:folded.length}))}</summary><div class="sx-addon-grid">${folded.map(card).join('')}</div></details>`:'';
  const limitNote=atTotalLimit?t('이 방의 추가 서비스 요청 20건이 모두 찼어요. 담당자에게 알려 주세요.'):atOpenLimit?t('진행 중인 추가 서비스 요청 4건이 모두 찼어요. 기존 요청이 마무리되면 새 서비스를 요청하실 수 있어요.'):'';
  return `<section class="sx-addons${compact?' is-compact':''}" data-addons data-room-in aria-labelledby="room-addons-h">
    <div class="sx-addons-head"><h2 id="room-addons-h">${esc(t('이 광고로 손님 더 부르기'))}</h2><p class="sx-small">${esc(t('광고로 얼마나 팔렸는지 보고, 상세페이지를 다듬고, 더 널리 알리는 일까지 이 방에서 맡기실 수 있어요.'))}</p>${limitNote?`<p class="sx-addon-limit" role="status">${esc(limitNote)}</p>`:''}</div>
    <div class="sx-addon-grid">${shown.map(card).join('')}</div>${more}
  </section>`;
}
// 고른 방향: 이름 · 한 문장 · 값 · 받으실 날 · 수정 · 다음 길. 판이 오기 전까지 다시 고를 수 있다.
// road: 「방향 → 글 콘티 → 장면 이미지 → 영상」 줄은 글 콘티를 기다리는 차례에만 맞는다 — 뒤 차례에 칩으로 펼친 카드에는 그리지 않는다.
function chosenCard(d,{road=true}={}){
  const o=d.chosen;
  // 옷 · 머리(11-10): 그때 고른 모델 · 옷 · 머리 한 줄(서버가 기록을 남긴 판만 — 없으면 전처럼).
  const look=d.picked&&d.model?`<p class="sx-small sx-dp-chosen-look">${esc(t('모델 {name}, {look}',{name:nameOf(d.model.name),look:lookLine(d.picked)}))}</p>`:'';
  return `<section class="sx-dp-chosen" data-room-in><p class="sx-small">${esc(t('고르신 방향'))}${d.status==='settled'?`, ${esc(t('담당자와 정함'))}`:''}</p><h2 class="sx-serif">${esc(o.name)}</h2><p class="sx-body">${prose(o.sentence)}</p>${look}${d.note?`<p class="sx-small">${esc(d.status==='settled'?t('담당자와 정한 내용: {note}',{note:d.note}):t('덧붙이신 말: {note}',{note:d.note}))}</p>`:''}${termsOf(d)}${road?`<ol class="sx-dp-road sx-small"><li class="is-done">${esc(t('방향'))}</li><li class="is-now">${esc(t('글 콘티'))}</li><li>${esc(t('장면 이미지'))}</li><li>${esc(t('영상'))}</li></ol>`:''}${d.canPick?`<button type="button" class="sx-quiet" data-room-go="pick">${esc(t('다시 고르기'))}</button>`:''}</section>`;
}
// 되묻기: 칸마다 글로 답하거나 파일을 보낸다. 파일만, 글만 보내도 된다.
function askList(p){return `<ul class="sx-asks" data-room-in>${p.asks.map(item=>`<li><div class="sx-ask-head"><b class="sx-serif">${esc(item.label)}</b>${item.why?`<p class="sx-small">${prose(item.why)}</p>`:''}</div><form class="sx-ask-reply" data-form="ask" data-id="${esc(item.id||'')}"${item.slot?` data-slot="${esc(item.slot)}"`:''}><textarea name="text" rows="1" maxlength="1000" placeholder="${esc(t('글로 답하거나 파일을 보내 주세요'))}" aria-label="${esc(t('{label} 답',{label:item.label}))}"></textarea><div class="sx-ask-tools"><label class="sx-small sx-link"><input type="file" class="sr" name="file" data-ask-file><span data-ask-name>${esc(t('파일 고르기'))}</span></label><button type="submit" class="sx-go" data-mutate><span>${esc(t('보내기',null,'send'))}</span>${arrow}</button></div></form></li>`).join('')}${(p.answered||[]).map(item=>`<li class="is-answered"><div class="sx-ask-head"><b>${esc(item.label)}</b><p class="sx-small">${esc(item.answer||item.fileName||t('파일을 보내 주셨어요.'))}</p></div><span class="sx-small">${esc(t('보냈어요'))}</span></li>`).join('')}</ul>`;}
// 영상 전 첫 확인: 모델을 맡긴 손님에게 저희가 고른 모델을 보여 드린다(2판 ①: 다른 모델은 무대 복도에서 가운데로 데려와 왼쪽 판 주 단추로 정한다 — modelGo).
// 「말로 알려 주세요」 양식(model-say)은 이 카드 아래 그대로다. 펼침은 ui.say(실시간 다시 그리기에도 남는다). 다른 모델을 가운데로 데려오면 제안 모델의 옷 · 머리 줄은 접는다(그 모델 몫이 아니다).
function proposeCard(m,ui={}){
  if(m.looks)seedPropose(m,ui);
  return `<section class="sx-propose" data-room-in>${m.unavailable?`<h2 class="sx-serif">${esc(t('다른 모델을 골라 주세요'))}</h2><p class="sx-body sx-propose-line">${esc(t('이전에 제안된 모델은 현재 선택할 수 없어요. 사진을 눌러 다른 모델을 고르거나 아래에서 말로 알려 주세요.'))}</p>`:`<h2 class="sx-serif">${esc(nameOf(m.name))}</h2><p class="sx-body sx-propose-line">${esc(t(m.line))}</p>`}${m.note?`<p class="sx-small">${prose(m.note)}</p>`:''}${m.looks?proposeLooks(m,ui,!!ui.pick&&ui.pick!==m.id):''}<p class="sx-propose-actions"><button type="button" class="sx-quiet" data-room-do="model-say" aria-expanded="${ui.say?'true':'false'}" aria-controls="room-model-say">${esc(t('말로 알려 주기'))}</button></p>
    <form class="sx-propose-say" id="room-model-say" data-form="model-say" data-model-say${ui.say?'':' hidden'}><label class="sx-field"><span class="sx-small">${esc(t('딱 맞는 모델이 없으면 말로 알려 주세요'))}</span><textarea name="note" rows="2" maxlength="300" required placeholder="${esc(t('예) 조금 더 어린 느낌이면 좋겠어요'))}"></textarea></label><button type="submit" class="sx-go" data-mutate><span>${esc(t('이대로 보내기'))}</span>${arrow}</button></form></section>`;
}
// 고객 방과, 영상 확인 · 납품의 단계 낱말 줄에 같이 쓴다.
// onPersona({decision,button}) · onPersonaFiles(purpose,files): 고객 전용 인물 카드(판 3)의 승인 단추와 사진 보내기 — 부른 쪽(app.mjs)이 서버에 보낸다.
// onKeep() · onMyModels(): 판 4 「내 모델로 모아 두기」와 「내 모델 열기」(persona-view personaKeep). onBrief(): 지난 결정 줄의 의뢰서 칩(의뢰서 서랍).
// 같은 소식을 한 화면에 두 번 적지 않는다(11-21 다듬기, 2판 ①에서 방 뿌리 data-room-a로 옮김): 무대에 선 소식 그림은 나눈 말의 그 줄에서 접는다(is-on-shelf).
// 나눈 말은 서랍이라(2판 ①) 담당자 한마디가 보여도 그 줄의 글을 한 줄로 접지 않는다.
// 손님이 나눈 말의 그 줄로 가자고 한 소식(「나눈 말에서 보기」 · 「소식 보기」 · 알림)은 접지 않는다 — 운영설계 9절 물음 3 「일지는 그대로 전문을 둔다」.
// app.mjs openJournal이 부르고, 이 화면이 떠 있는 동안 기억한다(다시 그려도 그 줄은 전문과 그림 그대로).
const wholeRows=new Set();
export function keepWhole(id){if(!id)return;wholeRows.add(id);for(const row of document.querySelectorAll('.sx-j-row'))if(row.dataset.journalId===id)row.classList.remove('is-on-shelf');}
function tidyEcho(host){
  const rowOf=id=>id?Array.from(host.querySelectorAll('.sx-journal [data-journal-id]')).find(node=>node.dataset.journalId===id):null;
  // 제작 띠의 넘기기 판이 있는 방은 무대 소식이 판 아래 감춰지기도 해서 일지 줄을 접지 않는다 — 게시된 자료는 일지에서 늘 연다(구현 검수 A7).
  const stage=host.querySelector('.sx-room-stage'),news=stage&&!stage.querySelector(':scope>.sx-make-panel')?stage.querySelector(':scope>[data-room-news]'):null;
  const shelf=rowOf(news?.dataset.roomNews);if(shelf&&!wholeRows.has(shelf.dataset.journalId))shelf.classList.add('is-on-shelf');
}
// 무대가 영상 없이 그림만 둘 때: 움직임 줄이기 · 데이터 절약(3G 포함) · 문서 load 전(1판 복도와 같은 규칙). 숨은 탭은 띠가 스스로 멈춘다.
const stageStill=()=>reduced()||slowData()||!pageLoaded();
// 무대 붙이기: 복도 · 한 명 띠를 붙이고(다시 그려 옮겨 낀 옛 띠는 그대로 걷는다 — hall.mjs가 이미 붙인 노드는 다시 붙이지 않는다),
// 지금 그림을 못 받으면 다음 대체 그림(<template data-stage-next>)을 꺼내 끼운다. 마지막은 멈춘 복도라 무대가 비지 않는다.
function mountStage(host){
  const stage=host.querySelector('[data-room-stage]');if(!stage)return;
  sweepHalls();
  const halls=()=>{
    stage.querySelectorAll('.sx-room-hall [data-hall]').forEach(box=>mountHall(box,{items:hallItems(),auto:false,still:()=>true,quiet:()=>true}));
    stage.querySelectorAll('[data-hall-key^="models:"]').forEach(box=>{
      const ids=[...new Set([...box.querySelectorAll('[data-hall-id]')].map(el=>el.dataset.hallId).filter(Boolean))];
      mountHall(box,{items:hallModels(ids.length?ids:rosterWith().map(item=>item.id)),auto:false,center:true,still:stageStill});
    });
    stage.querySelectorAll('[data-hall-one]').forEach(box=>mountOne(box,{still:stageStill}));
  };
  const next=()=>{
    const later=stage.querySelector(':scope>template[data-stage-next]');if(!later)return;
    for(const node of [...stage.childNodes])if(node!==later&&!(node.matches?.('template[data-stage-next]')))node.remove();
    stage.prepend(later.content.cloneNode(true));later.remove();watch();halls();
  };
  // 지금 그림(무대 맨 앞 그림 · 한 명 띠의 그림)이 깨지면 다음으로. 이미 깨진 채 붙었으면(옮겨 낀 노드 · 캐시) 바로 넘긴다.
  const watch=()=>{
    if(!stage.querySelector(':scope>template[data-stage-next]'))return;
    const img=stage.querySelector(':scope>img.sx-q-fill,:scope>[data-hall-one] .sx-hall-strip>img');if(!img)return;
    if(img.complete&&img.naturalWidth===0&&img.getAttribute('src')){next();return;}
    img.addEventListener('error',next,{once:true});
  };
  watch();halls();
}
// 복사 줄(12-24): 누른 줄의 알약만 「복사했어요」로 바뀌었다가 돌아온다. 복사가 막힌 브라우저면 값을 골라 두어 길게 눌러 복사할 수 있게 한다.
// 값은 <b>에, 무엇을 복사했는지 읽어 줄 이름이 따로 있으면 [data-copy-name]에 둔다(답변 목록 창은 물음이 이름이다).
export function copyRow(button,host){
  const label=button.querySelector('[data-label]'),say=host.querySelector('[data-copy-say]'),name=button.querySelector('[data-copy-name]')||button.querySelector('b');if(!label)return;button.copyText??=label.textContent;
  copyOut(button.dataset.copy||'').then(()=>{
    label.textContent=t('복사했어요');button.dataset.copied='';buzz('tick');if(say)say.textContent=`${name?.textContent||''} ${t('복사했어요')}`.trim();
    clearTimeout(button.copyTimer);button.copyTimer=setTimeout(()=>{label.textContent=button.copyText;delete button.dataset.copied;},1800);
  },()=>{const value=button.querySelector('b');if(value){const range=document.createRange();range.selectNodeContents(value);const picked=getSelection();picked?.removeAllRanges();picked?.addRange(range);}else label.textContent=t('복사하지 못했어요');if(say)say.textContent=t('복사하지 못했어요. 길게 눌러 복사해 주세요.');});
}
export function mountRoom(root,{animate=true,onGo,onEdit,onContact,onModel,onFiles,onForm,onPaper,onPersona,onPersonaFiles,onKeep,onMyModels,onBrief,onDoor,onSave,ui={}}={}){
  const host=root.querySelector('.sx-room,.sx-shell,.sx-draft');if(!host)return {unmount(){}};
  // 휴대폰 단계 띠: 지금 단계가 화면 안에 오게 띠만 민다.
  const steps=host.querySelector('.sx-steps-run'),current=steps?.querySelector('.is-now');
  if(current&&steps.scrollWidth>steps.clientWidth)steps.scrollLeft=current.offsetLeft-(steps.clientWidth-current.offsetWidth)/2;
  const roomA=host.matches('.sx-room[data-room-a]'),roomTitle=host.matches('.sx-room')?host.querySelector('[data-room-title]'):null;
  if(roomA){tidyEcho(host);mountStage(host);}
  if(roomA)mountMake(host);
  // 방의 문: 자리가 없는 화면(1차안, 맞춤 인물, 모델 복도)에서는 장면을 쉬게 한다.
  // 문을 열거나 누르면 상영(premiere.mjs)이다. 끝난 자리의 답은 영상 화면의 의견과 승인으로 잇는다(onDoor가 없는 예시에서는 영상 화면으로만 간다).
  const door=mountDoor(host,{animate,onOpen:spec=>spec.shut==='gift'?gift():screen(true),onLook:()=>{if(door.spec.pieces.find(item=>item.id===door.stage.id)?.rows)onDoor?.('list');else screen(false);},onPick:piece=>{
    if(piece)seenPieces.add(piece.id);
    const button=piece?.keep?host.querySelector('[data-gate-keep]'):null;if(button&&button.dataset.gateKeep!==piece.id)aimKeep(button,piece.id,piece.keep);
  }});
  if(door?.spec.kind==='way')mountWay(host,door,{animate});
  resumeKeep(host);
  // 선물 문: 문짝이 옆으로 서는 동안 안에서 선물이 처음부터 돌기 시작하고, 조금 뒤 글과 띠와 담기가 선다.
  function gift(){
    const {stage}=door,film=stage.film;if(film){try{film.currentTime=0;}catch{}}
    stage.open(()=>{},{stiffness:34,damping:9.5});setTimeout(()=>{if(onDoor)onDoor('gift');},reduced()?0:420);
  }
  // onSave: 둘러보기 예시는 파일을 저장하지 않고 말로 알려 준다. asked: 앱 안 화면이 저장 창을 거듭 거절하면 「한 번 더 누르면」만 되풀이하지 않고 다른 브라우저로 여는 줄을 세운다.
  let asked=0;
  async function keep(button){
    if(onSave){onSave(button);return;}
    const spec=door?.spec,piece=spec?.pieces.find(item=>item.id===button.dataset.gateKeep),files=piece?.files||[];
    if(piece?.rows){onDoor?.('list');return;} // 답변은 담는 것이 아니라 목록 창에서 하나씩 복사한다
    if(piece?.copy){try{await copyOut(piece.copy);buzz('set');tellKeep(button,t('복사했어요'));}catch{tellKeep(button,t('복사하지 못했어요. 길게 눌러 직접 복사해 주세요'));}return;}
    if(!files.length)return;
    const own=!piece.kind||piece.kind==='own',result=await keepWith(button,files,{key:piece.id,embedded:embedded()});
    if((result==='failed'||result==='again'&&++asked>1)&&embedded())(button.ownerDocument||document).querySelector('[data-gate-out]')?.removeAttribute('hidden');
    if(result!=='kept'&&result!=='sent')return;
    buzz('done');if(own&&spec.keepKey){markSeen(spec.project,{kept:spec.keepKey,how:result});onDoor?.('kept',{result,above:premiereOpen()});} // above: 저장하는 동안 완성본을 크게 보고 계신다
  }
  // to: 곧바로 갈 자리. ask는 답 고르기, notes는 고칠 곳 짚기, send는 모은 것 보내기. 고친 영상을 처음 열면 고친 곳부터 보인다(fixed).
  function screen(first,to=''){
    if(!door)return;const {kind,state,version}=door.spec,film=kind==='film',asks=film&&state==='review',stills=kind==='cuts'&&state==='images'&&!!onDoor;
    premiere(door,{first,direct:!!to,title:asks?t('어떠셨어요?'):'',
      begin:show=>to==='ask'?(show.film?.duration&&(show.film.currentTime=show.film.duration*.84),show.finish(),true):!!(to||first&&asks&&host.dataset.fixed)&&!!onDoor?.(to||'fixed',{versionId:version,show,first}),
      extras:()=>asks&&onDoor&&host.dataset.fixed?[{id:'fixed',label:t('고친 곳만 보기')}]:[],answers:asks?[{id:'notes',label:t('고칠 곳이 있어요')},{id:'approve',label:t('이대로 좋아요'),solid:true}]:[],aside:asks||stills?{id:'notes',label:t('이 장면 고치기')}:null,
      onAnswer:(id,show)=>{if(onDoor)onDoor(id,{versionId:door.spec.version,show});else{show.close({quiet:true});onGo?.('review',{versionId:door.spec.version});}},
      // 한 장면도 못 보고 닫으셨으면(영상이 오지 않았다) 본 것으로 치지 않는다: 문이 다시 닫혀 서고 「영상 보기」가 그대로 남는다.
      onClosed:({quiet,seen})=>{if(first&&film&&seen===false)markSeen(door.spec.project,{film:''});onDoor?.('closed',{first,quiet});}});
  }
  bindLightbox(host.ownerDocument);syncLightbox(host.ownerDocument);
  if(animate&&host.matches('.sx-room')){
    if(roomTitle)revealWords(roomTitle,{delay:60});
    riseAll(host.querySelectorAll('[data-room-in]'),{start:140});
  }
  // 무대 바탕의 소식 클립은 위 규칙(playStageFilms)으로 — 제작 중 방은 mountMake가 이미 맞췄다. 그 밖의 방 클립(시안 등)은 전과 같이 하나만.
  const newsFilms=stageFilms(host.querySelector('[data-room-stage]'));
  if(newsFilms.length){if(!(roomA&&host.querySelector('[data-make]')))playStageFilms(newsFilms,false);}
  else{const film=host.querySelector('[data-room-film]');if(film&&!reduced())film.play?.().catch(()=>{});else if(film)holdPoster(film);}
  // 무대에서 누르면 열리는 그림(시안 · 최종본 · 장면 이미지): 누르는 자리를 그림과 같은 자리 · 크기로 둔다(그림은 제 비율이라 칸보다 좁다). 크기가 바뀔 때마다 다시 잰다 — 지켜보는 것은 그림 노드라 다시 그리면 함께 사라진다.
  // 설명 줄도 그림 바로 아래에 둔다 — 가로 영상은 칸보다 낮아 칸 바닥의 설명이 떨어져 보였다(12-05 검수).
  const playMark=roomA?host.querySelector('.sx-room-stage>.sx-room-play'):null,printed=playMark?host.querySelector('.sx-room-stage>.sx-q-fill'):null,printedCap=printed?.parentElement.querySelector(':scope>.sx-room-cap');
  if(printed){const place=()=>{for(const [name,value] of [['l',printed.offsetLeft],['t',printed.offsetTop],['w',printed.offsetWidth],['h',printed.offsetHeight]])playMark.style.setProperty(`--play-${name}`,`${value}px`);printedCap?.style.setProperty('--cap-top',`${printed.offsetTop+printed.offsetHeight+6}px`);};place();if(typeof ResizeObserver==='function')new ResizeObserver(place).observe(printed);printed.addEventListener(printed.matches('video')?'loadedmetadata':'load',place,{once:true});}
  host.querySelectorAll('video[data-hold]').forEach(video=>holdPoster(video));
  // 모델 제안 차례(2판 ①): 무대 복도에서 가운데로 데려온 모델은 ui.pick에 두고(실시간 다시 그리기에도 남는다) 왼쪽 판 주 단추만 그 모델로 바꿔 그린다. 보내지 않는다.
  // 제안 모델을 지금 고를 수 없는 방(propose-key가 unavailable:)은 가운데로 데려온 모델이 곧 고른 모델이다.
  const unavailable=host.matches('[data-propose-key^="unavailable:"]');
  const proposal=unavailable?'':host.matches('[data-propose-key]')?host.querySelector('[data-room-look]')?.dataset.model||host.querySelector('[data-hall-key^="models:"]')?.dataset.hallKey.split(':')[1]||'':'';
  host.addEventListener('sx-hall-pick',event=>{
    if(!proposal&&!unavailable)return;const id=event.detail?.id||'';ui.pick=id===proposal?'':id;
    const go=host.querySelector('[data-room-pick-go]'),m=unavailable?{id:'',unavailable:true}:modelCard(proposal);if(go&&m){const box=document.createElement('div');box.innerHTML=modelGo(m,ui);go.replaceWith(box.firstElementChild);}
    const looks=host.querySelector('[data-room-look]');if(looks)looks.hidden=!!ui.pick;
  });
  // 모델 제안 카드의 옷 · 머리(사진 상품): 누르면 고르고 다시 누르면 맡김. 사진을 못 받으면 사진만 숨기고 이름은 남긴다(글로는 늘 고를 수 있게).
  // 처음 값: 그릴 때 누른 채로 그린 칸(앞서 정한 값)을 읽는다 — 다시 그릴 때는 ui에 이미 고르던 값이 있다.
  const lookBoxEl=host.querySelector('[data-room-look]'),lookNow=()=>lookOf(lookBoxEl.dataset.model,ui);
  if(lookBoxEl)for(const key of ['outfit','hair'])if(ui[key]===undefined)ui[key]=lookBoxEl.querySelector(`[data-room-look-pick="${key}"][aria-pressed="true"]`)?.dataset.value||'';
  function syncRoomLooks(){
    const now=lookNow(),any=!!(now.outfit||now.hair),text=lookSum(now);ui.outfit=now.outfit;ui.hair=now.hair;
    lookBoxEl.querySelectorAll('[data-room-look-pick]').forEach(button=>{const on=now[button.dataset.roomLookPick]===button.dataset.value;button.classList.toggle('is-on',on);button.setAttribute('aria-pressed',on?'true':'false');});
    const sum=lookBoxEl.querySelector('[data-room-look-sum]'),hint=lookBoxEl.querySelector('[data-room-look-hint]');if(sum){sum.textContent=text;sum.title=text;}if(hint)hint.hidden=any;lookBoxEl.querySelector('.sx-dp-look-say')?.classList.toggle('is-picked',any);
  }
  lookBoxEl?.querySelectorAll('.sx-dp-pic img').forEach(img=>img.addEventListener('error',()=>{img.hidden=true;},{once:true}));
  host.addEventListener('click',event=>{
    if(event.target.closest('[data-journal],.sx-j-scrim'))return;
    if(door&&event.target.closest('[data-gate-open]')&&door.spec.shut){door.open();return;}
    if(door&&event.target.closest('[data-gate-look]')){screen(false);return;}
    const to=door&&event.target.closest('[data-gate-to]')?.dataset.gateTo;
    if(to&&(onDoor||to==='ask')){if(to==='make')onDoor('make',{unseen:door.spec.pieces.filter(piece=>!seenPieces.has(piece.id)).length});else screen(false,to);return;}
    const keeping=event.target.closest('[data-gate-keep]');if(keeping){void keep(keeping);return;}
    const go=event.target.closest('[data-room-go]');if(go){if(!go.disabled)onGo?.(go.dataset.roomGo,{versionId:go.dataset.version||''});return;}
    const lookPick=lookBoxEl&&event.target.closest('[data-room-look-pick]');
    if(lookPick){const key=lookPick.dataset.roomLookPick;ui[key]=ui[key]===lookPick.dataset.value?'':lookPick.dataset.value;syncRoomLooks();return;}
    const model=event.target.closest('[data-room-model]')?.dataset.roomModel;if(model){onModel?.({modelId:model});return;}
    const button=event.target.closest('[data-room-do]'),what=button?.dataset.roomDo;if(!what)return;
    if(what==='persona-approve'){onPersona?.({decision:'approve',button});return;}
    if(what==='keep'){if(!button.disabled)onKeep?.();return;}
    if(what==='my-models'){onMyModels?.();return;}
    if(what==='edit')onEdit?.();
    // 결제 안내 카드의 접수 번호 복사(판 4) · 계좌 안내 복사(2026-12-07).
    if(what==='copy-number'){const number=button.dataset.number||'';const done=()=>{button.textContent=t('복사했어요');};copyOut(number).then(done,()=>{});return;}
    if(what==='copy-guide'){const guide=button.dataset.guide||'';const done=()=>{button.textContent=t('복사했어요');};copyOut(guide).then(done,()=>{});return;}
    if(what==='copy-row'){copyRow(button,host);return;}
    if(what==='contact')onContact?.();
    // 준비 칸(바뀐 내용 · 준비 자료 · 납품 규격): 같은 화면에 있으면 그리로, 아니면(영상 화면) 부른 쪽이 방으로 옮겨 보인다.
    if(what==='paper'){const box=host.querySelector(`[data-paper-for="${CSS.escape(button.dataset.paper||'')}"]`);if(box){box.scrollIntoView({block:'start',behavior:reduced()?'auto':'smooth'});}else onPaper?.(button.dataset.paper||'');}
    // 옷 · 머리 줄을 그린 카드에서는 두 칸을 늘(빈 값 = 맡김이라도) 함께 보낸다 — 줄이 없으면(영상 상품 · 옛 서버) 칸을 보내지 않는다.
    if(what==='model-accept')onModel?.({accept:true,...(lookBoxEl?(now=>({outfit:now.outfit,hair:now.hair}))(lookNow()):{})});
    if(what==='looks'&&lookBoxEl){const panel=lookBoxEl.querySelector('[data-room-looks]');ui.looks=!ui.looks;panel.hidden=!ui.looks;button.setAttribute('aria-expanded',ui.looks?'true':'false');button.textContent=ui.looks?t('접기'):t('직접 고르기');if(ui.looks)play(panel,[{opacity:0},{opacity:1}],{duration:320});}
    // 지난 결정 줄(2판 ①): 의뢰서 칩은 의뢰서 서랍을, 모델 · 방향 칩은 고른 방향 카드를 편다(칩 여럿이 같은 카드를 가리킨다 — 눌린 상태를 함께 맞춘다).
    if(what==='brief'){onBrief?.(button);return;}
    if(what==='fold'){const card=host.querySelector('#'+CSS.escape(button.getAttribute('aria-controls')||''));if(!card)return;card.hidden=!card.hidden;host.querySelectorAll(`[data-room-do="fold"][aria-controls="${card.id}"]`).forEach(chip=>chip.setAttribute('aria-expanded',card.hidden?'false':'true'));if(!card.hidden)play(card,[{opacity:0},{opacity:1}],{duration:320});return;}
    // 「말로 알려 주기」: 모델 카드 아래 양식을 편다(펼침은 ui.say — 다시 그려도 남는다).
    if(what==='model-say'){const form=host.querySelector('[data-model-say]');if(!form)return;ui.say=form.hidden;form.hidden=!ui.say;button.setAttribute('aria-expanded',ui.say?'true':'false');if(ui.say)form.querySelector('textarea')?.focus({preventScroll:false});}
  });
  // 예시(앱 밖)에서만 쓴다. 실제 앱은 문서 전체의 폼 처리기가 받는다.
  if(onForm)host.addEventListener('submit',event=>{event.preventDefault();onForm(event.target);});
  const fileName=input=>{input.closest('label').querySelector('[data-ask-name]').textContent=input.files[0]?.name||t('파일 고르기');};
  host.querySelectorAll('[data-ask-file]').forEach(fileName);
  host.addEventListener('change',event=>{
    if(event.target.matches('[data-ask-file]'))fileName(event.target);
    if(event.target.matches('[data-room-file]')&&event.target.files.length){const list=[...event.target.files];event.target.value='';onFiles?.(list);}
    if(event.target.matches('[data-persona-file]')&&event.target.files.length){const list=[...event.target.files],purpose=event.target.dataset.personaFile;event.target.value='';onPersonaFiles?.(purpose,list);}
  });
  // 인물 카드의 고칠 점 칸에 글이 있으면 승인 단추 위에 「먼저 보내 주세요」를 보인다(다시 그린 뒤 되살린 글에도 — app.mjs restore가 그린 뒤 채운다).
  // 막힌 동안 승인 단추는 흐리게(aria-disabled) 두되 누를 수는 있다 — 누르면 왜 막혔는지 알리고 그 칸으로 데려간다(app.mjs personaDecide).
  const holdSync=()=>{const area=host.querySelector('form[data-form="persona-changes"] textarea'),hold=host.querySelector('[data-persona-hold]'),held=!!area?.value.trim(),go=host.querySelector('[data-room-do="persona-approve"]');if(hold)hold.hidden=!held;if(go){go.classList.toggle('is-held',held);if(held)go.setAttribute('aria-disabled','true');else go.removeAttribute('aria-disabled');}};
  holdSync();host.addEventListener('input',event=>{if(event.target.closest?.('form[data-form="persona-changes"]'))holdSync();});
  return {unmount(){}};
}

// ── 1차안: 글 콘티(영상 전 확인 2/3) · 장면 이미지(3/3) · 사진 상품의 첫 장 ──
// 하늘 한 벌(2026-12-04, 설계 docs/디자인/PULSE고객앱_다시짓기_20261203/하늘_짓기.md 「방」): 방 틀(data-room-a) 그대로 왼쪽은 글과 큰 그림, 오른쪽 유리 판은 장면 목록.
// 목록 한 줄에 작은 그림 · 내용 · 말 · 화면 글자와 「좋아요 · 고칠 곳」이 같이 있어 한 장씩 넘기지 않고도 답한다. 판 아래 단추 줄은 늘 보인다(고칠 곳이 있으면 「고칠 곳 n개 보내기」).
// 글 콘티는 같은 목록에 그림 대신 번호가 서고, 왼쪽에는 고르신 방향의 그림이 선다. 휴대폰은 작은 그림을 누르면 화면 가득 본다.
// 담당자와 나눈 말은 머리 「나눈 말」이 여는 서랍이다(views.mjs journalOf 'drawer' — 옛 왼쪽 단 side를 거뒀다). 보내는 동작 · 확인 창 · 환불 안내 확인은 그대로(app.mjs mountDraftScreen).
const moment=value=>`${Math.floor(value/60)}:${pad(Math.floor(value%60))}`;
// 사진 상품의 첫 장(2026-11-12 — 그림이 붙은 판, d.photo): 첫 장으로 방향을 맞추는 판이라 초 · 「영상 전 확인」 · 움직임 안내가 없다 — 「첫 장 · 장」 말로.
// 글만 든 판은 사진 상품이어도 방 · 일지와 같이 「글 콘티」 말 그대로다(같은 판을 두 이름으로 부르지 않는다).
const draftKind=d=>{const script=d.cuts.every(cut=>!cut.src);return {script,photo:!!d.photo&&!script};};
const draftLocked=d=>d.approved?t('이 판은 확인을 마쳤어요.'):d.feedbackAt?t('보내 주신 의견을 반영하고 있어요. 새 판이 오면 알려 드려요.'):'';
const decideNote=(d,photo)=>photo?t('첫 장을 보고 의견을 남겨 주세요.'):t('컷을 하나씩 보고 의견을 남겨 주세요.');
// 지난 결정 아이콘 줄(1차안): 의뢰서(서랍) · 모델(옆에 「다른 모델로 바꾸기」 — 글 콘티를 확인하기 전, 지금 조건) · 방향 · 글 콘티(장면 이미지 판에서만 — 확인함, 따로 받지 않았으면 「장면 이미지와 함께」) · 결제.
function draftFolds(d,room,{script,locked}){
  const status=(ico,label,value,cls=' is-done')=>`<span class="sx-fold is-status${cls}"><span class="sx-fold-ico">${ico}</span><span class="sx-fold-t"><small>${esc(label)}</small><span>${esc(value)}</span></span></span>`;
  const out=[`<button type="button" class="sx-fold" data-room-do="brief" aria-controls="room-brief-box" aria-expanded="false"><span class="sx-fold-ico">${HEAD_ICON.brief}</span><span class="sx-fold-t"><small>${esc(t('의뢰서'))}</small><span>${esc(t('보기',null,'fold'))}</span></span></button>`];
  // 모델 칩의 그림: 고른 옷이 있으면 그 옷 사진(옷 · 머리 한 줄이 아래에 선다), 없으면 얼굴.
  if(d.model)out.push(status(`<img src="${esc(d.look?.outfitSrc||d.model.image)}" alt="" loading="lazy" decoding="async">`,t('모델'),nameOf(d.model.name)));
  else if(d.persona)out.push(status(d.persona.image?`<img src="${esc(d.persona.image)}" alt="" loading="lazy" decoding="async">`:FOLD_ICON.look,t('인물'),d.persona.name));
  const dir=room?.direction?.chosen;if(dir){const src=stageSrc(dir.src);out.push(status(src?`<img src="${esc(src)}" alt="" loading="lazy" decoding="async">`:FOLD_ICON.look,t('방향'),dir.name));}
  if(!script&&!d.photo){const at=room?.rounds?.script?.at;out.push(status(FOLD_ICON.script,t('글 콘티'),(FOLD_AT[at]||FOLD_AT.done)(),at&&at!=='done'?'':' is-done'));}
  if(room?.payStatus==='confirmed')out.push(status(FOLD_ICON.pay,t('결제'),t('확인됨',null,'fold')));
  const recast=d.model&&script&&!locked?`<button type="button" class="sx-quiet sx-draft-recast" data-draft-do="recast">${esc(t('다른 모델로 바꾸기'))}</button>`:'';
  return `<div class="sx-folds sx-draft-folds" role="group" aria-label="${esc(t('지난 결정'))}" data-room-in>${out.join('')}</div>${d.look||recast?`<p class="sx-small sx-draft-look">${d.look?`<span>${esc(lookLine(d.look))}</span>`:''}${recast}</p>`:''}`;
}
// 장면 목록의 한 줄: 작은 그림(누르면 크게 선다) · 내용 · 말 · 화면 글자, 그 아래 「좋아요 · 고칠 곳」과 고칠 말 칸. 글 콘티는 그림 자리에 번호만.
// 눌림과 반응 표시(data-state)는 mountDraft가 단다. 잠긴 판은 단추 대신 보내신 표시만 남긴다.
const REACT_ICON={ok:'<svg viewBox="0 0 14 14" aria-hidden="true" focusable="false"><path d="M2.5 7.4l3 3 6-6.6"/></svg>',fix:'<svg viewBox="0 0 14 14" aria-hidden="true" focusable="false"><path d="M2.6 11.4l.7-2.6 6-6 1.9 1.9-6 6z"/></svg>'};
function draftCut(cut,i,{photo,sent,locked,from}){
  const name=esc(cutName(i,cut,sent,photo)),when=photo?'':`<span class="sx-no sx-cut-at">${esc(moment(from))}</span>`;
  const pic=cut.src?`<button type="button" class="sx-cut-pic" data-cut-see aria-pressed="${i===0?'true':'false'}" aria-label="${name}"><img src="${esc(cut.src)}" alt="" loading="lazy" decoding="async">${when}</button>`:`<span class="sx-cut-pic is-no"><b class="sx-no">${i+1}</b>${when}</span>`;
  const react=(what,label)=>`<button type="button" class="sx-react" data-draft-do="${what}" aria-pressed="false">${REACT_ICON[what]}${esc(label)}</button>`;
  const answer=locked?'<p class="sx-small sx-cut-sent" data-cut-sent hidden></p>':`<div class="sx-cut-react" role="group" aria-label="${name}">${react('ok',t('좋아요'))}${react('fix',t('고칠 곳'))}</div><label class="sx-field sx-cut-comment" data-comment hidden><span class="sx-small">${esc(photo?t('이 장에서 무엇을 바꾸면 좋을까요?'):t('이 컷에서 무엇을 바꾸면 좋을까요?'))}</span><textarea rows="2" maxlength="1000" placeholder="${esc(t('예) 강아지가 조금 더 크게 보이면 좋겠어요'))}" data-comment-input></textarea></label>`;
  return `<li class="sx-cut${i===0?' is-on':''}" data-cut="${i}"${sent?` data-state="${esc(sent)}"`:''}>${pic}<div class="sx-cut-body"><p class="sx-cut-what">${prose(cut.what,11)}</p>${cut.say?`<p class="sx-cut-say">${prose(t('「{name}」',{name:cut.say}),9.5)}</p>`:''}${cut.text?`<p class="sx-small sx-cut-word">${esc(t('화면 글자'))} <b>${esc(cut.text)}</b></p>`:''}${answer}</div></li>`;
}
// ── 1차안 꾸러미(12-18 설계 docs/마케팅/PULSE_의뢰흐름_20261104/룩보드_가편집_드라이브_설계_20261218.md): 룩 보드와 가편집 ──
// 장면 목록 위에 칸 둘. 룩 보드는 질감 · 색감 · 조명 · 분위기 그림 격자이고 누르면 검은 바탕에 크게 선다(앞뒤 · 좌우 화살표 · Esc).
// 가편집은 목소리와 음악을 입힌 소리 한 줄이고, 「소리와 함께 보기」가 그 소리를 시계로 장면을 넘긴다(글 콘티 판은 목록의 줄만 옮긴다).
// 칸마다 「좋아요 · 고칠 곳」 하나 — 컷 의견과 함께 보내고(submit_draft_review의 part 항목), 잠긴 판은 보낸 표시만 남긴다.
// 가편집 시계의 한 걸음(시험이 동작을 본다). 소리로 가는 중이면 소리 시각을 쓴다. 소리를 기다리는 동안(메타데이터 전, 고른 자리로 옮기는 중, 재생 시작 전)은
// 세워 둔 시각(held)에 머문다 — 화면이 먼저 가다가 소리가 오면 고른 컷으로 되감기지 않게(구현 검수 GA1 · CA5).
export function draftClockStep({voiced,audio,now,startTime,held}){
  if(!voiced||!audio)return {time:(now-startTime)/1000,wait:false};
  if(audio.readyState>0&&!audio.seeking&&!audio.paused)return {time:audio.currentTime,wait:false};
  return {time:held,wait:true};
}
// 고른 컷이 소리 끝 뒤인지: 길이를 아는 소리만 본다(모르면 메타데이터가 온 뒤 다시 본다).
export const draftPastSound=(audio,from)=>!!audio&&Number.isFinite(audio.duration)&&audio.duration>0&&from>=audio.duration-0.05;
// 소리가 이만큼 나아가지 않으면(정보가 안 오거나, 고른 자리로 못 옮기거나, 재생 도중 자료가 끊기면) 소리 없이 잇는다.
export const DRAFT_SOUND_WAIT=8000;
// 소리가 나아가는지 한 걸음마다 보고, 기다릴 만큼 기다렸으면 true(시험이 동작을 본다). watch={waited,last}에 나아가지 않은 시간을 모아 둔다.
// 한 걸음은 0.5초까지만 센다 — 다른 탭에 다녀온 동안은 화면이 멎어 있었을 뿐 소리를 기다린 것이 아니다.
export function draftSoundGone({voiced,step,held,watch,now}){
  const gap=Math.max(0,Math.min(now-watch.last,500));watch.last=now;
  if(!voiced||(!step.wait&&step.time!==held)){watch.waited=0;return false;}
  watch.waited+=gap;return watch.waited>DRAFT_SOUND_WAIT;
}
// 소리의 pause 신호가 기기 쪽 멈춤(이어폰 단추 · 전화)이면 멈춘 시각, 아니면 null. 화면의 멈춤 단추와 소리 없이 잇기는 playing · voiced를 먼저 내리고,
// 끝까지 난 소리는 ended다. 빠르게 멈췄다 다시 누르면 앞 신호가 늦게 오지만 그때 소리는 이미 다시 가는 중이다(paused가 아니다).
export const draftPausedAt=({playing,voiced,audio,held})=>playing&&voiced&&audio.isConnected&&audio.paused&&!audio.ended?(audio.readyState>0&&!audio.seeking?audio.currentTime:held):null;
// 크게 보기 창 뒤를 잠그거나 푼다: 창에서 body까지 올라가며 형제 노드에 inert를 걸고, 건 것만 기억했다가 푼다(구현 검수 GA3).
export function holdBehind(box,behind,on,body=globalThis.document?.body){
  if(!on){for(const node of behind)node.inert=false;behind.length=0;return behind;}
  for(let el=box;el?.parentElement&&el!==body;el=el.parentElement)for(const node of el.parentElement.children)if(node!==el&&!node.inert&&!node.matches('script,style,link,.notice,#notice')){node.inert=true;behind.push(node);}
  return behind;
}
const lookNames=()=>({texture:t('질감'),color:t('색감'),light:t('조명'),mood:t('분위기')});
const KIT_PARTS=d=>[...(d.board?['look']:[]),...(d.sound?['sound']:[])];
function kitAnswer(part,locked,label){
  if(locked)return '<p class="sx-small sx-cut-sent" data-part-sent hidden></p>';
  const react=(what,text)=>`<button type="button" class="sx-react" data-kit-do="${what}" aria-pressed="false">${REACT_ICON[what]}${esc(text)}</button>`;
  const look=part==='look';
  return `<div class="sx-cut-react" role="group" aria-label="${esc(label)}">${react('ok',t('좋아요'))}${react('fix',t('고칠 곳'))}</div><label class="sx-field sx-cut-comment" data-part-comment hidden><span class="sx-small">${esc(look?t('룩 보드에서 무엇을 바꾸면 좋을까요?'):t('목소리나 음악에서 무엇을 바꾸면 좋을까요?'))}</span><textarea rows="2" maxlength="1000" placeholder="${esc(look?t('예) 색이 조금 더 따뜻했으면 좋겠어요'):t('예) 목소리가 조금 더 차분했으면 좋겠어요'))}" data-part-input></textarea></label>`;
}
function draftKit(d,{locked}){
  const names=lookNames(),out=[];
  if(d.board)out.push(`<section class="sx-kit" data-part="look" aria-label="${esc(t('룩 보드'))}"><div class="sx-kit-head"><h2 class="sx-kit-t">${esc(t('룩 보드'))}</h2><span class="sx-small sx-no">${esc(t('{count}장',{count:d.board.items.length}))}</span></div><p class="sx-small sx-kit-lede">${esc(t('이 결로 만들어요. 질감과 색, 빛의 기준이에요.'))}</p><ul class="sx-kit-grid">${d.board.items.map((item,i)=>`<li><button type="button" class="sx-kit-pic" data-look-see="${i}" aria-label="${esc(t('{aspect} 크게 보기',{aspect:names[item.aspect]}))}"><img src="${esc(item.src)}" alt="" loading="lazy" decoding="async"></button><b class="sx-small sx-kit-aspect">${esc(names[item.aspect])}</b>${item.note?`<span class="sx-small sx-kit-note">${esc(item.note)}</span>`:''}</li>`).join('')}</ul>${kitAnswer('look',locked,t('룩 보드'))}</section>`);
  if(d.sound)out.push(`<section class="sx-kit" data-part="sound" aria-label="${esc(t('가편집'))}"><div class="sx-kit-head"><h2 class="sx-kit-t">${esc(t('가편집'))}</h2><span class="sx-small">${esc(t('목소리와 음악'))}</span></div><p class="sx-small sx-kit-lede">${esc(t('목소리와 음악을 입힌 임시 편집이에요. 완성 영상 전에 소리를 먼저 맞춰요.'))}</p><audio preload="metadata" src="${esc(d.sound.src)}" data-kit-audio></audio><div class="sx-kit-play"><button type="button" class="sx-kit-listen" data-draft-do="listen" aria-pressed="false"><i aria-hidden="true"></i><span data-listen-label>${esc(t('소리와 함께 보기'))}</span></button><span class="sx-small sx-no sx-kit-time" data-kit-time>0:00</span><button type="button" class="sx-quiet" data-draft-do="mute" aria-pressed="false">${esc(t('소리 끄기'))}</button></div><p class="sx-small sx-kit-msg" data-kit-msg role="status" hidden></p>${d.sound.note?`<p class="sx-small sx-kit-note">${prose(d.sound.note)}</p>`:''}${kitAnswer('sound',locked,t('가편집'))}</section>`);
  return out.length?`<div class="sx-kits" data-kits>${out.join('')}</div>`:'';
}
// 룩 보드를 크게 보는 판: 검은 바탕 한 장, 갈래와 설명, 앞뒤 단추. mountDraft가 열고 닫는다.
const LOOK_ARROW={prev:'<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M12.5 4l-6 6 6 6"/></svg>',next:'<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M7.5 4l6 6-6 6"/></svg>'};
const boardBox=d=>d.board?`<div class="sx-look-box" data-look-box role="dialog" aria-modal="true" aria-label="${esc(t('룩 보드'))}" hidden><figure class="sx-look-fig"><img alt="" decoding="async" data-look-big><figcaption class="sx-look-cap"><b data-look-aspect></b><span data-look-note></span><span class="sx-no" data-look-no></span></figcaption></figure>${d.board.items.length>1?`<button type="button" class="sx-look-nav is-prev" data-look-do="prev" aria-label="${esc(t('앞 그림'))}">${LOOK_ARROW.prev}</button><button type="button" class="sx-look-nav is-next" data-look-do="next" aria-label="${esc(t('다음 그림'))}">${LOOK_ARROW.next}</button>`:''}<button type="button" class="sx-look-shut" data-look-do="close">${esc(t('닫기'))}</button></div>`:'';
// 무대: 장면 이미지는 보는 장면을 크게(차례로 보기 · 휴대폰은 누르면 화면 가득), 글 콘티는 고르신 방향의 그림이나 고르신 모델.
// 가편집 소리가 있으면 무대의 재생 단추가 「소리와 함께 보기」다(소리가 시계).
const playName=d=>d.sound?t('소리와 함께 보기'):t('차례로 보기');
function draftStage(d,room,{script,photo}){
  if(!script){const cut=d.cuts[0];return `<div class="sx-cut-view" data-cut-view><img src="${esc(cut.src||'')}" alt="" decoding="async" data-cut-big><p class="sx-cut-line" data-cut-line></p>${photo?'':'<p class="sx-cut-notice" data-cut-notice aria-hidden="true" hidden></p>'}<i class="sx-cut-head" data-head aria-hidden="true"></i>${photo?'':`<button type="button" class="sx-dr-play sx-cut-play" data-draft-do="play"><i aria-hidden="true"></i><span data-play-label>${esc(playName(d))}</span></button>`}<button type="button" class="sx-cut-shut" data-draft-do="shut">${esc(t('닫기'))}</button></div><p class="sx-small sx-room-cap"><b class="sx-no" data-cut-no>1</b> / ${d.cuts.length}${photo?'':` <span class="sx-no" data-tc>0:00</span>`}</p>`;}
  const dir=room?.direction?.chosen,src=stageSrc(dir?.src);
  if(src)return `${stageImg(src)}<p class="sx-small sx-room-cap">${esc(dir.name)}</p>`;
  if(d.persona?.image)return `<img class="sx-q-fill" src="${esc(d.persona.image)}" data-cap alt="" decoding="async"><p class="sx-small sx-room-cap">${esc(d.persona.name)}</p>`;
  return d.model?hallOne(d.model.id):stoppedHall();
}
// room: 그 방의 화면 자료(views.mjs roomInfo — 차례 · 고른 방향 · 결제 · 받으실 날 · 담당자). 예시는 없다(그때 잠긴 판의 차례는 저희 차례).
export function draftView(d,{top='',head='',journal='',room=null}={}){
  const total=d.cuts.reduce((sum,cut)=>sum+cut.seconds,0),{script,photo}=draftKind(d),locked=draftLocked(d);
  // 차례 줄(설계 「잠긴 판」): 확인할 판은 내 차례, 의견을 보낸 판은 저희 차례, 확인을 마친 판은 지금 방의 차례를 따른다(다시 연 판이 결제처럼 손님 차례일 수 있다).
  const turn=!locked?'you':d.feedbackAt&&!d.approved?'us':room?copyOf(room).turn:'us';
  const label=photo?t('첫 장 확인'):script?t('글 콘티 확인'):t('장면 이미지 확인'),step=photo||room?.reopened?'':script?'2/3':'3/3';
  const sentOf=cut=>cut.sent?.react||'';
  const approve=photo?t('이 첫 장대로 진행'):script?t('이대로 장면 이미지 만들기'):t('이대로 제작 시작');
  const lede=locked||(room?.reopened&&['script','images'].includes(room.state)?copyOf(room).text:photo?t('첫 장을 보고 의견을 남겨 주세요. 방향이 맞으면 나머지 장을 만들어요.'):script?t('광고가 남길 한 문장과 컷마다 들어갈 말을 글로 먼저 보내 드려요. 컷마다 「좋아요」나 「고칠 곳」을 눌러 주세요.'):t('컷마다 보고 의견을 남겨 주세요. 괜찮으면 그대로 제작을 시작해요.'));
  const warn=photo?t('첫 장으로 방향을 맞춰요. 의견을 주시면 그 결로 나머지 장을 만들어요.'):script?t('글이 맞으면 컷마다 장면 이미지를 만들어 보여 드려요. 장면 이미지는 그 컷의 첫 화면이라 움직이는 동안 작은 부분은 달라질 수 있어요.'):t('장면 이미지는 그 컷의 첫 화면이에요. 움직이는 동안 작은 부분은 달라질 수 있어요. 제품, 로고, 글자는 실제 파일을 얹고, 글자를 또렷이 읽어야 하는 컷은 멈춘 컷으로 잡아요.');
  // 수정 횟수는 영상이 나온 뒤부터 센다(12-25): 여기서 아끼다 보면 영상이 나온 뒤에 고치게 되고, 그것이 서로에게 더 늦다.
  const free=photo||locked?'':t('수정 횟수는 영상이 나온 뒤부터 세니, 글 콘티와 장면 이미지는 마음 편히 고치셔도 돼요.');
  const facts=photo?withMarks(t('첫 장, {round}판, {count}장',{round:String(d.round),count:d.cuts.length}),{}):withMarks(t('{cuts}컷, {sec}초, {round}판',{count:d.cuts.length,round:String(d.round)}),{cuts:`<span class="sx-no">${d.cuts.length}</span>`,sec:`<span class="sx-no">${tenth(total)}</span>`});
  const due=room?dueLine(room):'';let from=0;
  return `<div class="sx-room sx-draft ${script?'is-script':'is-images'}${photo?' is-photo':''}${locked?' is-locked':''}" data-room-a data-draft data-state="${esc(locked?room?.state||'revise':script?'script':'images')}" data-ratio="${esc(d.ratio||'9:16')}">
    ${head}
    <section class="sx-room-a" data-stage="${script?'script':'cuts'}">
      <div class="sx-room-intro">
        ${top}
        <p class="sx-kicker sx-turn"><i class="${turn==='you'?'is-you':turn==='done'?'is-done':''}" aria-hidden="true"></i>${esc(turn==='you'?t('내 차례'):turn==='done'?t('마쳤어요'):t('저희 차례'))}<span>${esc(label)}${step?` <b class="sx-no">${step}</b>`:''}</span></p>
        <div class="sx-draft-head"><p class="sx-small sx-draft-label">${esc(t('광고가 남길 한 문장'))}</p><h1 class="sx-display sx-draft-line" data-room-title data-draft-title>${esc(d.oneLine)}</h1></div>
        <p class="sx-body sx-room-lead" data-room-in data-draft-lede>${proseLead(lede)}</p>
      </div>
      <div class="sx-room-stage${script?'':' sx-cut-stage'}" data-room-stage>${draftStage(d,room,{script,photo})}</div>
      <div class="sx-room-side">
        <div class="sx-room-main">
          ${d.note?`<figure class="sx-room-say sx-draft-note" data-room-in><blockquote class="sx-body">${prose(d.note)}</blockquote><figcaption class="sx-small"><b>${esc(room?.manager||t('담당자'))}</b></figcaption>${whoMark(room?.manager)}</figure>`:''}
          ${draftKit(d,{locked})}
          <div class="sx-cuts-box"><p class="sx-small sx-cut-facts">${facts}</p>
          <ol class="sx-cuts" data-cuts aria-label="${esc(photo?t('사진 목록'):t('컷 목록'))}">${d.cuts.map((cut,i)=>{const row=draftCut(cut,i,{photo,sent:sentOf(cut),locked,from});from+=cut.seconds;return row;}).join('')}</ol>
          <p class="sx-small sx-draft-warn">${free?`<b>${esc(free)}</b> `:''}${esc(warn)}</p></div>
          ${draftFolds(d,room,{script,locked})}
        </div>
        <div class="sx-room-side-foot">
          ${locked?'':`<div class="sx-room-go sx-draft-go"><button type="button" class="sx-go is-solid" data-draft-do="send" hidden><span>${withMarks(t('고칠 곳 {n}개 보내기'),{n:'<b class="sx-no" data-count>0</b>'})}</span>${arrow}</button><button type="button" class="sx-go is-solid" data-draft-do="approve"><span>${esc(approve)}</span>${arrow}</button></div>`}
          <p class="sx-small sx-draft-progress" data-decide-note>${esc(locked?(d.cuts.some(cut=>cut.sent?.react)||d.board?.sent?.react||d.sound?.sent?.react?t('보내 주신 표시는 그대로 남아 있어요.'):''):decideNote(d,photo))}</p>${due}
        </div>
      </div>
    </section>
    ${journal}
    ${boardBox(d)}
  </div>`;
}
// 컷마다 남긴 의견은 부른 쪽이 쥘 수 있게 state로 받는다(실시간 갱신으로 화면을 다시 그려도 잃지 않게). 룩 보드 · 가편집 칸의 의견은 parts로 따로 받는다.
export function mountDraft(root,d,{animate=true,state:kept,parts:keptParts,at:startAt=0,onChange,onBack,onApprove,onSend,onRecast}={}){
  const host=root.querySelector('.sx-draft');if(!host)return {stop(){},unmount(){}};
  const $=selector=>host.querySelector(selector),{script,photo}=draftKind(d),locked=host.matches('.is-locked');
  // 잠긴 판은 보낸 표시(서버의 컷 의견 — draftModel sent)를, 열린 판은 이 화면에서 남긴 반응을 그린다.
  const state=locked?d.cuts.map(cut=>({react:cut.sent?.react||'',note:cut.sent?.note||''})):kept?.length===d.cuts.length?kept:d.cuts.map(()=>({react:'',note:''}));
  const partList=KIT_PARTS(d),sentPart=part=>(part==='look'?d.board:d.sound)?.sent;
  const parts=Object.fromEntries(partList.map(part=>[part,locked?{react:sentPart(part)?.react||'',note:sentPart(part)?.note||''}:keptParts?.[part]?{react:keptParts[part].react||'',note:keptParts[part].note||''}:{react:'',note:''}]));
  let at=Math.min(startAt,d.cuts.length-1),timer=0,nextTimer=0,playing=false,startTime=0,opener=null;
  // 소리 시계: voiced면 소리의 지금 시각이 장면 시각이다. 소리가 장면 합보다 짧아 끝나면 조용히 이어 가고, 못 읽으면 소리 없이 흐름만 보인다.
  const audio=$('[data-kit-audio]');let voiced=false,voicedFrom=0,held=0,broken=false,lookAt=0,lookOpener=null;
  // 안내는 가편집 칸에 쓴다. 휴대폰에서 그림이 화면을 채운 동안은 그 칸이 뒤에 가리므로 그림 위에도 같은 글을 세운다(읽어 주기는 칸의 글 하나만).
  const say=text=>{for(const box of [$('[data-kit-msg]'),$('[data-cut-notice]')])if(box){box.hidden=!text;box.textContent=text||'';}};
  const rows=[...host.querySelectorAll('[data-cut]')],total=d.cuts.reduce((sum,cut)=>sum+cut.seconds,0),view=$('[data-cut-view]'),big=$('[data-cut-big]');
  const [rw,rh]=String(d.ratio||'9:16').split(':').map(Number),ratio=rw>0&&rh>0?rw/rh:9/16;
  const phone=()=>!!globalThis.matchMedia?.(JOURNAL_SHEET)?.matches;
  host.style.setProperty('--ratio',String(ratio));
  // 큰 그림은 무대 안에서 제 비율로 가장 크게(세로 장면은 높이에, 가로 장면은 폭에 맞춘다). 그림 아래 한 줄(30px)은 몇 번째 장면인지의 자리다.
  function place(){
    const box=view?.parentElement;if(!box)return;
    const wide=Math.max(0,Math.min(box.clientWidth,(box.clientHeight-30)*ratio));
    view.style.setProperty('--view-w',`${Math.round(wide)}px`);view.style.setProperty('--view-h',`${Math.round(wide/ratio)}px`);
  }
  if(animate)riseAll(rows,{start:200,gap:30,y:10});
  const startOf=index=>d.cuts.slice(0,index).reduce((sum,cut)=>sum+cut.seconds,0);
  const moveHead=seconds=>$('[data-head]')?.style.setProperty('--x',String(total?seconds/total:0));
  // 보는 장면: 목록의 그 줄에 표시하고 무대에 크게 세운다. 넓은 화면에서는 판 안의 그 줄이 보이게 판만 굴린다.
  function show(index,{quick=false,scroll=true}={}){
    clearTimeout(nextTimer);const moved=index!==at;at=index;const cut=d.cuts[index];
    rows.forEach((el,i)=>{const on=i===index;el.classList.toggle('is-on',on);el.querySelector('[data-cut-see]')?.setAttribute('aria-pressed',on?'true':'false');});
    if(big&&cut.src){if(big.getAttribute('src')!==cut.src)big.src=cut.src;if(moved&&!quick&&!reduced())play(big,[{opacity:.35},{opacity:1}],{duration:260});}
    const no=$('[data-cut-no]'),tc=$('[data-tc]'),line=$('[data-cut-line]');if(no)no.textContent=String(index+1);if(tc)tc.textContent=moment(startOf(index));if(line)line.textContent=cut.say||'';
    if(moved&&scroll&&!phone())rows[index].scrollIntoView({block:'nearest',behavior:quick||reduced()?'auto':'smooth'});
    if(!playing)moveHead(startOf(index));
    syncReact();
  }
  // 고칠 곳을 적어 두면 주 단추가 「고칠 곳 n개 보내기」로 바뀐다. 의견을 적어 둔 채 제작이 시작되는 일이 없게 한다.
  function syncReact(){
    rows.forEach((el,i)=>{
      const s=state[i],name=cutName(i,d.cuts[i],s.react,photo);
      if(s.react)el.dataset.state=s.react;else delete el.dataset.state;
      el.querySelector('[data-cut-see]')?.setAttribute('aria-label',name);
      if(locked){const box=el.querySelector('[data-cut-sent]');if(box){box.hidden=!s.react;box.textContent=s.react==='fix'?t('고칠 곳을 적어 보내셨어요: {note}',{note:s.note}):s.react==='ok'?t('「좋아요」라고 보내셨어요'):'';}return;}
      el.querySelector('.sx-cut-react').setAttribute('aria-label',name);
      el.querySelectorAll('.sx-react').forEach(button=>{const on=button.dataset.draftDo===s.react;button.classList.toggle('is-on',on);button.setAttribute('aria-pressed',on?'true':'false');});
      const input=el.querySelector('[data-comment-input]');el.querySelector('[data-comment]').hidden=s.react!=='fix';if(input.value!==s.note)input.value=s.note;
    });
    syncParts();
    if(locked)return;
    onChange?.(state,at,parts);
    // 고칠 곳 수와 확인 판정은 컷과 칸을 함께 센다. 「n컷 중 m컷」은 컷만 세고, 컷을 다 봤는데 칸이 남았으면 그 칸을 부른다(카본 설계 검토 A8).
    const partFixes=partList.filter(part=>parts[part].react==='fix'),left=partList.filter(part=>!parts[part].react);
    const fixes=state.filter(item=>item.react==='fix'),count=fixes.length+partFixes.length,blank=fixes.filter(item=>!item.note.trim()).length+partFixes.filter(part=>!parts[part].note.trim()).length,seen=state.filter(item=>item.react).length,cutsDone=seen===d.cuts.length,all=cutsDone&&!left.length;
    const send=$('[data-draft-do="send"]'),approve=$('[data-draft-do="approve"]');
    $('[data-count]').textContent=count;send.hidden=!count;approve.hidden=!!count;
    $('[data-decide-note]').textContent=blank?t('고칠 곳 {total}개 중 {count}개가 비어 있어요. 무엇을 바꾸면 좋을지 적어 주세요.',{total:count,count:blank}):count?t('고칠 곳 {count}개를 모았어요. 보내 주시면 반영한 판을 다시 보여 드려요.',{count}):cutsDone&&left.length?(left.length>1?t('룩 보드와 가편집도 확인해 주세요.'):left[0]==='look'?t('룩 보드도 확인해 주세요.'):t('가편집도 확인해 주세요.')):all?(photo?t('다 확인하셨어요. 이대로 괜찮으면 이 첫 장대로 진행해요.'):script?t('모든 컷을 확인하셨어요. 이대로 괜찮으면 장면 이미지를 만들어요.'):t('모든 컷을 확인하셨어요. 이대로 괜찮으면 제작을 시작해요.')):seen?(photo?t('{total}장 중 {count}장을 확인하셨어요.',{total:d.cuts.length,count:seen}):t('{total}컷 중 {count}컷을 확인하셨어요.',{total:d.cuts.length,count:seen})):decideNote(d,photo);
  }
  // 칸의 반응과 고칠 말 칸, 잠긴 판의 보낸 표시.
  function syncParts(){
    for(const part of partList){
      const box=host.querySelector(`[data-part="${part}"]`),s=parts[part];if(!box)continue;
      if(s.react)box.dataset.state=s.react;else delete box.dataset.state;
      if(locked){const sent=box.querySelector('[data-part-sent]');if(sent){sent.hidden=!s.react;sent.textContent=s.react==='fix'?t('고칠 곳을 적어 보내셨어요: {note}',{note:s.note}):s.react==='ok'?t('「좋아요」라고 보내셨어요'):'';}continue;}
      box.querySelectorAll('[data-kit-do]').forEach(button=>{const on=button.dataset.kitDo===s.react;button.classList.toggle('is-on',on);button.setAttribute('aria-pressed',on?'true':'false');});
      const input=box.querySelector('[data-part-input]');box.querySelector('[data-part-comment]').hidden=s.react!=='fix';if(input.value!==s.note)input.value=s.note;
    }
  }
  const playLabel=on=>{
    const label=$('[data-play-label]');if(label)label.textContent=on?t('멈춤'):playName(d);
    const listen=$('[data-draft-do="listen"]');if(listen){listen.setAttribute('aria-pressed',on?'true':'false');listen.querySelector('[data-listen-label]').textContent=on?t('멈춤'):t('소리와 함께 보기');}
  };
  const clock=time=>putText($('[data-kit-time]'),`${moment(time)} / ${moment(total)}`);
  // 휴대폰: 작은 그림을 누르면 무대가 화면을 채운다(목록 자리는 그대로). 닫기 · 그림 누르기 · Esc로 돌아온다.
  function zoom(on,from=null){
    if(!view||on===(host.dataset.zoom==='true'))return;
    if(on){opener=from;host.dataset.zoom='true';$('.sx-cut-shut')?.focus({preventScroll:true});}
    else{stop();delete host.dataset.zoom;opener?.focus?.({preventScroll:true});opener=null;}
    document.documentElement.classList.toggle('has-cut-zoom',on);
  }
  function stop(){clearTimeout(nextTimer);playing=false;voiced=false;delete host.dataset.playing;cancelAnimationFrame(timer);audio?.pause();$('.sx-dr-play')?.classList.remove('is-playing');playLabel(false);}
  // 소리 없이 이어 갈 때: 지금 시각에서 화면 시계로 넘긴다.
  const silent=(time,message='')=>{voiced=false;startTime=performance.now()-time*1000;if(message)say(message);};
  // 화면을 그 시각에 세운다: 머리 줄 · 시각 · 그 시각의 컷.
  const standAt=time=>{moveHead(time);clock(time);putText($('[data-tc]'),moment(time));let index=d.cuts.length-1;for(let i=0;i<d.cuts.length;i++){if(time<startOf(i+1)){index=i;break;}}if(index!==at)show(index,{quick:true});};
  // 누를 때마다 회차를 새로 센다: 빠르게 멈췄다 다시 누르면 앞 회차의 재생 거절(AbortError)이 늦게 와도 지금 회차를 건드리지 않는다(구현 검수, 카본).
  let run=0;
  function playAll(button=null){
    if(playing){stop();return;}
    if(!$('.sx-dr-play')&&!audio)return;
    const mine=++run;
    if(phone()&&view)zoom(true,button||$('.sx-dr-play')||$('[data-draft-do="listen"]'));
    playing=true;host.dataset.playing='true';$('.sx-dr-play')?.classList.add('is-playing');playLabel(true);say('');
    const from=startOf(at);startTime=performance.now()-from*1000;
    // 미리 읽다가 소리를 못 불러온 판은 누를 때마다 한 번 더 불러 본다. 또 못 읽으면 error가 소리 없이 잇고 알린다(구현 검수 CA1, 구현 검수 GA4).
    // 소리가 컷 합보다 짧아 고른 컷이 소리 끝 뒤면 처음부터 소리 없이 잇는다(CA2).
    if(audio&&broken){broken=false;try{audio.load();}catch{}}
    const past=draftPastSound(audio,from);
    if(audio&&!broken&&!past){
      voiced=true;voicedFrom=from;
      try{audio.currentTime=from;}catch{}
      // 길이를 아직 모르는 소리(메타데이터 전): 길이를 안 뒤 고른 컷 자리로 옮기고, 소리 끝 뒤면 소리 없이 잇는다.
      if(from>0&&audio.readyState<1)audio.addEventListener('loadedmetadata',()=>{if(mine!==run||!playing||!voiced)return;if(Number.isFinite(audio.duration)&&from>=audio.duration-0.05){audio.pause();silent(from);return;}try{audio.currentTime=from;}catch{}},{once:true});
      audio.play()?.catch?.(error=>{if(mine!==run||!playing||!voiced||error?.name==='AbortError')return;if(error?.name==='NotAllowedError'){silent(from,t('브라우저가 소리 재생을 막아서 소리 없이 흐름을 보여 드려요.'));return;}broken=true;silent(from,t('소리를 불러오지 못했어요. 소리 없이 흐름을 보여 드려요.'));});
    }
    // 소리를 기다리는 동안은 보이던 자리에 세워 두고, 소리가 DRAFT_SOUND_WAIT 동안 나아가지 않으면 그 자리에서 소리 없이 잇는다.
    held=from;const watch={waited:0,last:performance.now()};
    const tick=now=>{const step=draftClockStep({voiced,audio,now,startTime,held}),time=step.time,gone=draftSoundGone({voiced,step,held,watch,now});if(step.wait)startTime=now-held*1000;else held=time;if(gone){broken=true;audio.pause();silent(held,t('소리를 불러오지 못했어요. 소리 없이 흐름을 보여 드려요.'));}if(time>=total){stop();show(0);clock(0);return;}standAt(time);timer=requestAnimationFrame(tick);};
    timer=requestAnimationFrame(tick);
  }
  // 기기 쪽에서 소리를 멈추면 화면도 그 자리에서 멈춘다. 다른 탭에 있어 화면 갱신이 멎은 동안에도 신호는 온다(12-19 검수 GA1).
  audio?.addEventListener('pause',()=>{const time=draftPausedAt({playing,voiced,audio,held});if(time===null)return;if(time<total)standAt(time);stop();});
  audio?.addEventListener('ended',()=>{if(playing&&voiced)silent(Math.max(audio.currentTime||0,voicedFrom));});
  // 소리를 못 읽으면 화면에 보이던 시각(held)에서 소리 없이 잇는다 — 다시 불러오다 실패한 소리의 currentTime(0)으로 처음 컷까지 되감기지 않게(카본 A4).
  audio?.addEventListener('error',()=>{broken=true;if(playing&&voiced)silent(held,t('소리를 불러오지 못했어요. 소리 없이 흐름을 보여 드려요.'));});
  // 다른 소리 · 영상이 재생되면 멈춘다.
  const onOtherPlay=event=>{if(playing&&event.target!==audio&&event.target instanceof HTMLMediaElement)stop();};
  document.addEventListener('play',onOtherPlay,true);
  // 룩 보드 크게 보기.
  const box=$('[data-look-box]');
  function showLook(index){
    const items=d.board?.items||[];if(!box||!items.length)return;
    lookAt=(index+items.length)%items.length;const item=items[lookAt];
    const big=box.querySelector('[data-look-big]');big.hidden=false;big.src=item.src;box.querySelector('[data-look-aspect]').textContent=lookNames()[item.aspect];
    box.querySelector('[data-look-note]').textContent=item.note||'';box.querySelector('[data-look-no]').textContent=`${lookAt+1} / ${items.length}`;
  }
  // 큰 그림은 src 없이 그려 둔다(빈 src는 앱 공통 미디어 오류 처리가 숨긴다). 고를 때마다 다시 보이게 하고, 못 불러온 그림만 숨긴다.
  box?.querySelector('[data-look-big]')?.addEventListener('error',event=>{event.target.hidden=true;});
  // 크게 보는 동안 뒤 화면은 inert로 잠근다 — Tab으로 가려진 보내기 단추까지 가서 의견을 보내는 일이 없게(구현 검수 GA3). 닫으면 이 창이 잠근 것만 푼다.
  const behind=[],lockBehind=on=>holdBehind(box,behind,on);
  function openLook(index,from){if(!box)return;stop();lookOpener=from;showLook(index);box.hidden=false;lockBehind(true);document.documentElement.classList.add('has-look-box');box.querySelector('[data-look-do="close"]').focus({preventScroll:true});}
  function closeLook(){if(!box||box.hidden)return;box.hidden=true;lockBehind(false);document.documentElement.classList.remove('has-look-box');lookOpener?.focus?.({preventScroll:true});lookOpener=null;}
  host.addEventListener('click',event=>{
    if(event.target.closest('[data-journal],.sx-j-scrim'))return;
    if(box&&event.target.closest('[data-look-box]')){const look=event.target.closest('[data-look-do]')?.dataset.lookDo;if(look==='prev')showLook(lookAt-1);else if(look==='next')showLook(lookAt+1);else if(look==='close'||!event.target.closest('img,figcaption'))closeLook();return;}
    const see=event.target.closest('[data-look-see]');if(see){openLook(Number(see.dataset.lookSee),see);return;}
    const kit=event.target.closest('[data-kit-do]');
    if(kit){if(locked)return;const part=kit.closest('[data-part]').dataset.part,what=kit.dataset.kitDo;parts[part].react=parts[part].react===what?'':what;syncReact();if(parts[part].react==='fix')host.querySelector(`[data-part="${part}"] [data-part-input]`)?.focus();return;}
    const row=event.target.closest('[data-cut]'),index=row?Number(row.dataset.cut):at,what=event.target.closest('[data-draft-do]')?.dataset.draftDo;
    if(!what){
      if(event.target.closest('[data-cut-view]')){if(phone()){stop();zoom(host.dataset.zoom!=='true');}return;}
      if(row&&!event.target.closest('textarea,label')){stop();show(index,{scroll:false});const pic=event.target.closest('[data-cut-see]');if(pic&&phone())zoom(true,pic);}
      return;
    }
    if(what==='play'||what==='listen')playAll(event.target.closest('[data-draft-do]'));
    if(what==='mute'&&audio){audio.muted=!audio.muted;const mute=event.target.closest('[data-draft-do="mute"]');mute.setAttribute('aria-pressed',audio.muted?'true':'false');mute.textContent=audio.muted?t('소리 켜기'):t('소리 끄기');}
    if(what==='shut')zoom(false);
    if(what==='back')onBack?.();
    if(what==='recast')onRecast?.();
    if(locked)return;
    // 「좋아요」를 누르면 다음 장면으로 넘어간다(휴대폰은 목록을 손으로 내리므로 그대로 둔다).
    if(what==='ok'){stop();state[index].react=state[index].react==='ok'?'':'ok';show(index,{scroll:false});if(state[index].react==='ok'&&index<d.cuts.length-1&&!state[index+1].react&&!phone())nextTimer=setTimeout(()=>{if(host.isConnected)show(index+1);},reduced()?0:240);}
    if(what==='fix'){stop();state[index].react=state[index].react==='fix'?'':'fix';show(index,{scroll:false});if(state[index].react==='fix')rows[index].querySelector('[data-comment-input]').focus();}
    if(what==='send'){
      const blank=state.findIndex(item=>item.react==='fix'&&!item.note.trim());
      if(blank>=0){stop();show(blank,{quick:true,scroll:false});const input=rows[blank].querySelector('[data-comment-input]');writeIn(input,{show:rows[blank],smooth:true});return;}
      const part=partList.find(name=>parts[name].react==='fix'&&!parts[name].note.trim());
      if(part){stop();const input=host.querySelector(`[data-part="${part}"] [data-part-input]`);writeIn(input,{show:input,smooth:true});return;}
      onSend?.(state,parts);
    }
    if(what==='approve')onApprove?.(state,parts);
  });
  host.addEventListener('input',event=>{
    if(event.target.matches('[data-comment-input]')){const index=Number(event.target.closest('[data-cut]').dataset.cut);state[index].note=event.target.value;syncReact();}
    if(event.target.matches('[data-part-input]')){parts[event.target.closest('[data-part]').dataset.part].note=event.target.value;syncReact();}
  });
  // 좌우 화살표로 장면을 옮긴다(글 칸 · 입력 칸에 초점이 있거나 대화상자 · 서랍 · 「더 보기」가 열려 있으면 받지 않는다). Esc는 크게 본 그림을 닫는다.
  const onKey=event=>{
    if(!host.isConnected)return;
    // 룩 보드를 크게 보고 있으면 Esc는 닫고, 좌우 화살표는 그림을 넘긴다.
    if(box&&!box.hidden){if(event.key==='Escape'){event.stopPropagation();closeLook();}else if(event.key==='ArrowRight'){event.preventDefault();showLook(lookAt+1);}else if(event.key==='ArrowLeft'){event.preventDefault();showLook(lookAt-1);}return;}
    // Esc 차례는 방향 판과 같다(확인 창 → 나눈 말 · 의뢰서 서랍 → 「더 보기」 → 크게 본 그림). 앞의 것이 열려 있으면 그쪽(app.mjs)에 맡긴다(12-05 검수).
    if(event.key==='Escape'&&host.dataset.zoom==='true'){if(document.querySelector('dialog[open],.sx-round-sheet[open],[data-journal].is-open,[data-brief].is-open,.sx-more:not([hidden])'))return;event.stopPropagation();zoom(false);return;}
    if(!['ArrowLeft','ArrowRight'].includes(event.key)||event.altKey||event.ctrlKey||event.metaKey)return;
    if(event.target.closest?.('textarea,input,select,[contenteditable],[data-journal],[data-brief],.sx-more,dialog')||document.querySelector('dialog[open],[data-journal].is-open,[data-brief].is-open'))return;
    if(event.key==='ArrowRight'&&at<d.cuts.length-1){stop();show(at+1,{quick:true});}
    if(event.key==='ArrowLeft'&&at>0){stop();show(at-1,{quick:true});}
  };
  document.addEventListener('keydown',onKey,true);addEventListener('resize',place);
  place();show(at,{quick:true,scroll:false});clock(startOf(at));
  document.fonts?.ready?.then(()=>{if(host.isConnected)place();});
  return {stop,unmount(){stop();closeLook();document.documentElement.classList.remove('has-cut-zoom');document.removeEventListener('keydown',onKey,true);document.removeEventListener('play',onOtherPlay,true);removeEventListener('resize',place);}};
}
