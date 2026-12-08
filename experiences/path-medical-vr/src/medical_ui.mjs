// Pure screen helpers for the international clinic desk shift (no DOM): wording, keyboard actions,
// headset panels, two line captions, the four progress chips, the waiting pressure edge, badge toasts
// and the closing card.
import { captionPair, normalizeLang, tipNative } from './hint_lang.mjs?v=2';

export const VOICE_STATUS = Object.freeze({
  'mic-denied': '마이크를 쓸 수 없어요. 아래 버튼으로 이어가 주세요',
  'mic-missing': '마이크를 찾지 못했어요. 아래 버튼으로 이어가 주세요',
  insecure: '이 화면에서는 마이크를 열 수 없어요. 아래 버튼으로 이어가 주세요',
  'model-loading': '음성 인식을 준비하고 있어요. 아래 버튼으로 바로 이어가도 돼요',
  'model-failed': '음성 인식을 열지 못했어요. 아래 버튼으로 이어가 주세요',
  'wrong-order': '확정한 MD-2104 차트로 다시 말씀해 주세요',
  empty: '잘 들리지 않았어요. 한 번 더 말씀해 주세요',
  noise: '잘 들리지 않았어요. 한 번 더 말씀해 주세요'
});

/** Status line for a voice code; the wrong chart line names the chart actually confirmed. */
export function voiceStatusText(code, snap) {
  if (!code) return '';
  if (code === 'wrong-order' && snap?.approvedOrder) return `확정한 ${snap.approvedOrder} 차트로 다시 말씀해 주세요`;
  return VOICE_STATUS[code] || '';
}

// Codes where the microphone path cannot finish, so the fallback button is emphasised.
export const VOICE_STUCK = Object.freeze(['mic-denied', 'mic-missing', 'insecure', 'model-loading', 'model-failed']);

export const PROP_ACTIONS = Object.freeze({
  phone: '원장실 내선 전화 누르기',
  chart: '환자 접수표 확인하기',
  emr: '진료 차트 열기',
  card: '진료 안내 카드 건네기'
});

export const PROP_SHORTCUTS = Object.freeze({ t: 'phone', d: 'chart', e: 'emr', c: 'card' });
export const PROP_CODES = Object.freeze({ KeyT: 'phone', KeyD: 'chart', KeyE: 'emr', KeyC: 'card' });

// Chaewon's paper on the desk is a follow-up request, not an intake form.
const REQUEST_ACTION = '요청표 확인하기';

export const HINTS = Object.freeze({
  chart: '환자 접수표를 먼저 확인해 주세요',
  request: '재방문 환자 요청표를 먼저 확인해 주세요'
});

/** Hint line for a blocked prop touch in the given case. */
export function hintText(key, caseId) {
  if (key === 'chart' && caseId === 'c3') return HINTS.request;
  return HINTS[key] || '';
}

// The chart monitor shows a different list for each patient.
export const EMR_TITLES = Object.freeze({
  c1: '진료 차트 예약 현황',
  c2: '진료 차트 대기 조정',
  c3: '진료 차트 재방문 기록'
});

export function emrTitle(caseId) {
  return EMR_TITLES[caseId] || EMR_TITLES.c1;
}

export const CHIPS = Object.freeze(['박지유 실장', '이하린 환자', '송한결 환자', '김채원 환자']);

function propLabel(id, snap) {
  if (id === 'chart' && snap?.caseId === 'c3') return REQUEST_ACTION;
  return PROP_ACTIONS[id];
}

/** The prop a keyboard user acts on now: the glowing one, else the last touchable one. */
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

export function orderLabel(order) {
  return [order.no, order.status, order.note].filter(Boolean).join(' ');
}

/** Caption for the clip on screen, only when captions are on and a line is being spoken
 * (held last frames and the silent waiting loop have none). The warning is a spoken line too. */
export function captionText(snap, captionsOn, pilot) {
  if (!captionsOn || !snap?.clip || snap.clipHold || snap.clipLoop) return '';
  return pilot?.clips?.[snap.clip]?.caption || '';
}

/** Two line caption: the Korean line as filmed, and under it the visitor's hint language (empty for
 * Korean). Same rules as captionText for when a line is shown at all. */
export function captionLines(snap, captionsOn, pilot, lang = 'ko') {
  const ko = captionText(snap, captionsOn, pilot);
  if (!ko) return { ko: '', native: '' };
  return captionPair(pilot.clips[snap.clip], normalizeLang(lang));
}

/** Four chips: head coordinator, Harin, Hangyeol, Chaewon; hidden on the title and closing card. While
 * the head coordinator gives her closing words every case is done and her chip is current again. */
export function progressChips(snap) {
  if (!snap || snap.phase === 'title' || snap.phase === 'complete' || !snap.chapter) return null;
  const closing = snap.phase === 'debrief_speak';
  const cur = snap.chapter - 1;
  const caseDone = snap.step === 'end';
  const chips = CHIPS.map((name, i) => {
    if (closing) return { name, done: i > 0, now: i === 0 };
    return {
      name,
      done: i < cur || (i === cur && i > 0 && caseDone),
      now: i === cur
    };
  });
  return {
    label: closing ? `${CHIPS.length} / ${CHIPS.length}  ${CHIPS[0]} 마무리` : `${snap.chapter} / ${CHIPS.length}  ${CHIPS[cur]}`,
    current: snap.chapter,
    total: CHIPS.length,
    chips
  };
}

