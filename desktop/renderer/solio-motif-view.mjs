/* 솔리오 「내 모티프」 창(body에 붙는 <dialog class="sm">).
   solio-export-view.mjs와 동일한 순흑 옵시디언 + 1px 헤어라인 + 젤리 탭 + 단일 CTA 규칙을 따른다.
   카드 중첩, 글로우, 흰 요약판, 가운뎃점, 줄표, 「Claude Code」 문구를 쓰지 않는다. */

import { createFeatureKit, safeCall } from './office-feature-kit.mjs';
import {
  MOTIF_CORE_FIELDS,
  MOTIF_DOMAINS,
  MOTIF_GUIDE_DOMAINS,
  MOTIF_INTENT_LABELS,
  MOTIF_TABS,
  buildMotifScene,
  motifCategoryLabel,
  motifCleanText,
  motifCodeSay,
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
  let back = null;
  let unsub = null;
  let watchers = [];
  let st = freshState();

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
        const bBtn = btn(h.status === 'reconnect_required' ? '다시 연결' : '원클릭 연결', 'bind-mcp', h.id, 'sm-ghost', sc.busy);
        bBtn.setAttribute('aria-label', `${h.label} ${h.status === 'reconnect_required' ? '다시 연결' : '원클릭 연결'}`);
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
    frag.append(secMcp);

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
        : buildPersonaTab(sc);

    return [header, tabBar, ...banners, body, acts];
  }

  const paint = () => {
    if (openFlag) kit.render(buildMotifScene(st), build, 'sm-in');
  };

  async function load({ compartmentId } = {}) {
    const g = gen;
    const seq = ++reqSeq; // GA3: 요청 시퀀스 발급
    st.fail = '';
    paint();
    const r = await safeCall(api, 'snapshot', compartmentId ? { compartmentId } : undefined);
    if (g !== gen || seq !== reqSeq) return; // 늦게 도착한 이전 요청 응답 즉시 폐기!
    if (r?.ok) {
      st.snapshot = r;
      syncSelectionsToSnapshot(r);
    } else {
      st.fail = motifCodeSay(r);
    }
    paint();
  }

  async function callAct(action, payload, { successNote = '', clearField = null } = {}) {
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
    const r = await safeCall(api, 'act', action, safePayload);
    if (g !== gen || seq !== reqSeq) return null;
    st.busy = false;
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
      st.live = motifCodeSay(r);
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
    if (a === 'reload') { await load({ compartmentId: st.snapshot?.compartment_id }); return; }
    if (a === 'tab') { st.tab = arg; st.wipeConfirmOpen = false; paint(); return; }
    if (a === 'domain') { st.domainId = arg; paint(); return; }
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
      st.pendingSwitchCategory = null;
      st.previewResult = null;
      st.draftAxisValues = {};
      st.coreValue = '';
      st.overlayValue = '';
      st.directText = '';
      st.previewSummary = '';
      await callAct('setCompartment', { compartmentId: arg });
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
    st = freshState();
    if (typeof api.onChanged === 'function') {
      // CA10: 변경 알림으로 재조회할 때도 현재 보고 있는 칸(compartmentId)을 유지!
      try { unsub = api.onChanged(() => { if (openFlag && !st.busy) void load({ compartmentId: st.snapshot?.compartment_id }); }); } catch { unsub = null; }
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
      dialog.removeEventListener('cancel', onCancel);
      dialog.remove();
    },
  };
}
