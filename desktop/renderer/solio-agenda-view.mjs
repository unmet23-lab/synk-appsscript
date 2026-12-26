/* 솔리오 치프 안의 일정과 약속 관리 화면(solio-agenda-view.mjs).
   별도 전역, 외부 네트워크 요청, innerHTML, 브라우저 저장소를 쓰지 않는다.
   모든 글은 textContent로만 넣고, 회사 공간과 개인 공간의 자료를 엄격히 격리한다. */

import { cleanDynamicText, safeText } from './solio-chief-model.mjs';

const openHints = new WeakMap();
const changeListeners = new WeakMap();
const liveAgendas = new WeakMap();

function pickHintEventId(hint) {
  if (!hint || typeof hint !== 'object') return '';
  if (typeof hint.eventId === 'string' && hint.eventId.trim()) return hint.eventId.trim();
  if (typeof hint.agendaId === 'string' && hint.agendaId.trim()) return hint.agendaId.trim();
  return '';
}

export function requestChiefAgendaOpen(api, hint = {}) {
  if (!api || typeof api !== 'object') return;
  const clean = {
    compartment: hint?.compartment === 'personal' ? 'personal' : 'company',
    eventId: pickHintEventId(hint),
  };
  const live = liveAgendas.get(api);
  if (live && live.isRoomOpen()) {
    live.focusFromToday(clean);
    return;
  }
  openHints.set(api, clean);
}

export function consumeChiefAgendaOpen(api) {
  if (!api || typeof api !== 'object') return null;
  const hint = openHints.get(api) || null;
  if (hint) openHints.delete(api);
  return hint;
}

export function subscribeChiefAgendaChanged(api, fn) {
  if (!api || typeof api !== 'object' || typeof fn !== 'function') return () => {};
  let set = changeListeners.get(api);
  if (!set) {
    set = new Set();
    changeListeners.set(api, set);
  }
  set.add(fn);
  return () => {
    set.delete(fn);
  };
}

export function notifyChiefAgendaChanged(api) {
  if (!api || typeof api !== 'object') return;
  const set = changeListeners.get(api);
  if (!set) return;
  for (const fn of [...set]) {
    try { fn(); } catch { /* 리스너 오류는 화면을 막지 않는다 */ }
  }
}

/* 기본 치프 목표 입력에서 일정/약속 요청인지 가려낸다. 일반 부서 실무 목표는 원래 계획 실행으로 보낸다 */
const CHIEF_WORK_RE = /경쟁사|공모전|사업계획서|오픈소스|시장\s*(?:수요|조사)|안\s*쓰는\s*코드|코드\s*정리|브랜딩|홈페이지|답장\s*초안|성능\s*측정|견적\s*비서/;
const AGENDA_TASK_WORK_RE = /(?:(?:회의|미팅|상담|면담|브리핑)(?:\s*용|한|할|에\s*필요한)?\s*(?:록|자료|내용|안건|아젠다|요약|기록|일지|메모|노트|결과|초안|시안|원고|보고서|기획안|제안서|대본|스크립트|질문지|후기)|(?:자료|안건|아젠다|초안|시안|원고|보고서|기획안|제안서|대본|스크립트|질문지|회의록)(?:을|를|도|만)?(?:\s*좀)?\s*(?:작성|준비|정리|요약|검토|확인|만들)|(?:회의|미팅|상담|면담|브리핑)(?:을|를|도|만)?(?:\s*좀)?\s*(?:준비|정리|요약|작성)|작성해|준비해|조사해)/;
const AGENDA_NOUN_RE = /(?:일정(?!\s*자료)|약속|캘린더|달력|(?:미팅|회의|상담|면담|브리핑)(?!(?:\s*용)?\s*(?:록|자료|내용|안건|아젠다|요약|기록|일지|메모|노트|결과|초안|시안|원고|보고서|기획안|제안서|대본|스크립트|질문지|후기)))/;
const AGENDA_EVENT_NOUN_RE = /(?:일정(?!\s*자료)|약속|캘린더|달력|(?:미팅|회의|상담|면담)(?!(?:\s*용)?\s*(?:록|자료|내용|안건|아젠다|요약|기록|일지|메모|노트|결과|초안|시안|원고|보고서|기획안|제안서|대본|스크립트|질문지|후기)))/;
const AGENDA_BOOK_ACT_RE = /(?:잡아|잡고|잡기|잡자|등록|추가|넣어|넣고|예약|연기|미뤄|미루|앞당겨|앞당기고|바꿔|바꾸고|변경|옮겨|옮기고|취소|복원|조율|조정|삭제)/;
const AGENDA_ACT_RE = /(?:잡아|잡고|잡기|잡자|등록|추가|넣어|넣고|만들어|만들고|예약|연기|미뤄|미루|앞당겨|앞당기고|바꿔|바꾸고|변경|옮겨|옮기고|취소|복원|조율|조정|삭제|보여|확인|관리|알려|(?:일정|약속|캘린더|달력)(?:을|를|도|만)?(?:\s*(?:좀|전체|다|모두|한번|한\s*번|간단히|간략히|짧게|핵심만|요점만))?\s*(?:정리|요약)해)/;
const AGENDA_TIME_RE = /(?:오늘|내일|모레|글피|이번\s*주|다음\s*주|다다음\s*주|[월화수목금토일]요일|\d{4}\s*년|\d{1,2}\s*월\s*\d{1,2}\s*일|\d{1,2}\s*일|오전|오후|정오|자정|아침|점심|저녁|밤|(?:(?:^|\D)\d{1,2}|(?:^|[^가-힣])(?:열한|열두|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열))\s*시(?:\s*(?:\d{1,2}\s*분|반))?(?=$|[^가-힣]|(?:에(?:서(?:는|도|만)?|는|만|도|요)?|엔|까지(?:는|만|도|요)?|부터(?:는|만|도|요)?|(?:쯤|경|께)(?:에)?|으로|로|이나|나|이랑|랑|와|과|요|죠)(?=$|[^가-힣]))|\d{1,2}:\d{2})/;

export function isLikelyAgendaGoal(raw) {
  const t = typeof raw === 'string' ? raw.trim() : '';
  if (!t || t.length > 260) return false;
  const hasTaskWork = CHIEF_WORK_RE.test(t)
    || AGENDA_TASK_WORK_RE.test(t)
    || /요약해/.test(t.replace(/(?:일정|약속|캘린더|달력)(?:을|를|도|만)?(?:\s*(?:좀|전체|다|모두|한번|한\s*번|간단히|간략히|짧게|핵심만|요점만))?\s*(?:정리|요약)해/g, ''));
  if (hasTaskWork && !(AGENDA_EVENT_NOUN_RE.test(t) && AGENDA_BOOK_ACT_RE.test(t))) return false;
  if (!AGENDA_NOUN_RE.test(t)) return false;
  return AGENDA_ACT_RE.test(t) || AGENDA_TIME_RE.test(t);
}

/* 시간대와 한국어 시각 포맷 (콜론과 가운뎃점 남발 없이 읽기 쉬운 표현) */
function validZone(zone, fallback = '') {
  const z = typeof zone === 'string' ? zone.trim() : '';
  if (!z) return fallback;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: z });
    return z;
  } catch {
    return fallback;
  }
}

function defaultZone() {
  try {
    return validZone(Intl.DateTimeFormat().resolvedOptions().timeZone, 'Asia/Seoul');
  } catch {
    return 'Asia/Seoul';
  }
}

const pad2 = n => String(Math.max(0, Math.trunc(Number(n) || 0))).padStart(2, '0');
const zoneFormatters = new Map();

function getZoneFormatter(vz) {
  let fmt = zoneFormatters.get(vz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: vz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    zoneFormatters.set(vz, fmt);
  }
  return fmt;
}

export function partsInZone(ms, zone) {
  const d = new Date(ms);
  if (!Number.isFinite(d.getTime())) return null;
  const vz = validZone(zone, '');
  if (vz) {
    try {
      const fmt = getZoneFormatter(vz);
      const map = {};
      for (const p of fmt.formatToParts(d)) map[p.type] = p.value;
      const year = Number(map.year);
      const month = Number(map.month);
      const day = Number(map.day);
      let hour = Number(map.hour);
      if (hour === 24) hour = 0;
      const minute = Number(map.minute);
      if (Number.isFinite(year) && Number.isFinite(month) && Number.isFinite(day) && Number.isFinite(hour) && Number.isFinite(minute)) {
        return {
          year, month, day, hour, minute,
          dateStr: `${year}-${pad2(month)}-${pad2(day)}`,
          timeStr: `${pad2(hour)}:${pad2(minute)}`,
        };
      }
    } catch { /* 유효하지 않은 시간대 문자열은 로컬 시각으로 폴백 */ }
  }
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const hour = d.getHours();
  const minute = d.getMinutes();
  return {
    year, month, day, hour, minute,
    dateStr: `${year}-${pad2(month)}-${pad2(day)}`,
    timeStr: `${pad2(hour)}:${pad2(minute)}`,
  };
}

const RELATIVE_DAY_OFFSETS = Object.freeze({ 오늘: 0, 내일: 1, 모레: 2, 내일모레: 2, 글피: 3 });

function parseDateInputParts(dateStr, vz) {
  const s = String(dateStr || '').trim();
  if (!s) return null;
  if (Object.prototype.hasOwnProperty.call(RELATIVE_DAY_OFFSETS, s)) {
    const base = partsInZone(Date.now(), vz);
    if (!base) return null;
    const shifted = new Date(Date.UTC(base.year, base.month - 1, base.day + RELATIVE_DAY_OFFSETS[s]));
    return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() };
  }
  let year = 0, month = 0, day = 0;
  const full = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s)
    || /^(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일?$/.exec(s)
    || /^(\d{4})[./]\s*(\d{1,2})[./]\s*(\d{1,2})\.?$/.exec(s);
  if (full) {
    year = Number(full[1]);
    month = Number(full[2]);
    day = Number(full[3]);
  } else {
    const md = /^(\d{1,2})\s*월\s*(\d{1,2})\s*일?$/.exec(s);
    if (!md) return null;
    const base = partsInZone(Date.now(), vz);
    if (!base) return null;
    year = base.year;
    month = Number(md[1]);
    day = Number(md[2]);
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const calCheck = new Date(Date.UTC(year, month - 1, day));
  if (calCheck.getUTCFullYear() !== year || calCheck.getUTCMonth() + 1 !== month || calCheck.getUTCDate() !== day) return null;
  return { year, month, day };
}

function parseTimeInputParts(timeStr) {
  const s = String(timeStr || '').trim();
  if (!s) return null;
  if (s === '정오') return { hour: 12, minute: 0 };
  if (s === '자정') return { hour: 0, minute: 0 };
  const hm = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (hm) {
    const hour = Number(hm[1]), minute = Number(hm[2]);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
    return { hour, minute };
  }
  const kor = /^(?:(오전|아침|새벽|오후|낮|점심|저녁|밤)\s*)?(\d{1,2})\s*(?:시(?:\s*(?:(\d{1,2})\s*분?|(반)))?|:(\d{2}))$/.exec(s);
  if (!kor) return null;
  const period = kor[1] || '';
  let hour = Number(kor[2]);
  const minute = kor[4] ? 30 : kor[3] !== undefined ? Number(kor[3]) : kor[5] !== undefined ? Number(kor[5]) : 0;
  if (minute < 0 || minute > 59) return null;
  if (period) {
    if (hour < 1 || hour > 12) return null;
    if (period === '오전' || period === '아침' || period === '새벽') {
      hour = hour === 12 ? 0 : hour;
    } else if (period === '저녁' || period === '밤') {
      hour = hour === 12 ? 0 : hour + 12;
    } else if (period === '오후') {
      hour = hour === 12 ? 12 : hour + 12;
    } else if (period === '낮' || period === '점심') {
      hour = hour === 12 ? 12 : (hour < 7 ? hour + 12 : hour);
    }
  } else if (hour < 0 || hour > 23) {
    return null;
  }
  return { hour, minute };
}

export function epochFromZoneInputs(dateStr, timeStr, zone) {
  const vz = validZone(zone, '');
  const dp = parseDateInputParts(dateStr, vz);
  const tp = parseTimeInputParts(timeStr);
  if (!dp || !tp) return null;
  const { year: y, month: m, day: d } = dp;
  const { hour: hh, minute: mm } = tp;
  if (vz) {
    try {
      const targetWall = Date.UTC(y, m - 1, d, hh, mm, 0, 0);
      const offsets = new Set();
      for (const h of [-18, -6, -3, -1, 0, 1, 3, 6, 18]) {
        const sample = targetWall + h * 3600000;
        const p = partsInZone(sample, vz);
        if (!p) continue;
        const off = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, 0, 0) - sample;
        offsets.add(off);
        const guess = targetWall - off;
        const pGuess = partsInZone(guess, vz);
        if (pGuess) {
          offsets.add(Date.UTC(pGuess.year, pGuess.month - 1, pGuess.day, pGuess.hour, pGuess.minute, 0, 0) - guess);
        }
      }
      const matches = new Set();
      for (const off of offsets) {
        const cand = targetWall - off;
        const check = partsInZone(cand, vz);
        if (check && check.year === y && check.month === m && check.day === d && check.hour === hh && check.minute === mm) {
          matches.add(cand);
        }
      }
      return matches.size === 1 ? [...matches][0] : null;
    } catch { /* 로컬 폴백 */ }
  }
  const localDate = new Date(y, m - 1, d, hh, mm, 0, 0);
  const localMs = localDate.getTime();
  if (!Number.isFinite(localMs)) return null;
  if (
    localDate.getFullYear() !== y
    || localDate.getMonth() + 1 !== m
    || localDate.getDate() !== d
    || localDate.getHours() !== hh
    || localDate.getMinutes() !== mm
  ) return null;
  for (const shiftMin of [-60, -30, 30, 60]) {
    const alt = new Date(localMs + shiftMin * 60000);
    if (
      alt.getFullYear() === y
      && alt.getMonth() + 1 === m
      && alt.getDate() === d
      && alt.getHours() === hh
      && alt.getMinutes() === mm
    ) return null;
  }
  return localMs;
}

function koreanClock(hour, minute) {
  const period = hour < 12 ? '오전' : '오후';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return minute > 0 ? `${period} ${h12}시 ${minute}분` : `${period} ${h12}시`;
}

export function formatKoreanDateTime(ms, zone, nowMs = Date.now()) {
  const p = partsInZone(ms, zone);
  if (!p) return '';
  const nowP = partsInZone(nowMs, zone);
  const yearPrefix = nowP && nowP.year !== p.year ? `${p.year}년 ` : '';
  return `${yearPrefix}${p.month}월 ${p.day}일 ${koreanClock(p.hour, p.minute)}`;
}

function formatKoreanRange(startMs, endMs, zone, nowMs = Date.now()) {
  const s = partsInZone(startMs, zone);
  if (!s) return '';
  const startText = formatKoreanDateTime(startMs, zone, nowMs);
  if (!Number.isFinite(endMs) || endMs <= startMs) return startText;
  const e = partsInZone(endMs, zone);
  if (!e) return startText;
  if (s.dateStr === e.dateStr) return `${startText} ~ ${koreanClock(e.hour, e.minute)}`;
  return `${startText} ~ ${formatKoreanDateTime(endMs, zone, nowMs)}`;
}

function formatHhMmWords(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return String(hhmm || '');
  return koreanClock(Number(m[1]), Number(m[2]));
}

function cleanUiText(v, fallback = '') {
  return safeText(v, fallback);
}

function cleanUserContent(v) {
  return cleanDynamicText(v, '');
}