/** Waiting pressure for the hairline, the screen edge tint and the film edge: nothing below half, then 0..1. */
export function tensionLevel(ratio) {
  const r = Number(ratio) || 0;
  return r <= 0.5 ? 0 : Math.min(1, (r - 0.5) / 0.5);
}

export const PULSE_AT = 0.7;
export const RUSH_PHONE_AT = 0.6;

/** The rush mode clinic phone rings once per listed case (Hangyeol and Chaewon), past 60% of the waiting
 * patience, never over the microphone. Without a case list it rings for every case. */
export function shouldRingRushPhone({ modePhone = false, ratio = 0, waiting = false, speaking = false, rung = false, caseId = null, phoneCases = null } = {}) {
  if (Array.isArray(phoneCases) && !phoneCases.includes(caseId)) return false;
  return Boolean(modePhone && waiting && !speaking && !rung && ratio >= RUSH_PHONE_AT);
}

/** The waiting patient (Harin, Hangyeol) presses once when patience runs out, never over the microphone. */
export function shouldTriggerImpatience({ ratio = 0, waiting = false, speaking = false } = {}) {
  return Boolean(waiting && !speaking && ratio >= 1);
}

/** Badges earned since the previous snapshot, as labels for the toast. */
export function newBadgeLabels(prev, next, pilot) {
  const before = new Set(prev?.badges || []);
  return (next?.badges || []).filter((id) => !before.has(id)).map((id) => pilot?.badges?.[id] || id);
}

/** One toast line: the newest badge, or a quiet line when a case is wrapped up. */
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

function methodLabel(method, pilot) {
  if (method === 'voice') return pilot?.complete?.methodVoice || '직접 음성 안내';
  if (method === 'hand') return pilot?.complete?.methodHand || '안내 카드 직접 전달';
  return '';
}

/** Closing card content from state.buildDebrief(): one summary card for each of the three cases. With a
 * hint language on, each field expression also carries its meaning in that language. */
export function debriefView(debrief, pilot, lang = 'ko') {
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
      order: c.order ? `확정 ${c.order}${c.orderStatus ? ` ${c.orderStatus}` : ''}` : '',
      perks: c.perks.join(', '),
      time: c.elapsedSec === null ? '' : `소요 시간 ${formatSeconds(c.elapsedSec)}`,
      method: methodLabel(c.method, pilot),
      spoken: c.spokenLines,
      tip: c.tip,
      tipNative: tipNative((pilot?.cases || []).find((k) => k.id === c.id), lang)
    })),
    altMode: debrief.mode === 'rush' ? 'standard' : 'rush',
    altModeLabel: debrief.mode === 'rush' ? '기본 근무로 돌아가기' : '오전 러시로 도전'
  };
}

/** Glass panel spec for the headset, or null when no control is needed. */
export function xrPanelSpec(snap, { pilot, debrief = null, voiceListening = false, voiceLive = '', voiceCode = null } = {}) {
  if (!snap) return null;
  if (snap.phase === 'title') {
    return {
      id: 'title',
      title: '의료 코디네이터',
      lines: ['서울 강남 국제진료실, 세 건의 실전 환자 응대'],
      buttons: [
        { id: 'mode-standard', label: '기본 근무', tone: snap.mode === 'standard' ? 'gold' : '' },
        { id: 'mode-rush', label: '오전 진료 러시', tone: snap.mode === 'rush' ? 'gold' : '' },
        { id: 'start', label: '출근하기', tone: 'gold' }
      ]
    };
  }
  if (snap.chartOpen && snap.docCard) {
    const card = snap.docCard;
    return {
      id: 'chart',
      title: card.title,
      lines: card.rows.map(([k, v]) => `${k}  ${v}`),
      buttons: [{ id: 'chart-ok', label: card.confirm || '접수표 확인', tone: 'gold' }]
    };
  }
  if (snap.emrOpen) {
    return {
      id: 'emr',
      title: emrTitle(snap.caseId),
      lines: [snap.orderHint?.text || ''],
      buttons: [
        ...snap.orders.map((o) => ({ id: `order-${o.no}`, label: orderLabel(o), tone: o.selectable ? '' : 'muted' })),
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
        { id: 'voice-skip', label: String(snap.voiceSkipLabel || '').replace(/^마이크 없이\s*/, '') || '안내 카드 건네기', tone: '' }
      ]
    };
  }
  if (snap.phase === 'complete') {
    const buttons = [
      { id: 'replay', label: '다시 체험하기', tone: 'gold' },
      snap.mode === 'rush'
        ? { id: 'replay-standard', label: '기본 근무로 돌아가기', tone: '' }
        : { id: 'replay-rush', label: '오전 러시로 도전', tone: '' }
    ];
    const lines = [];
    if (debrief) {
      const total = formatSeconds(debrief.totalSec);
      const head = [debrief.modeLabel, total ? `총 ${total}` : ''].filter(Boolean).join('  ');
      if (head) lines.push(head);
      for (const c of debrief.cases || []) {
        const row = [c.name, c.order ? `확정 ${c.order}` : '', c.reaction].filter(Boolean).join('  ');
        if (row) lines.push(row);
      }
      if (debrief.badges.length) lines.push(debrief.badges.map((b) => b.label).join(', '));
    }
    return { id: 'complete', title: pilot.complete.title, lines, buttons };
  }
  return null;
}
