import {esc,prose,safeUrl,saveUrl,stamp,day} from './api.mjs';
import {t,k,locale,intlLocale} from './i18n.mjs';
import {arrow} from './film-home.mjs';
import {guideParts} from './views.mjs';
import {labelRatio} from './film-views.mjs';

// 팀원 · 대표님용 읽기 전용 공유 화면(2026-12-07): #share=<token>.
// 최종 영상(없으면 최신 시안)과 공개된 판매 성과 · 이번 달 한 장만 보여 준다.
// 연락처 · 계좌 안내 · 내부 메모 · 수정/승인 버튼은 절대 그리지 않는다.
const fmt=value=>new Intl.NumberFormat(intlLocale(locale())).format(Number(value)||0);
const plainDay=value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value||''))?day(value):String(value||'');
const STAGE_LABEL=Object.freeze({
  received:k('접수됨'),
  planning:k('기획 중'),
  producing:k('제작 중'),
  review:k('시안 확인'),
  delivered:k('납품 완료'),
});

const MIME_EXT=Object.freeze({'video/mp4':'mp4','video/webm':'webm','video/quicktime':'mov','image/png':'png','image/jpeg':'jpg','image/webp':'webp','audio/mpeg':'mp3','audio/wav':'wav','application/pdf':'pdf','application/zip':'zip','application/x-subrip':'srt','text/vtt':'vtt'});
function shareDownloadName(v,title,label){
  const orig=typeof v?.fileName==='string'?v.fileName.trim():'';
  const origExt=/\.([a-z0-9]{2,5})$/i.exec(orig)?.[1]?.toLowerCase()||'';
  const ext=origExt||MIME_EXT[String(v?.mimeType||'').toLowerCase()]||'';
  const base=`${(title||'SYNK-PULSE').replace(/[\\/:*?"<>|]/g,'_')}_${label.replace(/[\\/:*?"<>|]/g,'_')}`;
  return ext?`${base}.${ext}`:base;
}
const guideOf=v=>(locale()==='en'&&v?.guideEn)||v?.guide||'';
// 여러 파일이 같은 안내를 쓰면 손님 방처럼 위에 한 번만 올린다(guideParts). 파일이 하나면 그 파일 옆에 둔다.
const mediaLists=(versions,title,embedded,ratio)=>guideParts(versions.map(v=>({...v,guide:guideOf(v)}))).map(({guide,files})=>{const shared=files.length>1?guide:'';return `${shared?`<p class="sx-small sx-share-guide">${esc(shared)}</p>`:''}<div class="sx-share-media-list">${files.map(v=>mediaCard(v,title,embedded,shared,ratio)).join('')}</div>`;}).join('');
// 영상이 오기 전에 잡아 둘 자리의 비율. 파일 이름표에 적힌 비율이 먼저고, 없으면 의뢰의 올릴 곳 비율이다. 세로 9:16은 film.css의 기본 자리라 적지 않는다(12-26 검수: 가로 영상이 오면 아래 글과 단추가 297px 당겨졌다).
const SHAPES=['16:9','1:1','4:5'];
const shapeOf=(v,ratio)=>{const shape=labelRatio(v?.label)||ratio;return SHAPES.includes(shape)?shape:'';};
function mediaCard(v,title,embedded,shared='',ratio=''){
  const url=safeUrl(v?.mediaUrl,{media:true});
  const extUrl=!url?safeUrl(v?.externalUrl||''):'';
  const mime=String(v?.mimeType||'');
  const isEn=locale()==='en';
  const label=(isEn&&v?.labelEn)||v?.label||t('전달 파일');
  const own=guideOf(v),guide=own===shared?'':own;
  const fileName=shareDownloadName(v,title,label),shape=shapeOf(v,ratio);
  // 아이폰은 틀기 전에 첫 장면을 그리지 않는다. 주소 끝에 시작 자리(#t)를 붙이면 그 장면을 세워 둔다(다른 화면의 영상과 같은 길).
  const player=!url?'':mime.startsWith('video/')
    ?`<div class="sx-share-player"${shape?` data-ratio="${shape}"`:''}><video controls playsinline preload="metadata" src="${esc(url)}#t=0.001" aria-label="${esc(label)}"></video></div>`
    :mime.startsWith('image/')
    ?`<div class="sx-share-player is-image"><img src="${esc(url)}" alt="${esc(label)}" decoding="async"></div>`
    :'';
  const action=url
    ?`<a class="sx-go is-solid" href="${esc(saveUrl(url,embedded))}" download="${esc(fileName)}"><span>${esc(t('파일 받기',null,'download'))}</span>${arrow}</a>`
    :extUrl
    ?`<a class="sx-go is-solid" href="${esc(extUrl)}" target="_blank" rel="noopener noreferrer"><span>${esc(t('완성본 열기 ↗'))}</span></a>`
    :'';
  return `<article class="sx-share-media">
    ${player}
    <div class="sx-share-media-meta">
      <div><h3>${esc(label)}</h3>${guide?`<p class="sx-small">${prose(guide)}</p>`:''}</div>
      ${action}
    </div>
  </article>`;
}

