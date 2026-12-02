import { createWorkflowBoardAdapter } from './solio-adapter.mjs';

const $ = (sel) => document.querySelector(sel);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 오프라인 HTML 내보내기용 내장 JSON 읽기
try {
  const inlineEl = document.getElementById('inline-snapshot');
  if (inlineEl && inlineEl.textContent && inlineEl.textContent.trim() !== 'null') {
    window.__WORKFLOW_BOARD_SNAPSHOT__ = JSON.parse(inlineEl.textContent);
  }
} catch { /* ignore */ }

const adapter = createWorkflowBoardAdapter(window);

const state = {
  snapshot: null,
  tab: 'overview',
  search: '',
  beginnerMode: true,
  wfActor: 'all',
  wfStage: 'all',
  wfStatus: 'active_only',
  ghSub: 'external',
  hfSub: 'all',
  selectedItem: null,
};

function showToast(msg) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => { el.hidden = true; }, 4000);
}

function positionJellyIndicator(trackEl) {
  if (!trackEl) return;
  const indicator = trackEl.querySelector('.jelly-indicator');
  const active = trackEl.querySelector('.jelly-tab.is-active');
  if (!indicator || !active) return;
  indicator.style.width = `${active.offsetWidth}px`;
  indicator.style.transform = `translateX(${active.offsetLeft}px)`;
}

function statusBadge(status, label) {
  const cls = status === 'active' || status === 'running'
    ? 'is-ok'
    : status === 'attention'
      ? 'is-warn'
      : status === 'one_off'
        ? 'is-oneoff'
        : 'is-off';
  return `<span class="badge ${cls}">${esc(label || status)}</span>`;
}

// 검색용 소문자 합본. 스냅샷을 받을 때 항목마다 한 번만 만들고, 항목 객체에는 칸을 더하지 않는다(WeakMap).
// 칸 사이는 검색창에 들어올 수 없는 NUL로 이어, 두 칸에 걸친 글이 잘못 걸리지 않는다.
const SEARCH_FIELDS = {
  workflow: (w) => [w.name, w.actorLabel, w.stageLabel, w.shortRole, w.description, w.model, w.codePath, w.sourceTag],
  github: (a) => [a.name, a.category, a.shortRole, a.sourceDisplay, a.localPathDisplay],
  huggingface: (m) => [m.name, m.task, m.shortRole, m.kindLabel, m.localPathDisplay],
};
const searchHay = new WeakMap();
const hayOf = (fields) => fields.map((f) => String(f || '')).join('\u0000').toLowerCase();

function prepareSearchIndex(snap) {
  if (!snap || typeof snap !== 'object') return snap;
  const index = (list, fieldsOf) => {
    for (const item of Array.isArray(list) ? list : []) {
      if (item && typeof item === 'object') searchHay.set(item, hayOf(fieldsOf(item)));
    }
  };
  index(snap.workflows, SEARCH_FIELDS.workflow);
  index(snap.githubAssets, SEARCH_FIELDS.github);
  index(snap.huggingfaceAssets, SEARCH_FIELDS.huggingface);
  return snap;
}

/** 지금 검색어(앞뒤 공백을 떼고 소문자). 화면을 한 번 그릴 때 한 번만 구한다. */
function searchNeedle() {
  return state.search.trim().toLowerCase();
}

function matchesSearch(item, q, kind) {
  if (!q) return true;
  let hay = searchHay.get(item);
  if (hay === undefined) {
    hay = hayOf(SEARCH_FIELDS[kind](item));
    searchHay.set(item, hay);
  }
  return hay.includes(q);
}

