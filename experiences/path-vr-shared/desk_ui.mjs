// Shared screen helpers for the six document-desk shifts (no DOM): wording, keyboard actions, headset panels,
// two line captions, the four progress chips, badge toasts and the closing card. Each workplace passes its own
// words from its src/<job>_ui.mjs. The hotel front desk has its own cinema_ui.mjs on top of ui_common.mjs.
import { captionPair, normalizeLang, tipNative } from './hint_lang.mjs?v=1';
import { BASE_VOICE_STATUS, VOICE_STUCK, PULSE_AT, propAction, propForKey, entryLabel, captionText, tensionLevel, newBadgeLabels, formatSeconds } from './ui_common.mjs?v=1';

export const RUSH_PHONE_AT = 0.6;

/** The rush mode phone rings once per listed case, past 60% of the waiting
 * patience, never over the microphone. Without a case list it rings for every case. */
export function shouldRingRushPhone({ modePhone = false, ratio = 0, waiting = false, speaking = false, rung = false, caseId = null, phoneCases = null } = {}) {
  if (Array.isArray(phoneCases) && !phoneCases.includes(caseId)) return false;
  return Boolean(modePhone && waiting && !speaking && !rung && ratio >= RUSH_PHONE_AT);
}

/** The waiting person presses once when patience runs out, never over the microphone. */
export function shouldTriggerImpatience({ ratio = 0, waiting = false, speaking = false } = {}) {
  return Boolean(waiting && !speaking && ratio >= 1);
}

/**
 * Build one workplace's screen helpers.
 *  steps: { doc, list, item } as in desk_state.mjs; actions, shortcuts ([code, key, prop] rows), hints: prop wording.
 *  requestAction, requestHintKey: the third case's paper is a customer request, so it has its own wording.
 *  wrongOrderText(order, caseId): the line shown when another order number was said.
 *  closingCountsAll: the closing words count as 4 / 4 instead of the lead's own chip.
 *  nativeTips: closing cards carry the expression in the hint language.
 */