function salesBlock(salesList){
  const latest=Array.isArray(salesList)&&salesList.length?salesList[0]:null;
  if(!latest||!latest.total)return '';
  const buyers=Number(latest.total.buyers)||0,items=Number(latest.total.items)||0,amount=Number(latest.total.amount)||0;
  const channels=(Array.isArray(latest.channels)?latest.channels:[]).map(ch=>`<li><span>${esc(ch.name||'')}</span><span class="sx-no">${esc(t('{buyers}명',{buyers:fmt(ch.buyers),count:Number(ch.buyers)||0}))}</span></li>`).join('');
  return `<section class="sx-share-sec sx-share-sales" aria-labelledby="share-sales-h">
    <p class="sx-kicker">${esc(t('판매 결과'))}</p>
    <h2 id="share-sales-h">${esc(t('저희 영상 링크로 들어와서 산 분'))}</h2>
    <p class="sx-share-fig"><span>${esc(t('최소'))}</span><b>${esc(fmt(buyers))}</b><span>${esc(t('명',{count:buyers},'buyers'))}</span></p>
    <p class="sx-body">${esc(buyers?t('결제된 상품 {items}개 · 판매 금액 {amount}원',{items:fmt(items),amount:fmt(amount),count:items}):t('아직 이 주소로 결제한 분이 없어요.'))}</p>
    ${latest.film?.title?`<p class="sx-small">${esc(latest.film.postedAt?t('「{film}」, {date}에 올림',{film:latest.film.title,date:plainDay(latest.film.postedAt)}):t('「{film}」',{film:latest.film.title}))}</p>`:''}
    ${channels?`<ul class="sx-share-rows">${channels}</ul>`:''}
    ${latest.checkedAt?`<p class="sx-small">${esc(t('{when}에 판매 통계에서 확인했어요.',{when:stamp(latest.checkedAt)}))}</p>`:''}
  </section>`;
}

function memoBlock(memo){
  if(!memo||!memo.headline)return '';
  const body=(Array.isArray(memo.body)?memo.body:[]).filter(Boolean);
  const next=(Array.isArray(memo.nextActions)?memo.nextActions:[]).filter(Boolean);
  return `<section class="sx-share-sec sx-share-memo" aria-labelledby="share-memo-h">
    <p class="sx-kicker">${esc(memo.title||t('이번 달 요약'))}</p>
    <h2 id="share-memo-h">${esc(memo.headline)}</h2>
    ${body.length?`<div class="sx-share-memo-body">${body.map(line=>`<p class="sx-body">${prose(line)}</p>`).join('')}</div>`:''}
    ${next.length?`<div class="sx-share-next"><p class="sx-small">${esc(t('다음 달에 할 일'))}</p><ol>${next.map((line,i)=>`<li><span class="sx-no">${String(i+1).padStart(2,'0')}</span><span>${esc(line)}</span></li>`).join('')}</ol></div>`:''}
  </section>`;
}

