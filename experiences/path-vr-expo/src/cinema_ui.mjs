// Pure screen helpers for the cinema pilot (no DOM): wording, keyboard actions, headset panels and captions.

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

// Codes where the microphone path cannot finish, so the key handover button is emphasised.
export const VOICE_STUCK = Object.freeze(['mic-denied', 'mic-missing', 'insecure', 'model-loading', 'model-failed']);

export const PROP_ACTIONS = Object.freeze({
  bell: '프런트 벨 누르기',
  passport: '여권 확인하기',
  pms: '객실 모니터 열기',
  encoder: '키카드 발급하기'
});

export const PROP_SHORTCUTS = Object.freeze({ b: 'bell', p: 'passport', m: 'pms', e: 'encoder' });
export const PROP_CODES = Object.freeze({ KeyB: 'bell', KeyP: 'passport', KeyM: 'pms', KeyE: 'encoder' });

// Phases where a clip with spoken lines is playing (captions belong to these only).
export const SPEAKING_PHASES = Object.freeze(['orient_speak', 'orient_handover', 'guest_speak', 'guest_happy']);

/** The prop a keyboard user acts on now: the glowing one, else the only touchable one. */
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

export function roomLabel(room) {
  return [room.no, room.status, room.note].filter(Boolean).join(' ');
}

/** Caption for the current clip, shown only when captions are on and a line is being spoken. */
export function captionText(snap, captionsOn, pilot) {
  if (!captionsOn || !snap?.clip || snap.clipHold || snap.clipLoop) return '';
  if (!SPEAKING_PHASES.includes(snap.phase)) return '';
  return pilot?.clips?.[snap.clip]?.caption || '';
}

/** Glass panel spec for the headset, or null when no control is needed. */
export function xrPanelSpec(snap, { pilot, voiceListening = false, voiceLive = '', voiceCode = null } = {}) {
  if (!snap) return null;
  if (snap.phase === 'title') {
    return { id: 'title', title: '호텔 프런트', lines: ['첫 손님을 맞이해 보세요'], buttons: [{ id: 'start', label: '근무 시작', tone: 'gold' }] };
  }
  if (snap.phase === 'guest_passport' && snap.passportOpen) {
    const g = pilot.guest;
    return { id: 'passport', title: '여권', lines: [`${g.name}  ${g.nameLatin}`, g.request], buttons: [{ id: 'passport-ok', label: '확인', tone: 'gold' }] };
  }
  if (snap.phase === 'guest_pms' && snap.pmsOpen) {
    return {
      id: 'pms',
      title: '객실 배정',
      lines: [snap.roomHint?.text || ''],
      buttons: snap.rooms.map((r) => ({ id: `room-${r.no}`, label: roomLabel(r), tone: r.selectable ? '' : 'muted' }))
    };
  }
  if (snap.phase === 'guest_voice') {
    return {
      id: 'voice',
      title: pilot.voice.prompt,
      lines: [voiceLive || '', voiceCode ? VOICE_STATUS[voiceCode] || '' : ''].filter(Boolean),
      buttons: [
        { id: 'voice', label: voiceListening ? '말하기 마침' : '말하기 시작', tone: 'gold' },
        { id: 'voice-skip', label: '키 전달하기', tone: '' }
      ]
    };
  }
  if (snap.phase === 'complete') {
    return { id: 'complete', title: pilot.complete.title, lines: [`${snap.assignedRoom || '802'}호`], buttons: [{ id: 'replay', label: '다시 체험하기', tone: 'gold' }] };
  }
  return null;
}