function openDrawer(item, kind) {
  state.selectedItem = { item, kind };
  const drawer = $('#detail-drawer');
  const backdrop = $('#drawer-backdrop');
  $('#drawer-kind').textContent = kind === 'workflow'
    ? `${item.actorLabel} / ${item.stageLabel}`
    : kind === 'github'
      ? item.kindLabel
      : `${item.kindLabel} / ${item.task}`;
  $('#drawer-title').textContent = item.name;

  let html = '';
  html += `<div class="drawer-box"><h3>무슨 역할을 하나요</h3><p>${esc(item.shortRole || item.description)}</p></div>`;
  if (kind === 'workflow') {
    html += `<div class="drawer-box"><h3>왜 이 워크플로우가 필요한가요</h3><p>${esc(item.whyNeeded)}</p></div>`;
    html += `<div class="drawer-box"><h3>초보자와 1인 기업가 활용 팁</h3><p>${esc(item.founderTip)}</p></div>`;
    html += `
      <dl class="drawer-kv">
        <dt>담당 주체</dt><dd>${esc(item.actorLabel)}</dd>
        <dt>단계</dt><dd>${esc(item.stageLabel)}</dd>
        <dt>현재 상태</dt><dd>${statusBadge(item.status, item.statusLabel)}</dd>
        <dt>실행 주기</dt><dd>${esc(item.schedule)}</dd>
        <dt>사용 모델</dt><dd>${esc(item.model)}</dd>
        ${item.lastRun ? `<dt>최근 실행</dt><dd>${esc(item.lastRun)} (${esc(item.lastResult || '기록 있음')})</dd>` : ''}
        <dt>위치</dt><dd class="mono">${esc(item.codePath || '내부 정의')}</dd>
      </dl>
    `;
    if (item.description && item.description !== item.shortRole) {
      html += `<div class="drawer-box"><h3>세부 동작 설명</h3><p>${esc(item.description)}</p></div>`;
    }
  } else {
    html += `<div class="drawer-box"><h3>1인 기업가 실전 팁</h3><p>${esc(item.beginnerTip)}</p></div>`;
    html += `
      <dl class="drawer-kv">
        <dt>분류</dt><dd>${esc(kind === 'github' ? item.category : item.task)}</dd>
        <dt>연결 상태</dt><dd><span class="badge ${item.usedInWorkflow ? 'is-ok' : 'is-info'}">${esc(item.usageLabel)}</span></dd>
        <dt>용량</dt><dd class="mono">${esc(item.sizeLabel)}</dd>
        ${item.updatedAt ? `<dt>최근 갱신</dt><dd>${esc(item.updatedAt)}</dd>` : ''}
        ${item.licenseNote ? `<dt>참고</dt><dd>${esc(item.licenseNote)}</dd>` : ''}
        <dt>로컬 경로</dt><dd class="mono">${esc(item.localPathDisplay)}</dd>
      </dl>
      <div class="asset-actions">
        ${item.sourceUrl ? `<a class="btn-quiet" href="${esc(item.sourceUrl)}" target="_blank" rel="noopener noreferrer">원본 페이지 열기</a>` : ''}
        ${item.canOpenFolder && adapter.canOpenFolder ? `<button type="button" class="btn-quiet" data-open-folder="${esc(item.id)}">내 PC 폴더 열기</button>` : ''}
      </div>
    `;
  }

  $('#drawer-body').innerHTML = html;
  drawer.hidden = false;
  backdrop.hidden = false;
  drawer.setAttribute('aria-hidden', 'false');
}

function closeDrawer() {
  const drawer = $('#detail-drawer');
  const backdrop = $('#drawer-backdrop');
  drawer.hidden = true;
  backdrop.hidden = true;
  drawer.setAttribute('aria-hidden', 'true');
  state.selectedItem = null;
}

