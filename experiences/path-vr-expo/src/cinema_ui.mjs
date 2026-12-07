// Pure screen helpers for the cinema shift (no DOM): wording, keyboard actions, headset panels,
// captions, the quiet progress dots, the waiting pressure edge, badge toasts and the closing card.

export const VOICE_STATUS = Object.freeze({
  'mic-denied': '마이크를 쓸 수 없어요. 아래 버튼으로 이어가 주세요',
  'mic-missing': '마이크를 찾지 못했어요. 아래 버튼으로 이어가 주세요',
  insecure: '이 화면에서는 마이크를 열 수 없어요. 아래 버튼으로 이어가 주세요',
  'model-loading': '음성 인식을 준비하고 있어요. 아래 버튼으로 바로 이어가도 돼요',
  'model-failed': '음성 인식을 열지 못했어요. 아래 버튼으로 이어가 주세요',
  'wrong-room': '배정한 802호로 다시 말씀해 주세요',
  empty: '잘 들리지 않았어요. 한 번 더 말씀해 주세요',
  noise: '잘 들리지 않았어요. 한 번 더 말씀해 주세요'
});

/** Status line for a voice code; the wrong room line names the room actually assigned. */
export function voiceStatusText(code, snap) {
  if (!code) return '';
  if (code === 'wrong-room' && snap?.assignedRoom) return `배정한 ${snap.assignedRoom}호로 다시 말씀해 주세요`;
  return VOICE_STATUS[code] || '';
}

// Codes where the microphone path cannot finish, so the fallback button is emphasised.
export const VOICE_STUCK = Object.freeze(['mic-denied', 'mic-missing', 'insecure', 'model-loading', 'model-failed']);

export const PROP_ACTIONS = Object.freeze({
  bell: '프런트 벨 누르기',
  passport: '여권 확인하기',
  pms: '객실 모니터 열기',
  encoder: '키카드 발급하기'
});
const VIP_CARD_ACTION = '단골 카드 확인하기';

export const PROP_SHORTCUTS = Object.freeze({ b: 'bell', p: 'passport', m: 'pms', e: 'encoder' });
export const PROP_CODES = Object.freeze({ KeyB: 'bell', KeyP: 'passport', KeyM: 'pms', KeyE: 'encoder' });

function propLabel(id, snap) {
  if (id === 'passport' && snap?.idCard?.kind === 'vip') return VIP_CARD_ACTION;
  return PROP_ACTIONS[id];
}

