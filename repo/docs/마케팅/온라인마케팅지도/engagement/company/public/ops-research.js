'use strict';

// SYNK Workspace 통합 운영 현황(?tab=ops-health) & 통합 수집함(?tab=research) (2026-12-07)

const opsResearchState = {
  identity: '',
  opsSection: 'overview',
  researchSection: 'tips',
  lastOpsHref: '',
  lastResearchHref: '',
  summary: null,
  summaryLoading: false,
  summaryError: '',
  summaryAt: 0,
  request: 0,
};
// 한눈에 화면에 다시 들어왔을 때 이 시간보다 오래된 요약은 새로 읽는다(검수 GC11).
const OPSR_SUMMARY_STALE_MS = 30000;

function opsrIdentity() {
  return typeof state !== 'undefined' && state.user ? `${state.user.id}:${state.user.role || ''}` : '';
}

function opsrDefaultResearchSection() {
  return typeof isAdmin === 'function' && isAdmin() ? 'tips' : 'trends';
}

function opsrSyncIdentity() {
  const id = opsrIdentity();
  if (opsResearchState.identity !== id) {
    Object.assign(opsResearchState, {
      identity: id,
      opsSection: 'overview',
      researchSection: opsrDefaultResearchSection(),
      lastOpsHref: '',
      lastResearchHref: '',
      summary: null,
      summaryLoading: false,
      summaryError: '',
      summaryAt: 0,
      request: opsResearchState.request + 1,
    });
  }
}

function opsrAllowedOpsSections() {
  return [
    'overview',
    'automation',
    ...(typeof workflowBoardPage === 'function' ? ['workflows'] : []),
    ...(typeof rsiHealthPage === 'function' ? ['rsi'] : []),
  ];
}

function opsrSyncOpsUrl() {
  if (typeof location === 'undefined') return false;
  const href = location.search || '';
  if (opsResearchState.lastOpsHref === href) return false;
  opsResearchState.lastOpsHref = href;
  const params = new URLSearchParams(href);
  if (params.get('tab') !== 'ops-health') return false;
  const sec = params.get('section');
  const allowed = opsrAllowedOpsSections();
  if (sec && allowed.includes(sec) && opsResearchState.opsSection !== sec) {
    opsResearchState.opsSection = sec;
    return true;
  }
  return false;
}

function opsrCanOps() {
  return typeof isAdmin === 'function' && isAdmin() && !(typeof isDemoMode === 'function' && isDemoMode());
}

function opsrCanResearch() {
  if (typeof state === 'undefined' || !state.user) return false;
  if (typeof isDemoMode === 'function' && isDemoMode()) return false;
  return isAdmin() || (typeof waFeature === 'function' && waFeature('production'));
}

function opsrResearchSections() {
  const list = [];
  if (isAdmin()) {
    list.push({ id: 'tips', label: '공유한 게시물' });
    if (typeof collectedPage === 'function') list.push({ id: 'collected', label: '수집 자료' });
  }
  if (typeof waFeature === 'function' && waFeature('production')) {
    list.push({ id: 'trends', label: '오늘 트렌드' });
  }
  return list;
}

function opsrSyncResearchUrl() {
  const sections = opsrResearchSections().map(s => s.id);
  let changed = false;
  if (typeof location !== 'undefined') {
    const href = location.search || '';
    if (opsResearchState.lastResearchHref !== href) {
      opsResearchState.lastResearchHref = href;
      const params = new URLSearchParams(href);
      if (params.get('tab') === 'research') {
        const sec = params.get('section');
        if (sec && sections.includes(sec) && opsResearchState.researchSection !== sec) {
          opsResearchState.researchSection = sec;
          changed = true;
        }
      }
    }
  }
  if (!sections.includes(opsResearchState.researchSection)) {
    opsResearchState.researchSection = sections[0] || opsrDefaultResearchSection();
    changed = true;
  }
  return changed;
}

