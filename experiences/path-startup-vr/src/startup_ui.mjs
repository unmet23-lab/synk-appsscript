// Pure screen helpers for the Seoul Seongsu IT startup product studio shift (no DOM).
import { captionPair, normalizeLang, tipNative } from './hint_lang.mjs?v=2';

export const VOICE_STATUS = Object.freeze({
  'mic-denied': '마이크를 쓸 수 없어요. 아래 버튼으로 이어가 주세요',
  'mic-missing': '마이크를 찾지 못했어요. 아래 버튼으로 이어가 주세요',
  insecure: '이 화면에서는 마이크를 열 수 없어요. 아래 버튼으로 이어가 주세요',
  'model-loading': '음성 인식을 준비하고 있어요. 아래 버튼으로 바로 이어가도 돼요',
  'model-failed': '음성 인식을 열지 못했어요. 아래 버튼으로 이어가 주세요',
  'wrong-order': '확정한 SP-104 티켓으로 다시 말씀해 주세요',
  empty: '잘 들리지 않았어요. 한 번 더 말씀해 주세요',
  noise: '잘 들리지 않았어요. 한 번 더 말씀해 주세요'
});

export function voiceStatusText(code, snap) {
  if (!code) return '';
  if (code === 'wrong-order' && snap?.approvedOrder) {
    return snap.caseId === 'c2'
      ? `확정한 ${snap.approvedOrder} 처리 내역으로 다시 말씀해 주세요`
      : `확정한 ${snap.approvedOrder} 티켓으로 다시 말씀해 주세요`;
  }
  return VOICE_STATUS[code] || '';
}

export const VOICE_STUCK = Object.freeze(['mic-denied', 'mic-missing', 'insecure', 'model-loading', 'model-failed']);

export const PROP_ACTIONS = Object.freeze({
  phone: '회의 스피커폰 누르기',
  card: '기획 체크리스트 확인하기',
  pos: '스프린트 보드 열기',
  deploy: '스테이징 배포 태블릿 열기'
});

export const PROP_SHORTCUTS = Object.freeze({ t: 'phone', d: 'card', p: 'pos', s: 'deploy' });
export const PROP_CODES = Object.freeze({ KeyT: 'phone', KeyD: 'card', KeyP: 'pos', KeyS: 'deploy' });

const ORDER_CARD_ACTION = '파트너 시연 준비표 확인하기';

export const HINTS = Object.freeze({
  card: '기획 체크리스트를 먼저 확인해 주세요',
  orderCard: '파트너 시연 준비표를 먼저 확인해 주세요'
});

export function hintText(key, caseId) {
  if (key === 'card' && caseId === 'c3') return HINTS.orderCard;
  return HINTS[key] || '';
}

export const POS_TITLES = Object.freeze({
  c1: '스프린트 보드 스펙 확인',
  c2: '스프린트 보드 오류 대응',
  c3: '스프린트 보드 시연 빌드 확정'
});

export function posTitle(caseId) {
  return POS_TITLES[caseId] || POS_TITLES.c1;
}

export const CHIPS = Object.freeze(['이도하 테크 리드', '박레아 디자이너', '김재윤 QA', '한보니 PM']);

function propLabel(id, snap) {
  if (id === 'card' && snap?.caseId === 'c3') return ORDER_CARD_ACTION;
  return PROP_ACTIONS[id];
}

export function currentPropAction(snap) {
  const list = snap?.interactiveProps || [];
  const id = snap?.activeProp && list.includes(snap.activeProp) ? snap.activeProp : list[list.length - 1] || null;
  return id ? { id, label: propLabel(id, snap) } : null;
}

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

export function captionText(snap, captionsOn, pilot) {
  if (!captionsOn || !snap?.clip || snap.clipHold || snap.clipLoop) return '';
  return pilot?.clips?.[snap.clip]?.caption || '';
}

export function captionLines(snap, captionsOn, pilot, lang = 'ko') {
  const ko = captionText(snap, captionsOn, pilot);
  if (!ko) return { ko: '', native: '' };
  return captionPair(pilot.clips[snap.clip], normalizeLang(lang));
}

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
    current: closing ? CHIPS.length : snap.chapter,
    total: CHIPS.length,
    chips
  };
}

export function tensionLevel(ratio) {
  const r = Number(ratio) || 0;
  return r <= 0.5 ? 0 : Math.min(1, (r - 0.5) / 0.5);
}

export const PULSE_AT = 0.7;
export const RUSH_PHONE_AT = 0.6;

export function shouldRingRushPhone({ modePhone = false, ratio = 0, waiting = false, speaking = false, rung = false, caseId = null, phoneCases = null } = {}) {
  if (Array.isArray(phoneCases) && !phoneCases.includes(caseId)) return false;
  return Boolean(modePhone && waiting && !speaking && !rung && ratio >= RUSH_PHONE_AT);
}

export function shouldTriggerImpatience({ ratio = 0, waiting = false, speaking = false } = {}) {
  return Boolean(waiting && !speaking && ratio >= 1);
}

export function newBadgeLabels(prev, next, pilot) {
  const before = new Set(prev?.badges || []);
  return (next?.badges || []).filter((id) => !before.has(id)).map((id) => pilot?.badges?.[id] || id);
}

export function caseToast(prev, next, pilot) {
  const labels = newBadgeLabels(prev, next, pilot);
  const caseDone = next?.step === 'end' && prev?.phase !== next?.phase;
  if (labels.length) return { text: labels[labels.length - 1], badge: true, all: labels };
  if (caseDone) return { text: `${next.caseName} 협업을 마쳤어요`, badge: false, all: [] };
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
    altModeLabel: debrief.mode === 'rush' ? '기본 근무로 돌아가기' : '배포 직전 러시로 도전'
  };
}

export function xrPanelSpec(snap, { pilot, debrief = null, voiceListening = false, voiceLive = '', voiceCode = null } = {}) {
  if (!snap) return null;
  if (snap.phase === 'title') {
    return {
      id: 'title',
      title: 'IT 스타트업 오피스',
      lines: ['서울 성수 프로덕트 스튜디오, 세 건의 실전 IT 협업'],
      buttons: [
        { id: 'mode-standard', label: '기본 근무', tone: snap.mode === 'standard' ? 'gold' : '' },
        { id: 'mode-rush', label: '배포 직전 러시', tone: snap.mode === 'rush' ? 'gold' : '' },
        { id: 'start', label: '출근하기', tone: 'gold' }
      ]
    };
  }
  if (snap.cardOpen && snap.docCard) {
    const card = snap.docCard;
    return {
      id: 'card',
      title: card.title,
      lines: card.rows.map(([k, v]) => `${k}  ${v}`),
      buttons: [{ id: 'card-ok', label: card.confirm || '체크리스트 확인', tone: 'gold' }]
    };
  }
  if (snap.posOpen) {
    return {
      id: 'pos',
      title: posTitle(snap.caseId),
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
        : { id: 'replay-rush', label: '배포 직전 러시로 도전', tone: '' }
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
    return { id: 'complete', title: pilot?.complete?.title || '첫 성수 IT 스타트업 출근을 마쳤습니다', lines, buttons };
  }
  return null;
}
