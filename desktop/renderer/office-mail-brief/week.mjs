import { readWeek, isTestMail } from './format.mjs';

export function appendWeek(sec, { rep, sc, el, num, busy, btn }) {
  const week = readWeek(rep);
  const weekHolder = sc && typeof sc.briefWeek === 'object' && sc.briefWeek ? sc.briefWeek : readWeek;
  let weekMem = weekHolder._weekMem;
  if (!weekMem) {
    weekMem = { key: '', open: false, el: null };
    try { Object.defineProperty(weekHolder, '_weekMem', { value: weekMem, configurable: true }); } catch {}
  }
  if (week) {
    const isWeekOpen = d => Boolean(d && (typeof d.open === 'boolean' ? d.open : (typeof d.hasAttribute === 'function' && d.hasAttribute('open'))));
    const stamp = [
      rep.id, rep.reportId, rep.generatedAt, rep.createdAt,
      rep.scannedAt, rep.checkedAt, rep.ranAt, rep.at, rep.when, rep.time, rep.timestamp
    ].map(v => (v == null ? '' : String(v).trim())).filter(Boolean).join('|');
    const ids = Array.isArray(rep.items)
      ? rep.items.map(i => String(i?.id ?? '')).sort().join('\x1f')
      : '';
    const wk = !stamp && !ids ? [week.inquiries, week.replies, week.quotes, week.overdue, week.chase].join(',') : '';
    const scope = String(sc?.briefWeekScope ?? sc?.departmentId ?? '');
    const rKey = [scope, stamp, String(rep.query ?? ''), String(rep.summary ?? ''), ids, wk].join('\x1e');
    if (weekMem.key === rKey) {
      if (weekMem.el) weekMem.open = isWeekOpen(weekMem.el);
    } else {
      weekMem.key = rKey;
      weekMem.open = false;
    }
    const weekBox = el('details', 'ar-brief-week');
    if (weekMem.open) {
      weekBox.setAttribute('open', '');
      weekBox.open = true;
    }
    weekMem.el = weekBox;
    if (typeof weekBox.addEventListener === 'function') {
      weekBox.addEventListener('toggle', () => {
        if (weekMem.el === weekBox && weekMem.key === rKey) weekMem.open = isWeekOpen(weekBox);
      });
    }
    const prevSumFocused = Boolean(weekMem.sumEl && globalThis.document?.activeElement === weekMem.sumEl);
    const weekSum = el('summary', 'ar-brief-weeksum', '주간 결산');
    weekSum.dataset.fxF = 'ar-brief-weeksum';
    weekSum.setAttribute('data-fx-f', 'ar-brief-weeksum');
    weekSum.tabIndex = 0;
    weekSum.setAttribute('tabindex', '0');
    weekSum.style.display = 'list-item';
    weekSum.style.cursor = 'pointer';
    weekSum.style.width = '100%';
    weekSum.style.maxWidth = '100%';
    weekSum.style.minHeight = '44px';
    weekSum.style.padding = '10px 12px';
    weekSum.style.boxSizing = 'border-box';
    weekSum.style.lineHeight = '1.4';
    weekSum.style.userSelect = 'none';
    weekMem.sumEl = weekSum;
    if (typeof weekSum.addEventListener === 'function') {
      weekSum.addEventListener('focus', () => {
        weekSum.style.outline = '2px solid CanvasText';
        weekSum.style.outlineOffset = '2px';
      });
      weekSum.addEventListener('blur', () => {
        weekSum.style.outline = '';
        weekSum.style.outlineOffset = '';
      });
      weekSum.addEventListener('keydown', e => {
        if (!e || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
          if (typeof e.preventDefault === 'function') e.preventDefault();
          if (e.repeat) return;
          const nextOpen = !isWeekOpen(weekBox);
          if (nextOpen) {
            weekBox.setAttribute('open', '');
            weekBox.open = true;
          } else {
            if (typeof weekBox.removeAttribute === 'function') weekBox.removeAttribute('open');
            weekBox.open = false;
          }
          if (weekMem.el === weekBox && weekMem.key === rKey) weekMem.open = nextOpen;
          if (typeof weekSum.focus === 'function') weekSum.focus();
        }
      });
    }
    if (prevSumFocused && typeof globalThis.queueMicrotask === 'function') {
      globalThis.queueMicrotask(() => {
        if (weekMem.sumEl === weekSum && globalThis.document?.activeElement === globalThis.document?.body && typeof weekSum.focus === 'function') {
          weekSum.focus();
        }
      });
    }
    const weekDl = el('dl', 'ar-sumrow ar-brief-sumrow');
    weekDl.style.marginTop = '8px';
    const weekEntries = [
      ['문의 대화', week.inquiries, ''],
      ['답장 필요', week.replies, week.replies > 0 ? 'is-need' : ''],
      ['진행 중인 견적', week.quotes, week.quotes > 0 ? 'is-need' : ''],
      ['기한 지난 대화', week.overdue, week.overdue > 0 ? 'is-urgent' : ''],
      ['후속 연락', week.chase, week.chase > 0 ? 'is-wait' : '']
    ];
    for (const [label, cnt, tone] of weekEntries) {
      const cell = el('div', 'ar-brief-stat' + (tone ? ' ' + tone : ''));
      cell.append(el('dt', '', label));
      const dd = el('dd', '');
      dd.append(num(cnt + '건'));
      cell.append(dd);
      weekDl.append(cell);
    }
    const weekNote = el(
      'p',
      'ar-brief-privacy',
      '다섯 항목 모두 대화 단위입니다. 최근 7일 동안 받은 문의와 남은 일을 대화별로 세며, 한 대화에 같은 항목의 일이 두 건이어도 한 번만 셉니다. 대화 하나가 여러 항목에 들어갈 수 있습니다. 현재 보고에 나온 최근 7일의 대화만 세며 옛 보고에서 넘어온 치프 할 일은 제외합니다.'
    );
    weekNote.style.margin = '6px 0 0';
    weekBox.append(weekSum, weekDl, weekNote);
    const rawEval = rep && typeof rep.evaluation === 'object' && rep.evaluation && !Array.isArray(rep.evaluation) ? rep.evaluation : null;
    if (rawEval) {
      const toCnt = v => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0);
      const validMin = v => typeof v === 'number' && Number.isSafeInteger(v) && v >= 1 && v <= 1440;
      const evalBox = el('div', 'ar-brief-eval'), evalDl = el('dl', 'ar-brief-eval-stats');
      if (evalBox.style) Object.assign(evalBox.style, { marginTop: '10px', paddingTop: '10px', borderTop: '1px solid rgba(128,128,128,0.25)' });
      if (evalDl.style) Object.assign(evalDl.style, { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(108px, 1fr))', gap: '8px', margin: '6px 0 0' });
      const addStat = (label, cnt) => {
        const cell = el('div', 'ar-brief-eval-stat'), dd = el('dd', '');
        dd.append(num(cnt + '건'));
        cell.append(el('dt', '', label), dd);
        evalDl.append(cell);
      };
      if (rep.partial || rawEval.partial) {
        const pMsg = el('p', 'ar-brief-privacy', '일부 메일만 확인된 불완전한 보고이므로 보완·교정 집계와 소요 시간 비교는 표시하지 않습니다.');
        if (pMsg.style) pMsg.style.margin = '0';
        addStat('읽기 누락', toCnt(rawEval.unread));
        evalBox.append(pMsg, evalDl);
      } else {
        for (const [lbl, cnt] of [['보완한 누락', toCnt(rawEval.missed)], ['그 밖의 교정', toCnt(rawEval.corrected)], ['읽기 누락', toCnt(rawEval.unread)]]) addStat(lbl, cnt);
        evalBox.append(evalDl);
        const advice = typeof rawEval.advice === 'string' ? rawEval.advice.trim() : '';
        if (advice) {
          const advP = el('p', 'ar-brief-privacy', `추천: ${advice}`);
          if (advP.style) Object.assign(advP.style, { margin: '6px 0 0', overflowWrap: 'anywhere' });
          evalBox.append(advP);
        }
        const savedM = validMin(rawEval.manual) ? rawEval.manual : null, savedA = validMin(rawEval.assisted) ? rawEval.assisted : null;
        const cmpText = savedM !== null && savedA !== null
          ? (savedM > savedA ? `실측 비교: 수동 ${savedM}분 → 솔리오 사용 ${savedA}분 (${savedM - savedA}분 단축)`
            : savedA > savedM ? `실측 비교: 수동 ${savedM}분 → 솔리오 사용 ${savedA}분 (${savedA - savedM}분 늘어남)`
            : `실측 비교: 수동 ${savedM}분 · 솔리오 사용 ${savedA}분 (차이 0분)`)
          : '같은 범위(최근 7일 대화, 치프 할 일 제외)의 수동 및 솔리오 사용 실측 시간을 1~1440분 정수로 입력해 비교할 수 있습니다.';
        const cmpP = el('p', 'ar-brief-privacy', cmpText);
        if (cmpP.style) Object.assign(cmpP.style, { margin: '6px 0 0', overflowWrap: 'anywhere' });
        const localKey = typeof rep.localKey === 'string' && /^[0-9a-f]{64}$/.test(rep.localKey) ? rep.localKey : '';
        const mSig = `${localKey}:${savedM ?? ''}:${savedA ?? ''}`;
        let mMem = weekHolder._measureMem;
        if (!mMem || mMem.sig !== mSig) {
          mMem = { sig: mSig, m: savedM !== null ? String(savedM) : '', a: savedA !== null ? String(savedA) : '' };
          try { Object.defineProperty(weekHolder, '_measureMem', { value: mMem, configurable: true, writable: true }); } catch {}
        }
        const idSuf = localKey ? localKey.slice(0, 10) : 'none';
        const mkIn = (lbl, fid, val) => {
          const w = el('label', ''), inp = el('input', 'oss-input');
          w.htmlFor = fid; w.setAttribute?.('for', fid);
          if (w.style) Object.assign(w.style, { display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' });
          Object.assign(inp, { id: fid, type: 'number', inputMode: 'numeric', min: '1', max: '1440', step: '1', value: val, disabled: busy || !localKey });
          if (inp.style) inp.style.width = '84px';
          w.append(el('span', '', lbl), inp);
          return [w, inp];
        };
        const [mWrap, mIn] = mkIn('수동 실측 (분)', `ar-brief-man-${idSuf}`, mMem.m);
        const [aWrap, aIn] = mkIn('솔리오 사용 실측 (분)', `ar-brief-ast-${idSuf}`, mMem.a);
        let curMark = '__ar_m_arg__';
        const saveBtn = btn('실측 저장', 'ar-brief-measure', curMark, 'oss-ghost ar-brief-accent', busy || !localKey);
        const argAttr = (saveBtn.attributes && Array.from(saveBtn.attributes).find(a => a.value === curMark)?.name) || '';
        const sync = () => {
          mMem.m = mIn.value; mMem.a = aIn.value;
          const next = `${localKey}|${mIn.validity?.badInput ? '!' : String(mIn.value ?? '').trim()}|${aIn.validity?.badInput ? '!' : String(aIn.value ?? '').trim()}`;
          if (argAttr) saveBtn.setAttribute?.(argAttr, next);
          else {
            if (saveBtn.dataset) for (const k of Object.keys(saveBtn.dataset)) if (saveBtn.dataset[k] === curMark) saveBtn.dataset[k] = next;
            saveBtn.setAttribute?.('data-arg', next);
          }
          curMark = next;
        };
        sync();
        for (const inp of [mIn, aIn]) {
          inp.addEventListener?.('input', e => { if (!e?.isComposing) sync(); });
          inp.addEventListener?.('compositionend', sync);
          inp.addEventListener?.('change', sync);
          inp.addEventListener?.('keydown', e => { if (!e?.isComposing && e?.keyCode !== 229 && e?.key === 'Enter') { e.preventDefault?.(); sync(); if (!saveBtn.disabled) saveBtn.click?.(); } });
        }
        saveBtn.addEventListener?.('click', sync, true);
        const clrBtn = btn('실측 지우기', 'ar-brief-measure-clear', localKey, 'oss-ghost', busy || !localKey || (rawEval.manual == null && rawEval.assisted == null));
        const formRow = el('div', 'ar-brief-measure-row');
        if (formRow.style) Object.assign(formRow.style, { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginTop: '8px' });
        formRow.append(mWrap, aWrap, saveBtn, clrBtn);
        evalBox.append(cmpP, formRow);
      }
      weekBox.append(evalBox);
    }
    sec.append(weekBox);
  } else {
    weekMem.key = '';
    weekMem.open = false;
    weekMem.el = null;
    const rawEval = rep && typeof rep.evaluation === 'object' && rep.evaluation && !Array.isArray(rep.evaluation) ? rep.evaluation : null;
    if (rawEval && (rep.partial || rawEval.partial)) {
      const unread = typeof rawEval.unread === 'number' && Number.isSafeInteger(rawEval.unread) && rawEval.unread >= 0 ? rawEval.unread : 0;
      const pBox = el('div', 'ar-brief-eval is-partial'), pDl = el('dl', 'ar-brief-eval-stats'), cell = el('div', 'ar-brief-eval-stat'), dd = el('dd', '');
      if (pBox.style) Object.assign(pBox.style, { marginTop: '8px', padding: '10px 12px', border: '1px solid rgba(128,128,128,0.25)' });
      if (pDl.style) pDl.style.margin = '6px 0 0';
      dd.append(num(unread + '건'));
      cell.append(el('dt', '', '읽기 누락'), dd);
      pDl.append(cell);
      pBox.append(el('p', 'ar-brief-estline', '일부 메일만 확인된 불완전한 보고이므로 보완·교정 집계와 소요 시간 비교는 표시하지 않습니다.'), pDl);
      sec.append(pBox);
    }
  }
  return weekHolder;
}

export function appendContacts(sec, { rep, sc, el, busy, btn }, items, weekHolder) {
  const rawContacts = Array.isArray(rep?.contacts) ? rep.contacts : [];
  if (rawContacts.length) {
    const itemById = new Map();
    for (const it of (Array.isArray(items) ? items : (Array.isArray(rep?.items) ? rep.items : []))) {
      const id = it && typeof it === 'object' && !isTestMail(it) ? String(it.id ?? '').trim() : '';
      if (id && !itemById.has(id)) itemById.set(id, it);
    }
    const contactGroups = [], usedIds = new Set(), usedParties = new Set();
    for (const entry of rawContacts) {
      const party = entry && typeof entry === 'object' && typeof entry.party === 'string' ? entry.party.trim() : '';
      if (!party || usedParties.has(party) || !Array.isArray(entry.ids)) continue;
      const rows = [], localIds = new Set();
      for (const rawId of entry.ids) {
        const id = String(rawId ?? '').trim();
        if (!id || localIds.has(id) || usedIds.has(id) || !itemById.has(id)) continue;
        localIds.add(id);
        rows.push(itemById.get(id));
      }
      if (rows.length >= 2) {
        usedParties.add(party);
        for (const id of localIds) usedIds.add(id);
        contactGroups.push([party, rows]);
      }
    }
    if (contactGroups.length) {
      const cKey = contactGroups.map(([p, rs]) => `${p}:${rs.map(r => String(r.id)).join(',')}`).join('|');
      let cMem = weekHolder._contactMem;
      if (!cMem) { cMem = { key: '', open: false }; try { Object.defineProperty(weekHolder, '_contactMem', { value: cMem, configurable: true }); } catch {} }
      if (cMem.key !== cKey) { cMem.key = cKey; cMem.open = false; }
      const cBox = el('details', 'ar-brief-contacts'), cSum = el('summary', 'ar-brief-week-sum');
      if (cBox.style) Object.assign(cBox.style, { marginTop: '8px', paddingTop: '8px', borderTop: '1px solid rgba(128,128,128,0.25)' });
      if (cMem.open) { cBox.open = true; cBox.setAttribute?.('open', ''); }
      cBox.addEventListener?.('toggle', () => { cMem.open = Boolean(typeof cBox.open === 'boolean' ? cBox.open : cBox.hasAttribute?.('open')); });
      cSum.append(el('span', '', '고객별 대화'));
      cBox.append(cSum);
      for (const [party, rows] of contactGroups) {
        const grp = el('div', 'ar-brief-contact-group'), head = el('strong', 'ar-brief-gname', party), ul = el('ul', 'ar-brief-contact-list');
        if (grp.style) Object.assign(grp.style, { marginTop: '8px', paddingTop: '6px', borderTop: '1px solid rgba(128,128,128,0.18)' });
        if (head.style) Object.assign(head.style, { display: 'block', overflowWrap: 'anywhere' });
        if (ul.style) Object.assign(ul.style, { listStyle: 'none', margin: '6px 0 0', padding: '0' });
        for (const it of rows) {
          const itemId = String(it.id).trim(), rawD = it.date ?? it.receivedAt ?? it.sentAt ?? it.at ?? it.when ?? it.time ?? '';
          const fmtYmd = dt => Number.isFinite(dt.getTime()) ? `${String(dt.getFullYear()).padStart(4, '0')}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}` : '';
          const ds = rawD instanceof Date ? fmtYmd(rawD) : typeof rawD === 'number' ? (Number.isFinite(rawD) ? fmtYmd(new Date(rawD)) : '') : String(rawD).trim();
          const dm = /^([0-9]{4})[-/.](0?[1-9]|1[0-2])[-/.](0?[1-9]|[12][0-9]|3[01])[.]?$/.exec(ds);
          const dateTxt = (dm ? `${dm[1]}-${dm[2].padStart(2, '0')}-${dm[3].padStart(2, '0')}` : /[0-9]{4}/.test(ds) && /[0-9]{1,2}:[0-9]{2}/.test(ds) ? (fmtYmd(new Date(ds)) || ds) : ds) || '날짜 미상';
          const subj = String(it.subject ?? it.title ?? '').replace(/[ \t\r\n]+/g, ' ').trim() || '(제목 없음)';
          const stat = String(it.status ?? it.state ?? '').replace(/[ \t\r\n]+/g, ' ').trim() || '확인';
          const isCur = !sc.briefFilter && String(sc.briefId ?? '') === itemId, li = el('li', '');
          if (li.style) li.style.marginTop = '4px';
          const jBtn = btn(`${dateTxt} · ${subj} · ${stat}`, 'ar-brief-contact', itemId, 'oss-ghost' + (isCur ? ' ar-brief-accent' : ''), busy);
          if (isCur) jBtn.setAttribute?.('aria-current', 'true');
          if (jBtn.style) Object.assign(jBtn.style, { display: 'block', width: '100%', maxWidth: '100%', height: 'auto', minHeight: '34px', paddingTop: '6px', paddingBottom: '6px', lineHeight: '1.4', textAlign: 'left', whiteSpace: 'normal', overflowWrap: 'anywhere' });
          li.append(jBtn);
          ul.append(li);
        }
        grp.append(head, ul);
        cBox.append(grp);
      }
      sec.append(cBox);
    }
  }
}

export function appendIssues(sec, { rep, el }, originals) {
  /* 원문 확인 또는 구버전 미리보기 기반 요약 및 일부 조회 안내 */
  const issues = Array.isArray(rep.issues) ? rep.issues.map(s => String(s || '').trim()).filter(Boolean) : [];
  const invalidOriginals = rep?.originals != null && originals === null;
  const hasWarn = !!rep.partial || issues.length > 0 || invalidOriginals || (originals !== null && originals.missed > 0);
  const issueBox = el('div', 'ar-brief-issues' + (hasWarn ? ' is-warn' : ''));
  if (originals) {
    if (originals.total === 0 && originals.read === 0) {
      if (rep.partial) {
        issueBox.append(el('p', 'ar-brief-estline', '일부 메일만 확인된 결과입니다.'));
      }
    } else {
      const origLead = originals.missed > 0
        ? (rep.partial
            ? `메일 본문 ${originals.total}건 중 ${originals.read}건을 확인했습니다.`
            : `메일 본문 ${originals.total}건 중 ${originals.read}건을 확인했으며 ${originals.missed}건은 본문을 확인하지 못했습니다.`)
        : (rep.partial
            ? `일부 메일만 확인된 결과로 메일 본문 ${originals.total}건 중 ${originals.read}건을 확인했습니다.`
            : `메일 본문 ${originals.total}건 중 ${originals.read}건을 확인했습니다.`);
      issueBox.append(
        el(
          'p',
          'ar-brief-estline',
          `${origLead} 한 대화에 답장과 직접 할 일이 함께 있을 수 있습니다. 원문 대신 짧은 분류 이유만 표시하므로 일정과 금액은 원문 보기로 확인해 주세요.`
        ),
        el(
          'p',
          'ar-brief-estline',
          '받은편지함과 보낸편지함을 확인합니다. Gmail은 같은 대화의 보관 메일도 포함합니다.'
        )
      );
    }
  } else if (invalidOriginals) {
    issueBox.append(
      el(
        'p',
        'ar-brief-estline',
        rep.partial
          ? '일부 메일만 확인된 결과입니다. 원문 확인 건수를 확인할 수 없습니다. 다시 조회해 주세요.'
          : '원문 확인 건수를 확인할 수 없습니다. 다시 조회해 주세요.'
      )
    );
  } else {
    issueBox.append(
      el(
        'p',
        'ar-brief-estline',
        rep.partial
          ? '일부 메일만 확인된 결과입니다. 일정과 금액은 원문 보기로 확인해 주세요.'
          : '미리보기 기반 요약이므로 일정과 금액은 원문 보기로 확인해 주세요.'
      )
    );
  }
  if (issues.length) {
    const issueUl = el('ul', 'ar-brief-issuelist');
    for (const line of issues) issueUl.append(el('li', '', line));
    issueBox.append(issueUl);
  }
  if (!(originals && originals.total === 0 && originals.read === 0) || rep.partial || issues.length) {
    sec.append(issueBox);
  }
  return invalidOriginals;
}