export function defineDeskUi({
  steps,
  actions,
  shortcuts,
  hints,
  requestAction,
  requestHintKey = 'request',
  listTitles,
  chipNames,
  wrongOrderText,
  targetOrder,
  title,
  subtitle,
  rushLabel,
  rushOffer,
  docConfirm,
  completeTitle,
  approvedWord = '확정',
  caseDoneText = '응대를 마쳤어요',
  methodVoice = '직접 음성 안내',
  methodHand = '안내 카드 직접 전달',
  skipFallback = '안내 카드 건네기',
  closingCountsAll = false,
  nativeTips = true
}) {
  const { doc: DOC, list: LIST } = steps;
  const keys = Object.freeze(Object.fromEntries(shortcuts.map(([, key, prop]) => [key, prop])));
  const codes = Object.freeze(Object.fromEntries(shortcuts.map(([code, , prop]) => [code, prop])));
  const voiceStatus = Object.freeze({ ...BASE_VOICE_STATUS, 'wrong-order': wrongOrderText(targetOrder, 'c1') });

  /** Status line for a voice code; the wrong order line names the order actually confirmed. */
  function voiceStatusText(code, snap) {
    if (!code) return '';
    if (code === 'wrong-order' && snap?.approvedOrder) return wrongOrderText(snap.approvedOrder, snap.caseId);
    return voiceStatus[code] || '';
  }

  /** Hint line for a blocked prop touch in the given case. */
  function hintText(key, caseId) {
    if (key === DOC && caseId === 'c3') return hints[requestHintKey];
    return hints[key] || '';
  }

  // The monitor shows a different list for each case.
  function listTitle(caseId) {
    return listTitles[caseId] || listTitles.c1;
  }

  function propLabel(id, snap) {
    if (id === DOC && snap?.caseId === 'c3') return requestAction;
    return actions[id];
  }

  const currentPropAction = (snap) => propAction(snap, propLabel);
  const shortcutProp = (event, snap) => propForKey(event, snap, codes, keys);

  /** Two line caption: the Korean line as filmed, and under it the visitor's hint language (empty for
   * Korean). Same rules as captionText for when a line is shown at all. */
  function captionLines(snap, captionsOn, pilot, lang = 'ko') {
    const ko = captionText(snap, captionsOn, pilot);
    if (!ko) return { ko: '', native: '' };
    return captionPair(pilot.clips[snap.clip], normalizeLang(lang));
  }

  /** Four chips: the lead and the three cases; hidden on the title and closing card. While the lead gives
   * the closing words every case is done and the lead's chip is current again. */
  function progressChips(snap) {
    if (!snap || snap.phase === 'title' || snap.phase === 'complete' || !snap.chapter) return null;
    const closing = snap.phase === 'debrief_speak';
    const cur = snap.chapter - 1;
    const caseDone = snap.step === 'end';
    const chips = chipNames.map((name, i) => {
      if (closing) return { name, done: i > 0, now: i === 0 };
      return {
        name,
        done: i < cur || (i === cur && i > 0 && caseDone),
        now: i === cur
      };
    });
    return {
      label: closing ? `${chipNames.length} / ${chipNames.length}  ${chipNames[0]} 마무리` : `${snap.chapter} / ${chipNames.length}  ${chipNames[cur]}`,
      current: closing && closingCountsAll ? chipNames.length : snap.chapter,
      total: chipNames.length,
      chips
    };
  }

  /** One toast line: the newest badge, or a quiet line when a case is wrapped up. */
  function caseToast(prev, next, pilot) {
    const labels = newBadgeLabels(prev, next, pilot);
    const caseDone = next?.step === 'end' && prev?.phase !== next?.phase;
    if (labels.length) return { text: labels[labels.length - 1], badge: true, all: labels };
    if (caseDone) return { text: `${next.caseName} ${caseDoneText}`, badge: false, all: [] };
    return null;
  }

  function methodLabel(method, pilot) {
    if (method === 'voice') return pilot?.complete?.methodVoice || methodVoice;
    if (method === 'hand') return pilot?.complete?.methodHand || methodHand;
    return '';
  }

  /** Closing card content from state.buildDebrief(): one summary card for each of the three cases. With a
   * hint language on, each field expression also carries its meaning in that language. */
  function debriefView(debrief, pilot, lang = 'ko') {
    return {
      title: debrief.title,
      modeLabel: debrief.modeLabel,
      total: formatSeconds(debrief.totalSec),
      badges: debrief.badges.map((b) => b.label),
      cases: debrief.cases.map((c) => ({
        id: c.id,
        name: c.name,
        situation: c.situation,
        reaction: c.reaction,
        order: c.order ? `${approvedWord} ${c.order}${c.orderStatus ? ` ${c.orderStatus}` : ''}` : '',
        perks: c.perks.join(', '),
        time: c.elapsedSec === null ? '' : `소요 시간 ${formatSeconds(c.elapsedSec)}`,
        method: methodLabel(c.method, pilot),
        spoken: c.spokenLines,
        tip: c.tip,
        ...(nativeTips ? { tipNative: tipNative((pilot?.cases || []).find((k) => k.id === c.id), lang) } : {})
      })),
      altMode: debrief.mode === 'rush' ? 'standard' : 'rush',
      altModeLabel: debrief.mode === 'rush' ? '기본 근무로 돌아가기' : rushOffer
    };
  }

  /** Glass panel spec for the headset, or null when no control is needed. */
  function xrPanelSpec(snap, { pilot, debrief = null, voiceListening = false, voiceLive = '', voiceCode = null } = {}) {
    if (!snap) return null;
    if (snap.phase === 'title') {
      return {
        id: 'title',
        title,
        lines: [subtitle],
        buttons: [
          { id: 'mode-standard', label: '기본 근무', tone: snap.mode === 'standard' ? 'gold' : '' },
          { id: 'mode-rush', label: rushLabel, tone: snap.mode === 'rush' ? 'gold' : '' },
          { id: 'start', label: '출근하기', tone: 'gold' }
        ]
      };
    }
    if (snap[`${DOC}Open`] && snap.docCard) {
      const card = snap.docCard;
      return {
        id: DOC,
        title: card.title,
        lines: card.rows.map(([k, v]) => `${k}  ${v}`),
        buttons: [{ id: `${DOC}-ok`, label: card.confirm || docConfirm, tone: 'gold' }]
      };
    }
    if (snap[`${LIST}Open`]) {
      return {
        id: LIST,
        title: listTitle(snap.caseId),
        lines: [snap.orderHint?.text || ''],
        buttons: [
          ...snap.orders.map((o) => ({ id: `order-${o.no}`, label: entryLabel(o), tone: o.selectable ? '' : 'muted' })),
          ...(snap.perkOptions || []).map((p) => ({ id: `perk-${p.id}`, label: `${p.on ? '선택됨' : '미선택'}  ${p.label}`, tone: p.on ? 'gold' : '' }))
        ]
      };
    }
    if (snap.voiceOn) {
      return {
        id: snap.voiceKind === 'apology' ? 'apology' : 'voice',
        title: snap.voicePrompt,
        lines: [voiceLive || '', voiceStatusText(voiceCode, snap)].filter(Boolean),
        buttons: [
          { id: 'voice', label: voiceListening ? '말하기 마침' : '말하기 시작', tone: 'gold' },
          { id: 'voice-skip', label: String(snap.voiceSkipLabel || '').replace(/^마이크 없이\s*/, '') || skipFallback, tone: '' }
        ]
      };
    }
    if (snap.phase === 'complete') {
      const buttons = [
        { id: 'replay', label: '다시 체험하기', tone: 'gold' },
        snap.mode === 'rush'
          ? { id: 'replay-standard', label: '기본 근무로 돌아가기', tone: '' }
          : { id: 'replay-rush', label: rushOffer, tone: '' }
      ];
      const lines = [];
      if (debrief) {
        const total = formatSeconds(debrief.totalSec);
        const head = [debrief.modeLabel, total ? `총 ${total}` : ''].filter(Boolean).join('  ');
        if (head) lines.push(head);
        for (const c of debrief.cases || []) {
          const row = [c.name, c.order ? `${approvedWord} ${c.order}` : '', c.reaction].filter(Boolean).join('  ');
          if (row) lines.push(row);
        }
        if (debrief.badges.length) lines.push(debrief.badges.map((b) => b.label).join(', '));
      }
      return { id: 'complete', title: pilot?.complete?.title || completeTitle, lines, buttons };
    }
    return null;
  }

  return {
    VOICE_STATUS: voiceStatus, VOICE_STUCK, PROP_ACTIONS: Object.freeze({ ...actions }), PROP_SHORTCUTS: keys, PROP_CODES: codes,
    HINTS: Object.freeze({ ...hints }), LIST_TITLES: Object.freeze({ ...listTitles }), CHIPS: Object.freeze([...chipNames]),
    PULSE_AT, RUSH_PHONE_AT, voiceStatusText, hintText, listTitle, currentPropAction, shortcutProp, orderLabel: entryLabel,
    captionText, captionLines, progressChips, tensionLevel, shouldRingRushPhone, shouldTriggerImpatience, newBadgeLabels,
    caseToast, formatSeconds, debriefView, xrPanelSpec
  };
}