async function opsrLoadSummary({ force = false } = {}) {
  opsrSyncIdentity();
  if (!opsrCanOps() || opsResearchState.summaryLoading) return;
  if (opsResearchState.summary && !force) return;
  const req = ++opsResearchState.request;
  const id = opsResearchState.identity;
  opsResearchState.summaryLoading = true;
  opsResearchState.summaryError = '';
  if (state.tab === 'ops-health') render();
  try {
    const data = await api('/api/ops-health/summary');
    if (req !== opsResearchState.request || opsResearchState.identity !== id) return;
    opsResearchState.summary = data;
    opsResearchState.summaryError = '';
    opsResearchState.summaryAt = Date.now();
  } catch (error) {
    if (error?.code === 'SESSION_CHANGED') return;
    if (opsResearchState.identity === id) opsResearchState.summaryError = error.message || '운영 현황을 불러오지 못했어요.';
  } finally {
    if (opsResearchState.identity === id) {
      opsResearchState.summaryLoading = false;
      if (state.tab === 'ops-health') render();
    }
  }
}

function opsrEnsureOps() {
  opsrSyncIdentity();
  if (state.tab !== 'ops-health' || !opsrCanOps()) return;
  const changed = opsrSyncOpsUrl();
  const allowed = opsrAllowedOpsSections();
  if (!allowed.includes(opsResearchState.opsSection)) opsResearchState.opsSection = 'overview';
  if (changed) render();
  if (opsResearchState.opsSection === 'overview' && !opsResearchState.summary && !opsResearchState.summaryLoading && !opsResearchState.summaryError) {
    void opsrLoadSummary();
  } else if (opsResearchState.opsSection === 'overview' && opsResearchState.summary && !opsResearchState.summaryLoading && !opsResearchState.summaryError && Date.now() - (opsResearchState.summaryAt || 0) >= OPSR_SUMMARY_STALE_MS) {
    void opsrLoadSummary({ force: true });
  }
  if (opsResearchState.opsSection === 'overview' && typeof ensureOpsCockpit === 'function') void ensureOpsCockpit();
  if (opsResearchState.opsSection === 'automation' && typeof automationHealthEnsure === 'function') {
    automationHealthEnsure();
  }
  if (opsResearchState.opsSection === 'workflows' && typeof ensureWorkflowBoard === 'function') {
    ensureWorkflowBoard();
  }
  if (opsResearchState.opsSection === 'rsi' && typeof rsiHealthLoad === 'function' && typeof rsiHealth !== 'undefined' && !rsiHealth.data && !rsiHealth.loading && !rsiHealth.error) {
    void rsiHealthLoad();
  }
}

function opsrEnsureResearch() {
  opsrSyncIdentity();
  if (state.tab !== 'research' || !opsrCanResearch()) return;
  const changed = opsrSyncResearchUrl();
  if (changed) render();
  if (opsResearchState.researchSection === 'trends' && typeof ensureWorkroom === 'function') {
    ensureWorkroom();
  }
  if (opsResearchState.researchSection === 'tips' && typeof tipSharesLoad === 'function' && typeof tipShares !== 'undefined' && !tipShares.data && !tipShares.loading && !tipShares.error) {
    void tipSharesLoad();
  }
  if (opsResearchState.researchSection === 'collected' && typeof collectedLoad === 'function' && typeof collected !== 'undefined' && !collected.views?.[collected.section] && !collected.loading && !collected.error) {
    void collectedLoad();
  }
}

