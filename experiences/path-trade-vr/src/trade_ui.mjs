// Pure screen helpers for the export desk shift (no DOM): wording, keyboard actions, headset panels,
// captions, the two progress chips, the waiting pressure edge, badge toasts and the closing card.

export const VOICE_STATUS = Object.freeze({
  'mic-denied': '마이크를 쓸 수 없어요. 아래 버튼으로 이어가 주세요',
  'mic-missing': '마이크를 찾지 못했어요. 아래 버튼으로 이어가 주세요',
  insecure: '이 화면에서는 마이크를 열 수 없어요. 아래 버튼으로 이어가 주세요',
  'model-loading': '음성 인식을 준비하고 있어요. 아래 버튼으로 바로 이어가도 돼요',
  'model-failed': '음성 인식을 열지 못했어요. 아래 버튼으로 이어가 주세요',
  'wrong-order': '승인한 EX-1204 건으로 다시 말씀해 주세요',
  empty: '잘 들리지 않았어요. 한 번 더 말씀해 주세요',
  noise: '잘 들리지 않았어요. 한 번 더 말씀해 주세요'
});

export function voiceStatusText(code) {
  if (!code) return '';
  return VOICE_STATUS[code] || '';
}

// Codes where the microphone path cannot finish, so the fallback button is emphasised.
export const VOICE_STUCK = Object.freeze(['mic-denied', 'mic-missing', 'insecure', 'model-loading', 'model-failed']);

export const PROP_ACTIONS = Object.freeze({
  phone: '사내 전화기 누르기',
  docs: '선적 서류 확인하기',
  erp: '무역 ERP 열기',
  stamp: '승인 도장 찍기'
});

export const PROP_SHORTCUTS = Object.freeze({ t: 'phone', d: 'docs', e: 'erp', s: 'stamp' });
export const PROP_CODES = Object.freeze({ KeyT: 'phone', KeyD: 'docs', KeyE: 'erp', KeyS: 'stamp' });

export const HINTS = Object.freeze({
  docs: '선적 서류를 먼저 확인해 주세요'
});

export const CHIPS = Object.freeze(['박소연 팀장', '강민재 대리']);

/** The prop a keyboard user acts on now: the glowing one, else the last touchable one. */
export function currentPropAction(snap) {
  const list = snap?.interactiveProps || [];
  const id = snap?.activeProp && list.includes(snap.activeProp) ? snap.activeProp : list[list.length - 1] || null;
  return id ? { id, label: PROP_ACTIONS[id] } : null;
}

