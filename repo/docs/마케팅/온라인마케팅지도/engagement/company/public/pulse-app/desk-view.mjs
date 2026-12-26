import {esc,safeUrl} from './api.mjs';
import {LINES} from './shop-sheet.mjs';
import {KAKAO_STAGES,ADDON_META,ADDON_STATUS_LABEL,recommendedKakaoStage,renderKakaoMessage,applySalesUploadToDraft,isSameFilmIdentity} from './staff-helpers.mjs';

// 내부 확인 화면: 손님 답을 담당자가 보는 자리. 직원 화면에서만 불러온다(손님이 받는 묶음 · 오프라인 목록에 넣지 않는다).
// 자동 점검 → 1차 확인(도구가 올린 메모) → 사람이 묻기 · 모델 제안 · 확인 끝 · 판 보내기를 고른다.
const arrow='<span class="arw" aria-hidden="true">→</span>';
const line=(label,action,extra='')=>`<button type="button" class="btn-line" data-action="${action}" ${extra}>${esc(label)}</button>`;
const main=(label,action)=>`<button type="button" class="btn-main" data-action="${action}"><span>${esc(label)}</span>${arrow}</button>`;
// 메일 알림 한 줄(판 2): 연결 · 받는 곳 · 순간마다 마지막 상태. 「Gmail에 넘김」까지만 안다 — 도착 · 반송은 founder@ 받은편지함에서 본다.
const MAIL_MOMENT={request_received:'접수 확인',request_asked:'되묻기',direction_proposed:'방향 제안',draft_ready:'글 콘티',payment_requested:'결제 안내',images_ready:'장면 이미지',preview_ready:'영상 확인',final_ready:'납품',bonus_posted:'늦은 선물',staff_reply:'담당자 답',due_changed:'받으실 날 고침',payment_confirmed:'결제 확인',addon_updated:'추가 서비스',receipt_nudge:'수령 확인 안내',numbers_day:'숫자 볼 날'};
const MAIL_MOMENT_PHOTO={images_ready:'첫 장',preview_ready:'사진 확인'};
const mailAt=at=>{const ms=Date.parse(at);if(!Number.isFinite(ms))return '';const k=new Date(ms+9*3600000).toISOString();return `${Number(k.slice(5,7))}/${Number(k.slice(8,10))} ${k.slice(11,16)}`;};
function mailMoment(item){
  if(item.state==='sent')return `Gmail에 넘김 ${mailAt(item.at)}`;
  if(item.state==='skipped')return item.reason==='read'||item.reason==='acted'?'안 보냄 · 앱에서 먼저 보셨어요':item.reason==='expired'?'안 보냄 · 이틀이 지나서':'안 보냄';
  if(item.state==='failed')return '실패 · 직접 연락해 주세요';
  if(item.state==='unknown')return '보냈는지 확인 못 함 · 직접 연락해 주세요';
  return '보낼 차례';
}
/* 후속 안내(GD8): 손님이 동의한 3일 · 14일 후속 안내만 끄는 단추 — 진행 · 납품 메일은 그대로 간다. marketing: 'on' · 'off' · ''(동의 안 함). */ function mailBlock(m,photo=false,marketing=''){
  if(!m)return '';
  const head={not_connected:'연결 전',broken:'연결 끊김 · 관리자 설정에서 다시 연결',off:'꺼 둠',stopped:'비상 정지',on:m.recipient==='mail_off'?'이 의뢰는 껐어요':m.recipient==='no_email'?'주소 없음 · 휴대폰으로 직접 연락':m.override?'담당자가 고친 주소로 보내요':'의뢰서 주소로 보내요'}[m.connection]||'';
  const moments=Object.entries(m.moments||{}).map(([key,item])=>`<li>${esc(photo&&MAIL_MOMENT_PHOTO[key]||MAIL_MOMENT[key]||key)} · ${esc(mailMoment(item))}</li>`).join('');
  return `<div class="desk-mail"><p class="desk-mail-head">메일 알림 · ${esc(head)}${m.customerChanged&&m.connection==='on'&&m.recipient==='set'?' · 손님이 의뢰서 주소를 고쳐서 그 주소로 보내요':''}</p>${moments?`<ul class="desk-mail-list">${moments}</ul>`:''}${marketing==='on'?`<p class="desk-mail-marketing">후속 안내 동의함 ${line('후속 안내만 끄기','desk-marketing-off')}</p>`:marketing==='off'?'<p class="desk-mail-marketing">후속 안내 꺼짐</p>':''}
    <details class="desk-mail-edit"><summary>주소 고치기 · 메일 끄기</summary><form data-form="desk-contact"><label><span>알림 메일 주소</span><input type="email" name="email" value="${esc(m.email||'')}" maxlength="254" autocomplete="off"></label><label class="desk-mail-off"><input type="checkbox" name="mailOff" ${m.mailOff?'checked':''}> 이 의뢰는 메일 끄기</label><button type="submit" class="btn-line">저장</button></form></details></div>`;
}
// 영어 프로젝트(다국어 판 2): 손님에게 보이는 직원 글의 영어. 보내는 창마다 영어 칸이 있고, 여기서는 이미 보인 글(장면 · 일지 답 · 프로젝트 머리 · 보낸 파일 이름 등)의 영어를 넣거나 고친다.
// 확인한 영어만 손님에게 보이고, 빠졌거나 원문이 바뀐 칸은 손님에게 한국어 원문이 나간다. 저장하면 확인(reviewed)으로 남는다.
const TR_PART={ask:'되물은 것',model:'모델 제안',direction:'방향 안내',option:'방향 안',round:'보낸 판',scene:'장면',project:'프로젝트',message:'일지 답',version:'보낸 파일',progress:'작업 소식'};
const TR_FIELD={label:'물을 것',why:'이유',note:'메모',lead:'한 줄 안내',name:'이름',sentence:'한 문장',filmNote:'견본 설명',flow:'흐름',oneLine:'한 문장',title:'제목',description:'설명',summary:'만들 내용',nextStep:'다음 할 일',terms:'제작 범위',text:'글',guide:'사용 안내'};
const TR_STATE={missing:['빠짐','is-wait','저장'],stale:['원문이 바뀜','is-wait','확인하고 저장'],draft:['초안','is-wait','확인하고 저장'],same:['원문이 이미 영어','is-ok','저장'],ok:['확인','is-ok','고쳐 저장']};
// 납품 파일 이름처럼 직원이 처음부터 영어로 적은 칸은 빠진 것으로 세지 않는다(손님에게 그 글이 그대로 보인다).
const trState=entry=>!entry.text?(/[가-힣]/.test(entry.source)?'missing':'same'):!entry.fresh?'stale':entry.status!=='reviewed'?'draft':'ok';
function trLabel(key){
  const parts=key.split(':'),part=parts[0],field=['model','project'].includes(part)?parts[1]:parts[2];
  const name=(part==='version'&&field==='label')||(part==='scene'&&field==='title')?'이름':part==='round'&&field==='note'?'함께 보낸 말':TR_FIELD[field]||field;
  return `${TR_PART[part]||part} · ${name}${field==='flow'&&parts[3]!==undefined?' '+(Number(parts[3])+1):''}`;
}
const excerpt=text=>text.length>160?text.slice(0,160)+'…':text;
function translationBlock(tr,canEdit){
  if(!tr)return '';
  const lang={en:'영어',ja:'일본어'}[tr.locale]||tr.locale,order={missing:0,stale:1,draft:2,same:3,ok:4};
  // 결제 안내처럼 제 창에서만 고치는 칸(inline)은 이 목록에 그리지 않는다(셋째 서버 검수 GC1 — 고친 횟수와 결제 이력을 거치게).
  const rows=Object.entries(tr.entries||{}).filter(([,entry])=>!entry?.inline).map(([key,entry])=>({key,entry,state:trState(entry)})).sort((a,b)=>order[a.state]-order[b.state]);
  const gaps=rows.filter(row=>row.state!=='ok'&&row.state!=='same').length;
  const list=rows.map(({key,entry,state})=>`<form class="desk-tr-row" data-form="desk-translation" data-id="${esc(key)}"><p class="desk-tr-src"><i class="led ${TR_STATE[state][1]}"></i><b>${esc(trLabel(key))}</b><span class="desk-tr-state">${esc(TR_STATE[state][0])}</span></p><p class="desk-tr-ko" lang="ko">${esc(excerpt(entry.source))}</p><textarea name="text" rows="2" maxlength="${entry.max}" lang="${esc(tr.locale)}" aria-label="${esc(trLabel(key))} · ${esc(lang)}" ${canEdit?'':'disabled'}>${esc(entry.text)}</textarea>${canEdit?`<button type="submit" class="btn-line">${esc(TR_STATE[state][2])}</button>`:''}</form>`).join('');
  return `<section class="desk-tr"><h2 class="desk-h">손님에게 보일 ${esc(lang)} <span class="mono">${rows.length-gaps}/${rows.length}</span></h2><p class="desk-tr-note">이 의뢰는 ${esc(lang)}로 소통해요. 보내는 창마다 ${esc(lang)} 칸이 있고, 여기서는 이미 보인 글의 ${esc(lang)}를 넣거나 고쳐요. 확인한 ${esc(lang)}만 손님에게 보이고, 빠졌거나 원문이 바뀐 칸은 한국어 원문이 나가요.</p>${rows.length?`<details class="desk-tr-list" ${gaps?'open':''}><summary>${gaps?`손볼 칸 ${gaps}개`:'모두 확인했어요'} · 칸 ${rows.length}개</summary>${list}</details>`:`<p class="desk-tr-note">아직 손님에게 보인 직원 글이 없어요.</p>`}</section>`;
}
// 고객 전용 인물(판 3, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/인물판3_설계_20261110.md): 다음 행동 한 줄 → 손님 글 · 사진 → 견적 → 판(파일 올리기 · 보내기) → 승인 기록 → 사용 범위 → 상태 바꾸기.
// 전이 단추는 서버가 지금 상태에서 허락한 것(actions)만 그린다. 손님에게 보이는 글(왜 · 견적 범위 · 판 설명 · 이름 · 사용 범위)은 영어 프로젝트면 영어 칸을 함께 채워야 보내진다(서버 409).
// 폼마다 data-id를 작업 단위로 나눈다(쓰던 글 되살리기가 칸 이름이 같은 다른 폼으로 번지지 않게). 쓰기는 모두 인물 문서 판(revision)이 맞아야 한다.
const P_STATUS={submitted:'접수 · 검토 전',needs_materials:'손님 자료 보완 기다림',rights_pending:'당사자 동의 확인 중',reviewing:'검토 중',quote_review:'손님 견적 확인 기다림',reference_making:'기준 얼굴 만드는 중',reference_review:'손님 기준 얼굴 확인 기다림',building:'학습 · 검증 · 동작 시안 준비',motion_review:'손님 동작 시안 확인 기다림',ready:'준비 끝',withdrawn:'거둠',retired:'사용 마침',paused:'사용 중지(고객 브랜드에서 다뤄요)',deleting:'지우는 중(고객 브랜드에서 이어 해요)',deleted:'지움'};
const P_KIND={scope:'견적 · 범위',reference:'기준 얼굴',motion:'동작 시안',usage:'이번 광고 사용'},P_PURPOSE={identity:'출연하실 분',mood:'분위기 참고'};
const P_KEEP={once:'이번 광고만',reuse:'다음 광고에도'},P_RELATION={self:'본인',agency:'소속 모델',other:'그 밖의 분'},P_CONSENT={link:'확인 링크',document:'서류'};
const P_USAGE=[['brand','브랜드',80],['product','제품',120],['purpose','광고 목적',200,true],['media','매체',200,true],['regions','지역',120],['period','기간',120,true],['fee','비용',120],['schedule','일정',120],['note','메모',600]];
const P_ACTION={request_materials:['자료 더 요청',[['why','손님에게 보일 이유 한 줄',300,true]]],ask_rights:['당사자 동의 확인으로',[['why','손님에게 보일 이유 한 줄',300,true]]],start_review:['검토 시작',[]],send_quote:['견적 · 범위 보내기',[]],publish_reference:['기준 얼굴 보내기',[]],publish_motion:['동작 시안 보내기',[]],withdraw:['요청 거두기',[['why','손님에게 보일 이유 한 줄',300,true]]],retire:['사용 마침',[]]};
function personaDesk(list,canEdit){return (list||[]).map(p=>personaOne(p,canEdit&&p.canEdit!==false)).join('');}
// 90일 시계(판 4 설계 11-6): 제작으로 이어지지 않은 프로젝트의 브랜드 없는 인물은 마지막 움직임에서 90일 뒤 지운다 — 14일 전에 담당자 알림(예고)이 가고, 예고가 나간 인물만 지운다.
// 지운 뒤에는 그 묘비 날짜 한 줄만 남는다(손님 방도 같은 날짜를 본다). 날짜는 한국 날짜.
const kstDayOf=value=>{const ms=Date.parse(value);return Number.isFinite(ms)?new Date(ms+9*3600000).toISOString().slice(0,10):'';};
function personaClock(p){
  const s=p.stopped;if(!s)return '';
  if(s.unclear)return '<p class="desk-at">이 인물의 지우는 날을 셀 수 없어요 — 프로젝트 날짜를 읽지 못해 지우지 않고 두어요. 관리자에게 알려 주세요.</p>';
  // 90일 정리된 의뢰(지운 의뢰)에 남은 인물 — 정리 뒤 귀속을 취소한 인물 등. 그 프로젝트는 보관 상태라 기록을 남기려면 먼저 보관을 풀어야 하고(풀기 · 기록은 날을 옮긴다),
  // 원 프로젝트가 브랜드에 연결돼 있으면 브랜드 관리자의 보관으로도 남는다(화면 최종 검수 P2 · 서버 끝 판 검수 A1).
  if(s.retired)return `<p class="desk-sum desk-persona-clock"><i class="led is-wait"></i> 정리된 의뢰의 인물이에요 — ${s.noticed?'지우기 예고를 보냈어요 · ':''}<b>${esc(kstDayOf(s.deleteAt))}</b>에 이 인물과 손님 사진을 지워요. 이어 가려면 그 전에 이 프로젝트의 보관을 풀고 기록을 남기거나, 브랜드 관리자가 「내 모델」에서 보관을 정해야 해요.</p>`;
  // 예고는 지우는 날 14일 전에 나가므로 아직 90일이 차지 않았다 — 과거형으로 「90일 동안 없었어요」라 쓰지 않고 마지막 움직임 날을 적는다(화면 검수 A4).
  return s.noticed?`<p class="desk-sum desk-persona-clock"><i class="led is-wait"></i> 지우기 예고를 보냈어요 — <b>${esc(kstDayOf(s.deleteAt))}</b>에 이 인물과 손님 사진을 지워요(제작으로 이어지지 않았고 ${esc(kstDayOf(s.lastAt))} 뒤로 진행이 없어요). 이어 가려면 이 프로젝트에 기록을 남겨 주세요.</p>`
    :`<p class="desk-at desk-persona-clock">이 프로젝트가 ${esc(kstDayOf(s.deleteAt))}까지 움직이지 않으면 이 인물과 손님 사진을 지워요(제작으로 이어지지 않은 프로젝트). 기록을 남기면 그날부터 다시 90일이고, 시안 · 최종본이나 마감 기록이 있으면 지우지 않아요.</p>`;
}
// 의뢰 기록 90일 시계(판 4 설계 11-7): 의뢰서를 낸 프로젝트가 제작으로 이어지지 않은 채 멈추면 14일 전 예고 뒤 손님 답 · 연락처 · 보낸 파일 · 대화를 지운다.
// 서버는 예고가 나간 뒤(또는 날짜를 못 읽을 때)만 싣는다. 예고는 지우는 날 14일 전이라 아직 90일이 차지 않았다 — 마지막 움직임 날을 적는다.
const requestClockLine=c=>!c?'':c.unclear?'<p class="desk-at" data-request-clock>이 의뢰 기록의 지우는 날을 셀 수 없어요 — 날짜를 읽지 못해 지우지 않고 두어요. 관리자에게 알려 주세요.</p>'
  :`<p class="desk-sum desk-persona-clock" data-request-clock><i class="led is-wait"></i> 의뢰 기록 지우기 예고를 보냈어요 — <b>${esc(kstDayOf(c.deleteAt))}</b>에 손님 답 · 연락처 · 보낸 파일 · 대화를 지워요(제작으로 이어지지 않았고 ${esc(kstDayOf(c.lastAt))} 뒤로 진행이 없어요${c.keepPayment?' · 결제 기록은 남겨요':''}). 이어 가려면 이 프로젝트에 기록을 남겨 주세요(보관했으면 먼저 보관을 풀어 주세요).</p>`;
