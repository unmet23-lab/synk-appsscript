/* 솔리오 「내 모티프」 창(body에 붙는 <dialog class="sm">).
   solio-export-view.mjs와 동일한 순흑 옵시디언 + 1px 헤어라인 + 젤리 탭 + 단일 CTA 규칙을 따른다.
   카드 중첩, 글로우, 흰 요약판, 가운뎃점, 줄표, 「Claude Code」 문구를 쓰지 않는다. */

import { createFeatureKit, safeCall } from './office-feature-kit.mjs';
import {
  MOTIF_CORE_FIELDS,
  MOTIF_DOMAINS,
  MOTIF_GUIDE_DOMAINS,
  MOTIF_INTENT_LABELS,
  MOTIF_CATALYST_DRAFT_MAX,
  MOTIF_CODE_TEXT,
  MOTIF_PHASE3_TEXT,
  MOTIF_TABS,
  buildCatalystScene,
  buildMotifScene,
  isMotifIssuedCredAlive,
  motifCategoryLabel,
  motifCleanText,
  motifCatalystSay,
  motifCodeSay,
  motifPassphraseIssue,
  motifOverlaySlotLabel,
  motifRoParticle,
  motifSlotLabel,
} from './solio-motif-model.mjs';

export function mountSolioMotif({ doc = globalThis.document, api = null, onClose = () => {} } = {}) {
  const dialog = doc.createElement('dialog');
  const shell = doc.createElement('div');
  dialog.className = 'sm';
  shell.className = 'sm-shell';
  dialog.setAttribute('aria-label', '내 모티프');
  dialog.append(shell);

  let openFlag = false;
  let gen = 0;
  let reqSeq = 0; // GA3: load()와 callAct() 응답 순서 역전 차단용 단일 시퀀스!
  let remoteListSeq = 0; // P2-3: 조용한 원격 목록 재조회 전용 세대(진행 중인 load()를 무효로 만들지 않는다)
  let lastPassMode = null; // P1-1: 직전 그리기의 복구 암호 칸 모드(ev.mode)
  let lastPassComp = null; // FA2: 직전 그리기의 칸(compartment_id). 개인과 회사 칸을 오가면 복구 암호 입력을 비운다
  let back = null;
  let unsub = null;
  let watchers = [];
  let st = freshState();
  // 원격 MCP 발급 정보(시크릿 포함)는 화면 상태(st), 장면, DOM에 넣지 않고 이 변수에만 잠시 둔다.
  // 창을 닫거나 계정, 칸이 바뀌면 즉시 비운다.
  let remoteCred = null;

  function dropRemoteCred() {
    if (remoteCred) {
      remoteCred.clientSecret = null;
      remoteCred.clientId = null;
      remoteCred.mcpUrl = null;
    }
    remoteCred = null;
    if (st) st.remoteIssued = null;
  }

  const kit = createFeatureKit(shell, e => void act(e), doc);
  const { el, btn } = kit;

  function freshState() {
    return {
      tab: 'persona',
      domainId: 'work',
      guideDomain: 'work_finance',
      previewIntent: 'work_biz',
      previewSummary: '',
      previewResult: null,
      directText: '',
      pendingSwitchCategory: null,
      draftAxisValues: {}, // GA9: 비잠금 축 슬라이더 이동값 임시 보관(명시 '값 고정' 클릭 시에만 하드 잠금!)
      coreSlot: 'answer_length',
      coreValue: '',
      overlaySlot: 'industry',
      overlayValue: '',
      wipeConfirmOpen: false,
      rotateConfirmOpen: false, // F6: 로컬 AI가 연결된 상태에서 암호화 키 다시 발급 전 확인
      syncing: false,
      remoteDest: 'gemini_web',
      remoteIssued: null, // 시크릿이 없는 표시용 정보만(서버 주소, 클라이언트 ID, 시크릿 보유 여부)
      catalystBranch: {}, // 제안별로 고른 갈래(proposalId -> branchId)
      catalystEdits: {}, // 아직 반영하지 않은 초안 수정본(draftId -> text)
      snapshot: null,
      busy: false,
      fail: '',
      live: '',
    };
  }

  // GA4/CA1/CA2: 칸 전환 또는 스냅샷 갱신 직후 현재 선택된 guideDomain/overlaySlot/previewIntent를 허용 범위로 즉시 동기화!
  function syncSelectionsToSnapshot(snap) {
    if (!snap || !snap.ok) return;
    const isCompany = snap.compartment_id === 'company';
    const allowedGuides = MOTIF_GUIDE_DOMAINS.filter(g => !isCompany || g.companyAllowed);
    if (!allowedGuides.some(g => g.id === st.guideDomain)) {
      st.guideDomain = allowedGuides[0].id;
    }
    const curGd = allowedGuides.find(g => g.id === st.guideDomain) || allowedGuides[0];
    if (!curGd.slots.includes(st.overlaySlot)) {
      st.overlaySlot = curGd.slots[0];
    }
    const allowedIntents = Array.isArray(snap.allowed_intents) && snap.allowed_intents.length
      ? snap.allowed_intents
      : (isCompany ? ['work_biz', 'writing_shortform', 'study'] : ['work_biz', 'writing_shortform', 'study', 'routine_life', 'relation_philosophy']);
    if (!allowedIntents.includes(st.previewIntent)) {
      st.previewIntent = allowedIntents[0];
    }
    // A1/CA7, P2-2: 칸, 원격 가용 상태, 잠금 상태, 발급 tokenId 생존 여부는 모델의 단일 판정 함수로 본다
    if (remoteCred && !isMotifIssuedCredAlive(snap, remoteCred)) dropRemoteCred();
  }

  function unwatch() {
    for (const w of watchers) {
      try { w.disconnect(); } catch { /* ignore */ }
    }
    watchers = [];
  }

  function windowButtons() {
    unwatch();
    dialog.querySelector('.sm-win')?.remove();
    const from = [...doc.querySelectorAll('#portal-entry .portal-window-actions button[data-window]')]
      .filter(b => b.offsetWidth > 0 && !b.disabled);
    if (!from.length) return;
    const box = el('div', 'sm-win');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', '창 조절');
    const Watch = doc.defaultView?.MutationObserver || globalThis.MutationObserver;
    for (const b of from) {
      const copy = b.cloneNode(true);
      copy.addEventListener('click', () => b.click());
      box.append(copy);
      if (typeof Watch === 'function') {
        const sync = () => {
          const v = b.getAttribute('data-maximized');
          if (v == null) copy.removeAttribute('data-maximized');
          else if (copy.getAttribute('data-maximized') !== v) copy.setAttribute('data-maximized', v);
          const label = b.getAttribute('aria-label');
          if (label != null && copy.getAttribute('aria-label') !== label) copy.setAttribute('aria-label', label);
        };
        const w = new Watch(sync);
        w.observe(b, { attributes: true, attributeFilter: ['data-maximized', 'aria-label'] });
        watchers.push(w);
      }
    }
    dialog.append(box);
  }

  function mkInput(cls, placeholder, value, maxLength, onInput) {
    const inp = doc.createElement('input');
    inp.type = 'text';
    inp.className = cls;
    inp.placeholder = placeholder;
    inp.value = value || '';
    if (maxLength) inp.maxLength = maxLength;
    inp.addEventListener('input', () => onInput(inp.value));
    return inp;
  }

  function mkSelect(cls, options, current, onChange, ariaLabel = '') {
    const sel = doc.createElement('select');
    sel.className = cls;
    if (ariaLabel) sel.setAttribute('aria-label', ariaLabel);
    for (const [val, label] of options) {
      const opt = doc.createElement('option');
      opt.value = val;
      opt.textContent = label;
      if (val === current) opt.selected = true;
      sel.append(opt);
    }
    sel.addEventListener('change', () => onChange(sel.value));
    return sel;
  }

  function buildStatusBanners(sc) {
    const out = [];
    const snap = sc.snap;
    if (!snap) return out;

    if (snap.pending_wipe) {
      const bar = el('div', 'sm-banner warn');
      bar.append(
        el('p', 'sm-banner-t', '통째 삭제 유예가 진행 중입니다. 모든 기억 조회와 외부 AI 전달을 즉시 멈췄습니다.'),
        el('div', 'sm-row-acts'),
      );
      bar.lastChild.append(
        btn('삭제 취소', 'cancel-wipe', '', 'sm-ghost', sc.busy),
        btn('지금 바로 영구 삭제', 'finalize-wipe', '', 'sm-danger', sc.busy),
      );
      out.push(bar);
    }

    if (snap.pending_under_14_confirm) {
      const bar = el('div', 'sm-banner warn');
      bar.append(
        el('p', 'sm-banner-t', '만 14세 미만 본인이신지 확인이 필요합니다. 확인 전까지 새 기억 저장을 일시 중단했습니다.'),
        el('div', 'sm-row-acts'),
      );
      bar.lastChild.append(
        btn('일반 설명이었습니다', 'dismiss-under14', '', 'sm-ghost', sc.busy),
        btn('맞습니다, 저장 멈추고 격리하기', 'confirm-under14', '', 'sm-danger', sc.busy),
      );
      out.push(bar);
    }

    if (snap.storage_frozen_under_14 || snap.access_quarantined) {
      const bar = el('div', 'sm-banner warn');
      bar.append(el('p', 'sm-banner-t', '만 14세 미만 연령 보호로 기억 저장과 외부 AI 연결이 격리되어 있습니다.'));
      out.push(bar);
    }

    if (snap.can_cancel_switch && snap.pre_switch) {
      const bar = el('div', 'sm-banner');
      bar.append(
        el('p', 'sm-banner-t', `최근 ${motifCategoryLabel(snap.pre_switch.previous_category_id)}에서 성격을 전환했습니다. 7일 안에 직전 말투로 되돌릴 수 있습니다.`),
        btn('전환 취소', 'cancel-switch', '', 'sm-ghost', sc.busy),
      );
      out.push(bar);
    }

    if (snap.weekly_drift?.needed) {
      const bar = el('div', 'sm-banner');
      bar.append(
        el('p', 'sm-banner-t', snap.weekly_drift.summary),
        el('div', 'sm-row-acts'),
      );
      // GA10/CA11: 주간 변화 카드 3선택(딱 좋아요 / 원래대로 / 직접 조절) 완비
      bar.lastChild.append(
        btn('딱 좋아요', 'confirm-weekly', '', 'sm-pill-sm', sc.busy),
        btn('원래대로', 'rollback-weekly', '', 'sm-ghost', sc.busy),
        btn('직접 조절', 'jump-persona-tune', '', 'sm-link', sc.busy),
      );
      out.push(bar);
    }
    return out;
  }

  function buildPersonaTab(sc) {
    const frag = el('div', 'sm-body');
    const snap = sc.snap;

    // 1) 시작 성격 카테고리 선택
    const secCat = el('section', 'sm-sec');
    secCat.append(el('h2', 'sm-h2', '시작 성격 카테고리'));
    secCat.append(el('p', 'sm-note', '공통 필수 규칙은 누구에게나 그대로 적용되고, 고른 카테고리가 대화와 질문의 중심 톤을 잡습니다.'));
    const grid = el('div', 'sm-cat-grid');
    for (const c of sc.categories) {
      const item = btn('', 'pick-category', c.id, `sm-cat${c.active ? ' active' : ''}`, sc.busy || c.disabled);
      item.setAttribute('aria-pressed', String(c.active));
      item.append(el('strong', 'sm-cat-t', c.label), el('span', 'sm-cat-d', c.desc));
      if (c.disabled) item.append(el('span', 'sm-dim', '개인 칸 전용'));
      grid.append(item);
    }
    secCat.append(grid);

    if (sc.pendingSwitchCategory) {
      const swName = motifCategoryLabel(sc.pendingSwitchCategory);
      const sw = el('div', 'sm-switch-box');
      sw.append(
        el('p', 'sm-banner-t', `${swName}${motifRoParticle(swName)} 전환할 방식을 선택해 주세요. 1층 공통 필수와 다른 도메인 맞춤 설정은 모두 유지됩니다.`),
        el('div', 'sm-row-acts'),
      );
      sw.lastChild.append(
        btn('새 카테고리 성격으로 바꾸기', 'confirm-switch-a', sc.pendingSwitchCategory, 'sm-pill-sm', sc.busy),
        btn('학습된 말투 유지하고 질문만 바꾸기', 'confirm-switch-b', sc.pendingSwitchCategory, 'sm-ghost', sc.busy),
        btn('취소', 'cancel-switch-pick', '', 'sm-link', sc.busy),
      );
      secCat.append(sw);
    }

    // 직접 정하기 1문장 입력 (120자 상한)
    const directRow = el('div', 'sm-form-row');
    const directInput = mkInput(
      'sm-input',
      '직접 정하기 (예: 핵심만 짧고 직설적으로 짚어 주는 사업 참모 느낌, 120자 이내)',
      st.directText,
      120,
      v => { st.directText = v; },
    );
    directInput.setAttribute('aria-label', '직접 정하기 1문장 입력');
    directRow.append(directInput, btn('한 문장으로 설정', 'apply-direct', '', 'sm-ghost', sc.busy));
    secCat.append(directRow);
    frag.append(secCat);

    // 2) 7축 성격 조절 및 호칭 하드 스위치
    const secAxes = el('section', 'sm-sec');
    const headRow = el('div', 'sm-sec-head');
    headRow.append(el('h2', 'sm-h2', '도메인별 성격 좌표와 말투'));
    const honWrap = el('div', 'sm-row-acts');
    const isCasual = snap?.honorific === 'casual';
    const politeBtn = btn('높임말', 'honorific', 'polite', `sm-chip${!isCasual ? ' active' : ''}`, sc.busy);
    politeBtn.setAttribute('aria-pressed', String(!isCasual)); // A6/GA10
    const casualBtn = btn('반말 (직접 요청)', 'honorific', 'casual', `sm-chip${isCasual ? ' active' : ''}`, sc.busy);
    casualBtn.setAttribute('aria-pressed', String(isCasual)); // A6/GA10
    honWrap.append(el('span', 'sm-dim', '말투'), politeBtn, casualBtn);
    headRow.append(honWrap);
    secAxes.append(headRow);
    secAxes.append(kit.jelly('성격 도메인', MOTIF_DOMAINS.map(d => [d.label, d.id, null, sc.busy]), sc.domainId, 'domain'));

    const axisList = el('ul', 'sm-list');
    for (const ax of sc.axes) {
      const li = el('li', 'sm-axis-row');
      const left = el('div', 'sm-axis-info');
      left.append(
        el('span', 'sm-axis-name', ax.label),
        el('span', 'sm-dim', `${ax.low} / ${ax.high}${ax.locked ? ' (고정됨)' : ''}`),
      );
      const numEl = kit.num(`${ax.value}%`, 'sm-num');
      const slider = doc.createElement('input');
      slider.type = 'range';
      slider.min = '0';
      slider.max = '100';
      slider.value = String(ax.value);
      slider.className = 'sm-range';
      slider.disabled = sc.busy;
      // GA6/GA11: 도메인별 고유 초점 키로 도메인 전환 시 이전 도메인 슬라이더 값이 남지 않도록 격리!
      slider.dataset.fxF = `axis-${sc.domainId}-${ax.key}`;
      slider.setAttribute('aria-label', `${ax.label} 조절`);
      slider.addEventListener('input', () => {
        numEl.textContent = `${slider.value}%`;
      });
      slider.addEventListener('change', () => {
        const nextPct = Number(slider.value);
        // A1/CA1/GA5/GB12: 비잠금 축은 잠그지 않고(locked:false) 즉시 선호 저장, 잠금 축은 잠금 값 갱신!
        void act({ act: 'axis-set', arg: `${ax.key}:${nextPct / 100}:${ax.locked ? '1' : '0'}` });
      });

      const downBtn = btn('-', 'tone-down', ax.key, 'sm-mini', sc.busy);
      downBtn.setAttribute('aria-label', `${ax.label} 낮추기`);
      const upBtn = btn('+', 'tone-up', ax.key, 'sm-mini', sc.busy);
      upBtn.setAttribute('aria-label', `${ax.label} 높이기`);

      const right = el('div', 'sm-axis-ctrls');
      right.append(
        numEl,
        downBtn,
        upBtn,
        ax.locked
          ? btn('고정 해제', 'axis-unlock', `${ax.lockScope || sc.domainId}:${ax.key}`, 'sm-link', sc.busy)
          : btn('값 고정', 'axis-pin', `${ax.key}:${ax.value / 100}`, 'sm-link', sc.busy),
      );
      li.append(left, slider, right);
      axisList.append(li);
    }
    secAxes.append(axisList);
    frag.append(secAxes);

    // 3) 카테고리 중심 추천 질문 1문항(EVI)
    if (snap?.next_explore) {
      const q = snap.next_explore;
      const secExp = el('section', 'sm-sec');
      secExp.append(
        el('h2', 'sm-h2', '지금 카테고리로 알아보기'),
        el('p', 'sm-prompt', q.prompt),
      );
      const qActs = el('div', 'sm-row-acts');
      qActs.append(
        btn(q.optionA.label, 'explore', 'optionA', 'sm-ghost', sc.busy),
        btn(q.optionB.label, 'explore', 'optionB', 'sm-ghost', sc.busy),
        btn('다음에', 'explore', 'skip', 'sm-link', sc.busy),
        btn('이건 묻지 마세요', 'explore', 'block', 'sm-link', sc.busy),
      );
      secExp.append(qActs);
      frag.append(secExp);
    }

    return frag;
  }

  function buildGuideTab(sc) {
    const frag = el('div', 'sm-body');
    const snap = sc.snap;

    // 1) 1층 공통 필수
    const secCore = el('section', 'sm-sec');
    secCore.append(
      el('h2', 'sm-h2', '1층 공통 필수 기준'),
      el('p', 'sm-note', '어느 AI를 쓰든, 카테고리를 바꾸든 그대로 유지되는 핵심 기준입니다.'),
    );
    const coreForm = el('div', 'sm-form-row');
    const coreSel = mkSelect(
      'sm-select',
      MOTIF_CORE_FIELDS.map(f => [f.key, f.label]),
      st.coreSlot,
      v => { st.coreSlot = v; paint(); },
      '공통 기준 항목 선택',
    );
    const curField = MOTIF_CORE_FIELDS.find(f => f.key === st.coreSlot) || MOTIF_CORE_FIELDS[0];
    const coreInp = mkInput('sm-input', curField.placeholder, st.coreValue, 240, v => { st.coreValue = v; });
    coreInp.setAttribute('aria-label', '공통 필수 값 입력');
    coreForm.append(coreSel, coreInp, btn('저장', 'save-core', '', 'sm-ghost', sc.busy));
    secCore.append(coreForm);

    const coreList = el('ul', 'sm-list');
    const coreEntries = Object.values(snap?.universal_core || {});
    // A4: 금지선만 저장된 경우 모순되는 빈 상태 문구를 함께 표시하지 않는다
    if (!coreEntries.length && !(snap?.forbidden_count > 0)) {
      coreList.append(el('li', 'sm-row sm-dim', '아직 저장된 공통 기준이 없습니다. 위에서 바로 추가할 수 있습니다.'));
    } else {
      for (const entry of coreEntries) {
        const label = MOTIF_CORE_FIELDS.find(f => f.key === entry.slot_key)?.label || entry.slot_key;
        const li = el('li', 'sm-row');
        li.append(el('span', 'sm-key', label), el('span', 'sm-val', entry.value));
        if (entry.event_id) li.append(btn('삭제', 'delete-event', entry.event_id, 'sm-link', sc.busy));
        coreList.append(li);
      }
    }
    if (snap?.forbidden_count > 0) {
      const li = el('li', 'sm-row');
      li.append(el('span', 'sm-key', '금지선 (외부 비노출)'), el('span', 'sm-dim', `${snap.forbidden_count}건 보호 중, 외부 AI에는 원문을 보내지 않습니다.`));
      coreList.append(li);
    }
    secCore.append(coreList);

    if (sc.compartmentId === 'personal') {
      const syncRow = el('div', 'sm-toggle-row');
      syncRow.append(
        el('span', 'sm-note', '대표 본인 선택: 내 소통 선호 5종(답변 길이, 구조, 결론 배치, 단정성, 말투 높임)을 회사 칸에도 자동 연동합니다.'),
        btn(snap?.company_sync_enabled ? '회사 연동 켜짐' : '회사 연동 꺼짐', 'toggle-company-sync', '', `sm-chip${snap?.company_sync_enabled ? ' active' : ''}`, sc.busy),
      );
      secCore.append(syncRow);
    }
    frag.append(secCore);

    // 2) 2층 도메인 커스텀
    const secOv = el('section', 'sm-sec');
    secOv.append(
      el('h2', 'sm-h2', '2층 도메인별 맞춤 설정'),
      el('p', 'sm-note', '과업 도메인마다 최대 6개씩 공존하며, 카테고리를 바꿔도 사라지지 않습니다.'),
      kit.jelly('도메인 선택', sc.guideDomains.map(g => [g.label, g.id, null, sc.busy]), sc.activeGuideDomain, 'guide-domain'),
    );
    const activeGdObj = MOTIF_GUIDE_DOMAINS.find(g => g.id === sc.activeGuideDomain) || MOTIF_GUIDE_DOMAINS[0];
    if (!activeGdObj.slots.includes(st.overlaySlot)) st.overlaySlot = activeGdObj.slots[0];
    const ovForm = el('div', 'sm-form-row');
    const ovSel = mkSelect(
      'sm-select',
      activeGdObj.slots.map(s => [s, motifOverlaySlotLabel(s)]),
      st.overlaySlot,
      v => { st.overlaySlot = v; },
      '도메인 맞춤 항목 선택',
    );
    const ovInp = mkInput('sm-input', '맞춤 규칙이나 맥락을 입력하세요', st.overlayValue, 240, v => { st.overlayValue = v; });
    ovInp.setAttribute('aria-label', '2층 도메인 맞춤 내용 입력'); // A7/CA8
    ovForm.append(ovSel, ovInp, btn('추가', 'save-overlay', '', 'sm-ghost', sc.busy));
    secOv.append(ovForm);

    const ovList = el('ul', 'sm-list');
    if (!sc.overlayEntries.length) {
      ovList.append(el('li', 'sm-row sm-dim', '이 도메인에 저장된 맞춤 설정이 아직 없습니다.'));
    } else {
      for (const item of sc.overlayEntries) {
        const li = el('li', 'sm-row');
        li.append(
          el('span', 'sm-key', motifOverlaySlotLabel(item.slot_key)),
          el('span', 'sm-val', item.value),
          btn('삭제', 'delete-overlay', `${sc.activeGuideDomain}:${item.slot_key}`, 'sm-link', sc.busy),
        );
        ovList.append(li);
      }
    }
    secOv.append(ovList);
    frag.append(secOv);

    // 3) 외부 제안 검역소
    const secQ = el('section', 'sm-sec');
    secQ.append(el('h2', 'sm-h2', '외부 AI 제안 검역소'));
    const qList = el('ul', 'sm-list');
    const pendingQ = snap?.quarantine || [];
    if (!pendingQ.length) {
      qList.append(el('li', 'sm-row sm-dim', '승인을 기다리는 외부 AI 제안이 없습니다.'));
    } else {
      for (const item of pendingQ) {
        const li = el('li', 'sm-row');
        const info = el('div', 'sm-q-info');
        info.append(
          el('span', 'sm-badge-warn', '외부 제안'),
          el('span', 'sm-val', `${motifSlotLabel(item.slot_key)}: ${item.claim}`),
        );
        const acts = el('div', 'sm-row-acts');
        acts.append(
          btn('맞아요 (승인)', 'approve-q', item.id, 'sm-pill-sm', sc.busy),
          btn('거절', 'reject-q', item.id, 'sm-link', sc.busy),
        );
        li.append(info, acts);
        qList.append(li);
      }
    }
    secQ.append(qList);
    frag.append(secQ);

    // 4) 동의 · 차단 주제 · 기억 영수증 · 통째 삭제
    const secCtrl = el('section', 'sm-sec');
    secCtrl.append(el('h2', 'sm-h2', '동의와 기억 통제'));
    if (sc.compartmentId === 'personal') {
      const consentRow = el('div', 'sm-toggle-row');
      const adultOk = snap?.age_status === 'adult' && !snap?.minor_relocked;
      // CA9: 만 14세 미만 확인 대기 중에는 성인 본인 확인 버튼을 노출하지 않는다!
      const canSelfVerifyAdult = snap?.age_status === 'unknown' && !snap?.minor_relocked && !snap?.storage_frozen_under_14 && !snap?.pending_under_14_confirm;
      consentRow.append(
        el('span', 'sm-note', adultOk
          ? '성인 확인됨: 관계와 가치관 파생 기억 사용 여부를 선택할 수 있습니다.'
          : canSelfVerifyAdult
            ? '관계와 가치관 파생 기억을 사용하려면 먼저 성인(만 19세 이상) 본인 확인이 필요합니다.'
            : '미성년 보호 잠금 상태라 관계와 가치관 파생 기억이 잠겨 있습니다.'),
        canSelfVerifyAdult
          ? btn('성인 본인 확인', 'verify-adult', '', 'sm-ghost', sc.busy)
          : btn(
            snap?.sensitive_derived_consent ? '관계와 가치관 기억 켜짐' : '관계와 가치관 기억 꺼짐',
            'toggle-sensitive-consent',
            '',
            `sm-chip${snap?.sensitive_derived_consent ? ' active' : ''}`,
            sc.busy || !adultOk,
          ),
      );
      secCtrl.append(consentRow);
    }

    if (snap?.blocked_topics?.length) {
      const bList = el('ul', 'sm-list');
      for (const bt of snap.blocked_topics) {
        const readableTopic = String(bt.topic_path || '').split('>').pop() || bt.topic_path;
        const li = el('li', 'sm-row');
        li.append(el('span', 'sm-val', `먼저 꺼내지 않는 주제: ${readableTopic}`), btn('차단 해제', 'unblock-topic', bt.topic_path, 'sm-link', sc.busy));
        bList.append(li);
      }
      secCtrl.append(bList);
    }

    // GA5: 최근 기억 영수증 목록과 사건별 개별 삭제 버튼 제공!
    if (snap?.recent_receipts?.length) {
      const recWrap = el('div', 'sm-receipts');
      recWrap.append(el('h3', 'sm-h2', '최근 기억 영수증'));
      const rList = el('ul', 'sm-list');
      for (const rec of snap.recent_receipts) {
        const li = el('li', 'sm-row');
        li.append(
          el('span', 'sm-val', rec.label),
          btn('삭제', 'delete-event', rec.event_id, 'sm-link', sc.busy),
        );
        rList.append(li);
      }
      recWrap.append(rList);
      secCtrl.append(recWrap);
    }

    const wipeBox = el('div', 'sm-wipe-box');
    if (sc.wipeConfirmOpen) {
      // GA7: 확인 즉시 토큰 폐기 및 취소 후 재연결 필요 사실 정직 안내!
      wipeBox.append(
        el('p', 'sm-note block', `정말 ${sc.compartmentLabel}을 통째 삭제하시겠습니까? 확인 즉시 외부 AI 연결 열쇠가 폐기되어 취소하더라도 AI를 다시 연결해야 하며, 30초 유예 후 모든 기억과 성격 좌표가 영구 삭제됩니다.`),
        el('div', 'sm-row-acts'),
      );
      wipeBox.lastChild.append(
        btn('확인하고 통째 삭제 시작', 'confirm-wipe', '', 'sm-danger', sc.busy),
        btn('취소', 'close-wipe-confirm', '', 'sm-ghost', sc.busy),
      );
    } else {
      wipeBox.append(
        el('p', 'sm-dim', '통째 삭제를 확인하면 즉시 연결 열쇠가 폐기되고, 30초 유예 뒤 본문과 성격 좌표가 영구 삭제됩니다.'),
        btn(`${sc.compartmentLabel} 통째 삭제`, 'open-wipe-confirm', '', 'sm-danger', sc.busy || !!snap?.pending_wipe),
      );
    }
    secCtrl.append(wipeBox);
    frag.append(secCtrl);

    return frag;
  }

  function buildConnectTab(sc) {
    const frag = el('div', 'sm-body');
    const snap = sc.snap;
    const canDestConsent = sc.compartmentId === 'personal' && snap?.age_status === 'adult' && !snap?.minor_relocked && snap?.sensitive_derived_consent === true;

    // 1) 원클릭 AI 연결 목록 (CA4/CA5/A8/GA4/GA13: 영문 약어 제거, 열쇠 용어 통일, 평문 저장·0600 권한 고지, 관계와 가치관 명시!)
    const secMcp = el('section', 'sm-sec');
    secMcp.append(
      el('h2', 'sm-h2', '원클릭 AI 연결'),
      el('p', 'sm-note', '버튼 한 번으로 이 PC의 AI 도구에 내 모티프를 연결합니다. 연결 시 각 호스트 설정 파일에 연결 열쇠가 평문으로 저장되며 본인 전용 읽기 권한(0600)으로 보호하고 언제든 해제하거나 재발급할 수 있습니다.'),
    );
    const hostList = el('ul', 'sm-list');
    for (const h of sc.hosts) {
      const li = el('li', 'sm-host-row');
      const info = el('div', 'sm-host-info');
      info.append(
        el('strong', 'sm-host-name', h.label),
        el('span', 'sm-dim', `${h.fileLabel} (${h.statusLabel})`),
      );
      const acts = el('div', 'sm-row-acts');
      const isOk = h.status === 'connected' || h.status === 'delivered';
      if (isOk) {
        const rotBtn = btn('열쇠 재발급', 'rotate-mcp', h.id, 'sm-ghost', sc.busy);
        rotBtn.setAttribute('aria-label', `${h.label} 연결 열쇠 재발급`);
        const unbBtn = btn('연결 해제', 'unbind-mcp', h.id, 'sm-link', sc.busy);
        unbBtn.setAttribute('aria-label', `${h.label} 연결 해제`);
        acts.append(rotBtn, unbBtn);
      } else {
        // P1-2: 앱 업데이트로 동봉 런타임 핀이 바뀐 needs_rebind도 '다시 연결'로 안내한다
        const rebind = h.status === 'reconnect_required' || h.status === 'needs_rebind';
        const bBtn = btn(rebind ? '다시 연결' : '원클릭 연결', 'bind-mcp', h.id, 'sm-ghost', sc.busy);
        bBtn.setAttribute('aria-label', `${h.label} ${rebind ? '다시 연결' : '원클릭 연결'}`);
        acts.append(bBtn);
        if (h.bound) {
          const rmBtn = btn('설정 제거', 'unbind-mcp', h.id, 'sm-link', sc.busy);
          rmBtn.setAttribute('aria-label', `${h.label} 설정 제거`);
          acts.append(rmBtn);
        }
      }
      if (canDestConsent) {
        const destOn = snap?.destination_sensitive_consents?.[h.id]?.consented === true;
        // GA4/GA6: 관계와 가치관 파생 항목 모두 지속 허용됨을 정직 표기!
        const dcBtn = btn(destOn ? '관계와 가치관 전달 허용됨' : '관계와 가치관 전달 허용', 'toggle-dest-consent', h.id, `sm-chip${destOn ? ' active' : ''}`, sc.busy);
        dcBtn.setAttribute('aria-pressed', String(destOn));
        dcBtn.setAttribute('aria-label', `${h.label} 관계와 가치관 전달 허용`);
        acts.append(dcBtn);
      }
      li.append(info, acts);
      hostList.append(li);
    }
    secMcp.append(hostList);
    if (sc.runtimeLabel) secMcp.append(el('p', 'sm-dim sm-runtime', sc.runtimeLabel));
    frag.append(secMcp);

    const secSync = buildSyncSection(sc);
    if (secSync) frag.append(secSync);
    const secRemote = buildRemoteSection(sc);
    if (secRemote) frag.append(secRemote);

    // 2) 실시간 패킷 미리보기와 브리프 카드 복사(3길 폴백)
    const secPreview = el('section', 'sm-sec');
    secPreview.append(
      el('h2', 'sm-h2', '실시간 패킷 미리보기와 브리프 카드 복사'),
      // GA7: 카드 복사 기준 미리보기임과 외부 AI별 민감 기억 권한 차이를 솔직하게 안내!
      el('p', 'sm-note', '브리프 카드 복사 기준(0~600토큰)으로 전달 요약과 고위험 차단 결과를 미리 확인합니다. 연결된 외부 AI의 관계와 가치관 허용 여부는 위 목록 설정을 따릅니다.'),
      kit.jelly(
        '영역 선택',
        sc.allowedIntents.map(id => [MOTIF_INTENT_LABELS[id] || id, id, null, sc.busy]),
        sc.previewIntent,
        'preview-intent',
      ),
    );

    if (canDestConsent && sc.previewIntent === 'relation_philosophy') {
      const cardConsentOn = snap?.destination_sensitive_consents?.card_copy?.consented === true;
      const cRow = el('div', 'sm-toggle-row');
      const cardConsentBtn = btn(cardConsentOn ? '카드 복사 허용됨' : '카드 복사 허용', 'toggle-dest-consent', 'card_copy', `sm-chip${cardConsentOn ? ' active' : ''}`, sc.busy);
      cardConsentBtn.setAttribute('aria-pressed', String(cardConsentOn));
      cRow.append(
        el('span', 'sm-dim', '브리프 카드 미리보기와 복사에 관계와 가치관 파생 항목을 포함하려면 동의가 필요합니다. 해제 전까지 유지됩니다.'),
        cardConsentBtn,
      );
      secPreview.append(cRow);
    }
    if (snap?.card_copied_at) {
      secPreview.append(el('p', 'sm-dim', '최근 이 칸에서 브리프 카드를 복사했습니다.'));
    }

    const pForm = el('div', 'sm-form-row');
    const pInp = mkInput('sm-input', '테스트할 과업 한 줄 (예: 고객 견적서 초안 작성)', st.previewSummary, 600, v => { st.previewSummary = v; });
    pInp.setAttribute('aria-label', '미리보기 과업 문장 입력'); // A7/CA8
    pForm.append(pInp, btn('미리보기', 'run-preview', '', 'sm-ghost', sc.busy));
    secPreview.append(pForm);

    if (sc.previewResult) {
      const b = sc.previewResult.brief;
      const metaLine = b?.blocked_high_risk
        ? '고위험 차단: 안전 안내만 반환됩니다.'
        : b?.blocked_consent
          ? '동의 필요: 성인과 목적지별 1회 동의가 필요합니다.'
          : `판 번호 v${b?.memory_version ?? 0}, ${b?.total_tokens ?? 0}토큰${b?.caution_mode ? ', 컨디션 배려 모드 활성' : ''}`;
      secPreview.append(
        el('p', b?.blocked_high_risk || b?.blocked_consent ? 'sm-note block' : 'sm-note', metaLine),
        el('pre', 'sm-pre', sc.previewResult.card_text || ''),
      );
    }
    frag.append(secPreview);

    return frag;
  }

  // ── 3단계: 제안과 초안 탭(설계서 2-3절, 5-1절) ──
  const SVG_NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs = {}) {
    const n = typeof doc.createElementNS === 'function' ? doc.createElementNS(SVG_NS, tag) : doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    return n;
  }
  const clipText = (text, max) => {
    const chars = [...String(text || '')];
    return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : chars.join('');
  };

  // CA4: 좁은 폭(< 520px)에서는 세로 배치 마인드맵 viewBox로 전환해 14px 가독 글자를 지킨다
  const narrowMql = typeof doc.defaultView?.matchMedia === 'function' ? doc.defaultView.matchMedia('(max-width: 520px)') : null;
  const isNarrowMap = () => (narrowMql ? Boolean(narrowMql.matches) : (Number(doc.defaultView?.innerWidth) > 0 && Number(doc.defaultView.innerWidth) < 520));
  const onNarrowChange = () => { if (openFlag && st.tab === 'catalyst') paint(); };
  if (narrowMql && typeof narrowMql.addEventListener === 'function') narrowMql.addEventListener('change', onNarrowChange);

  // 중심 제안 노드 1개와 3갈래 노드를 1px 헤어라인 곡선으로 잇는다. viewBox 기준으로 줄어들어 가로 넘침이 없다
  function buildCatalystMap(p) {
    const rows = p.branches.length ? p.branches : [];
    if (isNarrowMap()) {
      const W = 340;
      const H = 96 + Math.max(1, rows.length) * 60 + 8;
      const svg = svgEl('svg', {
        class: 'sm-cat-map sm-cat-map-narrow',
        viewBox: `0 0 ${W} ${H}`,
        preserveAspectRatio: 'xMidYMid meet',
        role: 'img',
        'aria-label': `${p.title} 3갈래 계획`,
        focusable: 'false',
      });
      const cx = 12;
      const cy = 10;
      const cw = 316;
      const ch = 52;
      const bx = 28;
      const bw = 300;
      const bh = 48;
      rows.forEach((b, i) => {
        const y = 96 + i * 60 + bh / 2;
        svg.append(svgEl('path', {
          class: `sm-cat-edge${b.selected ? ' on' : ''}`,
          d: `M20 ${cy + ch} C20 ${y} 20 ${y} ${bx} ${y}`,
          fill: 'none',
          'vector-effect': 'non-scaling-stroke',
        }));
      });
      const center = svgEl('g', { class: 'sm-cat-node center' });
      center.append(svgEl('rect', { x: cx, y: cy, width: cw, height: ch, rx: 12, 'vector-effect': 'non-scaling-stroke' }));
      const ct = svgEl('text', { x: cx + cw / 2, y: cy + ch / 2 + 5, 'text-anchor': 'middle' });
      ct.textContent = clipText(p.title, 20);
      center.append(ct);
      svg.append(center);
      rows.forEach((b, i) => {
        const y = 96 + i * 60 + bh / 2;
        const g = svgEl('g', { class: `sm-cat-node${b.selected ? ' on' : ''}` });
        g.append(svgEl('rect', { x: bx, y: y - bh / 2, width: bw, height: bh, rx: 10, 'vector-effect': 'non-scaling-stroke' }));
        const t = svgEl('text', { x: bx + 14, y: y + 5 });
        t.textContent = `${i + 1}. ${clipText(b.label, 18)}`;
        g.append(t);
        svg.append(g);
      });
      return svg;
    }
    const W = 640;
    const H = 204;
    const svg = svgEl('svg', {
      class: 'sm-cat-map',
      viewBox: `0 0 ${W} ${H}`,
      preserveAspectRatio: 'xMidYMid meet',
      role: 'img',
      'aria-label': `${p.title} 3갈래 계획`,
      focusable: 'false',
    });
    const cx = 16;
    const cw = 212;
    const ch = 60;
    const cy = H / 2 - ch / 2;
    const bx = 392;
    const bw = 232;
    const bh = 48;
    const ys = rows.map((_, i) => (rows.length === 1 ? H / 2 : 30 + i * ((H - 60) / Math.max(1, rows.length - 1))));
    rows.forEach((b, i) => {
      const y = ys[i];
      svg.append(svgEl('path', {
        class: `sm-cat-edge${b.selected ? ' on' : ''}`,
        d: `M${cx + cw} ${H / 2} C${(cx + cw + bx) / 2} ${H / 2} ${(cx + cw + bx) / 2} ${y} ${bx} ${y}`,
        fill: 'none',
        'vector-effect': 'non-scaling-stroke',
      }));
    });
    const center = svgEl('g', { class: 'sm-cat-node center' });
    center.append(
      svgEl('rect', { x: cx, y: cy, width: cw, height: ch, rx: 12, 'vector-effect': 'non-scaling-stroke' }),
    );
    const ct = svgEl('text', { x: cx + cw / 2, y: H / 2 + 5, 'text-anchor': 'middle' });
    ct.textContent = clipText(p.title, 15);
    center.append(ct);
    svg.append(center);
    rows.forEach((b, i) => {
      const y = ys[i];
      const g = svgEl('g', { class: `sm-cat-node${b.selected ? ' on' : ''}` });
      g.append(svgEl('rect', { x: bx, y: y - bh / 2, width: bw, height: bh, rx: 10, 'vector-effect': 'non-scaling-stroke' }));
      const t = svgEl('text', { x: bx + 16, y: y + 5 });
      t.textContent = `${i + 1}. ${clipText(b.label, 13)}`;
      g.append(t);
      svg.append(g);
    });
    return svg;
  }

  function buildCatalystDraft(p, cv, sc) {
    const d = p.draft;
    const box = el('div', 'sm-cat-draft');
    box.append(el('h3', 'sm-h3', cv.labels.draftHeading), el('p', 'sm-dim', d.title));
    const ta = doc.createElement('textarea');
    ta.className = 'sm-draft';
    ta.value = d.text;
    // A1 · CA3: UTF-16 단위 maxLength는 이모지 4,000자를 자르므로 설정하지 않고 코드 포인트 기준으로만 검증한다
    ta.rows = 10;
    ta.spellcheck = false;
    ta.setAttribute('aria-label', `${cv.labels.draftHeading} 편집`);
    ta.dataset.fxF = `catalyst-draft-${d.draftId}`;
    const count = el('span', `sm-dim sm-draft-count${d.tooLong ? ' block' : ''}`, d.countLine);
    ta.addEventListener('input', () => {
      // 입력 중에는 다시 그리지 않는다(커서 보존). 수정본과 글자 수만 바로 맞춘다
      st.catalystEdits = { ...st.catalystEdits, [d.draftId]: ta.value };
      const n = [...ta.value].length;
      count.textContent = `${n.toLocaleString('en-US')} / 4,000자`;
      count.className = `sm-dim sm-draft-count${n > MOTIF_CATALYST_DRAFT_MAX ? ' block' : ''}`;
    });
    const foot = el('div', 'sm-draft-foot');
    foot.append(count);
    if (d.editCount > 0) foot.append(el('span', 'sm-dim', `수정 ${d.editCount}회 반영`));
    const acts = el('div', 'sm-row-acts');
    acts.append(
      btn(cv.labels.saveEdit, 'catalyst-save', d.draftId, 'sm-ghost', !d.canSave),
      btn(cv.labels.copyDraft, 'catalyst-copy', d.draftId, 'sm-ghost', !d.canCopy),
      btn(cv.labels.markUsed, 'catalyst-used', d.draftId, 'sm-ghost', !d.canMarkUsed),
    );
    box.append(ta, foot, acts, el('p', 'sm-cat-notice', cv.humanNotice));
    return box;
  }

  function buildCatalystTab(sc) {
    const frag = el('div', 'sm-body');
    const cv = sc.catalystView || buildCatalystScene(sc.snap, st);
    const head = el('section', 'sm-sec');
    const headRow = el('div', 'sm-sec-head');
    headRow.append(el('h2', 'sm-h2', cv.heading), btn(cv.refreshLabel, 'catalyst-refresh', '', 'sm-pill-sm', !cv.canRefresh));
    head.append(headRow, el('p', 'sm-note', cv.note));
    if (cv.bannerText) {
      const bar = el('div', `sm-banner${cv.bannerWarn ? ' warn' : ''}`);
      bar.dataset.catBanner = cv.bannerKey;
      bar.append(el('p', 'sm-banner-t', cv.bannerText));
      head.append(bar);
    }
    frag.append(head);

    for (const p of cv.proposals) {
      const sec = el('section', 'sm-sec sm-cat-card');
      sec.dataset.proposalId = p.proposalId;
      sec.append(el('h2', 'sm-h2', p.title));
      const facts = el('dl', 'sm-cat-facts');
      const fact = (k, v) => { if (!v) return; facts.append(el('dt', 'sm-key', k), el('dd', 'sm-val', v)); };
      fact(cv.labels.reason, p.reasonLine);
      fact(cv.labels.meta, p.metaLine);
      fact(cv.labels.done, p.doneCriteria);
      sec.append(facts, el('p', 'sm-note', cv.mapPrompt), buildCatalystMap(p));

      const pick = el('div', 'sm-cat-branches');
      pick.setAttribute('role', 'group');
      pick.setAttribute('aria-label', `${p.title} 갈래 선택`);
      p.branches.forEach((b, i) => {
        const bb = btn(`${i + 1}. ${b.label}`, 'catalyst-branch', `${p.proposalId}|${b.branchId}`, `sm-chip sm-wrap${b.selected ? ' active' : ''}`, sc.busy);
        bb.setAttribute('aria-pressed', String(b.selected));
        pick.append(bb);
      });
      sec.append(pick);
      const chosen = p.branches.find(b => b.selected);
      if (chosen) {
        const detail = el('div', 'sm-cat-branch');
        detail.append(el('p', 'sm-prompt', chosen.summary));
        if (chosen.steps.length) {
          const ol = el('ol', 'sm-cat-steps');
          for (const step of chosen.steps) ol.append(el('li', '', step));
          detail.append(ol);
        }
        sec.append(detail);
      }
      const acts = el('div', 'sm-row-acts');
      acts.append(
        btn(cv.labels.accept, 'catalyst-accept', p.proposalId, 'sm-ghost', !p.canAccept),
        btn(cv.labels.dismiss, 'catalyst-dismiss', p.proposalId, 'sm-link', !p.canDismiss),
      );
      sec.append(acts);
      if (p.draft) sec.append(buildCatalystDraft(p, cv, sc));
      frag.append(sec);
    }
    return frag;
  }

  function findCatalystDraft(draftId) {
    const cv = buildCatalystScene(st.snapshot, st);
    for (const p of cv.proposals) if (p.draft && p.draft.draftId === draftId) return { proposal: p, draft: p.draft };
    return null;
  }

  // 수정본이 있으면 반영한다. 성공 또는 바꿀 것이 없으면 true
  async function saveCatalystDraft(draftId, { note = true } = {}) {
    const hit = findCatalystDraft(draftId);
    if (!hit) { st.live = MOTIF_CODE_TEXT.PROPOSAL_NOT_FOUND; paint(); return false; }
    const text = hit.draft.text;
    if (!hit.draft.dirty) {
      if (note) { st.live = '바뀐 내용이 없습니다.'; paint(); }
      return true;
    }
    // A1 · CA3: 코드 포인트 기준으로만 4,000자 상한을 검사한다(이모지 포함 4,000자 정상 통과)
    if ([...text].length > MOTIF_CATALYST_DRAFT_MAX) {
      st.live = MOTIF_CODE_TEXT.DRAFT_TOO_LONG;
      paint();
      return false;
    }
    const r = await callAct('editCatalystDraft', { proposalId: hit.proposal.proposalId, draftId, editedText: text }, {
      successNote: note ? '수정 내용을 반영했습니다.' : '',
      say: motifCatalystSay,
    });
    if (r?.ok) {
      // A3 · CA2: 요청 도중 사용자가 추가로 입력한 내용이 있으면 덮어 지우지 않고 보존한다
      if (st.catalystEdits[draftId] === text) {
        const { [draftId]: _done, ...rest } = st.catalystEdits;
        st.catalystEdits = rest;
      }
      paint();
      return true;
    }
    return false;
  }

  async function copyCatalystDraft(draftId) {
    const hit = findCatalystDraft(draftId);
    if (!hit) return;
    const g = gen;
    const clip = doc.defaultView?.navigator?.clipboard;
    const writeText = clip?.writeText;
    if (typeof writeText !== 'function') {
      st.live = '이 환경에서는 자동 복사가 지원되지 않습니다. 초안 칸에서 직접 복사해 주세요.';
      paint();
      return;
    }
    let ok = false;
    try { await writeText.call(clip, hit.draft.text); ok = true; } catch { ok = false; }
    if (g !== gen || !openFlag) return;
    st.live = ok ? MOTIF_PHASE3_TEXT.catalystCopied : '복사하지 못했습니다. 다시 눌러 주세요.';
    paint();
  }

  function buildSyncSection(sc) {
    const sv = sc.syncView;
    const ev = sc.encryptionView;
    if (!sv && !ev) return null;
    const sec = el('section', 'sm-sec sm-sync');
    sec.append(
      el('h2', 'sm-h2', sv?.heading || '서버 동기화와 암호화'),
      el('p', 'sm-note', sv?.note || '다른 기기에서도 같은 모티프를 이어 쓰고, 이 기기의 기억을 안전하게 잠급니다.'),
    );
    if (sv) {
      const row = el('div', 'sm-toggle-row');
      const toggle = btn(sv.toggleLabel, 'sync-toggle', '', `sm-chip${sv.enabled ? ' active' : ''}`, sc.busy || !sv.canToggle);
      toggle.setAttribute('role', 'switch');
      toggle.setAttribute('aria-checked', String(sv.enabled));
      const status = el('span', `sm-sync-status${sv.state === 'error' ? ' block' : ''}`, sv.statusText);
      status.dataset.syncState = sv.state;
      status.setAttribute('role', 'status');
      const acts = el('div', 'sm-row-acts');
      acts.append(toggle, btn(sv.nowLabel, 'sync-now', '', 'sm-ghost', sc.busy || !sv.canSyncNow));
      row.append(status, acts);
      sec.append(row);
      if (sv.errorText) sec.append(el('p', 'sm-note block', sv.errorText));
    }
    if (ev) {
      const encRow = el('div', 'sm-toggle-row');
      const encInfo = el('div', 'sm-enc-info');
      for (const line of ev.lines) {
        const p = el('span', 'sm-enc-line', line);
        encInfo.append(p);
      }
      encInfo.dataset.encStatus = ev.status;
      const rotateAsk = sc.rotateConfirmOpen && sc.connectedCount > 0;
      encRow.append(encInfo, btn(ev.rotateLabel, 'rotate-enc-key', '', 'sm-ghost', sc.busy || !ev.canRotate || rotateAsk));
      sec.append(encRow);
      if (rotateAsk) {
        const box = el('div', 'sm-switch-box sm-rotate-confirm');
        box.setAttribute('role', 'group');
        box.append(
          el('p', 'sm-banner-t', `암호화 키를 다시 발급하면 연결된 로컬 AI ${sc.connectedCount}곳을 다시 연결해야 합니다.`),
          el('div', 'sm-row-acts'),
        );
        box.lastChild.append(
          btn('확인하고 다시 발급', 'confirm-rotate-enc-key', '', 'sm-pill-sm', sc.busy || !ev.canRotate),
          btn('취소', 'close-rotate-confirm', '', 'sm-ghost', sc.busy),
        );
        sec.append(box);
      }

      const e2eRow = el('div', 'sm-form-row sm-e2e');
      if (ev.showPassInput) {
        // 복구 암호는 화면 상태와 장면에 저장하지 않고, 누른 순간 입력 칸에서 읽어 보낸 뒤 바로 비운다
        const mkPass = (cls, ph) => {
          const inp = doc.createElement('input');
          inp.type = 'password';
          inp.className = cls;
          inp.placeholder = ph;
          inp.autocomplete = 'off';
          inp.setAttribute('autocomplete', 'off');
          inp.spellcheck = false;
          // 길이 판정은 NFC 정규화 뒤 코드 포인트 512자로 한다. 입력 칸 제한(UTF-16 단위)은 넉넉히 두어 조용히 잘리지 않게 한다
          inp.maxLength = 2048;
          inp.setAttribute('aria-label', ph);
          inp.disabled = sc.busy || !ev.canAct;
          return inp;
        };
        e2eRow.append(mkPass('sm-input sm-pass sm-pass-main', ev.passPlaceholder));
        if (ev.mode === 'enable') {
          e2eRow.append(mkPass('sm-input sm-pass sm-pass-confirm', '복구 암호를 한 번 더 입력해 주세요'));
        }
      }
      e2eRow.append(btn(ev.actionLabel, ev.actionKey, '', ev.mode === 'disable' ? 'sm-link' : 'sm-ghost', sc.busy || !ev.canAct));
      sec.append(e2eRow);
      if (ev.notice) sec.append(el('p', 'sm-dim', ev.notice));
    }
    return sec;
  }

  function buildRemoteSection(sc) {
    const rv = sc.remoteMcpView;
    if (!rv) return null;
    const sec = el('section', 'sm-sec sm-remote');
    sec.append(el('h2', 'sm-h2', rv.heading), el('p', 'sm-note', rv.note));
    sec.append(kit.jelly('원격 목적지', rv.destinations.map(d => [d.label, d.id, null, sc.busy || !rv.available]), rv.selectedDest, 'remote-dest'));
    const issueRow = el('div', 'sm-row-acts');
    issueRow.append(btn(rv.labels.issue, 'remote-issue', rv.selectedDest, 'sm-ghost', sc.busy || !rv.canIssue));
    sec.append(issueRow);
    if (rv.blockedText) sec.append(el('p', 'sm-note block', rv.blockedText));
    if (rv.limitText) sec.append(el('p', 'sm-note sm-remote-limit', rv.limitText));

    if (rv.issued) {
      const cred = el('ul', 'sm-list sm-cred');
      cred.setAttribute('aria-label', rv.issued.label);
      const urlRow = el('li', 'sm-row');
      urlRow.append(el('span', 'sm-val sm-cred-val', rv.issued.mcpUrl), btn(rv.labels.copyUrl, 'remote-copy', 'url', 'sm-ghost', sc.busy || !rv.issued.mcpUrl));
      const idRow = el('li', 'sm-row');
      idRow.append(el('span', 'sm-val sm-cred-val', rv.issued.clientId), btn(rv.labels.copyId, 'remote-copy', 'id', 'sm-ghost', sc.busy || !rv.issued.clientId));
      const secretRow = el('li', 'sm-row');
      secretRow.append(el('span', 'sm-dim sm-secret-note', '시크릿 (지금 복사해 두세요. 창을 닫거나 칸을 바꾸면 지워집니다)'), btn(rv.labels.copySecret, 'remote-copy', 'secret', 'sm-pill-sm', sc.busy || !rv.issued.hasSecret));
      cred.append(urlRow, idRow, secretRow);
      sec.append(cred);
    }

    if (rv.items.length) {
      const list = el('ul', 'sm-list sm-remote-list');
      for (const it of rv.items) {
        const li = el('li', 'sm-host-row');
        const info = el('div', 'sm-host-info');
        info.append(el('strong', 'sm-host-name', it.label));
        if (it.clientId) info.append(el('span', 'sm-dim sm-cred-val', it.clientId));
        const acts = el('div', 'sm-row-acts');
        // F5: 로컬 목록과 같이, 고를 수 있을 때만(개인 칸 + 성인 + 민감 동의) 목적지별 동의 칩을 보인다
        if (it.consentEnabled) {
          const consent = btn(it.consented ? '이 원격 AI에 관계와 가치관 전달 허용됨' : rv.consentLabel, 'toggle-dest-consent', it.destinationKey || '', `sm-chip sm-wrap${it.consented ? ' active' : ''}`, sc.busy);
          consent.setAttribute('aria-pressed', String(it.consented));
          consent.setAttribute('aria-label', `${it.label} ${rv.consentLabel}`);
          acts.append(consent);
        }
        const off = btn(rv.labels.revoke, 'remote-revoke', it.tokenId, 'sm-link', sc.busy);
        off.setAttribute('aria-label', `${it.label} ${rv.labels.revoke}`);
        acts.append(off);
        li.append(info, acts);
        list.append(li);
      }
      sec.append(list);
    }
    return sec;
  }

  async function copyRemote(kind) {
    const cred = remoteCred;
    if (!cred) return;
    const value = kind === 'secret' ? cred.clientSecret : kind === 'id' ? cred.clientId : cred.mcpUrl;
    if (typeof value !== 'string' || !value) return;
    const g = gen;
    const clip = doc.defaultView?.navigator?.clipboard;
    const writeText = clip?.writeText;
    if (typeof writeText !== 'function') {
      st.live = '이 환경에서는 자동 복사가 지원되지 않습니다.';
      paint();
      return;
    }
    let ok = false;
    try { await writeText.call(clip, value); ok = true; } catch { ok = false; }
    if (g !== gen || !openFlag) return;
    st.live = ok
      ? (kind === 'secret' ? '시크릿을 복사했습니다.' : kind === 'id' ? '클라이언트 ID를 복사했습니다.' : '서버 주소를 복사했습니다.')
      : '복사하지 못했습니다. 다시 눌러 주세요.';
    paint();
  }

  function takePassphrases() {
    const inp = dialog.querySelector('.sm-pass-main') || dialog.querySelector('.sm-pass');
    const cfm = dialog.querySelector('.sm-pass-confirm');
    const value = inp ? String(inp.value || '') : '';
    const confirm = cfm ? String(cfm.value || '') : null;
    if (inp) inp.value = '';
    if (cfm) cfm.value = '';
    return { value, confirm };
  }

  function build(sc) {
    const header = el('div', 'sm-head');
    const headLeft = el('div', 'sm-head-left');
    headLeft.append(kit.say([sc.title, sc.subtitle]));
    const compBar = kit.jelly(
      '저장 칸',
      [['개인', 'personal', null, sc.busy], ['회사', 'company', null, sc.busy]],
      sc.compartmentId,
      'compartment',
    );
    header.append(headLeft, compBar);

    const tabBar = kit.jelly(
      '모티프 메뉴',
      MOTIF_TABS.map(t => [t.label, t.key, null, sc.busy]),
      sc.tab,
      'tab',
    );

    const acts = el('div', 'sm-acts');
    acts.append(kit.liveSpot());
    if (sc.tab === 'connect') {
      acts.append(btn('브리프 카드 복사', 'copy-card', '', 'sm-pill', sc.busy || !sc.snap));
    }
    acts.append(btn('닫기', 'close', '', 'sm-ghost', sc.busy));

    if (sc.loading) {
      return [header, el('p', 'sm-note', '내 모티프 정보를 불러오는 중입니다.'), acts];
    }
    if (sc.fail) {
      return [header, el('p', 'sm-note block', sc.fail), btn('다시 불러오기', 'reload', '', 'sm-ghost'), acts];
    }

    const banners = buildStatusBanners(sc);
    const body = sc.tab === 'guide'
      ? buildGuideTab(sc)
      : sc.tab === 'connect'
        ? buildConnectTab(sc)
        : sc.tab === 'catalyst'
          ? buildCatalystTab(sc)
          : buildPersonaTab(sc);

    return [header, tabBar, ...banners, body, acts];
  }

  // 복구 암호 칸은 장면 필드(data-fx-f)에 넣지 않으므로, 다시 그릴 때 값과 초점을 이 자리에서만 옮겨 심는다.
  // P1-1(CA6, F7): 초점이 아니라 "두 칸 중 하나라도 값이 있고 ev.mode가 직전과 같을 때" 값을 지킨다.
  // 두 칸을 채우고 확인 단추로 초점을 옮긴 사이 변경 알림이 와도 지워지지 않고, 모드가 바뀌거나 제출로 비우면 정상 소거된다.
  // 화면 상태(st)와 장면에는 여전히 남기지 않는다.
  const PASS_SELECTORS = ['.sm-pass-main', '.sm-pass-confirm'];
  const paint = () => {
    if (!openFlag) return;
    const active = doc.activeElement;
    const baseScene = buildMotifScene(st);
    const scene = st.tab === 'catalyst' ? { ...baseScene, narrowMap: isNarrowMap() } : baseScene;
    const mode = scene?.encryptionView?.mode ?? null;
    const comp = st.snapshot?.compartment_id ?? null;
    // FA2: 모드가 같아도(둘 다 enable) 칸이 바뀌면 다른 칸의 복구 암호가 넘어가지 않게 비운다
    const sameMode = mode === lastPassMode && comp === lastPassComp;
    let kept = PASS_SELECTORS.map(sel => {
      const n = dialog.querySelector(sel);
      return { sel, value: n ? String(n.value || '') : '', focused: !!n && n === active };
    });
    const hasValue = kept.some(k => k.value.length > 0);
    const hadFocus = kept.some(k => k.focused);
    if (!sameMode || (!hasValue && !hadFocus)) {
      for (const k of kept) k.value = '';
      kept = null;
    }
    lastPassMode = mode;
    lastPassComp = comp;
    kit.render(scene, build, 'sm-in');
    if (kept) {
      for (const k of kept) {
        const n = dialog.querySelector(k.sel);
        if (n) {
          if (hasValue && n.value !== k.value) n.value = k.value;
          if (k.focused && doc.activeElement !== n) { try { n.focus({ preventScroll: true }); } catch { /* ignore */ } }
        }
        k.value = '';
      }
    }
  };

  // F1: AI 연결 탭을 열 때 다른 기기에서 발급하거나 끈 원격 연결을 조용히 한 번 다시 읽는다.
  // 바쁜 중, 동기화 꺼짐, 종단간 암호화(client_sealed)에서는 부르지 않는다. 실패해도 안내를 띄우지 않는다.
  async function refreshRemoteQuietly() {
    const snap = st.snapshot;
    if (!openFlag || st.busy || !snap?.ok) return;
    const ss = snap.sync_state;
    if (!ss || ss.enabled !== true || ss.mode === 'client_sealed' || snap.encryption?.e2e_enabled === true) return;
    // FA1: 서버가 원격 연결을 쓸 수 있다고 알려 준 때만 목록을 읽는다(한 번도 동기화하지 않음, 잠금, 종단간 암호화에서는 부르지 않는다)
    if (snap.remote_mcp?.available !== true) return;
    const g = gen;
    // P2-3: reqSeq를 올리지 않는다(진행 중인 load()를 버리게 만들지 않음). 대신 그사이 새 load나 동작이 시작됐으면 이 응답을 버린다
    const listSeq = ++remoteListSeq;
    const baseSeq = reqSeq;
    const compartmentId = snap.compartment_id === 'company' ? 'company' : 'personal';
    const r = await safeCall(api, 'act', 'manageRemoteMcp', { action: 'list', compartmentId });
    if (r && typeof r === 'object' && r.remote_issued) {
      // 목록 응답에는 시크릿이 올 일이 없지만, 오더라도 보관하지 않는다
      if (r.remote_issued && typeof r.remote_issued === 'object') r.remote_issued.clientSecret = null;
      delete r.remote_issued;
    }
    if (g !== gen || listSeq !== remoteListSeq || baseSeq !== reqSeq || !openFlag || st.busy) return;
    // 온전한 스냅샷(ok + 칸 ID)이고, 요청한 칸과 지금 보는 칸이 그대로일 때만 반영한다
    if (!(r?.ok && typeof r.compartment_id === 'string')) return;
    if (r.compartment_id !== compartmentId || r.compartment_id !== st.snapshot?.compartment_id) return;
    st.snapshot = r;
    syncSelectionsToSnapshot(r);
    paint();
  }

  // P2-3: 배경 재조회가 일시 네트워크 오류 등으로 실패해도 1회성 시크릿은 지키고, 인증, 권한, 잠금 계열일 때만 지운다
  const CRED_DROP_CODES = new Set([
    'AUTH_REQUIRED', 'SESSION_EXPIRED', 'FORBIDDEN', 'COMPANY_ACCESS_REVOKED', 'MOTIF_LOCKED', 'WIPE_PENDING',
    'AUTH_CHANGED', 'ACCOUNT_CHANGED', 'SIGNED_OUT', 'LOGIN',
  ]);

  async function load({ compartmentId } = {}) {
    const g = gen;
    const seq = ++reqSeq; // GA3: 요청 시퀀스 발급
    st.fail = '';
    paint();
    const r = await safeCall(api, 'snapshot', compartmentId ? { compartmentId } : undefined);
    if (g !== gen || seq !== reqSeq) return false; // 늦게 도착한 이전 요청 응답 즉시 폐기!
    if (r?.ok) {
      const prev = st.snapshot;
      // P2-3: 재조회 뒤 칸이나 파기 에포크가 바뀌었으면(계정 전환, 다른 기기 파기) 옛 미리보기를 비운다
      if (prev && (prev.compartment_id !== r.compartment_id || Number(prev.wipe_epoch || 0) !== Number(r.wipe_epoch || 0))) {
        st.previewResult = null;
      }
      st.snapshot = r;
      syncSelectionsToSnapshot(r);
    } else {
      if (CRED_DROP_CODES.has(r?.code)) dropRemoteCred();
      st.fail = motifCodeSay(r);
    }
    paint();
    return r?.ok === true;
  }

  async function callAct(action, payload, { successNote = '', clearField = null, say = motifCodeSay } = {}) {
    const g = gen;
    const seq = ++reqSeq;
    // GA3: 별도 compartmentId가 없으면 현재 화면이 확인 중인 칸을 명시 전달해 칸 어긋남 0건 보장!
    const safePayload = payload && typeof payload === 'object' ? { ...payload } : {};
    if (!safePayload.compartmentId && st.snapshot?.compartment_id && action !== 'setCompartment' && action !== 'setCompanySync') {
      safePayload.compartmentId = st.snapshot.compartment_id;
    }
    st.busy = true;
    st.live = '';
    paint();
    if ('passphrase' in safePayload) delete payload.passphrase;
    const pending = safeCall(api, 'act', action, safePayload);
    if ('passphrase' in safePayload) safePayload.passphrase = '';
    const r = await pending;
    // 원격 시크릿은 스냅샷과 화면 상태에 남기지 않고 이 창의 임시 변수로만 옮긴다
    let issued = null;
    if (r && typeof r === 'object' && r.remote_issued) {
      issued = r.remote_issued;
      delete r.remote_issued;
    }
    if (g !== gen || seq !== reqSeq) { if (issued) issued.clientSecret = null; return null; }
    st.busy = false;
    st.syncing = false;
    if (issued && r?.ok) {
      dropRemoteCred();
      remoteCred = {
        compartmentId: r.compartment_id === 'company' ? 'company' : 'personal',
        tokenId: typeof issued.tokenId === 'string' ? issued.tokenId : '',
        label: issued.label,
        mcpUrl: typeof issued.mcpUrl === 'string' ? issued.mcpUrl : '',
        clientId: typeof issued.clientId === 'string' ? issued.clientId : '',
        clientSecret: typeof issued.clientSecret === 'string' ? issued.clientSecret : '',
      };
      issued.clientSecret = null;
      st.remoteIssued = {
        compartmentId: remoteCred.compartmentId,
        tokenId: remoteCred.tokenId,
        label: remoteCred.label,
        mcpUrl: remoteCred.mcpUrl,
        clientId: remoteCred.clientId,
        hasSecret: !!remoteCred.clientSecret,
      };
    }
    if (r?.ok) {
      // A5: 오류 화면에서 칸 전환 등 복구 성공 시 st.fail 즉시 해제!
      st.fail = '';
      if (r.compartment_id) {
        st.snapshot = r;
        syncSelectionsToSnapshot(r);
      }
      if (clearField) st[clearField] = '';
      if (successNote) st.live = successNote;
    } else {
      st.live = say(r);
      // 동기화 실패 응답에도 최신 스냅샷이 함께 오면 상태 표시(동기화 오류 등)를 갱신한다
      if (r && r.compartment_id && r.sync_state && r.compartment_id === st.snapshot?.compartment_id) {
        const { ok: _ok, code: _code, message: _msg, ...rest } = r;
        st.snapshot = { ...rest, ok: true };
        syncSelectionsToSnapshot(st.snapshot);
      }
      if (r?.code === 'AUTH_CHANGED' || r?.code === 'ACCOUNT_CHANGED' || r?.code === 'SIGNED_OUT' || r?.code === 'LOGIN') dropRemoteCred();
      // GA10/CA11: CAS 충돌 시 성격 조절 탭으로 이동하고 최신 스냅샷 재조회!
      if (r?.code === 'CAS_MISMATCH') {
        st.tab = 'persona';
        void load({ compartmentId: st.snapshot?.compartment_id });
      }
    }
    paint();
    return r;
  }

  async function act({ act: a, arg }) {
    if (!openFlag || st.busy) return;
    st.live = '';

    if (a === 'close') { close(); return; }
    // CA10: 다시 불러오기 시 현재 보고 있는 저장 칸 유지
    if (a === 'reload') {
      const ok = await load({ compartmentId: st.snapshot?.compartment_id });
      // P1-2(F1): AI 연결 탭에서 다시 불러오면 다른 기기에서 바뀐 원격 목록도 최신으로 맞춘다
      if (ok && st.tab === 'connect') await refreshRemoteQuietly();
      return;
    }
    if (a === 'tab') {
      const entering = arg === 'connect' && st.tab !== 'connect';
      st.tab = arg;
      st.wipeConfirmOpen = false;
      st.rotateConfirmOpen = false;
      paint();
      if (entering) await refreshRemoteQuietly();
      return;
    }
    if (a === 'domain') { st.domainId = arg; paint(); return; }
    // 3단계: 제안과 초안
    if (a === 'catalyst-refresh') {
      const r = await callAct('generateCatalyst', {}, { say: motifCatalystSay });
      if (r?.ok) {
        const res = r.catalyst_result || {};
        const T = MOTIF_PHASE3_TEXT;
        const hasProposals = buildCatalystScene(st.snapshot, st).proposals.length > 0;
        // A2 · CA1: 이미 활성 제안이 있는데 새로 생성된 건이 0이면 빈 상태 안내 대신 추가 제안 없음 안내를 낸다
        st.live = res.generated > 0
          ? `맞춤 제안 ${res.generated}건을 준비했습니다.`
          : res.weekly_cap_reached
            ? (hasProposals ? T.catalystWeeklyCap : T.catalystWeeklyCapEmpty)
            : (hasProposals ? '지금은 새로 추가할 맞춤 제안이 없습니다.' : T.catalystEmpty);
        paint();
      }
      return;
    }
    if (a === 'catalyst-branch') {
      const [pid, bid] = String(arg).split('|');
      if (pid && bid) { st.catalystBranch = { ...st.catalystBranch, [pid]: bid }; paint(); }
      return;
    }
    if (a === 'catalyst-accept') {
      const p = buildCatalystScene(st.snapshot, st).proposals.find(x => x.proposalId === arg);
      if (!p || !p.selectedBranchId) { st.live = MOTIF_CODE_TEXT.PROPOSAL_NOT_FOUND; paint(); return; }
      await callAct('acceptCatalyst', { proposalId: p.proposalId, branchId: p.selectedBranchId }, {
        successNote: '고른 갈래로 초안을 만들었습니다.',
        say: motifCatalystSay,
      });
      return;
    }
    if (a === 'catalyst-dismiss') {
      const r = await callAct('dismissCatalyst', { proposalId: arg }, { successNote: '이번 제안은 넘겼습니다.', say: motifCatalystSay });
      if (r?.ok) {
        const { [arg]: _drop, ...rest } = st.catalystBranch;
        st.catalystBranch = rest;
        paint();
      }
      return;
    }
    if (a === 'catalyst-save') { await saveCatalystDraft(arg); return; }
    if (a === 'catalyst-copy') { await copyCatalystDraft(arg); return; }
    if (a === 'catalyst-used') {
      const hit = findCatalystDraft(arg);
      if (!hit) { st.live = MOTIF_CODE_TEXT.PROPOSAL_NOT_FOUND; paint(); return; }
      // 반영하지 않은 수정본이 있으면 먼저 반영한 뒤 실제 사용을 기록한다(사람이 직접 누른 확인만 보낸다)
      if (hit.draft.dirty && !(await saveCatalystDraft(arg, { note: false }))) return;
      const sentEdit = st.catalystEdits[arg];
      const r = await callAct('markCatalystUsed', { proposalId: hit.proposal.proposalId, draftId: arg, humanConfirmed: true }, {
        successNote: MOTIF_PHASE3_TEXT.catalystUsedDone,
        say: motifCatalystSay,
      });
      if (r?.ok) {
        // A3 · CA2: 응답 대기 중 새 입력이 생겼으면 보존한다
        if (st.catalystEdits[arg] === sentEdit) {
          const { [arg]: _done, ...rest } = st.catalystEdits;
          st.catalystEdits = rest;
        }
        paint();
      }
      return;
    }
    if (a === 'guide-domain') { st.guideDomain = arg; paint(); return; }
    if (a === 'preview-intent') { st.previewIntent = arg; st.previewResult = null; paint(); return; }
    if (a === 'open-wipe-confirm') { st.wipeConfirmOpen = true; paint(); return; }
    if (a === 'close-wipe-confirm') { st.wipeConfirmOpen = false; paint(); return; }
    if (a === 'cancel-switch-pick') { st.pendingSwitchCategory = null; paint(); return; }
    if (a === 'jump-persona-tune') {
      // GA8: 성격 탭으로 전환한 뒤 실제 첫 번째 슬라이더로 스크롤·초점 이동!
      st.tab = 'persona';
      paint();
      const firstSlider = dialog.querySelector('.sm-range');
      if (firstSlider) {
        try { firstSlider.scrollIntoView({ block: 'center' }); } catch { /* ignore */ }
        try { firstSlider.focus({ preventScroll: true }); } catch { /* ignore */ }
      }
      return;
    }

    if (a === 'compartment') {
      // A3/GA1/GA2: 칸 전환 시 통째 삭제 확인창, 미저장 입력 초안, 미리보기 모두 초기화해 칸 혼선 0건 보장!
      st.wipeConfirmOpen = false;
      st.rotateConfirmOpen = false;
      st.pendingSwitchCategory = null;
      st.previewResult = null;
      st.draftAxisValues = {};
      st.coreValue = '';
      st.overlayValue = '';
      st.directText = '';
      st.previewSummary = '';
      // P2-1 · CA6: 시크릿과 촉매 갈래 · 수정본은 전환 성공 뒤에만 비운다(실패 시 작업 중이던 수정본 보존)
      const r = await callAct('setCompartment', { compartmentId: arg });
      if (r?.ok) {
        st.catalystBranch = {};
        st.catalystEdits = {};
        paint();
        // P1-2(F1): AI 연결 탭 안에서 칸을 바꾸면 그 칸의 원격 목록을 조용히 다시 읽는다
        if (st.tab === 'connect') await refreshRemoteQuietly();
      }
      return;
    }
    if (a === 'pick-category') {
      if (st.snapshot?.category_chosen && st.snapshot?.active_category_id !== arg) {
        st.pendingSwitchCategory = arg;
        paint();
        return;
      }
      const name = motifCategoryLabel(arg);
      await callAct('selectCategory', { categoryId: arg }, { successNote: `${name}${motifRoParticle(name)} 시작합니다.` });
      return;
    }
    if (a === 'confirm-switch-a' || a === 'confirm-switch-b') {
      const mode = a === 'confirm-switch-a' ? 'A' : 'B';
      st.pendingSwitchCategory = null;
      const name = motifCategoryLabel(arg);
      await callAct('selectCategory', { categoryId: arg, mode }, { successNote: `${name}${motifRoParticle(name)} 전환했습니다.` });
      return;
    }
    if (a === 'cancel-switch') {
      const ps = st.snapshot?.pre_switch;
      if (!ps) return;
      await callAct('cancelCategorySwitch', {
        wipeEpoch: ps.wipe_epoch,
        confirmSeq: ps.confirm_seq,
        switchId: ps.switch_id,
      }, { successNote: '직전 카테고리와 말투로 되돌렸습니다.' });
      return;
    }
    if (a === 'apply-direct') {
      const r = await callAct('applyDirectText', { text: st.directText }, { clearField: 'directText' });
      if (r?.ok && r.direct_result) {
        st.live = `${motifCleanText(r.direct_result.category_label)} 기준으로 설정했습니다.`;
        paint();
      }
      return;
    }
    if (a === 'honorific') {
      await callAct('setHonorific', { mode: arg, explicitUserRequest: true }, {
        successNote: arg === 'casual' ? '본인 요청으로 반말을 적용했습니다.' : '높임말을 적용했습니다.',
      });
      return;
    }
    if (a === 'tone-up' || a === 'tone-down') {
      delete st.draftAxisValues[`${st.domainId}:${arg}`];
      await callAct('feedbackTone', { axis: arg, direction: a === 'tone-up' ? 'up' : 'down', scope: st.domainId });
      return;
    }
    if (a === 'axis-set') {
      const [axis, rawVal, lockedFlag] = String(arg).split(':');
      st.previewResult = null;
      await callAct('updatePersonaAxis', { scope: st.domainId, axis, value: Number(rawVal), locked: lockedFlag === '1' });
      return;
    }
    if (a === 'axis-lock' || a === 'axis-pin') {
      const [axis, rawVal] = String(arg).split(':');
      st.previewResult = null;
      await callAct('updatePersonaAxis', { scope: st.domainId, axis, value: Number(rawVal), locked: true });
      return;
    }
    if (a === 'axis-unlock') {
      // A2: global/도메인 실제 잠금 스코프(lockScope)로 정확히 해제 요청!
      const parts = String(arg).split(':');
      const scope = parts.length === 2 ? parts[0] : st.domainId;
      const axis = parts.length === 2 ? parts[1] : parts[0];
      st.previewResult = null;
      await callAct('updatePersonaAxis', { scope, axis, locked: false });
      return;
    }
    if (a === 'confirm-weekly' || a === 'rollback-weekly') {
      const wd = st.snapshot?.weekly_drift;
      if (!wd?.needed) return;
      await callAct(a === 'confirm-weekly' ? 'confirmWeeklyCard' : 'rollbackWeeklyCard', {
        wipeEpoch: wd.wipe_epoch,
        confirmSeq: wd.confirm_seq,
        cardCheckpointId: wd.card_checkpoint_id,
      }, { successNote: a === 'confirm-weekly' ? '현재 성격 변화를 확정했습니다.' : '직전 확인 시점으로 되돌렸습니다.' });
      return;
    }
    if (a === 'explore') {
      const q = st.snapshot?.next_explore;
      if (!q) return;
      // CA13: framingKey 기본값 및 predictedOption null 제외 보장
      const payload = {
        questionId: q.question_id,
        framingKey: q.framing_key || 'neutral_default',
        action: arg,
        ...(typeof q.predicted_option === 'string' && q.predicted_option ? { predictedOption: q.predicted_option } : {}),
      };
      // CA2/GA11: '다음에'(skip)는 미루기 안내, '묻지 마세요'(block)는 차단 안내, 선택 응답만 기억 반영 안내!
      const exploreNote = arg === 'block'
        ? '앞으로 먼저 꺼내지 않겠습니다.'
        : arg === 'skip'
          ? '다음에 다시 여쭤보겠습니다.'
          : '방금 응답을 기억에 반영했습니다.';
      await callAct('answerExplore', payload, { successNote: exploreNote });
      return;
    }
    if (a === 'save-core') {
      st.previewResult = null;
      await callAct('declareCore', { slotKey: st.coreSlot, value: st.coreValue }, { successNote: '공통 기준을 저장했습니다.', clearField: 'coreValue' });
      return;
    }
    if (a === 'toggle-company-sync') {
      st.previewResult = null;
      await callAct('setCompanySync', { enabled: !st.snapshot?.company_sync_enabled });
      return;
    }
    if (a === 'save-overlay') {
      st.previewResult = null;
      await callAct('upsertOverlay', { guideDomain: st.guideDomain, slotKey: st.overlaySlot, value: st.overlayValue }, { successNote: '도메인 맞춤 설정을 저장했습니다.', clearField: 'overlayValue' });
      return;
    }
    if (a === 'delete-overlay') {
      st.previewResult = null;
      const [gd, sk] = String(arg).split(':');
      await callAct('deleteOverlay', { guideDomain: gd, slotKey: sk }, { successNote: '맞춤 설정을 삭제했습니다.' });
      return;
    }
    if (a === 'approve-q' || a === 'reject-q') {
      st.previewResult = null;
      await callAct(a === 'approve-q' ? 'approveQuarantine' : 'rejectQuarantine', { proposalId: arg }, {
        successNote: a === 'approve-q' ? '외부 제안을 승인해 나 설명서에 반영했습니다.' : '외부 제안을 거절했습니다.',
      });
      return;
    }
    if (a === 'delete-event') {
      st.previewResult = null;
      await callAct('deleteEvent', { eventId: arg }, { successNote: '선택한 기억을 삭제했습니다.' });
      return;
    }
    if (a === 'unblock-topic') {
      st.previewResult = null;
      await callAct('unblockTopic', { topicPath: arg }, { successNote: '주제 차단을 해제했습니다.' });
      return;
    }
    if (a === 'verify-adult') {
      st.previewResult = null;
      await callAct('updateConsent', { ageStatus: 'adult' }, { successNote: '성인 본인 확인을 저장했습니다.' });
      return;
    }
    if (a === 'toggle-sensitive-consent') {
      // GA3: 동의 변경 시 기존 미리보기 카드를 즉시 비워 철회된 내용이 남지 않게 함!
      st.previewResult = null;
      await callAct('updateConsent', { sensitiveDerivedConsent: !st.snapshot?.sensitive_derived_consent });
      return;
    }
    if (a === 'toggle-dest-consent') {
      st.previewResult = null;
      const cur = st.snapshot?.destination_sensitive_consents?.[arg]?.consented === true;
      await callAct('updateConsent', { destinationId: arg, destinationConsented: !cur });
      return;
    }
    if (a === 'confirm-under14') {
      st.previewResult = null;
      await callAct('confirmUnder14', { purge: false }, { successNote: '연령 보호로 저장을 멈추고 격리했습니다.' });
      return;
    }
    if (a === 'dismiss-under14') {
      st.previewResult = null;
      await callAct('dismissUnder14', {}, { successNote: '일반 설명으로 확인하고 정상 모드로 돌아왔습니다.' });
      return;
    }
    if (a === 'confirm-wipe') {
      st.wipeConfirmOpen = false;
      st.previewResult = null;
      await callAct('requestWipe', {}, { successNote: '통째 삭제 30초 유예를 시작했습니다.' });
      return;
    }
    if (a === 'cancel-wipe') {
      st.previewResult = null;
      await callAct('cancelWipe', {}, { successNote: '통째 삭제를 취소했습니다.' });
      return;
    }
    if (a === 'finalize-wipe') {
      st.previewResult = null;
      await callAct('finalizeWipe', {}, { successNote: '선택한 칸의 기억과 성격 좌표를 물리 삭제했습니다.' });
      return;
    }
    if (a === 'sync-toggle') {
      await callAct('setCloudSync', { enabled: st.snapshot?.sync_state?.enabled !== true });
      return;
    }
    if (a === 'sync-now') {
      st.syncing = true;
      await callAct('syncNow', {});
      return;
    }
    if (a === 'close-rotate-confirm') { st.rotateConfirmOpen = false; paint(); return; }
    if (a === 'rotate-enc-key' || a === 'confirm-rotate-enc-key') {
      // F6: 연결된 로컬 AI가 있으면 다시 연결해야 한다는 사실을 먼저 확인받는다(0곳이면 바로 실행)
      const hosts = Array.isArray(st.snapshot?.hosts) ? st.snapshot.hosts : [];
      const connected = hosts.filter(h => h && (h.status === 'connected' || h.status === 'delivered')).length;
      if (a === 'rotate-enc-key' && connected > 0) {
        st.rotateConfirmOpen = true;
        paint();
        return;
      }
      st.rotateConfirmOpen = false;
      st.previewResult = null;
      await callAct('rotateEncryptionKey', {}, { successNote: '암호화 키를 다시 발급했습니다. 기존 로컬 AI 연결은 다시 연결해 주세요.' });
      return;
    }
    if (a === 'e2e-enable' || a === 'e2e-unlock') {
      const taken = takePassphrases();
      let passphrase = taken.value;
      const confirm = taken.confirm;
      const issue = motifPassphraseIssue(passphrase);
      if (issue) {
        passphrase = '';
        st.live = motifCodeSay({ code: issue });
        paint();
        return;
      }
      // 정규화 형태(NFC, NFD)만 다른 같은 암호는 같은 암호로 본다(본체도 NFC로 정규화해 쓴다)
      if (a === 'e2e-enable' && confirm !== null && passphrase.normalize('NFC') !== confirm.normalize('NFC')) {
        passphrase = '';
        st.live = motifCodeSay({ code: 'E2E_PASSPHRASE_MISMATCH' });
        paint();
        return;
      }
      const payload = { passphrase };
      passphrase = '';
      st.syncing = st.snapshot?.sync_state?.enabled === true || a === 'e2e-unlock';
      const r = await callAct(a === 'e2e-enable' ? 'enableE2eSync' : 'unlockE2eSync', payload);
      payload.passphrase = '';
      // A2: 요청이 실제로 성공했을 때만(또는 syncSelectionsToSnapshot이 정리했을 때) 원격 시크릿을 비운다
      if (a === 'e2e-enable' && r?.ok && remoteCred) {
        dropRemoteCred();
        paint();
      }
      return;
    }
    if (a === 'e2e-disable') {
      st.syncing = st.snapshot?.sync_state?.enabled === true;
      await callAct('disableE2eSync', {});
      return;
    }
    if (a === 'remote-dest') {
      if (['gemini_web', 'claude_web', 'mobile_web', 'custom'].includes(arg)) st.remoteDest = arg;
      paint();
      return;
    }
    if (a === 'remote-issue') {
      const label = ['gemini_web', 'claude_web', 'mobile_web', 'custom'].includes(arg) ? arg : st.remoteDest;
      await callAct('manageRemoteMcp', { action: 'issue', label });
      return;
    }
    if (a === 'remote-copy') {
      await copyRemote(arg);
      return;
    }
    if (a === 'remote-revoke') {
      st.previewResult = null;
      const r = await callAct('manageRemoteMcp', { action: 'revoke', tokenId: arg });
      // A2: 폐기 요청이 실제로 성공했을 때만 발급 시크릿을 비운다(실패 시 1회성 시크릿 보존)
      if (r?.ok && remoteCred && remoteCred.tokenId === arg) {
        dropRemoteCred();
        paint();
      }
      return;
    }
    if (a === 'bind-mcp' || a === 'rotate-mcp') {
      // CA10: 연결과 열쇠 재발급 안내 구분 + 영문 약어 제거
      await callAct(a === 'rotate-mcp' ? 'rotateToken' : 'bindMcp', { hostId: arg }, {
        successNote: a === 'rotate-mcp' ? '연결 열쇠를 새로 발급했습니다.' : '원클릭 AI 연결을 완료했습니다.',
      });
      return;
    }
    if (a === 'unbind-mcp') {
      await callAct('unbindMcp', { hostId: arg }, { successNote: '연결을 해제하고 열쇠를 폐기했습니다.' });
      return;
    }
    if (a === 'run-preview' || a === 'copy-card') {
      const g = gen;
      const seq = ++reqSeq;
      // GA9: 요청 시작 시점의 저장 칸을 고정해 클립보드 지연 중 창 전환 시 다른 칸에 복사 기록이 남지 않게 함!
      const targetComp = st.snapshot?.compartment_id || 'personal';
      st.busy = true;
      paint();
      const r = await safeCall(api, 'act', 'previewBrief', {
        compartmentId: targetComp,
        intentEnum: st.previewIntent,
        taskSummary: st.previewSummary,
        destinationId: 'card_copy',
      });
      if (g !== gen || seq !== reqSeq) return;
      st.busy = false;
      if (r?.ok) {
        st.previewResult = r;
        if (a === 'copy-card') {
          if (!r.card_text) {
            // CA3: 카드 본문이 비어 있을 때도 빈 응답으로 침묵하지 않고 안내 표시!
            st.live = motifCleanText(r.brief?.message || '복사할 브리프 카드 내용이 없습니다.');
          } else {
            // GA15/CA12/GA9: writeText 확인 + 복사 완료 뒤 gen/seq 재검증 + 시작 시점 targetComp 기록!
            const writeText = doc.defaultView?.navigator?.clipboard?.writeText;
            if (typeof writeText === 'function') {
              try {
                await writeText.call(doc.defaultView.navigator.clipboard, r.card_text);
                if (g !== gen || seq !== reqSeq) return;
                await safeCall(api, 'act', 'recordCopiedCard', { compartmentId: targetComp });
                st.live = '브리프 카드를 복사했습니다.';
              } catch {
                if (g !== gen || seq !== reqSeq) return;
                st.live = '아래 미리보기에서 브리프 카드를 직접 복사해 주세요.';
              }
            } else {
              st.live = '이 환경에서는 자동 복사가 지원되지 않습니다. 아래 미리보기에서 직접 복사해 주세요.';
            }
          }
        }
      } else {
        st.live = motifCodeSay(r);
      }
      paint();
    }
  }

  function close() {
    if (!openFlag) return false;
    openFlag = false;
    gen++;
    if (unsub) { try { unsub(); } catch { /* ignore */ } unsub = null; }
    unwatch();
    dropRemoteCred();
    st = freshState();
    kit.render(null);
    if (dialog.open) dialog.close();
    const to = back;
    back = null;
    if (to?.isConnected) { try { to.focus({ preventScroll: true }); } catch { /* ignore */ } }
    onClose();
    return true;
  }

  function open() {
    if (openFlag || typeof api?.snapshot !== 'function') return false;
    if (!dialog.isConnected) doc.body.append(dialog);
    windowButtons();
    const a = doc.activeElement;
    try { dialog.showModal(); } catch { dialog.setAttribute('open', ''); }
    back = a && a !== doc.body ? a : null;
    openFlag = true;
    gen++;
    dropRemoteCred();
    st = freshState();
    if (typeof api.onChanged === 'function') {
      // CA10/CA6: 변경 알림으로 재조회할 때도 현재 칸을 유지하고, 복구 암호 입력 중에는 입력 칸을 지우지 않는다
      try {
        unsub = api.onChanged(() => {
          // A1: 다른 기기에서 끈 원격 토큰처럼 시크릿을 지워야 하는 변경은 입력 중에도 바로 반영한다.
          // 복구 암호 칸의 값과 초점은 paint()가 지킨다.
          if (!openFlag || st.busy) return;
          void load({ compartmentId: st.snapshot?.compartment_id });
        });
      } catch { unsub = null; }
    }
    void load();
    kit.focusHead();
    return true;
  }

  const onCancel = e => { e.preventDefault(); if (!st.busy) close(); };
  dialog.addEventListener('cancel', onCancel);

  return {
    open,
    close,
    isOpen: () => openFlag,
    dispose() {
      back = null;
      close();
      unwatch();
      if (narrowMql && typeof narrowMql.removeEventListener === 'function') narrowMql.removeEventListener('change', onNarrowChange);
      dialog.removeEventListener('cancel', onCancel);
      dialog.remove();
    },
  };
}