/* 오류 코드별 자연스러운 한국어 안내 */
const ERROR_SAY = Object.freeze({
  AUTH_CHANGED: '로그인한 계정이 바뀌어 이전 일정을 비웠습니다. 새 계정 기준으로 다시 불러옵니다.',
  SIGN_IN_REQUIRED: '로그인한 뒤에 일정을 관리할 수 있습니다.',
  STALE: '다른 화면에서 일정이 바뀌어 최신 목록을 다시 불러왔습니다. 내용을 확인한 뒤 다시 눌러 주세요.',
  CONFLICT: '선택한 시각에 다른 일정이 겹칩니다. 기존 일정은 변경하지 않으니 다른 후보 시각을 골라 주세요.',
  PAST: '이미 지난 시각으로는 약속을 잡을 수 없습니다. 지금 이후 시각으로 골라 주세요.',
  VALUE: '입력한 제목이나 날짜, 시각, 분 단위 값을 다시 확인해 주세요.',
  NOT_FOUND: '선택한 약속을 찾지 못했습니다. 최신 목록에서 다시 골라 주세요.',
  OFFLINE: '인터넷에 연결되어 있지 않습니다. 이 PC의 일정은 그대로 저장되며 연결된 뒤 다시 동기화할 수 있습니다.',
  NETWORK_ERROR: '네트워크 연결이 불안정합니다. 인터넷이 끊겨도 이 PC의 일정은 그대로 저장하고 볼 수 있습니다.',
  CAL_UNCONFIGURED: '이 PC에는 Google 달력 연결 설정이 아직 준비되어 있지 않습니다.',
  CAL_NOT_CONFIGURED: '이 PC에는 Google 달력 연결 설정이 아직 준비되어 있지 않습니다.',
  CAL_DISABLED: 'Google Cloud에서 Calendar API 사용 설정이 필요합니다. 사용 설정을 켠 뒤 다시 연결해 주세요.',
  CAL_ACCOUNT: '연결할 계정이 솔리오에 등록한 기본 Google 주소와 일치해야 합니다. 기본 Google 주소로 다시 연결해 주세요.',
  CAL_NOT_CONNECTED: 'Google 달력이 아직 연결되어 있지 않습니다. 먼저 달력을 연결해 주세요.',
  CAL_WRITE_REQUIRED: '솔리오 전용 달력 사본 쓰기 동의가 필요합니다. 사본 쓰기 동의로 다시 연결해 주세요.',
  CAL_AUTH_FAILED: 'Google 달력 인증을 마치지 못했거나 만료되었습니다. 다시 연결해 주세요.',
  CAL_CANCELLED: 'Google 달력 연결을 취소했습니다.',
  CAL_OFFLINE: '인터넷이 끊겨 Google 달력에 연결하지 못했습니다. 약속은 이 PC에 그대로 보관되며 연결된 뒤 다시 반영할 수 있습니다.',
  CAL_NETWORK: 'Google 달력 서버에 연결하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.',
  CAL_CONFLICT: 'Google 달력에 겹치는 일정이 있어 덮어쓰지 않았습니다. 달력을 다시 조회하거나 시각을 옮겨 주세요.',
  CAL_NOT_FOUND: 'Google 달력에서 이 약속의 사본을 찾지 못했습니다. 달력을 다시 조회해 상태를 맞춰 주세요.',
  CAL_FORBIDDEN: '회사 공간에서만 Google 달력 연결과 사본 동기화를 사용할 수 있습니다.',
  CAL_PERSONAL_FORBIDDEN: '개인 공간에서는 Google 달력을 연결하지 않습니다.',
  CAL_ERROR: 'Google 달력 요청을 처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
  VOICE_UNAVAILABLE: '이 PC에서 음성 인식을 사용할 수 없습니다. 입력 상자에 글로 직접 적어 주세요.',
  VOICE_DENIED: '마이크 권한이 꺼져 있어 음성을 듣지 못했습니다. 권한을 켜거나 글로 직접 적어 주세요.',
  VOICE_TIMEOUT: '음성이 들리지 않아 듣기를 마쳤습니다. 다시 누르거나 글로 직접 적어 주세요.',
  VOICE_EMPTY: '인식된 문장이 없습니다. 다시 말씀하시거나 글로 직접 적어 주세요.',
  VOICE_CANCELLED: '음성 듣기를 취소했습니다.',
  VOICE_BUSY: '이미 음성을 듣고 있습니다.',
  VOICE_FAILED: '음성을 문장으로 바꾸지 못했습니다. 글로 직접 적어 주세요.',
});

export function agendaErrorSay(res) {
  if (!res || res.ok === true) return '';
  const code = typeof res.code === 'string' ? res.code.trim() : '';
  if (code && ERROR_SAY[code]) return ERROR_SAY[code];
  if (code.startsWith('CAL_')) {
    if (code.includes('DISABLED')) return ERROR_SAY.CAL_DISABLED;
    if (code.includes('ACCOUNT')) return ERROR_SAY.CAL_ACCOUNT;
    if (code.includes('OFFLINE') || code.includes('NET')) return ERROR_SAY.CAL_OFFLINE;
    if (code.includes('CONFLICT')) return ERROR_SAY.CAL_CONFLICT;
    if (code.includes('WRITE') || code.includes('CONSENT')) return ERROR_SAY.CAL_WRITE_REQUIRED;
    if (code.includes('AUTH') || code.includes('EXPIRED')) return ERROR_SAY.CAL_AUTH_FAILED;
    return ERROR_SAY.CAL_ERROR;
  }
  if (code.startsWith('VOICE_')) return ERROR_SAY.VOICE_FAILED;
  if (typeof res.message === 'string' && /[가-힣]/.test(res.message)) return cleanUiText(res.message, '요청을 처리하지 못했습니다. 다시 시도해 주세요.');
  return '요청을 처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
}

const RESULT_META = Object.freeze({
  pending: { label: '예정됨', tone: 'muted' },
  past: { label: '지난 약속', tone: 'muted' },
  requested: { label: '자료 보내기로 함', tone: 'info' },
  completed: { label: '잘 마침', tone: 'ok' },
  declined: { label: '거절하심', tone: 'danger' },
});
/* 답을 적지 않은 채 시각이 지난 약속을 「예정됨」이라고 하지 않는다 */
const resultMeta = ev => RESULT_META[ev.result === 'pending' && ev.end <= Date.now() ? 'past' : ev.result] || RESULT_META.pending;

const SYNC_META = Object.freeze({
  local: { label: '이 PC에만 저장됨', tone: 'muted' },
  synced: { label: 'Google 사본 반영됨', tone: 'ok' },
  pending: { label: '사본 반영 필요', tone: 'warn' },
  conflict: { label: 'Google 사본 충돌', tone: 'danger' },
  error: { label: '동기화 확인 필요', tone: 'danger' },
});

const REMOTE_SYNC_STATES = new Set(['synced', 'pending', 'error', 'conflict']);

function hasRemoteCopyState(sync) {
  return REMOTE_SYNC_STATES.has(sync);
}

function defaultDateTimeStrings(zone, nowMs = Date.now()) {
  const nextHour = Math.ceil((nowMs + 10 * 60000) / 3600000) * 3600000;
  const p = partsInZone(nextHour, zone) || partsInZone(nowMs + 3600000, '');
  return {
    date: p ? p.dateStr : '2026-12-16',
    time: p ? p.timeStr : '10:00',
  };
}

function defaultSettings() {
  return {
    morning: '09:00',
    enabled: true,
    preference: 'am',
    quietStart: '22:00',
    quietEnd: '07:00',
    pausedUntil: 0,
  };
}

function normalizeSettings(raw) {
  const base = defaultSettings();
  if (!raw || typeof raw !== 'object') return base;
  return {
    morning: typeof raw.morning === 'string' && /^\d{2}:\d{2}$/.test(raw.morning) ? raw.morning : base.morning,
    enabled: raw.enabled !== false,
    preference: raw.preference === 'pm' ? 'pm' : 'am',
    quietStart: typeof raw.quietStart === 'string' && /^\d{2}:\d{2}$/.test(raw.quietStart) ? raw.quietStart : base.quietStart,
    quietEnd: typeof raw.quietEnd === 'string' && /^\d{2}:\d{2}$/.test(raw.quietEnd) ? raw.quietEnd : base.quietEnd,
    pausedUntil: typeof raw.pausedUntil === 'number' && Number.isFinite(raw.pausedUntil) && raw.pausedUntil > 0 ? raw.pausedUntil : 0,
  };
}

function normalizeCalendar(raw, compartment) {
  if (compartment !== 'company' || !raw || typeof raw !== 'object') {
    return { configured: false, connected: false, write: false, email: '' };
  }
  return {
    configured: raw.configured === true,
    connected: raw.connected === true,
    write: raw.write === true,
    email: typeof raw.email === 'string' ? cleanUserContent(raw.email.trim()) : '',
  };
}

function normalizeEvent(raw, fallbackZone = defaultZone(), compartment = 'company') {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id) return null;
  const isCompany = compartment === 'company';
  const zone = validZone(raw.zone, validZone(fallbackZone, defaultZone()));
  const start = typeof raw.start === 'number' && Number.isFinite(raw.start) ? raw.start : 0;
  const minutes = typeof raw.minutes === 'number' && Number.isFinite(raw.minutes) && raw.minutes > 0 ? Math.round(raw.minutes) : 60;
  const end = typeof raw.end === 'number' && Number.isFinite(raw.end) && raw.end >= start ? raw.end : start + minutes * 60000;
  const steps = Array.isArray(raw.steps)
    ? raw.steps.filter(s => s && typeof s === 'object' && typeof s.key === 'string').map(s => ({
      key: s.key,
      label: cleanUserContent(typeof s.label === 'string' ? s.label : s.key),
      start: typeof s.start === 'number' && Number.isFinite(s.start) ? s.start : null,
      end: typeof s.end === 'number' && Number.isFinite(s.end) ? s.end : null,
      done: s.done === true,
      body: cleanUserContent(typeof s.body === 'string' ? s.body : ''),
    }))
    : [];
  const result = ['pending', 'requested', 'declined', 'completed'].includes(raw.result) ? raw.result : 'pending';
  const declined = raw.declined === true || result === 'declined';
  const sync = isCompany && ['local', 'synced', 'conflict', 'pending', 'error'].includes(raw.sync) ? raw.sync : 'local';
  const rawRemoteStart = typeof raw.remoteStart === 'number' ? raw.remoteStart : raw.remote?.start;
  const rawRemoteEnd = typeof raw.remoteEnd === 'number' ? raw.remoteEnd : raw.remote?.end;
  const remoteStart = isCompany && typeof rawRemoteStart === 'number' && Number.isFinite(rawRemoteStart) && rawRemoteStart > 0 ? rawRemoteStart : null;
  const remoteEnd = isCompany && typeof rawRemoteEnd === 'number' && Number.isFinite(rawRemoteEnd) && rawRemoteEnd > 0 ? rawRemoteEnd : null;
  return {
    id: raw.id,
    title: cleanUserContent(typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : '이름 없는 약속'),
    start,
    end,
    minutes,
    before: typeof raw.before === 'number' && Number.isFinite(raw.before) && raw.before >= 0 ? Math.round(raw.before) : 0,
    after: typeof raw.after === 'number' && Number.isFinite(raw.after) && raw.after >= 0 ? Math.round(raw.after) : 0,
    zone,
    notes: cleanUserContent(typeof raw.notes === 'string' ? raw.notes : ''),
    steps,
    result,
    cancelled: raw.cancelled === true,
    draft: !declined && typeof raw.draft === 'string' ? cleanUserContent(raw.draft) : '',
    sync,
    remoteStart,
    remoteEnd,
    declined,
  };
}

let uidCounter = 0;