export function shareView(state={}){
  const top=`<header class="sx-share-top"><a class="sx-logo" href="./" data-action="share-home" aria-label="${esc(t('SYNK PULSE 처음으로'))}"><img src="./assets/request/logo-white.webp" alt="SYNK PULSE" width="164" height="44"></a><span class="sx-share-pill">${esc(t('공유된 읽기 전용 화면'))}</span></header>`;
  if(!state||state.status==='loading'){
    return `<div class="sx-room sx-share" data-state="share"><div class="sx-share-page">${top}<div class="sx-share-state"><p class="sx-small" role="status">${esc(t('공유된 결과물을 불러오고 있어요.'))}</p></div></div></div>`;
  }
  if(state.status==='error'||!state.data?.project){
    if(state.retryable){
      return `<div class="sx-room sx-share" data-state="share"><div class="sx-share-page">${top}<section class="sx-share-state"><h1 class="sx-display">${esc(t('공유 화면을 불러오지 못했어요'))}</h1><p class="sx-body">${esc(state.error||t('인터넷 연결을 확인한 뒤 다시 불러와 주세요.'))}</p><p class="sx-share-act"><button type="button" class="sx-go is-solid" data-action="share-retry"><span>${esc(t('다시 불러오기'))}</span></button><a class="sx-quiet" href="./" data-action="share-home">${esc(t('SYNK PULSE 처음으로'))}</a></p></section></div></div>`;
    }
    return `<div class="sx-room sx-share" data-state="share"><div class="sx-share-page">${top}<section class="sx-share-state"><h1 class="sx-display">${esc(t('이 공유 링크는 열 수 없어요'))}</h1><p class="sx-body">${esc(state.error||t('링크가 만료됐거나 닫혔을 수 있어요. 담당자나 공유해 주신 분께 새 링크를 요청해 주세요.'))}</p><p class="sx-share-act"><a class="sx-go is-solid" href="./" data-action="share-home"><span>${esc(t('SYNK PULSE 처음으로'))}</span>${arrow}</a></p></section></div></div>`;
  }
  const p=state.data.project;
  const isEn=locale()==='en'||p.locale==='en';
  const titleText=(isEn&&p.titleEn)||p.title||t('공유된 광고 결과물');
  const pkgText=(isEn&&p.packageLabelEn)||p.packageLabel||'';
  const versions=Array.isArray(p.finals)&&p.finals.length?p.finals:p.latestPreview?[p.latestPreview]:[];
  const stageText=STAGE_LABEL[p.stage]?t(STAGE_LABEL[p.stage]):'';
  // 앱 안 브라우저에서 파일이 안 받아질 때의 다른 길(12-23) — 납품 칸(views.mjs archiveLine)과 같은 문장이고, 받을 파일이 있을 때만 둔다.
  const elsewhere=state.embedded===true&&versions.some(v=>safeUrl(v?.mediaUrl,{media:true}))?`<p class="sx-small" data-get-all-note>${esc(t('앱 안에서 파일을 받기 어려울 때는 받으신 링크를 Safari나 Chrome, 컴퓨터에서 열어 주세요.'))}</p>`:'';
  const meta=[pkgText,stageText,p.ownerName?t('담당 {name}',{name:p.ownerName}):''].filter(Boolean).join(', ');
  return `<div class="sx-room sx-share" data-state="share">
    <div class="sx-share-page">
      ${top}
      <header class="sx-share-hero">
        <p class="sx-small sx-share-meta">${esc(meta)}</p>
        <h1 class="sx-display">${esc(titleText)}</h1>
        <p class="sx-body sx-share-desc">${esc(t('팀원이나 대표님께 결과물을 보여 드리는 읽기 전용 화면이에요. 확정이나 수정은 의뢰하신 분의 전용 링크에서 진행해 주세요.'))}</p>
      </header>
      <section class="sx-share-sec" aria-label="${esc(t('공유된 파일'))}">
        ${versions.length?`${mediaLists(versions,titleText,state.embedded===true,p.ratio)}${elsewhere}`:`<p class="sx-body">${esc(t('아직 공유할 완성본이나 시안이 올라오지 않았어요.'))}</p>`}
      </section>
      ${salesBlock(p.sales)}
      ${memoBlock(p.memo)}
      <footer class="sx-share-foot">
        <p class="sx-small">${esc(p.expiresAt?t('이 공유 링크는 {date}까지 열려 있어요.',{date:stamp(p.expiresAt)}):t('이 화면은 읽기 전용이에요.'))}</p>
        <a class="sx-quiet" href="./" data-action="share-home">${esc(t('SYNK PULSE 둘러보기'))}</a>
      </footer>
    </div>
  </div>`;
}