/** The prop a keyboard user acts on now: the glowing one, else the only touchable one. */
export function currentPropAction(snap) {
  const list = snap?.interactiveProps || [];
  const id = snap?.activeProp && list.includes(snap.activeProp) ? snap.activeProp : list[list.length - 1] || null;
  return id ? { id, label: propLabel(id, snap) } : null;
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

export function roomLabel(room) {
  return [room.no, room.status, room.note].filter(Boolean).join(' ');
}

/** Caption for the clip on screen, only when captions are on and a line is being spoken
 * (held last frames and silent waiting loops have none). Interruptions are spoken lines too. */
export function captionText(snap, captionsOn, pilot) {
  if (!captionsOn || !snap?.clip || snap.clipHold || snap.clipLoop) return '';
  return pilot?.clips?.[snap.clip]?.caption || '';
}

/** Three small dots for the guest in front of the desk; hidden on the title and closing card. */
export function progressDots(snap) {
  if (!snap || snap.phase === 'title' || snap.phase === 'complete') return null;
  const total = snap.guestCount || 3;
  if (snap.phase === 'debrief_speak') return { current: total, total, done: total, label: `${total} / ${total}` };
  if (!snap.guestIndex) return null;
  const done = snap.step === 'end' ? snap.guestIndex : snap.guestIndex - 1;
  return { current: snap.guestIndex, total, done, label: `${snap.guestIndex} / ${total}` };
}

/** Waiting pressure for the hairline and the film edge: nothing below half, then 0..1. */
export function tensionLevel(ratio) {
  const r = Number(ratio) || 0;
  return r <= 0.5 ? 0 : Math.min(1, (r - 0.5) / 0.5);
}

export const PULSE_AT = 0.7;

/** Badges earned since the previous snapshot, as labels for the toast. */
export function newBadgeLabels(prev, next, pilot) {
  const before = new Set(prev?.badges || []);
  return (next?.badges || []).filter((id) => !before.has(id)).map((id) => pilot?.badges?.[id] || id);
}

/** One toast line when a guest leaves the desk: the newest badge, or a quiet thank you line. */
export function guestToast(prev, next, pilot) {
  const labels = newBadgeLabels(prev, next, pilot);
  const guestDone = next?.step === 'end' && prev?.phase !== next?.phase;
  if (labels.length) return { text: labels[labels.length - 1], badge: true, all: labels };
  if (guestDone) return { text: `${next.guestName} 님 응대를 마쳤어요`, badge: false, all: [] };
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
  return {
    title: debrief.title,
    modeLabel: debrief.modeLabel,
    total: formatSeconds(debrief.totalSec),
    badges: debrief.badges.map((b) => b.label),
    guests: debrief.guests.map((g) => ({
      id: g.id,
      name: g.name,
      situation: g.situation,
      reaction: g.reaction,
      room: g.room ? `${g.room}호${g.upgrade ? ' 업그레이드' : ''}` : '',
      perks: g.perks.join(', '),
      time: formatSeconds(g.elapsedSec),
      method: g.method === 'voice' ? pilot?.complete?.methodVoice || '직접 음성 안내' : g.method === 'key' ? pilot?.complete?.methodKey || '현장 키카드 전달' : '',
      spoken: g.spokenLines,
      tip: g.tip
    })),
    rushOffer: debrief.mode !== 'rush',
    altMode: debrief.mode === 'rush' ? 'standard' : 'rush',
    altModeLabel: debrief.mode === 'rush' ? '기본 근무로 돌아가기' : '러시아워로 도전'
  };
}

/** Glass panel spec for the headset, or null when no control is needed. */
export function xrPanelSpec(snap, { pilot, debrief = null, voiceListening = false, voiceLive = '', voiceCode = null } = {}) {
  if (!snap) return null;
  if (snap.phase === 'title') {
    return {
      id: 'title',
      title: '호텔 프런트',
      lines: ['손님 세 분을 맞이해 보세요'],
      buttons: [
        { id: 'mode-standard', label: '기본 근무', tone: snap.mode === 'standard' ? 'gold' : '' },
        { id: 'mode-rush', label: '러시아워', tone: snap.mode === 'rush' ? 'gold' : '' },
        { id: 'start', label: '근무 시작', tone: 'gold' }
      ]
    };
  }
  if (snap.step === 'id' && snap.idOpen && snap.idCard) {
    const card = snap.idCard;
    return {
      id: card.kind === 'vip' ? 'vipcard' : 'passport',
      title: card.title,
      lines: card.rows.map(([k, v]) => `${k}  ${v}`),
      buttons: [{ id: 'passport-ok', label: '확인', tone: 'gold' }]
    };
  }
  if (snap.step === 'pms' && snap.pmsOpen) {
    return {
      id: 'pms',
      title: '객실 배정',
      lines: [snap.roomHint?.text || ''],
      buttons: [
        ...snap.rooms.map((r) => ({ id: `room-${r.no}`, label: roomLabel(r), tone: r.selectable ? '' : 'muted' })),
        ...(snap.perkOptions || []).map((p) => ({ id: `perk-${p.id}`, label: `${p.on ? '선택됨' : '미선택'}  ${p.label}`, tone: p.on ? 'gold' : '' }))
      ]
    };
  }
  if (snap.voiceKind) {
    return {
      id: snap.voiceKind === 'apology' ? 'apology' : 'voice',
      title: snap.voicePrompt,
      lines: [voiceLive || '', voiceStatusText(voiceCode, snap)].filter(Boolean),
      buttons: [
        { id: 'voice', label: voiceListening ? '말하기 마침' : '말하기 시작', tone: 'gold' },
        { id: 'voice-skip', label: snap.voiceKind === 'apology' ? '사과 전하기' : '키 전달하기', tone: '' }
      ]
    };
  }
  if (snap.phase === 'complete') {
    const buttons = [
      { id: 'replay', label: '다시 체험하기', tone: 'gold' },
      snap.mode === 'rush'
        ? { id: 'replay-standard', label: '기본 근무로 돌아가기', tone: '' }
        : { id: 'replay-rush', label: '러시아워로 도전', tone: '' }
    ];
    const lines = [];
    if (debrief) {
      const total = formatSeconds(debrief.totalSec);
      const head = [debrief.modeLabel, total ? `총 ${total}` : ''].filter(Boolean).join('  ');
      if (head) lines.push(head);
      for (const g of debrief.guests || []) {
        const room = g.room ? `${g.room}호` : '';
        const row = [g.name, room, g.reaction].filter(Boolean).join('  ');
        if (row) lines.push(row);
      }
    }
    return { id: 'complete', title: pilot.complete.title, lines, buttons };
  }
  return null;
}
