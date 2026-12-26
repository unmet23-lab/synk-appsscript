import {esc,safeUrl} from './api.mjs';
import {salesChecks,salesLinkUrl,salesDraftOf,newSalesDraft,salesReportOf,SALES_MENU_PATH} from './desk-view.mjs';
import {applySalesUploadToDraft,isSameFilmIdentity} from './staff-helpers.mjs';

// 담당자 「결과」 받은편지함(11-30, 시안 바 「회차 받은편지함」): 담당 손님들의 영상을 달마다 할 일 순서로 모은다. 직원 화면에서만 불러온다.
// 왼쪽은 회차 목록(숫자 옮길 차례 · 주소 보낼 차례 · 기다리는 중 · 올림), 오른쪽은 고른 회차의 전용 주소와 그 달 숫자다.
// 자료는 서버(GET /api/pulse/results)가 차례까지 정해 준다. 이 모듈은 그리기와 칸 값 짓기만 한다. 설계: docs/디자인/PULSE결과화면_20261128/설계.md 6절.
export const BOARD_STATUS=Object.freeze({numbers:'숫자 옮길 차례',links:'주소 보낼 차례',waiting:'기다리는 중',sent:'올림'});
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const num=value=>{const t=String(value??'').replace(/[,\s]/g,'').replace(/(명|개|건|원)$/,'');return /^\d{1,12}$/.test(t)?Number(t):null;};
const fmt=n=>n==null?'—':n.toLocaleString('ko-KR');
const plainDay=value=>DAY.test(value||'')?`${Number(value.slice(5,7))}월 ${Number(value.slice(8,10))}일`:'';
const monthNo=month=>Number(String(month||'').slice(5,7));
const lastDay=month=>{const [y,m]=month.split('-').map(Number);return `${month}-${String(new Date(Date.UTC(y,m,0)).getUTCDate()).padStart(2,'0')}`;};
// 한국 시각의 「2026-11-30 09:30」 꼴(통계에서 확인한 때). 올리는 순간의 시각을 쓴다.
export const nowStamp=(now=Date.now())=>new Date(now+9*36e5).toISOString().slice(0,16).replace('T',' ');
export const boardKey=item=>`${item.projectId}:${item.source}`;
export const boardFilm=(data,item)=>data?.projects?.[item.projectId]?.links?.films?.[item.filmIndex]||null;
const mine=(data,item)=>!!data?.projects?.[item.projectId]?.canEdit&&(item.status==='numbers'||item.status==='links');
export function boardItems(b){const data=b?.data;if(!data)return [];return b.filter==='all'?data.items:data.items.filter(item=>mine(data,item));}
export function boardSelected(b){const items=b?.data?.items||[];return items.find(item=>boardKey(item)===b.sel)||null;}
// 그 달의 잰 기간: 지난 달은 1일부터 끝날까지, 이번 달은 1일부터 어제까지다. 이번 달 1일이면 아직 옮길 날이 없다(null).
export function boardPeriod(data){
  const month=data.month;if(month!==data.current)return {from:month+'-01',to:lastDay(month)};
  const yesterday=new Date(Date.parse(data.today+'T00:00:00Z')-864e5).toISOString().slice(0,10);
  return yesterday.slice(0,7)===month?{from:month+'-01',to:yesterday}:null;
}
// 고른 회차의 칸: 올린 결과가 있으면 그 숫자로, 없으면 그 영상의 자리 이름과 빈 칸으로 시작한다. 기간은 그 달로 맞춘다.
// 올린 결과의 기간이 지금 그 달 기간과 다르면(달 중간에 올림) 올린 끝날을 sentTo로 따로 둔다. 화면은 새 기간의 숫자로 고쳐 올리라고 알린다(카본 검수 11-30 A1).
// 손님이 영상을 올린 날이 그 달 기간의 끝날보다 뒤면(오늘 올림) 아직 옮길 날이 없다 — 1일과 같이 null이다(최종 검수 11-30 F2).
export function boardDraft(data,item){
  const film=boardFilm(data,item),period=boardPeriod(data);if(!film||!period&&!item.report)return null;
  if(!item.report)return film.postedAt&&period.to<film.postedAt?null:{...newSalesDraft(film),...period};
  const saved=salesDraftOf(item.report);
  return period&&(saved.from!==period.from||saved.to!==period.to)?{...saved,...period,sentTo:saved.to}:saved;
}
const check=(draft,film)=>salesChecks({...draft,checked:nowStamp()},film);
// 상태 한 줄: 맞으면 산 분이 어디에 드는지, 아니면 첫째로 고칠 줄이다.
export function boardStatusLine(draft,film){
  const result=check(draft,film),bad=result.lines.find(line=>!line.ok);
  return bad?{ok:false,text:bad.text}:{ok:true,text:`다 맞아요. ${result.lines[0]?.text||''}`};
}
// 기간이 바뀐 결과(sentTo)에 참고 숫자가 있으면 받은편지함에서 올리지 않는다. 받은편지함에는 참고 숫자 칸이 없어,
// 옛 기간의 숫자가 새 기간 이름으로 손님에게 가기 때문이다. 프로젝트의 「결과」 칸에서 고쳐 올린다(최종 검수 11-30 F1).
export const boardRefStale=draft=>!!draft?.sentTo&&!!draft.withRef;
// 올릴 리포트: 확인한 때를 올리는 순간으로 두고 맞춰 본다. 하나라도 맞지 않으면 null이다(서버가 다시 본다).
export function boardReport(data,item,draft,now=Date.now()){
  const film=boardFilm(data,item),project=data?.projects?.[item.projectId];if(!film||!project||!draft||boardRefStale(draft))return null;
  const timed={...draft,checked:nowStamp(now)};
  return salesChecks(timed,film).ok?salesReportOf(project.links,film,timed):null;
}
const COPY='M6 6V3.5h8.5V12H12M3.5 6H12v8.5H3.5z',DONE='M4.5 9.5l3 3 6-7';
const icon=path=>`<svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18"><path d="${path}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;
function jelly(label,items,cls=''){
  const i=Math.max(0,items.findIndex(item=>item.on));
  return `<div class="rb-jelly${cls}" role="group" aria-label="${esc(label)}" data-n="${items.length}" data-i="${i}"><span class="rb-pill" aria-hidden="true"></span>${items.map(item=>`<button type="button" aria-pressed="${item.on}" ${item.attrs}>${item.html}</button>`).join('')}</div>`;
}
const still=(src,cls,alt='')=>src?`<video class="${cls}" src="${esc(src)}#t=0.5" preload="metadata" muted playsinline${alt?` aria-label="${esc(alt)}"`:' aria-hidden="true"'}></video>`:`<span class="${cls} is-empty" aria-hidden="true"></span>`;
const statusWord=item=>item.status==='sent'&&item.uploadedAt?`${BOARD_STATUS.sent} · ${plainDay(new Date(Date.parse(item.uploadedAt)+9*36e5).toISOString().slice(0,10))}`:BOARD_STATUS[item.status];
function listHtml(b){
  const data=b.data,items=boardItems(b),todo=data.items.filter(item=>mine(data,item)).length;
  const filters=jelly('목록 거르기',[['mine',`내 차례 ${todo}`],['all',`전체 ${data.items.length}`]].map(([key,label])=>({on:(b.filter==='all'?'all':'mine')===key,attrs:`data-rb-do="filter" data-filter="${key}"`,html:esc(label)})),' is-two');
  const rows=items.map(item=>{const project=data.projects[item.projectId],film=boardFilm(data,item);if(!film)return '';const on=boardKey(item)===b.sel;
    return `<li><button type="button" class="rb-row" data-rb-do="pick" data-key="${esc(boardKey(item))}"${on?' aria-current="true"':''}>${still(safeUrl(project.filmSrc,{media:true}),'rb-thumb')}<span class="rb-row-copy"><span class="rb-row-title">${esc(film.title)}</span><span class="rb-row-sub">${esc(project.customer||project.title)} · 자리 ${film.places.length}곳</span></span><span class="rb-st" data-st="${item.status}"><i class="rb-dot" aria-hidden="true"></i>${esc(statusWord(item))}</span></button></li>`;}).join('');
  const empty=!items.length?`<p class="rb-empty">${data.items.length?'이 달에 남은 차례가 없어요. 「전체」에서 올린 회차를 볼 수 있어요.':'이 달에 셀 영상이 없어요. 프로젝트의 「결과」 칸에서 전용 주소를 만들면 여기에 모여요.'}</p>`:'';
  return `<section class="rb-list" aria-labelledby="rb-list-h"><h2 id="rb-list-h" class="rb-sr">회차 목록</h2>${filters}<ul class="rb-rows">${rows}</ul>${empty}</section>`;
}
function linksHtml(b,item,project,film){
  const rows=film.places.map(place=>{const url=salesLinkUrl(project.links.store.url,film.source,place.medium),key=`${film.source}:${place.medium}`,done=b.copied===`${item.projectId}:${key}`;
    return `<li><span class="rb-place">${esc(place.name)}</span><span class="rb-url">${esc(url)}</span><button type="button" class="rb-copy${done?' is-done':''}" data-rb-do="copy" data-url="${esc(url)}" data-key="${esc(item.projectId+':'+key)}" aria-label="${esc(place.name)} 주소 복사">${icon(done?DONE:COPY)}${done?'복사했어요':'복사'}</button></li>`;}).join('');
  const can=project.canEdit,busy=b.saving;
  const ask=item.status==='links'?`<div class="rb-box"><p>손님에게 주소 ${film.places.length}개를 보냈으면 표시해 두세요. 손님이 영상을 올리면 그날을 적어 숫자를 옮겨요.</p><button type="button" class="rb-dark" data-rb-do="mark-sent"${!can||busy?' disabled':''}>${busy?'저장하는 중이에요':'손님에게 보냈어요'}</button></div>`
    :!film.postedAt?`<div class="rb-box"><p>${film.sentOn?`${esc(plainDay(film.sentOn))}에 주소를 보냈어요. `:''}손님이 영상을 올리면 그날을 적어 주세요. 그 달부터 숫자를 옮길 차례가 돼요.</p><label class="rb-date">손님이 올린 날<input type="date" data-rb-posted max="${esc(b.data.today)}" value="${esc(b.posted?.[boardKey(item)]||'')}"${!can||busy?' disabled':''}></label><button type="button" class="rb-dark" data-rb-do="save-posted"${!can||busy?' disabled':''}>${busy?'저장하는 중이에요':'올린 날 저장'}</button></div>`:'';
  return `<section class="rb-links" aria-labelledby="rb-links-h"><div class="rb-sec-head"><h3 id="rb-links-h">전용 주소</h3><button type="button" class="rb-text" data-rb-do="open-project" data-id="${esc(item.projectId)}" data-key="links">주소 고치기</button></div><ul class="rb-link-list">${rows}</ul>${b.actError?`<p class="rb-error" role="alert">${esc(b.actError)} <button type="button" class="rb-text" data-rb-do="reload" data-key="act">다시 불러오기</button></p>`:''}${ask}</section>`;
}
// 숫자 칸의 살아 있는 부분(상태 줄 · 미리 보기 띠 · 알림 글): 숫자를 적을 때마다 이것만 다시 그린다(칸의 초점을 지킨다).
export function boardLiveHtml(b,item,draft,film){
  const project=b.data.projects[item.projectId],line=boardStatusLine(draft,film),key=boardKey(item),dk=`${b.data.month}|${key}`;
  // 올린 회차는 숫자를 고치기 전까지 「올렸어요」로 잠근다. 방금 올린 회차(sentKey)는 올린 때와 다음 차례 단추를 보인다.
  const just=b.sentKey===dk,stale=!!draft.sentTo&&!b.edited?.[dk],sent=just||!!item.report&&!b.edited?.[dk]&&!draft.sentTo;
  const T=draft.total.map(num),fig=line.ok||T[0]!=null&&draft.total.every(value=>num(value)!=null)?fmt(T[0]):'—';
  const replaces=!!item.report,first=!item.bound&&!item.report;
  const label=b.sending?'올리는 중이에요':sent?'올렸어요':replaces?'고친 숫자로 올리기':'손님에게 보이기';
  const refStale=boardRefStale(draft),disabled=!line.ok||!project.canEdit||b.sending||sent||refStale;
  const upDay=item.uploadedAt?plainDay(new Date(Date.parse(item.uploadedAt)+9*36e5).toISOString().slice(0,10)):'';
  const hint=!project.canEdit?'이 프로젝트는 보기만 할 수 있어요.':refStale?'참고 숫자가 있는 회차라 프로젝트의 「결과」 칸에서 올려요.':just?(b.sentText||'손님 화면에 올렸어요.'):sent?`${upDay?upDay+'에 ':''}올렸어요. 숫자를 고치면 다시 올릴 수 있어요.`:stale?`올린 숫자는 ${plainDay(draft.sentTo)}까지예요. ${plainDay(draft.from)} ~ ${plainDay(draft.to)}의 숫자로 고쳐 다시 올려 주세요.`:!line.ok?'위 줄을 고치면 올릴 수 있어요.'
    :first?'처음 올리면 이 영상의 이름과 「손님이 올린 날」은 더 고칠 수 없어요. 맞는지 확인해 주세요.':replaces?`이 영상의 ${monthNo(b.data.month)}월 결과가 이미 있어요. 올리면 고친 숫자로 덮여요.${draft.withRef?' 참고 숫자는 올린 값 그대로 함께 올라가요.':''}`
    :b.data.month===b.data.current?'달이 끝나기 전에 올리면 어제까지의 숫자예요. 달이 끝난 뒤 다시 올리면 덮여요.':'';
  const next=just?b.data.items.find(other=>boardKey(other)!==key&&mine(b.data,other)):null;
  return `<p class="rb-status" data-ok="${line.ok}"><i class="rb-dot" aria-hidden="true"></i><span>${esc(line.text)}</span></p>
    <div class="rb-bar"><div class="rb-bar-copy"><span class="rb-bar-cap">손님 화면 · 저희 영상 링크로 들어와서 산 분</span><span class="rb-bar-fig"><span>최소</span><b>${esc(fig)}</b><span>명</span></span></div><button type="button" class="rb-send" data-rb-do="send"${disabled?' disabled':''}>${esc(label)}</button></div>
    ${b.sendError?`<p class="rb-error" role="alert">${esc(b.sendError)} <button type="button" class="rb-text" data-rb-do="reload" data-key="send">다시 불러오기</button></p>`:''}
    <p class="rb-hint"${just?' role="status" tabindex="-1" data-rb-sent':''}>${esc(hint)}${next?` <button type="button" class="rb-text" data-rb-do="pick" data-key="${esc(boardKey(next))}">다음 차례 열기</button>`:''}</p>`;
}
function boardUploadsHtml(project,film,draft,open){
  const list=(Array.isArray(project?.uploads)?project.uploads:[]).filter(item=>item?.status==='pending');
  if(!list.length)return '';
  const filmSrc=String(film?.source||'').trim().toLowerCase();
  const rowOf=item=>{
    const sum=item.parsedSummary,pd=item.parsedDraft;
    const filmDraft=filmSrc&&pd?.byFilm&&Object.hasOwn(pd.byFilm,filmSrc)&&pd.byFilm[filmSrc]?.ok?pd.byFilm[filmSrc]:null;
    const matchedDraft=filmDraft||(!pd?.byFilm&&String(pd?.filmSource||'').toLowerCase()===filmSrc&&pd?.ok?pd:null);
    const matchedThisFilm=!!(item.kind==='csv'&&pd?.matchedFilm&&filmSrc&&matchedDraft&&isSameFilmIdentity(matchedDraft,film));
    const explicitMatchesThis=!!(!pd?.mixedSources&&pd?.hasExplicitSource&&Array.isArray(pd?.explicitSources)&&pd.explicitSources.length===1&&pd.explicitSources[0]===filmSrc);
    const unmatchedFile=!!(item.kind==='csv'&&pd?.ok&&!pd?.matchedFilm&&!pd?.mixedSources&&(!pd?.hasExplicitSource||explicitMatchesThis));
    const canFill=open&&!!draft&&(matchedThisFilm||unmatchedFile)&&Boolean(applySalesUploadToDraft(draft,item,film));
    const img=item.kind==='image'&&item.mediaUrl?safeUrl(item.mediaUrl,{media:true}):'';
    const displaySum=filmDraft?filmDraft.total:sum;
    const csvUrl=item.kind==='csv'&&typeof item.mediaUrl==='string'&&/^\/api\/client-projects\//.test(item.mediaUrl)?item.mediaUrl:'';
    const upAt=item.at&&Number.isFinite(Date.parse(item.at))?plainDay(new Date(Date.parse(item.at)+9*36e5).toISOString().slice(0,10)):'';
    return `<li><span><b>${esc(item.fileName)}</b>${upAt?` · ${esc(upAt)} 올림`:''}${displaySum?` · 결제고객 ${fmt(displaySum.buyers)}명 · ${fmt(displaySum.amount)}원`:''}</span><span class="rb-up-acts">${canFill?`<button type="button" class="rb-copy" data-rb-do="apply-upload" data-id="${esc(item.id)}" data-project="${esc(project.id||'')}"${unmatchedFile?' data-unmatched="1"':''}>${unmatchedFile?'확인 후 채우기':'표에 채우기'}</button>`:''}${csvUrl?`<a class="rb-copy" href="${esc(csvUrl)}" download="${esc(item.fileName)}">원본 파일 받기</a>`:''}${img?`<button type="button" class="rb-copy" data-action="image" data-src="${esc(img)}" data-label="${esc(item.fileName)}">캡처 보기</button>`:''}${open?`<button type="button" class="rb-text" data-rb-do="upload-status" data-id="${esc(item.id)}" data-project="${esc(project.id||'')}" data-status="applied">반영 완료</button><button type="button" class="rb-text" data-rb-do="upload-status" data-id="${esc(item.id)}" data-project="${esc(project.id||'')}" data-status="dismissed">제외</button>`:''}</span></li>`;
  };
  const rest=list.slice(4);
  return `<section class="rb-uploads" aria-label="손님이 올린 통계 파일">
    <p class="rb-up-h"><b>손님이 올린 통계 파일 ${list.length}건</b> · CSV는 버튼 한 번으로 아래 표에 바로 채워져요.</p>
    <ul>${list.slice(0,4).map(rowOf).join('')}</ul>
    ${rest.length?`<details class="rb-up-more"><summary>나머지 ${rest.length}건 더 보기</summary><ul>${rest.map(rowOf).join('')}</ul></details>`:''}
  </section>`;
}
function numbersHtml(b,item,film,draft){
  const project=b.data.projects[item.projectId],month=monthNo(b.data.month);
  if(!draft)return `<section class="rb-num" aria-labelledby="rb-num-h"><h3 id="rb-num-h">${month}월 숫자</h3><p class="rb-note">내일부터 이 달 숫자를 옮길 수 있어요.</p></section>`;
  const period=`${plainDay(draft.from)} ~ ${plainDay(draft.to)}`;
  const rows=[['영상 전체',draft.total,'total'],...draft.names.map((name,i)=>[name,draft.rows[i],`rows.${i}`])];
  // 참고 숫자로 막힌 회차는 칸을 잠그고 까닭과 「결과 칸 열기」를 표 위에 둔다. 표부터 적다가 헛일하지 않게 한다(검수 후속 11-30).
  const locked=boardRefStale(draft),open=project.canEdit&&!locked;
  // 보기만 하는 프로젝트에는 고쳐 올리라는 안내를 두지 않는다(아래 줄의 「보기만 할 수 있어요」가 말한다 — 카본 검수 11-30 A2).
  const lockBox=locked&&project.canEdit?`<div class="rb-box"><p>이 회차에는 참고 숫자가 있어요. 기간이 ${esc(plainDay(draft.sentTo))}까지에서 바뀌어 참고 숫자도 새로 적어야 해요. 프로젝트의 「결과」 칸에서 고쳐 올려 주세요.</p><button type="button" class="rb-dark" data-rb-do="open-project" data-id="${esc(item.projectId)}" data-key="ref">결과 칸 열기</button></div>`:'';
  const cell=(name,key,value,what)=>{const odd=String(value??'').trim()!==''&&num(value)==null;return `<td><input type="text" inputmode="numeric" data-rb-n="${key}" value="${esc(value)}" aria-label="${esc(name)} ${what}"${odd?' aria-invalid="true"':''}${open?'':' disabled'}></td>`;};
  const table=`<div class="rb-table-box"><table class="rb-table"><thead><tr><th scope="col">줄</th><th scope="col">결제고객수</th><th scope="col">상품결제건수</th><th scope="col">판매금액(원)</th></tr></thead><tbody>${rows.map(([name,vals,key],i)=>`<tr${i?'':' class="is-total"'}><th scope="row">${esc(name)}</th>${cell(name,key+'.0',vals[0],'결제고객수')}${cell(name,key+'.1',vals[1],'상품결제건수')}${cell(name,key+'.2',vals[2],'판매금액')}</tr>`).join('')}</tbody></table></div>`;
  return `<section class="rb-num" aria-labelledby="rb-num-h"><div class="rb-sec-head"><h3 id="rb-num-h">${month}월 숫자 · ${esc(period)}</h3><span class="rb-mono">방문 리포트 › 사용자 정의</span></div>
    <p class="rb-note">가게 판매 통계 › ${esc(SALES_MENU_PATH)}에서 기간을 ${esc(period)}로 두고 줄마다 그대로 옮겨요.</p>${lockBox}${boardUploadsHtml({...project,id:item.projectId},film,draft,open)}${table}
    <div class="rb-live" data-rb-live tabindex="-1">${boardLiveHtml(b,item,draft,film)}</div></section>`;
}
function detailHtml(b){
  const item=boardSelected(b);if(!item)return '';
  const data=b.data,project=data.projects[item.projectId],film=boardFilm(data,item);if(!film)return '';
  const draft=film.postedAt?b.draft:null,meta=[project.customer||project.title,film.postedAt?`${plainDay(film.postedAt)}에 올림`:''].filter(Boolean).join(' · ');
  return `<section class="rb-detail" aria-labelledby="rb-sel-h"><div class="rb-sel">${still(safeUrl(project.filmSrc,{media:true}),'rb-poster',`${film.title} 영상`)}<div class="rb-sel-copy"><p class="rb-st" data-st="${item.status}"><i class="rb-dot" aria-hidden="true"></i>${esc(statusWord(item))}</p><h2 id="rb-sel-h" tabindex="-1">${esc(film.title)}</h2><p class="rb-meta">${esc(meta)} · <span class="rb-mono">nt_source=${esc(film.source)}</span></p></div></div>
    ${linksHtml(b,item,project,film)}${film.postedAt?numbersHtml(b,item,film,draft):''}</section>`;
}
export function resultsBoardView(b){
  const month=b?.data?.month||b?.month||'',title=month?`${monthNo(month)}월 결과`:'결과';
  if(!b?.data){
    const body=b?.status==='error'?`<p class="rb-error" role="alert">${esc(b.error||'결과를 불러오지 못했어요.')} <button type="button" class="rb-text" data-rb-do="reload" data-key="first">다시 불러오기</button></p>`:'<p class="rb-wait" role="status">결과를 불러오고 있어요.</p>';
    return `<section class="rb" aria-labelledby="rb-h"><div class="rb-head"><h1 id="rb-h" tabindex="-1">${esc(title)}</h1></div>${body}</section>`;
  }
  const data=b.data,customers=new Set(data.items.map(item=>data.projects[item.projectId]?.customer||item.projectId)).size;
  const months=jelly('달 고르기',data.months.map(m=>({on:m.month===data.month,attrs:`data-rb-do="month" data-month="${esc(m.month)}"`,html:`<span class="rb-m">${monthNo(m.month)}월</span><i class="rb-mdot" data-dot="${m.todo?'todo':m.total?'done':'none'}" aria-hidden="true"></i><span class="rb-sr">${m.todo?`남은 차례 ${m.todo}`:m.total?'남은 차례 없음':'회차 없음'}</span>`})),' is-months');
  const failed=b.status==='error'?`<p class="rb-error" role="alert">${esc(b.error||'결과를 불러오지 못했어요.')} <button type="button" class="rb-text" data-rb-do="reload" data-key="board">다시 불러오기</button></p>`:'';
  // 읽지 못한 프로젝트와, 이름표에 다른 영상의 결과가 있는 영상(서버가 차례를 세지 않는다)을 한 줄씩 알린다.
  const brokenLine=item=>{const name=item.title||'제목 없는 프로젝트';return item.reason==='clash'?`${name}의 「${item.source}」 이름표에 다른 영상의 결과가 있어요.`:`${name}의 전용 주소나 결과 목록을 읽지 못했어요.`;};
  const broken=data.broken?.length?`<p class="rb-error" role="alert">${esc(data.broken.map(brokenLine).join(' '))} 그 프로젝트의 「결과」 칸에서 확인해 주세요.</p>`:'';
  return `<section class="rb" aria-labelledby="rb-h"><div class="rb-head"><div class="rb-titles"><p class="rb-kicker">손님 ${customers}곳 · 전용 주소가 있는 영상만</p><h1 id="rb-h" tabindex="-1">${esc(title)}</h1></div>${months}</div>${failed}${broken}
    <div class="rb-body">${listHtml(b)}${detailHtml(b)}</div></section>`;
}
