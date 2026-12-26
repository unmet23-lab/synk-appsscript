// PULSE 직원 「고객 CRM · 브랜드 킷」 화면(2026-12-07).
// 사장님/고객사별 누적 결제 · 판매 성과 · 브랜드 킷 · 다음 제안 리마인드를 한곳에서 관리한다.
// 직원 화면에서만 늦게 불러온다(한국어 고정 · sw.js에 넣지 않는다).
import {esc,safeUrl} from './api.mjs';

const won=n=>{
  const value=Number(n||0);
  if(!Number.isFinite(value)||value<=0)return '0원';
  return value>=10000&&value%10000===0?`${(value/10000).toLocaleString('ko-KR')}만원`:`${value.toLocaleString('ko-KR')}원`;
};
const kstToday=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
const STAGE_LABEL={received:'접수',planning:'기획 · 협의',producing:'제작 중',review:'시안 확인',delivered:'최종 전달',archived:'보관됨'};

function filteredClients(crm){
  const list=Array.isArray(crm?.clients)?crm.clients:[];
  const q=String(crm?.query||'').trim().toLowerCase();
  const filter=crm?.filter||'all';
  return list.filter(item=>{
    if(filter==='active'&&!(item.stats?.activeCount>0))return false;
    if(filter==='followup'&&!item.nextFollowUp?.date)return false;
    if(filter==='delivered'&&!(item.stats?.deliveredCount>0))return false;
    if(!q)return true;
    const hay=[item.company,item.name,item.contactName,item.phone,item.email,item.staffNote,item.brandKit?.tone,item.nextFollowUp?.note].join(' ').toLowerCase();
    return hay.includes(q);
  });
}

function followBadge(date,today){
  if(!date)return '';
  const overdue=date<today,isToday=date===today;
  return `<span class="crm-badge${overdue||isToday?' is-hot':''}">${overdue?'제안일 지남 · ':isToday?'오늘 제안 · ':''}${esc(date)}</span>`;
}

