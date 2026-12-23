export function createDraftFocus(sc, rep, draftScope) {
  const resolveBriefDraftSession = curRep => {
    const lk = typeof curRep?.localKey === 'string' ? curRep.localKey.trim() : '';
    if (lk) return lk;
    const scope = typeof draftScope === 'string' ? draftScope.trim() : String(draftScope ?? '').trim();
    return scope || 'brief-local';
  };
  const setDraftDataAttr = (node, prop, attr, val) => {
    if (!node) return;
    if (node.dataset) node.dataset[prop] = val;
    if (typeof node.setAttribute === 'function') node.setAttribute(attr, val);
  };
  const getDraftDataAttr = (node, prop, attr) => {
    if (!node) return '';
    if (node.dataset && node.dataset[prop] !== undefined && node.dataset[prop] !== null) {
      return String(node.dataset[prop]);
    }
    if (typeof node.getAttribute === 'function') {
      const v = node.getAttribute(attr);
      return v === null || v === undefined ? '' : String(v);
    }
    return '';
  };
  const openDraftDetailsParents = node => {
    for (let p = node && (node.parentElement || node.parentNode); p; p = p.parentElement || p.parentNode) {
      if (String(p.tagName || p.nodeName || '').toUpperCase() === 'DETAILS') {
        if (!p.open) p.open = true;
        if (typeof p.setAttribute === 'function' && (typeof p.hasAttribute !== 'function' || !p.hasAttribute('open'))) {
          p.setAttribute('open', '');
        }
      }
    }
  };
  const readActiveBriefDraft = docRef => {
    const act = docRef && docRef.activeElement ? docRef.activeElement : null;
    if (!act || String(act.tagName || act.nodeName || '').toUpperCase() !== 'TEXTAREA') return null;
    const prevSession = getDraftDataAttr(act, 'briefSession', 'data-brief-session');
    const prevKind = getDraftDataAttr(act, 'briefKind', 'data-brief-kind');
    const prevId = getDraftDataAttr(act, 'briefId', 'data-brief-id');
    if (!prevSession || !prevKind || !prevId) return null;
    const prevFxKey = getDraftDataAttr(act, 'fxF', 'data-fx-f');
    if (act.__briefFocusSnap && typeof act.__briefFocusSnap === 'object') {
      return {
        session: prevSession,
        kind: prevKind,
        id: prevId,
        fxKey: prevFxKey,
        ...act.__briefFocusSnap,
      };
    }
    let selStart = null;
    let selEnd = null;
    let selDir = 'none';
    let scrollTop = null;
    try {
      if (typeof act.selectionStart === 'number' && Number.isFinite(act.selectionStart)) selStart = act.selectionStart;
      if (typeof act.selectionEnd === 'number' && Number.isFinite(act.selectionEnd)) selEnd = act.selectionEnd;
      if (act.selectionDirection === 'forward' || act.selectionDirection === 'backward' || act.selectionDirection === 'none') {
        selDir = act.selectionDirection;
      }
    } catch {}
    try {
      if (typeof act.scrollTop === 'number' && Number.isFinite(act.scrollTop)) scrollTop = act.scrollTop;
    } catch {}
    return {
      session: prevSession,
      kind: prevKind,
      id: prevId,
      fxKey: prevFxKey,
      selStart,
      selEnd,
      selDir,
      scrollTop,
    };
  };
  let checkedDraftDoc = typeof document !== 'undefined' && document ? document : null;
  let prevDraftFocus = checkedDraftDoc ? readActiveBriefDraft(checkedDraftDoc) : null;
  let prevDraftClaimed = false;
  const bindBriefDraftFocus = (area, draftKind, itemId) => {
    if (!area) return;
    if (!prevDraftFocus && area.ownerDocument && area.ownerDocument !== checkedDraftDoc) {
      checkedDraftDoc = area.ownerDocument;
      prevDraftFocus = readActiveBriefDraft(checkedDraftDoc);
    }
    const sessionStr = resolveBriefDraftSession(sc?.brief?.report || rep);
    const kindStr = draftKind === undefined || draftKind === null ? '' : String(draftKind);
    const idStr = itemId === undefined || itemId === null ? '' : String(itemId);
    if (!sessionStr || !kindStr || !idStr) return;
    const fxKey = `brief-draft:${encodeURIComponent(sessionStr)}:${encodeURIComponent(kindStr)}:${encodeURIComponent(idStr)}`;
    setDraftDataAttr(area, 'fxFresh', 'data-fx-fresh', '1');
    setDraftDataAttr(area, 'fxF', 'data-fx-f', fxKey);
    setDraftDataAttr(area, 'briefSession', 'data-brief-session', sessionStr);
    setDraftDataAttr(area, 'briefKind', 'data-brief-kind', kindStr);
    setDraftDataAttr(area, 'briefId', 'data-brief-id', idStr);
    if (
      prevDraftClaimed ||
      !prevDraftFocus ||
      prevDraftFocus.session !== sessionStr ||
      prevDraftFocus.kind !== kindStr ||
      prevDraftFocus.id !== idStr ||
      (prevDraftFocus.fxKey && prevDraftFocus.fxKey !== fxKey)
    ) {
      return;
    }
    prevDraftClaimed = true;
    const snap = {
      selStart: prevDraftFocus.selStart,
      selEnd: prevDraftFocus.selEnd,
      selDir: prevDraftFocus.selDir,
      scrollTop: prevDraftFocus.scrollTop,
    };
    try {
      Object.defineProperty(area, '__briefFocusSnap', {
        value: snap,
        configurable: true,
        writable: true,
      });
    } catch {}
    const hadOwnFocus = Object.prototype.hasOwnProperty.call(area, 'focus') && typeof area.focus === 'function';
    const ownFocusFn = hadOwnFocus ? area.focus : null;
    let wrappedFocus = false;
    try {
      Object.defineProperty(area, 'focus', {
        configurable: true,
        writable: true,
        value(...args) {
          openDraftDetailsParents(area);
          if (ownFocusFn) return ownFocusFn.apply(this, args);
          for (let p = Object.getPrototypeOf(area); p; p = Object.getPrototypeOf(p)) {
            const d = Object.getOwnPropertyDescriptor(p, 'focus');
            if (d && typeof d.value === 'function') return d.value.apply(this, args);
          }
          return undefined;
        },
      });
      wrappedFocus = true;
    } catch {}
    queueMicrotask(() => {
      try { delete area.__briefFocusSnap; } catch {}
      if (wrappedFocus) {
        try {
          if (hadOwnFocus && ownFocusFn) area.focus = ownFocusFn;
          else delete area.focus;
        } catch {}
      }
      if (area.isConnected === false) return;
      if (resolveBriefDraftSession(sc?.brief?.report || rep) !== sessionStr) return;
      const docRef = area.ownerDocument || (typeof document !== 'undefined' ? document : null);
      const curAct = docRef && docRef.activeElement ? docRef.activeElement : null;
      if (curAct && curAct !== area && curAct.isConnected !== false) {
        const isDocRoot = curAct === docRef.body || curAct === docRef.documentElement;
        const isHeadFallback = (curAct.dataset && curAct.dataset.fxHead != null) ||
          (typeof curAct.hasAttribute === 'function' && curAct.hasAttribute('data-fx-head'));
        const isSameKey = getDraftDataAttr(curAct, 'fxF', 'data-fx-f') === fxKey;
        if (!isDocRoot && !isHeadFallback && !isSameKey) return;
      }
      openDraftDetailsParents(area);
      if (typeof area.focus === 'function') {
        try {
          area.focus({ preventScroll: true });
        } catch {
          try { area.focus(); } catch {}
        }
      }
      const curVal = typeof area.value === 'string' ? area.value : '';
      const maxPos = curVal.length;
      if (snap.selStart !== null || snap.selEnd !== null) {
        const rawStart = typeof snap.selStart === 'number' && Number.isFinite(snap.selStart)
          ? snap.selStart
          : (typeof snap.selEnd === 'number' && Number.isFinite(snap.selEnd) ? snap.selEnd : maxPos);
        const rawEnd = typeof snap.selEnd === 'number' && Number.isFinite(snap.selEnd) ? snap.selEnd : rawStart;
        const start = Math.max(0, Math.min(maxPos, Math.trunc(rawStart)));
        const end = Math.max(start, Math.min(maxPos, Math.trunc(rawEnd)));
        const dir = snap.selDir === 'forward' || snap.selDir === 'backward' || snap.selDir === 'none'
          ? snap.selDir
          : 'none';
        if (typeof area.setSelectionRange === 'function') {
          try {
            area.setSelectionRange(start, end, dir);
          } catch {
            try { area.setSelectionRange(start, end); } catch {}
          }
        } else {
          try {
            area.selectionStart = start;
            area.selectionEnd = end;
            area.selectionDirection = dir;
          } catch {}
        }
      }
      if (typeof snap.scrollTop === 'number' && Number.isFinite(snap.scrollTop) && snap.scrollTop >= 0) {
        try { area.scrollTop = snap.scrollTop; } catch {}
      }
    });
  };
  return bindBriefDraftFocus;
}
