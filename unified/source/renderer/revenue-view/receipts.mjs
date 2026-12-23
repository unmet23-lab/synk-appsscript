import { formatDecimalMoney } from './domain.mjs';
import { fmtKoDate } from './management-data.mjs';
import { makeEl, isDisabled } from './dom.mjs';

export function createReceipts({ doc, state, session, actions, controls, renderFlowSection }) {
  const { invokeRevenue, applySnapshotPayload, renderBanners, renderPanel, scheduleAutoRefresh } = actions;
  const { registerDynamicBtn, markActionBusy, registerRetry, clearRetry, renderRetryBar } = controls;
  const pendingRuleKeys = new Set();

  function syncPendingRules(preserveScan) {
    if (!preserveScan) {
      pendingRuleKeys.clear();
    } else if (pendingRuleKeys.size > 0) {
      let keptKey = '';
      for (const key of pendingRuleKeys) {
        const c = findLatestCheckByKey(key);
        if (!keptKey && c && c.token && c.tag && c.use === '미분류' && c.rule !== '사업' && c.rule !== '개인') {
          keptKey = key;
        }
      }
      pendingRuleKeys.clear();
      if (keptKey) pendingRuleKeys.add(keptKey);
    }
  }

  function formatPersonalSubText(row, cur, isError, isMissing) {
    if (isError) return '확인 필요';
    if (isMissing && row.personalCount === 0) return '등록 전';
    if (row.personal === null) {
      return row.personalCount > 0 ? `중복 확인 후 표시 (${row.personalCount}건)` : '중복 확인 후 표시';
    }
    return `${formatDecimalMoney(row.personal, cur)} (${row.personalCount}건)`;
  }

  function formatUnknownSubText(row, isError, isMissing) {
    if (isError) return '확인 필요';
    if (isMissing && row.unknownCount === 0) return '등록 전';
    return `${row.unknownCount}건 (사업 잠정 포함)`;
  }

  function appendFlowClassificationNotes(box, row, cur, isError, isMissing) {
    if (isError || isMissing) return;
    if (row.unknownCount > 0) {
      box.append(
        makeEl(
          doc,
          'p',
          'rev-flow-note',
          `미분류 영수증 ${row.unknownCount}건은 기존 합계 유지를 위해 사업비에 잠정 포함했습니다.`
        )
      );
    }
    const hasPersonalPending =
      row.personal === null || row.checks.some((c) => c.use === '개인' && c.choice === '보류');
    if (hasPersonalPending && (row.personalCount > 0 || row.checks.some((c) => c.use === '개인'))) {
      box.append(
        makeEl(
          doc,
          'p',
          'rev-flow-note is-warn',
          '개인으로 분류된 내역 중 중복 확인 보류가 있어 개인 순액을 보류합니다.'
        )
      );
    } else if (row.personalCount > 0 && row.personal !== null) {
      box.append(
        makeEl(
          doc,
          'p',
          'rev-flow-note',
          `개인 거래 및 환불 ${row.personalCount}건(개인 순액 ${formatDecimalMoney(row.personal, cur)})은 사업비에서 제외했습니다.`
        )
      );
    }
  }

  function buildClassifyIntroBox() {
    const wrap = makeEl(doc, 'div', 'rev-classify-guide-box');
    const title = makeEl(doc, 'strong', 'rev-classify-guide-title', '결제처 자동분류');
    const desc = makeEl(
      doc,
      'p',
      'rev-classify-guide-text',
      '사업이나 개인 지정은 해당 한 건에만 적용되고, 결제처 코드가 있을 때 「이 결제처 전체 적용」을 눌러야 모든 달의 같은 결제처 결제와 환불에 규칙이 적용됩니다. 코드가 없으면 한 건만 지정할 수 있고 한 건 지정이 규칙보다 우선하며 해제 시 규칙을 따릅니다. 미분류는 사업비에 잠정 포함하고 개인 분류는 사업비에서 제외하며, 개인 등 용도 분류는 중복 의심 보류나 대조 결과와 별개입니다.'
    );
    wrap.append(title, desc);
    return wrap;
  }

  function renderCheckUseBadges(check) {
    const badges = [];
    if (check.use === '개인') {
      const srcTxt =
        check.source === 'entry'
          ? '한 건 지정'
          : check.source === 'rule'
            ? '결제처 규칙'
            : check.source === 'recurring'
              ? '월 고정비 자동 분류'
              : '지정';
      badges.push(
        makeEl(doc, 'span', 'rev-flow-check-badge is-personal', `개인 (${srcTxt}, 사업비에서 뺌)`)
      );
    } else if (check.use === '사업') {
      const srcTxt =
        check.source === 'entry'
          ? '한 건 지정'
          : check.source === 'rule'
            ? '결제처 규칙'
            : check.source === 'recurring'
              ? '월 고정비 자동 분류'
              : '지정';
      badges.push(makeEl(doc, 'span', 'rev-flow-check-badge is-biz', `사업 (${srcTxt})`));
    } else {
      badges.push(
        makeEl(doc, 'span', 'rev-flow-check-badge is-unknown', check.choice === '반영' ? '미분류 (사업 잠정 포함)' : '미분류')
      );
    }
    if (check.tag) {
      badges.push(makeEl(doc, 'span', 'rev-flow-check-rule-tag', `결제처 코드 ${check.tag}`));
    }
    if (!check.tag) {
      badges.push(makeEl(doc, 'span', 'rev-flow-check-rule-tag', '결제처를 몰라 이 한 건만 정합니다'));
    } else if (check.rule === '사업' || check.rule === '개인') {
      const ruleTxt =
        check.source === 'entry' && check.use !== check.rule
          ? `결제처 규칙: ${check.rule} (한 건 우선)`
          : `결제처 규칙: ${check.rule}`;
      badges.push(makeEl(doc, 'span', 'rev-flow-check-rule-tag', ruleTxt));
    }
    return badges;
  }

  function makeCheckAccessiblePrefix(check, idx, cur) {
    const dateKo = check.date ? fmtKoDate(check.date) : '날짜 미상';
    return `${idx + 1}번 ${dateKo} ${check.kind} ${formatDecimalMoney(check.amount, cur)}`;
  }

  function decorateCheckResolveBtn(btn, check, idx, cur, def) {
    const prefix = makeCheckAccessiblePrefix(check, idx, cur);
    btn.setAttribute('aria-label', `${prefix} ${def.label}`);
    registerDynamicBtn(btn, { kind: 'resolve', cur, key: check.key, action: def.choice, id: '' });
  }

  function findLatestCheckByKey(key) {
    if (!key || !state.flow || !Array.isArray(state.flow.rows)) return null;
    for (const r of state.flow.rows) {
      for (const c of r.checks) {
        if (c && c.key === key) return c;
      }
    }
    return null;
  }

  async function onClassifyFlowCheck(flowAtRender, check, scope, nextUse, triggerBtn = null) {
    if (session.disposed || session.busy || !session.activeOwner || !state.flow || state.flow !== flowAtRender) return;
    if (triggerBtn && isDisabled(triggerBtn)) return;
    if (!check || typeof check.token !== 'string' || !check.token) return;
    if (scope !== 'entry' && scope !== 'rule') return;
    if (nextUse !== '사업' && nextUse !== '개인' && nextUse !== '미분류') return;
    if (scope === 'rule' && !check.tag) return;

    state.statusText =
      scope === 'rule'
        ? nextUse === '미분류'
          ? '결제처 규칙을 해제하고 있습니다.'
          : '결제처 전체 규칙을 적용하고 있습니다.'
        : nextUse === '미분류'
          ? '한 건 지정을 해제하고 있습니다.'
          : '용도 분류를 저장하고 있습니다.';
    markActionBusy(triggerBtn);
    renderBanners();

    const res = await invokeRevenue('classify', {
      token: check.token,
      scope,
      use: nextUse,
    });
    if (!res || res.ok !== true) {
      if (res) {
        const checkKey = check.key;
        const savedMonth = flowAtRender.month;
        const savedRow = Array.isArray(flowAtRender.rows)
          ? flowAtRender.rows.find((r) => Array.isArray(r.checks) && r.checks.includes(check))
          : null;
        const savedCurrency = savedRow ? savedRow.currency : '';
        const savedToken = check.token;
        const savedDate = check.date;
        const savedAmount = check.amount;
        const savedTag = check.tag;
        const savedUse = check.use;
        const savedSource = check.source;
        const savedRule = check.rule;
        registerRetry('용도 분류', (retryBtn) => {
          if (session.disposed || session.busy || !session.activeOwner) return;
          if (retryBtn && isDisabled(retryBtn)) return;
          let matched = null;
          let ambiguous = false;
          if (state.flow && state.flow.month === savedMonth && Array.isArray(state.flow.rows)) {
            for (const row of state.flow.rows) {
              if (savedCurrency && row.currency !== savedCurrency) continue;
              for (const item of row.checks) {
                if (item.token !== savedToken) continue;
                if (
                  item.date !== savedDate ||
                  item.amount !== savedAmount ||
                  item.tag !== savedTag ||
                  item.use !== savedUse ||
                  item.source !== savedSource ||
                  item.rule !== savedRule
                ) {
                  ambiguous = true;
                  break;
                }
                if (matched) {
                  ambiguous = true;
                  break;
                }
                matched = item;
              }
              if (ambiguous) break;
            }
          }
          if (!matched || ambiguous) {
            pendingRuleKeys.delete(checkKey);
            clearRetry();
            renderRetryBar();
            state.statusText = '';
            state.errorText =
              '영수증 정보가 변경되어 다시 시도할 수 없습니다. 새로고침 후 다시 선택해 주세요.';
            renderBanners();
            return;
          }
          onClassifyFlowCheck(state.flow, matched, scope, nextUse, retryBtn);
        });
      }
      return;
    }

    clearRetry();
    pendingRuleKeys.delete(check.key);
    if (scope === 'rule' && check.tag && (nextUse === '사업' || nextUse === '개인')) {
      for (const key of [...pendingRuleKeys]) {
        if (findLatestCheckByKey(key)?.tag === check.tag) pendingRuleKeys.delete(key);
      }
    }
    applySnapshotPayload(res, { preserveScan: true });
    state.errorText = '';
    state.statusText =
      scope === 'rule'
        ? nextUse === '미분류'
          ? '결제처 규칙을 해제했습니다.'
          : `결제처 전체에 ${nextUse} 규칙을 적용했습니다.`
        : nextUse === '미분류'
          ? '한 건 지정을 해제했습니다.'
          : `선택한 내역을 ${nextUse}으로 저장했습니다.`;
    renderPanel(check.key);
    scheduleAutoRefresh();
  }

  function buildCheckClassifyControls(flow, check, idx, cur) {
    const box = makeEl(doc, 'div', 'rev-check-classify');
    const prefix = makeCheckAccessiblePrefix(check, idx, cur);
    const hasToken = Boolean(check.token);
    const hasTag = Boolean(check.tag);
    const canArmCheck = hasToken && hasTag && check.use === '미분류' && check.rule !== '사업' && check.rule !== '개인';
    if (!canArmCheck && pendingRuleKeys.has(check.key)) pendingRuleKeys.delete(check.key);
    const isRuleArmed = canArmCheck && pendingRuleKeys.has(check.key);
    const ruleHintId = `rev-rule-hint-${String(cur).replace(/[^a-zA-Z0-9_-]/g, '')}-${idx}`;

    const row1 = makeEl(doc, 'div', 'rev-check-btn-row');
    const row1Label = makeEl(doc, 'span', 'rev-check-row-label', isRuleArmed ? '전체 적용 용도:' : '용도 분류:');
    row1.append(row1Label);

    for (const targetUse of ['사업', '개인']) {
      const isEntrySelected = !isRuleArmed && check.source === 'entry' && check.use === targetUse;
      const isActiveUse = check.use === targetUse;
      const btn = makeEl(doc, 'button', isActiveUse ? 'rev-btn is-active' : 'rev-btn', targetUse);
      btn.type = 'button';
      btn.setAttribute('aria-pressed', isActiveUse ? 'true' : 'false');
      btn.setAttribute(
        'aria-label',
        isRuleArmed ? `${prefix} ${targetUse} (모든 달 결제처 규칙 적용)` : `${prefix} ${targetUse} (한 건 지정)`
      );
      if (isRuleArmed) btn.setAttribute('aria-describedby', ruleHintId);
      if (!hasToken || isEntrySelected || (isRuleArmed && check.rule === targetUse)) {
        btn.disabled = true;
      }
      registerDynamicBtn(btn, { kind: 'classify', cur, key: check.key, action: `use-${targetUse}`, id: '' });
      btn.addEventListener('click', () => {
        const targetScope = isRuleArmed ? 'rule' : 'entry';
        onClassifyFlowCheck(flow, check, targetScope, targetUse, btn);
      });
      row1.append(btn);
    }

    const clearEntryBtn = makeEl(
      doc,
      'button',
      check.use === '미분류' ? 'rev-btn is-active' : 'rev-btn',
      '미분류 (한 건 지정 해제)'
    );
    clearEntryBtn.type = 'button';
    clearEntryBtn.setAttribute('aria-pressed', check.use === '미분류' ? 'true' : 'false');
    clearEntryBtn.setAttribute('aria-label', `${prefix} 미분류 (한 건 지정 해제)`);
    if (!hasToken || check.source !== 'entry') {
      clearEntryBtn.disabled = true;
    }
    registerDynamicBtn(clearEntryBtn, { kind: 'classify', cur, key: check.key, action: 'entry-clear', id: '' });
    clearEntryBtn.addEventListener('click', () => {
      onClassifyFlowCheck(flow, check, 'entry', '미분류', clearEntryBtn);
    });
    row1.append(clearEntryBtn);

    const row2 = makeEl(doc, 'div', 'rev-check-btn-row');
    const row2Label = makeEl(doc, 'span', 'rev-check-row-label', '결제처 규칙:');
    row2.append(row2Label);

    const canDirectApplyRule = hasToken && hasTag && (check.use === '사업' || check.use === '개인') && check.rule !== check.use;
    const canArmRuleMode = canArmCheck;
    const applyRuleBtn = makeEl(
      doc,
      'button',
      isRuleArmed ? 'rev-btn is-active' : 'rev-btn',
      '이 결제처 전체 적용'
    );
    applyRuleBtn.type = 'button';
    applyRuleBtn.setAttribute('aria-label', `${prefix} 이 결제처 전체 적용`);
    if (canArmRuleMode) {
      applyRuleBtn.setAttribute('aria-pressed', isRuleArmed ? 'true' : 'false');
    }
    if (!canDirectApplyRule && !canArmRuleMode) {
      applyRuleBtn.disabled = true;
    }
    registerDynamicBtn(applyRuleBtn, { kind: 'classify', cur, key: check.key, action: 'rule-apply', id: '' });
    applyRuleBtn.addEventListener('click', () => {
      if (session.disposed || session.busy || isDisabled(applyRuleBtn)) return;
      if (canDirectApplyRule) {
        onClassifyFlowCheck(flow, check, 'rule', check.use, applyRuleBtn);
      } else if (canArmRuleMode) {
        const nextArmed = !pendingRuleKeys.has(check.key);
        pendingRuleKeys.clear();
        if (nextArmed) pendingRuleKeys.add(check.key);
        renderFlowSection();
      }
    });

    const clearRuleBtn = makeEl(doc, 'button', 'rev-btn', '결제처 규칙 해제');
    clearRuleBtn.type = 'button';
    clearRuleBtn.setAttribute('aria-label', `${prefix} 결제처 규칙 해제`);
    if (!hasToken || !hasTag || (check.rule !== '사업' && check.rule !== '개인')) {
      clearRuleBtn.disabled = true;
    }
    registerDynamicBtn(clearRuleBtn, { kind: 'classify', cur, key: check.key, action: 'rule-clear', id: '' });
    clearRuleBtn.addEventListener('click', () => {
      onClassifyFlowCheck(flow, check, 'rule', '미분류', clearRuleBtn);
    });

    row2.append(applyRuleBtn, clearRuleBtn);
    box.append(row1, row2);

    if (isRuleArmed) {
      box.append(
        makeEl(
          doc,
          'p',
          'rev-hint',
          '위에서 사업 또는 개인을 누르면 모든 달의 동일 결제처 결제와 환불에 규칙으로 적용합니다.'
        )
      );
      const hintEl =
        box.lastElementChild ||
        box.lastChild ||
        (Array.isArray(box.children) ? box.children[box.children.length - 1] : null) ||
        (Array.isArray(box.childNodes) ? box.childNodes[box.childNodes.length - 1] : null);
      if (hintEl) {
        hintEl.id = ruleHintId;
        hintEl.setAttribute?.('id', ruleHintId);
      }
    }
    return box;
  }

  async function onResolveFlowCheck(flowAtRender, check, nextChoice, triggerBtn = null) {
    if (session.disposed || session.busy || !session.activeOwner || !state.flow || state.flow !== flowAtRender) return;
    if (triggerBtn && isDisabled(triggerBtn)) return;
    if (!check || typeof check.key !== 'string' || !check.key || check.choice === nextChoice) return;
    markActionBusy(triggerBtn);
    state.statusText = '중복 확인 선택을 반영하고 있습니다.';
    renderBanners();
    const res = await invokeRevenue('resolve', { key: check.key, choice: nextChoice });
    if (!res || res.ok !== true) {
      if (res) {
        const checkKey = check.key;
        registerRetry('영수증 대조', (retryBtn) => {
          const latest = findLatestCheckByKey(checkKey) || check;
          onResolveFlowCheck(state.flow, latest, nextChoice, retryBtn);
        });
      }
      return;
    }
    clearRetry();

    applySnapshotPayload(res, { preserveScan: true });
    state.errorText = '';
    state.statusText =
      nextChoice === '반영'
        ? '선택한 내역을 반영했습니다.'
        : nextChoice === '제외'
          ? '선택한 내역을 중복으로 제외했습니다.'
          : '선택한 내역을 다시 확인하도록 보류로 되돌렸습니다.';
    renderPanel(check.key);
    scheduleAutoRefresh();
  }

  function buildChecks(flow, row, cur) {
    const checksWrap = makeEl(doc, 'div', 'rev-flow-checks');
    checksWrap.append(
      makeEl(
        doc,
        'p',
        'rev-flow-checks-guide',
        '이미 반영한 수수료나 비용과 겹치는 영수증만 제외하세요. 같은 환불은 한 번만 반영하세요.'
      ),
      buildClassifyIntroBox()
    );
    const actionDefs = [
      { label: '별개로 반영', choice: '반영' },
      { label: '중복으로 제외', choice: '제외' },
      { label: '다시 확인', choice: '보류' },
    ];
    row.checks.forEach((check, idx) => {
      const item = makeEl(doc, 'div', 'rev-flow-check-item');
      const info = makeEl(doc, 'div', 'rev-flow-check-info');
      const meta = makeEl(doc, 'div', 'rev-flow-check-meta');
      const stateCls =
        check.choice === '보류' ? 'rev-flow-check-state is-pending' : 'rev-flow-check-state';
      meta.append(
        makeEl(doc, 'span', 'rev-flow-check-seq', `${idx + 1}번`),
        makeEl(doc, 'span', 'rev-flow-check-date', check.date || '날짜 미상'),
        makeEl(doc, 'span', 'rev-flow-check-kind', check.kind),
        makeEl(doc, 'strong', 'rev-flow-check-amt', formatDecimalMoney(check.amount, cur)),
        makeEl(doc, 'span', stateCls, check.choice),
        ...renderCheckUseBadges(check)
      );
      const reasonEl = makeEl(
        doc,
        'p',
        'rev-flow-check-reason',
        check.reason || '같은 금액 내역이 있어 확인이 필요합니다.'
      );
      info.append(meta, reasonEl);

      const actions = makeEl(doc, 'div', 'rev-flow-check-actions');
      for (const def of actionDefs) {
        const isSelected = check.choice === def.choice;
        const btn = makeEl(doc, 'button', 'rev-btn', def.label);
        btn.type = 'button';
        if (isSelected) {
          btn.disabled = true;
        }
        decorateCheckResolveBtn(btn, check, idx, cur, def);
        btn.addEventListener('click', () => {
          onResolveFlowCheck(flow, check, def.choice, btn);
        });
        actions.append(btn);
      }

      item.append(info, actions, buildCheckClassifyControls(flow, check, idx, cur));
      checksWrap.append(item);
    });
    return checksWrap;
  }

  return {
    syncPendingRules, buildChecks, formatPersonalSubText, formatUnknownSubText, appendFlowClassificationNotes,
  };
}
