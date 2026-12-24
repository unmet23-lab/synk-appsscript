// Pure screen helpers every live VR workplace shares (no DOM): microphone status lines, keyboard actions,
// captions, the waiting pressure edge, badge labels and time wording.

/** Status lines every workplace shares; each adds its own line for naming the wrong order or room. */
export const BASE_VOICE_STATUS = Object.freeze({
  'mic-denied': '마이크를 쓸 수 없어요. 아래 버튼으로 이어가 주세요',
  'mic-missing': '마이크를 찾지 못했어요. 아래 버튼으로 이어가 주세요',
  insecure: '이 화면에서는 마이크를 열 수 없어요. 아래 버튼으로 이어가 주세요',
  'model-loading': '음성 인식을 준비하고 있어요. 아래 버튼으로 바로 이어가도 돼요',
  'model-failed': '음성 인식을 열지 못했어요. 아래 버튼으로 이어가 주세요',
  empty: '잘 들리지 않았어요. 한 번 더 말씀해 주세요',
  noise: '잘 들리지 않았어요. 한 번 더 말씀해 주세요'
});

// Codes where the microphone path cannot finish, so the fallback button is emphasised.
export const VOICE_STUCK = Object.freeze(['mic-denied', 'mic-missing', 'insecure', 'model-loading', 'model-failed']);

/** Map a key press to a prop, or null when it must be left alone (typing, modifiers, repeats). */
export function propForKey(event, snap, codes, keys) {
  if (!event || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return null;
  const t = event.target;
  const tag = String(t?.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t?.isContentEditable) return null;
  const id = codes[String(event.code || '')] || keys[String(event.key || '').toLowerCase()];
  if (!id) return null;
  return (snap?.interactiveProps || []).includes(id) ? id : null;
}

/** The prop a keyboard user acts on now: the glowing one, else the last touchable one. */
export function propAction(snap, labelOf) {
  const list = snap?.interactiveProps || [];
  const id = snap?.activeProp && list.includes(snap.activeProp) ? snap.activeProp : list[list.length - 1] || null;
  return id ? { id, label: labelOf(id, snap) } : null;
}

/** One line for an order or a room: number, status, note. */
export function entryLabel(entry) {
  return [entry.no, entry.status, entry.note].filter(Boolean).join(' ');
}

/** Caption for the clip on screen, only when captions are on and a line is being spoken
 * (held last frames and the silent waiting loop have none). The warning is a spoken line too. */
export function captionText(snap, captionsOn, pilot) {
  if (!captionsOn || !snap?.clip || snap.clipHold || snap.clipLoop) return '';
  return pilot?.clips?.[snap.clip]?.caption || '';
}

/** Waiting pressure for the hairline, the screen edge tint and the film edge: nothing below half, then 0..1. */
export function tensionLevel(ratio) {
  const r = Number(ratio) || 0;
  return r <= 0.5 ? 0 : Math.min(1, (r - 0.5) / 0.5);
}

// The pressure pulse sounds once past this share of the patience.
export const PULSE_AT = 0.7;

/** Badges earned since the previous snapshot, as labels for the toast. */
export function newBadgeLabels(prev, next, pilot) {
  const before = new Set(prev?.badges || []);
  return (next?.badges || []).filter((id) => !before.has(id)).map((id) => pilot?.badges?.[id] || id);
}

export function formatSeconds(sec) {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return '';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m ? `${m}분 ${s}초` : `${s}초`;
}