function opsrOpsOverviewHtml() {
  const s = opsResearchState;
  // AI 연료통과 서버 조종석(ops-cockpit.js, 관리자 전용)은 운영 현황 맨 위에 선다. 요약을 못 읽어도 조종석은 그대로 보인다.
  const cockpit = typeof opsCockpitPanelHtml === 'function' ? opsCockpitPanelHtml() : '';
  if (s.summaryError && !s.summary) {
    return `${cockpit}<div class="opsr-alerts"><p class="form-error" role="alert">${escape(s.summaryError)}</p><button type="button" class="btn small" data-opsr-action="reload-ops">다시 불러오기</button></div>`;
  }
  if (!s.summary) {
    return `${cockpit}<div class="opsr-alerts"><p class="muted" role="status">자동화, 워크플로우, 시스템 건강 상태를 모으고 있어요…</p></div>`;
  }
  const data = s.summary;
  const statusLabel = st => ({ alert: '조치 필요', warn: '확인 대기', ok: '정상', off: '스냅샷 없음' })[st] || st;
  const allowed = opsrAllowedOpsSections();
  const staleBanner = s.summaryError
    ? `<div class="opsr-stale-banner" role="alert"><strong>최신 운영 현황을 불러오지 못했어요.</strong> 지금 보이는 숫자는 이전 조회 결과예요. (${escape(s.summaryError)}) <button type="button" class="btn small" data-opsr-action="reload-ops">다시 시도</button></div>`
    : '';
  return `${cockpit}
    ${staleBanner}
    <div class="opsr-kpis">
      <div class="opsr-kpi${data.problemCount ? ' is-alert' : ' is-ok'}"><small>조치할 문제</small><strong>${escape(String(data.problemCount || 0))}건</strong></div>
      <div class="opsr-kpi${data.pendingCount ? ' is-warn' : ''}"><small>승인 및 확인 대기</small><strong>${escape(String(data.pendingCount || 0))}건</strong></div>
      <div class="opsr-kpi is-ok"><small>정상 가동 영역</small><strong>${escape(String(data.healthyCount || 0))}곳</strong></div>
    </div>
    <div class="opsr-cards">
      ${(data.cards || []).map(card => {
        const targetSec = allowed.includes(card.id) ? card.id : 'overview';
        return `<article class="opsr-card">
          <div class="opsr-card-top"><h2>${escape(card.title)}</h2><span class="opsr-pill is-${escape(card.status || 'ok')}">${escape(statusLabel(card.status))}</span></div>
          <div class="opsr-card-metric">${escape(card.metricLabel)} ${escape(String(card.metricValue || 0))}건</div>
          <p class="opsr-card-sub">${escape(card.subText || '')}</p>
          <div class="opsr-card-actions"><button type="button" class="btn small quiet" data-opsr-ops="${escape(targetSec)}">${escape(card.title)} 열기</button></div>
        </article>`;
      }).join('')}
    </div>
    <section class="opsr-alerts" aria-label="이상 및 확인 항목">
      <h2>지금 확인해야 할 항목 (${(data.alerts || []).length}건)</h2>
      ${(data.alerts || []).length
        ? `<ul class="opsr-alert-list">${data.alerts.map(a => {
            const targetSec = allowed.includes(a.section) ? a.section : 'automation';
            return `<li class="opsr-alert-row"><div class="opsr-alert-main"><strong>${escape(a.title)}</strong>${a.detail ? `<p>${escape(a.detail)}</p>` : ''}</div><button type="button" class="btn small" data-opsr-ops="${escape(targetSec)}">자세히 보기</button></li>`;
          }).join('')}</ul>`
        : (data.cards || []).some(card => card?.status === 'off')
          ? `<p class="muted" role="status">아직 상태 기록이 들어오지 않은 영역(${escape((data.cards || []).filter(card => card?.status === 'off').map(card => card.title).join(', '))})이 있어요. 첫 기록이 들어오면 여기서 바로 보여 드릴게요.</p>`
          : '<p class="muted">모든 자동화, 워크플로우, 시스템 건강 항목이 안정적으로 돌고 있어요.</p>'}
    </section>`;
}

function opsHealthPage() {
  opsrSyncIdentity();
  if (!opsrCanOps()) return '<section class="opsr-page"><div class="opsr-alerts"><p>통합 운영 현황은 회사 관리자만 볼 수 있어요.</p></div></section>';
  opsrSyncOpsUrl();
  const allowed = opsrAllowedOpsSections();
  if (!allowed.includes(opsResearchState.opsSection)) opsResearchState.opsSection = 'overview';
  const sec = opsResearchState.opsSection;
  const tabs = [
    ['overview', '한눈에 (이상 먼저)'],
    ['automation', '자동화 상태'],
    ...(typeof workflowBoardPage === 'function' ? [['workflows', '워크플로우']] : []),
    ...(typeof rsiHealthPage === 'function' ? [['rsi', '시스템 건강']] : []),
  ];
  let body = '';
  if (sec === 'overview') body = opsrOpsOverviewHtml();
  else if (sec === 'automation') body = typeof automationHealthPanel === 'function' ? `<div class="maker-tools mt" data-mt="automation">${automationHealthPanel()}</div>` : '';
  else if (sec === 'workflows') body = `<div class="opsr-workflow-host">${typeof workflowBoardPage === 'function' ? workflowBoardPage() : ''}</div>`;
  else if (sec === 'rsi') body = typeof rsiHealthPage === 'function' ? rsiHealthPage() : '';

  return `<section class="opsr-page" aria-label="통합 운영 현황">
    <header class="opsr-head">
      <div>
        <h1>운영 현황</h1>
        <p>작업실 자동화, 워크플로우 계기판, 시스템 건강을 한 화면에서 확인하고 이상 항목만 먼저 처리해요.</p>
      </div>
      <button type="button" class="btn small" data-opsr-action="reload-ops">새로고침</button>
    </header>
    <nav class="opsr-tabs" aria-label="운영 현황 메뉴">
      ${tabs.map(([id, label]) => `<button type="button" class="opsr-tab${sec === id ? ' is-active' : ''}" data-opsr-ops="${id}" aria-current="${sec === id ? 'page' : 'false'}">${escape(label)}</button>`).join('')}
    </nav>
    <div>${body}</div>
  </section>`;
}