/** Map a key press to a prop, or null when it must be left alone (typing, modifiers, repeats). */
export function shortcutProp(event, snap) {
  if (!event || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return null;
  const t = event.target;
  const tag = String(t?.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t?.isContentEditable) return null;
  const id = PROP_CODES[String(event.code || '')] || PROP_SHORTCUTS[String(event.key || '').toLowerCase()];
  if (!id) return null;
  return (snap?.interactiveProps || []).includes(id) ? id : null;
}

export function orderLabel(order) {
  return [order.no, order.status, order.note].filter(Boolean).join(' ');
}

/** Caption for the clip on screen, only when captions are on and a line is being spoken
 * (held last frames and the silent waiting loop have none). The warning is a spoken line too. */
export function captionText(snap, captionsOn, pilot) {
  if (!captionsOn || !snap?.clip || snap.clipHold || snap.clipLoop) return '';
  return pilot?.clips?.[snap.clip]?.caption || '';
}

/** Two chips, team lead then Minjae; hidden on the title and closing card. */
export function progressChips(snap) {
  if (!snap || snap.phase === 'title' || snap.phase === 'complete' || !snap.chapter) return null;
  const caseDone = snap.step === 'end';
  return {
    label: `${snap.chapter} / ${CHIPS.length}  ${CHIPS[snap.chapter - 1]}`,
    chips: CHIPS.map((name, i) => ({
      name,
      done: i < snap.chapter - 1 || (i === 1 && caseDone),
      now: i === snap.chapter - 1 && !(i === 1 && caseDone)
    }))
  };
}

/** Waiting pressure for the hairline, the screen edge tint and the film edge: nothing below half, then 0..1. */
export function tensionLevel(ratio) {
  const r = Number(ratio) || 0;
  return r <= 0.5 ? 0 : Math.min(1, (r - 0.5) / 0.5);
}

export const PULSE_AT = 0.7;
export const RUSH_PHONE_AT = 0.6;

/** The rush mode office phone rings once, past 60% of Minjae's patience, never over the microphone. */
export function shouldRingRushPhone({ modePhone = false, ratio = 0, waiting = false, speaking = false, rung = false } = {}) {
  return Boolean(modePhone && waiting && !speaking && !rung && ratio >= RUSH_PHONE_AT);
}

/** Badges earned since the previous snapshot, as labels for the toast. */
export function newBadgeLabels(prev, next, pilot) {
  const before = new Set(prev?.badges || []);
  return (next?.badges || []).filter((id) => !before.has(id)).map((id) => pilot?.badges?.[id] || id);
}

/** One toast line: the newest badge, or a quiet line when Minjae leaves relieved. */
export function caseToast(prev, next, pilot) {
  const labels = newBadgeLabels(prev, next, pilot);
  const caseDone = next?.step === 'end' && prev?.phase !== next?.phase;
  if (labels.length) return { text: labels[labels.length - 1], badge: true, all: labels };
  if (caseDone) return { text: `${next.caseName} 응대를 마쳤어요`, badge: false, all: [] };
  return null;
}

export function formatSeconds(sec) {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return '';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m ? `${m}분 ${s}초` : `${s}초`;
}

/** Closing card content from state.buildDebrief(). */
export function debriefView(debrief, pilot) {
  const c = debrief.case;
  return {
    title: debrief.title,
    modeLabel: debrief.modeLabel,
    total: formatSeconds(debrief.totalSec),
    badges: debrief.badges.map((b) => b.label),
    case: {
      name: c.name,
      situation: c.situation,
      reaction: c.reaction,
      order: c.order ? `승인 ${c.order}` : '',
      time: c.elapsedSec === null ? '' : `소요 시간 ${formatSeconds(c.elapsedSec)}`,
      method: c.method === 'voice' ? pilot?.complete?.methodVoice || '직접 음성 브리핑' : c.method === 'hand' ? pilot?.complete?.methodHand || '서류 직접 전달' : '',
      spoken: c.spokenLines,
      tip: c.tip
    },
    altMode: debrief.mode === 'rush' ? 'standard' : 'rush',
    altModeLabel: debrief.mode === 'rush' ? '기본 근무로 돌아가기' : '마감 러시로 도전'
  };
}

/** Glass panel spec for the headset, or null when no control is needed. */
export function xrPanelSpec(snap, { pilot, debrief = null, voiceListening = false, voiceLive = '', voiceCode = null } = {}) {
  if (!snap) return null;
  if (snap.phase === 'title') {
    return {
      id: 'title',
      title: '해외영업과 무역',
      lines: ['서울 강남 수출 회사, 첫 선적 마감 응대'],
      buttons: [
        { id: 'mode-standard', label: '기본 근무', tone: snap.mode === 'standard' ? 'gold' : '' },
        { id: 'mode-rush', label: '선적 마감 러시', tone: snap.mode === 'rush' ? 'gold' : '' },
        { id: 'start', label: '출근하기', tone: 'gold' }
      ]
    };
  }
  if (snap.docsOpen && snap.docCard) {
    const card = snap.docCard;
    return {
      id: 'docs',
      title: card.title,
      lines: card.rows.map(([k, v]) => `${k}  ${v}`),
      buttons: [{ id: 'docs-ok', label: card.confirm || '서류 확인', tone: 'gold' }]
    };
  }
  if (snap.erpOpen) {
    return {
      id: 'erp',
      title: '무역 ERP 선적 현황',
      lines: [snap.orderHint?.text || ''],
      buttons: snap.orders.map((o) => ({ id: `order-${o.no}`, label: orderLabel(o), tone: o.selectable ? '' : 'muted' }))
    };
  }
  if (snap.voiceOn) {
    return {
      id: 'voice',
      title: snap.voicePrompt,
      lines: [voiceLive || '', voiceStatusText(voiceCode)].filter(Boolean),
      buttons: [
        { id: 'voice', label: voiceListening ? '말하기 마침' : '말하기 시작', tone: 'gold' },
        { id: 'voice-skip', label: '서류 건네기', tone: '' }
      ]
    };
  }
  if (snap.phase === 'complete') {
    const buttons = [
      { id: 'replay', label: '다시 체험하기', tone: 'gold' },
      snap.mode === 'rush'
        ? { id: 'replay-standard', label: '기본 근무로 돌아가기', tone: '' }
        : { id: 'replay-rush', label: '마감 러시로 도전', tone: '' }
    ];
    const lines = [];
    if (debrief) {
      const total = formatSeconds(debrief.totalSec);
      const head = [debrief.modeLabel, total ? `총 ${total}` : ''].filter(Boolean).join('  ');
      if (head) lines.push(head);
      const c = debrief.case;
      const row = [c.name, c.order ? `승인 ${c.order}` : '', c.reaction].filter(Boolean).join('  ');
      if (row) lines.push(row);
      if (debrief.badges.length) lines.push(debrief.badges.map((b) => b.label).join(', '));
    }
    return { id: 'complete', title: pilot.complete.title, lines, buttons };
  }
  return null;
}
