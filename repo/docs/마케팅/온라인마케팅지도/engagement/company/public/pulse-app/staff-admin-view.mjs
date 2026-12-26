// PULSE 직원 통합 「관리」 허브(2026-12-07).
// 고객 CRM · 운영 설정(계좌·카톡 템플릿·기능 스위치·제작 자리) · 채널 명단 · 고객 브랜드 권한을 한 화면으로 묶는다.
// 직원 화면에서만 늦게 불러온다(한국어 고정 · sw.js에 넣지 않는다).
import {esc} from './api.mjs';
import {KAKAO_STAGES,DEFAULT_KAKAO_TEMPLATES} from './staff-helpers.mjs';
import {staffCrmView} from './staff-crm-view.mjs';

const FEATURE_META=[
  ['marketing','마케팅 성과 · 판매 결과 탭','손님 방에 판매 결과와 이번 달 요약, 판매 통계 올리기를 열어요.'],
  ['people','인플루언서 광고 의뢰 창','손님 방에 인플루언서 광고 의뢰 창을 열어요.'],
  ['myModels','내 모델 보관 · 재사용','손님이 SYNK ID로 전용 인물을 보관하고 재의뢰할 수 있어요.'],
  ['personaRequest','맞춤 인물 제작 의뢰','의뢰서에서 새 가상 인물 제작을 고를 수 있어요.'],
  ['personaReal','실제 인물 출연(동의 검증)','실제 인물 출연 의뢰와 동의 확인 절차를 열어요.'],
];

const SEAT_KIND={video:'영상',photo:'사진'};

function seatsSection(s){
  const c=s.staffIntake,now=c?.seatsNow;
  if(!now?.video||!now?.photo||!now?.queue)return '';
  const kind=key=>{
    const k=now[key];
    return `${SEAT_KIND[key]} ${k.used}/${k.total}${k.state==='open'?'':k.state==='queue'?' (대기 받는 중)':' (대기까지 참)'}`;
  };
  const seats=c.seats||{};
  const held=(c.held||[]).map(item=>`<li><span>${esc(SEAT_KIND[item.kind]||item.kind)}${item.note?` · ${esc(item.note)}`:''}</span>${c.canEdit?`<button type="button" class="button quiet" data-action="seat-held-remove" data-id="${esc(item.id)}" data-mutate>풀기</button>`:''}</li>`).join('');
  return `<section class="admin-card" data-seats aria-label="제작 자리">
    <div class="admin-card-head">
      <div>
        <h2>제작 자리 · 수동 예약</h2>
        <p class="admin-sub">지금 현황: <b>${esc(kind('video'))}</b> · <b>${esc(kind('photo'))}</b> · 대기 <b>${now.queue.used}/${now.queue.total}</b></p>
      </div>
    </div>
    ${c.canEdit?`<form class="admin-seats-form" data-form="pulse-seats">
      <div class="admin-grid-3">
        <label class="field">영상 제작 자리<input type="number" name="video" value="${esc(String(seats.video??''))}" min="0" max="50" step="1" required></label>
        <label class="field">사진 제작 자리<input type="number" name="photo" value="${esc(String(seats.photo??''))}" min="0" max="50" step="1" required></label>
        <label class="field">대기 자리(영상 · 사진 합계)<input type="number" name="queue" value="${esc(String(seats.queue??''))}" min="0" max="50" step="1" required></label>
      </div>
      <div class="button-row"><button type="submit" class="button primary" data-mutate>자리 수 저장</button></div>
    </form>
    <div class="staff-held">
      <h3>수동으로 잡아 둔 자리</h3>
      ${held?`<ul>${held}</ul>`:'<p>수동으로 잡아 둔 자리가 없어요.</p>'}
      <form class="admin-held-form" data-form="pulse-held">
        <label class="field">종류<select name="kind"><option value="video">영상</option><option value="photo">사진</option></select></label>
        <label class="field">메모(직원만 봐요)<input type="text" name="note" maxlength="80" required placeholder="예: 의뢰서 없이 진행 중인 VIP 건"></label>
        <div class="button-row"><button type="submit" class="button" data-mutate>자리 하나 잡기</button></div>
      </form>
    </div>`:'<p class="admin-sub">자리 수 변경은 관리자만 할 수 있어요.</p>'}
  </section>`;
}