function researchHubPage() {
  opsrSyncIdentity();
  if (!opsrCanResearch()) return '<section class="opsr-page"><div class="opsr-alerts"><p>수집함 열람 권한이 없어요.</p></div></section>';
  opsrSyncResearchUrl();
  const sections = opsrResearchSections();
  const sec = opsResearchState.researchSection;
  let body = '';
  if (sec === 'tips') body = typeof tipSharesPage === 'function' ? tipSharesPage() : '';
  else if (sec === 'collected') body = typeof collectedPage === 'function' ? collectedPage() : '';
  else if (sec === 'trends') body = typeof wrTrends === 'function' ? wrTrends() : '';

  return `<section class="opsr-page" aria-label="통합 수집함">
    <header class="opsr-head">
      <div>
        <h1>수집함</h1>
        <p>공유한 게시물, 자동 수집된 자료, 오늘 트렌드를 한곳에서 확인해요.</p>
      </div>
    </header>
    <nav class="opsr-tabs" aria-label="수집함 종류">
      ${sections.map(item => `<button type="button" class="opsr-tab${sec === item.id ? ' is-active' : ''}" data-opsr-research="${item.id}" aria-current="${sec === item.id ? 'page' : 'false'}">${escape(item.label)}</button>`).join('')}
    </nav>
    <div>${body}</div>
  </section>`;
}

function opsrBadgeSummary() {
  const n = (opsResearchState.summary?.problemCount || 0) + (opsResearchState.summary?.pendingCount || 0);
  if (n > 0) return `<b class="ws-turn-count">${n > 99 ? '99+' : n}</b>`;
  return '';
}

document.addEventListener('click', event => {
  const target = event.target.closest?.('[data-opsr-ops],[data-opsr-research],[data-opsr-action]');
  if (!target || typeof state === 'undefined' || !state.user) return;
  if (target.hasAttribute('data-opsr-ops')) {
    const nextSec = target.dataset.opsrOps || 'overview';
    const allowed = opsrAllowedOpsSections();
    opsResearchState.opsSection = allowed.includes(nextSec) ? nextSec : 'overview';
    if (typeof history !== 'undefined' && typeof location !== 'undefined') {
      const nextUrl = '/?tab=ops-health&section=' + encodeURIComponent(opsResearchState.opsSection);
      history.replaceState(null, '', nextUrl);
      opsResearchState.lastOpsHref = location.search || '';
    }
    render();
    opsrEnsureOps();
    return;
  }
  if (target.hasAttribute('data-opsr-research')) {
    const sections = opsrResearchSections().map(s => s.id);
    const nextSec = target.dataset.opsrResearch || sections[0] || 'trends';
    opsResearchState.researchSection = sections.includes(nextSec) ? nextSec : (sections[0] || 'trends');
    if (typeof history !== 'undefined' && typeof location !== 'undefined') {
      const nextUrl = '/?tab=research&section=' + encodeURIComponent(opsResearchState.researchSection);
      history.replaceState(null, '', nextUrl);
      opsResearchState.lastResearchHref = location.search || '';
    }
    render();
    opsrEnsureResearch();
    return;
  }
  if (target.dataset.opsrAction === 'reload-ops') {
    const sec = opsResearchState.opsSection;
    if (sec === 'overview' && typeof ensureOpsCockpit === 'function') void ensureOpsCockpit({ force: true });
    if (sec === 'overview') void opsrLoadSummary({ force: true });
    else if (sec === 'automation' && typeof ahLoad === 'function') void ahLoad({ force: true });
    else if (sec === 'workflows' && typeof workflowBoardLoad === 'function') void workflowBoardLoad();
    else if (sec === 'rsi' && typeof rsiHealthLoad === 'function') void rsiHealthLoad();
    else void opsrLoadSummary({ force: true });
  }
});