export function staffCrmView(crm,{top=''}={}){
  if(!crm||crm.status==='loading'){
    return `<section class="crm-wrap" aria-label="고객 CRM">${top}<div class="loading" role="status"><span class="loading-mark"></span>고객 CRM을 불러오고 있어요.</div></section>`;
  }
  if(crm.status==='error'){
    return `<section class="crm-wrap" aria-label="고객 CRM">${top}<div class="sx-alert" role="alert"><strong>고객 CRM을 불러오지 못했어요.</strong><div>${esc(crm.error||'잠시 뒤 다시 시도해 주세요.')}</div></div><p><button type="button" class="button" data-action="admin-reload">다시 불러오기</button></p></section>`;
  }

  const today=kstToday();
  const all=Array.isArray(crm.clients)?crm.clients:[];
  const rows=filteredClients(crm);
  const selected=rows.find(item=>item.clientKey===crm.selected)||rows[0]||null;
  const dueCount=all.filter(item=>item.nextFollowUp?.date&&item.nextFollowUp.date<=today).length;
  const totalPaid=all.reduce((sum,item)=>sum+(item.stats?.totalPaidAmount||0),0);
  const totalUnpriced=all.reduce((sum,item)=>sum+(item.stats?.unpricedPaidCount||0),0);
  const totalBuyers=all.reduce((sum,item)=>sum+(item.stats?.totalMinBuyers||0),0);
  const paidText=(amount,unpriced)=>amount>0?(unpriced?`${won(amount)} (+금액 없음 ${unpriced}건)`:won(amount)):(unpriced?'금액 없음 (결제 확인)':'0원');

  const summary=`<div class="crm-summary">
    <p class="crm-stat"><span>등록 고객사</span><b>${all.length}</b><small>열람 가능한 프로젝트 기준</small></p>
    <p class="crm-stat${dueCount?' is-hot':''}"><span>제안일 도래</span><b>${dueCount}</b><small>${dueCount?'오늘까지 챙길 리마인드':'밀린 리마인드 없음'}</small></p>
    <p class="crm-stat"><span>확정 결제 합계</span><b>${esc(paidText(totalPaid,totalUnpriced))}</b><small>${totalUnpriced?`결제 확인 완료 · 금액 없음 ${totalUnpriced}건 별도`:'결제 확인 완료 건 기준'}</small></p>
    <p class="crm-stat"><span>누적 최소 구매자</span><b>${totalBuyers.toLocaleString('ko-KR')}명</b><small>전용 링크 판매 합계</small></p>
  </div>`;

  const filterBar=`<div class="crm-filters" role="group" aria-label="고객 거르기">
    ${[['all',`전체 ${all.length}`],['active','진행 중'],['followup','다음 제안 예정'],['delivered','납품 완료']].map(([key,label])=>`<button type="button" class="crm-chip${(crm.filter||'all')===key?' is-on':''}" data-crm-filter="${key}" aria-pressed="${String((crm.filter||'all')===key)}">${esc(label)}</button>`).join('')}
  </div>`;

  const listHtml=rows.length
    ?`<ul class="crm-list">${rows.map(item=>{
      const active=selected&&item.clientKey===selected.clientKey;
      return `<li><button type="button" class="crm-row${active?' is-on':''}" data-crm-pick="${esc(item.clientKey)}"${active?' aria-current="true"':''}>
        <span class="crm-row-top"><b>${esc(item.company||item.name||'이름 없는 고객')}</b>${followBadge(item.nextFollowUp?.date,today)}</span>
        <span class="crm-row-meta">프로젝트 ${item.stats?.projectCount||0}건 · 확정 결제 ${esc(paidText(item.stats?.totalPaidAmount||0,item.stats?.unpricedPaidCount||0))}${item.stats?.totalMinBuyers?` · 최소 ${item.stats.totalMinBuyers}명 구매`:''}</span>
        ${item.nextFollowUp?.note?`<span class="crm-row-note">${esc(item.nextFollowUp.note)}</span>`:''}
      </button></li>`;
    }).join('')}</ul>`
    :`<p class="crm-empty">${all.length?'조건에 맞는 고객사가 없어요.':'아직 열람 가능한 고객 프로젝트가 없어요.'}</p>`;

  const detailHtml=selected?crmDetail(selected,today):`<div class="crm-empty-detail"><p>왼쪽에서 고객사를 고르면 브랜드 킷과 누적 프로젝트, 다음 제안 일정을 볼 수 있어요.</p></div>`;

  return `<section class="crm-wrap" aria-label="고객 CRM">
    ${top}
    ${summary}
    <div class="crm-grid">
      <div class="crm-left">
        <label class="crm-search"><span class="sr">고객사 검색</span><input type="search" data-crm-search value="${esc(crm.query||'')}" placeholder="브랜드 · 담당자 · 메모 검색"></label>
        ${filterBar}
        ${listHtml}
      </div>
      <div class="crm-right">${detailHtml}</div>
    </div>
  </section>`;
}

