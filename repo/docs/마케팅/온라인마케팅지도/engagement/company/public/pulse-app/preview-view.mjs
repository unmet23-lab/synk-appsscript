import {esc,safeUrl,stamp,PulseError} from './api.mjs';

const aspects={format:'영상 형식',visual:'표현 방식',mood:'분위기',pace:'편집 속도',subtitle:'자막',voice:'목소리',color:'색감',lighting:'조명'};
const st=s=>s.project?.studio||{};
const preview=s=>st(s).previews||{samples:[],sampleChoices:[],sampleHistory:[],confirmations:[],animatic:null};
const field=(label,name,value='',{textarea=false,placeholder='',required=false,max=1500,type='text',extra=''}={})=>`<label class="field">${esc(label)}${textarea?`<textarea name="${esc(name)}" rows="3" maxlength="${max}" placeholder="${esc(placeholder)}" ${required?'required':''}>${esc(value)}</textarea>`:`<input name="${esc(name)}" type="${type}" value="${esc(value)}" ${type==='number'?'':`maxlength="${max}"`} placeholder="${esc(placeholder)}" ${required?'required':''} ${extra}>`}</label>`;
const submit=label=>`<button type="submit" class="button primary" data-mutate>${esc(label)}</button>`;
const visibility=value=>`<label class="field">공개 범위<select name="visibility"><option value="internal" ${value!=='customer'?'selected':''}>제작자만 보기</option><option value="customer" ${value==='customer'?'selected':''}>고객에게 보이기</option></select><small>「고객에게 보이기」를 고르면 연결한 파일도 고객 화면에서 재생돼요.</small></label>`;
const assetOptions=(assets,chosen='',kind='')=>(assets||[]).filter(asset=>!kind||kind==='audio'&&/^(audio\/|video\/)/.test(asset.mimeType)||kind==='video'&&asset.mimeType.startsWith('video/')).map(asset=>`<option value="${esc(asset.id)}" ${chosen===asset.id?'selected':''}>${esc(asset.fileName)}</option>`).join('');
function upload(s,id){return s.mode==='staff'&&s.canEdit&&!s.demo?`<details class="form-panel preview-upload"><summary>비교·시험 재생용 파일 올리기</summary><form data-form="preview-upload" data-id="${id}"><label class="field">이미지·영상·임시 음성<input type="file" name="file" accept="image/png,image/jpeg,video/mp4,video/webm,audio/mpeg,audio/wav,audio/x-wav" required><small>PNG·JPEG·MP4·WebM·MP3·WAV, 100MB까지. 올린 뒤 아래에서 파일을 골라 공개해 주세요.</small></label>${submit('파일 올리기')}</form></details>`:'';}
function sampleMedia(sample){const url=safeUrl(sample.media?.url,{media:true});if(url){const mime=sample.media.mimeType;if(mime.startsWith('image/'))return `<img class="preview-sample-image" src="${esc(url)}" alt="${esc(sample.title)}" loading="lazy">`;if(mime.startsWith('video/'))return `<video class="preview-sample-image" src="${esc(url)}" controls playsinline preload="metadata" aria-label="${esc(sample.title)}"></video>`;if(mime.startsWith('audio/'))return `<audio src="${esc(url)}" controls preload="metadata" aria-label="${esc(sample.title)}"></audio>`;}return safeUrl(sample.url)?`<a class="button quiet" href="${esc(safeUrl(sample.url))}" target="_blank" rel="noopener noreferrer">참고 예시 열기 ↗</a>`:'<p class="small">연결된 파일이 없어요.</p>';}
function sampleEditor(s,sample={}){return `<form data-form="preview-sample" data-id="${esc(sample.id||'')}">${field('예시 이름','title',sample.title,{required:true,max:160,placeholder:'예: 차분한 제품 시연'})}<div class="field-grid"><label class="field">기존 참고자료<select name="referenceId"><option value="">선택하지 않음</option>${(st(s).references||[]).map(ref=>`<option value="${esc(ref.id)}" ${sample.referenceId===ref.id?'selected':''}>${esc(ref.label)}</option>`).join('')}</select></label><label class="field">또는 올린 파일<select name="assetId"><option value="">선택하지 않음</option>${assetOptions(st(s).assets,sample.referenceId?'':sample.assetId)}</select></label></div><p class="small">참고자료와 파일 중 하나를 고르고, 고객이 비교할 요소만 적어 주세요.</p><div class="field-grid">${Object.entries(aspects).map(([key,label])=>field(label,'aspect_'+key,sample.aspects?.[key]||'',{max:160,placeholder:{format:'제품 시연 / 상황극 / 브랜드 필름',visual:'실사 / 애니메이션 / 픽셀',mood:'차분한 / 유쾌한 / 긴장감 있는',pace:'느린 / 보통 / 빠른',subtitle:'간결한 하단 자막',voice:'차분한 설명',color:'따뜻한 색감',lighting:'부드러운 자연광'}[key]})).join('')}</div>${field('어떤 부분을 비교하면 좋을까요?','description',sample.description,{textarea:true,placeholder:'예: 이 예시에서는 색감과 편집 속도를 봐 주세요.'})}${visibility(sample.visibility)}${submit(sample.id?'저장':'비교 예시 추가')}</form>`;}
function choiceSummary(choice){return `<p class="small"><strong>${esc(choice.authorName)}</strong> · ${esc(stamp(choice.at))}${choice.current?'':' · 이전 예시에 남긴 선택'}</p><p><strong>원하는 요소</strong> ${choice.liked.map(key=>esc(aspects[key]+' · '+choice.aspects[key])).join(', ')||'선택 없음'}<br><strong>피할 요소</strong> ${choice.avoided.map(key=>esc(aspects[key]+' · '+choice.aspects[key])).join(', ')||'선택 없음'}</p>${choice.reason?`<p class="detail-copy">${esc(choice.reason)}</p>`:''}`;}
export function samplesPanel(s){
  const p=preview(s),editing=s.mode==='staff'&&s.canEdit;
  return `<section class="panel-card section-gap preview-samples" aria-labelledby="preview-samples-title"><span class="eyebrow ko">표현 비교</span><h3 id="preview-samples-title">예시를 보며 원하는 요소를 골라요.</h3><p>담당자가 준비한 예시에서 원하는 요소와 피할 요소를 골라 주세요. 예시를 그대로 따라 만드는 건 아니고, 고른 요소만 콘티에 살려요.</p>${editing?'<p class="small">이 프로젝트에 맞는 후보를 2~3개 올려 주세요. 설명이나 자료를 바꾸면 고객이 다시 골라요.</p>':''}<div class="preview-sample-grid">${p.samples.map(sample=>{const choices=p.sampleChoices.filter(choice=>choice.sampleId===sample.id),last=choices.filter(choice=>choice.current).at(-1);return `<article class="preview-sample"><div class="tags">${sample.visibility==='internal'?'<span class="tag warn">제작자만 보기</span>':''}${last?'<span class="tag green">고른 기록 있음</span>':''}</div><h4>${esc(sample.title)}</h4>${sampleMedia(sample)}<p class="detail-copy">${esc(sample.description)}</p><dl class="preview-aspects">${Object.entries(sample.aspects).map(([key,value])=>`<div><dt>${esc(aspects[key])}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>${s.mode==='customer'?`<form data-form="preview-choice" data-id="${esc(sample.id)}" data-revision="${esc(sample.revision)}"><fieldset><legend>어떤 요소가 좋거나 피하고 싶나요?</legend><div class="preview-choice-table"><div class="preview-choice-heading"><span>비교할 요소</span><span>원해요</span><span>피할래요</span></div>${Object.entries(sample.aspects).map(([key,value])=>`<div class="preview-choice-row"><span>${esc(aspects[key])}<small>${esc(value)}</small></span><label><input type="checkbox" name="liked" value="${key}" ${last?.liked.includes(key)?'checked':''}><span class="sr-only">${esc(aspects[key])} 원해요</span></label><label><input type="checkbox" name="avoided" value="${key}" ${last?.avoided.includes(key)?'checked':''}><span class="sr-only">${esc(aspects[key])} 피할래요</span></label></div>`).join('')}</div>${field('고른 이유나 바꾸고 싶은 점','reason',last?.reason||'',{textarea:true,placeholder:'예: 색감은 좋지만 자막은 더 크게 해 주세요.'})}${submit('저장')}</fieldset></form>`:''}${choices.length?`<details class="preview-choice-history"><summary>고른 기록 ${choices.length}개</summary>${choices.slice().reverse().map(choice=>`<div class="preview-history-item">${choiceSummary(choice)}</div>`).join('')}</details>`:''}${editing?`<details class="form-panel"><summary>이 예시 고치기</summary>${sampleEditor(s,sample)}</details>`:''}</article>`;}).join('')||'<p class="empty-note">담당자가 비교 예시를 준비하면 여기에 보여요.</p>'}</div>${editing?`${upload(s,'samples')}<details class="form-panel section-gap"><summary>비교 예시 준비</summary>${sampleEditor(s)}</details>`:''}</section>`;
}

function confirmationSnapshot(row){const snap=row.snapshot;if(!snap)return '';return `<details class="preview-confirmation-snapshot"><summary>그때 확인한 장면·파일·구간</summary><p class="small">임시 소리: ${esc(snap.audioName||'없음')}<br>시험 장면: ${esc(snap.testClipName||'준비 전')}${snap.testClipName?` · ${snap.testClipStart}초부터 ${snap.testClipDuration}초`:''}</p>${snap.note?`<p>${esc(snap.note)}</p>`:''}${snap.testNote?`<p>${esc(snap.testNote)}</p>`:''}<ol>${(snap.scenes||[]).map(scene=>`<li><strong>${esc(scene.title)}</strong> · ${scene.duration}초<br><span class="small">전달할 말: ${esc(scene.narration||'없음')}<br>화면 문구: ${esc(scene.screenText||'없음')}</span></li>`).join('')}</ol></details>`;}
function confirmation(s,scope,a){const rows=preview(s).confirmations.filter(row=>row.scope===scope),last=rows.filter(row=>row.current).at(-1),label=scope==='flow'?'전체 길이·대사량·장면 순서':'시험 구간의 얼굴·움직임·카메라·목소리';return `<div class="preview-confirmation">${last?`<p class="tag green">${esc(last.authorName)} · ${esc(stamp(last.at))} 확인</p>`:rows.length?'<p class="tag warn">내용이 바뀌어 다시 확인이 필요해요.</p>':''}${s.mode==='customer'&&!last?`<form data-form="preview-confirm" data-id="${scope}" data-signature="${esc(a.signature)}"><input type="hidden" name="scope" value="${scope}"><label class="preview-check"><input type="checkbox" name="confirmed" value="yes" required>${label}를 확인했습니다.</label>${field('확인 메모','note','',{textarea:true,placeholder:'다음 제작에서 참고할 점이 있다면 남겨 주세요.'})}${submit(scope==='flow'?'전체 흐름 확인':'시험 장면 확인')}</form>`:s.mode==='staff'?'<p class="small">확인은 고객이 고객 화면에서 남겨요.</p>':''}${rows.length?`<details><summary>확인 기록</summary>${rows.slice().reverse().map(row=>`<div class="preview-history-item"><p class="small">${esc(row.authorName)} · ${esc(stamp(row.at))} · ${row.current?'지금 내용':'이전 내용'}${row.note?`<br>${esc(row.note)}`:''}</p>${confirmationSnapshot(row)}</div>`).join('')}</details>`:''}</div>`;}
export function animaticPanel(s){
  const p=preview(s),a=p.animatic,editing=s.mode==='staff'&&s.canEdit;
  return `<section class="panel-card section-gap preview-animatic" data-preview-section aria-labelledby="animatic-title"><span class="eyebrow ko">움직이는 콘티</span><h3 id="animatic-title">움직이는 콘티로 흐름을 확인해요.</h3><p>장면을 정한 길이대로 이어서 보여 드려요. 소리는 흐름을 보려고 넣은 임시 소리예요.</p>${a?`${a.visibility==='internal'?'<span class="tag warn">제작자만 보는 준비 화면</span>':''}<p class="detail-copy">${esc(a.note)}</p><div data-animatic-player></div>${a.audio?`<p class="small">임시 소리: ${esc(a.audio.fileName)}</p>`:'<p class="small">임시 소리가 아직 없어 소리 없이 재생해요.</p>'}${a.visibility==='customer'?confirmation(s,'flow',a):''}<section class="preview-test-section"><h4>5~10초 실제 시험 장면</h4><p class="small">실제로 만든 짧은 구간에서 인물과 움직임, 카메라, 목소리를 확인해요. 위 콘티와 따로 확인해 주세요.</p>${a.testClip&&safeUrl(a.testClip.url,{media:true})?`<video data-preview-test src="${esc(safeUrl(a.testClip.url,{media:true}))}" controls playsinline preload="metadata" aria-label="실제 제작 시험 장면"></video><p class="small">확인할 구간: ${a.testClipStart}초부터 ${a.testClipDuration}초 · ${esc(a.testClip.fileName)}</p><button type="button" class="button" data-action="preview-test-play">시험 구간 재생</button><p class="small" data-preview-test-status role="status"></p><p class="detail-copy">${esc(a.testNote)}</p>${a.visibility==='customer'?confirmation(s,'test',a):''}`:'<p class="empty-note">시험 장면이 준비되면 여기서 따로 볼 수 있어요.</p>'}</section>`:'<p class="empty-note">담당자가 장면과 임시 소리를 준비하면 여기서 전체 흐름을 재생할 수 있어요.</p>'}${editing?`${upload(s,'animatic')}<details class="form-panel section-gap"><summary>전체 흐름·시험 장면 준비</summary><form data-form="preview-animatic"><label class="field">임시 음성·음악 파일<select name="audioAssetId"><option value="">무음으로 확인</option>${assetOptions(st(s).assets,a?.audioAssetId,'audio')}</select><small>MP3·WAV 또는 MP4·WebM의 소리를 장면과 함께 재생해요.</small></label>${field('전체 흐름에서 확인할 점','note',a?.note,{textarea:true})}<label class="field">실제 제작 시험 영상<select name="testClipAssetId"><option value="">아직 준비 전</option>${assetOptions(st(s).assets,a?.testClipAssetId,'video')}</select></label><div class="field-grid">${field('시험 구간 시작(초)','testClipStart',a?.testClipStart??0,{type:'number',extra:'min="0" max="36000" step="0.1"'})}${field('시험 구간 길이(초)','testClipDuration',a?.testClipDuration??7,{type:'number',extra:'min="5" max="10" step="0.1"'})}</div>${field('실제 시험 장면에서 확인할 점','testNote',a?.testNote,{textarea:true,placeholder:'예: 얼굴 유지, 손동작, 카메라 이동, 실제 목소리를 확인해 주세요.'})}${visibility(a?.visibility)}<p class="small">고객에게 보이는 장면만 재생해요. 장면·순서·소리·시험 영상을 바꾸면 전에 받은 확인은 기록으로만 남아요.</p>${submit('저장')}</form></details>`:''}</section>`;
}

// ── 1차안 꾸러미(12-18 설계 docs/마케팅/PULSE_의뢰흐름_20261104/룩보드_가편집_드라이브_설계_20261218.md) ──
// 의뢰서 프로젝트의 직원 화면에서 옛 「움직이는 콘티」 칸 대신 선다. 룩 보드 그림(여덟 장까지, 갈래와 짧은 설명)과 가편집 소리(MP3 · WAV 하나)를
// 준비해 두면 대표 검수 요청 때 장면과 함께 굳혀 올라가고, 손님에게는 대표가 승인한 뒤에만 보인다. 저장은 손님에게 아무것도 보내지 않는다.
const KIT_ASPECTS=[['texture','질감'],['color','색감'],['light','조명'],['mood','분위기']];
const KIT_MAX=8;
const kitOf=s=>{const kit=st(s).draftKit;return {look:Array.isArray(kit?.look)?kit.look:[],sound:kit?.sound||null,revision:kit?.revision||0,at:kit?.at||'',by:kit?.by||''};};
const kitAsset=(s,id)=>(st(s).assets||[]).find(asset=>asset.id===id)||null;
// 꾸러미에 넣을 수 있는 자료: 이 프로젝트에 올린 PNG · JPEG(룩 보드)와 MP3 · WAV(소리). 작업 소식 전용 그림과 손님 문의 사진은 빼고 고른다.
const kitUsable=asset=>!!asset&&asset.purpose!=='progress'&&asset.purpose!=='message';
export const kitImages=s=>(st(s).assets||[]).filter(asset=>kitUsable(asset)&&['image/png','image/jpeg'].includes(asset.mimeType));
export const kitSounds=s=>(st(s).assets||[]).filter(asset=>kitUsable(asset)&&['audio/mpeg','audio/wav'].includes(asset.mimeType));
const kitSeconds=s=>(st(s).scenes||[]).filter(scene=>scene.visibility==='customer').reduce((sum,scene)=>sum+(Number(scene.duration)||0),0);
const kitPhoto=s=>st(s).request?.answers?.package==='photo';
// 번역 안내: 번역이 비었으면 넣어 달라고, 한국어 설명을 고친 뒤 그대로인 번역이면 고치거나 맞다고 확인하게 한다(구현 검수 CB3 — 같은 글로 다시 저장해도 풀리지 않던 일).
function kitTrWarn(item,tr,name,off){
  if(!item?.trMissing)return '';
  if(!(item.tr?.locale===tr.locale&&item.tr?.note))return '<p class="small kit-warn">번역이 필요해요. 한국어 설명에 맞는 영어를 넣어 주세요.</p>';
  return `<p class="small kit-warn">한국어 설명이 바뀌었어요. 영어를 고치거나, 그대로 맞으면 확인에 표시하고 저장해 주세요.</p><label class="kit-tr-ok"><input type="checkbox" name="${name}"${off}> 영어가 지금 설명에 맞아요</label>`;
}
function kitRow(s,item,i,count,tr,editing){
  const off=editing?'':' disabled';
  const asset=kitAsset(s,item.assetId),src=safeUrl(asset?.url,{media:true});
  return `<li class="kit-row" data-kit-row data-remember-key="${esc(item.id||item.assetId||i)}" data-id="${esc(item.id||'')}" data-asset="${esc(item.assetId)}"${item.trMissing?' data-tr-missing':''}>
    <span class="kit-thumb">${src?`<img src="${esc(src)}" alt="" loading="lazy">`:'<span class="small">자료 없음</span>'}</span>
    <div class="kit-fields">
      <div class="kit-line"><label class="field kit-aspect">갈래<select name="aspect"${off}>${KIT_ASPECTS.map(([value,label])=>`<option value="${value}" ${item.aspect===value?'selected':''}>${label}</option>`).join('')}</select></label>
      <label class="field kit-note">설명 <small>120자</small><input name="note" maxlength="120" value="${esc(item.note||'')}"${off} placeholder="예: 거친 유리 질감, 차가운 새벽빛"></label></div>
      ${tr?`<label class="field kit-note">설명 (영어)<input name="noteTr" maxlength="240" value="${esc(item.tr?.locale===tr.locale?item.tr.note:'')}"${off}></label>${kitTrWarn(item,tr,'trOk',off)}`:''}
      <p class="small kit-name">${esc(asset?.fileName||'')}</p>
    </div>
    ${editing?`<div class="kit-acts"><button type="button" class="button quiet small-button" data-action="kit-up" data-index="${i}" ${i===0?'disabled':''}>앞으로</button><button type="button" class="button quiet small-button" data-action="kit-remove" data-index="${i}">빼기</button></div>`:''}
  </li>`;
}
export function draftKitPanel(s){
  if(!st(s).request?.draftKit)return '';
  const kit=kitOf(s),editing=s.mode==='staff'&&s.canEdit&&!s.demo,tr=s.project?.translation||null,photo=kitPhoto(s),number=st(s).request?.number||'<접수 번호>';
  const sound=kit.sound,soundAsset=sound?kitAsset(s,sound.assetId):null,soundSrc=safeUrl(soundAsset?.url,{media:true}),seconds=kitSeconds(s);
  const inLook=new Set(kit.look.map(item=>item.assetId)),pick=kitImages(s).filter(asset=>!inLook.has(asset.id)),sounds=kitSounds(s);
  const head=`룩 보드 ${kit.look.length}/${KIT_MAX}장${photo?'':`, 가편집 소리 ${sound?'있음':'없음'}`}`;
  return `<section class="panel-card section-gap draft-kit" data-draft-kit aria-labelledby="draft-kit-title">
    <span class="eyebrow ko">1차안 꾸러미</span><h3 id="draft-kit-title">${esc(head)}</h3>
    <p>대표 검수를 요청하면 장면과 함께 그때 모습 그대로 올라가요. 손님에게는 대표가 승인한 뒤에 보여요. 저장만으로는 손님에게 아무것도 가지 않아요.</p>
    ${kit.at?`<p class="small">마지막 저장 ${esc(stamp(kit.at))}, ${esc(kit.by||'담당자')}</p>`:''}
    <form data-form="draft-kit" data-revision="${kit.revision}">
      <h4 class="kit-h">룩 보드 <span class="small">질감, 색감, 조명, 분위기의 기준 그림</span></h4>
      ${kit.look.length?`<ol class="kit-rows">${kit.look.map((item,i)=>kitRow(s,item,i,kit.look.length,tr,editing)).join('')}</ol>`:'<p class="small">아직 룩 보드 그림이 없어요. 아래에서 그림을 올리거나 올린 그림에서 더해 주세요.</p>'}
      ${photo?'<p class="small">사진 상품에는 가편집 소리가 없어요.</p>':`<h4 class="kit-h">가편집 소리 <span class="small">목소리와 음악을 입힌 임시 소리</span></h4>
      ${sound?`<div class="kit-sound" data-kit-sound-box${sound.trMissing?' data-tr-missing':''}>${soundSrc?`<audio controls preload="metadata" src="${esc(soundSrc)}" data-kit-sound data-total="${seconds}"></audio>`:'<p class="small">소리 파일을 찾지 못했어요.</p>'}<p class="small" data-kit-length>컷 합 ${seconds.toFixed(1)}초</p><p class="small kit-name">${esc(soundAsset?.fileName||'')}</p>
        <label class="field kit-note">설명 <small>200자</small><input name="soundNote" maxlength="200" value="${esc(sound.note||'')}"${editing?'':' disabled'} placeholder="예: 차분한 여성 목소리, 잔잔한 피아노"></label>
        ${tr?`<label class="field kit-note">설명 (영어)<input name="soundNoteTr" maxlength="400" value="${esc(sound.tr?.locale===tr.locale?sound.tr.note:'')}"${editing?'':' disabled'}></label>${kitTrWarn(sound,tr,'soundTrOk',editing?'':' disabled')}`:''}
        <input type="hidden" name="soundAsset" value="${esc(sound.assetId)}">
        ${editing?'<button type="button" class="button quiet small-button" data-action="kit-sound-remove">소리 빼기</button>':''}</div>`:'<p class="small">아직 가편집 소리가 없어요.</p>'}`}
      ${editing&&(kit.look.length||sound)?'<button type="submit" class="button primary" data-mutate>꾸러미 저장</button>':''}
    </form>
    ${editing?`<div class="kit-adds">
      <form data-form="draft-kit-add" class="kit-add"><h4 class="kit-h">그림 더하기</h4>
        <label class="field">갈래<select name="aspect">${KIT_ASPECTS.map(([value,label])=>`<option value="${value}">${label}</option>`).join('')}</select></label>
        <label class="field">그림 올리기<input type="file" name="files" accept="image/png,image/jpeg" multiple><small>PNG나 JPEG 여러 장, 한 장에 100MB까지</small></label>
        ${pick.length?`<label class="field">또는 올린 그림에서<select name="assetId"><option value="">고르지 않음</option>${pick.map(asset=>`<option value="${esc(asset.id)}">${esc(asset.fileName)}</option>`).join('')}</select></label>`:''}
        <button type="submit" class="button small-button" data-mutate ${kit.look.length>=KIT_MAX?'disabled':''}>룩 보드에 더하기</button>
      </form>
      ${photo?'':`<form data-form="draft-kit-sound" class="kit-add"><h4 class="kit-h">${sound?'소리 바꾸기':'소리 넣기'}</h4>
        <label class="field">소리 올리기<input type="file" name="file" accept="audio/mpeg,audio/wav,audio/x-wav"><small>MP3나 WAV, 100MB까지. 영상 파일은 받지 않아요.</small></label>
        ${sounds.length?`<label class="field">또는 올린 소리에서<select name="assetId"><option value="">고르지 않음</option>${sounds.map(asset=>`<option value="${esc(asset.id)}" ${sound?.assetId===asset.id?'selected':''}>${esc(asset.fileName)}</option>`).join('')}</select></label>`:''}
        <button type="submit" class="button small-button" data-mutate>가편집 소리로 두기</button>
      </form>`}
    </div>`:''}
    <p class="small kit-drive">드라이브 <b>SYNK PULSE 1차안/${esc(number)}/룩보드</b>${photo?'':'나 <b>가편집</b>'} 폴더에 넣으면 10분 안에 여기로 들어와요. 앱에서 뺀 그림은 다시 들어오지 않아요.</p>
  </section>`;
}
// 꾸러미 올리기의 다시 누르기 기억: 여러 장을 올리다 끊기거나 저장이 막힌 뒤 같은 파일을 다시 고르면 올라간 자료를 다시 쓴다(구현 검수 CA3).
// 이름 · 크기 · 시각에 내용 지문까지 같은 파일만 다시 쓰고(같은 꼴의 다른 파일은 새로 올린다), 저장이 끝나면 모두 잊는다(구현 검수 GA3 · GA8).
export function kitUploadMemory({hash,upload}){
  const known=new Map();
  return {
    async put(file,projectId,assets=[]){
      const key=`${projectId}:${file.name}:${file.size}:${file.lastModified}`,seen=known.get(key),sum=await hash(file);
      if(seen&&sum&&seen.sum===sum&&assets.some(asset=>asset.id===seen.id))return seen.id;
      const id=await upload(file);known.set(key,{id,sum});return id;
    },
    clear(){known.clear();},
    get size(){return known.size;},
  };
}
// 파일 내용의 sha256(16진). 브라우저가 지문을 못 만들면 빈 글 — 그때는 다시 쓰지 않고 새로 올린다.
export async function fileSha256(file){
  try{const subtle=globalThis.crypto?.subtle;if(!subtle)return '';const bytes=new Uint8Array(await subtle.digest('SHA-256',await file.arrayBuffer()));return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');}catch{return '';}
}
// 꾸러미 폼의 지금 값 → 서버 draft_kit_save 꼴. order: 줄 순서를 바꾼 목록(앞으로 · 빼기), sound: undefined면 폼 그대로, null이면 뺀다.
export function draftKitValues(form,{order=null,sound,tr=false}={}){
  const rows=[...form.querySelectorAll('[data-kit-row]')].map(row=>{const value=name=>row.querySelector(`[name="${name}"]`)?.value??'';return {...(row.dataset.id?{id:row.dataset.id}:{}),assetId:row.dataset.asset,aspect:value('aspect'),note:value('note').trim(),...(tr?{translation:{note:value('noteTr').trim(),...(row.querySelector('[name="trOk"]')?.checked?{confirm:true}:{})}}:{})};});
  const look=order?order.map(index=>rows[index]).filter(Boolean):rows;
  const field=name=>form.querySelector(`[name="${name}"]`)?.value??'';
  const kept=field('soundAsset')?{assetId:field('soundAsset'),note:field('soundNote').trim(),...(tr?{translation:{note:field('soundNoteTr').trim(),...(form.querySelector('[name="soundTrOk"]')?.checked?{confirm:true}:{})}}:{})}:null;
  return {look,sound:sound===undefined?kept:sound};
}

export function previewSubmission(form){
  const values=Object.fromEntries(new FormData(form)),type=form.dataset.form;
  if(type==='preview-sample')return {action:'preview_save_sample',...(form.dataset.id?{id:form.dataset.id}:{}),title:values.title,referenceId:values.referenceId||null,assetId:values.assetId||null,aspects:Object.fromEntries(Object.keys(aspects).map(key=>[key,values['aspect_'+key]||''])),description:values.description,visibility:values.visibility};
  if(type==='preview-choice')return {action:'preview_choose_sample',sampleId:form.dataset.id,sampleRevision:Number(form.dataset.revision),liked:new FormData(form).getAll('liked'),avoided:new FormData(form).getAll('avoided'),reason:values.reason};
  if(type==='preview-animatic')return {action:'preview_save_animatic',audioAssetId:values.audioAssetId||null,testClipAssetId:values.testClipAssetId||null,testClipStart:Number(values.testClipStart),testClipDuration:Number(values.testClipDuration),note:values.note,testNote:values.testNote,visibility:values.visibility};
  if(type==='preview-confirm'){if(values.confirmed!=='yes')throw new PulseError('보내기 전에 확인 칸에 표시해 주세요.');return {action:'preview_confirm_animatic',signature:form.dataset.signature,scope:values.scope,note:values.note};}
  return null;
}