function opsSettingsSection(ops,s,{top=''}={}){
  if(!ops||ops.status==='loading'){
    return `<section class="admin-ops" aria-label="운영 설정">${top}<div class="loading" role="status"><span class="loading-mark"></span>운영 설정을 불러오고 있어요.</div>${seatsSection(s)}</section>`;
  }
  if(ops.status==='error'){
    return `<section class="admin-ops" aria-label="운영 설정">${top}<div class="sx-alert" role="alert"><strong>운영 설정을 불러오지 못했어요.</strong><div>${esc(ops.error||'잠시 뒤 다시 시도해 주세요.')}</div></div><p><button type="button" class="button" data-action="admin-reload">다시 불러오기</button></p>${seatsSection(s)}</section>`;
  }
  const d=ops.data||{};
  const bank=d.bankGuide||{};
  const tpl=d.kakaoTemplates||{};
  const canEdit=!!d.canEdit;
  const feat=d.features?.features||d.features||null;

  const rev=Number.isSafeInteger(d.revision)?d.revision:0;
  return `<div class="admin-ops">
    ${top}
    <form class="admin-card" data-form="ops-bank" data-revision="${rev}">
      <input type="hidden" name="revision" value="${rev}">
      <div class="admin-card-head">
        <div>
          <h2>기본 입금 계좌 안내</h2>
          <p class="admin-sub">여기에 한 번 적어 두면 「결제 안내 보내기」 창을 열 때마다 계좌가 자동으로 채워져요. 카드 결제 주소는 손님마다 달라 그 창에서 넣어요.</p>
        </div>
      </div>
      <fieldset ${canEdit?'':'disabled'}>
        <div class="admin-grid-3">
          <label class="field">은행명<input type="text" name="bank" value="${esc(bank.bank||'')}" maxlength="40" placeholder="예: 기업은행"></label>
          <label class="field">계좌번호<input type="text" name="account" value="${esc(bank.account||'')}" maxlength="60" placeholder="예: 123-456789-01-012"></label>
          <label class="field">예금주<input type="text" name="holder" value="${esc(bank.holder||'')}" maxlength="40" placeholder="예: 주식회사 싱크"></label>
        </div>
        <label class="field">추가 입금 안내 메모(선택)<textarea name="note" rows="2" maxlength="300" placeholder="예: 세금계산서가 필요하시면 사업자등록증을 방에 올려 주세요.">${esc(bank.note||'')}</textarea></label>
        ${bank.formatted?`<p class="admin-preview"><strong>자동 채움 미리 보기</strong><br>${esc(bank.formatted).replace(/\n/g,'<br>')}</p>`:''}
        ${canEdit?'<div class="button-row"><button type="submit" class="button primary" data-mutate>계좌 안내 저장</button></div>':'<p class="admin-sub">수정 권한은 관리자만 있어요.</p>'}
      </fieldset>
    </form>

    ${feat?`<form class="admin-card" data-form="ops-features" data-revision="${rev}">
      <input type="hidden" name="revision" value="${rev}">
      <div class="admin-card-head">
        <div>
          <h2>고객 기능 스위치</h2>
          <p class="admin-sub">손님 화면에 열 기능을 한곳에서 확인하고 켜고 끌 수 있어요.</p>
        </div>
      </div>
      <fieldset ${canEdit?'':'disabled'}>
        <div class="admin-switches">
          ${FEATURE_META.map(([key,label,desc])=>`<label class="admin-switch"><input type="checkbox" name="${esc(key)}" ${feat[key]===true?'checked':''}><span><b>${esc(label)}</b><small>${esc(desc)}</small></span></label>`).join('')}
        </div>
        ${canEdit?'<div class="button-row"><button type="submit" class="button primary" data-mutate>기능 스위치 저장</button></div>':'<p class="admin-sub">스위치 변경 권한은 관리자만 있어요.</p>'}
      </fieldset>
    </form>`:''}

    ${seatsSection(s)}

    <form class="admin-card" data-form="ops-kakao" data-revision="${rev}">
      <input type="hidden" name="revision" value="${rev}">
      <div class="admin-card-head">
        <div>
          <h2>카톡 복붙 안내문 템플릿</h2>
          <p class="admin-sub">치환 변수: <code>{customer}</code> 고객명 · <code>{title}</code> 프로젝트명 · <code>{number}</code> 접수번호 · <code>{link}</code> 초대 링크</p>
        </div>
      </div>
      <fieldset ${canEdit?'':'disabled'}>
        <div class="admin-kakao-grid">
          ${KAKAO_STAGES.map(stage=>`<label class="field"><span><b>${esc(stage.label)}</b> · ${esc(stage.hint)}</span><textarea name="${esc(stage.key)}" rows="3" maxlength="500">${esc(tpl[stage.key]||DEFAULT_KAKAO_TEMPLATES[stage.key]||'')}</textarea></label>`).join('')}
        </div>
        ${canEdit?'<div class="button-row"><button type="submit" class="button primary" data-mutate>카톡 템플릿 저장</button></div>':''}
      </fieldset>
    </form>
  </div>`;
}

export function staffAdminView(s,{top='',rosterHtml='',brandsHtml=''}={}){
  const admin=s.admin||{tab:'crm'};
  const tab=admin.tab||'crm';
  const isAdmin=!!s.staffIntake?.canEdit||s.user?.role==='admin';
  const tabs=[
    ['crm','고객 CRM · 브랜드 킷'],
    ['ops','운영 설정 · 제작 자리'],
    ...(isAdmin?[['roster','채널 명단']]:[]),
    ['brands','고객 브랜드 권한'],
  ];
  const nav=`<nav class="staff-subnav" aria-label="관리 메뉴">
    ${tabs.map(([id,label])=>`<button type="button" class="staff-subtab${tab===id?' is-on':''}" data-action="admin-tab" data-tab="${id}"${tab===id?' aria-current="page"':''}>${esc(label)}</button>`).join('')}
  </nav>`;

  let body='';
  if(tab==='crm')body=staffCrmView(admin.crm,{top});
  else if(tab==='ops')body=opsSettingsSection(admin.ops,s,{top});
  else if(tab==='roster')body=rosterHtml||'<div class="loading" role="status"><span class="loading-mark"></span>채널 명단을 불러오고 있어요.</div>';
  else if(tab==='brands')body=brandsHtml||'<div class="loading" role="status"><span class="loading-mark"></span>고객 브랜드 권한을 불러오고 있어요.</div>';

  return `<section class="staff-home staff-admin" aria-label="관리">
    <header class="staff-hub-head">
      <div>
        <p class="staff-date">작업실 관리</p>
        <h1>고객 · 운영 관리</h1>
      </div>
      ${nav}
    </header>
    <div class="staff-hub-body">${body}</div>
  </section>`;
}