function renderOverview(snap) {
  const { summary, rsi, stages, actors, workflows, huggingfaceAssets } = snap;
  const attentionList = workflows.filter((w) => w.status === 'attention');
  const idleHeavyModels = huggingfaceAssets
    .filter((m) => !m.usedInWorkflow && m.sizeBytes > 100 * 1024 * 1024)
    .sort((a, b) => b.sizeBytes - a.sizeBytes)
    .slice(0, 4);

  const rsiHtml = rsi.connected && rsi.metrics
    ? `
      <div class="rsi-grid">
        <div class="rsi-axis">
          <h3>마감과 지침 군살</h3>
          <div class="rsi-metric">${rsi.metrics.bloatedDocs.length}개 비만 문서</div>
          <div class="rsi-detail">낡은 표현 ${rsi.metrics.staleOldCount}건, 만료 문구 ${rsi.metrics.expiredClauses}건</div>
        </div>
        <div class="rsi-axis">
          <h3>완성도와 슬롭 방지</h3>
          <div class="rsi-metric">${rsi.metrics.firstPassRate != null ? rsi.metrics.firstPassRate + '%' : '집계 대기'}</div>
          <div class="rsi-detail">첫 판 통과율, 취향 적중 ${rsi.metrics.tasteHitRate != null ? rsi.metrics.tasteHitRate + '%' : '집계 중'}, 수집 점검 ${rsi.metrics.collectionIssues}건</div>
        </div>
        <div class="rsi-axis">
          <h3>속도와 관문 가성비</h3>
          <div class="rsi-metric">${rsi.metrics.repeatedReviews}건 반복 검수</div>
          <div class="rsi-detail">자동 고침 후보 ${rsi.metrics.autoFixCandidates}곳, 재설계 제안 ${rsi.metrics.redesignCandidates.length}건</div>
        </div>
      </div>
    `
    : `<div class="rsi-wait-box">${esc(rsi.summaryText)}</div>`;

  return `
    <section class="kpi-grid" aria-label="핵심 현황 요약">
      <div class="kpi-card">
        <span class="kpi-label">전체 워크플로우</span>
        <span class="kpi-value">${summary.totalWorkflows}개</span>
        <span class="kpi-sub">가동 중 ${summary.activeWorkflows}개, 꺼짐 ${summary.pausedWorkflows}개, 1회성 ${summary.oneOffWorkflows}개</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">지금 확인할 항목</span>
        <span class="kpi-value">${summary.attentionWorkflows}건</span>
        <span class="kpi-sub">${summary.attentionWorkflows === 0 ? '실패하거나 멈춘 예약 없음' : '오류 또는 대기 상태 확인 필요'}</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">GitHub 자산</span>
        <span class="kpi-value">${summary.githubTotal}개</span>
        <span class="kpi-sub">외부 도구/스킬 ${summary.githubExternalCount}개 (${esc(summary.githubTotalSizeLabel)}), 내 저장소 ${summary.githubOwnRepoCount}개</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">허깅페이스와 로컬 AI</span>
        <span class="kpi-value">${summary.hfTotal}개</span>
        <span class="kpi-sub">총 용량 ${esc(summary.hfTotalSizeLabel)} (모델 ${summary.hfModelsCount}, 스페이스 ${summary.hfSpacesCount})</span>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <div>
          <h2>RSI 시스템 건강 계기판 연동</h2>
          <p>${esc(rsi.summaryText)}</p>
        </div>
        <span class="badge ${rsi.connected ? 'is-ok' : 'is-oneoff'}">${rsi.connected ? '스냅샷 연결됨' : '스냅샷 대기 중'}</span>
      </div>
      ${rsiHtml}
    </section>

    <section class="panel">
      <div class="panel-head">
        <div>
          <h2>한눈에 보는 7단계 자동화 흐름</h2>
          <p>초보자도 이해할 수 있도록 수집부터 자가개선까지 순서대로 나누었습니다. 카드를 누르면 해당 단계 작업만 바로 봅니다.</p>
        </div>
      </div>
      <div class="pipeline-flow">
        ${stages.map((st) => `
          <button type="button" class="stage-card" data-jump-stage="${esc(st.id)}">
            <span class="stage-num">STEP ${st.order}</span>
            <span class="stage-title">${esc(st.name)}</span>
            <span class="stage-count">${st.activeCount}개 가동 / 전체 ${st.count}</span>
            ${state.beginnerMode ? `<span class="stage-role">${esc(st.role)}</span>` : ''}
          </button>
        `).join('')}
      </div>
    </section>

    <div class="two-col">
      <section class="panel">
        <div class="panel-head">
          <div>
            <h2>주체별 역할 분담</h2>
            <p>각 AI 모델과 실행 도구가 맡은 전문 영역입니다. 누르면 해당 주체 작업으로 이동합니다.</p>
          </div>
        </div>
        <div class="actor-cards">
          ${actors.map((ac) => `
            <button type="button" class="actor-card" data-jump-actor="${esc(ac.id)}">
              <div class="actor-top">
                <span class="actor-name">${esc(ac.name)}</span>
                <span class="actor-cnt">${ac.activeCount}/${ac.count}</span>
              </div>
              <span class="actor-sub">${esc(ac.subtitle)}</span>
              ${state.beginnerMode ? `<span class="actor-desc">${esc(ac.roleSummary)}</span>` : ''}
            </button>
          `).join('')}
        </div>
      </section>

      <section class="panel">
        <div class="panel-head">
          <div>
            <h2>지금 살펴보면 좋은 점</h2>
            <p>확인이 필요한 예약이나 용량이 큰 미연결 모델만 추렸습니다.</p>
          </div>
        </div>
        ${attentionList.length ? `
          <h3 style="margin:0 0 8px;font-size:13.5px;">확인 필요 워크플로우</h3>
          <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:16px;">
            ${attentionList.slice(0, 5).map((w) => `
              <button type="button" class="actor-card" data-inspect-wf="${esc(w.id)}">
                <div class="actor-top">
                  <span class="actor-name">${esc(w.name)}</span>
                  ${statusBadge(w.status, w.statusLabel)}
                </div>
                <span class="actor-desc">${esc(w.lastResult || w.shortRole)}</span>
              </button>
            `).join('')}
          </div>
        ` : '<p style="margin:0 0 14px;color:var(--meadow-deep);font-weight:600;">현재 오류로 멈춰 있는 주요 워크플로우가 없습니다.</p>'}

        ${idleHeavyModels.length ? `
          <h3 style="margin:0 0 8px;font-size:13.5px;">용량이 큰 미연결 로컬 모델</h3>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${idleHeavyModels.map((m) => `
              <button type="button" class="actor-card" data-inspect-hf="${esc(m.id)}">
                <div class="actor-top">
                  <span class="actor-name">${esc(m.name)}</span>
                  <span class="mono">${esc(m.sizeLabel)}</span>
                </div>
                <span class="actor-desc">${esc(m.shortRole)}</span>
              </button>
            `).join('')}
          </div>
        ` : ''}
      </section>
    </div>
  `;
}