const personaRemoved=r=>r?`<section class="desk-persona" data-persona-removed><h2 class="desk-h">맞춤 인물${r.name?` · ${esc(r.name)}`:''} · 지움</h2><p class="desk-at">${esc(kstDayOf(r.at))}에 지웠어요 — 제작으로 이어지지 않은 채 90일 동안 진행이 없었어요. 손님이 다시 맡기려면 의뢰서에서 맞춤 인물을 다시 요청하고 사진을 다시 보내야 해요.</p></section>`:'';
function personaOne(p,canEdit){
  const en=!!p.locale&&p.locale!=='ko',input=(name,label,max,{area=false,required=false,value='',type='text',attrs=''}={})=>`<label><span>${esc(label)}</span>${area?`<textarea name="${name}" rows="2" maxlength="${max}" ${required?'required':''}>${esc(value)}</textarea>`:`<input type="${type}" name="${name}" value="${esc(value)}" ${type==='text'?`maxlength="${max}"`:''} ${required?'required':''} ${attrs}>`}</label>${en&&['why','scope','note','displayName',...P_USAGE.map(([key])=>key)].includes(name)&&!attrs.includes('data-no-tr')?`<label><span>${esc(label)} · 손님에게 보일 영어</span>${area?`<textarea name="${name}Tr" rows="2" maxlength="${max*2}" lang="en"></textarea>`:`<input name="${name}Tr" maxlength="${max*2}" lang="en">`}</label>`:''}`;
  const form=(action,inner,label,{key=action,main=false}={})=>canEdit?`<form class="desk-persona-form" data-form="desk-persona" data-id="${esc(p.id)}:${esc(key)}" data-persona="${esc(p.id)}" data-persona-action="${action}" data-revision="${p.revision}">${inner}<button type="submit" class="${main?'btn-main':'btn-line'}">${esc(label)}</button></form>`:'';
  const media=item=>String(item.mimeType).startsWith('video/')?`<video src="${esc(item.url)}" controls preload="metadata"></video>`:item.inline===false||!String(item.mimeType).startsWith('image/')?`<a href="${esc(item.url)}" download>${esc(item.fileName)}</a>`:`<img src="${esc(item.url)}" alt="">`;
  const req=p.request||{},asked=[['원하는 인상 · 참고할 점',req.look],['쓰임',req.use],['기간',P_KEEP[req.keep]],...(p.kind==='real'?[['관계',P_RELATION[req.relation]],['동의 확인 방법',P_CONSENT[req.consentWay]]]:[])].filter(([,value])=>value);
  const current=p.revisions.find(revision=>revision.id===p.currentRevisionId);
  // 판 파일 올리기: 새 판(또는 손님 확인 전 공개 판)에는 기준 얼굴 그림, 손님이 기준 얼굴을 확인한 지금 판에는 동작 시안 영상(서버 assertAssetUpload와 같은 조건).
  const roles=revision=>[...(revision.status==='draft'||revision.status==='published'&&!revision.referenceApproved&&['reference_review','reference_making'].includes(p.status)?[['reference','기준 얼굴 그림(PNG · JPEG)']]:[]),...(revision.id===p.currentRevisionId&&revision.referenceApproved&&['building','motion_review'].includes(p.status)?[['motion','동작 시안 영상(MP4 · WebM)']]:[])];
  const shown=revision=>new Set([...(revision.sent||[]),...(revision.reference?.assetIds||[]),...(revision.motion?.assetIds||[])]);
  const revisionView=revision=>{const allowed=canEdit?roles(revision):[],sent=shown(revision);return `<li><div><b>${revision.number}판 · ${esc({draft:'만드는 중',published:'보낸 판',superseded:'지난 판'}[revision.status]||revision.status)}${revision.referenceApproved?' · 손님이 기준 얼굴 확인':''}</b>${revision.method?`<small>방식 ${esc({reference:'참조 그림',lora:'LoRA 학습',other:'그 밖'}[revision.method.kind]||revision.method.kind)}${revision.method.base?` · ${esc(revision.method.base)}`:''}</small>`:''}${revision.reference?`<small>기준 얼굴 보냄 ${esc(mailAt(revision.reference.publishedAt))}${revision.reference.note?` · ${esc(revision.reference.note)}`:''}</small>`:''}${revision.motion?`<small>동작 시안 보냄 ${esc(mailAt(revision.motion.publishedAt))}${revision.motion.note?` · ${esc(revision.motion.note)}`:''}</small>`:''}
      ${revision.assets.length?`<div class="contact is-wide desk-persona-media">${revision.assets.map(item=>`<figure>${media(item)}<figcaption>${esc(item.role==='motion'?'동작 시안':'기준 얼굴')} · ${esc(item.fileName)}${sent.has(item.id)?' · 손님에게 보냄':''}</figcaption>${canEdit&&!sent.has(item.id)&&revision.status!=='superseded'?form('remove_asset',`<input type="hidden" name="revisionId" value="${esc(revision.id)}"><input type="hidden" name="assetId" value="${esc(item.id)}">`,'이 파일 지우기',{key:'remove:'+item.id}):''}</figure>`).join('')}</div>`:''}
      ${allowed.length?`<form class="desk-persona-form" data-form="desk-persona-asset" data-id="${esc(p.id)}:asset:${esc(revision.id)}" data-persona="${esc(p.id)}" data-revision-id="${esc(revision.id)}" data-revision="${p.revision}"><label><span>올릴 것</span><select name="role">${allowed.map(([value,label])=>`<option value="${value}">${esc(label)}</option>`).join('')}</select></label><label><span>파일</span><input type="file" name="file" accept="image/png,image/jpeg,video/mp4,video/webm" required></label><button type="submit" class="btn-line">판에 올리기</button></form>`:''}
      ${canEdit&&revision.status!=='superseded'?`<details class="desk-persona-more"><summary>만드는 방식 적기(내부)</summary>${form('set_method',`<input type="hidden" name="revisionId" value="${esc(revision.id)}"><label><span>방식</span><select name="kind">${[['reference','참조 그림'],['lora','LoRA 학습'],['other','그 밖']].map(([value,label])=>`<option value="${value}" ${revision.method?.kind===value?'selected':''}>${label}</option>`).join('')}</select></label>${input('base','바탕 모델 · 도구(내부)',120,{value:revision.method?.base||'',attrs:'data-no-tr'})}${input('note','메모(내부)',600,{area:true,value:revision.method?.note||'',attrs:'data-no-tr'})}`,'방식 저장',{key:'method:'+revision.id})}</details>`:''}</div></li>`;};
  // 전이마다 칸: 견적은 값 · 기간 · 수정 · 범위, 기준 얼굴은 보낼 판(그림이 있는 새 판 · 손님 확인 전 판), 동작 시안은 지금 판(영상이 있을 때).
  const sendable=p.revisions.filter(revision=>revision.status!=='superseded'&&!revision.referenceApproved&&revision.assets.some(item=>item.role==='reference'&&String(item.mimeType).startsWith('image/')));
  // 굵은 단추는 저희 차례에 앞으로 가는 일 하나뿐이다(손님이 보는 중에 다시 보내는 일은 가는 단추 · 「다시」).
  const ahead={send_quote:'reviewing',publish_reference:'reference_making',publish_motion:'building'};
  const transition=action=>{
    const [label,fields]=P_ACTION[action]||[action,[]],main=ahead[action]===p.status,again=!!ahead[action]&&!main;
    if(action==='send_quote')return form(action,`${input('price','인물 제작 값(원)',12,{required:true,type:'number',value:p.quote?.price??'',attrs:'min="0" max="100000000" step="1000"'})}${input('days','기간(일)',3,{required:true,type:'number',value:p.quote?.days??'',attrs:'min="1" max="120" step="1"'})}${input('revisions','수정 횟수',1,{required:true,type:'number',value:p.quote?.revisions??2,attrs:'min="0" max="9" step="1"'})}${input('scope','만들 범위(손님에게 보여요)',600,{area:true,required:true,value:p.quote?.scope||''})}`,p.quote?'견적 고쳐 다시 보내기':label,{main});
    if(action==='publish_reference'){if(!sendable.length)return current?.referenceApproved?'':`<p class="desk-at">기준 얼굴 그림을 판에 먼저 올려 주세요.</p>`;return form(action,`<label><span>보낼 판</span><select name="revisionId">${sendable.map(revision=>`<option value="${esc(revision.id)}">${revision.number}판</option>`).join('')}</select></label>${input('note','손님에게 보일 설명',600,{area:true})}`,again?'기준 얼굴 다시 보내기':label,{main});}
    if(action==='publish_motion'){if(!current?.assets.some(item=>item.role==='motion'))return `<p class="desk-at">동작 시안 영상을 지금 판에 먼저 올려 주세요.</p>`;return form(action,`<input type="hidden" name="revisionId" value="${esc(current.id)}">${input('note','되는 표현과 한계(손님에게 보여요)',600,{area:true})}`,again?'동작 시안 다시 보내기':label,{main});}
    return form(action,fields.map(([name,text,max,required])=>input(name,text,max,{required})).join(''),label);
  };
  const usage=p.usage;
  // 이름 없는 인물(판 4 운영 시험 P3): 기준 얼굴 단계(4/7)부터는 손님 화면 제목이 이름이라, 정하지 않았으면 한 줄로 알리고 이름 칸을 펼쳐 둔다(직원 화면).
  const unnamed=canEdit&&!p.displayName&&Number(p.step)>=4&&!['withdrawn','retired','deleting','deleted'].includes(p.status);
  return `<section class="desk-persona" data-persona-id="${esc(p.id)}"><h2 class="desk-h">맞춤 인물 · ${p.kind==='real'?'실제 인물':'새 가상 인물'}${p.displayName?` · ${esc(p.displayName)}`:''} · ${esc(P_STATUS[p.status]||p.status)}${p.step?` <span class="mono">${p.step}/7</span>`:''}</h2>
    <p class="desk-sum"><i class="led ${['quote_review','reference_review','motion_review','needs_materials'].includes(p.status)||p.status==='ready'&&usage&&!p.usageDone?'is-wait':p.usageDone||p.status==='retired'?'is-ok':'is-wait'}"></i> ${esc(p.next)}</p>
    ${personaClock(p)}${p.why?`<p class="desk-at">손님에게 보이는 이유: ${esc(p.why)}</p>`:''}${unnamed?'<p class="desk-at">손님에게 보일 이름을 아직 정하지 않았어요 — 손님 화면에는 「이름 없는 모델」 · 「내 모델의 모델」로 보여요. 아래 「이름 · 내부 메모」에서 정해 주세요.</p>':''}
    ${asked.length?`<dl class="kv">${asked.map(([key,value])=>`<div><dt>${esc(key)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`:''}
    <h3 class="desk-h">손님 사진 <span class="mono">${p.sources.length}</span></h3>${p.sources.length?`<div class="contact is-wide desk-persona-media">${p.sources.map(item=>`<figure>${media(item)}<figcaption>${esc(P_PURPOSE[item.purpose]||item.purpose)} · ${esc(item.fileName)}</figcaption></figure>`).join('')}</div>`:'<p class="desk-at">아직 없어요. 손님은 고객 방 인물 칸에서 보낼 수 있어요.</p>'}
    ${p.quote?`<h3 class="desk-h">견적</h3><p class="desk-sum">${esc(won(p.quote.price))} · ${p.quote.days}일 · 수정 ${p.quote.revisions}회 · ${esc(mailAt(p.quote.at))}</p><p>${esc(p.quote.scope)}</p>`:''}
    <h3 class="desk-h">판 <span class="mono">${p.revisions.length}</span></h3>${p.revisions.length?`<ul class="checks desk-persona-revisions">${p.revisions.map(revisionView).join('')}</ul>`:'<p class="desk-at">아직 판이 없어요. 견적을 손님이 확인하면 새 판을 열어 기준 얼굴을 올려요.</p>'}${p.canOpenRevision?form('open_revision','','새 판 열기'):''}
    ${p.approvals.length?`<h3 class="desk-h">손님 확인 기록</h3><ul class="checks">${p.approvals.map(item=>`<li><i class="led ${item.decision==='approve'?'is-ok':'is-wait'}"></i><div><b>${esc(P_KIND[item.kind]||item.kind)} · ${item.decision==='approve'?'승인':'고칠 점'}${item.revisionId?` · ${p.revisions.find(revision=>revision.id===item.revisionId)?.number||'?'}판`:''}</b><small>${esc(mailAt(item.at))} · ${esc(item.actorName||'손님')} · 초대 링크${item.note?` · ${esc(item.note)}`:''}</small></div></li>`).join('')}</ul>`:''}
    <h3 class="desk-h">이번 광고 사용 범위</h3>${usage?`<dl class="kv">${P_USAGE.filter(([key])=>usage[key]).map(([key,label])=>`<div><dt>${esc(label)}</dt><dd>${esc(usage[key])}</dd></div>`).join('')}</dl><p class="desk-at">${p.usageDone?'손님이 이번 광고 사용을 확인했어요 — 제작 설계에 인물이 붙었어요.':'손님 확인을 기다려요. 범위를 고치면 다시 확인받아요.'}</p>`:`<p class="desk-at">${p.step>=3&&!['withdrawn','retired'].includes(p.status)?'아직 정하지 않았어요. 아래에서 적어 손님에게 보내요(손님이 확인해야 제작 설계에 인물이 붙어요).':'아직 정하지 않았어요. 견적을 보낸 뒤 적을 수 있어요.'}</p>`}
    ${canEdit&&p.step>=3&&!['withdrawn','retired'].includes(p.status)?`<details class="desk-persona-more"><summary>${usage?'사용 범위 고쳐 보내기':'사용 범위 적어 보내기'}</summary>${form('set_usage',P_USAGE.map(([name,label,max,required])=>input(name,label+(required?' · 꼭':''),max,{area:name==='note',required,value:usage?.[name]||''})).join(''),'손님에게 보내기')}</details>`:''}
    ${canEdit&&p.actions.length?`<h3 class="desk-h">다음 단계</h3><div class="desk-persona-actions">${p.actions.map(transition).join('')}</div>`:''}
    ${canEdit?`<details class="desk-persona-more"${unnamed?' open':''}><summary>이름 · 내부 메모</summary>${form('set_name',input('displayName','손님에게 보일 인물 이름',40,{value:p.displayName}),'이름 저장')}${form('note',input('text','내부 메모(손님에게 안 보여요)',1000,{area:true,value:p.staffNote}),'메모 저장')}</details>`:''}
    ${p.kind==='real'?'<p class="desk-at">실제 인물 — 당사자 확인 쪽은 실제 인물 출연을 켤 때 열어요. 동의 증빙은 서버의 암호문 기록(편집 권한)으로만 남겨요.</p>':''}
    ${p.history?.length?`<details class="desk-persona-more"><summary>기록 ${p.history.length}줄</summary><ul class="desk-files">${p.history.slice(-30).reverse().map(entry=>`<li>${esc(mailAt(entry.at))} · ${esc(entry.action)} · ${esc(entry.actorKind==='customer'?'손님':entry.actorKind==='staff'?'직원':'서버')}${entry.from!==entry.to?` · ${esc(P_STATUS[entry.from]||entry.from||'—')} → ${esc(P_STATUS[entry.to]||entry.to)}`:''}</li>`).join('')}</ul></details>`:''}
  </section>`;
}
// 손님이 룩 보드 · 가편집 소리 칸에 남긴 의견(12-18 — 판의 parts): 칸마다 한 줄.
const ROUND_PARTS=round=>(Array.isArray(round.parts)?round.parts:[]).map(part=>`<small class="desk-part">${part.part==='sound'?'가편집 소리':'룩 보드'}${part.status==='changes'?` 의견: ${esc(part.text||'')}`:': 좋아요'}</small>`).join('');
const ROUND_STATE=round=>round.approvedAt?'확인 끝':round.feedbackAt?`의견 ${round.changes||0}개`:'고객이 보는 중';
// 결제(판 4, 12-03 결제 카드): 손님이 글 콘티를 승인 → 담당자가 「결제 안내 보냄」 창에 받는 계좌를 적어 보내면 금액과 함께 손님 방 결제 카드에 보인다 → 입금을 보고 입금한 날과 함께 결제 확인.
// 장면 이미지 판 · 시안은 결제 확인 뒤에만 보낸다(서버 문턱). 안내를 결제 상태의 칸으로 받지 않는 앞 판 서버(paymentGuide 없음)에는 앞 판 그대로 「나눈 말」에 금액과 계좌를 남긴 뒤 누르라고 쓴다.
const won=value=>Number.isSafeInteger(value)?(value&&value%10000===0?`${value/10000}만원`:`${value.toLocaleString('ko-KR')}원`):'';
// 크몽 선결제(12-07 Track 1): 크몽 손님은 먼저 결제하고 들어온다. 의뢰서 확인 전에도 크몽 주문 번호로 결제를 확인해 두면 글 콘티를 승인해도 결제 안내 · 결제 메일이 다시 뜨지 않는다.
// 이 서버가 안다고 알릴 때만(kmongPrepaid), 확인한 결제가 없을 때만(GA3 · CA5 — 의뢰서를 먼저 확인했거나 잘못 적은 결제를 취소한 뒤에도).
function prepaidBlock(r){
  /* GA4(v3) · GA1(v4-r5): 확인한 결제가 없고 방향 제안 · 시안이 나가기 전인 접수 · 검토 단계에만 크몽 선결제를 연다. */ if(!r.kmongPrepaid||r.payment?.status==='confirmed'||r.direction||(r.rounds||[]).length>0||!['writing','submitted','asking','confirmed'].includes(r.status))return ''; /* 12-18 크몽 직통 입구: 손님이 쓰는 중(writing)인 의뢰서에도 연다. */
  return `<section class="desk-pay" data-kmong-prepaid><h2>크몽 선결제</h2><p class="desk-at">크몽에서 먼저 결제하고 들어온 주문이면 지금 크몽 주문 번호로 결제를 확인해 두세요. 그러면 글 콘티를 승인해도 손님 방에 결제 안내가 다시 뜨지 않고 결제 메일도 나가지 않아요.</p><div class="desk-actions">${line('크몽 선결제 확인','desk-kmong-prepaid')}</div></section>`;
}
// 크몽 메시지 한 줄(12-07 Track 1 — 이중 장부 방어): 크몽 주문은 크몽 대화창에도 같은 매듭이 남아야 분쟁 때 근거가 된다. 네 매듭(방향 제안 · 글 콘티 승인 · 수정 횟수 · 최종본 납품)을
// 크몽 메시지에 붙여 넣을 한 줄로 만든다. 외부 링크 · 계좌는 넣지 않는다(크몽 정책).
export function kmongLines(r){
  const no=r.number?` (접수 ${r.number})`:'',d=r.direction,revisions=Number.isSafeInteger(r.revisionsAgreed)?r.revisionsAgreed:null;
  // 사진 상품(GA4)은 글 콘티 대신 첫 장, 영상 대신 사진으로 말한다.
  if(r.photo){
    const first=(r.rounds||[]).filter(item=>item.kind==='images').at(-1);
    return [
      {id:'direction',label:'방향 제안',ready:!!d&&d.status!=='declined',text:`[SYNK PULSE${no}] 방향 제안을 보내 드렸어요. 내 광고 방에서 마음에 드는 방향 하나를 골라 주세요.`},
      {id:'script',label:'첫 장 승인 확인',ready:!!first?.approvedAt,text:`[SYNK PULSE${no}] 첫 장을 승인해 주셔서 나머지 사진 제작을 시작해요. 첫 장을 승인하신 뒤 기획 방향을 바꾸실 때는 추가 주문으로 진행해요.`},
      {id:'revisions',label:'수정 횟수 안내',ready:revisions!==null,text:`[SYNK PULSE${no}] 사진이 나온 뒤 수정은 ${revisions}회예요. 첫 장 의견과, 합의와 다르게 만든 제작상 오류는 횟수에서 빼지 않고 바로잡아 드려요.`},
      {id:'final',label:'최종 사진 납품 완료',ready:!!r.delivered,text:`[SYNK PULSE${no}] 최종 사진 납품을 마쳤어요. 내 광고 방에서 파일을 받아 보신 뒤 크몽에서 구매확정을 눌러 주세요.`},
    ];
  }
  const round=(r.rounds||[]).filter(item=>item.kind==='script').at(-1);
  return [
    {id:'direction',label:'방향 제안',ready:!!d&&d.status!=='declined',text:`[SYNK PULSE${no}] 방향 제안을 보내 드렸어요. 내 광고 방에서 마음에 드는 방향 하나를 골라 주세요.`},
    {id:'script',label:'글 콘티 승인 확인',ready:!!round?.approvedAt,text:`[SYNK PULSE${no}] 글 콘티를 승인해 주셔서 컷마다 장면 이미지 제작을 시작해요. 콘티와 대표 장면을 승인하신 뒤 기획 방향이나 대본을 바꾸실 때는 추가 주문으로 진행해요.`},
    {id:'revisions',label:'수정 횟수 안내',ready:revisions!==null,text:`[SYNK PULSE${no}] 영상이 나온 뒤 수정은 ${revisions}회예요. 글 콘티 · 장면 이미지 의견과, 합의와 다르게 만든 제작상 오류는 횟수에서 빼지 않고 바로잡아 드려요.`},
    {id:'final',label:'최종본 납품 완료',ready:!!r.delivered,text:`[SYNK PULSE${no}] 최종본 납품을 마쳤어요. 내 광고 방에서 파일을 받아 보신 뒤 크몽에서 구매확정을 눌러 주세요.`},
  ];
}
// 매듭 전 줄(ready false)은 복사 단추를 끄고 글도 보이지 않는다 — 납품 전 구매확정 안내나 「수정은 null회」 같은 깨진 문장이 크몽에 붙지 않게(GA4).
function kmongBlock(r){
  if(!r.kmongOrder)return '';
  return `<section class="desk-pay desk-kmong" data-kmong-lines><h2>크몽 메시지에 남길 한 줄</h2><p class="desk-at">크몽 주문은 크몽 대화창에도 같은 매듭을 남겨 두세요. 복사해서 크몽 메시지에 그대로 붙여 넣으면 돼요.</p><ul class="desk-kmong-list">${kmongLines(r).map(item=>item.ready?`<li class="is-ready"><b>${esc(item.label)}</b><p class="desk-at" data-kmong-text="${esc(item.id)}">${esc(item.text)}</p><button type="button" class="btn-line" data-action="desk-kmong-copy" data-text="${esc(item.text)}">복사</button></li>`:`<li><b>${esc(item.label)}</b> <span class="desk-at">(아직 이 매듭 전)</span><button type="button" class="btn-line" disabled>복사</button></li>`).join('')}</ul></section>`;
}
function paymentBlock(r){
  // 결제 상태를 아는 서버(paymentFlow)에서만 — 옛 서버에는 결제 동작이 없다.
  // 의뢰서 확인 전(submitted · asking)이라도 크몽 선결제처럼 결제 기록이 이미 있으면 결제 상태 · 크몽 주문 번호 · 취소 길을 보인다(CA3).
  /* GA4 · GA10(v3): 의뢰서 확인 전에는 확인한 결제(크몽 선결제)만 보인다 — 취소한 선결제 뒤에 일반 「결제 안내 보냄」 · 「결제 확인」이 뜨지 않게. */ if(!r.paymentFlow||!(r.confirmed||r.status==='confirmed')&&r.payment?.status!=='confirmed')return '';
  const p=r.payment;
  const guided=!!r.paymentGuide,phase=r.payPhase||'';
  const state=!p?(r.payWaiting?(guided?'손님 화면에 결제 차례가 떠 있어요 · 「결제 안내 보냄」에서 받는 계좌를 적어 보내요':'손님 화면에 결제 차례가 떠 있어요 · 「나눈 말」에 금액과 계좌를 남긴 뒤 「결제 안내 보냄」을 눌러요'):'결제 안내 전 · 손님이 글 콘티(사진은 첫 장)를 승인하면 결제 안내가 떠요'):p.status==='requested'?`결제 안내 보냄 · ${won(p.amount)} · ${mailAt(p.requestedAt)}${guided&&p.revised&&p.guideAt?` · 고침 ${mailAt(p.guideAt)}`:''}`:p.status==='confirmed'?`결제 확인 · ${mailAt(p.confirmedAt)}${r.kmongOrder?` · 크몽${p.prepaid?' 선결제':''}${p.kmongOrderNo?` 주문 ${p.kmongOrderNo}`:''}`:''}${p.ref?` · ${p.ref}`:''}${p.dueDate?` · 받으실 날 ${p.dueDate}${p.dueChangedAt?' (다시 정함)':''}`:''}`:`결제 취소 · ${mailAt(p.cancelledAt)}${p.note?` · ${p.note}`:''}`;
  // 손님 방에 보이는 결제 안내(12-03 결제 카드): 열린 요청의 안내를 한 줄로 보이고, 받는 계좌 없이 열린 요청이면 다시 보내라는 줄을 둔다.
  const guideLine=guided&&p?.status==='requested'?(phase==='open'?`<p class="desk-at">손님 방 결제 안내: ${esc(String(p.guide||'').trim().replace(/\s*\n\s*/g,' / '))}${r.payCopy?` <b class="desk-pay-copy">손님이 복사하는 번호 ${esc(r.payCopy)}</b>`:''}</p>`:'<p class="desk-at desk-pay-warn"><b>받는 계좌가 아직 손님 방에 없어요.</b> 「결제 안내 다시 적기」로 받는 계좌를 적어 보내 주세요.</p>'):'';
  // 보냈는데 계좌번호를 하나로 읽지 못한 안내(12-25): 손님 방에 번호 복사와 「입금했어요」가 조용히 빠진다. 카드 결제 주소로만 받는 안내는 그대로 둔다.
  const blindLine=guided&&phase==='open'&&!r.payReadable?'<p class="desk-at desk-pay-warn"><b>안내에서 계좌번호를 하나로 찾지 못했어요.</b> 그래서 손님 방에 번호 복사와 「입금했어요」 단추가 없어요. 「결제 안내 다시 적기」에서 「받는 계좌: 은행 번호 예금주」처럼 한 줄에 번호 하나만 적어 주세요.</p>':'';
  // 손님의 입금 알림(12-24): 결제 확인이 아니라 통장을 봐 달라는 말이다. 확인은 지금처럼 「결제 확인」이 한다.
  const told=r.payTold,toldLine=told?`<p class="desk-at desk-pay-warn"><b>${told.current?'손님이 입금했다고 알렸어요.':'손님이 고치기 전 안내를 보고 입금했다고 알렸어요.'}</b> ${esc([told.amount?won(told.amount):'',mailAt(told.at)].filter(Boolean).join(', '))}. 통장을 보고 맞으면 「결제 확인」을 눌러 주세요.</p>`:'';
  // 받으실 날 고치기(운영 조각 6-A): 확인한 결제에서만, 이 서버가 안다고 알릴 때만(dueChange).
  const buttons=p?.status==='confirmed'?(r.dueChange?line('받으실 날 고치기','desk-due'):'')+line('결제 취소 적기','desk-pay-cancel'):line(p?.status==='requested'?'결제 안내 다시 적기':'결제 안내 보냄','desk-pay-request')+line('결제 확인','desk-pay-confirm')+(p?.status==='requested'?line('결제 취소 적기','desk-pay-cancel'):'');
  // 제작 자리(운영 조각 6-B): 결제 전에만 — 이 건 종류의 제작 중/자리 · 대기, 이 건이 자리 차례를 기다리면 손님 화면에 뜬 말. 자리가 없어도 결제 요청 · 확인은 막지 않는다(창에서 경고만).
  const k=r.seats?.[r.seatKind],seatLine=k&&p?.status!=='confirmed'&&p?.status!=='cancelled'?`제작 자리 ${r.seatKind==='photo'?'사진':'영상'} ${k.used}/${k.total} · 대기 ${r.seats.queue?.used??0}/${r.seats.queue?.total??0}${r.seat?` · 이 건은 자리 차례를 기다려요${p?.status==='requested'?'(결제 안내는 보냄)':`(손님 화면: 결제 안내 ${r.seat.when})`}`:''}`:'';
  return `<section class="desk-pay"><h2>결제</h2><p class="desk-sum"><i class="led ${p?.status==='confirmed'?'is-ok':'is-wait'}"></i> ${esc(state)}</p>${toldLine}${guideLine}${blindLine}${seatLine?`<p class="desk-at desk-seat${r.seat?' is-wait':''}">${esc(seatLine)}</p>`:''}<p class="desk-at">${r.photo?'첫 장은 결제 전에도 보내요. 첫 장을 승인받은 뒤의 판과 시안은 결제를 확인한 뒤에 보내요.':'장면 이미지 판과 시안은 결제를 확인한 뒤에 보내요.'} ${guided?'「결제 안내 보냄」에 받는 계좌를 적어 보내면 금액과 함께 손님 방 결제 안내에 보이고, 카드 결제 주소를 넣으면 카드 단추도 보여요. 결제가 들어오면 「결제 확인」에 입금한 날을 넣어 눌러요.':'「나눈 말」에 결제할 금액과 받을 계좌를 남기고 「결제 안내 보냄」을 눌러요. 입금이 들어오면 「결제 확인」을 눌러요.'}</p><div class="desk-pay-act">${buttons}</div></section>`;
}
// 제작 세부 단계(12-18 제작 과정 공유 설계 2절 · 7절): 제작 중일 때 손님 방 띠와 같은 칸을 담당자에게도 보인다. 서버가 안다고 알릴 때만(makeSteps).
// 한 번 누르면 다음 칸으로(확인 창 없이, 8초 되돌리기 알림). 단계 목록은 건너뛰기 · 되돌리기용. 칸마다 올린 소식 · 초안 수를 적어, 자료 없이 넘어가는 칸이 눈에 띄게 한다.
// 마지막 칸 다음은 칸이 아니라 시안 올리기다 — 시안을 올리면 손님 방이 영상(사진) 확인으로 넘어간다.
const stepName=(r,id)=>(typeof id==='string'&&r.stepNames&&Object.hasOwn(r.stepNames,id)?r.stepNames[id]:'')||r.make?.steps.find(step=>step.id===id)?.name||'';
function makeBlock(r){
  if(!r.makeSteps||!r.make)return '';
  const m=r.make,now=m.steps[m.now],next=m.steps[m.now+1],edit=r.canEdit!==false;
  const cell=step=>`<li class="is-${esc(step.state)}"${step.state==='now'?' aria-current="step"':''}><i aria-hidden="true"></i><b>${esc(step.no)} ${esc(step.name)}</b><small>${[step.posted?`소식 ${step.posted}`:step.state==='done'?'소식 없음':'',step.drafts?`초안 ${step.drafts}`:''].filter(Boolean).join(' · ')}</small></li>`;
  const pick=`<label class="desk-make-pick">단계 바로 고르기<select data-make-select data-from="${esc(now.id)}" data-since="${esc(m.at)}">${m.steps.map(step=>`<option value="${esc(step.id)}"${step.id===now.id?' selected':''}>${esc(step.no)} ${esc(step.name)}</option>`).join('')}</select></label>`;
  const act=edit?`<div class="desk-pay-act">${next?`<button type="button" class="btn-main" data-action="desk-make-next" data-step="${esc(next.id)}" data-from="${esc(now.id)}" data-since="${esc(m.at)}"><span>다음 단계로 · ${esc(next.name)}</span>${arrow}</button>`:''}${line('이 단계 소식 쓰기','desk-progress-new',`data-step="${esc(now.id)}"`)}</div>${pick}`:'';
  return `<section class="desk-make"><h2>제작 단계</h2><p class="desk-sum"><i class="led is-wait"></i> 지금 ${esc(now.no)} ${esc(now.name)}${m.at?` · ${esc(mailAt(m.at))}부터`:''}</p><ol class="desk-make-run" data-count="${m.steps.length}">${m.steps.map(cell).join('')}</ol>${next?'':'<p class="desk-at">마지막 단계예요. 시안을 올리면 손님 방이 확인 차례로 넘어가요.</p>'}${act}</section>`;
}
// 작업 소식(운영 조각 4): 제작 중 화면을 손님에게 — 초안으로 저장하고 「손님에게 올리기」를 눌러야 보인다(공개는 늘 사람이). 서버가 안다고 알릴 때만(progressFeed).
// 새 것이 위. 거둔 소식은 수만 적는다(손님에게는 이미 안 보인다).
const PROGRESS_STAGE={check:'확인',draft:'1차안',make:'제작',review:'영상과 납품'};
function progressBlock(r){
  if(!r.progressFeed||r.status==='retired')return '';
  const list=(r.progress||[]).filter(item=>item.state==='draft'||item.state==='posted').reverse(),gone=(r.progress||[]).filter(item=>item.state==='withdrawn').length,edit=r.canEdit!==false;
  const row=item=>`<li><i class="led ${item.state==='posted'?'is-ok':'is-wait'}"></i><div><b>${item.state==='posted'?`손님에게 올림 · ${esc(mailAt(item.postedAt))}`:'초안 · 손님에게 안 보여요'}${PROGRESS_STAGE[item.stage]?` · ${esc(r.photo&&item.stage==='review'?'사진과 납품':PROGRESS_STAGE[item.stage])}`:''}${item.stage==='make'&&stepName(r,item.step)?` · ${esc(stepName(r,item.step))}`:''}</b><small class="desk-progress-text">${esc(item.text)}</small>${item.pictures.length?`<span class="desk-progress-shots">${item.pictures.map((picture,index)=>picture.video?`<video src="${esc(picture.src)}" muted playsinline preload="metadata" width="64" height="48" aria-label="소식 클립 ${index+1}"></video>`:`<img src="${esc(picture.src)}" alt="소식 그림 ${index+1}" width="64" height="48" loading="lazy">`).join('')}</span>`:''}${edit?`<span class="desk-progress-act">${item.state==='draft'?line('고치기','desk-progress-edit',`data-id="${esc(item.id)}"`)+line('손님에게 올리기','desk-progress-post',`data-id="${esc(item.id)}"`):''}${line('거두기','desk-progress-withdraw',`data-id="${esc(item.id)}"`)}</span>`:''}</div></li>`;
  return `<section class="desk-progress"><h2>작업 소식</h2><p class="desk-at">손님 일지와 저희 차례 화면에 「작업 중인 화면이에요. 완성본이 아니에요」와 함께 보여요. 초안은 손님에게 안 보이고, 올리면 앱 안 · 기기 알림이 가요(메일은 없어요).</p>${list.length?`<ul class="checks">${list.map(row).join('')}</ul>`:''}${gone?`<p class="desk-at">거둔 소식 ${gone}개</p>`:''}${edit?`<div class="desk-pay-act">${line('소식 쓰기','desk-progress-new')}</div>`:''}</section>`;
}
// 보너스 꾸러미(12-18 · 설계 docs/마케팅/PULSE_의뢰흐름_20261104/납품보너스_전체받기_설계_20261218.md 2-5): 서버가 칸을 실었을 때만(꾸러미가 있는 상품).
// 상태 한 줄, 칸 넷의 찬 정도, 단추 — 채우기(없음 · 초안 · 거둠), 손님에게 올리기(초안이고 다 찼고 납품 묶음이 있을 때), 거두기(올림). 올린 뒤 납품이 바뀌었으면 거두고 고쳐 올리라고 쓴다.
const BONUS_STATE={none:'아직 없음',draft:'초안 · 손님에게 안 보여요',withdrawn:'거둠 · 손님에게 안 보여요'};
function bonusBlock(r){
  const b=r.bonus;if(!b||r.status==='retired')return '';
  const edit=r.canEdit!==false,plan=b.plan,filled=b.captions.filter(value=>value.trim()).length;
  const state=b.state==='posted'?`손님에게 올림 · ${mailAt(b.postedAt)}${b.stale?' · 납품이 바뀌어 지금은 손님에게 안 보여요':''}`:BONUS_STATE[b.state];
  const parts=[...(plan.reel?[b.reel?'짧은 판 있음':plan.reel==='optional'?'짧은 판 없음(넣을 때만)':'짧은 판 없음']:[]),`${plan.feed?'피드 사진':'썸네일'} ${b.thumbnails.length}/3`,`캡션 ${filled}/3`,b.hashtags.trim()?'해시태그 있음':'해시태그 없음',...(plan.replies?[b.replies?.length?`답변 ${b.replies.length}개`:'답변 없음(넣을 때만)']:[])];
  const ready=b.state==='draft'&&!b.missing.length&&b.delivered&&!b.old;
  const why=b.old&&b.state!=='posted'&&!b.missing.length?'앞 시안으로 만든 꾸러미예요. 「꾸러미 채우기」에서 새 시안에도 맞는지 확인하면 올릴 수 있어요.':b.state==='posted'&&b.stale?'새 납품에 맞게 고쳐 다시 올려 주세요.':b.state==='withdrawn'?'다시 올리려면 「꾸러미 채우기」에서 한 번 저장해 주세요.':b.state==='draft'&&!b.delivered?'납품 파일을 손님에게 올린 뒤에 꾸러미를 올릴 수 있어요.':b.state==='draft'&&b.missing.length?'빈 칸을 채우면 손님에게 올릴 수 있어요.':'';
  const reelName=plan.main?'본편 첫 3초를 바꾼 한 편':plan.seconds?`첫 3초를 바꾼 ${plan.seconds}초 릴스`:'짧은 판(넣을 때만)';
  return `<section class="desk-bonus" data-desk-bonus><h2>보너스 꾸러미</h2><p class="desk-sum"><i class="led ${b.state==='posted'&&!b.stale?'is-ok':'is-wait'}"></i> ${esc(state)}</p><p class="desk-at" data-desk-bonus-fill>${esc(parts.join(' · '))}</p>${b.thumbnails.length?`<span class="desk-progress-shots">${b.thumbnails.map((m,i)=>`<img src="${esc(m.src)}" alt="꾸러미 그림 ${i+1}" width="64" height="48" loading="lazy">`).join('')}</span>`:''}<p class="desk-at">납품 파일 옆에 손님이 받자마자 올릴 거리로 둬요. ${esc(plan.reel?reelName+', ':'')}캡션 세 안과 해시태그, ${plan.feed?'4:5로 잘라 둔 피드 사진 세 장':'썸네일 세 장'}${plan.replies?`, 손님 물음 답변 ${plan.replies}개예요`:'이에요'}. 납품하고 10분이 지난 뒤에 올리면 앱 알림과 메일이 가요.</p>${why?`<p class="desk-at" data-desk-bonus-why><b>${esc(why)}</b></p>`:''}${edit?`<div class="desk-pay-act">${b.state==='posted'?(b.stale?line('꾸러미 채우기','desk-bonus-edit'):'')+line('거두기','desk-bonus-withdraw'):line('꾸러미 채우기','desk-bonus-edit')+(ready?line('손님에게 올리기','desk-bonus-post'):'')}</div>`:''}</section>`;
}
// 움직이는 컷(12-24): 제작 중계가 붙인 클립을 사람이 보고 누를 때만 손님 방의 컷 띠에서 움직인다. 누르기 전까지 손님에게는 「만드는 중」이다.
// 새 컷은 골라진 채로 선다 — 이상한 컷만 표를 풀고 나머지를 보낸다. 처음 넷은 소리 없이 저절로 돌아 한눈에 견준다.
// 볼 컷이 있으면 제목 바로 아래에 크게 서고(알림을 누르고 들어와 바로 보게), 없으면 곁 칸의 제작 단계 아래로 물러난다.
const cutNo=cut=>String(cut.no).padStart(2,'0');
export const cutsShowLabel=n=>n?`새 컷 ${n}개 보여 드리기`:'보여 드릴 컷을 골라 주세요';
// 표를 푼 컷은 그사이 다른 컷이 붙어 칸이 다시 그려져도 풀린 채로 둔다(이상해서 뺀 컷이 말없이 다시 골라져 손님에게 가지 않게). 새로 구운 파일은 id가 달라 다시 골라진 채로 선다.
// 보여 드렸다가 거둔 파일(held)은 풀린 채로 서고, 다시 보내려면 사람이 표를 켠다. 손으로 고른 것은 그 파일을 보여 드리는 순간 잊는다.
// 새로 고쳐도 풀린 채로 남게 이 브라우저에 적어 둔다(마지막 여든 개).
const PICKS='synk-pulse-desk-cuts-v1',cutPicks=new Map((()=>{try{const kept=JSON.parse(localStorage.getItem(PICKS)||'[]');return Array.isArray(kept)?kept.filter(item=>Array.isArray(item)&&typeof item[0]==='string'&&typeof item[1]==='boolean'):[];}catch{return [];}})());
export const holdCut=(clip,held)=>{if(!clip||held===null&&!cutPicks.has(clip))return;if(held===null)cutPicks.delete(clip);else cutPicks.set(clip,!held);try{localStorage.setItem(PICKS,JSON.stringify([...cutPicks].slice(-80)));}catch{}};
const cutPicked=cut=>cutPicks.get(cut.clip.id)??!cut.held;
const deskFilm=(file,label,auto=false)=>`<video src="${esc(file.src)}${auto?'':'#t=0.1'}" controls controlslist="nodownload" muted loop playsinline preload="metadata"${auto?' autoplay':''} aria-label="${esc(label)}"></video>`;
function cutsBlock(r){
  const c=r.cuts;if(!c||r.status==='retired'||!c.open&&!c.shown)return '';
  for(const cut of c.list)if(cut.shown)holdCut(cut.shown.id,null);
  // 시안을 올려 확인 차례로 넘어가면 못 보낸 새 컷은 쓸 데가 없다. 보여 드린 컷만 접어 두고, 수정 제작으로 돌아오면 다시 선다.
  const live=c.open?c.list:[],edit=r.canEdit!==false&&c.open,fresh=live.filter(cut=>cut.fresh),shown=c.list.filter(cut=>cut.shown&&!fresh.includes(cut)),making=live.filter(cut=>!cut.fresh&&!cut.shown&&cut.state!=='wait'),wait=live.filter(cut=>!cut.shown&&cut.state==='wait'),nos=list=>list.map(cutNo).join(', ');
  const freshCell=(cut,i)=>`<li>${deskFilm(cut.clip,`${cutNo(cut)}번 새 컷`,i<4)}<label><input type="checkbox" data-desk-cut data-clip="${esc(cut.clip.id)}" value="${esc(cut.id)}"${cut.redo?' data-redo':''}${cutPicked(cut)?' checked':''}${edit?'':' disabled'}> <b>${cutNo(cut)}</b></label><small>${cut.held?'거둔 컷이에요. 다시 보내려면 표를 켜 주세요.':cut.redo?'고쳐 구운 컷 · 손님은 앞 컷을 보고 있어요':esc(excerpt(cut.what))}</small>${cut.redo&&edit?line('앞 컷 거두기','desk-cut-hide',`data-id="${esc(cut.id)}" data-no="${cut.no}"`):''}</li>`,picked=fresh.filter(cutPicked).length;
  const shownCell=cut=>`<li>${deskFilm(cut.shown,`${cutNo(cut)}번 보여 드린 컷`)}<b>${cutNo(cut)}</b><small>${esc(mailAt(cut.shownAt))}</small>${r.canEdit!==false?line('거두기','desk-cut-hide',`data-id="${esc(cut.id)}" data-no="${cut.no}"`):''}</li>`;
  return `<section class="desk-cuts" data-desk-cuts data-for="${esc(c.for)}"><h2>움직이는 컷${c.fresh?` <span class="desk-talk-n">새 컷 ${c.fresh}</span>`:''}</h2><p class="desk-sum"><i class="led ${c.fresh?'is-wait':'is-ok'}"></i> 컷 ${c.list.length}개 가운데 ${c.shown}개를 손님에게 보여 드렸어요</p>${fresh.length?`<ol class="desk-cut-grid">${fresh.map(freshCell).join('')}</ol>${edit?`<p class="desk-at">${c.fresh?'이상한 컷은 표를 풀어 주세요. ':''}누르면 손님 방의 컷이 바로 움직이고 알림이 한 번 가요.${fresh.some(cut=>cut.redo)?' 고친 컷은 앞 컷으로 되돌릴 수 없어요.':''}</p><div class="desk-pay-act"><button type="button" class="btn-main" data-action="desk-cuts-show"${picked?'':' disabled'}><span data-cuts-label>${cutsShowLabel(picked)}</span>${arrow}</button></div>`:''}`:''}${making.length||wait.length?`<p class="desk-at">${[making.length?`만드는 중 ${nos(making)}`:'',wait.length?`아직 ${nos(wait)}`:''].filter(Boolean).join(' · ')}</p>`:''}${shown.length?`<details class="desk-cut-past"><summary>보여 드린 컷 ${shown.length}개 보기</summary><ol class="desk-cut-grid">${shown.map(shownCell).join('')}</ol></details>`:''}</section>`;
}
// 함께 드리는 선물(12-24): 도구가 만들어 붙인 것을 사람이 보고, 납품할 때 「선물도 함께 보내기」로 함께 보낸다. 늦게 만든 것은 여기서 따로 보낸다.
export const GIFT_NAME={loop:'매장 화면용 반복 영상',making:'제작 과정 영상',sheet:'캐릭터 시트',profile:'프로필 그림'};
const GIFT_STATE={none:'아직 없어요',ready:'준비됐어요',old:'앞 시안으로 만든 것이라 다시 만들어야 해요',person:'앞 인물로 만든 것이라 다시 만들어야 해요',newer:'새 파일이 기다려요',hidden:'납품이 바뀌어 지금은 손님에게 안 보여요',withdrawn:'거뒀어요'};
// 납품한 뒤에 만든 선물이 기다리면 오늘 할 일이라 제목 바로 아래에 선다(12-26). 그 밖에는 곁 칸의 제자리다.
const giftsLate=r=>r.status!=='retired'&&!!r.gifts?.delivered&&r.gifts.waiting?.length>0;
function giftsBlock(r){
  const g=r.gifts;if(!g||r.status==='retired')return '';
  const edit=r.canEdit!==false,done=g.list.length>0&&g.list.every(item=>item.state==='posted'),row=item=>`<li><i class="led ${item.state==='posted'?'is-ok':'is-wait'}"></i><div><b>${esc(GIFT_NAME[item.kind]||item.kind)}</b><small>${item.state==='posted'?`손님에게 보여요 · ${esc(mailAt(item.at))}`:esc((item.seen?'손님은 앞 파일을 보고 있어요. ':'')+(GIFT_STATE[item.state]||'')+(item.state==='withdrawn'&&item.why?`. ${GIFT_STATE[item.why]}`:''))}</small>${item.files.length?`<span class="desk-gift-files">${item.files.map((file,i)=>file.video?deskFilm(file,GIFT_NAME[item.kind]||'선물 영상'):`<img src="${esc(file.src)}" alt="${esc(GIFT_NAME[item.kind]||'선물')} ${i+1}" loading="lazy">`).join('')}</span>`:''}${edit&&(item.shown||item.again)?`<span class="desk-progress-act">${item.again?line('다시 보내기','desk-gift-post',`data-kinds="${esc(item.kind)}"`):line('거두기','desk-gift-withdraw',`data-kind="${esc(item.kind)}"`)}</span>`:''}</div></li>`;
  const say=done?'손님 방의 문 안에 함께 들어 있어요':g.delivered?(g.waiting.length?'납품한 뒤에 만든 선물이 기다려요':g.list.some(item=>item.again)?'거둔 선물이 있어요':'아직 다 보내지 않았어요'):g.ready.ok?'모두 준비됐어요. 납품할 때 「선물도 함께 보내기」로 같이 가요':'납품할 때 함께 보내려면 더 만들 것이 있어요';
  return `<section class="desk-gifts" data-desk-gifts><h2>함께 드리는 선물</h2><p class="desk-sum"><i class="led ${done||!g.delivered&&g.ready.ok?'is-ok':'is-wait'}"></i> ${say}</p>${!g.delivered&&!g.ready.ok&&g.ready.missing.length?`<p class="desk-at">모자란 것: ${esc(g.ready.missing.join(', '))}</p>`:''}${g.list.length?`<ul class="checks">${g.list.map(row).join('')}</ul>`:''}${edit&&g.waiting.length?`<div class="desk-pay-act">${line(`선물 ${g.waiting.length}가지 보내기`,'desk-gift-post',`data-kinds="${esc(g.waiting.join(','))}"`)}</div>`:''}</section>`;
}
// 문의와 답(조각 B2 · 11-21): 손님 문의와 손님에게 보이는 답을 새 것부터. 답하지 않은 문의에 표를 달고, 답 칸은 손님에게 보이는 글로 보낸다.
// 답할 것이 없는 문의(인사 · 확인)는 「답 없이 닫기」로 숫자에서 뺀다(기존 처리 동작 resolve).
function talkBlock(r){
  const talk=r.talk;if(!talk||r.status==='retired')return '';
  const edit=r.canEdit!==false,who=item=>item.who==='customer'?(item.comment?'손님 글':'손님 문의'):item.who==='auto'?'자동 안내':item.name||'담당자';
  const row=item=>`<li data-message-id="${esc(item.id)}" tabindex="-1"><i class="led ${item.open?'is-wait':'is-ok'}"></i><div><b>${esc(who(item))} · ${esc(mailAt(item.at))}${item.open?' · 답을 기다려요':item.closed?' · 답 없이 닫음':''}</b><small class="desk-progress-text">${esc(item.text)}</small>${item.pictures.length?`<span class="desk-progress-shots">${item.pictures.map((src,index)=>`<img src="${esc(src)}" alt="손님이 붙인 사진 ${index+1}" width="64" height="48" loading="lazy">`).join('')}</span>`:''}${edit&&item.open?`<span class="desk-progress-act">${line('답 없이 닫기','resolve',`data-id="${esc(item.id)}"`)}</span>`:''}</div></li>`;
  return `<section class="desk-talk" data-desk-talk><h2>문의와 답${talk.open?` <span class="desk-talk-n">답할 문의 ${talk.open}</span>`:''}</h2>${talk.items.length?`<ul class="checks">${talk.items.map(row).join('')}</ul>${talk.more?`<p class="desk-at">앞선 글 ${talk.more}개는 「영상 확인」의 대화에 있어요.</p>`:''}`:'<p class="desk-at">아직 문의가 없어요.</p>'}${edit?`<form class="desk-talk-form" data-form="desk-reply"><label><span>손님에게 답하기</span><textarea name="text" rows="3" maxlength="3000" required placeholder="예) 첫 영상은 내일 오전에 올려 드릴게요."></textarea></label><p class="desk-at">손님에게 보여요. 보내면 손님 방의 「담당자와 나눈 말」에 뜨고 알림이 가요.</p><div class="desk-pay-act"><button type="submit" class="btn-line">답 보내기</button></div></form>`:''}</section>`;
}
// 인플루언서 광고 의뢰(조각 ② · 11-23, 설계 docs/디자인/PULSE고객경험_20261120/인플루언서_의뢰창_설계.md 9절): 의뢰 하나에 채널 하나.
// 손님 보냄 → 값 안내(금액 · 포함된 것 · 게시 예정일) → 손님 동의 → 「나눈 말」에 결제 안내를 남기고 결제 확인 → 게시(주소 · 「광고」 표시 확인) → 결과 한 줄. 열린 의뢰는 언제든 까닭과 함께 닫는다.
// 상태마다 다음 양식 하나만 연다. 영어 프로젝트면 손님에게 보일 글(포함된 것 · 결과 · 닫은 까닭)의 영어 칸을 함께 채워야 보내진다(서버 409).
const PPL_PLATFORM={instagram:'Instagram',youtube:'YouTube',tiktok:'TikTok',blog:'블로그'};
const PPL_STATE={sent:'손님이 보냄 · 값 안내를 보낼 차례',quoted:'값 안내 보냄 · 손님 답을 기다려요',agreed:'손님이 값에 동의 · 「나눈 말」에 결제 안내를 남기고 결제를 확인할 차례',paid:'결제 확인 · 채널 게시를 기다려요',posted:'게시 · 결과 한 줄을 쓸 차례',done:'마침',closed:'닫힘'};
const PPL_OURS=['sent','agreed','posted'];
const pplInput=(name,label,{max=200,type='text',required=false,value='',area=false,mode=''}={})=>`<label><span>${esc(label)}</span>${area?`<textarea name="${name}" rows="3" maxlength="${max}" ${required?'required':''}>${esc(value)}</textarea>`:`<input name="${name}" type="${type}" ${type==='text'?`maxlength="${max}"`:''} ${mode?`inputmode="${mode}"`:''} value="${esc(value)}" ${required?'required':''} autocomplete="off">`}</label>`;
function pplForm(item,english,said={}){
  const id=esc(item.id),en=english?'영어':'';
  if(item.status==='sent'||item.status==='quoted'){const q=item.quote||{};return `<form class="desk-talk-form desk-ppl-form" data-form="desk-people-quote" data-id="${id}"><h3 class="desk-h">${item.status==='quoted'?'값 다시 보내기':'값 안내 보내기'}</h3>${pplInput('amount','금액(원 · 결제 안내와 같은 값)',{max:12,mode:'numeric',required:true,value:Number.isSafeInteger(q.amount)?String(q.amount):''})}${pplInput('includes','포함된 것(손님에게 보여요 · 예: 게시 1회 · 직접 찍은 후기 포함)',{value:q.includes||''})}${english?pplInput('includesTr',`포함된 것 · ${en}`,{max:400,value:said[`people:${item.id}:includes`]?.text||''}):''}${pplInput('postBy','게시 예정일(비워도 돼요)',{type:'date',value:q.postBy||''})}<p class="desk-at">손님 방에 값 · 포함된 것 · 게시 예정일이 뜨고 알림과 메일이 가요. 손님이 동의하면 「나눈 말」에 결제 안내를 남겨 주세요.</p><div class="desk-pay-act"><button type="submit" class="btn-line">${item.status==='quoted'?'고친 값 보내기':'손님에게 값 보내기'}</button></div></form>`;}
  if(item.status==='agreed')return `<form class="desk-talk-form desk-ppl-form" data-form="desk-people-paid" data-id="${id}"><h3 class="desk-h">결제 확인</h3>${pplInput('ref','입금 메모(직원만 봐요)',{max:80})}<p class="desk-at">「나눈 말」에 결제할 금액과 받을 계좌를 남기고, 입금이 들어오면 눌러요. 그다음 채널에 영상을 넘겨요.</p><div class="desk-pay-act"><button type="submit" class="btn-line">결제를 확인했어요</button></div></form>`;
  if(item.status==='paid')return `<form class="desk-talk-form desk-ppl-form" data-form="desk-people-posted" data-id="${id}"><h3 class="desk-h">게시 알리기</h3>${pplInput('posts','게시물 주소(https · 한 줄에 하나, 다섯까지)',{max:5200,area:true,required:true})}<label class="desk-mail-off"><input type="checkbox" name="disclosed" required> 게시물에 「광고」 표시가 붙은 것을 확인했어요</label><p class="desk-at">손님 방에 게시물 링크가 뜨고 알림과 메일이 가요.</p><div class="desk-pay-act"><button type="submit" class="btn-line">손님에게 게시 알리기</button></div></form>`;
  if(item.status==='posted')return `<form class="desk-talk-form desk-ppl-form" data-form="desk-people-done" data-id="${id}"><h3 class="desk-h">결과 한 줄</h3>${pplInput('result','결과(손님에게 보여요 · 예: 3일 동안 조회 1.2만 · 댓글 문의 14건)',{max:300,required:true})}${english?pplInput('resultTr',`결과 · ${en}`,{max:600}):''}<div class="desk-pay-act"><button type="submit" class="btn-line">결과 보내고 마치기</button></div></form>`;
  return '';
}
function pplItem(item,{edit,english,said}){
  const ch=item.channel||{},open=!['done','closed'].includes(item.status),q=item.quote;
  const price=Number.isSafeInteger(ch.price)?`명단 값 ${won(ch.price)}`:'명단 값 없음';
  const facts=[q&&Number.isSafeInteger(q.amount)?`값 안내 ${won(q.amount)}${q.includes?` · ${q.includes}`:''}${q.postBy?` · 게시 예정 ${q.postBy}`:''}`:'',item.agreedAt?`손님 동의 ${mailAt(item.agreedAt)}`:'',item.paid?`결제 확인 ${mailAt(item.paid.at)}${item.paid.ref?` · ${item.paid.ref}`:''}`:'',item.status==='closed'&&item.closed?`${item.closed.by==='customer'?'손님이 거둠':'담당자가 닫음'} ${mailAt(item.closed.at)}${item.closed.why?` · ${item.closed.why}`:''}`:'',item.status==='done'&&item.result?`결과 · ${item.result}`:''].filter(Boolean);
  const posts=(Array.isArray(item.posts)?item.posts:[]).filter(href=>/^https:\/\//.test(href));
  // 보낼 때 복사해 둔 계정 이름 · 채널 주소 — 대표가 같은 채널을 두 칸에 넣었을 때 담당자가 겹친 의뢰를 알아보게(설계 9절 「같은 채널」 · 설계 검토 P2-3).
  const chUrl=typeof ch.url==='string'&&/^https:\/\//.test(ch.url)?ch.url:'',chLine=ch.handle||chUrl?`<small class="desk-progress-text">${ch.handle?esc(ch.handle):''}${ch.handle&&chUrl?' · ':''}${chUrl?`<a href="${esc(chUrl)}" target="_blank" rel="noopener noreferrer">${esc(chUrl)}</a>`:''}</small>`:'';
  return `<li data-ppl-desk="${esc(item.id)}" tabindex="-1"><i class="led ${item.status==='done'?'is-ok':PPL_OURS.includes(item.status)?'is-wait':''}"></i><div><b>${esc(ch.name||'')} · ${esc(PPL_PLATFORM[ch.platform]||ch.platform||'')}${ch.virtual?' · 가상 인물':''}</b><small>${esc(PPL_STATE[item.status]||item.status)} · 보냄 ${esc(mailAt(item.at))} · ${esc(price)}</small>
    ${chLine}${item.note?`<small class="desk-progress-text">손님 한마디: ${esc(item.note)}</small>`:''}${facts.map(line=>`<small class="desk-progress-text">${esc(line)}</small>`).join('')}
    ${posts.length?`<ul class="desk-files">${posts.map(href=>`<li><a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(href)}</a></li>`).join('')}</ul>`:''}
    ${edit&&open?`${pplForm(item,english,said)}<details class="desk-persona-more"><summary>의뢰 닫기</summary><form class="desk-talk-form desk-ppl-form" data-form="desk-people-close" data-id="${esc(item.id)}">${pplInput('why','닫는 이유(손님에게 보여요)',{max:300,required:true})}${english?pplInput('whyTr','닫는 이유 · 영어',{max:600}):''}<p class="desk-at">${item.status==='paid'||item.status==='posted'?'결제한 의뢰예요. 환불은 받은 곳에서 따로 처리해 주세요. ':''}손님에게 알림이 가요.</p><div class="desk-pay-act"><button type="submit" class="btn-line">의뢰 닫기</button></div></form></details>`:''}</div></li>`;
}
function peopleBlock(r){
  const list=Array.isArray(r.people)?r.people:[];if(!list.length)return '';
  const edit=r.canEdit!==false,english=!!r.translation,said=r.translation?.entries||{},order=items=>[...items].sort((a,b)=>String(b.at||'').localeCompare(String(a.at||'')));
  const open=order(list.filter(item=>!['done','closed'].includes(item.status))),gone=order(list.filter(item=>['done','closed'].includes(item.status)));
  const ours=open.filter(item=>PPL_OURS.includes(item.status)).length;
  return `<section class="desk-talk desk-ppl" data-desk-people><h2>인플루언서 광고 의뢰${ours?` <span class="desk-talk-n">우리 차례 ${ours}</span>`:''}</h2><p class="desk-at">의뢰 하나에 채널 하나예요. 값 안내 → 손님 동의 → 결제 확인 → 게시 → 결과 차례로 가고, 열린 의뢰가 있으면 프로젝트를 보관할 수 없어요.</p>
    ${open.length?`<ul class="checks">${open.map(item=>pplItem(item,{edit,english,said})).join('')}</ul>`:'<p class="desk-at">진행 중인 의뢰가 없어요.</p>'}
    ${gone.length?`<details class="desk-persona-more"><summary>지난 의뢰 ${gone.length}</summary><ul class="checks">${gone.map(item=>pplItem(item,{edit,english,said})).join('')}</ul></details>`:''}</section>`;
}
function actions(r){
  if(r.canEdit===false)return '<p class="desk-sum">이 프로젝트는 보기만 할 수 있어요.</p>';
  if(r.status==='retired')return '<p class="desk-sum">보존 기한이 끝나 자료를 지운 의뢰예요.</p>';
  if(!r.confirmed)return line('빠진 것 다시 묻기','desk-ask')+line('모델 제안하기','desk-propose')+main('확인 끝, 1차안 만들기로','desk-confirm');
  const last=r.rounds?.at(-1),d=r.direction,decided=!d||['chosen','settled'].includes(d.status),waitingDirection=r.canDirect&&!d;
  // 영상 전 확인 1/3은 방향과 모델이다. 방향을 정하기 전에는 1차안 보내기를 띄우지 않는다(옛 프로젝트 · 사진 상품은 그대로).
  const direction=r.canSettle?main('손님과 정한 안으로 정리','desk-settle'):r.canDirect?(d?.status==='open'?line('방향 고쳐 보내기','desk-direction'):main(d?'두 번째 방향 보내기':'방향 제안 보내기','desk-direction')):'';
  return direction+(r.needsModel?line('모델 제안하기','desk-propose'):'')+line('빠진 것 다시 묻기','desk-ask')+line('장면 구성 열기','tab','data-tab="storyboard"')+(last?.approvedAt&&last.kind==='images'||!decided||waitingDirection?'':sendButtons(r));
}
// 1차안 대표 검수(12-18): 직원은 「검수 요청」만, 대표는 바로 보내거나 기다리는 판을 손님 화면 순서로 검수한다. 서버가 이 흐름을 모르면(draftReview 없음) 옛 단추 그대로.
function sendButtons(r){
  const again=!!r.rounds?.length;
  if(!r.draftReview)return main(again?'새 판 보내기':'1차안 보내기','desk-send');
  const pending=r.pending;
  if(pending?.status==='waiting'&&pending.stale)return main(r.reviewer?(again?'새 판 만들기':'1차안 만들기'):'손님 답 반영해 다시 검수 요청','desk-send');
  if(pending?.status==='waiting')return r.reviewer?main('검수하고 보내기','desk-review'):line('검수 요청 고쳐 올리기','desk-send');
  if(r.reviewer)return main(again?'새 판 보내기':'1차안 보내기','desk-send');
  return main(pending?.status==='returned'?'고쳐서 다시 검수 요청':again?'새 판 검수 요청':'1차안 검수 요청','desk-send');
}
// 대표가 지금 검수할 판이 있는지 — 아래 단추 줄(actions · sendButtons)이 「검수하고 보내기」를 내는 조건과 같다.
const reviewReady=r=>r.canEdit!==false&&r.status!=='retired'&&!!r.confirmed&&actions(r).includes('data-action="desk-review"');
// 휴대폰에서는 단추 줄이 본문과 곁 칸을 다 지난 맨 아래(7,000px 남짓)에 있어 알림을 누르고 들어와도 찾지 못했다. 기다리는 판이 있을 때만 제목 바로 아래에도 둔다.
const reviewNow=r=>`<section class="desk-now" data-desk-now><p>${esc(shortAt(r.pending.submittedAt))}에 올린 1차안이 검수를 기다려요. 손님에게는 아직 가지 않았어요.</p>${main('검수하고 보내기','desk-review')}</section>`;
const KIND_LABEL=(kind,photo)=>kind==='images'?(photo?'첫 장':'장면 이미지'):'글 콘티';
const shortAt=value=>{const ms=Date.parse(value||'');if(!Number.isFinite(ms))return '';const d=new Date(ms+9*36e5);return `${d.getUTCMonth()+1}월 ${d.getUTCDate()}일 ${String(d.getUTCHours()).padStart(2,'0')}:${String(d.getUTCMinutes()).padStart(2,'0')}`;};
// 대표 검수 칸: 기다리는 판(누가 언제 올렸는지 · 요청 뒤 고쳐진 컷 수)이나 돌려보낸 까닭. 대표에게는 검수 창 단추가 아래 단추 줄에 있다.
// 지난 까닭(12-25): 다음 판을 올리면 앞에 돌려보낸 까닭이 사라져 같은 지적을 또 받을 수 있었다. 최근 것부터 여섯 줄.
const pastReturns=r=>r.returns?.length?`<details class="desk-past"><summary>앞서 돌려보낸 까닭 ${r.returns.length}</summary><ul class="checks">${r.returns.map(item=>`<li><i class="led is-ok"></i><div><b>${item.round}판 · ${esc(KIND_LABEL(item.kind,r.photo))} · ${esc(shortAt(item.at))}</b><small>${esc(item.by||'대표')}: ${esc(item.note)}</small></div></li>`).join('')}</ul></details>`:'';
function reviewBlock(r){
  const pending=r.pending;if(!r.draftReview)return '';
  if(!pending)return r.returns?.length?`<section data-desk-review><h2>대표 검수</h2>${pastReturns(r)}</section>`:'';
  const next=(r.rounds?.length||0)+1,changed=pending.cuts.filter(cut=>cut.changed).length;
  if(pending.status==='returned')return `<section data-desk-review><h2>대표 검수 <span class="desk-at">${esc(shortAt(pending.returnedAt))}</span></h2><ul class="checks"><li><i class="led is-wait"></i><div><b>${next}판 · ${esc(KIND_LABEL(pending.kind,r.photo))} · 돌려받았어요</b><small>${esc(pending.returnedBy||'대표')}: ${esc(pending.returnNote)}</small></div></li></ul>${pastReturns(r)}</section>`;
  const say=pending.stale?'올린 뒤 손님이 앞 판에 답했어요. 손님 답을 반영해 다시 검수를 요청해 주세요. 이 판은 손님에게 가지 않아요.':r.approverMissing?'승인할 대표가 정해져 있지 않아 이 판을 보낼 수 없어요. 관리 화면에서 회사 주인을 확인해 주세요.':r.reviewer?'손님에게 가기 전에 확인해 주세요.':'대표 확인을 기다려요. 손님에게는 아직 가지 않았어요.';
  return `<section data-desk-review><h2>대표 검수 <span class="desk-at">${esc(shortAt(pending.submittedAt))}</span></h2><ul class="checks"><li><i class="led is-wait"></i><div><b>${next}판 · ${esc(KIND_LABEL(pending.kind,r.photo))} · ${pending.cuts.length}${r.photo?'장':'컷'}</b><small>${esc(pending.submittedBy||'담당')}님이 올렸어요. ${say}${changed?` 올린 뒤 고친 ${r.photo?'장':'컷'} ${changed}개는 올린 때 모습으로 보내요.`:''}</small></div></li></ul>${pastReturns(r)}</section>`;
}
// 어디서 오셨는지(12-25): 우리 주소에 붙인 이름을 사람 말로. 규칙(자리-종류-무엇-모양)에 맞는 것만 풀고, 모르는 이름은 그대로 보인다.
const FROM_PLACE={ig:'인스타그램',fb:'페이스북',yt:'유튜브',tt:'틱톡',nv:'네이버',kakao:'카카오톡',th:'스레드',blog:'블로그',mail:'메일'},FROM_KIND={ad:'광고',bio:'프로필 링크',post:'게시물',dm:'메시지'},FROM_SHAPE={reels:'릴스',feed:'피드',story:'스토리',shorts:'쇼츠',video:'영상',search:'검색'};
export function cameFromText(value){
  const parts=String(value||'').split('-').filter(Boolean),of=(names,key)=>key&&Object.hasOwn(names,key)?names[key]:'',place=of(FROM_PLACE,parts[0]),kind=of(FROM_KIND,parts[1]),shape=of(FROM_SHAPE,parts.at(-1));
  return place?`${[place,shape,kind].filter(Boolean).join(' ')}를 보고 오셨어요 (${value})`.replace(/([가-힣])를 보고/,(all,last)=>(last.charCodeAt(0)-0xac00)%28?`${last}을 보고`:all):`오신 곳: ${value}`;
}
function kakaoBlock(r){
  if(!r.showHelpers||r.status==='retired')return '';
  const prepaid=r.payment?.status==='confirmed'&&r.payment?.prepaid===true;
  const stage=r.kakaoStage||recommendedKakaoStage(r.roomState||'',{payPhase:r.payPhase||'',reviewPhase:r.reviewPhase||'',prepaid});
  const hasInvite=!!(r.inviteUrl||r.inviteActive);
  const message=renderKakaoMessage(stage,r.projectRef||{title:r.title,customerName:'',studio:{request:{number:r.number}}},{templates:r.opsSettings?.kakaoTemplates,inviteUrl:r.inviteUrl||'',inviteCode:r.inviteCode||''});
  // 초대코드가 든 문구인데 이 화면이 코드를 모르면(새로고침 · 다른 기기) 글 상자 대신 안내와 「초대코드 만들기」를 둔다(12-18 설계 검토 CA3).
  const needsCode=!message;
  return `<section class="desk-kakao" data-desk-kakao>
    <h2>카톡 안내 1클릭 복사</h2>
    ${r.mail?.recipient==='no_email'?'<p class="desk-at desk-phone-only" data-desk-phone-only><b>번호만 남기신 손님이에요.</b> 메일이 없어 소식이 저절로 가지 않으니, 단계가 바뀔 때마다 이 글을 복사해 보내 주세요.</p>':''}
    <div class="desk-kakao-pills" role="group" aria-label="안내 단계">${KAKAO_STAGES.filter(item=>item.key!=='kmong'||prepaid||r.kmongOrder||stage==='kmong').map(item=>`<button type="button" class="desk-pill${stage===item.key?' is-on':''}" data-action="desk-kakao-stage" data-stage="${item.key}" aria-pressed="${String(stage===item.key)}">${esc(item.label)}</button>`).join('')}</div>
    ${needsCode?`<p class="desk-at desk-kakao-need" data-kakao-need>${hasInvite?'초대코드는 만든 그 화면에서만 보여요. 이 문구를 보내려면 새 초대코드로 바꿔 주세요. 앞 링크와 코드는 그때 끝나요.':'초대코드를 만들면 이 문구를 복사할 수 있어요.'}</p>`:`<textarea class="desk-kakao-text" data-kakao-text rows="4" aria-label="카톡 안내 문구">${esc(message)}</textarea>`}
    <div class="desk-pay-act">
      <button type="button" class="btn-main" data-action="desk-kakao-copy"${needsCode?' disabled':''}><span>문구 복사하기</span>${arrow}</button>
      ${needsCode&&r.canEdit!==false?`<button type="button" class="btn-line" data-action="invite">${hasInvite?'새 초대코드로 교체':'초대코드 만들기'}</button>`:!r.inviteUrl&&r.canEdit!==false?`<button type="button" class="btn-line" data-action="invite">${hasInvite?'새 초대 링크로 교체':'초대 링크 먼저 만들기'}</button>`:''}
    </div>
  </section>`;
}
function accessLinksBlock(r){
  if(!r.showHelpers)return '';
  const share=r.share||{};
  const edit=r.canEdit!==false;
  const hasInvite=!!(r.inviteUrl||r.inviteActive);
  const shareScope=r.hasFinals
    ?'완성 영상과 발행된 판매 결과 · 월간 요약 메모만 보여요(연락처 · 계좌 · 내부 메모 제외).'
    :r.hasPreview
    ?'아직 최종본 전이라 공유 시 현재 최신 시안 영상과 발행된 판매 결과 · 월간 요약 메모가 함께 보여요(연락처 · 계좌 · 내부 메모 제외).'
    :'완성 영상(납품 전이면 최신 시안)과 발행된 판매 결과 · 월간 요약 메모만 보여요(연락처 · 계좌 · 내부 메모 제외).';
  return `<section class="desk-access" data-desk-access>
    <h2>고객 초대 · 팀 공유 링크</h2>
    <div class="desk-access-box">
      <p class="desk-at"><b>고객 전용 방 링크</b> · 이 프로젝트만 열려요.${!r.inviteUrl&&r.inviteActive?' (현재 유효한 초대 링크가 열려 있어요. 교체하면 기존 링크와 손님 접속이 끊겨요.)':''}</p>
      ${r.inviteCode?`<div class="desk-code" data-invite-code><span class="desk-code-k">초대코드</span><b class="desk-code-v" translate="no">${esc(r.inviteCode)}</b><button type="button" class="btn-line" data-action="copy-invite-code">코드 복사</button></div><p class="desk-at">손님이 앱 첫 화면 「내 광고 방」에서 이 코드를 넣으면 방이 열려요. 코드는 이 화면에서만 보여요.</p>`:''}
      ${r.inviteUrl?`<input type="text" class="desk-url-input" name="invite-url" value="${esc(r.inviteUrl)}" readonly aria-label="고객 초대 링크"><div class="desk-pay-act"><button type="button" class="btn-line" data-action="copy-invite">초대 복사</button><a class="btn-line" href="${esc(r.inviteUrl)}" target="_blank" rel="noopener noreferrer">고객 화면 열기 ↗</a></div>`:''}
      ${edit?`<div class="desk-pay-act"><button type="button" class="btn-line" data-action="invite">${hasInvite?'새 코드와 링크로 교체':'초대코드와 링크 만들기'}</button><button type="button" class="btn-line is-danger" data-action="revoke">접근 끊기</button></div>`:''}
    </div>
    <div class="desk-access-box">
      <p class="desk-at"><b>팀원 · 대표님 읽기 전용 공유</b> · ${shareScope}</p>
      ${share.url?`<input type="text" class="desk-url-input" value="${esc(share.url)}" readonly aria-label="읽기 전용 공유 링크"><div class="desk-pay-act"><button type="button" class="btn-line" data-action="share-copy" data-url="${esc(share.url)}">공유 복사</button><a class="btn-line" href="${esc(share.url)}" target="_blank" rel="noopener noreferrer">미리 보기 ↗</a></div>`:share.active?`<p class="desk-at">공유 링크가 열려 있어요(${esc(mailAt(share.createdAt))} 발급 · 30일 유효).</p>`:'<p class="desk-at">아직 열린 공유 링크가 없어요.</p>'}
      ${edit?`<div class="desk-pay-act"><button type="button" class="btn-line" data-action="share-issue">${share.active?'새 공유 링크 발급':'공유 링크 만들기'}</button>${share.active?'<button type="button" class="btn-line is-danger" data-action="share-revoke">공유 닫기</button>':''}</div>`:''}
    </div>
  </section>`;
}
function addonsSummaryBanner(r){
  const list=Array.isArray(r.addons)?r.addons:[];
  const open=list.filter(item=>['sent','reviewing','quoted','active'].includes(item?.status));
  if(!open.length)return '';
  return `<section class="desk-addon-banner" data-desk-addons-banner>
    <h2>추가 서비스 요청 <span class="desk-talk-n">${open.length}건 진행 중</span></h2>
    <ul class="checks">${open.map(item=>`<li><i class="led ${item.status==='sent'?'is-wait':'is-ok'}"></i><div><b>${esc(item.name||ADDON_META[item.addonId]?.name||item.addonId)}</b><small>${esc(ADDON_STATUS_LABEL[item.status]||item.status)}${item.note?` · ${esc(item.note)}`:''}</small></div></li>`).join('')}</ul>
    <div class="desk-pay-act">${line('마케팅 · 결과에서 처리하기','tab','data-tab="results"')}</div>
  </section>`;
}
// 함께 보낸 우리 가게 한 장(12-25): 의뢰서가 묻지 않는 값, 운영 조건, 말투가 여기 있다. 손님께 다시 여쭙기 전에 먼저 본다.
function sheetBlock(sheet){
  const rows=LINES.filter(line=>typeof sheet?.[line.id]==='string'&&sheet[line.id].trim());
  return rows.length?`<details class="desk-persona-more" data-desk-sheet><summary>함께 보낸 가게 한 장 ${rows.length}줄</summary><dl class="kv">${rows.map(line=>`<div><dt>${esc(line.label)}</dt><dd>${esc(sheet[line.id])}</dd></div>`).join('')}</dl></details>`:'';
}
export function deskView(r,{bar=true,top=''}={}){
  const ready=reviewReady(r),note=r.note,proposal=r.modelProposal,proposalText=proposal&&({open:'고객 답을 기다려요',accepted:'고객이 정했어요',declined:'다른 모델을 바라요',replaced:'방향 제안으로 넘김'}[proposal.status]||'');
  return `<div class="desk">
    ${bar?'<header class="desk-bar"><img src="./assets/brand-pulse.webp" alt="SYNK PULSE" width="154" height="41"><span class="mono">STUDIO DESK</span></header>':''}
    ${r.projectNav||''}
    <div class="desk-grid${ready||r.cuts?.fresh||giftsLate(r)?' is-review':''}">
      <nav class="desk-list" aria-label="의뢰"><h2>의뢰 <span class="mono">${r.queue.length}</span></h2>${r.queue.map((item,i)=>`<button type="button" class="desk-item ${(item.id?item.id===r.id:i===0)?'is-on':''}" ${item.id?`data-action="open-project" data-id="${esc(item.id)}"`:''}><b>${esc(item.title)}</b><small>${esc(item.meta)}</small><span class="desk-state ${item.tone||''}">${esc(item.state)}</span></button>`).join('')}</nav>
      <div class="desk-brief">${top}<p class="desk-kicker">${r.number&&r.at?`${esc(r.number)} · ${esc(r.at)}`:r.number||r.at?esc(r.number||r.at):r.status==='writing'?'손님이 의뢰서를 쓰는 중':''}</p><h1>${esc(r.title)}</h1>${ready?reviewNow(r):''}${r.cuts?.fresh?cutsBlock(r):''}${giftsLate(r)?giftsBlock(r):''}
        ${r.contact?`<p class="desk-contact">${esc(r.contact)}</p>`:''}${r.cameFrom?`<p class="desk-contact desk-from" data-desk-from>${esc(cameFromText(r.cameFrom))}</p>`:''}
        ${mailBlock(r.mail,r.photo,r.marketing)}
        ${r.links===false?'':'<p class="desk-links"><button type="button" class="btn-text" data-action="tab" data-tab="strategy">제작 설계</button><button type="button" class="btn-text" data-action="tab" data-tab="storyboard">장면 구성</button><button type="button" class="btn-text" data-action="tab" data-tab="review">영상 확인</button><button type="button" class="btn-text" data-action="tab" data-tab="manage">프로젝트 관리</button></p>'}
        <dl class="kv">${r.brief.map(([key,value])=>`<div><dt>${esc(key)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>${sheetBlock(r.sheet)}
        <h2 class="desk-h">받은 자료</h2><div class="contact is-wide">${r.files.map(file=>`<figure><img src="${esc(file.src)}" alt=""><figcaption>${esc(file.label)}${file.size?`<small>${esc(file.size)}</small>`:''}</figcaption></figure>`).join('')}</div>
        ${r.staffFiles?.length?`<h2 class="desk-h">저희가 올린 그림</h2><div class="contact is-wide">${r.staffFiles.map(file=>`<figure><img src="${esc(file.src)}" alt=""><figcaption>${esc(file.label)}</figcaption></figure>`).join('')}</div>`:''}
        ${r.attachments?.length?`<h2 class="desk-h">내려받는 자료</h2><ul class="desk-files">${r.attachments.map(file=>`<li><a href="${esc(file.url)}" download>${esc(file.label)}</a></li>`).join('')}</ul>`:''}${requestClockLine(r.requestRetention)}${personaDesk(r.personas,r.canEdit!==false)}${personaRemoved(r.personaRemoved)}${translationBlock(r.translation,r.canEdit!==false)}${r.manageAccordion||''}
      </div>
      <aside class="desk-side">
        ${talkBlock(r)}
        ${kakaoBlock(r)}
        ${addonsSummaryBanner(r)}
        <section><h2>자동 점검</h2><ul class="checks">${r.checks.map(item=>`<li><i class="led ${item.ok?'is-ok':'is-wait'}"></i><div><b>${esc(item.label)}</b>${item.note?`<small>${esc(item.note)}</small>`:''}</div></li>`).join('')}</ul></section>
        ${note?`<section><h2>${esc(note.by)} 1차 확인 <span class="desk-at">${esc(note.at)}</span></h2><p class="desk-sum">${esc(note.summary)}</p>${note.lines?.length?`<h3>한 문장 후보</h3><ol class="lines">${note.lines.map(item=>`<li>${esc(item)}</li>`).join('')}</ol>`:''}${note.model?`<h3>모델</h3><p>${esc(note.model)}</p>`:''}${note.ref?`<h3>뼈대 원본 후보</h3><p>${esc(note.ref)}</p>`:''}${note.risks?.length?`<h3>걸리는 것</h3><ul class="risks">${note.risks.map(risk=>`<li>${esc(risk)}</li>`).join('')}</ul>`:''}</section>`:'<section><h2>1차 확인</h2><p class="desk-sum">자동 확인 메모는 들어오는 대로 여기에 보여요. 기다리지 않고 바로 보셔도 돼요.</p></section>'}
        ${r.asks?.length?`<section><h2>되물은 것</h2><ul class="checks">${r.asks.map(ask=>`<li><i class="led ${ask.status==='answered'?'is-ok':'is-wait'}"></i><div><b>${esc(ask.label)}</b><small>${esc(ask.status==='answered'?(ask.answer||ask.fileName||'파일로 답했어요'):'답을 기다려요')}</small></div></li>`).join('')}</ul></section>`:''}
        ${r.direction?`<section><h2>방향 제안 · ${r.direction.round}회차</h2><p class="desk-sum">${esc(r.direction.names.join(' · '))} · ${esc({open:'고객 답을 기다려요',chosen:`고객이 「${r.direction.chosen}」 골랐어요`,settled:`「${r.direction.chosen}」로 정리했어요`,declined:'모두 아니래요'}[r.direction.status]||'')}</p>${r.direction.look?`<p class="desk-sum" data-desk-look>${esc(r.direction.look)}</p>`:''}${r.direction.answer?`<p>${esc(r.direction.answer)}</p>`:''}</section>`:''}
        ${proposal?`<section><h2>모델 제안</h2><p class="desk-sum">${esc(proposal.modelName||proposal.modelId||'')} · ${esc(proposalText)}</p>${proposal.lookText?`<p class="desk-sum" data-desk-model-look>${esc(proposal.lookText)}</p>`:''}${proposal.answer?`<p>${esc(proposal.answer)}</p>`:''}</section>`:''}
        ${reviewBlock(r)}
        ${r.rounds?.length?`<section><h2>보낸 판</h2><ul class="checks">${r.rounds.map(round=>`<li><i class="led ${round.approvedAt?'is-ok':'is-wait'}"></i><div><b>${round.round}판 · ${round.kind==='images'?(r.photo?'첫 장':'장면 이미지'):'글 콘티'}</b><small>${esc(ROUND_STATE(round))}</small>${ROUND_PARTS(round)}</div></li>`).join('')}</ul></section>`:''}
        ${prepaidBlock(r)}${paymentBlock(r)}${kmongBlock(r)}
        ${makeBlock(r)}${r.cuts?.fresh?'':cutsBlock(r)}${progressBlock(r)}
        ${bonusBlock(r)}${giftsLate(r)?'':giftsBlock(r)}
        ${peopleBlock(r)}
        ${accessLinksBlock(r)}
        <section class="desk-actions">${actions(r)}</section>
      </aside>
    </div>
  </div>`;
}
// ── 결과 칸(2026-11-30, 시안 가 「영상 한 편 한 장」) ── 설계: docs/디자인/PULSE결과화면_20261128/설계.md 6절 「담당자 결과 칸(가 판) 짓는 법」.
// 왼쪽은 영상과 전용 주소, 오른쪽은 가게 판매 통계의 숫자를 줄마다 옮기는 표 · 맞춰 보기 · 손님 화면 미리 보기다.
// 숫자는 서버의 판매 결과(sales) 검사와 같은 규칙으로 먼저 맞춰 보고, 맞지 않으면 그 줄을 짚고 올리기를 막는다(서버가 다시 본다).
// 가게 메뉴 길은 판매 통계에서 같은 숫자를 보는 자리다. 판매처 이름은 코드에 적지 않는다(가게 주소와 자리 이름은 담당자가 적는다).
export const SALES_MENU_PATH='데이터분석 › 방문 분석 › 방문 리포트 › 사용자 정의';
const SALES_SOURCE=/^[a-z0-9][a-z0-9-]{0,29}$/;
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const kst=ms=>new Date(ms+9*36e5).toISOString();
const dayNo=value=>Date.parse(value+'T00:00:00Z')/864e5;
const dayOf=no=>new Date(no*864e5).toISOString().slice(0,10);
// 달력에 없는 날(「2026-13-01」 같은 꼴)은 Date.parse가 NaN이라 시각으로 바꾸기 전에 거른다(검수 11-30 판정 사슬 A1 — 거르지 않으면 맞춰 보기가 예외를 던졌다).
const goodDay=value=>{if(!DAY.test(value))return false;const ms=Date.parse(value+'T00:00:00Z');return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===value;};
// 통계 화면에서 단위(명 · 개 · 건 · 원)까지 함께 옮겨도 숫자로 읽는다(검수 11-30).
const num=value=>{const t=String(value??'').replace(/[,\s]/g,'').replace(/(명|개|건|원)$/,'');return /^\d{1,12}$/.test(t)?Number(t):null;};
const fmt=n=>n==null?'—':n.toLocaleString('ko-KR');
const plainDay=value=>goodDay(value)?`${Number(value.slice(5,7))}월 ${Number(value.slice(8,10))}일`:'';
// 자리마다 주소: 가게 주소 뒤에 영상 이름표와 자리 이름표를 붙인다.
export function salesLinkUrl(storeUrl,source,medium){try{const url=new URL(storeUrl);url.searchParams.set('nt_source',source);url.searchParams.set('nt_medium',medium);return url.href;}catch{return '';}}
// 새 회차의 기본 기간: 이번 달(한국 날짜) 1일부터 어제까지. 오늘이 1일이면 지난달 전체다.
export function defaultPeriod(now=Date.now()){
  const today=kst(now).slice(0,10),yesterday=dayOf(dayNo(today)-1);
  return {from:yesterday.slice(0,8)+'01',to:yesterday};
}
const stampOf=iso=>{const ms=Date.parse(iso);return Number.isFinite(ms)?kst(ms).slice(0,16).replace('T',' '):'';};
// 새 회차의 칸: 자리 이름은 그 영상의 자리 목록에서, 숫자는 비운다. 확인한 때는 지금(한국 시각)이다.
export function newSalesDraft(film,now=Date.now()){
  return {...defaultPeriod(now),names:film.places.map(place=>place.name),total:['','',''],rows:film.places.map(()=>['','','']),withRef:false,before:'',after:'',checked:stampOf(new Date(now).toISOString())};
}
// 새로 읽은 묶음에서 자리가 바뀐 영상의 새 회차 칸은 새 자리로 다시 짓는다. 이름이 같은 자리의 숫자는 옮기고, 새 자리는 빈 칸이다.
// 지난 회차 칸은 올린 숫자 그대로다. 영상이 묶음에서 빠졌으면 그 칸을 버린다(검수 후속 FA2 — 옛 자리 이름으로 올라가지 않게).
// 칸 열쇠는 「영상 이름표|회차」이고 새 회차는 「|new」다. 받은 칸 묶음은 바꾸지 않고 새 묶음을 돌려준다.
export function remapSalesDrafts(drafts,links){
  const next={};
  for(const [key,old] of Object.entries(drafts||{})){
    const [source,run]=key.split('|');if(run!=='new'){next[key]=old;continue;}
    const film=links?.films?.find(item=>item.source===source);if(!film)continue;
    const names=film.places.map(place=>place.name);
    next[key]=names.join('\u0001')===old.names.join('\u0001')?old:{...old,names,rows:names.map(name=>{const i=old.names.indexOf(name);return i>=0?[...old.rows[i]]:['','',''];})};
  }
  return next;
}
// 지난 회차 고치기: 올린 리포트의 숫자와 자리 이름을 그대로 칸에 채운다.
export function salesDraftOf(report){
  const s=n=>String(n);
  return {from:kst(Date.parse(report.measuredAt.from)).slice(0,10),to:kst(Date.parse(report.measuredAt.to)).slice(0,10),names:report.channels.map(item=>item.name),
    total:[s(report.total.buyers),s(report.total.items),s(report.total.amount)],rows:report.channels.map(item=>[s(item.buyers),s(item.items),s(item.amount)]),
    withRef:!!report.brandSearch,before:report.brandSearch?s(report.brandSearch.before.buyers):'',after:report.brandSearch?s(report.brandSearch.after.buyers):'',checked:stampOf(report.checkedAt)};
}
// 참고 숫자의 앞 기간: 이번 기간과 같은 날수, 영상을 올린 날과 이번 기간 첫날 가운데 이른 날의 전날에 끝난다.
export function beforePeriod(from,to,postedAt){
  if(!goodDay(from)||!goodDay(to)||from>to)return null;
  const days=dayNo(to)-dayNo(from),edge=postedAt&&goodDay(postedAt)&&postedAt<from?postedAt:from,end=dayNo(edge)-1;
  return {from:dayOf(end-days),to:dayOf(end)};
}
const checkedIso=value=>{const m=/^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})$/.exec(String(value||'').trim());if(!m||!goodDay(m[1])||+m[2]>23||+m[3]>59)return null;return new Date(Date.parse(`${m[1]}T${m[2]}:${m[3]}:00+09:00`)).toISOString();};
// 맞춰 보기: 서버 검사(pulse-marketing.mjs sales · salesAgainstPeriod)와 같은 규칙을 담당자 말로 적는다. ok가 모두 참이어야 올린다.
export function salesChecks(draft,film){
  const out=[],okLine=text=>out.push({ok:true,text}),badLine=text=>out.push({ok:false,text});
  const T=draft.total.map(num),R=draft.rows.map(row=>row.map(num));
  if(!goodDay(draft.from)||!goodDay(draft.to)||draft.from>draft.to)badLine('잰 기간의 시작과 끝 날짜를 확인해 주세요.');
  // 빈 칸과 숫자로 읽지 못한 칸(소수 · 빼기 · 13자리 넘는 수)을 따로 알린다(검수 11-30).
  if([...draft.total,...draft.rows.flat()].some(value=>String(value??'').trim()===''))badLine('빈 칸이 있어요. 줄마다 세 숫자를 모두 옮겨 주세요.');
  else if(![...T,...R.flat()].every(n=>n!=null))badLine('숫자로 읽지 못한 칸이 있어요. 숫자만 옮겨 주세요.');
  else{
    const maxB=Math.max(...R.map(row=>row[0])),sum=i=>R.reduce((n,row)=>n+row[i],0);
    if(T[0]>=maxB&&T[0]<=sum(0))okLine(`산 분 ${fmt(T[0])}명이 가장 큰 자리 ${fmt(maxB)}명과 자리 합 ${fmt(sum(0))}명 사이예요. 한 분이 두 자리로 들어와 살 수 있어서예요.`);
    else badLine(`산 분 ${fmt(T[0])}명은 가장 큰 자리 ${fmt(maxB)}명보다 적거나 자리 합 ${fmt(sum(0))}명보다 많을 수 없어요.`);
    if(T[1]===sum(1))okLine(`결제된 상품 ${fmt(T[1])}개가 자리 합과 같아요.`);else badLine(`결제된 상품 ${fmt(T[1])}개가 자리 합 ${fmt(sum(1))}개와 달라요.`);
    if(T[2]===sum(2))okLine(`판매 금액 ${fmt(T[2])}원이 자리 합과 같아요.`);else badLine(`판매 금액 ${fmt(T[2])}원이 자리 합 ${fmt(sum(2))}원과 달라요.`);
    const wrong=[['영상 전체',T],...R.map((row,i)=>[draft.names[i],row])].find(([,row])=>row[1]<row[0]||!row[0]&&(row[1]||row[2]));
    if(wrong)badLine(`「${wrong[0]}」 줄의 상품이 산 분보다 적거나, 산 분 없이 상품이나 금액이 있어요.`);else okLine('줄마다 상품이 산 분보다 적지 않아요.');
    // 서버 상한(pulse-marketing.mjs SALES_MAX)과 같다: 산 분 · 상품은 1,000만, 금액은 1,000억까지(검수 후속 11-30).
    if([T,...R].some(row=>row[0]>1e7||row[1]>1e7||row[2]>1e11))badLine('산 분 · 상품은 1,000만, 판매 금액은 1,000억까지 받아요. 숫자를 다시 확인해 주세요.');
  }
  const checkedAt=checkedIso(draft.checked);
  if(!checkedAt)badLine('통계에서 확인한 때를 「2026-11-28 09:30」 꼴로 적어 주세요.');
  else if(goodDay(draft.to)&&Date.parse(checkedAt)<Date.parse(draft.to+'T23:59:59+09:00'))badLine('확인한 때는 잰 기간이 끝난 뒤여야 해요.');
  // 올린 날은 결과가 처음 올라가는 순간 그 영상의 이름표에 묶인다(서버 「한 이름표 한 영상」). 그래서 적은 뒤에만 올린다.
  // 날짜 칸은 「주소 고치기」의 이름 그대로 「손님이 올린 날」로 부른다(검수 후속 11-30).
  if(!film.postedAt)badLine('「손님이 올린 날」을 「주소 고치기」에서 먼저 적어 주세요.');
  else if(goodDay(draft.to)&&film.postedAt>draft.to)badLine('「손님이 올린 날」이 잰 기간보다 뒤예요. 잰 기간이나 「손님이 올린 날」을 확인해 주세요.');
  if(draft.withRef&&(num(draft.before)==null||num(draft.after)==null))badLine('참고 숫자를 올린다면 영상 전과 이번 기간 숫자를 모두 적어 주세요.');
  else if(draft.withRef&&(num(draft.before)>1e7||num(draft.after)>1e7))badLine('참고 숫자는 1,000만까지 받아요. 숫자를 다시 확인해 주세요.');
  return {lines:out,ok:out.every(item=>item.ok)};
}
// 올릴 리포트: 계약(docs/마케팅/PULSE_마케팅성과_20261116/계약.md)의 sales 꼴 그대로 짓는다. 회차 이름은 서버 규칙(잰 기간이 끝난 달-영상 이름표)을 따른다.
export function salesReportOf(links,film,draft){
  const T=draft.total.map(num),ref=draft.withRef?beforePeriod(draft.from,draft.to,film.postedAt):null;
  return {kind:'sales',version:1,runId:`${draft.to.slice(0,7)}-${film.source}`,title:`${Number(draft.to.slice(5,7))}월 결과`,
    measuredAt:{from:new Date(Date.parse(draft.from+'T00:00:00+09:00')).toISOString(),to:new Date(Date.parse(draft.to+'T23:59:59+09:00')).toISOString()},notes:[],
    store:{platform:'smartstore',name:links.store.name,path:SALES_MENU_PATH,hours:24},film:{title:film.title,source:film.source,postedAt:film.postedAt||null},
    total:{buyers:T[0],items:T[1],amount:T[2]},channels:draft.rows.map((row,i)=>({name:draft.names[i],buyers:num(row[0]),items:num(row[1]),amount:num(row[2])})),
    brandSearch:ref?{before:{...ref,buyers:num(draft.before)},after:{buyers:num(draft.after)}}:null,checkedAt:checkedIso(draft.checked)};
}
// 오른쪽 칸의 살아 있는 부분: 숫자를 적을 때마다 이 셋만 다시 그린다(칸의 초점을 잃지 않게).
export function rdChecksHtml(check){return check.lines.map(item=>`<li class="${item.ok?'is-ok':'is-bad'}"><i class="rd-led" aria-hidden="true"></i><span><span class="sr">${item.ok?'맞음. ':'확인 필요. '}</span>${esc(item.text)}</span></li>`).join('');}
export function rdPreviewHtml(draft){
  const T=draft.total.map(num),filled=T.every(n=>n!=null);
  return `<p class="rd-pv-cap">손님 화면에서 이렇게 보여요</p><p class="rd-pv-h">저희 영상 링크로 들어와서 산 분</p><p class="rd-pv-fig"><span>최소</span><b>${esc(filled?fmt(T[0]):'—')}</b><span>명</span></p><p class="rd-pv-sub">${esc(!filled?'숫자를 옮기면 여기에 그대로 보여요.':T[0]?`결제된 상품 ${fmt(T[1])}개 · 판매 금액 ${fmt(T[2])}원`:'아직 이 주소로 결제한 분이 없어요.')}</p>`;
}
export function rdRefPeriodText(draft,film){const ref=beforePeriod(draft.from,draft.to,film.postedAt);return ref?`영상 전 · ${plainDay(ref.from)} ~ ${plainDay(ref.to)}`:'영상 전 · 기간을 먼저 적어 주세요';}
// 올릴 회차: 서버 규칙(잰 기간이 끝난 달-영상 이름표)으로 칸의 끝날에서 짓는다. 끝날이 틀리면 빈 글이다.
export function salesTarget(r){const film=r.links?.films?.[r.film]||r.links?.films?.[0];return film&&goodDay(r.draft?.to)?`${r.draft.to.slice(0,7)}-${film.source}`:'';}
// 단추 글은 고른 회차가 아니라 올릴 회차가 이미 올라가 있는지로 정한다. 지난 회차를 고른 채 끝날을 다른 달로 옮기면 새 결과다(검수 11-30).
// 올리기 오류 줄: 쓰던 숫자를 지킨 채 주소 묶음과 지난 결과를 새로 읽는 단추를 붙인다(서버가 「새로 불러온 뒤 올려 주세요」로 막을 때).
export function rdSendErrorHtml(text){return text?`<p class="rd-error" role="alert">${esc(text)} <button type="button" class="rd-text" data-rd-do="reload">다시 불러오기</button></p>`:'';}
export function rdSendHtml(r,check){
  const sent=r.sentRun===r.runKey,target=salesTarget(r),replaces=!!target&&(r.sales||[]).some(item=>item?.runId===target);
  const over=replaces&&target!==r.run&&!sent?`<p class="rd-hint">이 영상의 ${Number(r.draft.to.slice(5,7))}월 결과가 이미 있어요. 올리면 고친 숫자로 덮여요.</p>`:'';
  // 그 영상의 첫 결과면 이름과 올린 날이 이 올리기로 묶인다(서버 「한 이름표 한 영상」). 묶인 뒤에는 이 화면에서 고칠 수 없어 먼저 알린다.
  const film=r.links?.films?.[r.film]||r.links?.films?.[0],first=!!film&&check.ok&&!sent&&r.canEdit!==false&&!(r.sales||[]).some(item=>item?.report?.film?.source===film.source);
  const firstHint=first?'<p class="rd-hint">처음 올리면 이 영상의 이름과 「손님이 올린 날」은 더 고칠 수 없어요. 맞는지 확인해 주세요.</p>':'';
  return `${sent?`<p class="rd-sent" role="status" tabindex="-1"><i class="rd-led is-ok" aria-hidden="true"></i>${esc(r.sentText||'손님 화면에 올렸어요.')}</p>`:''}${!check.ok?'<p class="rd-hint">위에서 맞지 않는 줄을 고치면 올릴 수 있어요.</p>':''}${over}${firstHint}${r.canEdit===false?'<p class="rd-hint">이 프로젝트는 보기만 할 수 있어요.</p>':''}<button type="button" class="rd-send" data-rd-do="send"${!check.ok||r.canEdit===false||r.sending||sent?' disabled':''}>${esc(r.sending?'올리는 중이에요':sent?'올렸어요':replaces?'고친 숫자로 올리기':'손님에게 보이기')}</button>`;
}
function rdJelly(label,items){
  const n=items.length,i=Math.max(0,items.findIndex(item=>item.on));
  return `<div class="rd-jelly" role="group" aria-label="${esc(label)}" data-n="${n}" data-i="${i}"><span class="rd-pill" aria-hidden="true"></span>${items.map(item=>`<button type="button" aria-pressed="${item.on}" ${item.attrs}>${esc(item.label)}</button>`).join('')}</div>`;
}
function rdLinksForm(r){
  // 고칠 묶음이 없으면 빈 영상 한 칸으로 그린다(최종 검수 11-30 F1 — 영상 0편 저장 뒤 null에서 던졌다).
  const d=r.linksDraft||{store:{name:r.links?.store?.name||'',url:r.links?.store?.url||''},films:[{title:'',source:'',postedAt:null,places:[{name:'',medium:''}]}]},field=(label,key,value,{type='text',mono=false,max=80,hint=''}={})=>`<label class="rd-field">${esc(label)}${hint?`<span class="rd-field-hint">${esc(hint)}</span>`:''}<input type="${type}" data-rd-l="${esc(key)}" value="${esc(value)}" maxlength="${max}"${mono?' class="rd-mono"':''}></label>`;
  const films=d.films.map((film,i)=>`<fieldset class="rd-lf-film"><legend>영상 ${i+1}</legend><div class="rd-lf-row">${field('영상 이름',`films.${i}.title`,film.title,{max:60})}${field('영상 이름표',`films.${i}.source`,film.source,{mono:true,max:30,hint:'영어 소문자 · 숫자 · 붙임표'})}${field('손님이 올린 날',`films.${i}.postedAt`,film.postedAt||'',{type:'date'})}</div>
    <ul class="rd-lf-places">${film.places.map((place,j)=>`<li>${field('자리 이름',`films.${i}.places.${j}.name`,place.name,{max:40})}${field('자리 이름표',`films.${i}.places.${j}.medium`,place.medium,{mono:true,max:30})}<button type="button" class="rd-text" data-rd-do="drop-place" data-i="${i}" data-j="${j}"${film.places.length<2?' disabled':''}>자리 빼기</button></li>`).join('')}</ul>
    <p class="rd-lf-acts"><button type="button" class="rd-text" data-rd-do="add-place" data-i="${i}"${film.places.length>=8?' disabled':''}>자리 더하기</button><button type="button" class="rd-text" data-rd-do="drop-film" data-i="${i}"${d.films.length<2?' disabled':''}>이 영상 빼기</button></p></fieldset>`).join('');
  return `<section class="rd-lf" aria-labelledby="rd-lf-h"><h2 id="rd-lf-h">전용 주소 고치기</h2><p class="rd-lead">가게 주소 뒤에 영상 이름표와 자리 이름표를 붙여 자리마다 주소를 지어요. 손님 계정에 건 자리마다 한 줄씩 적어 주세요.</p>
    <div class="rd-lf-row">${field('가게 이름',`store.name`,d.store.name,{max:60})}${field('가게 주소',`store.url`,d.store.url,{type:'url',mono:true,max:300,hint:'https로 시작하는 가게나 상품 주소'})}</div>
    ${films}<p class="rd-lf-acts"><button type="button" class="rd-text" data-rd-do="add-film"${d.films.length>=12?' disabled':''}>영상 더하기</button></p>
    ${r.linksError?`<p class="rd-error" role="alert">${esc(r.linksError)}${r.linksConflict?' <button type="button" class="rd-text" data-rd-do="reload" data-key="links">다시 불러오기</button>':''}</p>`:''}${r.linksReloaded?'<p class="rd-hint">주소 묶음을 새로 불러왔어요. 저장하면 지금 칸의 내용으로 덮어요.</p>':''}
    <p class="rd-lf-save"><button type="button" class="rd-send" data-rd-do="save-links"${r.canEdit===false||r.saving?' disabled':''}>${esc(r.saving?'저장하는 중이에요':'주소 저장')}</button>${r.links?.films?.length?'<button type="button" class="rd-text" data-rd-do="cancel-links">그만두기</button>':''}</p></section>`;
}
// 숫자 볼 날을 잡는 추가 서비스(서버 pulse-addons.mjs ADDON_CHECKED와 같은 둘).
const ADDON_CHECKED=['sales-tracking','monthly-hooks'];
function addonsDeskBlock(r){
  const list=Array.isArray(r.addons)?r.addons:[];
  if(!list.length)return '';
  const edit=r.canEdit!==false,english=!!r.translation,said=r.translation?.entries||{};
  const statuses=[['reviewing','검토 중'],['quoted','견적 · 안내 보냄'],['active','진행 중'],['done','완료'],['closed','닫힘']];
  const card=item=>{
    const meta=ADDON_META[item.addonId]||{name:item.name||item.addonId,badge:'추가 서비스'};
    const storeHref=safeUrl(item.storeUrl||'');
    return `<article class="rd-addon-card" data-addon-card="${esc(item.id)}">
      <div class="rd-addon-top">
        <div><span class="rd-addon-badge">${esc(meta.badge)}</span><h3>${esc(item.name||meta.name)}</h3></div>
        <span class="rd-addon-st is-${esc(item.status)}">${esc(ADDON_STATUS_LABEL[item.status]||item.status)}</span>
      </div>
      <p class="rd-note">요청 ${esc(mailAt(item.at))}${Number.isSafeInteger(item.amount)?` · 안내 금액 ${esc(item.amount===0?'무료':won(item.amount))}`:''}</p>${item.checkDate?`<p class="rd-note" data-addon-check>다음에 숫자 볼 날 ${esc(item.checkDate)}</p>`:''}
      ${item.note?`<p class="rd-addon-note">손님 메모: ${esc(item.note)}</p>`:''}
      ${storeHref?`<p class="rd-addon-note">가게 주소: <a href="${esc(storeHref)}" target="_blank" rel="noopener noreferrer">${esc(storeHref)}</a></p>`:''}
      ${item.staffNote?`<p class="rd-addon-note">지금 안내 메모: ${esc(item.staffNote)}</p>`:''}
      ${edit&&!['done','closed'].includes(item.status)?(()=>{const itemStatuses=(item.status==='active'||item.startedAt)?statuses.filter(([val])=>val!=='reviewing'&&val!=='quoted'):statuses;return `<form class="rd-addon-form" data-form="desk-addon-update" data-id="${esc(item.id)}">
        <label class="rd-field">${item.status==='sent'?'진행 상태 (현재: 요청 도착 · 저장 시 아래 상태로 바뀜)':'진행 상태'}<select name="status">${itemStatuses.map(([val,label])=>`<option value="${val}"${(item.status===val||(item.status==='sent'&&val==='reviewing'))?' selected':''}>${esc(label)}</option>`).join('')}</select></label>
        ${item.addonId==='sales-tracking'?`<label class="rd-field">안내 금액<input type="text" value="무료 기본 포함" disabled><input type="hidden" name="amount" value="0"></label>`:`<label class="rd-field">안내 금액(원 · 무료는 0 · 비우면 금액 지움)<input type="text" inputmode="numeric" name="amount" value="${Number.isSafeInteger(item.amount)?esc(String(item.amount)):''}" placeholder="예: 0 또는 150000" maxlength="12"></label>`}
        ${ADDON_CHECKED.includes(item.addonId)?`<label class="rd-field">다음에 숫자 볼 날(비워 두면 진행으로 바꿀 때 한 달 뒤로 잡혀요)<input type="date" name="checkDate" value="${esc(item.checkDate||'')}"></label>`:''}
        <label class="rd-field rd-addon-wide">손님에게 보일 안내 메모 (최대 500자)<textarea name="staffNote" rows="2" maxlength="500" placeholder="진행 일정이나 준비하실 내용을 적어 주세요.">${esc(item.staffNote||'')}</textarea></label>
        ${english?`<label class="rd-field rd-addon-wide">손님에게 보일 안내 메모 · 영어 (최대 1000자)<textarea name="staffNoteTr" rows="2" maxlength="1000" lang="en">${esc(said[`addon:${item.id}:staffNote`]?.text||'')}</textarea></label>`:''}
        <div class="rd-addon-acts"><button type="submit" class="rd-send" data-mutate>상태 · 안내 저장</button></div>
      </form>`;} )():''}
    </article>`;
  };
  return `<section class="rd-addons" aria-label="마케팅 추가 서비스 요청">
    <div class="rd-sec-head"><h2>추가 서비스 요청 <span class="rd-mono">${list.length}</span></h2><p class="rd-note">손님이 영상 납품 뒤 요청한 마케팅 확장 상품이에요. 상태를 바꾸면 손님 방에 바로 반영되고 알림이 가요.</p></div>
    <div class="rd-addon-grid">${list.map(card).join('')}</div>
  </section>`;
}
function uploadsDeskBlock(r){
  const list=Array.isArray(r.uploads)?r.uploads:[];
  if(!list.length)return '';
  const edit=r.canEdit!==false;
  const stLabel={pending:'확인 전',applied:'반영 완료',dismissed:'제외'};
  const film=r.links?.films?.[r.film]||r.links?.films?.[0];
  const filmSrc=String(film?.source||'').trim().toLowerCase();
  const row=item=>{
    const sum=item.parsedSummary;
    const pd=item.parsedDraft;
    const filmDraft=filmSrc&&pd?.byFilm&&Object.hasOwn(pd.byFilm,filmSrc)&&pd.byFilm[filmSrc]?.ok?pd.byFilm[filmSrc]:null;
    const matchedDraft=filmDraft||(!pd?.byFilm&&String(pd?.filmSource||'').toLowerCase()===filmSrc&&pd?.ok?pd:null);
    const identityOk=!matchedDraft||isSameFilmIdentity(matchedDraft,film);
    const displaySum=filmDraft?filmDraft.total:sum;
    const matchedThisFilm=!!(item.kind==='csv'&&pd?.matchedFilm&&filmSrc&&matchedDraft&&identityOk);
    const identityChanged=!!(item.kind==='csv'&&pd?.matchedFilm&&filmSrc&&matchedDraft&&!identityOk);
    const otherFilmOnly=!!(item.kind==='csv'&&pd?.matchedFilm&&filmSrc&&!matchedDraft);
    const explicitMatchesThis=!!(!pd?.mixedSources&&pd?.hasExplicitSource&&Array.isArray(pd?.explicitSources)&&pd.explicitSources.length===1&&pd.explicitSources[0]===filmSrc);
    const unmatchedFile=!!(item.kind==='csv'&&pd?.ok&&!pd?.matchedFilm&&!pd?.mixedSources&&(!pd?.hasExplicitSource||explicitMatchesThis));
    // GA5/GA9: 버튼 표시와 실제 적용 함수(applySalesUploadToDraft)를 일치시켜 게시일·제목·매체가 바뀐 스냅샷에는 원본 확인 경로만 노출한다.
    const canFill=!!r.draft&&(matchedThisFilm||unmatchedFile)&&Boolean(applySalesUploadToDraft(r.draft,item,film));
    const channelMismatch=!!r.draft&&(matchedThisFilm||unmatchedFile)&&!canFill;
    const imgUrl=item.kind==='image'&&item.mediaUrl?safeUrl(item.mediaUrl,{media:true}):'';
    const csvUrl=item.kind==='csv'&&typeof item.mediaUrl==='string'&&/^\/api\/client-projects\//.test(item.mediaUrl)?item.mediaUrl:'';
    const filmHint=identityChanged?' · 영상 제목이나 게시일이 바뀌어 원본 파일을 확인해 주세요':channelMismatch?' · 매체 구성이 바뀌어 원본 파일을 확인해 주세요':otherFilmOnly?(pd.multiFilm?' · 다른 영상들의 통계 파일이에요':` · 다른 영상(${pd.filmTitle||pd.filmSource}) 통계 파일이에요`):unmatchedFile?' (영상 구분값 없음 · 대상 확인 필요)':'';
    return `<li class="rd-up-row is-${esc(item.status||'pending')}" data-upload-id="${esc(item.id)}">
      <div class="rd-up-copy">
        <p class="rd-up-head"><span class="rd-up-tag">${item.kind==='csv'?'CSV · TSV':'통계 캡처'}</span><b>${esc(item.fileName)}</b><span class="rd-up-st">${esc(stLabel[item.status]||item.status)}</span></p>
        <p class="rd-note">${esc(mailAt(item.at))}${displaySum?` · 자동 추출: 결제고객 ${fmt(displaySum.buyers)}명 · 상품 ${fmt(displaySum.items)}개 · ${fmt(displaySum.amount)}원${esc(filmHint)}`:item.kind==='csv'?(pd?.multiFilm?' · 여러 영상 통합 통계 파일이에요(해당 영상에서 채울 수 있어요)':' · 자동 추출 실패(직접 확인 필요)'):' · 캡처 이미지를 보고 아래 표에 옮겨 주세요'}</p>
      </div>
      <div class="rd-up-acts">
        ${canFill?`<button type="button" class="rd-copy" data-rd-do="apply-upload" data-id="${esc(item.id)}"${unmatchedFile?' data-unmatched="1"':''}>${unmatchedFile?'대상 확인 후 표 채우기':'이 숫자로 표 채우기'}</button>`:''}
        ${item.kind==='image'&&imgUrl?`<button type="button" class="rd-copy" data-action="image" data-src="${esc(imgUrl)}" data-label="${esc(item.fileName)}">캡처 크게 보기</button>`:''}
        ${csvUrl?`<a class="rd-copy" href="${esc(csvUrl)}" download="${esc(item.fileName)}">원본 파일 받기</a>`:''}
        ${edit&&item.status!=='applied'?`<button type="button" class="rd-text" data-rd-do="upload-status" data-id="${esc(item.id)}" data-status="applied">반영 완료</button>`:''}
        ${edit&&item.status!=='dismissed'?`<button type="button" class="rd-text" data-rd-do="upload-status" data-id="${esc(item.id)}" data-status="dismissed">제외</button>`:''}
      </div>
    </li>`;
  };
  return `<section class="rd-uploads" aria-label="손님이 올린 판매 통계 파일">
    <div class="rd-sec-head"><h2>손님이 올린 판매 통계 <span class="rd-mono">${list.filter(item=>item.status==='pending').length}건 대기</span></h2><p class="rd-note">손님이 스마트스토어 CSV나 캡처를 올리면 여기에 도착해요. CSV는 버튼 한 번으로 아래 표에 채울 수 있어요.</p></div>
    <ul class="rd-up-list">${list.map(row).join('')}</ul>
  </section>`;
}
export function resultsDeskView(r){
  const head=`${r.projectNav||''}<header class="rd-head"><p class="rd-kicker">${esc([r.project?.title,r.project?.customer].filter(Boolean).join(' · '))}</p><div class="rd-titles"><h1>${r.projectNav?'마케팅 · 결과':'결과'}</h1>${r.projectNav?'':`<nav aria-label="프로젝트 단계"><ol class="rd-steps">${(r.steps||[]).map(step=>`<li><button type="button" data-action="tab" data-tab="${esc(step.key)}"${step.current?' aria-current="step"':''}>${esc(step.label)}</button></li>`).join('')}</ol></nav>`}</div><p class="rd-lead">영상마다 전용 주소를 만들어 손님 계정에 걸어요. 달마다 가게 판매 통계의 숫자를 옮겨 손님 화면에 올려요.</p></header>`;
  const addonsHtml=addonsDeskBlock(r);
  const peopleHtml=r.people?.length?`<div class="rd-people">${peopleBlock({people:r.people,canEdit:r.canEdit,translation:r.translation})}</div>`:'';
  if(r.status==='loading'||r.status==='idle')return `<div class="rd">${head}${addonsHtml}<p class="rd-wait" role="status">결과 자료를 불러오고 있어요.</p>${peopleHtml}</div>`;
  if(r.status==='error')return `<div class="rd">${head}${addonsHtml}<p class="rd-error" role="alert">${esc(r.error||'결과 자료를 불러오지 못했어요.')} <button type="button" class="rd-text" data-rd-do="reload">다시 불러오기</button></p>${peopleHtml}</div>`;
  const warn=r.linksBroken?'<p class="rd-error" role="alert">저장된 전용 주소를 읽지 못했어요. 다시 적어 저장하면 고쳐져요.</p>':'';
  const uploadsHtml=uploadsDeskBlock(r);
  if(r.editing||!r.links||!r.links.films.length)return `<div class="rd">${head}${addonsHtml}${uploadsHtml}${warn}${rdLinksForm(r)}${peopleHtml}</div>`;
  const film=r.links.films[r.film]||r.links.films[0],draft=r.draft,check=salesChecks(draft,film);
  const films=rdJelly('영상 고르기',r.links.films.map((item,i)=>({label:item.postedAt?`${item.title} · ${plainDay(item.postedAt)}`:item.title,on:item===film,attrs:`data-rd-do="film" data-i="${i}"`})));
  const links=film.places.map((place,j)=>{const url=salesLinkUrl(r.links.store.url,film.source,place.medium),copied=r.copied===`${film.source}:${place.medium}`;return `<li><span class="rd-place">${esc(place.name)}</span><button type="button" class="rd-copy${copied?' is-done':''}" data-rd-do="copy" data-url="${esc(url)}" data-key="${esc(film.source+':'+place.medium)}" aria-label="${esc(place.name)} 주소 복사">${copied?'복사했어요':'복사'}</button><span class="rd-url">${esc(url)}</span></li>`;}).join('');
  const left=`<section class="rd-left" aria-labelledby="rd-film-h"><h2 id="rd-film-h" class="rd-label">영상</h2>${r.links.films.length>1?films:''}
    <div class="rd-film">${r.filmSrc?`<video class="rd-still" src="${esc(r.filmSrc)}" preload="metadata" muted playsinline aria-hidden="true"></video>`:'<div class="rd-still is-empty" aria-hidden="true"></div>'}<div class="rd-film-copy"><p class="rd-film-name">${esc(film.title)}</p>${film.postedAt?`<p class="rd-film-when">${esc(plainDay(film.postedAt))}에 올림</p>`:''}<p class="rd-label">영상 이름표</p><p class="rd-tag">${esc(film.source)}</p><p class="rd-note">이름표는 회차 이름에도 쓰여요. 같은 영상의 같은 달을 다시 올리면 고친 판으로 덮여요.</p></div></div>
    <div class="rd-links"><div class="rd-links-head"><h2>전용 주소</h2><button type="button" class="rd-text" data-rd-do="edit-links"${r.canEdit===false?' disabled':''}>주소 고치기</button></div><p class="rd-store"><span class="rd-label">${esc(r.links.store.name)}</span><span class="rd-mono">${esc(r.links.store.url)}</span></p><ul class="rd-link-list">${links}</ul><p class="rd-note">손님에게는 자리마다 주소 하나를 보내요. 그 자리에 그대로 걸어 달라고 부탁해요.</p></div></section>`;
  const runs=r.runs.length?`<label class="rd-run">회차<select data-rd-run><option value="">새 회차</option>${r.runs.map(run=>`<option value="${esc(run.runId)}"${run.runId===r.run?' selected':''}>${esc(run.label)}</option>`).join('')}</select></label>`:'';
  const rows=[['영상 전체',`nt_source=${film.source}`,draft.total,'total'],...draft.names.map((name,i)=>[name,film.places.find(place=>place.name===name)?`nt_medium=${film.places.find(place=>place.name===name).medium}`:'',draft.rows[i],`rows.${i}`])];
  const cell=(label,key,value,what)=>`<td><input type="text" inputmode="numeric" data-rd-n="${key}" value="${esc(value)}" aria-label="${esc(label)} ${what}"></td>`;
  const table=`<div class="rd-table-box"><table class="rd-table"><thead><tr><th scope="col">줄</th><th scope="col">결제고객수</th><th scope="col">상품결제건수</th><th scope="col">판매금액(원)</th></tr></thead><tbody>${rows.map(([name,code,vals,key],i)=>`<tr${i?'':' class="is-total"'}><th scope="row"><span class="rd-row-name">${esc(name)}</span>${code?`<span class="rd-mono">${esc(code)}</span>`:''}</th>${cell(name,key+'.0',vals[0],'결제고객수')}${cell(name,key+'.1',vals[1],'상품결제건수')}${cell(name,key+'.2',vals[2],'판매금액')}</tr>`).join('')}</tbody></table></div>`;
  const right=`<section class="rd-right" aria-labelledby="rd-num-h"><div class="rd-right-head"><div><h2 id="rd-num-h">${esc(goodDay(draft.to)?`${Number(draft.to.slice(5,7))}월 숫자 옮기기`:'숫자 옮기기')}</h2><p class="rd-note">가게 판매 통계 › ${esc(SALES_MENU_PATH)}에서 줄마다 그대로 옮겨요.</p></div>${runs}</div>
    <div class="rd-period"><label class="rd-field">잰 기간 시작<input type="date" data-rd-v="from" value="${esc(draft.from)}"></label><label class="rd-field">잰 기간 끝<input type="date" data-rd-v="to" value="${esc(draft.to)}"></label></div>
    ${table}<ul class="rd-checks" aria-label="숫자 맞춰 보기" data-rd-checks>${rdChecksHtml(check)}</ul>
    <div class="rd-more"><fieldset class="rd-ref"><legend><label class="rd-check"><input type="checkbox" data-rd-ref${draft.withRef?' checked':''}>참고 숫자도 올리기</label></legend><p class="rd-note">가게 이름을 검색해서 산 분이에요. 손님 화면에는 「저희 덕이라고 말하지 않는 숫자」로 따로 서요.</p><div class="rd-ref-row"><label class="rd-field"><span data-rd-ref-period>${esc(rdRefPeriodText(draft,film))}</span><input type="text" inputmode="numeric" data-rd-v="before" value="${esc(draft.before)}"${draft.withRef?'':' disabled'}></label><label class="rd-field">이번 기간<input type="text" inputmode="numeric" data-rd-v="after" value="${esc(draft.after)}"${draft.withRef?'':' disabled'}></label></div></fieldset>
    <label class="rd-field rd-when">통계에서 확인한 때<span class="rd-field-hint">잰 기간이 끝난 뒤여야 해요.</span><input type="text" class="rd-mono" data-rd-v="checked" value="${esc(draft.checked)}" placeholder="2026-11-28 09:30"></label></div>
    <div class="rd-foot"><figure class="rd-preview" aria-label="손님 화면 미리 보기" data-rd-preview>${rdPreviewHtml(draft)}</figure><div class="rd-act" data-rd-send tabindex="-1">${rdSendErrorHtml(r.sendError)}${rdSendHtml(r,check)}</div></div></section>`;
  return `<div class="rd">${head}${addonsHtml}${uploadsHtml}${warn}<div class="rd-grid">${left}${right}</div>${peopleHtml}</div>`;
}