export function createSolioAgenda({
  doc = globalThis.document,
  api = null,
  getCompartment = () => 'company',
  onAuthChanged = () => {},
  onSendToChiefGoal = null,
} = {}) {
  const uid = 'ag' + (++uidCounter);
  const root = doc.createElement('section');
  root.className = 'sc-ag';
  root.setAttribute('aria-label', '일정과 약속 관리');

  function mk(tag, cls = '', text = '') {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text !== '' && text !== null && text !== undefined) n.textContent = String(text);
    return n;
  }

  function mkBtn(text, cls, act, arg = '', disabled = false) {
    const b = mk('button', cls, text);
    b.type = 'button';
    b.dataset.agAct = act;
    if (arg !== '' && arg !== null && arg !== undefined) b.dataset.agArg = String(arg);
    b.disabled = disabled === true;
    return b;
  }

  let roomOpen = false;
  let disposed = false;
  let gen = 0;
  let voiceGen = 0;
  let connectGen = 0;

  function freshState(compartment = 'company') {
    const zone = defaultZone();
    const dt = defaultDateTimeStrings(zone);
    return {
      compartment: compartment === 'personal' ? 'personal' : 'company',
      open: false,
      loaded: false,
      loading: false,
      busy: false,
      voiceBusy: false,
      voiceSnap: null,
      connectBusy: false,
      connectSnap: null,
      session: '',
      revision: 0,
      events: [],
      settings: defaultSettings(),
      calendar: normalizeCalendar(null, compartment),
      briefing: '',
      selectedId: '',
      pendingSelectId: '',
      responseDrafts: new Map(),
      error: '',
      notice: '',
      noticeTone: 'info',
      handoffText: '',
      formOpen: true,
      extraFormOpen: false,
      calendarOpen: false,
      settingsOpen: false,
      editingId: '',
      origEvent: null,
      origStart: null,
      origMinutes: null,
      origDeclined: false,
      origResult: 'pending',
      baseZone: zone,
      zone,
      defaultDate: dt.date,
      defaultTime: dt.time,
      preview: null,
      previewSig: '',
      previewRequestedStart: null,
      pickedStart: null,
      overlapChosen: false,
      confirmAllowId: '',
      confirmRemoveCopyId: '',
      cancelledCopyPromptId: '',
      undoCancelId: '',
      writeConsent: false,
      settingsDirty: false,
    };
  }

  let st = freshState(getCompartment());

  /* ── 영구 고정 DOM 골격 (편집 중에도 입력 요소가 절대 분리되지 않아 IME 및 포커스 보존) ── */
  const foldBtn = mk('button', 'ag-fold-btn');
  foldBtn.type = 'button';
  foldBtn.id = `${uid}-fold`;
  foldBtn.dataset.agAct = 'toggle-main';
  const foldMain = mk('span', 'ag-fold-main');
  const foldTitle = mk('span', 'ag-fold-title', '일정과 약속');
  const foldSum = mk('span', 'ag-fold-sum', '');
  const foldInd = mk('span', 'ag-fold-ind', '펼치기');
  foldMain.append(foldTitle, foldSum);
  foldBtn.append(foldMain, foldInd);

  const bodyEl = mk('div', 'ag-body');
  bodyEl.id = `${uid}-body`;
  foldBtn.setAttribute('aria-controls', bodyEl.id);

  const feedbackBox = mk('div');
  const briefEl = mk('p', 'ag-brief');
  briefEl.hidden = true;

  /* 1) 약속 등록 및 수정 섹션 (고정 입력 필드!) */
  const formSec = mk('section', 'ag-subsec');
  const formHeadBtn = mk('button', 'ag-subhead');
  formHeadBtn.type = 'button';
  formHeadBtn.dataset.agAct = 'toggle-form';
  const formHeadTitle = mk('span', 'ag-subhead-t', '새 약속 등록');
  const formHeadMeta = mk('span', 'ag-subhead-m', '접기');
  formHeadBtn.append(formHeadTitle, formHeadMeta);

  const formBody = mk('div', 'ag-subbody');
  formBody.id = `${uid}-form-body`;
  formHeadBtn.setAttribute('aria-controls', formBody.id);

  // 한국어 명령 + 음성 입력 줄
  const cmdField = mk('div', 'ag-field');
  const cmdLabel = mk('label', 'ag-label', '한 줄 명령이나 음성으로 채우기');
  const cmdInput = mk('input', 'ag-input');
  cmdInput.type = 'text';
  cmdInput.id = `${uid}-cmd`;
  cmdInput.maxLength = 300;
  cmdInput.placeholder = '예 내일 오후 2시 박 대표님 미팅 60분';
  cmdLabel.setAttribute('for', cmdInput.id);

  const parseBtn = mkBtn('문장 해석', 'ag-btn', 'parse');
  const voiceBtn = mkBtn('음성으로 적기', 'ag-btn', 'voice');
  const handoffGoalBtn = mkBtn('일반 목표 계획으로 보내기', 'ag-btn', 'send-chief-goal');
  handoffGoalBtn.hidden = true;
  const cmdRow = mk('div', 'ag-cmd-row');
  cmdRow.append(cmdInput, parseBtn, voiceBtn, handoffGoalBtn);
  const cmdHint = mk('p', 'ag-hint', '문장을 해석한 뒤에도 아래 제목과 날짜, 시각을 직접 고칠 수 있습니다.');
  cmdField.append(cmdLabel, cmdRow, cmdHint);

  // 제목 입력
  const titleField = mk('div', 'ag-field');
  const titleLabel = mk('label', 'ag-label', '약속 제목');
  const titleInput = mk('input', 'ag-input');
  titleInput.type = 'text';
  titleInput.id = `${uid}-title`;
  titleInput.maxLength = 120;
  titleInput.placeholder = '예 거래처 견적 미팅';
  titleLabel.setAttribute('for', titleInput.id);
  titleField.append(titleLabel, titleInput);

  // 날짜 / 시각 / 길이 3열 그리드
  const dtGrid = mk('div', 'ag-grid-3');
  const dateField = mk('div', 'ag-field');
  const dateLabel = mk('label', 'ag-label', '시작 날짜');
  const dateInput = mk('input', 'ag-input');
  dateInput.type = 'date';
  dateInput.id = `${uid}-date`;
  dateLabel.setAttribute('for', dateInput.id);
  dateField.append(dateLabel, dateInput);

  const timeField = mk('div', 'ag-field');
  const timeLabel = mk('label', 'ag-label', '시작 시각');
  const timeInput = mk('input', 'ag-input');
  timeInput.type = 'time';
  timeInput.id = `${uid}-time`;
  timeLabel.setAttribute('for', timeInput.id);
  timeField.append(timeLabel, timeInput);

  const minField = mk('div', 'ag-field');
  const minLabel = mk('label', 'ag-label', '소요 시간 (분)');
  const minInput = mk('input', 'ag-input');
  minInput.type = 'number';
  minInput.id = `${uid}-minutes`;
  minInput.min = '5';
  minInput.max = '1440';
  minInput.step = '5';
  minLabel.setAttribute('for', minInput.id);
  minField.append(minLabel, minInput);
  dtGrid.append(dateField, timeField, minField);

  // 접을 수 있는 앞뒤 이동 시간과 메모
  const extraToggleBtn = mkBtn('앞뒤 이동 시간과 메모 펼치기', 'ag-btn', 'toggle-extra-form');
  const extraBox = mk('div', 'ag-subbody');
  extraBox.id = `${uid}-extra-form`;
  extraToggleBtn.setAttribute('aria-controls', extraBox.id);

  const moveGrid = mk('div', 'ag-grid-2');
  const beforeField = mk('div', 'ag-field');
  const beforeLabel = mk('label', 'ag-label', '앞 이동 시간 (분)');
  const beforeInput = mk('input', 'ag-input');
  beforeInput.type = 'number';
  beforeInput.id = `${uid}-before`;
  beforeInput.min = '0';
  beforeInput.max = '720';
  beforeInput.step = '5';
  beforeLabel.setAttribute('for', beforeInput.id);
  beforeField.append(beforeLabel, beforeInput);

  const afterField = mk('div', 'ag-field');
  const afterLabel = mk('label', 'ag-label', '뒤 이동 시간 (분)');
  const afterInput = mk('input', 'ag-input');
  afterInput.type = 'number';
  afterInput.id = `${uid}-after`;
  afterInput.min = '0';
  afterInput.max = '720';
  afterInput.step = '5';
  afterLabel.setAttribute('for', afterInput.id);
  afterField.append(afterLabel, afterInput);
  moveGrid.append(beforeField, afterField);

  const notesField = mk('div', 'ag-field');
  const notesLabel = mk('label', 'ag-label', '준비 메모');
  const notesInput = mk('textarea', 'ag-textarea');
  notesInput.id = `${uid}-notes`;
  notesInput.rows = 2;
  notesInput.maxLength = 1000;
  notesInput.placeholder = '챙길 서류나 장소를 적어 두세요';
  notesLabel.setAttribute('for', notesInput.id);
  notesField.append(notesLabel, notesInput);

  extraBox.append(moveGrid, notesField);

  const timeChangeWarn = mk('p', 'ag-msg ag-msg-warn');
  timeChangeWarn.hidden = true;

  const formActRow = mk('div', 'ag-actions');
  const editCancelBtn = mkBtn('수정 취소하고 새 약속으로', 'ag-btn', 'cancel-edit');
  editCancelBtn.hidden = true;
  const previewBtn = mkBtn('시간 후보와 준비 단계 보기', 'ag-btn-main', 'preview');
  formActRow.append(editCancelBtn, previewBtn);

  const previewHost = mk('div');

  formBody.append(cmdField, titleField, dtGrid, extraToggleBtn, extraBox, timeChangeWarn, formActRow, previewHost);
  formSec.append(formHeadBtn, formBody);

  /* 2) 앞으로 7일 판, 등록된 약속 목록, 선택 상세(넓으면 목록과 상세를 나란히) */
  const listSec = mk('section', 'ag-subsec ag-plan');
  const listHead = mk('div', 'ag-actions ag-actions-between');
  const listTitleEl = mk('span', 'ag-subhead-t', '등록된 약속');
  const reloadListBtn = mkBtn('목록 새로 읽기', 'ag-btn', 'reload-list');
  listHead.append(listTitleEl, reloadListBtn);
  const weekHost = mk('div', 'ag-weekhost');
  const listHost = mk('div', 'ag-listhost');
  const detailHost = mk('div', 'ag-detailhost');
  listSec.append(listHead, weekHost, listHost, detailHost);

  /* 3) 회사 공간 전용 Google 달력 연결 섹션 (개인 공간에서는 완전히 숨기고 비움) */
  const calSec = mk('section', 'ag-subsec');
  const calHeadBtn = mk('button', 'ag-subhead');
  calHeadBtn.type = 'button';
  calHeadBtn.dataset.agAct = 'toggle-calendar';
  const calHeadTitle = mk('span', 'ag-subhead-t', 'Google 달력 연결');
  const calHeadMeta = mk('span', 'ag-subhead-m', '펼치기');
  calHeadBtn.append(calHeadTitle, calHeadMeta);
  const calBody = mk('div', 'ag-subbody');
  calBody.id = `${uid}-cal-body`;
  calHeadBtn.setAttribute('aria-controls', calBody.id);
  calSec.append(calHeadBtn, calBody);

  /* 4) 알림과 브리핑 설정 섹션 (고정 입력 필드!) */
  const setSec = mk('section', 'ag-subsec');
  const setHeadBtn = mk('button', 'ag-subhead');
  setHeadBtn.type = 'button';
  setHeadBtn.dataset.agAct = 'toggle-settings';
  const setHeadTitle = mk('span', 'ag-subhead-t', '알림과 브리핑 설정');
  const setHeadMeta = mk('span', 'ag-subhead-m', '펼치기');
  setHeadBtn.append(setHeadTitle, setHeadMeta);

  const setBody = mk('div', 'ag-subbody');
  setBody.id = `${uid}-set-body`;
  setHeadBtn.setAttribute('aria-controls', setBody.id);

  const enabledRow = mk('label', 'ag-check-row');
  const enabledCheck = mk('input');
  enabledCheck.type = 'checkbox';
  enabledCheck.id = `${uid}-set-enabled`;
  const enabledText = mk('span', '', '일정 준비 알림과 아침 브리핑 켜기');
  enabledRow.append(enabledCheck, enabledText);

  const setGrid1 = mk('div', 'ag-grid-2');
  const morningField = mk('div', 'ag-field');
  const morningLabel = mk('label', 'ag-label', '아침 브리핑 시각');
  const morningInput = mk('input', 'ag-input');
  morningInput.type = 'time';
  morningInput.id = `${uid}-set-morning`;
  morningLabel.setAttribute('for', morningInput.id);
  morningField.append(morningLabel, morningInput);

  const prefField = mk('div', 'ag-field');
  const prefLabel = mk('span', 'ag-label', '후보 추천 선호 시간대');
  const prefRow = mk('div', 'ag-actions ag-actions-start');
  const prefAmBtn = mkBtn('오전 선호', 'ag-chip', 'set-pref', 'am');
  const prefPmBtn = mkBtn('오후 선호', 'ag-chip', 'set-pref', 'pm');
  prefRow.append(prefAmBtn, prefPmBtn);
  prefField.append(prefLabel, prefRow);
  setGrid1.append(morningField, prefField);

  const setGrid2 = mk('div', 'ag-grid-2');
  const quietStartField = mk('div', 'ag-field');
  const quietStartLabel = mk('label', 'ag-label', '방해 금지 시작 시각');
  const quietStartInput = mk('input', 'ag-input');
  quietStartInput.type = 'time';
  quietStartInput.id = `${uid}-set-qstart`;
  quietStartLabel.setAttribute('for', quietStartInput.id);
  quietStartField.append(quietStartLabel, quietStartInput);

  const quietEndField = mk('div', 'ag-field');
  const quietEndLabel = mk('label', 'ag-label', '방해 금지 종료 시각');
  const quietEndInput = mk('input', 'ag-input');
  quietEndInput.type = 'time';
  quietEndInput.id = `${uid}-set-qend`;
  quietEndLabel.setAttribute('for', quietEndInput.id);
  quietEndField.append(quietEndLabel, quietEndInput);
  setGrid2.append(quietStartField, quietEndField);

  const pauseHost = mk('div');
  const setActRow = mk('div', 'ag-actions');
  const testNotifBtn = mkBtn('알림 직접 시험', 'ag-btn', 'test-notification');
  const saveSetBtn = mkBtn('알림 설정 저장', 'ag-btn-main', 'save-settings');
  setActRow.append(testNotifBtn, saveSetBtn);

  setBody.append(enabledRow, setGrid1, setGrid2, pauseHost, setActRow);
  setSec.append(setHeadBtn, setBody);

  // 펼치면 이번 주 판과 고른 약속부터 보이고, 새 약속 등록은 그 아래에 둔다
  bodyEl.append(feedbackBox, briefEl, listSec, formSec, calSec, setSec);
  root.append(foldBtn, bodyEl);

  /* ── 폼 값 읽기 / 쓰기 헬퍼 ── */
  let prefDraft = 'am';

  function clearPreviewState() {
    st.preview = null;
    st.previewSig = '';
    st.previewRequestedStart = null;
    st.pickedStart = null;
    st.overlapChosen = false;
  }

  function effectiveDraftFor(ev) {
    if (!ev || ev.declined || ev.result === 'declined') return '';
    return (ev.draft && ev.draft.trim()) || (st.responseDrafts.get(ev.id) || '').trim();
  }

  function resetFormFields({ keepZone = false } = {}) {
    if (!keepZone && st.baseZone) st.zone = validZone(st.baseZone, defaultZone());
    const dt = defaultDateTimeStrings(st.zone);
    st.editingId = '';
    st.origEvent = null;
    st.origStart = null;
    st.origMinutes = null;
    st.origDeclined = false;
    st.origResult = 'pending';
    clearPreviewState();
    st.handoffText = '';
    cmdInput.value = '';
    titleInput.value = '';
    dateInput.value = dt.date;
    timeInput.value = dt.time;
    minInput.value = '60';
    beforeInput.value = '0';
    afterInput.value = '0';
    notesInput.value = '';
  }

  function loadEventIntoForm(ev) {
    if (!ev) return;
    const evZone = validZone(ev.zone, st.zone);
    const p = partsInZone(ev.start, evZone);
    const declined = ev.declined === true || ev.result === 'declined';
    st.editingId = ev.id;
    st.origEvent = {
      id: ev.id,
      title: ev.title,
      start: ev.start,
      minutes: ev.minutes,
      before: ev.before,
      after: ev.after,
      notes: ev.notes,
      zone: evZone,
      declined,
      result: ev.result,
    };
    st.origStart = ev.start;
    st.origMinutes = ev.minutes;
    st.origDeclined = declined;
    st.origResult = ev.result;
    st.zone = evZone;
    st.handoffText = '';
    clearPreviewState();
    st.formOpen = true;
    if (ev.before > 0 || ev.after > 0 || ev.notes) st.extraFormOpen = true;
    cmdInput.value = '';
    titleInput.value = ev.title;
    dateInput.value = p ? p.dateStr : defaultDateTimeStrings(st.zone).date;
    timeInput.value = p ? p.timeStr : '10:00';
    minInput.value = String(ev.minutes);
    beforeInput.value = String(ev.before);
    afterInput.value = String(ev.after);
    notesInput.value = ev.notes;
  }

  function syncSettingsInputsFromState() {
    if (st.settingsDirty) return;
    const s = st.settings || defaultSettings();
    enabledCheck.checked = s.enabled !== false;
    morningInput.value = s.morning;
    prefDraft = s.preference === 'pm' ? 'pm' : 'am';
    quietStartInput.value = s.quietStart;
    quietEndInput.value = s.quietEnd;
  }

  function readFormValues() {
    const title = String(titleInput.value || '').trim();
    const dateStr = String(dateInput.value || '').trim();
    const timeStr = String(timeInput.value || '').trim();
    const start = epochFromZoneInputs(dateStr, timeStr, st.zone);
    const minRaw = Number.parseInt(String(minInput.value || '60'), 10);
    const minutes = Number.isFinite(minRaw) && minRaw > 0 ? Math.min(1440, minRaw) : 0;
    const befRaw = Number.parseInt(String(beforeInput.value || '0'), 10);
    const before = Number.isFinite(befRaw) && befRaw >= 0 ? Math.min(720, befRaw) : 0;
    const aftRaw = Number.parseInt(String(afterInput.value || '0'), 10);
    const after = Number.isFinite(aftRaw) && aftRaw >= 0 ? Math.min(720, aftRaw) : 0;
    const notes = String(notesInput.value || '').trim();
    return { title, dateStr, timeStr, start, minutes, before, after, notes };
  }

  function formSignature(vals = readFormValues()) {
    return [st.editingId, vals.title, vals.start ?? 'null', vals.minutes, vals.before, vals.after, vals.notes].join('\u0001');
  }

  function isTimeChangedFromOriginal(effectiveStart, minutes) {
    if (!st.editingId || !Number.isFinite(st.origStart)) return false;
    return (Number.isFinite(effectiveStart) && effectiveStart !== st.origStart) || (Number.isFinite(minutes) && minutes !== st.origMinutes);
  }

  /* ── 포커스 보존 유틸리티 ── */
  function captureFocusIn(container) {
    const a = doc.activeElement;
    if (!a || !container.contains(a)) return null;
    return {
      act: a.dataset?.agAct || '',
      arg: a.dataset?.agArg || '',
      id: a.id || '',
    };
  }

  function restoreFocusIn(container, snap) {
    if (!snap) return;
    let target = null;
    if (snap.id) target = container.querySelector(`#${snap.id}`);
    if (!target && snap.act) {
      target = [...container.querySelectorAll('[data-ag-act]')].find(
        n => n.dataset.agAct === snap.act && (n.dataset.agArg || '') === snap.arg && !n.disabled
      ) || null;
    }
    if (target && doc.activeElement !== target && !target.disabled) {
      try { target.focus({ preventScroll: true }); } catch { target.focus?.(); }
    }
  }

  /* ── 부분 그리기 (고정 입력 필드는 건드리지 않고 상태 표시와 동적 목록만 갱신) ── */
  function paintTimeChangeHint() {
    const vals = readFormValues();
    const candidateStart = st.preview && st.previewSig === formSignature(vals) && Number.isFinite(st.pickedStart) ? st.pickedStart : vals.start;
    const changed = isTimeChangedFromOriginal(candidateStart, vals.minutes);
    timeChangeWarn.hidden = !changed;
    if (changed) {
      timeChangeWarn.textContent = st.origDeclined
        ? '시각이나 길이를 바꾸어 저장해도 상대방이 거절한 상태는 그대로 유지됩니다.'
        : '시각이나 길이를 바꾸어 저장하면 진행 결과는 예정 상태로 돌아갑니다.';
    }
  }

  function paintPreview() {
    const focusSnap = captureFocusIn(previewHost);
    previewHost.replaceChildren();
    if (!st.preview) return;

    const locked = st.busy || st.connectBusy;
    const vals = readFormValues();
    const sigMatch = st.previewSig === formSignature(vals);
    const box = mk('div', 'ag-preview');

    if (!sigMatch) {
      box.append(mk('p', 'ag-msg ag-msg-warn', '입력한 값이 바뀌었습니다. 시간 후보와 준비 단계 보기를 다시 눌러 확인해 주세요.'));
      previewHost.append(box);
      return;
    }

    const pv = st.preview;
    const canOfferOverlap = pv.conflict === true && pv.allowOverlap === true && Number.isFinite(st.previewRequestedStart);
    const slots = Array.isArray(pv.slots) ? pv.slots.filter(s => typeof s === 'number' && Number.isFinite(s) && s > 0) : [];

    if (pv.conflict) {
      const msgText = canOfferOverlap
        ? '입력한 시각이 준비 시간이나 Google 일정과 겹쳐 기본으로는 등록하지 않습니다. 아래 빈 후보 시각을 고르거나 별도 등록 단추를 선택해 주세요.'
        : '입력한 시각에 다른 일정이 겹쳐 이 시각에는 등록할 수 없습니다. 기존 일정은 변경하지 않으니 아래 빈 후보 시각을 고르거나 다른 시각으로 다시 확인해 주세요.';
      const alert = mk('p', 'ag-msg ag-msg-err', msgText);
      alert.setAttribute('role', 'alert');
      box.append(alert);
    } else {
      box.append(mk('p', 'ag-msg ag-msg-ok', '겹치는 일정이 없습니다. 시각과 준비 단계를 확인하고 저장을 눌러 주세요.'));
    }

    // 선택 가능한 후보 시각 단추 목록 (충돌 시각은 후보 목록에 섞지 않음)
    const choices = [];
    const seen = new Set();
    if (!pv.conflict && Number.isFinite(st.previewRequestedStart)) {
      seen.add(st.previewRequestedStart);
      choices.push({ ms: st.previewRequestedStart, requested: true });
    }
    for (const sl of slots) {
      if (pv.conflict && sl === st.previewRequestedStart) continue;
      if (seen.has(sl)) continue;
      seen.add(sl);
      choices.push({ ms: sl, requested: false });
    }

    if (choices.length) {
      box.append(mk('span', 'ag-label', pv.conflict ? '비어 있는 후보 시각 (선택하면 준비 단계를 다시 조회합니다)' : '약속 시각 선택'));
      const slotRow = mk('div', 'ag-slots');
      slotRow.setAttribute('role', 'group');
      slotRow.setAttribute('aria-label', '후보 시각 선택');
      for (const ch of choices) {
        const label = formatKoreanDateTime(ch.ms, st.zone) + (ch.requested ? ' (입력한 시각)' : ' (추천 후보)');
        const b = mkBtn(label, 'ag-chip', 'pick-slot', String(ch.ms), locked);
        b.setAttribute('aria-pressed', String(!st.overlapChosen && st.pickedStart === ch.ms));
        slotRow.append(b);
      }
      box.append(slotRow);
    } else if (pv.conflict && !canOfferOverlap) {
      box.append(mk('p', 'ag-hint', '추천 가능한 빈 후보 시각이 없습니다. 날짜나 시각을 옮긴 뒤 다시 확인해 주세요.'));
    }

    // conflict:true 이면서 allowOverlap:true 인 경우에만 후보들과 별도로 표시
    if (canOfferOverlap) {
      const overlapBox = mk('div', 'ag-banner');
      overlapBox.append(mk('p', 'ag-hint', '겹치는 기존 일정과 준비 시간은 변경하지 않습니다.'));
      const overlapActs = mk('div', 'ag-actions ag-actions-start');
      const overlapSelected = st.overlapChosen === true && st.pickedStart === st.previewRequestedStart;
      const overlapBtn = mkBtn('준비 시간이나 Google 일정과 겹쳐도 이 시각에 등록', 'ag-btn-warn', 'pick-overlap', '', locked);
      overlapBtn.setAttribute('aria-pressed', String(overlapSelected));
      overlapActs.append(overlapBtn);
      overlapBox.append(overlapActs);
      box.append(overlapBox);
    }

    // 준비 단계 미리보기
    const pvSteps = Array.isArray(pv.steps) ? pv.steps : [];
    if (pvSteps.length) {
      box.append(mk('span', 'ag-label', '준비와 이동 단계'));
      const ul = mk('ul', 'ag-steps-preview');
      for (const s of pvSteps) {
        if (!s || typeof s !== 'object') continue;
        const li = mk('li');
        const name = cleanUserContent(typeof s.label === 'string' ? s.label : s.key || '단계');
        const range = Number.isFinite(s.start) ? formatKoreanRange(s.start, s.end, st.zone) : '';
        li.append(mk('span', '', name), mk('span', '', range || cleanUserContent(s.body || '')));
        ul.append(li);
      }
      box.append(ul);
    }

    // 저장 전 별도 명시 확정 영역
    const useAllowOverlap = Boolean(canOfferOverlap && st.overlapChosen && st.pickedStart === st.previewRequestedStart);
    const canConfirm = Number.isFinite(st.pickedStart) && (!pv.conflict || useAllowOverlap);
    if (canConfirm) {
      const chosenText = formatKoreanDateTime(st.pickedStart, st.zone);
      const summaryText = useAllowOverlap
        ? `선택한 시각은 ${chosenText} (${vals.minutes}분)입니다. 겹치는 기존 일정과 준비 시간은 변경하지 않고 등록합니다.`
        : `선택한 시각은 ${chosenText} (${vals.minutes}분)입니다.`;
      box.append(mk('p', 'ag-hint', summaryText));
    }
    const confirmRow = mk('div', 'ag-actions');
    const confirmLabel = st.editingId ? '선택한 시각으로 수정 확정' : '선택한 시각으로 약속 확정 저장';
    confirmRow.append(
      mkBtn('다시 고치기', 'ag-btn', 'clear-preview', '', locked),
      mkBtn(confirmLabel, 'ag-btn-main', 'confirm-save', '', locked || !canConfirm)
    );
    box.append(confirmRow);

    previewHost.append(box);
    restoreFocusIn(previewHost, focusSnap);
  }

  function makeBadge(label, tone) {
    const sp = mk('span', 'ag-badge', label);
    sp.dataset.tone = tone;
    return sp;
  }

  /* 앞으로 7일 판: 날마다 잡힌 약속과 평일 업무 시간(9시부터 18시, 점심 한 시간 제외, 시간 후보 계산과 같은 틀)의 빈 시간 */
  function eventTone(ev) {
    if (ev.cancelled) return 'muted';
    if (ev.declined || ev.sync === 'conflict' || ev.sync === 'error') return 'bad';
    if (ev.result === 'completed') return 'ok';
    if (ev.result === 'requested' || ev.sync === 'pending') return 'warn';
    return '';
  }
  function eventStateWord(ev) {
    if (ev.cancelled) return '취소됨';
    if (ev.declined) return RESULT_META.declined.label;
    if (ev.sync === 'conflict' || ev.sync === 'error') return (SYNC_META[ev.sync] || SYNC_META.local).label;
    return resultMeta(ev).label;
  }
  function freeWords(minutes) {
    const total = Math.round(minutes);
    if (total <= 0) return '빈 시간 없음';
    const h = Math.floor(total / 60), m = total % 60;
    return `빈 시간 ${h ? `${h}시간` : ''}${h && m ? ' ' : ''}${m ? `${m}분` : ''}`;
  }
  function paintWeek() {
    const weekFocus = captureFocusIn(weekHost);
    weekHost.replaceChildren();
    if (!st.loaded) return;
    const zone = validZone(st.zone, defaultZone());
    const nowMs = Date.now();
    const todayStr = partsInZone(nowMs, zone)?.dateStr;
    if (!todayStr) return;
    const [ty, tm, tdd] = todayStr.split('-').map(Number);
    const box = mk('div', 'ag-week');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', '앞으로 7일 일정');
    const cap = mk('div', 'ag-week-cap');
    cap.append(mk('span', 'ag-week-title', '앞으로 7일'), mk('span', 'ag-week-note', '빈 시간은 평일 9시부터 18시 기준'));
    const grid = mk('div', 'ag-week-grid');
    for (let i = 0; i < 7; i++) {
      const d = new Date(Date.UTC(ty, tm - 1, tdd + i));
      const dateStr = d.toISOString().slice(0, 10);
      const wd = d.getUTCDay();
      const col = mk('div', 'ag-day');
      if (i === 0) col.dataset.today = 'true';
      if (wd === 0 || wd === 6) col.dataset.off = 'true';
      const head = mk('div', 'ag-day-head');
      head.append(mk('span', 'ag-day-name', i === 0 ? '오늘' : '일월화수목금토'[wd]), mk('span', 'ag-day-num', String(d.getUTCDate())));
      const dayEvents = st.events
        .filter(ev => partsInZone(ev.start, zone)?.dateStr === dateStr)
        .sort((a, b) => a.start - b.start);
      // 주말에 문을 여는 가게도 있어 쉬는 날이라고 단정하지 않는다
      const onDay = dayEvents.filter(ev => !ev.cancelled && !ev.declined).length;
      let freeText = onDay ? `약속 ${onDay}건` : '주말';
      if (wd !== 0 && wd !== 6) {
        let free = 0;
        for (const [a0, b0] of [['09:00', '12:00'], ['13:00', '18:00']]) {
          let a = epochFromZoneInputs(dateStr, a0, zone);
          const b = epochFromZoneInputs(dateStr, b0, zone);
          if (a === null || b === null) continue;
          if (i === 0) a = Math.max(a, nowMs);
          if (b <= a) continue;
          const busy = dayEvents
            .filter(ev => !ev.cancelled && !ev.declined)
            .map(ev => [Math.max(a, ev.start - ev.before * 60000), Math.min(b, ev.end + ev.after * 60000)])
            .filter(([s, t]) => t > s)
            .sort((x, y) => x[0] - y[0]);
          let cur = a, used = 0;
          for (const [s, t] of busy) {
            if (t <= cur) continue;
            used += t - Math.max(s, cur);
            cur = Math.max(cur, t);
          }
          free += (b - a - used) / 60000;
        }
        freeText = freeWords(free);
      }
      head.append(mk('span', 'ag-day-free', freeText));
      col.append(head);
      const blocks = mk('div', 'ag-day-list');
      for (const ev of dayEvents) {
        const b = mk('button', 'ag-block');
        b.type = 'button';
        b.dataset.agAct = 'select-event';
        b.dataset.agArg = ev.id;
        b.setAttribute('aria-current', String(ev.id === st.selectedId));
        const tone = eventTone(ev);
        if (tone) b.dataset.tone = tone;
        if (ev.cancelled) b.dataset.cancelled = 'true';
        // 날짜 칸과 빈 시간이 모두 이 판의 시간대로 나뉘므로 시각도 같은 시간대로 적는다
        const time = partsInZone(ev.start, zone)?.timeStr || '';
        b.setAttribute('aria-label', `${time} ${ev.title}, ${eventStateWord(ev)}`);
        b.append(mk('span', 'ag-block-time', time), mk('span', 'ag-block-title', ev.title));
        blocks.append(b);
      }
      col.append(blocks);
      grid.append(col);
    }
    box.append(cap, grid);
    weekHost.append(box);
    restoreFocusIn(weekHost, weekFocus);
  }

  function paintListAndDetail() {
    const listFocus = captureFocusIn(listHost);
    const detailFocus = captureFocusIn(detailHost);
    listHost.replaceChildren();
    detailHost.replaceChildren();

    const locked = st.busy || st.connectBusy;
    const activeCount = st.events.filter(e => !e.cancelled).length;
    listTitleEl.textContent = st.events.length ? `등록된 약속 ${activeCount}건` : '등록된 약속';
    reloadListBtn.disabled = locked || st.loading;

    if (st.loading && !st.loaded) {
      weekHost.replaceChildren();
      listHost.append(mk('p', 'ag-hint', '약속 목록을 불러오는 중입니다.'));
      return;
    }

    if (st.events.length && (!st.selectedId || !st.events.some(e => e.id === st.selectedId))) {
      const firstActive = st.events.find(e => !e.cancelled) || st.events[0];
      st.selectedId = firstActive ? firstActive.id : '';
    }
    paintWeek();

    if (!st.events.length) {
      listHost.append(mk('p', 'ag-hint', '등록된 약속이 없습니다. 아래에서 새 약속을 등록해 보세요.'));
      return;
    }

    const ul = mk('ul', 'ag-list');
    for (const ev of st.events) {
      const evZone = validZone(ev.zone, st.zone);
      const li = mk('li');
      const b = mk('button', 'ag-item-btn');
      b.type = 'button';
      b.dataset.agAct = 'select-event';
      b.dataset.agArg = ev.id;
      b.setAttribute('aria-current', String(ev.id === st.selectedId));
      if (ev.cancelled) b.dataset.cancelled = 'true';

      const main = mk('span', 'ag-item-main');
      main.append(
        mk('span', 'ag-item-title', ev.title),
        mk('span', 'ag-item-when', `${formatKoreanRange(ev.start, ev.end, evZone)} (${ev.minutes}분)`)
      );

      const badges = mk('span', 'ag-badges');
      if (ev.cancelled) {
        badges.append(makeBadge('취소됨', 'muted'));
      } else if (ev.declined) {
        badges.append(makeBadge(RESULT_META.declined.label, 'danger'));
      } else {
        const rm = resultMeta(ev);
        badges.append(makeBadge(rm.label, rm.tone));
      }
      if (st.compartment === 'company' && hasRemoteCopyState(ev.sync)) {
        const sm = SYNC_META[ev.sync] || SYNC_META.local;
        badges.append(makeBadge(sm.label, sm.tone));
      }
      b.append(main, badges);
      li.append(b);
      ul.append(li);
    }
    listHost.append(ul);
    restoreFocusIn(listHost, listFocus);

    // 선택한 약속 상세 패널
    const sel = st.events.find(e => e.id === st.selectedId) || null;
    if (!sel) return;

    const selZone = validZone(sel.zone, st.zone);
    const det = mk('div', 'ag-detail');
    const top = mk('div', 'ag-detail-top');
    const titleBox = mk('div');
    titleBox.append(
      mk('h4', 'ag-detail-title', sel.title),
      mk('p', 'ag-detail-meta', `${formatKoreanRange(sel.start, sel.end, selZone)} (${sel.minutes}분${selZone === st.zone ? '' : `, 시간대 ${selZone}`})`)
    );
    const moveParts = [];
    if (sel.before > 0) moveParts.push(`앞 이동 ${sel.before}분`);
    if (sel.after > 0) moveParts.push(`뒤 이동 ${sel.after}분`);
    if (moveParts.length) {
      titleBox.append(mk('p', 'ag-detail-meta', moveParts.join(', ')));
    }

    const detBadges = mk('div', 'ag-badges');
    if (sel.cancelled) detBadges.append(makeBadge('취소된 약속', 'muted'));
    else if (sel.declined) detBadges.append(makeBadge(RESULT_META.declined.label, 'danger'));
    else {
      const rm = resultMeta(sel);
      detBadges.append(makeBadge(rm.label, rm.tone));
    }
    if (st.compartment === 'company') {
      const sm = SYNC_META[sel.sync] || SYNC_META.local;
      detBadges.append(makeBadge(sm.label, sm.tone));
    }
    top.append(titleBox, detBadges);
    det.append(top);

    if (sel.notes) {
      det.append(mk('p', 'ag-detail-notes', sel.notes));
    }

    // 준비 단계 체크 (steps). 이미 끝난 약속에서는 준비를 걷어 결과 단추가 바로 보이게 한다
    const ended = sel.end <= Date.now();
    if (sel.steps.length && !ended) {
      det.append(mk('span', 'ag-label', '준비와 이동 단계'));
      const stepUl = mk('ul', 'ag-step-list');
      for (const s of sel.steps) {
        const li = mk('li');
        const sb = mk('button', 'ag-step-btn');
        sb.type = 'button';
        sb.dataset.agAct = 'toggle-step';
        sb.dataset.agArg = `${sel.id}|${s.key}`;
        sb.disabled = locked || sel.cancelled;
        sb.setAttribute('aria-pressed', String(s.done));

        const mark = mk('span', 'ag-step-mark', s.done ? '✓' : '');
        mark.setAttribute('aria-hidden', 'true');

        const info = mk('span', 'ag-step-info');
        info.append(mk('span', 'ag-step-label', s.label));
        if (Number.isFinite(s.start)) {
          info.append(mk('span', 'ag-step-time', formatKoreanRange(s.start, s.end, selZone)));
        }
        if (s.body) {
          info.append(mk('span', 'ag-step-body', s.body));
        }
        sb.append(mark, info);
        li.append(sb);
        stepUl.append(li);
      }
      det.append(stepUl);
    }

    // 결과 기록 및 거절 해제 동의. 결과는 회사 일정에만 적힌다(개인 일정은 본체가 받지 않는다)
    if (!sel.cancelled && st.compartment === 'company') {
      det.append(mk('span', 'ag-label', ended ? '어떻게 끝났나요?' : '결과 적기'));
      if (sel.declined) {
        const decBox = mk('div', 'ag-banner ag-banner-err');
        decBox.append(mk('p', '', '상대방이 거절한 약속입니다. 다시 연락해도 된다는 뜻을 직접 확인한 뒤에만 거절 표시를 풀 수 있습니다.'));
        if (st.confirmAllowId === sel.id) {
          decBox.append(mk('p', '', '다시 연락해도 된다는 동의를 직접 확인하셨습니까? 확인하면 거절 표시를 해제합니다.'));
          const cRow = mk('div', 'ag-actions');
          cRow.append(
            mkBtn('취소', 'ag-btn', 'allow-cancel', '', locked),
            mkBtn('동의 확인 후 거절 해제', 'ag-btn-main', 'allow-confirm', sel.id, locked)
          );
          decBox.append(cRow);
        } else {
          const cRow = mk('div', 'ag-actions ag-actions-start');
          cRow.append(mkBtn('거절 해제 및 연락 재개 확인', 'ag-btn-warn', 'allow-ask', sel.id, locked));
          decBox.append(cRow);
        }
        det.append(decBox);
      } else {
        const resRow = mk('div', 'ag-actions ag-actions-start');
        const mkRes = (label, code) => {
          const on = sel.result === code;
          const b = mkBtn(label, 'ag-chip', 'set-result', `${sel.id}|${code}`, locked);
          b.setAttribute('aria-pressed', String(on));
          return b;
        };
        resRow.append(
          mkRes('잘 마쳤어요', 'completed'),
          mkRes('자료를 보내기로 했어요', 'requested'),
          mkRes('거절하셨어요', 'declined')
        );
        if (sel.result !== 'pending') {
          resRow.append(mkBtn('예정 상태로 되돌리기', 'ag-btn', 'set-result', `${sel.id}|pending`, locked));
        }
        det.append(resRow);
      }
    }

    // 후속 초안 (응답이나 이벤트에 있을 때만 표시하며 거절 상태에서는 무조건 숨김, 외부 자동 발송 절대 금지)
    const draftText = effectiveDraftFor(sel);
    if (draftText) {
      const dBox = mk('div', 'ag-draft');
      dBox.append(
        mk('span', 'ag-label', '후속 안내 초안'),
        mk('pre', 'ag-draft-pre', draftText),
        mk('p', 'ag-hint', '이 초안은 화면에만 표시되며 자동으로 보내지 않습니다. 확인 후 직접 복사해 전달해 주세요.')
      );
      const dActs = mk('div', 'ag-actions');
      dActs.append(mkBtn('초안 복사', 'ag-btn', 'copy-draft', sel.id, false));
      dBox.append(dActs);
      det.append(dBox);
    }

    // 회사 공간 전용 Google 달력 단건 내보내기 및 원격 사본 삭제
    if (st.compartment === 'company') {
      const cal = st.calendar;
      const hasRemoteCopy = hasRemoteCopyState(sel.sync);
      const remoteWhen = Number.isFinite(sel.remoteStart)
        ? formatKoreanRange(sel.remoteStart, sel.remoteEnd, selZone)
        : Number.isFinite(sel.remoteEnd)
          ? formatKoreanDateTime(sel.remoteEnd, selZone)
          : '';

      if (sel.sync === 'conflict') {
        const conflictSay = remoteWhen
          ? `Google 달력의 사본 시각(${remoteWhen})이 이 약속과 달라 덮어쓰지 않았습니다. 달력을 다시 조회하거나 약속 시각을 맞춰 주세요.`
          : 'Google 달력의 사본과 시간이 달라 덮어쓰지 않았습니다. 달력을 다시 조회하거나 약속 시각을 맞춰 주세요.';
        det.append(mk('p', 'ag-msg ag-msg-err', conflictSay));
      }

      if (sel.cancelled && hasRemoteCopy) {
        const remBanner = mk('div', 'ag-banner');
        remBanner.append(mk('p', '', '이 약속은 취소되었지만 Google 달력에 내보낸 사본이 남아 있습니다. 원격 사본도 삭제할 수 있습니다.'));
        det.append(remBanner);
      }

      if (st.confirmRemoveCopyId === sel.id) {
        const askBox = mk('div', 'ag-banner ag-banner-err');
        const askText = sel.sync === 'conflict' || remoteWhen
          ? `Google 달력에서 변경된 Google 사본 자체가 삭제됩니다${remoteWhen ? ` (Google 시각 ${remoteWhen})` : ''}. 이 PC의 약속은 남지만 삭제한 Google 사본은 되돌릴 수 없습니다. 삭제하시겠습니까?`
          : '솔리오 전용 Google 달력에 저장된 사본을 삭제합니다. Google 달력에서 수정한 내용이 있어도 변경된 Google 사본 자체가 삭제되며 이 PC의 약속은 그대로 남습니다. 삭제하시겠습니까?';
        askBox.append(mk('p', '', askText));
        const askRow = mk('div', 'ag-actions');
        askRow.append(
          mkBtn('사본 유지', 'ag-btn', 'remove-copy-cancel', '', locked),
          mkBtn('원격 사본 삭제 확인', 'ag-btn-danger', 'remove-copy-confirm', sel.id, locked)
        );
        askBox.append(askRow);
        det.append(askBox);
      } else {
        const syncRow = mk('div', 'ag-actions ag-actions-start');
        if (sel.sync === 'conflict' && cal.connected) {
          syncRow.append(mkBtn('달력 사본 다시 조회', 'ag-btn', 'cal-refresh', '', locked));
        }
        if (!sel.cancelled && cal.connected && cal.write) {
          const exportLabel = hasRemoteCopy ? '변경 내용 Google 사본 반영' : 'Google 달력에 이 약속 내보내기';
          syncRow.append(mkBtn(exportLabel, 'ag-btn', 'export-event', sel.id, locked || sel.sync === 'conflict'));
        }
        if (hasRemoteCopy) {
          syncRow.append(mkBtn('원격 사본 삭제', 'ag-btn-danger', 'remove-copy-ask', sel.id, locked));
        }
        if (syncRow.childNodes.length) det.append(syncRow);
      }
    }

    // 수정 / 취소 / 복원 단추
    const manageRow = mk('div', 'ag-actions');
    if (sel.cancelled) {
      manageRow.append(mkBtn('약속 복원', 'ag-btn-main', 'restore-event', sel.id, locked));
    } else {
      manageRow.append(
        mkBtn('내용 수정', 'ag-btn', 'edit-event', sel.id, locked),
        mkBtn('약속 취소', 'ag-btn-danger', 'cancel-event', sel.id, locked)
      );
    }
    det.append(manageRow);

    detailHost.append(det);
    restoreFocusIn(detailHost, detailFocus);
  }

  function paintCalendarSection() {
    if (st.compartment !== 'company') {
      calSec.hidden = true;
      calBody.replaceChildren();
      return;
    }
    calSec.hidden = false;
    const cal = st.calendar;
    const locked = st.busy || st.connectBusy;
    const sumWord = st.connectBusy
      ? '연결 응답 대기 중'
      : !cal.configured
        ? '설정 전'
        : !cal.connected
          ? '연결 안 됨'
          : cal.write
            ? '사본 쓰기 연결됨'
            : '시간 조회만 연결됨';
    calHeadMeta.textContent = `${sumWord} (${st.calendarOpen ? '접기' : '펼치기'})`;
    calHeadBtn.setAttribute('aria-expanded', String(st.calendarOpen));
    calBody.hidden = !st.calendarOpen;
    if (!st.calendarOpen) {
      calBody.replaceChildren();
      return;
    }

    const focusSnap = captureFocusIn(calBody);
    calBody.replaceChildren();

    if (st.connectBusy) {
      const waitBox = mk('div', 'ag-banner');
      waitBox.append(mk('p', '', 'Google 달력 연결 응답을 기다리고 있습니다. 연결을 중단하려면 취소를 눌러 주세요.'));
      const waitActs = mk('div', 'ag-actions ag-actions-start');
      waitActs.append(mkBtn('Google 달력 연결 취소', 'ag-btn-warn', 'cal-stop-connect', '', false));
      waitBox.append(waitActs);
      calBody.append(waitBox);
    }

    if (!cal.configured) {
      calBody.append(mk('p', 'ag-msg ag-msg-warn', '이 PC에는 아직 Google 달력 연결 설정이 준비되어 있지 않습니다. 이 PC 안의 일정 관리는 그대로 쓸 수 있습니다.'));
    }

    if (cal.connected) {
      const statusBadges = mk('div', 'ag-badges');
      statusBadges.append(makeBadge(cal.write ? '솔리오 전용 달력 사본 쓰기 허용됨' : 'Google 바쁜 시간 조회만 연결됨', cal.write ? 'ok' : 'info'));
      if (cal.email) statusBadges.append(makeBadge(`연결 계정 ${cal.email}`, 'muted'));
      calBody.append(statusBadges);
      calBody.append(mk('p', 'ag-hint', 'Google 달력 반영은 단추를 직접 눌렀을 때만 실행되며 자동으로 내보내지 않습니다.'));

      const connActs = mk('div', 'ag-actions ag-actions-start');
      connActs.append(
        mkBtn('달력 사본 다시 조회', 'ag-btn', 'cal-refresh', '', locked),
        mkBtn('Google 달력 연결 해제', 'ag-btn-danger', 'cal-disconnect', '', locked)
      );
      calBody.append(connActs);

      if (!cal.write) {
        const upgradeBox = mk('div', 'ag-preview');
        upgradeBox.append(mk('p', 'ag-hint', '지금은 바쁜 시간만 확인하고 있습니다. 선택한 약속을 솔리오 전용 달력에 제목과 시각 사본으로 내보내려면 아래에 동의하고 연결해 주세요.'));
        const consentRow = mk('label', 'ag-check-row');
        const cb = mk('input');
        cb.type = 'checkbox';
        cb.checked = st.writeConsent;
        cb.disabled = locked;
        cb.dataset.agAct = 'toggle-write-consent';
        consentRow.append(cb, mk('span', '', '솔리오 전용 달력에 승인한 약속의 제목과 시각 사본을 기록하는 것에 동의합니다'));
        const upActs = mk('div', 'ag-actions ag-actions-start');
        upActs.append(mkBtn('사본 쓰기 동의하고 연결', 'ag-btn-main', 'cal-connect-write', '', locked || !cal.configured || !st.writeConsent));
        upgradeBox.append(consentRow, upActs);
        calBody.append(upgradeBox);
      }
    } else {
      const readBox = mk('div', 'ag-preview');
      readBox.append(
        mk('span', 'ag-label', '1. 바쁜 시간만 조회 연결'),
        mk('p', 'ag-hint', '내 Google 달력의 바쁜 시간만 읽어 약속이 겹치는지 확인합니다. 달력에 아무 내용도 쓰지 않습니다.')
      );
      const rActs = mk('div', 'ag-actions ag-actions-start');
      rActs.append(mkBtn('시간만 조회 연결', 'ag-btn', 'cal-connect-read', '', locked || !cal.configured));
      readBox.append(rActs);

      const writeBox = mk('div', 'ag-preview');
      writeBox.append(
        mk('span', 'ag-label', '2. 솔리오 전용 달력에 사본 쓰기 동의 연결'),
        mk('p', 'ag-hint', '바쁜 시간 확인과 함께, 직접 내보내기를 누른 약속만 솔리오 전용 달력에 제목과 시각 사본으로 기록합니다.')
      );
      const consentRow = mk('label', 'ag-check-row');
      const cb = mk('input');
      cb.type = 'checkbox';
      cb.checked = st.writeConsent;
      cb.disabled = locked;
      cb.dataset.agAct = 'toggle-write-consent';
      consentRow.append(cb, mk('span', '', '솔리오 전용 달력에 승인한 약속의 제목과 시각 사본을 기록하는 것에 동의합니다'));
      const wActs = mk('div', 'ag-actions ag-actions-start');
      wActs.append(mkBtn('사본 쓰기 동의하고 연결', 'ag-btn-main', 'cal-connect-write', '', locked || !cal.configured || !st.writeConsent));
      writeBox.append(consentRow, wActs);

      calBody.append(readBox, writeBox);
    }

    if (focusSnap?.act === 'cal-stop-connect' && !st.connectBusy) {
      const fallbackBtn = calBody.querySelector('button:not([disabled])') || calHeadBtn;
      try { fallbackBtn.focus({ preventScroll: true }); } catch { fallbackBtn.focus?.(); }
    } else {
      restoreFocusIn(calBody, focusSnap);
    }
  }

  function paintSettingsSection() {
    const s = st.settings || defaultSettings();
    const locked = st.busy || st.connectBusy;
    const nowMs = Date.now();
    const paused = s.pausedUntil > nowMs;
    const sumWord = !s.enabled ? '알림 꺼짐' : paused ? '일시 정지 중' : `아침 ${formatHhMmWords(s.morning)}`;
    setHeadMeta.textContent = `${sumWord} (${st.settingsOpen ? '접기' : '펼치기'})`;
    setHeadBtn.setAttribute('aria-expanded', String(st.settingsOpen));
    setBody.hidden = !st.settingsOpen;

    syncSettingsInputsFromState();
    prefAmBtn.setAttribute('aria-pressed', String(prefDraft === 'am'));
    prefPmBtn.setAttribute('aria-pressed', String(prefDraft === 'pm'));
    prefAmBtn.disabled = locked;
    prefPmBtn.disabled = locked;
    testNotifBtn.disabled = locked;
    saveSetBtn.disabled = locked;

    pauseHost.replaceChildren();
    const pRow = mk('div', 'ag-actions ag-actions-between');
    if (paused) {
      pRow.append(
        mk('span', 'ag-hint', `${formatKoreanDateTime(s.pausedUntil, st.zone, nowMs)}까지 알림이 일시 정지되어 있습니다.`),
        mkBtn('일시 정지 해제', 'ag-btn-warn', 'pause-resume', '', locked)
      );
    } else {
      pRow.append(
        mk('span', 'ag-hint', '회의 중이거나 집중할 때 알림을 잠시 멈출 수 있습니다.'),
        mkBtn('1시간 동안 알림 일시 정지', 'ag-btn', 'pause-1h', '', locked)
      );
    }
    pauseHost.append(pRow);
  }

  function paintFeedback() {
    feedbackBox.replaceChildren();
    if (st.error) {
      const p = mk('p', 'ag-msg ag-msg-err', st.error);
      p.setAttribute('role', 'alert');
      feedbackBox.append(p);
    }
    if (st.notice) {
      const cls = st.noticeTone === 'ok' ? 'ag-msg ag-msg-ok' : st.noticeTone === 'warn' ? 'ag-msg ag-msg-warn' : 'ag-msg ag-msg-info';
      const p = mk('p', cls, st.notice);
      p.setAttribute('role', 'status');
      // 방금 취소한 약속은 알림 줄에서 바로 되돌린다(Ctrl Z와 같은 일)
      const undoEv = st.undoCancelId && st.notice.startsWith('약속을 취소했습니다') ? st.events.find(e => e.id === st.undoCancelId && e.cancelled) : null;
      if (undoEv) {
        p.classList.add('ag-msg-undo');
        p.append(mkBtn('되돌리기', 'ag-undo', 'restore-event', undoEv.id, st.busy || st.connectBusy));
      }
      feedbackBox.append(p);
    }
    if (st.compartment === 'company' && st.cancelledCopyPromptId) {
      const ev = st.events.find(e => e.id === st.cancelledCopyPromptId);
      if (ev && hasRemoteCopyState(ev.sync)) {
        const locked = st.busy || st.connectBusy;
        const banner = mk('div', 'ag-banner');
        banner.append(mk('p', '', `「${ev.title}」 약속을 취소했지만 Google 달력에 원격 사본이 남아 있습니다. 원격 사본도 삭제하시겠습니까?`));
        const acts = mk('div', 'ag-actions');
        acts.append(
          mkBtn('사본 그대로 두기', 'ag-btn', 'dismiss-copy-prompt', '', locked),
          mkBtn('원격 사본 삭제하기', 'ag-btn-danger', 'prompt-remove-copy', ev.id, locked)
        );
        banner.append(acts);
        feedbackBox.append(banner);
      } else {
        st.cancelledCopyPromptId = '';
      }
    }
  }

  function paint() {
    if (disposed) return;
    const locked = st.busy || st.connectBusy;
    const areaWord = st.compartment === 'personal' ? '개인 일정과 약속' : '업무 일정과 약속';
    foldTitle.textContent = areaWord;
    const nowMs = Date.now();
    const upcomingCount = st.events.filter(
      e => !e.cancelled && !e.declined && e.result !== 'declined' && e.result !== 'completed' && e.end > nowMs
    ).length;
    foldSum.textContent = !st.loaded
      ? (st.loading ? '불러오는 중' : '눌러서 일정 열기')
      : upcomingCount > 0
        ? `예정 ${upcomingCount}건`
        : st.briefing
          ? cleanUiText(st.briefing).slice(0, 42)
          : st.events.length > 0
            ? '남은 예정 약속 없음'
            : '등록된 약속 없음';
    foldInd.textContent = st.open ? '접기' : '펼치기';
    foldBtn.setAttribute('aria-expanded', String(st.open));
    bodyEl.hidden = !st.open;

    if (!st.open) return;

    paintFeedback();

    const briefText = cleanUiText(st.briefing);
    briefEl.hidden = !briefText;
    briefEl.textContent = briefText;

    // 폼 헤더 및 상태 갱신 (입력 요소의 value는 절대 덮어쓰지 않음!)
    formHeadTitle.textContent = st.editingId ? '선택한 약속 수정' : '새 약속 등록';
    formHeadMeta.textContent = st.formOpen ? '접기' : '펼치기';
    formHeadBtn.setAttribute('aria-expanded', String(st.formOpen));
    formBody.hidden = !st.formOpen;

    extraToggleBtn.textContent = st.extraFormOpen ? '앞뒤 이동 시간과 메모 접기' : '앞뒤 이동 시간과 메모 펼치기';
    extraToggleBtn.setAttribute('aria-expanded', String(st.extraFormOpen));
    extraBox.hidden = !st.extraFormOpen;

    editCancelBtn.hidden = !st.editingId;
    editCancelBtn.disabled = locked;
    previewBtn.disabled = locked;
    parseBtn.disabled = locked || st.voiceBusy;
    handoffGoalBtn.hidden = !onSendToChiefGoal || !st.handoffText;
    handoffGoalBtn.disabled = locked || st.voiceBusy;

    if (st.voiceBusy) {
      voiceBtn.textContent = '음성 듣기 취소';
      voiceBtn.className = 'ag-btn-warn';
      voiceBtn.dataset.agAct = 'stop-voice';
      voiceBtn.disabled = false;
    } else {
      voiceBtn.textContent = '음성으로 적기';
      voiceBtn.className = 'ag-btn';
      voiceBtn.dataset.agAct = 'voice';
      voiceBtn.disabled = locked;
    }

    paintTimeChangeHint();
    paintPreview();
    paintListAndDetail();
    paintCalendarSection();
    paintSettingsSection();
  }

  /* ── API 통신과 세션/리비전 관리 ── */
  async function invokeAgenda(payload) {
    if (typeof api?.agenda !== 'function') return { ok: false, code: 'NOT_AVAILABLE' };
    try {
      const res = await api.agenda(payload);
      return res && typeof res === 'object' ? res : { ok: false, code: 'NOT_AVAILABLE' };
    } catch {
      return { ok: false, code: 'NETWORK_ERROR' };
    }
  }

  function hasServerStatePayload(res) {
    return Boolean(
      res
      && typeof res === 'object'
      && (
        typeof res.session === 'string'
        || typeof res.revision === 'number'
        || Array.isArray(res.events)
        || (res.settings && typeof res.settings === 'object')
        || (res.calendar && typeof res.calendar === 'object')
        || typeof res.briefing === 'string'
      )
    );
  }

  function applyListPayload(res, expectedCompartment) {
    if (!res || typeof res !== 'object' || st.compartment !== expectedCompartment) return false;
    if (
      st.loaded
      && st.session
      && typeof res.session === 'string'
      && res.session === st.session
      && typeof res.revision === 'number'
      && Number.isFinite(res.revision)
      && res.revision < st.revision
    ) {
      return false;
    }
    const firstLoad = !st.loaded;
    if (typeof res.session === 'string' && res.session) st.session = res.session;
    if (typeof res.revision === 'number' && Number.isFinite(res.revision)) st.revision = res.revision;

    const prevZone = st.zone;
    const incomingZone = validZone(res.zone, '') || validZone(res.timeZone, '') || validZone(res.settings?.zone, '');
    if (incomingZone) {
      st.baseZone = incomingZone;
      if (!st.editingId) st.zone = incomingZone;
    }

    if (Array.isArray(res.events)) {
      st.events = res.events.map(raw => normalizeEvent(raw, st.zone, expectedCompartment)).filter(Boolean);
      const liveIds = new Set();
      for (const ev of st.events) {
        liveIds.add(ev.id);
        if (ev.declined || !ev.draft) st.responseDrafts.delete(ev.id);
      }
      for (const key of [...st.responseDrafts.keys()]) {
        if (!liveIds.has(key)) st.responseDrafts.delete(key);
      }
      if (!incomingZone && st.events[0]?.zone) {
        const evZone = validZone(st.events[0].zone, '');
        if (evZone) {
          st.baseZone = evZone;
          if (!st.editingId) st.zone = evZone;
        }
      }
    }

    if (st.zone !== prevZone && !st.editingId && !st.preview && !String(titleInput.value || '').trim() && !String(cmdInput.value || '').trim()) {
      const dt = defaultDateTimeStrings(st.zone);
      dateInput.value = dt.date;
      timeInput.value = dt.time;
    }

    if (res.settings && typeof res.settings === 'object') {
      st.settings = normalizeSettings(res.settings);
      if (firstLoad) st.settingsDirty = false;
    }
    if (res.calendar && typeof res.calendar === 'object') {
      st.calendar = normalizeCalendar(res.calendar, expectedCompartment);
    }
    if (typeof res.briefing === 'string') {
      st.briefing = res.briefing;
    }
    st.loaded = true;
    if (st.pendingSelectId) {
      if (st.events.some(e => e.id === st.pendingSelectId)) {
        st.selectedId = st.pendingSelectId;
      }
      st.pendingSelectId = '';
    }
    return true;
  }

  function abortActiveVoice() {
    if (!st.voiceBusy) return null;
    voiceGen += 1;
    const snap = st.voiceSnap;
    st.voiceBusy = false;
    st.voiceSnap = null;
    const sameComp = Boolean(snap && st.compartment === snap.compartment && st.session);
    const session = sameComp ? st.session : snap?.session;
    const revision = sameComp ? st.revision : snap?.revision;
    if (snap && session) {
      return invokeAgenda({
        action: 'stopVoice',
        compartment: snap.compartment,
        session,
        revision,
      });
    }
    return null;
  }

  function abortActiveConnect() {
    if (!st.connectBusy) return null;
    connectGen += 1;
    const snap = st.connectSnap;
    st.connectBusy = false;
    st.connectSnap = null;
    const sameComp = Boolean(snap && st.compartment === snap.compartment && st.session);
    const session = sameComp ? st.session : snap?.session;
    const revision = sameComp ? st.revision : snap?.revision;
    if (snap && session) {
      return invokeAgenda({
        action: 'stopConnect',
        compartment: snap.compartment,
        session,
        revision,
      });
    }
    return null;
  }

  function handleAuthChanged() {
    void abortActiveVoice();
    void abortActiveConnect();
    gen += 1;
    const comp = st.compartment;
    st = freshState(comp);
    resetFormFields();
    syncSettingsInputsFromState();
    st.error = ERROR_SAY.AUTH_CHANGED;
    paint();
    onAuthChanged();
  }

  function handleSignInRequired(res = null) {
    void abortActiveVoice();
    void abortActiveConnect();
    gen += 1;
    const comp = st.compartment;
    const wasOpen = st.open;
    st = freshState(comp);
    st.open = wasOpen;
    resetFormFields();
    syncSettingsInputsFromState();
    st.error = agendaErrorSay(res || { ok: false, code: 'SIGN_IN_REQUIRED' });
    paint();
    if (comp === 'company') notifyChiefAgendaChanged(api);
  }

  function didEditedEventChange(orig, latest) {
    if (!orig || !latest) return true;
    const latestZone = validZone(latest.zone, orig.zone);
    const latestDeclined = latest.declined === true || latest.result === 'declined';
    return orig.title !== latest.title
      || orig.start !== latest.start
      || orig.minutes !== latest.minutes
      || orig.before !== latest.before
      || orig.after !== latest.after
      || orig.notes !== latest.notes
      || orig.zone !== latestZone
      || orig.declined !== latestDeclined
      || orig.result !== latest.result;
  }

  async function handleStaleResponse(res, comp) {
    const wasEditingId = st.editingId;
    const prevOrig = st.origEvent;
    const hadPreview = Boolean(st.preview);
    applyListPayload(res, comp);
    if (!Array.isArray(res.events) || typeof res.revision !== 'number') {
      await loadList({ skipPreviewRefresh: true });
      if (disposed || !roomOpen || st.compartment !== comp || !st.loaded) return;
    }
    st.confirmAllowId = '';
    st.confirmRemoveCopyId = '';
    st.cancelledCopyPromptId = '';
    clearPreviewState();

    if (wasEditingId) {
      const latest = st.events.find(e => e.id === wasEditingId);
      if (!latest || latest.cancelled) {
        resetFormFields();
        st.error = '다른 화면에서 이 약속이 취소되었거나 삭제되어 수정을 마쳤습니다. 최신 목록을 확인해 주세요.';
      } else if (didEditedEventChange(prevOrig, latest)) {
        loadEventIntoForm(latest);
        st.error = '다른 화면에서 이 약속 내용이 바뀌어 최신 내용을 수정 칸에 다시 불러왔습니다. 내용을 확인한 뒤 시간 후보 보기로 다시 진행해 주세요.';
      } else {
        st.error = hadPreview
          ? '다른 화면에서 일정이 바뀌어 최신 목록을 다시 불러왔습니다. 시간 후보와 준비 단계 보기로 다시 확인해 주세요.'
          : ERROR_SAY.STALE;
      }
    } else {
      st.error = hadPreview
        ? '다른 화면에서 일정이 바뀌어 최신 목록을 다시 불러왔습니다. 시간 후보와 준비 단계 보기로 다시 확인해 주세요.'
        : ERROR_SAY.STALE;
    }
    paint();
    if (comp === 'company') notifyChiefAgendaChanged(api);
  }

  async function loadList({ openAfter = false, skipPreviewRefresh = false } = {}) {
    if (disposed || !roomOpen || typeof api?.agenda !== 'function') return false;
    const myGen = ++gen;
    const comp = st.compartment;
    st.loading = true;
    if (openAfter) st.open = true;
    paint();
    const res = await invokeAgenda({ action: 'list', compartment: comp });
    if (disposed || !roomOpen || myGen !== gen || st.compartment !== comp) return false;
    st.loading = false;
    if (res.code === 'AUTH_CHANGED') {
      handleAuthChanged();
      return false;
    }
    if (res.code === 'SIGN_IN_REQUIRED') {
      handleSignInRequired(res);
      return false;
    }
    if (!res.ok) {
      st.error = agendaErrorSay(res);
      paint();
      return false;
    }
    st.error = '';
    applyListPayload(res, comp);
    paint();
    if (!skipPreviewRefresh && st.preview) {
      await refreshOpenPreviewIfNeeded();
    }
    return true;
  }

  async function ensureSession() {
    if (st.loaded && st.session) return true;
    return loadList({ skipPreviewRefresh: true });
  }

  /* 첫 조회 외의 모든 요청은 { action, compartment, session, revision, ... } 필수 */
  async function runMutation(action, extra = {}, { notifyToday = false, quietError = false } = {}) {
    if (st.busy || st.connectBusy || disposed || !roomOpen) return null;
    if (!(await ensureSession())) return null;
    if (disposed || !roomOpen) return null;

    const myGen = gen;
    const comp = st.compartment;
    st.busy = true;
    if (!quietError) {
      st.error = '';
      st.notice = '';
    }
    paint();

    const res = await invokeAgenda({
      action,
      compartment: comp,
      session: st.session,
      revision: st.revision,
      ...extra,
    });
    if (disposed || !roomOpen || myGen !== gen || st.compartment !== comp) return null;
    st.busy = false;

    if (res.code === 'AUTH_CHANGED') {
      handleAuthChanged();
      return null;
    }
    if (res.code === 'SIGN_IN_REQUIRED') {
      handleSignInRequired(res);
      return null;
    }

    if (res.code === 'STALE') {
      await handleStaleResponse(res, comp);
      return res;
    }

    if (!res.ok) {
      if (hasServerStatePayload(res)) {
        applyListPayload(res, comp);
        if (res.code === 'NOT_FOUND' && st.editingId && !st.events.some(e => e.id === st.editingId)) {
          resetFormFields();
        }
      }
      if (!quietError) st.error = agendaErrorSay(res);
      paint();
      return res;
    }

    applyListPayload(res, comp);
    if (notifyToday && comp === 'company') {
      notifyChiefAgendaChanged(api);
    }
    paint();
    return res;
  }

  /* ── 사용자 동작 처리 ── */
  async function handleVoiceStart() {
    if (st.voiceBusy || st.busy || st.connectBusy || disposed || !roomOpen) return;
    if (!(await ensureSession())) return;
    if (disposed || !roomOpen) return;

    const myVoice = ++voiceGen;
    const comp = st.compartment;
    st.voiceBusy = true;
    st.voiceSnap = { compartment: comp, session: st.session, revision: st.revision };
    st.error = '';
    st.notice = '마이크로 말씀해 주세요. 한 번 듣고 문장으로 옮깁니다.';
    st.noticeTone = 'info';
    paint();

    const res = await invokeAgenda({
      action: 'voice',
      compartment: comp,
      session: st.session,
      revision: st.revision,
    });
    if (disposed || !roomOpen || myVoice !== voiceGen || st.compartment !== comp) return;
    st.voiceBusy = false;
    st.voiceSnap = null;

    if (res.code === 'AUTH_CHANGED') {
      handleAuthChanged();
      return;
    }
    if (res.code === 'SIGN_IN_REQUIRED') {
      handleSignInRequired(res);
      return;
    }
    if (!res.ok) {
      if (hasServerStatePayload(res)) applyListPayload(res, comp);
      st.notice = '';
      if (res.code === 'VOICE_CANCELLED') {
        st.notice = ERROR_SAY.VOICE_CANCELLED;
        st.noticeTone = 'info';
      } else {
        st.error = agendaErrorSay(res);
      }
      paint();
      try { cmdInput.focus({ preventScroll: true }); } catch { cmdInput.focus?.(); }
      return;
    }

    applyListPayload(res, comp);
    const heard = typeof res.text === 'string' ? res.text.trim() : '';
    cmdInput.value = heard;
    st.formOpen = true;
    if (res.parsed && typeof res.parsed === 'object') {
      applyParsedToForm(res.parsed);
      st.notice = '음성을 듣고 항목을 채웠습니다. 문장과 시각을 확인하거나 다듬어 주세요.';
    } else {
      st.notice = heard
        ? '들린 문장을 입력 상자에 적었습니다. 필요하면 고친 뒤 문장 해석을 눌러 주세요.'
        : '음성 입력을 마쳤습니다. 문장을 확인해 주세요.';
    }
    st.noticeTone = 'ok';
    paint();
    try { cmdInput.focus({ preventScroll: true }); } catch { cmdInput.focus?.(); }
  }

  async function handleVoiceStop() {
    if (!st.voiceBusy) return;
    const comp = st.compartment;
    const myVoice = voiceGen + 1;
    const pending = abortActiveVoice();
    st.error = '';
    st.notice = '음성 듣기를 취소했습니다.';
    st.noticeTone = 'info';
    paint();
    try { cmdInput.focus({ preventScroll: true }); } catch { cmdInput.focus?.(); }
    if (pending) {
      const res = await pending;
      if (disposed || !roomOpen || myVoice !== voiceGen || st.compartment !== comp || !res) return;
      if (res.code === 'AUTH_CHANGED') {
        handleAuthChanged();
        return;
      }
      if (res.code === 'SIGN_IN_REQUIRED') {
        handleSignInRequired(res);
        return;
      }
      if (res.ok || hasServerStatePayload(res)) {
        applyListPayload(res, comp);
        paint();
      }
    }
  }

  function applyParsedToForm(parsed) {
    if (!parsed || typeof parsed !== 'object') return;
    if (typeof parsed.zone === 'string') {
      const pz = validZone(parsed.zone, '');
      if (pz) st.zone = pz;
    }
    if (typeof parsed.title === 'string' && parsed.title.trim()) {
      titleInput.value = cleanUserContent(parsed.title.trim());
    }
    if (typeof parsed.minutes === 'number' && Number.isFinite(parsed.minutes) && parsed.minutes > 0) {
      minInput.value = String(Math.min(1440, Math.round(parsed.minutes)));
    }
    if (typeof parsed.start === 'number' && Number.isFinite(parsed.start) && parsed.start > 0) {
      const p = partsInZone(parsed.start, st.zone);
      if (p) {
        dateInput.value = p.dateStr;
        timeInput.value = p.timeStr;
      }
    } else if (parsed.start === null) {
      timeInput.value = '';
    }
    st.preview = null;
    st.previewSig = '';
    st.previewRequestedStart = null;
    st.pickedStart = null;
    st.overlapChosen = false;
  }

  async function handleParse(givenText = null) {
    const text = String(givenText !== null ? givenText : cmdInput.value || '').trim();
    if (!text) {
      st.error = '해석할 약속 문장을 먼저 적어 주세요.';
      paint();
      try { cmdInput.focus({ preventScroll: true }); } catch { cmdInput.focus?.(); }
      return;
    }
    const res = await runMutation('parse', { text, zone: st.zone });
    if (!res || !res.ok) return;
    if (res.parsed && typeof res.parsed === 'object') {
      applyParsedToForm(res.parsed);
      const hasStart = typeof res.parsed.start === 'number' && Number.isFinite(res.parsed.start) && res.parsed.start > 0;
      st.notice = hasStart
        ? '문장을 해석해 제목과 시각을 채웠습니다. 시간 후보와 준비 단계 보기로 확인해 주세요.'
        : '제목을 채웠습니다. 시작 날짜와 시각을 지정해 주세요.';
      st.noticeTone = hasStart ? 'ok' : 'warn';
      paint();
      const focusEl = hasStart ? previewBtn : timeInput;
      try { focusEl.focus({ preventScroll: true }); } catch { focusEl.focus?.(); }
    }
  }

  function applyRawPreview(rawPv, sig, reqStart) {
    const conflict = rawPv ? rawPv.conflict === true : false;
    const pv = rawPv
      ? {
        conflict,
        allowOverlap: conflict && rawPv.allowOverlap === true,
        slots: Array.isArray(rawPv.slots) ? rawPv.slots.filter(x => typeof x === 'number' && Number.isFinite(x)) : [],
        steps: Array.isArray(rawPv.steps) ? rawPv.steps : [],
      }
      : { conflict: false, allowOverlap: false, slots: [], steps: [] };
    st.preview = pv;
    st.previewSig = sig;
    st.previewRequestedStart = reqStart;
    st.overlapChosen = false;
    // 충돌 시 기본값은 계속 거부하며, 후보나 별도 허용 단추를 직접 고르게 한다
    st.pickedStart = !pv.conflict && Number.isFinite(reqStart) ? reqStart : null;
    return pv;
  }

  async function handlePreview({ explicitStart = null, fromSlotPick = false, silentRefresh = false, preserveError = '' } = {}) {
    const vals = readFormValues();
    if (!vals.title) {
      if (!silentRefresh) {
        st.error = '약속 제목을 적어 주세요.';
        paint();
        try { titleInput.focus({ preventScroll: true }); } catch { titleInput.focus?.(); }
      }
      return;
    }
    if (!vals.minutes || vals.minutes < 1) {
      if (!silentRefresh) {
        st.error = '소요 시간을 1분 이상으로 적어 주세요.';
        paint();
        try { minInput.focus({ preventScroll: true }); } catch { minInput.focus?.(); }
      }
      return;
    }
    if (!Number.isFinite(explicitStart) && vals.timeStr && (!vals.dateStr || !Number.isFinite(vals.start))) {
      clearPreviewState();
      if (!silentRefresh) {
        st.error = '입력한 날짜와 시각을 현재 시간대에서 확정할 수 없습니다. 다른 시각을 지정해 주세요.';
        paint();
        const badEl = vals.dateStr ? timeInput : dateInput;
        try { badEl.focus({ preventScroll: true }); } catch { badEl.focus?.(); }
      } else {
        paint();
      }
      return;
    }

    const reqStart = Number.isFinite(explicitStart) ? explicitStart : (Number.isFinite(vals.start) ? vals.start : null);
    const payload = {
      ...(st.editingId ? { id: st.editingId } : {}),
      title: vals.title,
      start: reqStart,
      minutes: vals.minutes,
      before: vals.before,
      after: vals.after,
      notes: vals.notes,
      zone: st.zone,
    };
    const sig = formSignature(vals);
    const res = await runMutation('preview', payload, { quietError: silentRefresh });
    if (!res || !res.ok) {
      if (silentRefresh) {
        clearPreviewState();
        paint();
      } else if (preserveError) {
        clearPreviewState();
        st.error = preserveError;
        paint();
      }
      return;
    }

    const rawPv = res.preview && typeof res.preview === 'object' ? res.preview : null;
    const pv = applyRawPreview(rawPv, sig, reqStart);
    if (preserveError) {
      st.error = preserveError;
    } else if (fromSlotPick && !pv.conflict) {
      st.notice = '선택한 후보 시각 기준으로 준비 단계를 다시 확인했습니다. 내용을 보고 확정 저장을 눌러 주세요.';
      st.noticeTone = 'info';
    }
    paint();
    if (fromSlotPick) {
      const nextFocus = previewHost.querySelector('[data-ag-act="confirm-save"]:not([disabled])')
        || previewHost.querySelector('[data-ag-act="pick-slot"]:not([disabled])');
      if (nextFocus) {
        try { nextFocus.focus({ preventScroll: true }); } catch { nextFocus.focus?.(); }
      }
    }
  }

  async function refreshOpenPreviewIfNeeded() {
    if (!st.preview || st.busy || st.connectBusy || disposed || !roomOpen) return;
    const vals = readFormValues();
    if (st.previewSig !== formSignature(vals) || !vals.title || !vals.minutes || vals.minutes < 1) {
      clearPreviewState();
      paint();
      return;
    }
    const reqStart = Number.isFinite(st.previewRequestedStart)
      ? st.previewRequestedStart
      : (Number.isFinite(vals.start) ? vals.start : null);
    const savedNotice = st.notice;
    const savedTone = st.noticeTone;
    const savedError = st.error;
    await handlePreview({ explicitStart: reqStart, silentRefresh: true });
    if (disposed || !roomOpen) return;
    if (!st.error && savedError) st.error = savedError;
    if (savedNotice) {
      st.notice = savedNotice;
      st.noticeTone = savedTone;
    }
    paint();
  }

  async function handlePickSlot(ms) {
    if (!Number.isFinite(ms) || st.busy || st.connectBusy) return;
    if (st.preview && !st.preview.conflict && !st.overlapChosen && ms === st.previewRequestedStart) {
      st.pickedStart = ms;
      paintTimeChangeHint();
      paintPreview();
      return;
    }
    const p = partsInZone(ms, st.zone);
    if (p) {
      dateInput.value = p.dateStr;
      timeInput.value = p.timeStr;
    }
    st.preview = null;
    st.previewSig = '';
    st.previewRequestedStart = null;
    st.pickedStart = null;
    st.overlapChosen = false;
    await handlePreview({ explicitStart: ms, fromSlotPick: true });
  }

  function handlePickOverlap() {
    if (st.busy || st.connectBusy || !st.preview) return;
    if (!st.preview.conflict || !st.preview.allowOverlap || !Number.isFinite(st.previewRequestedStart)) return;
    st.pickedStart = st.previewRequestedStart;
    st.overlapChosen = true;
    paintTimeChangeHint();
    paintPreview();
  }

  async function handleConfirmSave() {
    const vals = readFormValues();
    if (!st.preview || st.previewSig !== formSignature(vals)) {
      st.error = '입력한 내용이 바뀌었습니다. 시간 후보 보기로 먼저 확인해 주세요.';
      paint();
      return;
    }
    const useAllowOverlap = Boolean(
      st.preview.conflict
      && st.preview.allowOverlap
      && st.overlapChosen
      && Number.isFinite(st.previewRequestedStart)
      && st.pickedStart === st.previewRequestedStart
    );
    if (!Number.isFinite(st.pickedStart) || (st.preview.conflict && !useAllowOverlap)) {
      st.error = '겹치지 않는 후보 시각을 먼저 선택해 주세요.';
      paint();
      return;
    }
    const payload = {
      ...(st.editingId ? { id: st.editingId } : {}),
      title: vals.title,
      start: st.pickedStart,
      minutes: vals.minutes,
      before: vals.before,
      after: vals.after,
      notes: vals.notes,
      zone: st.zone,
      ...(useAllowOverlap ? { allowOverlap: true } : {}),
    };
    const wasEditing = st.editingId;
    const res = await runMutation('save', payload, { notifyToday: true });
    if (!res || !res.ok) {
      if (res && (res.code === 'CONFLICT' || res.code === 'CAL_CONFLICT')) {
        const conflictErr = st.error || agendaErrorSay(res);
        if (res.preview && typeof res.preview === 'object') {
          applyRawPreview({ ...res.preview, conflict: true }, formSignature(vals), payload.start);
          st.error = conflictErr;
          paint();
        } else {
          clearPreviewState();
          await handlePreview({ explicitStart: payload.start, preserveError: conflictErr });
        }
      }
      return;
    }

    const savedId = typeof res.id === 'string' && res.id
      ? res.id
      : typeof res.event?.id === 'string'
        ? res.event.id
        : wasEditing || (st.events.find(e => e.title === vals.title && e.start === payload.start)?.id || '');
    if (savedId) st.selectedId = savedId;
    resetFormFields();
    st.notice = wasEditing ? '약속 내용을 수정해 저장했습니다.' : '새 약속을 저장했습니다.';
    st.noticeTone = 'ok';
    paint();
  }

  async function handleCancelEvent(id) {
    const beforeEv = st.events.find(e => e.id === id);
    const hadCopyBefore = st.compartment === 'company' && !!beforeEv && hasRemoteCopyState(beforeEv.sync);
    const res = await runMutation('cancel', { id }, { notifyToday: true });
    if (!res || !res.ok) return;

    const afterEv = st.events.find(e => e.id === id);
    const copyRemains = st.compartment === 'company' && (
      (afterEv ? hasRemoteCopyState(afterEv.sync) : hadCopyBefore) || res.copyRemains === true || res.remoteCopy === true
    );
    st.selectedId = id;
    st.undoCancelId = id;
    if (copyRemains && (!afterEv || hasRemoteCopyState(afterEv.sync))) {
      st.cancelledCopyPromptId = id;
      st.notice = '약속을 취소했습니다. Google 달력에 남은 사본의 삭제 여부를 선택해 주세요.';
      st.noticeTone = 'warn';
    } else {
      st.notice = '약속을 취소했습니다.';
      st.noticeTone = 'info';
    }
    paint();
    // 누른 단추가 다시 그려지며 사라진다. 초점을 잃었으면 고른 줄로 데려와 바로 Ctrl Z로 되돌릴 수 있게 한다
    const at = doc.activeElement;
    if (!at || at === doc.body) {
      const back = selectedPick(listHost) || feedbackBox.querySelector('.ag-undo:not([disabled])');
      try { back?.focus({ preventScroll: true }); } catch { back?.focus?.(); }
    }
    if (st.preview) await refreshOpenPreviewIfNeeded();
  }

  async function handleRestoreEvent(id) {
    const res = await runMutation('restore', { id }, { notifyToday: true });
    if (!res || !res.ok) return;
    if (st.cancelledCopyPromptId === id) st.cancelledCopyPromptId = '';
    if (st.undoCancelId === id) st.undoCancelId = '';
    st.selectedId = id;
    st.notice = '취소했던 약속을 복원했습니다.';
    st.noticeTone = 'ok';
    paint();
    if (st.preview) await refreshOpenPreviewIfNeeded();
  }

  async function handleToggleStep(arg) {
    const cut = arg.indexOf('|');
    if (cut < 1) return;
    const id = arg.slice(0, cut), key = arg.slice(cut + 1);
    const ev = st.events.find(e => e.id === id);
    const step = ev?.steps.find(s => s.key === key);
    if (!ev || !step) return;
    await runMutation('step', { id, key, done: !step.done }, { notifyToday: true });
  }

  async function handleSetResult(arg) {
    const cut = arg.indexOf('|');
    if (cut < 1) return;
    const id = arg.slice(0, cut), result = arg.slice(cut + 1);
    if (!['requested', 'declined', 'completed', 'pending'].includes(result)) return;
    const ev = st.events.find(e => e.id === id);
    if (ev?.declined) {
      st.confirmAllowId = id;
      paint();
      return;
    }
    const res = await runMutation('result', { id, result }, { notifyToday: true });
    if (!res || !res.ok) return;
    const updated = st.events.find(e => e.id === id);
    if (result === 'declined' || updated?.declined) {
      st.responseDrafts.delete(id);
    } else if (typeof res.draft === 'string' && res.draft.trim()) {
      st.responseDrafts.set(id, cleanUserContent(res.draft));
    } else {
      st.responseDrafts.delete(id);
    }
    st.notice = result === 'pending' ? '진행 결과를 예정 상태로 되돌렸습니다.' : '진행 결과를 기록했습니다.';
    st.noticeTone = 'ok';
    paint();
  }

  async function handleAllowConfirm(id) {
    const res = await runMutation('allow', { id }, { notifyToday: true });
    if (!res || !res.ok) return;
    st.confirmAllowId = '';
    const updated = st.events.find(e => e.id === id);
    if (updated?.declined) {
      st.responseDrafts.delete(id);
    } else if (typeof res.draft === 'string' && res.draft.trim()) {
      st.responseDrafts.set(id, cleanUserContent(res.draft));
    } else {
      st.responseDrafts.delete(id);
    }
    st.notice = '연락 재개 동의를 확인하고 거절 상태를 해제했습니다.';
    st.noticeTone = 'ok';
    paint();
  }

  async function handlePauseSettings(pausedUntil) {
    const cur = st.settings || defaultSettings();
    const nextSettings = {
      ...cur,
      pausedUntil,
    };
    const res = await runMutation('settings', { settings: nextSettings }, { notifyToday: true });
    if (!res || !res.ok) return;
    st.notice = pausedUntil === 0
      ? '알림 일시 정지를 해제했습니다.'
      : '1시간 동안 알림을 일시 정지했습니다.';
    st.noticeTone = 'ok';
    paint();
  }

  async function handleSaveSettings() {
    const cur = st.settings || defaultSettings();
    const morning = /^\d{2}:\d{2}$/.test(morningInput.value) ? morningInput.value : cur.morning;
    const quietStart = /^\d{2}:\d{2}$/.test(quietStartInput.value) ? quietStartInput.value : cur.quietStart;
    const quietEnd = /^\d{2}:\d{2}$/.test(quietEndInput.value) ? quietEndInput.value : cur.quietEnd;
    const nextSettings = {
      morning,
      enabled: enabledCheck.checked === true,
      preference: prefDraft === 'pm' ? 'pm' : 'am',
      quietStart,
      quietEnd,
      pausedUntil: cur.pausedUntil,
    };
    const res = await runMutation('settings', { settings: nextSettings }, { notifyToday: true });
    if (!res || !res.ok) return;
    st.settingsDirty = false;
    syncSettingsInputsFromState();
    st.notice = '알림과 브리핑 설정을 저장했습니다.';
    st.noticeTone = 'ok';
    paint();
  }

  async function handleTestNotification() {
    const res = await runMutation('testNotification');
    if (!res || !res.ok) return;
    const msg = typeof res.message === 'string' && res.message.trim()
      ? cleanUiText(res.message)
      : res.suppressed === true || res.delivered === false
        ? '현재 방해 금지 시간이나 일시 정지 또는 오프라인 상태라 알림이 울리지 않았습니다.'
        : '시험 알림을 보냈습니다. 이 PC의 알림 표시를 확인해 주세요.';
    st.notice = msg;
    st.noticeTone = res.suppressed === true || res.delivered === false ? 'warn' : 'ok';
    paint();
  }

  async function handleCalendarConnect(write) {
    if (st.compartment !== 'company' || st.connectBusy || st.busy || disposed || !roomOpen) return;
    if (write && !st.writeConsent) {
      st.error = '솔리오 전용 달력 사본 쓰기에 먼저 동의해 주세요.';
      paint();
      return;
    }
    if (!(await ensureSession())) return;
    if (disposed || !roomOpen || st.compartment !== 'company') return;

    const myConnect = ++connectGen;
    const comp = st.compartment;
    st.connectBusy = true;
    st.connectSnap = { compartment: comp, session: st.session, revision: st.revision };
    st.calendarOpen = true;
    st.error = '';
    st.notice = '브라우저에서 Google 달력 연결을 마쳐 주세요. 기다리는 동안 취소할 수 있습니다.';
    st.noticeTone = 'info';
    paint();

    const res = await invokeAgenda({
      action: 'connect',
      compartment: comp,
      session: st.session,
      revision: st.revision,
      write: write === true,
    });
    if (disposed || !roomOpen || myConnect !== connectGen || st.compartment !== comp) return;
    st.connectBusy = false;
    st.connectSnap = null;

    if (res.code === 'AUTH_CHANGED') {
      handleAuthChanged();
      return;
    }
    if (res.code === 'SIGN_IN_REQUIRED') {
      handleSignInRequired(res);
      return;
    }
    if (res.code === 'STALE') {
      await handleStaleResponse(res, comp);
      return;
    }
    if (!res.ok) {
      if (hasServerStatePayload(res)) applyListPayload(res, comp);
      st.notice = '';
      if (res.code === 'CAL_CANCELLED') {
        st.notice = ERROR_SAY.CAL_CANCELLED;
        st.noticeTone = 'info';
      } else {
        st.error = agendaErrorSay(res);
      }
      paint();
      return;
    }

    applyListPayload(res, comp);
    st.writeConsent = false;
    st.notice = write ? '솔리오 전용 Google 달력 사본 쓰기 연결을 마쳤습니다.' : 'Google 달력 바쁜 시간 조회 연결을 마쳤습니다.';
    st.noticeTone = 'ok';
    notifyChiefAgendaChanged(api);
    paint();
    if (st.preview) await refreshOpenPreviewIfNeeded();
  }

  async function handleCalendarStopConnect() {
    if (!st.connectBusy) return;
    const myConnect = connectGen + 1;
    const comp = st.compartment;
    const pending = abortActiveConnect();
    st.error = '';
    st.notice = ERROR_SAY.CAL_CANCELLED;
    st.noticeTone = 'info';
    paint();
    if (pending) {
      const res = await pending;
      if (disposed || !roomOpen || myConnect !== connectGen || st.compartment !== comp || !res) return;
      if (res.code === 'AUTH_CHANGED') {
        handleAuthChanged();
        return;
      }
      if (res.code === 'SIGN_IN_REQUIRED') {
        handleSignInRequired(res);
        return;
      }
      if (res.ok || hasServerStatePayload(res)) {
        applyListPayload(res, comp);
        paint();
      }
    }
  }

  async function handleCalendarDisconnect() {
    if (st.compartment !== 'company') return;
    const res = await runMutation('disconnect', {}, { notifyToday: true });
    if (!res || !res.ok) return;
    st.writeConsent = false;
    st.notice = 'Google 달력 연결을 해제했습니다.';
    st.noticeTone = 'info';
    paint();
    if (st.preview) await refreshOpenPreviewIfNeeded();
  }

  async function handleCalendarRefresh() {
    if (st.compartment !== 'company') return;
    const res = await runMutation('refresh', {}, { notifyToday: true });
    if (!res || !res.ok) return;
    st.notice = typeof res.message === 'string' && res.message.trim()
      ? cleanUiText(res.message)
      : 'Google 달력 상태와 사본을 최신으로 다시 조회했습니다.';
    st.noticeTone = 'ok';
    paint();
    if (st.preview) await refreshOpenPreviewIfNeeded();
  }

  async function handleExportEvent(id) {
    if (st.compartment !== 'company') return;
    const ev = st.events.find(e => e.id === id);
    if (ev?.sync === 'conflict') {
      st.error = ERROR_SAY.CAL_CONFLICT;
      paint();
      return;
    }
    const res = await runMutation('export', { id }, { notifyToday: true });
    if (!res || !res.ok) return;
    st.notice = '이 약속을 솔리오 전용 Google 달력 사본에 반영했습니다.';
    st.noticeTone = 'ok';
    paint();
  }

  async function handleRemoveCopyConfirm(id) {
    if (st.compartment !== 'company') return;
    const res = await runMutation('removeCopy', { id }, { notifyToday: true });
    if (!res || !res.ok) return;
    st.confirmRemoveCopyId = '';
    if (st.cancelledCopyPromptId === id) st.cancelledCopyPromptId = '';
    st.notice = 'Google 달력에서 원격 사본을 삭제했습니다.';
    st.noticeTone = 'ok';
    paint();
  }

  async function copyDraftText(id) {
    const ev = st.events.find(e => e.id === id);
    const text = effectiveDraftFor(ev);
    if (!text) return;
    let ok = false;
    try {
      const clip = doc.defaultView?.navigator?.clipboard || globalThis.navigator?.clipboard;
      if (typeof clip?.writeText === 'function') {
        await clip.writeText(text);
        ok = true;
      }
    } catch { ok = false; }
    st.notice = ok ? '후속 안내 초안을 클립보드에 복사했습니다.' : '자동 복사가 지원되지 않아 위의 초안 글을 직접 선택해 복사해 주세요.';
    st.noticeTone = ok ? 'ok' : 'warn';
    paint();
  }

  /* ── 이벤트 위임 (입력 도중에는 DOM을 재구축하지 않아 포커스와 조합을 완벽히 지킨다) ── */
  const onFormInput = e => {
    const t = e.target;
    if (!t) return;
    if ([enabledCheck, morningInput, quietStartInput, quietEndInput].includes(t)) {
      st.settingsDirty = true;
      return;
    }
    if ([titleInput, dateInput, timeInput, minInput, beforeInput, afterInput, notesInput].includes(t)) {
      paintTimeChangeHint();
      if (st.preview) paintPreview();
    }
  };

  const onClick = e => {
    const target = e.target && typeof e.target.closest === 'function' ? e.target.closest('[data-ag-act]') : null;
    if (!target || !root.contains(target) || target.disabled) return;
    const act = target.dataset.agAct;
    const arg = target.dataset.agArg || '';
    if (act === 'toggle-write-consent') {
      st.writeConsent = target.checked === true;
      paintCalendarSection();
      return;
    }
    switch (act) {
      case 'toggle-main':
        st.open = !st.open;
        paint();
        if (st.open && !st.loaded && !st.loading) void loadList();
        return;
      case 'toggle-form':
        st.formOpen = !st.formOpen;
        paint();
        return;
      case 'toggle-extra-form':
        st.extraFormOpen = !st.extraFormOpen;
        paint();
        return;
      case 'toggle-calendar':
        st.calendarOpen = !st.calendarOpen;
        paint();
        return;
      case 'toggle-settings':
        st.settingsOpen = !st.settingsOpen;
        paint();
        return;
      case 'voice':
        void handleVoiceStart();
        return;
      case 'stop-voice':
        void handleVoiceStop();
        return;
      case 'parse':
        void handleParse();
        return;
      case 'send-chief-goal': {
        const goal = String(cmdInput.value || '').trim();
        if (!goal) {
          st.error = '일반 목표 계획으로 보낼 문장을 적어 주세요.';
          paint();
          try { cmdInput.focus({ preventScroll: true }); } catch { cmdInput.focus?.(); }
          return;
        }
        if (typeof onSendToChiefGoal === 'function') {
          const accepted = onSendToChiefGoal(goal);
          if (accepted === false) return;
          resetFormFields();
          st.error = '';
          st.notice = '';
          paint();
        }
        return;
      }
      case 'preview':
        void handlePreview();
        return;
      case 'pick-slot': {
        const ms = Number(arg);
        if (Number.isFinite(ms)) {
          void handlePickSlot(ms);
        }
        return;
      }
      case 'pick-overlap':
        handlePickOverlap();
        return;
      case 'clear-preview':
        st.preview = null;
        st.previewSig = '';
        st.previewRequestedStart = null;
        st.pickedStart = null;
        st.overlapChosen = false;
        paint();
        try { titleInput.focus({ preventScroll: true }); } catch { titleInput.focus?.(); }
        return;
      case 'confirm-save':
        void handleConfirmSave();
        return;
      case 'cancel-edit':
        resetFormFields();
        st.notice = '약속 수정을 취소하고 새 약속 입력으로 전환했습니다.';
        st.noticeTone = 'info';
        paint();
        return;
      case 'reload-list':
        void loadList();
        return;
      case 'select-event':
        st.selectedId = arg;
        st.confirmAllowId = '';
        st.confirmRemoveCopyId = '';
        paintListAndDetail();
        revealDetail();
        return;
      case 'edit-event': {
        const ev = st.events.find(x => x.id === arg);
        if (ev) {
          loadEventIntoForm(ev);
          paint();
          try { titleInput.focus({ preventScroll: true }); } catch { titleInput.focus?.(); }
          formSec.scrollIntoView?.({ block: 'nearest' });
        }
        return;
      }
      case 'cancel-event':
        void handleCancelEvent(arg);
        return;
      case 'restore-event':
        void handleRestoreEvent(arg);
        return;
      case 'toggle-step':
        void handleToggleStep(arg);
        return;
      case 'set-result':
        void handleSetResult(arg);
        return;
      case 'allow-ask':
        st.confirmAllowId = arg;
        paintListAndDetail();
        return;
      case 'allow-cancel':
        st.confirmAllowId = '';
        paintListAndDetail();
        return;
      case 'allow-confirm':
        void handleAllowConfirm(arg);
        return;
      case 'copy-draft':
        void copyDraftText(arg);
        return;
      case 'cal-connect-read':
        void handleCalendarConnect(false);
        return;
      case 'cal-connect-write':
        void handleCalendarConnect(true);
        return;
      case 'cal-stop-connect':
        void handleCalendarStopConnect();
        return;
      case 'cal-disconnect':
        void handleCalendarDisconnect();
        return;
      case 'cal-refresh':
        void handleCalendarRefresh();
        return;
      case 'export-event':
        void handleExportEvent(arg);
        return;
      case 'remove-copy-ask':
        st.confirmRemoveCopyId = arg;
        paintListAndDetail();
        return;
      case 'remove-copy-cancel':
        st.confirmRemoveCopyId = '';
        paintListAndDetail();
        return;
      case 'remove-copy-confirm':
        void handleRemoveCopyConfirm(arg);
        return;
      case 'prompt-remove-copy':
        st.selectedId = arg;
        st.confirmRemoveCopyId = arg;
        st.cancelledCopyPromptId = '';
        paint();
        return;
      case 'dismiss-copy-prompt':
        st.cancelledCopyPromptId = '';
        paintFeedback();
        return;
      case 'set-pref':
        if (arg === 'am' || arg === 'pm') {
          prefDraft = arg;
          st.settingsDirty = true;
          paintSettingsSection();
        }
        return;
      case 'pause-1h':
        void handlePauseSettings(Date.now() + 3600000);
        return;
      case 'pause-resume':
        void handlePauseSettings(0);
        return;
      case 'save-settings':
        void handleSaveSettings();
        return;
      case 'test-notification':
        void handleTestNotification();
        return;
      default:
        return;
    }
  };

  /* 손에 붙는 조작: 판과 목록에서 방향키로 약속 고르기, Enter로 상세 첫 단추, 오른쪽 클릭 차림표, 취소 뒤 Ctrl Z 되돌리기 */
  let agMenu = null;
  function closeAgMenu(back = false) {
    if (!agMenu) return false;
    const from = agMenu.from;
    agMenu.el.remove();
    agMenu = null;
    if (back && from?.isConnected) { try { from.focus({ preventScroll: true }); } catch { from.focus?.(); } }
    return true;
  }
  /* 좁은 창에서는 고른 약속의 자세히가 목록 아래에 선다. 보이지 않는 자리에서 바뀌지 않게 거기까지 내려간다 */
  function revealDetail() {
    const det = root.querySelector?.('.ag-detail'), pick = selectedPick(listHost)?.getBoundingClientRect?.(), at = det?.getBoundingClientRect?.();
    if (pick && at && at.top >= pick.bottom) det.scrollIntoView?.({ block: 'start' });
  }
  function selectedPick(host) {
    return [...host.querySelectorAll('[data-ag-act="select-event"]')].find(b => b.dataset.agArg === st.selectedId) || null;
  }
  function openAgMenu(x, y, from) {
    closeAgMenu();
    const acts = [...detailHost.querySelectorAll('.ag-detail > .ag-actions button, .ag-detail .ag-draft .ag-actions button')]
      .filter(b => !b.disabled && !b.hidden && b.dataset.agAct);
    if (!acts.length) return;
    const el = mk('div', 'ag-menu');
    el.setAttribute('role', 'menu');
    for (const b of acts) {
      const it = mk('button', 'ag-mi', b.textContent);
      it.type = 'button';
      it.setAttribute('role', 'menuitem');
      it.dataset.menuAct = b.dataset.agAct;
      it.dataset.menuArg = b.dataset.agArg || '';
      if (b.classList.contains('ag-btn-danger')) it.dataset.tone = 'bad';
      el.append(it);
    }
    root.append(el);
    const vw = doc.defaultView?.innerWidth || 1440, vh = doc.defaultView?.innerHeight || 900;
    const r = el.getBoundingClientRect?.() || { width: 0, height: 0 };
    el.style.left = `${Math.max(8, Math.min(x, vw - (r.width || 200) - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(y, vh - (r.height || 200) - 8))}px`;
    agMenu = { el, from };
    try { el.querySelector('.ag-mi')?.focus({ preventScroll: true }); } catch { /* 초점 실패는 무시 */ }
  }
  const onMenuClick = e => {
    const it = e.target?.closest?.('.ag-mi');
    if (!it || !agMenu?.el.contains(it)) return;
    e.stopPropagation();
    const real = [...detailHost.querySelectorAll('[data-ag-act]')].find(b => b.dataset.agAct === it.dataset.menuAct && (b.dataset.agArg || '') === it.dataset.menuArg && !b.disabled);
    closeAgMenu(true);
    real?.click();
  };
  const onContextMenu = e => {
    const pick = e.target?.closest?.('.ag-block, .ag-item-btn');
    if (!pick || !root.contains(pick) || pick.disabled) return;
    e.preventDefault();
    // 고르면 판을 다시 그려 누른 단추가 떨어져 나가므로 어느 판이었는지 먼저 본다
    const inWeek = !!pick.closest('.ag-weekhost');
    if (pick.dataset.agArg !== st.selectedId) pick.click();
    const again = selectedPick(inWeek ? weekHost : listHost) || pick;
    openAgMenu(e.clientX, e.clientY, again);
  };
  const onOutside = e => { if (agMenu && !agMenu.el.contains(e.target)) closeAgMenu(); };
  doc.addEventListener?.('pointerdown', onOutside, true);

  const onKeyDown = e => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && e.target === cmdInput && !st.busy && !st.connectBusy && !st.voiceBusy) {
      e.preventDefault();
      void handleParse();
      return;
    }
    if (agMenu) {
      const items = [...agMenu.el.querySelectorAll('.ag-mi')];
      const at = items.indexOf(doc.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeAgMenu(true); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const next = items[(at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length] || items[0];
        try { next?.focus({ preventScroll: true }); } catch { next?.focus?.(); }
        return;
      }
      if (e.key === 'Tab') closeAgMenu();
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      const undo = feedbackBox.querySelector('.ag-undo:not([disabled])');
      if (undo) { e.preventDefault(); undo.click(); }
      return;
    }
    const pick = e.target?.closest?.('.ag-block, .ag-item-btn');
    if (!pick || !root.contains(pick)) return;
    const inWeek = !!pick.closest('.ag-weekhost');
    const keys = inWeek ? ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'] : ['ArrowUp', 'ArrowDown'];
    if (keys.includes(e.key)) {
      const all = [...(inWeek ? weekHost : listHost).querySelectorAll(inWeek ? '.ag-block' : '.ag-item-btn')].filter(b => !b.disabled);
      const i = all.indexOf(pick);
      const next = all[i + (e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1)];
      e.preventDefault();
      if (!next) return;
      next.click();
      const now = selectedPick(inWeek ? weekHost : listHost) || next;
      try { now.focus({ preventScroll: true }); } catch { now.focus?.(); }
      now.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      return;
    }
    if (e.key === 'Enter' && pick.dataset.agArg === st.selectedId) {
      const first = detailHost.querySelector('.ag-detail button:not([disabled])');
      if (first) {
        e.preventDefault();
        first.scrollIntoView?.({ block: 'nearest' });
        try { first.focus({ preventScroll: true }); } catch { first.focus?.(); }
      }
      return;
    }
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault();
      const r = pick.getBoundingClientRect?.() || { left: 0, bottom: 0 };
      openAgMenu(r.left + 12, r.bottom - 4, pick);
    }
  };

  root.addEventListener('input', onFormInput);
  root.addEventListener('change', onFormInput);
  root.addEventListener('click', onClick);
  root.addEventListener('click', onMenuClick, true);
  root.addEventListener('contextmenu', onContextMenu);
  root.addEventListener('keydown', onKeyDown);

  /* ── 외부(solio-chief-view.mjs) 제어 API ── */
  const controller = {
    element: root,
    isRoomOpen: () => roomOpen && !disposed,
    onRoomOpen(compartment, openHint = null) {
      void abortActiveVoice();
      void abortActiveConnect();
      roomOpen = true;
      gen += 1;
      const comp = openHint?.compartment || compartment || getCompartment();
      st = freshState(comp);
      resetFormFields();
      syncSettingsInputsFromState();
      if (openHint) {
        st.open = true;
        const hintId = pickHintEventId(openHint);
        if (hintId) st.pendingSelectId = hintId;
      }
      paint();
      void loadList({ openAfter: !!openHint }).then(() => {
        if (!roomOpen || disposed || !openHint) return;
        root.scrollIntoView?.({ block: 'nearest' });
        const target = st.selectedId
          ? [...listHost.querySelectorAll('[data-ag-act="select-event"]')].find(b => b.dataset.agArg === st.selectedId)
          : foldBtn;
        if (target) {
          try { target.focus({ preventScroll: true }); } catch { target.focus?.(); }
        }
        revealDetail();
      });
    },
    focusFromToday(hint = {}) {
      if (!roomOpen || disposed) return;
      const wantComp = hint.compartment === 'personal' ? 'personal' : 'company';
      const hintId = pickHintEventId(hint);
      if (st.compartment !== wantComp) {
        this.setCompartment(wantComp, { open: true, eventId: hintId });
        return;
      }
      st.open = true;
      if (hintId) {
        if (st.events.some(e => e.id === hintId)) st.selectedId = hintId;
        else st.pendingSelectId = hintId;
      }
      paint();
      if (!st.loaded && !st.loading) void loadList({ openAfter: true });
      root.scrollIntoView?.({ block: 'nearest' });
      try { foldBtn.focus({ preventScroll: true }); } catch { foldBtn.focus?.(); }
    },
    setCompartment(nextCompartment, { open = st.open, eventId = '' } = {}) {
      const comp = nextCompartment === 'personal' ? 'personal' : 'company';
      void abortActiveVoice();
      void abortActiveConnect();
      gen += 1;
      st = freshState(comp);
      st.open = open === true;
      if (eventId) st.pendingSelectId = eventId;
      resetFormFields();
      syncSettingsInputsFromState();
      paint();
      if (roomOpen) void loadList();
    },
    async handoffGoal(goalText) {
      if (!roomOpen || disposed) return;
      const clean = String(goalText || '').trim();
      if (!clean) return;
      resetFormFields();
      st.extraFormOpen = false;
      st.open = true;
      st.formOpen = true;
      st.handoffText = clean;
      cmdInput.value = clean;
      st.error = '';
      st.notice = '일정 요청으로 이어받았습니다. 해석된 시각과 후보를 확인한 뒤 저장해 주세요.';
      st.noticeTone = 'info';
      paint();
      root.scrollIntoView?.({ block: 'nearest' });
      try { cmdInput.focus({ preventScroll: true }); } catch { cmdInput.focus?.(); }
      await handleParse(clean);
    },
    onAuthLost() {
      void abortActiveVoice();
      void abortActiveConnect();
      gen += 1;
      st = freshState(st.compartment);
      resetFormFields();
      syncSettingsInputsFromState();
      paint();
    },
    reload() {
      if (!roomOpen || disposed) return Promise.resolve(false);
      return loadList();
    },
    handleEscape() {
      if (!roomOpen || !st.open) return false;
      if (st.voiceBusy) {
        void handleVoiceStop();
        return true;
      }
      if (st.connectBusy) {
        void handleCalendarStopConnect();
        return true;
      }
      if (st.confirmAllowId) {
        st.confirmAllowId = '';
        paintListAndDetail();
        return true;
      }
      if (st.confirmRemoveCopyId) {
        st.confirmRemoveCopyId = '';
        paintListAndDetail();
        return true;
      }
      return false;
    },
    onRoomClose() {
      void abortActiveVoice();
      void abortActiveConnect();
      roomOpen = false;
      gen += 1;
      st = freshState(getCompartment());
      resetFormFields();
      syncSettingsInputsFromState();
      paint();
    },
    dispose() {
      if (disposed) return;
      this.onRoomClose();
      disposed = true;
      if (api && liveAgendas.get(api) === controller) liveAgendas.delete(api);
      root.removeEventListener('input', onFormInput);
      root.removeEventListener('change', onFormInput);
      root.removeEventListener('click', onClick);
      root.removeEventListener('click', onMenuClick, true);
      root.removeEventListener('contextmenu', onContextMenu);
      root.removeEventListener('keydown', onKeyDown);
      doc.removeEventListener?.('pointerdown', onOutside, true);
      closeAgMenu();
      root.remove();
    },
  };

  if (api && typeof api === 'object') liveAgendas.set(api, controller);
  resetFormFields();
  paint();
  return controller;
}