function renderWorkflows(snap) {
  const { workflows, actors, stages } = snap;
  const q = searchNeedle();
  const filtered = workflows.filter((w) => {
    if (state.wfActor !== 'all' && w.actor !== state.wfActor) return false;
    if (state.wfStage !== 'all' && w.stage !== state.wfStage) return false;
    if (state.wfStatus === 'active_only' && !['active', 'running', 'attention'].includes(w.status)) return false;
    if (state.wfStatus === 'paused' && w.status !== 'paused') return false;
    if (state.wfStatus === 'one_off' && w.status !== 'one_off') return false;
    return matchesSearch(w, q, 'workflow');
  });

  return `
    <section class="panel">
      <div class="panel-head">
        <div>
          <h2>전체 워크플로우 (${filtered.length}건)</h2>
          <p>헤르메스, GPT, Claude, Gemini, Grok, Windows 예약, 서버 타이머, 품질 관문을 한곳에서 필터링합니다. 줄을 누르면 상세 역할이 열립니다.</p>
        </div>
      </div>

      <div class="filter-bar">
        <div class="filter-selects">
          <select id="wf-actor-sel" class="filter-select" aria-label="주체 필터">
            <option value="all" ${state.wfActor === 'all' ? 'selected' : ''}>모든 주체</option>
            ${actors.map((a) => `<option value="${esc(a.id)}" ${state.wfActor === a.id ? 'selected' : ''}>${esc(a.name)} (${a.count})</option>`).join('')}
          </select>

          <select id="wf-stage-sel" class="filter-select" aria-label="단계 필터">
            <option value="all" ${state.wfStage === 'all' ? 'selected' : ''}>모든 단계</option>
            ${stages.map((s) => `<option value="${esc(s.id)}" ${state.wfStage === s.id ? 'selected' : ''}>${s.order}단계 ${esc(s.name)} (${s.count})</option>`).join('')}
          </select>

          <select id="wf-status-sel" class="filter-select" aria-label="상태 필터">
            <option value="active_only" ${state.wfStatus === 'active_only' ? 'selected' : ''}>상시 가동 및 주의 항목만</option>
            <option value="all" ${state.wfStatus === 'all' ? 'selected' : ''}>1회성과 꺼짐 포함 전체</option>
            <option value="paused" ${state.wfStatus === 'paused' ? 'selected' : ''}>꺼짐 항목만</option>
            <option value="one_off" ${state.wfStatus === 'one_off' ? 'selected' : ''}>1회성 예약만</option>
          </select>
        </div>
      </div>

      ${filtered.length === 0
        ? '<div class="empty-state">조건에 맞는 워크플로우가 없습니다. 필터를 넓히거나 검색어를 지워 보세요.</div>'
        : `
          <table class="list-table">
            <thead>
              <tr>
                <th style="width:120px;">주체</th>
                <th>이름과 쉬운 역할</th>
                <th style="width:170px;">실행 주기</th>
                <th style="width:150px;">사용 모델</th>
                <th style="width:110px;">상태</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.map((w) => `
                <tr class="list-row" data-inspect-wf="${esc(w.id)}">
                  <td>
                    <span class="badge is-info">${esc(w.actorLabel)}</span>
                    <div style="margin-top:4px;font-size:11.5px;color:var(--ink-3);">${esc(w.stageLabel)}</div>
                  </td>
                  <td>
                    <span class="item-title">${esc(w.name)}</span>
                    ${state.beginnerMode ? `<div class="item-role">${esc(w.shortRole)}</div>` : ''}
                  </td>
                  <td>
                    <div>${esc(w.schedule)}</div>
                    ${w.lastRun ? `<div style="font-size:11.5px;color:var(--ink-3);">최근 ${esc(w.lastRun)}</div>` : ''}
                  </td>
                  <td>${esc(w.model)}</td>
                  <td>${statusBadge(w.status, w.statusLabel)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `}
    </section>
  `;
}

function renderGithub(snap) {
  const { githubAssets } = snap;
  const subTabs = [
    { id: 'external', label: '외부 오픈소스 도구' },
    { id: 'comfy', label: 'ComfyUI 노드' },
    { id: 'skills', label: '외부 반입 스킬과 플러그인' },
    { id: 'own-skill', label: '자작 스킬' },
    { id: 'own-repo', label: '내 프로젝트 저장소' },
  ];

  const matchSub = (a) => {
    if (state.ghSub === 'external') return a.kind === 'external-tool';
    if (state.ghSub === 'comfy') return a.kind === 'comfy-node';
    if (state.ghSub === 'skills') return a.kind === 'external-skill' || a.kind === 'plugin';
    if (state.ghSub === 'own-skill') return a.kind === 'own-skill';
    if (state.ghSub === 'own-repo') return a.kind === 'own-repo';
    return true;
  };

  const q = searchNeedle();
  const filtered = githubAssets.filter((a) => matchSub(a) && matchesSearch(a, q, 'github'));

  return `
    <section class="panel">
      <div class="panel-head">
        <div>
          <h2>GitHub 자산 분리 보기</h2>
          <p>외부에서 받아 온 오픈소스 도구, ComfyUI 노드, 외부 스킬과 내 프로젝트 저장소를 깔끔하게 분리했습니다.</p>
        </div>
      </div>

      <div class="nav-wrap" style="margin-bottom:18px;">
        <div id="gh-sub-tabs" class="jelly-track is-sub" role="tablist" aria-label="GitHub 자산 구분">
          <div class="jelly-indicator" aria-hidden="true"></div>
          ${subTabs.map((t) => `
            <button type="button" role="tab" class="jelly-tab ${state.ghSub === t.id ? 'is-active' : ''}" data-gh-sub="${t.id}" aria-selected="${state.ghSub === t.id}">${esc(t.label)}</button>
          `).join('')}
        </div>
      </div>

      ${filtered.length === 0
        ? '<div class="empty-state">해당 구분에 표시할 GitHub 자산이 없습니다.</div>'
        : `
          <div class="asset-grid">
            ${filtered.map((a) => `
              <article class="asset-card">
                <div class="asset-head">
                  <div>
                    <span class="badge ${a.usedInWorkflow ? 'is-ok' : 'is-info'}" style="margin-bottom:6px;">${esc(a.usageLabel)}</span>
                    <h3 class="asset-name">${esc(a.name)}</h3>
                  </div>
                  ${a.sizeBytes > 0 ? `<span class="mono">${esc(a.sizeLabel)}</span>` : ''}
                </div>
                ${state.beginnerMode ? `<p style="margin:0;font-size:13px;color:var(--ink-2);">${esc(a.shortRole)}</p>` : ''}
                <div class="asset-meta">
                  <span>분류: ${esc(a.category)}</span>
                  ${a.updatedAt ? `<span>수정: ${esc(a.updatedAt)}</span>` : ''}
                  ${a.sourceDisplay ? `<span class="mono">${esc(a.sourceDisplay)}</span>` : ''}
                </div>
                <div class="asset-actions">
                  <button type="button" class="btn-quiet" data-inspect-gh="${esc(a.id)}">자세히 보기</button>
                  ${a.sourceUrl ? `<a class="btn-quiet" href="${esc(a.sourceUrl)}" target="_blank" rel="noopener noreferrer">GitHub 열기</a>` : ''}
                  ${a.canOpenFolder && adapter.canOpenFolder ? `<button type="button" class="btn-quiet" data-open-folder="${esc(a.id)}">폴더 열기</button>` : ''}
                </div>
              </article>
            `).join('')}
          </div>
        `}
    </section>
  `;
}

function renderHuggingFace(snap) {
  const { huggingfaceAssets, hfTaskBreakdown, summary } = snap;
  const subTabs = [
    { id: 'all', label: `전체 (${huggingfaceAssets.length})` },
    { id: 'hf-model', label: `허깅페이스 모델 (${summary.hfModelsCount})` },
    { id: 'hf-space', label: `허깅페이스 스페이스 (${summary.hfSpacesCount})` },
    { id: 'lora-model', label: `로컬 가중치 / LoRA (${summary.loraCount})` },
    { id: 'ollama', label: `Ollama LLM (${summary.ollamaCount})` },
  ];

  const q = searchNeedle();
  const filtered = huggingfaceAssets.filter((m) => {
    if (state.hfSub !== 'all' && m.kind !== state.hfSub) return false;
    return matchesSearch(m, q, 'huggingface');
  });

  const maxBytes = hfTaskBreakdown[0]?.bytes || 1;

  return `
    <section class="panel">
      <div class="panel-head">
        <div>
          <h2>어떤 기능의 AI 모델이 디스크 용량을 가장 많이 차지하나요?</h2>
          <p>허깅페이스 캐시 중복 링크를 제외하고 실제 저장된 용량만 합산했습니다. 총 ${esc(summary.hfTotalSizeLabel)} 사용 중입니다.</p>
        </div>
      </div>
      <div class="bar-list">
        ${hfTaskBreakdown.map((row, idx) => `
          <div class="bar-row">
            <span class="bar-label">${esc(row.task)}</span>
            <div class="bar-track">
              <div class="bar-fill ${idx === 0 ? 'is-top' : ''}" style="width:${Math.max(3, Math.round((row.bytes / maxBytes) * 100))}%"></div>
            </div>
            <span class="bar-val">${esc(row.sizeLabel)}</span>
          </div>
        `).join('')}
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <div>
          <h2>허깅페이스 및 로컬 AI 모델 목록</h2>
          <p>모델 캐시, 스페이스(개인 포크 포함), LoRA 가중치, Ollama 로컬 모델을 분리해 역할과 사용 여부를 보여줍니다.</p>
        </div>
      </div>

      <div class="nav-wrap" style="margin-bottom:18px;">
        <div id="hf-sub-tabs" class="jelly-track is-sub" role="tablist" aria-label="허깅페이스 자산 구분">
          <div class="jelly-indicator" aria-hidden="true"></div>
          ${subTabs.map((t) => `
            <button type="button" role="tab" class="jelly-tab ${state.hfSub === t.id ? 'is-active' : ''}" data-hf-sub="${t.id}" aria-selected="${state.hfSub === t.id}">${esc(t.label)}</button>
          `).join('')}
        </div>
      </div>

      ${filtered.length === 0
        ? '<div class="empty-state">조건에 맞는 허깅페이스 또는 로컬 모델이 없습니다.</div>'
        : `
          <div class="asset-grid">
            ${filtered.map((m) => `
              <article class="asset-card">
                <div class="asset-head">
                  <div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
                      <span class="badge ${m.isOwnSpace ? 'is-solio' : m.usedInWorkflow ? 'is-ok' : 'is-off'}">${esc(m.usageLabel)}</span>
                      <span class="badge is-info">${esc(m.task)}</span>
                    </div>
                    <h3 class="asset-name">${esc(m.name)}</h3>
                  </div>
                  <span class="mono">${esc(m.sizeLabel)}</span>
                </div>
                ${state.beginnerMode ? `<p style="margin:0;font-size:13px;color:var(--ink-2);">${esc(m.shortRole)}</p>` : ''}
                <div class="asset-meta">
                  <span>구분: ${esc(m.kindLabel)}</span>
                  ${m.updatedAt ? `<span>갱신: ${esc(m.updatedAt)}</span>` : ''}
                </div>
                <div class="asset-actions">
                  <button type="button" class="btn-quiet" data-inspect-hf="${esc(m.id)}">역할과 팁 보기</button>
                  ${m.sourceUrl ? `<a class="btn-quiet" href="${esc(m.sourceUrl)}" target="_blank" rel="noopener noreferrer">허깅페이스 열기</a>` : ''}
                  ${m.canOpenFolder && adapter.canOpenFolder ? `<button type="button" class="btn-quiet" data-open-folder="${esc(m.id)}">폴더 열기</button>` : ''}
                </div>
              </article>
            `).join('')}
          </div>
        `}
    </section>
  `;
}

function renderGuide() {
  return `
    <section class="panel">
      <div class="panel-head">
        <div>
          <h2>초보자와 1인 기업가를 위한 AI 자동화 설계 지도</h2>
          <p>단순히 챗봇에게 질문하는 수준을 넘어, 혼자서도 대기업 팀처럼 일하게 만드는 4단계 구축 순서입니다.</p>
        </div>
      </div>

      <div class="guide-steps">
        <div class="guide-card">
          <span class="guide-step-num">1단계 수집 자동화</span>
          <h3>맨땅에서 만들지 말고 시장 데이터를 먼저 모으세요</h3>
          <p>인기 유튜브, 릴스, X 반응, 디자인 사이트, 최신 오픈소스를 정해진 시간에 자동 수집해 두면 AI가 촌스러운 기본 템플릿 대신 검증된 소재로 작업합니다.</p>
        </div>
        <div class="guide-card">
          <span class="guide-step-num">2단계 AI 비용 분리</span>
          <h3>단순 반복은 AI 없이, 어려운 판단만 비싼 모델에 맡기세요</h3>
          <p>파일 정리, 디스크 확인, 서버 상태 조회 같은 반복 작업은 AI 없이 스크립트와 Windows 예약으로 돌려 비용을 0원으로 묶고, AI 크레딧은 기획과 검수에만 씁니다.</p>
        </div>
        <div class="guide-card">
          <span class="guide-step-num">3단계 교차 검수 관문</span>
          <h3>코드를 짠 AI와 검사하는 AI를 반드시 다른 회사로 나누세요</h3>
          <p>Claude가 만든 결과는 GPT나 Gemini가 검사하고, 개인정보 유출이나 파일 크기 폭주는 코드로 된 관문이 자동 차단하게 해야 무인 발행 사고가 나지 않습니다.</p>
        </div>
        <div class="guide-card">
          <span class="guide-step-num">4단계 로컬 자산 분리와 RSI</h3>
          <h3>외부 도구와 모델을 정리하고 지침 군살을 주기적으로 빼세요</h3>
          <p>GitHub 도구와 허깅페이스 모델을 실제 쓰는 것과 실험용으로 나눠 관리하고, 지침 문서가 길어지면 RSI 계기판으로 낡은 규칙을 덜어내야 품질이 유지됩니다.</p>
        </div>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <div>
          <h2>AI 주체별 실전 역할 분담표</h2>
          <p>한 모델에 모든 일을 몰아주지 않고 강점에 따라 역할을 나누면 속도와 품질이 함께 올라갑니다.</p>
        </div>
      </div>
      <table class="list-table">
        <thead>
          <tr>
            <th style="width:150px;">담당</th>
            <th style="width:200px;">주력 임무</th>
            <th>1인 기업가가 이렇게 나누는 이유</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>헤르메스</strong></td>
            <td>텔레그램 원격 지휘, 5분 감시</td>
            <td>외출 중에도 휴대폰 한 통으로 내 PC 작업을 확인하고 필요한 보고만 아침에 한 번 받기 위함입니다.</td>
          </tr>
          <tr>
            <td><strong>Claude</strong></td>
            <td>메인 제작, 다국어 판본, 최종 검수</td>
            <td>긴 맥락과 뉘앙스 이해가 뛰어나 실제 콘텐츠와 화면 제작, 그리고 다른 모델 검수의 최종 확인을 맡깁니다.</td>
          </tr>
          <tr>
            <td><strong>GPT / Codex</strong></td>
            <td>백엔드 구현, 깐깐한 교차 검수</td>
            <td>서버 로직, 결제/데이터 검증, 그리고 Claude가 짠 코드나 영상 첫 컷의 허점을 잡는 데 강합니다.</td>
          </tr>
          <tr>
            <td><strong>Gemini / 카본</strong></td>
            <td>웹 딥리서치, 디자인과 영상 맹검</td>
            <td>방대한 웹 검색 요약과 시각 자료 평가에 강해 디자인 수집과 미학 맹검을 담당합니다.</td>
          </tr>
          <tr>
            <td><strong>Grok</strong></td>
            <td>X 실시간 여론 및 공고 보충</td>
            <td>실시간 X 트렌드와 경쟁 계정 흐름을 가장 빠르게 읽어냅니다.</td>
          </tr>
          <tr>
            <td><strong>로컬 모델 (HF/LoRA)</strong></td>
            <td>자막 인식, 음원 분리, 캐릭터 학습</td>
            <td>Whisper 받아쓰기나 Demucs 음원 분리, LoRA 캐릭터 고정은 내 PC GPU로 돌리면 무료이고 빠릅니다.</td>
          </tr>
        </tbody>
      </table>
    </section>

    <section class="panel">
      <div class="panel-head">
        <div>
          <h2>향후 솔리오(Solio) PC 앱 편입 안내</h2>
          <p>이 계기판은 이미 솔리오 앱의 어댑터 규격(<span class="mono">window.synkDesktop.workflowBoard</span>)에 맞춰 설계되어 있습니다.</p>
        </div>
      </div>
      <p style="margin:0;font-size:13.5px;color:var(--ink-2);">
        솔리오 PC 앱에 정식으로 붙일 때는 앱 본체(<span class="mono">desktop/src/main.cjs</span>)가 읽기 전용 스캐너(<span class="mono">scanner.js</span>)를 IPC로 연결하기만 하면 지금 보시는 5개 화면과 초보자 가이드가 그대로 솔리오 안에 열립니다.
      </p>
    </section>
  `;
}

function render() {
  const snap = state.snapshot;
  if (!snap) return;

  $('#meta-line').textContent = `기준 시각 ${snap.scannedAtKst} (스캔 ${snap.scanDurationMs}ms) | 환경: ${adapter.mode === 'solio' ? '솔리오 앱' : adapter.mode === 'offline' ? '저장된 HTML 보기' : '로컬 실시간 서버'}`;

  const rescanBtn = $('#rescan-btn');
  if (rescanBtn) rescanBtn.hidden = !adapter.canRescan;

  const main = $('#main');
  if (state.tab === 'overview') main.innerHTML = renderOverview(snap);
  else if (state.tab === 'workflows') main.innerHTML = renderWorkflows(snap);
  else if (state.tab === 'github') main.innerHTML = renderGithub(snap);
  else if (state.tab === 'huggingface') main.innerHTML = renderHuggingFace(snap);
  else main.innerHTML = renderGuide();

  requestAnimationFrame(() => {
    positionJellyIndicator($('#main-tabs'));
    positionJellyIndicator($('#gh-sub-tabs'));
    positionJellyIndicator($('#hf-sub-tabs'));
  });
}

function setTab(tab) {
  state.tab = tab;
  for (const btn of document.querySelectorAll('#main-tabs .jelly-tab')) {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  }
  render();
}

function bindEvents() {
  document.addEventListener('click', async (e) => {
    const mainTab = e.target.closest('#main-tabs .jelly-tab');
    if (mainTab) {
      setTab(mainTab.dataset.tab);
      return;
    }

    const ghSub = e.target.closest('[data-gh-sub]');
    if (ghSub) {
      state.ghSub = ghSub.dataset.ghSub;
      render();
      return;
    }

    const hfSub = e.target.closest('[data-hf-sub]');
    if (hfSub) {
      state.hfSub = hfSub.dataset.hfSub;
      render();
      return;
    }

    const jumpStage = e.target.closest('[data-jump-stage]');
    if (jumpStage) {
      state.wfStage = jumpStage.dataset.jumpStage;
      state.wfActor = 'all';
      state.wfStatus = 'all';
      setTab('workflows');
      return;
    }

    const jumpActor = e.target.closest('[data-jump-actor]');
    if (jumpActor) {
      state.wfActor = jumpActor.dataset.jumpActor;
      state.wfStage = 'all';
      state.wfStatus = 'all';
      setTab('workflows');
      return;
    }

    const wfEl = e.target.closest('[data-inspect-wf]');
    if (wfEl && state.snapshot) {
      const item = state.snapshot.workflows.find((w) => w.id === wfEl.dataset.inspectWf);
      if (item) openDrawer(item, 'workflow');
      return;
    }

    const ghEl = e.target.closest('[data-inspect-gh]');
    if (ghEl && state.snapshot) {
      const item = state.snapshot.githubAssets.find((a) => a.id === ghEl.dataset.inspectGh);
      if (item) openDrawer(item, 'github');
      return;
    }

    const hfEl = e.target.closest('[data-inspect-hf]');
    if (hfEl && state.snapshot) {
      const item = state.snapshot.huggingfaceAssets.find((m) => m.id === hfEl.dataset.inspectHf);
      if (item) openDrawer(item, 'huggingface');
      return;
    }

    const openBtn = e.target.closest('[data-open-folder]');
    if (openBtn) {
      const res = await adapter.openFolder(openBtn.dataset.openFolder);
      if (!res?.ok) showToast(res?.error || '폴더를 열지 못했습니다.');
      else showToast('탐색기에서 폴더를 열었습니다.');
      return;
    }

    if (e.target.closest('#drawer-close') || e.target.id === 'drawer-backdrop') {
      closeDrawer();
    }
  });

  document.addEventListener('change', (e) => {
    if (e.target.id === 'wf-actor-sel') { state.wfActor = e.target.value; render(); }
    else if (e.target.id === 'wf-stage-sel') { state.wfStage = e.target.value; render(); }
    else if (e.target.id === 'wf-status-sel') { state.wfStatus = e.target.value; render(); }
  });

  // 글자를 칠 때마다 다시 그리지 않고 80ms 멈추면 한 번 그린다. 지울 때(빈 칸)는 바로 전체 목록을 보인다.
  let searchTimer = null;
  $('#search-input')?.addEventListener('input', (e) => {
    const value = e.target.value;
    clearTimeout(searchTimer);
    const apply = () => {
      searchTimer = null;
      if (value === state.search) return;
      state.search = value;
      render();
    };
    if (!value.trim()) apply();
    else searchTimer = setTimeout(apply, 80);
  });

  $('#toggle-beginner')?.addEventListener('click', () => {
    state.beginnerMode = !state.beginnerMode;
    const btn = $('#toggle-beginner');
    btn.classList.toggle('is-on', state.beginnerMode);
    btn.setAttribute('aria-pressed', String(state.beginnerMode));
    render();
  });

  $('#rescan-btn')?.addEventListener('click', async () => {
    const btn = $('#rescan-btn');
    btn.disabled = true;
    btn.textContent = '스캔 중...';
    try {
      state.snapshot = prepareSearchIndex(await adapter.rescan());
      render();
      showToast(`최신 상태로 다시 스캔했습니다 (${state.snapshot.scanDurationMs}ms).`);
    } catch (err) {
      showToast(err.message || '다시 스캔하지 못했습니다.');
    } finally {
      btn.disabled = false;
      btn.textContent = '지금 다시 스캔';
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'SELECT') {
      e.preventDefault();
      $('#search-input')?.focus();
    } else if (e.key === 'Escape' && state.selectedItem) {
      closeDrawer();
    }
  });

  window.addEventListener('resize', () => {
    positionJellyIndicator($('#main-tabs'));
    positionJellyIndicator($('#gh-sub-tabs'));
    positionJellyIndicator($('#hf-sub-tabs'));
  });
}

async function init() {
  bindEvents();
  try {
    state.snapshot = prepareSearchIndex(await adapter.getSnapshot());
    render();
  } catch (err) {
    $('#main').innerHTML = `<div class="loading-box">${esc(err.message || '계기판 데이터를 불러오지 못했습니다.')}</div>`;
  }
}

void init();