function crmDetail(c,today){
  const kit=c.brandKit||{};
  const follow=c.nextFollowUp||{};
  const editable=c.canEdit!==false;
  const storeHref=safeUrl(c.storeUrl||'');
  const projects=(c.projects||[]).map(p=>`<li>
    <button type="button" class="crm-proj" data-action="open-project" data-id="${esc(p.id)}">
      <b>${esc(p.title)}</b>
      <span>${esc(STAGE_LABEL[p.stage]||p.stage)}${p.number?` · ${esc(p.number)}`:''}${p.paidAmount?` · ${esc(won(p.paidAmount))}`:p.paidUnpriced?' · 금액 없음(결제 확인)':''}${p.minBuyers?` · 최소 ${p.minBuyers}명`:''}</span>
    </button>
  </li>`).join('');

  return `<article class="crm-detail" data-crm-key="${esc(c.clientKey)}">
    <header class="crm-detail-head">
      <div>
        <h2>${esc(c.company||c.name||'고객')}</h2>
        <p class="crm-detail-sub">${[c.contactName,c.phone,c.email].filter(Boolean).map(esc).join(' · ')||'연락처 미입력'}${storeHref?` · <a href="${esc(storeHref)}" target="_blank" rel="noopener noreferrer">가게 열기 ↗</a>`:''}</p>
      </div>
      <div class="crm-detail-kpis">
        <span><b>${esc((c.stats?.totalPaidAmount||0)>0?won(c.stats.totalPaidAmount):(c.stats?.unpricedPaidCount?'금액 없음':'0원'))}</b><small>확정 결제</small></span>
        <span><b>${Number(c.stats?.totalMinBuyers||0).toLocaleString('ko-KR')}명</b><small>최소 구매자</small></span>
        <span><b>${c.stats?.projectCount||0}건</b><small>프로젝트</small></span>
      </div>
    </header>

    <section class="crm-sec">
      <h3>함께 만든 프로젝트</h3>
      ${projects?`<ul class="crm-projs">${projects}</ul>`:'<p class="crm-empty">연결된 프로젝트가 없어요.</p>'}
    </section>

    <form class="crm-form" data-form="crm-save" data-id="${esc(c.clientKey)}">
      <input type="hidden" name="clientKey" value="${esc(c.clientKey)}">
      <input type="hidden" name="revision" value="${Number.isSafeInteger(c.revision)?c.revision:0}">
      <fieldset ${editable?'':'disabled'}>
        <section class="crm-sec">
          <h3>기본 정보 · 다음 제안 리마인드</h3>
          <div class="crm-fields">
            <label class="field">브랜드명<input type="text" name="company" value="${esc(c.company||'')}" maxlength="100"></label>
            <label class="field">담당자 이름<input type="text" name="contactName" value="${esc(c.contactName||'')}" maxlength="100"></label>
            <label class="field">연락처<input type="text" name="phone" value="${esc(c.phone||'')}" maxlength="40"></label>
            <label class="field">이메일<input type="email" name="email" value="${esc(c.email||'')}" maxlength="254"></label>
            <label class="field crm-wide">가게 · 스토어 주소<input type="url" name="storeUrl" value="${esc(c.storeUrl||'')}" maxlength="300" placeholder="https://smartstore.naver.com/..."></label>
            <label class="field">다음 제안 리마인드 날짜${follow.date&&follow.date<today?' <em>(지남)</em>':follow.date&&follow.date===today?' <em>(오늘 도래)</em>':''}<input type="date" name="followDate" value="${esc(follow.date||'')}"></label>
            <label class="field crm-wide">다음에 제안할 내용<input type="text" name="followNote" value="${esc(follow.note||'')}" maxlength="300" placeholder="예: 1달 성과 점검 후 훅 변형 2편 제안"></label>
          </div>
        </section>

        <section class="crm-sec">
          <h3>브랜드 킷 · 재의뢰 때 바로 꺼내 쓰는 기준</h3>
          <div class="crm-fields">
            <label class="field crm-wide">브랜드 톤 · 분위기<input type="text" name="kitTone" value="${esc(kit.tone||'')}" maxlength="200" placeholder="예: 따뜻하고 담백한 아침 카페 톤"></label>
            <label class="field">금지어 · 피할 표현<textarea name="kitAvoid" rows="2" maxlength="400" placeholder="예: 과장 문구, 최상급 표현 금지">${esc(kit.avoidWords||'')}</textarea></label>
            <label class="field">꼭 넣을 문구 · 고지<textarea name="kitMust" rows="2" maxlength="400" placeholder="예: 당일 로스팅, 공식 스토어 한정">${esc(kit.mustInclude||'')}</textarea></label>
            <label class="field">로고 · 폰트 메모<textarea name="kitLogo" rows="2" maxlength="300" placeholder="예: 흰색 로고 우상단 고정">${esc(kit.logoNote||'')}</textarea></label>
            <label class="field">화면 · 스타일 메모<textarea name="kitVisual" rows="2" maxlength="400" placeholder="예: 자연광 우드 테이블 배경 선호">${esc(kit.visualNote||'')}</textarea></label>
          </div>
        </section>

        <section class="crm-sec">
          <h3>직원 내부 메모</h3>
          <label class="field crm-wide">내부 메모(손님에게 보이지 않아요)<textarea name="staffNote" rows="3" maxlength="1000" placeholder="소통 성향, 결제 스타일, 다음 시즌 계획 등">${esc(c.staffNote||'')}</textarea></label>
        </section>

        ${editable?'<div class="button-row"><button type="submit" class="button primary" data-mutate>CRM · 브랜드 킷 저장</button></div>':'<p class="crm-empty">이 고객 정보는 보기만 할 수 있어요.</p>'}
      </fieldset>
    </form>
  </article>`;
}
