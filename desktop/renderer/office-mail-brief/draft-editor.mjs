import { isBriefHex64, clampBriefNoteText, readBriefPending, clearBriefPending, writeBriefPending } from './draft-state.mjs';
import { createDraftFocus } from './draft-focus.mjs';

export function createDraftEditor({ el, sc, rep }, { attachedLife, draftScope, draftMap }) {
  const VALID_BRIEF_NOTE_KINDS = new Set(['suggestion', 'personal', 'longwait', 'handoff:quote', 'handoff:order']);
  const briefNoteMap = (() => {
    if (!isBriefHex64(rep.localKey) || !Array.isArray(rep.notes)) return null;
    const map = new Map();
    for (const n of rep.notes) {
      if (!n || typeof n !== 'object' || Array.isArray(n)) continue;
      if (typeof n.id !== 'string' || !n.id || !VALID_BRIEF_NOTE_KINDS.has(n.kind)) continue;
      if (!isBriefHex64(n.token)) continue;
      if (typeof n.version !== 'number' || !Number.isSafeInteger(n.version) || n.version < 0) continue;
      if (n.text !== undefined && n.text !== null && typeof n.text !== 'string') continue;
      const key = JSON.stringify([n.kind, n.id]);
      if (map.has(key)) continue;
      map.set(key, {
        id: n.id,
        kind: n.kind,
        token: n.token,
        version: n.version,
        hasText: typeof n.text === 'string',
        text: typeof n.text === 'string' ? clampBriefNoteText(n.text) : null,
      });
    }
    return map;
  })();
  const findBriefNote = (kind, id) => {
    if (!briefNoteMap || !kind || !id) return null;
    return briefNoteMap.get(JSON.stringify([String(kind), String(id)])) || null;
  };

  const bindBriefDraftFocus = createDraftFocus(sc, rep, draftScope);
  const makeEditableDraft = (labelText, valText, draftKind = '', itemId = '') => {
    const baseText = String(valText ?? '');
    const noteSlot = findBriefNote(draftKind, itemId);
    const wrap = el('div', 'ar-brief-draft-wrap');
    wrap.style.width = '100%';
    wrap.style.maxWidth = '100%';
    wrap.style.minWidth = '0';
    wrap.style.boxSizing = 'border-box';

    const draftKey = draftMap
      ? JSON.stringify([draftScope, String(draftKind), String(itemId), baseText])
      : '';
    const savedVal = draftMap && draftKey && draftMap.has(draftKey) ? draftMap.get(draftKey) : baseText;
    const area = el('textarea', 'fx-in ar-brief-suggest-in');
    area.setAttribute('aria-label', labelText);
    bindBriefDraftFocus(area, draftKind, itemId);
    area.wrap = 'soft';
    area.style.display = 'block';
    area.style.width = '100%';
    area.style.maxWidth = '100%';
    area.style.height = 'auto';
    area.style.minHeight = '6.5rem';
    area.style.boxSizing = 'border-box';
    area.style.marginTop = '6px';
    area.style.whiteSpace = 'pre-wrap';
    area.style.overflowWrap = 'anywhere';
    area.style.font = 'inherit';
    area.style.lineHeight = '1.5';
    area.style.padding = '10px 12px';
    area.style.resize = 'vertical';
    let protoDesc = null;
    for (let p = Object.getPrototypeOf(area); p && !protoDesc; p = Object.getPrototypeOf(p)) {
      protoDesc = Object.getOwnPropertyDescriptor(p, 'value');
    }

    if (noteSlot) {
      let slotVer = noteSlot.version;
      let slotHasText = noteSlot.hasText;
      let slotText = noteSlot.text;
      if (Array.isArray(rep.notes)) {
        for (const peer of rep.notes) {
          if (!peer || typeof peer !== 'object' || Array.isArray(peer)) continue;
          if (peer.kind !== noteSlot.kind || peer.token !== noteSlot.token || typeof peer.id !== 'string' || !peer.id) continue;
          if (typeof peer.version !== 'number' || !Number.isSafeInteger(peer.version) || peer.version <= slotVer) continue;
          if (peer.text !== undefined && peer.text !== null && typeof peer.text !== 'string') continue;
          slotVer = peer.version;
          slotHasText = typeof peer.text === 'string';
          slotText = slotHasText ? clampBriefNoteText(peer.text) : null;
        }
      }
      const noteStateKey = JSON.stringify(['note', draftScope, String(rep.localKey), noteSlot.kind, noteSlot.token, baseText]);
      let state = draftMap ? draftMap.get(noteStateKey) : null;
      if (!state) {
        const sessionKey = String(rep.localKey);
        const initServerText = slotHasText ? slotText : null;
        let initVer = slotVer;
        let initTarget = initServerText;
        let initCur = slotHasText ? slotText : baseText;
        let initForceNull = false;
        let initError = false;
        const pending = readBriefPending(sessionKey, noteSlot.kind, noteSlot.token);
        if (pending) {
          const differs = pending.forceNull
            ? initServerText !== null
            : (pending.targetText !== null && pending.targetText !== initServerText && !(initServerText === null && pending.targetText === baseText));
          if (differs) {
            const canAdvance = (slotVer === pending.baseVersion && initServerText === pending.serverText)
              || (pending.hasSent && slotVer > pending.baseVersion && initServerText === pending.sentText);
            initVer = canAdvance ? slotVer : pending.baseVersion;
            initTarget = pending.forceNull ? null : pending.targetText;
            initCur = pending.forceNull && pending.targetText === null ? baseText : pending.curText;
            initForceNull = Boolean(pending.forceNull);
            initError = true;
          } else {
            clearBriefPending(sessionKey, noteSlot.kind, noteSlot.token);
          }
        }
        state = {
          session: sessionKey, id: noteSlot.id, kind: noteSlot.kind, token: noteSlot.token, version: initVer,
          serverText: initServerText, targetText: initTarget, curText: initCur,
          forceNull: initForceNull, inFlight: false, composing: false, error: initError, everSaved: slotHasText,
          ui: null, views: new Set(), saveFn: null, latestRep: rep,
        };
        if (draftMap) draftMap.set(noteStateKey, state);
      } else {
        state.id = noteSlot.id;
        state.latestRep = rep;
        const hasFocused = state.views && [...state.views].some(v => v.area && v.area.isConnected !== false && typeof document !== 'undefined' && document.activeElement === v.area);
        if (state.composing && !hasFocused) state.composing = false;
        if (slotVer > state.version && !state.inFlight && !state.forceNull && state.targetText === state.serverText) {
          const nextSrv = slotHasText ? slotText : null;
          state.version = slotVer;
          state.serverText = nextSrv;
          state.targetText = nextSrv;
          state.curText = slotHasText ? slotText : baseText;
          state.error = false;
          if (slotHasText) state.everSaved = true;
        } else if (!state.inFlight && !state.composing) {
          const pending = readBriefPending(state.session, state.kind, state.token);
          if (pending) {
            const nextSrv = slotHasText ? slotText : null;
            if (pending.hasSent && slotVer > state.version && nextSrv === pending.sentText) {
              state.version = slotVer;
              state.serverText = nextSrv;
              if (slotHasText) state.everSaved = true;
            }
            state.targetText = pending.forceNull ? null : pending.targetText;
            state.curText = pending.forceNull && pending.targetText === null ? baseText : pending.curText;
            state.forceNull = Boolean(pending.forceNull);
            if (state.forceNull ? nextSrv !== null : (state.targetText !== null && state.targetText !== nextSrv && !(nextSrv === null && state.targetText === baseText))) {
              state.error = true;
            } else {
              state.targetText = nextSrv;
              state.curText = slotHasText ? slotText : baseText;
              state.forceNull = false;
              state.error = false;
              clearBriefPending(state.session, state.kind, state.token);
            }
          }
        }
      }

      const displayVal = state.curText;
      area.maxLength = 4000;
      area.setAttribute('maxlength', '4000');
      area.rows = Math.min(10, Math.max(4, displayVal.split('\n').length));

      let internalWrite = false;
      let fallbackVal = displayVal;
      const rawGetVal = () => (
        protoDesc && typeof protoDesc.get === 'function'
          ? String(protoDesc.get.call(area) ?? '')
          : fallbackVal
      );
      const rawSetVal = v => {
        const s = String(v ?? '');
        fallbackVal = s;
        internalWrite = true;
        try {
          if (protoDesc && typeof protoDesc.set === 'function') protoDesc.set.call(area, s);
          else area.value = s;
        } finally {
          internalWrite = false;
        }
      };
      rawSetVal(displayVal);
      try {
        Object.defineProperty(area, 'value', {
          configurable: true,
          enumerable: true,
          get() { return rawGetVal(); },
          set(v) {
            const s = String(v ?? '');
            fallbackVal = s;
            if (protoDesc && typeof protoDesc.set === 'function') protoDesc.set.call(this, s);
            if (!internalWrite) {
              state.curText = state.composing ? s : clampBriefNoteText(s);
            }
          },
        });
      } catch {}

      const foot = el('div', 'ar-brief-note-bar');
      foot.style.display = 'flex';
      foot.style.flexWrap = 'wrap';
      foot.style.alignItems = 'center';
      foot.style.justifyContent = 'space-between';
      foot.style.gap = '6px 12px';
      foot.style.marginTop = '6px';
      foot.style.width = '100%';
      foot.style.maxWidth = '100%';
      foot.style.minWidth = '0';
      foot.style.boxSizing = 'border-box';

      const infoWrap = el('div', 'ar-brief-note-info');
      infoWrap.style.display = 'flex';
      infoWrap.style.flexWrap = 'wrap';
      infoWrap.style.alignItems = 'center';
      infoWrap.style.gap = '4px 10px';
      infoWrap.style.minWidth = '0';
      infoWrap.style.maxWidth = '100%';

      const hintEl = el('span', 'ar-brief-privacy ar-brief-draft-hint', '수정한 초안은 이 컴퓨터에 자동 임시저장됩니다.');
      hintEl.style.margin = '0';
      hintEl.style.maxWidth = '100%';
      hintEl.style.overflowWrap = 'anywhere';

      const statusEl = el('span', 'ar-brief-privacy ar-brief-note-status');
      statusEl.setAttribute('aria-live', 'polite');
      statusEl.setAttribute('aria-atomic', 'true');
      statusEl.style.margin = '0';
      statusEl.style.fontWeight = '600';
      statusEl.style.maxWidth = '100%';
      statusEl.style.overflowWrap = 'anywhere';

      infoWrap.append(hintEl, statusEl);

      const actWrap = el('div', 'ar-brief-note-actions');
      actWrap.style.display = 'flex';
      actWrap.style.flexWrap = 'wrap';
      actWrap.style.alignItems = 'center';
      actWrap.style.gap = '6px';
      actWrap.style.minWidth = '0';
      actWrap.style.maxWidth = '100%';

      const styleNoteBtn = b => {
        b.type = 'button';
        b.style.font = 'inherit';
        b.style.fontSize = '0.8125rem';
        b.style.lineHeight = '1.4';
        b.style.padding = '3px 8px';
        b.style.border = '1px solid currentColor';
        b.style.borderRadius = '0';
        b.style.background = 'transparent';
        b.style.color = 'inherit';
        b.style.maxWidth = '100%';
        b.style.overflowWrap = 'anywhere';
      };

      const retryBtn = el('button', 'oss-ghost ar-brief-note-retry', '다시 시도');
      styleNoteBtn(retryBtn);
      retryBtn.hidden = true;
      retryBtn.style.display = 'none';

      const clearBtn = el('button', 'oss-ghost ar-brief-note-clear', '수정한 초안 지우기');
      styleNoteBtn(clearBtn);

      actWrap.append(retryBtn, clearBtn);
      foot.append(infoWrap, actWrap);

      const hasPendingOrSaved = () => (
        state.serverText !== null
        || state.targetText !== null
        || state.forceNull
        || state.curText !== baseText
        || state.inFlight
        || state.error
      );

      const syncUI = () => {
        if (state.inFlight) {
          statusEl.textContent = '저장 중...';
        } else if (state.error) {
          statusEl.textContent = '자동 저장에 실패했습니다. 작성한 내용을 복사해 두고 다시 시도해 주세요.';
        } else if (state.everSaved || state.serverText !== null) {
          statusEl.textContent = '저장됨';
        } else {
          statusEl.textContent = '';
        }
        if (state.error && !state.inFlight) {
          retryBtn.hidden = false;
          retryBtn.style.display = 'inline-block';
          retryBtn.style.cursor = 'pointer';
        } else {
          retryBtn.hidden = true;
          retryBtn.style.display = 'none';
        }
        const canClear = hasPendingOrSaved();
        clearBtn.disabled = !canClear;
        if (!canClear) clearBtn.setAttribute('disabled', '');
        else clearBtn.removeAttribute('disabled');
        clearBtn.style.opacity = canClear ? '1' : '0.42';
        clearBtn.style.cursor = canClear ? 'pointer' : 'default';
      };
      if (attachedLife && typeof attachedLife.saveNote === 'function') state.saveFn = attachedLife.saveNote;
      const syncView = () => {
        if (!state.composing && rawGetVal() !== state.curText) {
          internalWrite = true;
          try {
            fallbackVal = state.curText;
            if (protoDesc && typeof protoDesc.set === 'function') protoDesc.set.call(area, state.curText);
            else area.value = state.curText;
          } finally {
            internalWrite = false;
          }
          area.rows = Math.min(10, Math.max(4, state.curText.split('\n').length));
        }
        syncUI();
      };
      if (state.views) {
        for (const v of [...state.views]) {
          if (v.area === area || v.area.isConnected === false) state.views.delete(v);
        }
        state.views.add({ area, sync: syncView });
      }
      state.ui = () => {
        if (!state.views) return syncUI();
        for (const v of [...state.views]) {
          if (v.area.isConnected === false) state.views.delete(v);
          else v.sync();
        }
      };
      syncUI();

      const needsWrite = () => state.forceNull || state.targetText !== state.serverText;

      const runSaveLoop = async () => {
        if (state.inFlight || state.composing || !needsWrite()) {
          if (state.ui) state.ui();
          return;
        }
        const saveFn = (attachedLife && typeof attachedLife.saveNote === 'function' ? attachedLife.saveNote : null) || state.saveFn;
        if (!saveFn) {
          state.error = true;
          if (state.ui) state.ui();
          return;
        }
        state.inFlight = true;
        state.error = false;
        if (state.ui) state.ui();
        try {
          while (!state.composing && needsWrite()) {
            const liveRep = sc?.brief?.report || state.latestRep || rep;
            if (liveRep && isBriefHex64(liveRep.localKey) && liveRep.localKey !== state.session) {
              state.inFlight = false;
              return;
            }
            let sendId = state.id;
            if (liveRep && liveRep.localKey === state.session && Array.isArray(liveRep.notes)) {
              if (!liveRep.notes.some(n => n && typeof n.id === 'string' && n.id === sendId && n.kind === state.kind && n.token === state.token)) {
                const alt = liveRep.notes.find(n => n && typeof n.id === 'string' && n.id && n.kind === state.kind && n.token === state.token);
                if (alt) sendId = state.id = alt.id;
              }
            }
            const sendingNull = state.forceNull && state.targetText === null;
            const sendText = sendingNull ? null : state.targetText;
            const sendVersion = state.version;
            writeBriefPending(state, baseText, { version: sendVersion, text: sendText });
            let res;
            try {
              res = await saveFn({ session: state.session, id: sendId, kind: state.kind, token: state.token, version: sendVersion, text: sendText });
            } catch {
              res = { ok: false, code: 'CALL_FAILED' };
            }
            const postRep = sc?.brief?.report;
            if ((res && res.stale === true) || (postRep && isBriefHex64(postRep.localKey) && postRep.localKey !== state.session)) {
              state.inFlight = false;
              return;
            }
            if (res && res.ok === true && typeof res.version === 'number' && Number.isSafeInteger(res.version) && res.version >= 0) {
              if (res.version < state.version) {
                writeBriefPending(state, baseText, false);
                break;
              }
              state.version = res.version;
              state.serverText = sendText;
              if (sendText === null && state.targetText === null) state.forceNull = false;
              state.everSaved = true;
              state.error = false;
              const settledText = state.serverText !== null ? state.serverText : baseText;
              if (!state.composing && !needsWrite() && state.curText === settledText) {
                clearBriefPending(state.session, state.kind, state.token);
              } else {
                writeBriefPending(state, baseText, false);
              }
            } else {
              writeBriefPending(state, baseText, false);
              state.error = true;
              break;
            }
          }
        } finally {
          state.inFlight = false;
          if (state.ui) state.ui();
        }
      };

      const applyUserEdit = (rawStr, isComp) => {
        state.composing = Boolean(isComp);
        if (state.composing) {
          state.curText = rawStr;
          writeBriefPending(state, baseText);
          if (state.ui) state.ui();
          return;
        }
        const nextStr = clampBriefNoteText(rawStr);
        if (rawStr !== nextStr) rawSetVal(nextStr);
        state.curText = nextStr;
        state.forceNull = false;
        if (state.serverText === null && !state.inFlight && nextStr === baseText) {
          state.targetText = null;
          state.error = false;
        } else {
          state.targetText = nextStr;
          if (state.targetText !== state.serverText || !state.inFlight) state.error = false;
        }
        writeBriefPending(state, baseText);
        area.rows = Math.min(10, Math.max(4, nextStr.split('\n').length));
        runSaveLoop();
      };

      if (typeof area.addEventListener === 'function') {
        area.addEventListener('compositionstart', () => {
          state.composing = true;
        });
        area.addEventListener('compositionend', e => {
          const v = e && e.target && typeof e.target.value === 'string' ? e.target.value : rawGetVal();
          applyUserEdit(String(v ?? ''), false);
        });
        area.addEventListener('input', e => {
          const v = e && e.target && typeof e.target.value === 'string' ? e.target.value : rawGetVal();
          const isComp = Boolean(
            state.composing
            || (e && (e.isComposing === true || e.inputType === 'insertCompositionText'))
          );
          applyUserEdit(String(v ?? ''), isComp);
        });
        area.addEventListener('change', e => {
          const v = e && e.target && typeof e.target.value === 'string' ? e.target.value : rawGetVal();
          applyUserEdit(String(v ?? ''), false);
        });
        area.addEventListener('blur', () => {
          if (state.composing) applyUserEdit(rawGetVal(), false);
        });
      }
      if (typeof retryBtn.addEventListener === 'function') {
        retryBtn.addEventListener('click', e => {
          if (e && typeof e.preventDefault === 'function') e.preventDefault();
          if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
          state.error = false;
          if (typeof area.focus === 'function') area.focus();
          runSaveLoop();
        });
      }
      if (typeof clearBtn.addEventListener === 'function') {
        clearBtn.addEventListener('click', e => {
          if (e && typeof e.preventDefault === 'function') e.preventDefault();
          if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
          if (!hasPendingOrSaved()) return;
          state.composing = false;
          state.error = false;
          state.curText = baseText;
          state.targetText = null;
          state.forceNull = true;
          writeBriefPending(state, baseText);
          rawSetVal(baseText);
          area.rows = Math.min(10, Math.max(4, baseText.split('\n').length));
          if (typeof area.focus === 'function') area.focus();
          runSaveLoop();
        });
      }

      wrap.append(area, foot);
      return wrap;
    }

    area.rows = Math.min(10, Math.max(4, savedVal.split('\n').length));
    area.value = savedVal;
    if (draftMap && draftKey) {
      const syncDraft = nextVal => {
        const str = String(nextVal ?? '');
        if (str === baseText) draftMap.delete(draftKey);
        else draftMap.set(draftKey, str);
      };
      let curVal = savedVal;
      try {
        if (protoDesc && typeof protoDesc.get === 'function' && typeof protoDesc.set === 'function') {
          Object.defineProperty(area, 'value', {
            configurable: true,
            enumerable: true,
            get() { return protoDesc.get.call(this); },
            set(v) {
              protoDesc.set.call(this, v);
              syncDraft(protoDesc.get.call(this));
            },
          });
        } else {
          Object.defineProperty(area, 'value', {
            configurable: true,
            enumerable: true,
            get() { return curVal; },
            set(v) {
              curVal = String(v ?? '');
              syncDraft(curVal);
            },
          });
        }
      } catch {}
      if (typeof area.addEventListener === 'function') {
        const onEdit = e => {
          const v = e && e.target && typeof e.target.value === 'string' ? e.target.value : area.value;
          curVal = String(v ?? '');
          syncDraft(curVal);
        };
        area.addEventListener('input', onEdit);
        area.addEventListener('change', onEdit);
      }
    }
    const keepHint = el(
      'p',
      'ar-brief-privacy ar-brief-draft-hint',
      '편집한 글은 이 보고를 보는 동안만 유지됩니다. 새로 조회하거나 나가기 전에 복사해 주세요.'
    );
    keepHint.style.margin = '6px 0 0';
    keepHint.style.maxWidth = '100%';
    keepHint.style.overflowWrap = 'anywhere';
    wrap.append(area, keepHint);
    return wrap;
  };

  return { findBriefNote, makeEditableDraft };
}
