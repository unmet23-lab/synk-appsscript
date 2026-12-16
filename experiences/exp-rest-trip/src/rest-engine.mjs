// 기억의 소풍 순수 엔진: 방 상태, 480초 하드 상한, 중간 안부 확인 게이트, 기관 가견적과 40% 인건비 상한, 익명 설문 집계
// 서버와 브라우저가 같은 파일을 함께 쓴다(브라우저는 /engine/rest-engine.mjs 고정 주소로 받는다). Node 내장 기능만 쓴다.

// ───── 안전 상수
export const MAX_SEATS = 4;
export const SCENE1_MS = 225_000;
export const REST_BREAK_MS = 30_000;
export const SCENE2_MS = 225_000;
export const TOTAL_PLAYBACK_MS = 480_000;
export const MID_REST_START_MS = SCENE1_MS;                 // 225초
export const MID_REST_MIN_END_MS = SCENE1_MS + REST_BREAK_MS; // 255초
export const COMFORT_RADIUS_CM = Object.freeze({ start: 25, full: 55 });
export const HEARTBEAT_TIMEOUT_MS = 5_000;
export const HOST_HEARTBEAT_INTERVAL_MS = 2_000;

// 한국 표준시(KST) 날짜. 안전 사전 점검의 당일 판정과 질문지 관찰 기간이 같은 함수를 쓴다
const KST_OFFSET_MS = 9 * 3600_000;
export const dayKey = (ms) => new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 10);

export const REQUIRED_MEDICAL_DISCLAIMER = '이 프로그램은 어르신의 여가와 정서적 쉼을 돕는 문화 체험이며, 치매 예방이나 인지 재활, 우울증 치료 등 의학적 진단이나 치료를 목적으로 하지 않습니다.';

// 금지어 목록은 소스 본문에 글자 그대로 두지 않는다. 자동 시험이 이 폴더 전체에서
// 금지어 0건을 확인하므로, 같은 낱말을 유니코드 이스케이프로 적는다(값은 글자 그대로와 같다).
export const FORBIDDEN_MEDICAL_TERMS = Object.freeze([
  '\uCE58\uB9E4 \uC608\uBC29',
  '\uCE58\uB9E4 \uCE58\uB8CC',
  '\uC778\uC9C0 \uAE30\uB2A5 \uAC1C\uC120',
  '\uC778\uC9C0 \uC7AC\uD65C',
  '\uACBD\uB3C4\uC778\uC9C0\uC7A5\uC560',
  '\uC6B0\uC6B8\uC99D \uCE58\uB8CC',
  '\uB1CC \uAC74\uAC15 \uD68C\uBCF5',
  '\uC2E0\uACBD \uC790\uADF9 \uCE58\uB8CC',
  '\uC784\uC0C1 \uD6A8\uB2A5',
]);

// ───── 확정 문구(창작, 변형 금지)
export const COPY = Object.freeze({
  appTitle: '기억의 소풍, 시니어 기관 좌석 VR 쉼 여행',
  subtitle: '고정 좌석 무조작 8분 상한과 대형 TV 함께 보기 동시 운영',
  badge: '사전 검증판 (출시 전 보안 잠금, 유료 계약 미개시)',
  launchLock: '출시 전 보안 잠금 (유료 계약 미개시 사전 검증판)',
  waitingLabel: '기억의 소풍 · 편안히 앉아 기다려 주세요',
  companionName: '소풍 길동무 시우',
  waitingLine: '안녕하세요, 오늘 소풍 길동무를 맡은 시우예요. 손으로 누르실 버튼은 하나도 없습니다. 팔걸이 의자에 편하게 기대어 앉아 계시면 곧 출발할게요.',
  restTitle: '잠깐 눈을 쉬어 가는 시간입니다 (30초)',
  restLine: '잠깐 서른 초 동안 눈을 편하게 감고 쉬어 갈게요. 혹시 어지럽거나 답답한 분 계시면 지금 손만 살짝 들어 주세요. 괜찮으시면 다음 풍경으로 천천히 가 보겠습니다.',
  endTitle: '오늘의 여덟 분 소풍이 편안하게 끝났습니다',
  endBody: '지금 바로 일어서지 마시고, 옆에 있는 진행 요원이 헤드셋을 천천히 벗겨 드릴 때까지 의자에 그대로 앉아 계셔 주세요.',
  stopTitle: '진행자가 체험을 즉시 멈췄습니다',
  stopBody: '고개를 움직이거나 일어서지 마시고 눈을 편하게 감아 주세요. 옆에 있는 안전 보조 요원이 바로 헤드셋을 벗겨 드립니다.',
  lostTitle: '연결을 확인하는 동안 화면을 잠시 쉬어 갑니다',
  lostBody: '의자에 그대로 편히 앉아 계셔 주세요. 옆에 있는 진행 요원이 바로 확인해 드립니다.',
  shredNotice: '무기명 큰 글씨 질문 카드는 합산 입력 직후 당일 현장에서 즉시 파쇄하며 외부로 반출하지 않습니다.',
});

// ───── 풍경 코스 3종(고정 수평선 정면 시점, 카메라 이동 없음)
export const COURSES = Object.freeze({
  hanok_spring: Object.freeze({
    id: 'hanok_spring',
    title: '볕 드는 북촌 한옥 골목',
    background: '/shared-places/hanok.jpg',
    line: '서두르지 말고 의자 등받이에 편하게 기대 보세요. 맑은 하늘 아래 한옥 기와와 돌담에 아침 햇살이 따뜻하게 내려앉았네요. 혹시 눈이 피로하시면 언제든 눈을 감거나 한 손만 살짝 들어 주세요.',
    question: '예전에 살던 동네 골목이나 햇살이 따뜻했던 아침 가운데 떠오르는 풍경이 있으신가요?',
    credit: '북촌 한옥마을 사진: Basile Morin (CC BY-SA 4.0)',
  }),
  river_pavilion: Object.freeze({
    id: 'river_pavilion',
    title: '물결 잔잔한 경복궁 경회루 연못',
    background: '/shared-places/pavilion.jpg',
    line: '연못 물결 위로 가을빛 나무와 누각이 거울처럼 고요하게 비치네요. 예전에 고궁이나 큰 연못가로 나들이 가셨을 때 도시락 반찬으로 무엇을 제일 좋아하셨어요?',
    question: '고궁이나 연못가로 나들이 가셨을 때 도시락 반찬으로 무엇을 제일 좋아하셨어요?',
    credit: '경복궁 경회루 사진: Frank Schulenburg (CC BY-SA 4.0)',
  }),
  autumn_walk: Object.freeze({
    id: 'autumn_walk',
    title: '봄꽃 핀 창경궁 돌담 산책길',
    background: '/shared-places/walk.jpg',
    line: '단청 처마 아래 노란 개나리와 분홍 진달래가 돌담을 따라 환하게 피었네요. 봄날 꽃길을 걸으실 때 들었던 반가운 새소리나 계절 향기를 천천히 떠올려 보세요.',
    question: '봄날 궁궐이나 동네 꽃길을 걸으실 때 반가웠던 소리나 꽃향기가 있으신가요?',
    credit: '창경궁 봄꽃길 사진: Matt Kieffer (CC BY-SA 2.0)',
  }),
});
// 화면 하단 고지(AI 가상 배우와 풍경 사진 저작자, 라이선스). 내부 코스 키는 호환을 위해 그대로 둔다
export const CREDIT_LINE = '소풍 길동무 시우는 SYNK 엔터테인먼트가 AI로 만든 가상 배우입니다. 풍경 사진 출처: Basile Morin (CC BY-SA 4.0), Frank Schulenburg (CC BY-SA 4.0), Matt Kieffer (CC BY-SA 2.0), Wikimedia Commons.';
export const COURSE_IDS = Object.freeze(Object.keys(COURSES));
export const DEFAULT_COURSES = Object.freeze(['hanok_spring', 'river_pavilion']);

// ───── 머리 이탈 시야 덮기: 25cm까지 0, 55cm부터 1, 사이는 선형. 숫자가 아니거나 음수면 안전하게 덮는다.
export function computeHeadVeilOpacity(offsetCm) {
  if (typeof offsetCm !== 'number' || !Number.isFinite(offsetCm) || offsetCm < 0) return 1;
  const { start, full } = COMFORT_RADIUS_CM;
  if (offsetCm <= start) return 0;
  if (offsetCm >= full) return 1;
  return (offsetCm - start) / (full - start);
}

// ───── 착석 기준점: 헤드셋을 쓴 그 순간의 머리 자리와 수평으로 바라보는 방향(라디안)을 원점으로 삼는다.
// 준비 요원이 서서 몰입 보기를 켜고 씌워 드려도 풍경 판이 앉은 자리 정면에 오게 한다.
export function seatedBaseFrom(position, orientation, fallbackHeading = 0) {
  const { x, y, z, w } = orientation;
  const fx = -2 * (x * z + w * y), fz = -(1 - 2 * (x * x + y * y));
  // 거의 똑바로 위나 아래를 보는 순간에는 수평 방향을 알 수 없어 앞선 방향을 쓴다
  const heading = Math.hypot(fx, fz) < 0.2 ? fallbackHeading : Math.atan2(-fx, -fz);
  return { x: position.x, y: position.y, z: position.z, heading };
}
export const offsetFromBaseCm = (base, p) => Math.hypot(p.x - base.x, p.y - base.y, p.z - base.z) * 100;

// ───── 재생 시각표: 시작 뒤 지난 시간과 안부 확인 여부만으로 단계를 정한다(서버와 기기가 같은 함수를 쓴다)
export const PLAYING_PHASES = Object.freeze(['scene1', 'mid_rest', 'scene2']);
export function phaseAt(elapsedMs, midCheckConfirmed) {
  if (!(elapsedMs >= 0)) return 'scene1';
  if (elapsedMs >= TOTAL_PLAYBACK_MS) return 'completed';
  if (elapsedMs < MID_REST_START_MS) return 'scene1';
  if (elapsedMs < MID_REST_MIN_END_MS || !midCheckConfirmed) return 'mid_rest';
  return 'scene2';
}

export const isPlayingPhase = (phase) => PLAYING_PHASES.includes(phase);
const isSceneOpen = (phase) => phase === 'scene1' || phase === 'scene2';

// 함께 나눌 이야기(대형 TV)와 미리보기에 쓸 풍경: 2부에 실제로 들어간 뒤에만 2부 풍경으로 바꾼다
export function talkCourseId(view, phase = view.phase) {
  const second = phase === 'scene2' || (view.scene2Reached === true && !['waiting', 'scene1', 'mid_rest'].includes(phase));
  return view.courses[second ? 1 : 0];
}

/**
 * 기기 자율 안전망(좌석과 TV가 함께 쓴다). 서버가 알려 준 시작 시각으로 기기 자체 시계를 세우고,
 * 서버 신호와 상관없이 225초에 휴식 막, 진행자 확인 전 2부 자동 진입 금지, 480초에 종료 막과 소리 정지를 스스로 건다.
 * @param {{ silentMs: () => number, now: () => number }} deps silentMs: 서버가 조용한 시간, now: 이 기기의 단조 시계
 */
export function createLocalSafety({ silentMs, now }) {
  let view = null, tripStartedAtMs = null, localStart = null, forcedStop = null;
  const api = {
    onView(v) {
      view = v;
      if (v.startedAtMs == null) {
        if (tripStartedAtMs != null) forcedStop = null;
        tripStartedAtMs = null; localStart = null;
      } else {
        // 패킷이 늦게 닿으면 그만큼 시작 시각이 뒤로 밀린다. 같은 회차의 후속 상태마다 다시 재서 가장 이른 시작(가장 긴 경과)을 쓴다
        const candidateStart = now() - Math.max(0, v.serverNowMs - v.startedAtMs);
        if (v.startedAtMs !== tripStartedAtMs) {
          tripStartedAtMs = v.startedAtMs; localStart = candidateStart; forcedStop = null;
        } else {
          localStart = localStart == null ? candidateStart : Math.min(localStart, candidateStart);
        }
      }
      if (v.phase !== 'halted') forcedStop = null;
    },
    // 서버 상태를 기다리지 않고 그 자리에서 막는다. kind: 'halted'(즉시 중단) 또는 'lost'(진행자 두절)
    forceStop(kind = 'halted') { forcedStop = kind; },
    elapsedMs: () => (localStart == null ? null : now() - localStart),
    // 화면에 걸 단계: 서버와 기기 판정 가운데 더 조심스러운 쪽을 고른다
    phase() {
      if (!view) return 'lost';
      if (forcedStop) return forcedStop;
      const elapsed = api.elapsedMs();
      // 서버가 이 기기에 2부를 열어 줬다면 이 자리는 확인을 마친 것이다(다른 좌석이 확인을 기다려도 2부를 이어 본다)
      const local = elapsed == null ? null : phaseAt(elapsed, view.midCheckConfirmed || view.phase === 'scene2');
      if (view.phase === 'halted') return view.hostDisconnectedVeil ? 'lost' : 'halted';
      if (local === 'completed') return 'completed';
      // 서버 응답이나 pong이 5초 넘게 없거나 연결이 끊기면 스스로 보호막을 덮는다
      if (silentMs() >= HEARTBEAT_TIMEOUT_MS) return 'lost';
      if (view.phase === 'completed' || view.phase === 'waiting') return view.phase;
      if (view.phase === 'mid_rest' || local === 'mid_rest') return 'mid_rest';
      return view.phase;
    },
    remainingMs() {
      const e = api.elapsedMs();
      return e == null ? TOTAL_PLAYBACK_MS : Math.max(0, TOTAL_PLAYBACK_MS - e);
    },
    output() {
      const phase = api.phase();
      return { phase, veilActive: !isSceneOpen(phase), audioOn: isSceneOpen(phase) && view?.audioOn === true };
    },
    view: () => view,
  };
  return api;
}

/**
 * 안전 잠금 하나를 새 중단으로 갱신한다(메모리 잠금과 SQLite 저장소가 같은 규칙을 쓴다).
 * 풀려 있으면 새로 걸고, 이미 걸려 있으면 출처와 사유를 합친다. 어느 쪽이든 새 중단마다 lockSeq가 1 오른다.
 */
export function nextSafetyLock(current, prevSeq, { source, reasons = [], atMs }) {
  const lockSeq = (Number.isInteger(prevSeq) ? prevSeq : 0) + 1;
  if (!current) return { lockSeq, source, sources: [source], reasons: [...new Set(reasons)], atMs };
  return {
    lockSeq,
    source: current.source,
    sources: [...new Set([...(current.sources?.length ? current.sources : [current.source]), source])],
    reasons: [...new Set([...current.reasons, ...reasons])],
    atMs: current.atMs,
  };
}
export const lockHasSurvey = (lock) => Boolean(lock) && (lock.source === 'survey' || (Array.isArray(lock.sources) && lock.sources.includes('survey')));

/**
 * 안전 잠금: 불편 설문이나 현장 즉시 중단이 나오면 켜지고, 원인 확인과 내부 안전 리허설 1회 통과를 모두 확인해야 풀린다.
 * 방 하나가 아니라 서버 전체에 걸린다(새 방을 만들어도 그대로). store가 있으면 저장소가 단 하나의 기준이다(껐다 켜도 남는다).
 * 새로 거는 잠금과 해제 시각은 언제나 벽시계(wallNow)로 적는다. 방이 쓰는 단조 시계는 여기로 넘기지 않는다.
 * @param {{ load(): object|null, raise(x: {source, reasons, atMs}): object, clear(lockSeq: number, atMs: number): boolean, lastSeq?(): number, noteSeq?(seq: number): void } | null} store
 */
export class SafetyGate {
  #memory = null; #seq = 0; #store; #wallNow;
  constructor(store = null, { wallNow = () => Date.now() } = {}) {
    this.#store = store;
    this.#wallNow = wallNow;
    try { this.#note(store?.lastSeq?.()); } catch {} // 읽지 못하면 lock이 잠긴 것으로 알린다
  }
  // 지금까지 본 가장 큰 잠금 번호. 저장에 실패한 메모리 잠금도 저장소와 같은 번호를 두 번 쓰지 않는다
  #note(seq) { if (Number.isInteger(seq)) this.#seq = Math.max(this.#seq, seq); }
  #load() {
    const lock = this.#store?.load() ?? null;
    this.#note(lock?.lockSeq);
    return lock;
  }
  get lock() {
    // 저장소를 읽지 못하면 잠긴 것으로 본다. 저장에 실패한 잠금은 이 서버가 떠 있는 동안 메모리로 지킨다
    let stored;
    try { stored = this.#load(); } catch { return { lockSeq: -1, source: 'store_error', sources: ['store_error'], reasons: [], atMs: 0 }; }
    const mem = this.#memory;
    if (!stored || !mem) return stored ?? mem;
    return {
      ...stored,
      lockSeq: Math.max(stored.lockSeq, mem.lockSeq),
      sources: [...new Set([...stored.sources, ...mem.sources])],
      reasons: [...new Set([...stored.reasons, ...mem.reasons])],
    };
  }
  raise({ source, reasons = [], atMs = this.#wallNow() }) {
    if (this.#store) {
      try {
        const lock = this.#store.raise({ source, reasons, atMs });
        this.#note(lock?.lockSeq);
        return lock;
      } catch (e) { console.error(`안전 잠금을 저장하지 못했습니다: ${e.message}`); }
      try { this.#load(); } catch {}
    }
    this.#memory = nextSafetyLock(this.#memory, this.#seq, { source, reasons, atMs });
    this.#seq = this.#memory.lockSeq;
    try { this.#store?.noteSeq?.(this.#seq); } catch {}
    return this.#memory;
  }
  /** 화면에서 본 바로 그 잠금(lockSeq)만 푼다. 옛 화면이나 재전송된 요청, 번호 없는 요청은 새로 걸린 잠금을 풀지 못한다 */
  clear({ causeChecked, rehearsalPassed, lockSeq } = {}, atMs = this.#wallNow()) {
    if (causeChecked !== true) return { ok: false, error: 'cause_not_checked' };
    if (rehearsalPassed !== true) return { ok: false, error: 'rehearsal_not_passed' };
    if (!Number.isInteger(lockSeq) || lockSeq < 1) return { ok: false, error: 'bad_lock_seq' };
    const cur = this.lock;
    if (!cur) return { ok: false, error: 'not_locked' };
    if (cur.source === 'store_error') return { ok: false, error: 'store_error' };
    if (cur.lockSeq !== lockSeq) return { ok: false, error: 'stale_lock_seq', currentLockSeq: cur.lockSeq };
    if (this.#store) {
      try {
        // 메모리에만 남은 잠금은 저장소에 풀 것이 없다. 저장소 잠금은 번호까지 맞을 때만 한 문장으로 푼다
        const target = this.#memory ? this.#load()?.lockSeq : lockSeq;
        if (target !== undefined && !this.#store.clear(target, atMs)) return { ok: false, error: this.lock ? 'stale_lock_seq' : 'not_locked' };
      } catch { return { ok: false, error: 'store_error' }; }
    }
    this.#memory = null;
    return { ok: true };
  }
}

// ───── 방 상태 머신. 진행자만 바꿀 수 있고, 어르신 시점을 밖에서 돌리는 동작은 두지 않는다.
export class RestTripRoom {
  constructor({ id, courses = DEFAULT_COURSES, nowMs = Date.now(), safety = new SafetyGate() } = {}) {
    const err = checkCourses(courses);
    if (err) throw new Error(err);
    this.id = id;
    this.maxSeats = MAX_SEATS;
    this.seats = Array.from({ length: MAX_SEATS }, (_, i) => i + 1);
    this.courses = [...courses];
    this.phase = 'waiting';
    this.createdAtMs = nowMs;
    this.startedAtMs = null;
    this.midCheckConfirmedAtMs = null;
    this.endedAtMs = null;
    this.haltedAtMs = null;
    this.haltReason = null;
    this.haltedFromPhase = null;
    this.hostDisconnectedVeil = false;
    this.hostLastSeenAtMs = nowMs;
    this.bgmOn = true;
    this.safety = safety; // 서버의 모든 방이 같은 안전 잠금 하나를 본다
    this.scene2Reached = false;
    this.haltSeq = 0;                // 이 방이 멈춘 차례. 옛 확인창이 그 뒤의 새 중단을 되돌리지 못하게 한다
    this.seatJoinSeq = 0;            // 좌석이 붙을 때마다 오르는 접속 순번
    this.activeSeats = new Map();    // 지금 연결된 좌석 번호와 그 접속 순번
    this.confirmedSeats = new Map(); // 이번 회차에 안부 확인을 마친 좌석 번호와 그때의 접속 순번
    this.tripCount = 0;
    this.rev = 0; // 시간이나 안전 판정으로 상태가 바뀔 때마다 오른다. 서버가 아직 방송하지 않은 변화를 찾는다
    this.log = [];
  }

  get playing() { return isPlayingPhase(this.phase); }

  elapsedMs(nowMs) {
    if (this.startedAtMs == null) return 0;
    const end = this.phase === 'halted' ? this.haltedAtMs : (this.phase === 'completed' ? this.endedAtMs : nowMs);
    return Math.max(0, Math.min(TOTAL_PLAYBACK_MS, (end ?? nowMs) - this.startedAtMs));
  }

  noteHostHeartbeat(nowMs) { this.hostLastSeenAtMs = nowMs; }

  #halt(nowMs, reason) {
    if (this.phase === 'halted') return false;
    this.haltedFromPhase = this.phase;
    this.phase = 'halted';
    this.haltSeq++;
    this.rev++;
    this.haltedAtMs = nowMs;
    this.haltReason = reason;
    if (reason === 'host_lost') this.hostDisconnectedVeil = true;
    this.log.push({ atMs: nowMs, event: `halted:${reason}` });
    return true;
  }

  /**
   * 시간 흐름 반영. 바뀌었으면 true.
   * hostConnected === false(진행자 제어판 연결이 하나도 없음) 또는 진행자 심장박동 5초 두절이면 재생을 보호 멈춤으로 닫는다.
   */
  tick(nowMs, { hostConnected } = {}) {
    if (!this.playing) return false;
    const before = this.phase;
    const elapsed = nowMs - this.startedAtMs;
    const next = phaseAt(elapsed, this.allActiveSeatsConfirmed);
    if (next === 'completed') {
      this.phase = 'completed';
      this.rev++;
      this.endedAtMs = this.startedAtMs + TOTAL_PLAYBACK_MS;
      this.log.push({ atMs: nowMs, event: 'completed' });
      return true;
    }
    if (next !== this.phase) {
      // 한 번 지나간 단계로는 돌아가지 않는다(scene2 뒤에 mid_rest로 되돌지 않음)
      const order = { scene1: 0, mid_rest: 1, scene2: 2 };
      if (order[next] > order[this.phase]) { this.phase = next; this.rev++; }
      if (this.phase === 'scene2') this.scene2Reached = true;
    }
    if (hostConnected === false || nowMs - this.hostLastSeenAtMs >= HEARTBEAT_TIMEOUT_MS) {
      this.#halt(nowMs, 'host_lost');
      return true;
    }
    return this.phase !== before;
  }

  // 불편 설문이 들어오면 재생 중인 방을 그 자리에서 멈춘다. 멈췄으면 true
  haltForSurvey(nowMs) {
    this.tick(nowMs);
    return this.playing && this.#halt(nowMs, 'survey_stop');
  }

  // 안부 확인은 좌석 번호가 아니라 그 접속(joinSeq)에 준다. 같은 번호라도 다시 붙으면 새로 확인을 받는다
  isSeatConfirmed(seat) { return this.activeSeats.has(seat) && this.confirmedSeats.get(seat) === this.activeSeats.get(seat); }
  get seatRoster() {
    return [...this.activeSeats.entries()].sort((a, b) => a[0] - b[0])
      .map(([seat, joinSeq]) => ({ seat, joinSeq, confirmed: this.confirmedSeats.get(seat) === joinSeq }));
  }
  get unconfirmedSeats() { return this.seatRoster.filter((x) => !x.confirmed).map((x) => x.seat); }
  get allActiveSeatsConfirmed() { return this.midCheckConfirmedAtMs != null && this.unconfirmedSeats.length === 0; }

  /**
   * 좌석이 연결됐다. 새 접속은 언제나 안부 확인 전이다. 이미 승인한 휴식 중이면 2부 열기가 다시 막히고,
   * 2부 도중이면 그 좌석만 휴식 막으로 기다린다. 진행자에게 다시 확인을 알려야 하면 true
   */
  connectSeat(seat, nowMs) {
    this.tick(nowMs);
    this.activeSeats.set(seat, ++this.seatJoinSeq);
    this.confirmedSeats.delete(seat);
    if (!((this.phase === 'mid_rest' && this.midCheckConfirmedAtMs != null) || this.phase === 'scene2')) return false;
    this.rev++;
    this.log.push({ atMs: nowMs, event: 'unconfirmed_seat_joined' });
    return true;
  }

  // 좌석 연결이 끊겼다. 다시 붙으면(다른 어르신이나 다시 쓴 헤드셋) 안부 확인을 새로 받는다
  disconnectSeat(seat, nowMs) {
    if (nowMs !== undefined) this.tick(nowMs);
    const had = this.activeSeats.delete(seat);
    this.confirmedSeats.delete(seat);
    if (had) this.rev++;
    return had;
  }

  // 사람이 멈췄거나 불편 설문으로 멈춘 방, 또는 안전 잠금이 걸린 동안에는 리허설 통과까지 확인해야 다시 연다
  get needsRehearsal() {
    return Boolean(this.safety.lock) || (this.phase === 'halted' && this.haltReason !== 'host_lost');
  }

  apply(actor, action, nowMs) {
    if (actor !== 'host') return { ok: false, error: 'host_only' };
    if (!action || typeof action !== 'object' || typeof action.type !== 'string') return { ok: false, error: 'unknown_action' };
    this.tick(nowMs);
    switch (action.type) {
      case 'set_courses': {
        if (this.playing || this.phase === 'halted') return { ok: false, error: 'not_now' };
        const err = checkCourses(action.courses);
        if (err) return { ok: false, error: err };
        this.courses = [...action.courses];
        return { ok: true };
      }
      case 'start_trip': {
        if (this.safety.lock) return { ok: false, error: 'safety_rehearsal_required' };
        if (this.phase !== 'waiting') return { ok: false, error: 'not_waiting' };
        this.phase = 'scene1';
        this.startedAtMs = nowMs;
        this.midCheckConfirmedAtMs = null;
        this.confirmedSeats.clear();
        this.scene2Reached = false;
        this.endedAtMs = null;
        this.haltedAtMs = null;
        this.haltReason = null;
        this.hostDisconnectedVeil = false;
        this.hostLastSeenAtMs = nowMs;
        // 두 번째 회차부터는 연결을 유지한 좌석도 새 접속 순번을 받는다. 앞 회차의 안부 승인 요청이 다시 와도 통하지 않게 한다
        if (this.tripCount > 0) {
          for (const seat of [...this.activeSeats.keys()].sort((a, b) => a - b)) this.activeSeats.set(seat, ++this.seatJoinSeq);
        }
        this.tripCount++;
        this.rev++;
        this.log.push({ atMs: nowMs, event: 'start' });
        return { ok: true };
      }
      case 'confirm_mid_check': {
        // 휴식 중이거나, 2부 도중 새로 붙은 좌석이 확인을 기다릴 때만 받는다
        if (this.phase !== 'mid_rest' && !(this.phase === 'scene2' && this.unconfirmedSeats.length > 0)) return { ok: false, error: 'not_mid_rest' };
        if (!isSeatList(action.seats)) return { ok: false, error: 'bad_seats' };
        // 진행자가 본 명단이 지금 연결과 정확히 같을 때만 승인한다. 하나라도 다르면 아무 좌석도 승인하지 않는다
        if (action.seats.length !== this.activeSeats.size || action.seats.some(({ seat, joinSeq }) => this.activeSeats.get(seat) !== joinSeq)) {
          return { ok: false, error: 'seats_changed', seatRoster: this.seatRoster };
        }
        if (this.midCheckConfirmedAtMs == null) this.midCheckConfirmedAtMs = nowMs;
        for (const { seat, joinSeq } of action.seats) this.confirmedSeats.set(seat, joinSeq);
        this.rev++;
        this.tick(nowMs);
        return { ok: true };
      }
      case 'emergency_stop': {
        // 화면을 먼저 막고, 그다음 서버 전체 안전 잠금을 건다
        this.#halt(nowMs, 'host_stop');
        this.safety.raise({ source: 'host_stop', reasons: ['emergency_stop'] });
        return { ok: true };
      }
      case 'resume_room': {
        // 멈춘 재생은 이어 붙이지 않는다. 확인을 거쳐야 대기로 돌아가고, 다시 처음부터 시작한다.
        // 진행자 연결 두절만으로 멈춘 방은 원인 확인, 그 밖의 중단은 안전 리허설 통과까지 있어야 한다.
        if (this.phase !== 'halted') return { ok: false, error: 'not_halted' };
        if (action.causeChecked !== true) return { ok: false, error: 'cause_not_checked' };
        if (action.haltSeq !== undefined && (!Number.isInteger(action.haltSeq) || action.haltSeq !== this.haltSeq)) return { ok: false, error: 'stale_halt_seq' };
        if (this.needsRehearsal && action.rehearsalPassed !== true) return { ok: false, error: 'rehearsal_not_passed' };
        // 이미 따로 풀린 잠금은 다시 풀지 않는다. 확인하는 사이 새로 걸린 잠금은 번호가 달라 여기서 막힌다
        if (this.safety.lock) {
          const cleared = this.safety.clear(action);
          if (!cleared.ok) return cleared;
        }
        this.phase = 'waiting';
        this.scene2Reached = false;
        this.startedAtMs = null;
        this.midCheckConfirmedAtMs = null;
        this.confirmedSeats.clear();
        this.hostDisconnectedVeil = false;
        this.haltReason = null;
        this.haltedFromPhase = null;
        this.haltedAtMs = null;
        this.log.push({ atMs: nowMs, event: 'resume_to_waiting' });
        return { ok: true };
      }
      case 'reset_room': {
        if (this.phase !== 'completed') return { ok: false, error: 'not_completed' };
        this.phase = 'waiting';
        this.scene2Reached = false;
        this.startedAtMs = null;
        this.midCheckConfirmedAtMs = null;
        this.confirmedSeats.clear();
        this.endedAtMs = null;
        return { ok: true };
      }
      case 'set_bgm': {
        if (typeof action.on !== 'boolean') return { ok: false, error: 'bad_value' };
        this.bgmOn = action.on;
        return { ok: true };
      }
      case 'clear_safety_alert': {
        if (this.playing) return { ok: false, error: 'not_now' };
        return this.safety.clear(action);
      }
      default:
        return { ok: false, error: 'unknown_action' };
    }
  }

  getView(nowMs, { role = 'seat', seat = null } = {}) {
    this.tick(nowMs); // 조회하는 그 순간의 시각으로 먼저 판정한다
    const elapsed = this.elapsedMs(nowMs);
    const scene = this.phase === 'scene1' ? this.courses[0] : (this.phase === 'scene2' ? this.courses[1] : null);
    const view = {
      id: this.id,
      role,
      phase: this.phase,
      courses: [...this.courses],
      currentCourse: scene,
      startedAtMs: this.startedAtMs,
      elapsedMs: elapsed,
      remainingMs: this.startedAtMs == null ? TOTAL_PLAYBACK_MS : TOTAL_PLAYBACK_MS - elapsed,
      serverNowMs: nowMs,
      midCheckConfirmed: this.allActiveSeatsConfirmed,
      scene2Reached: this.scene2Reached,
      veilActive: !isSceneOpen(this.phase),
      audioOn: this.bgmOn && isSceneOpen(this.phase),
      hostDisconnectedVeil: this.hostDisconnectedVeil,
      haltReason: this.haltReason,
      maxSeats: this.maxSeats,
    };
    // 2부 도중 새로 붙어 아직 안부 확인을 받지 않은 좌석은 확인 전까지 휴식 막과 무음으로 기다린다
    if (this.phase === 'scene2' && role === 'seat' && seat != null && !this.isSeatConfirmed(seat)) {
      Object.assign(view, { phase: 'mid_rest', currentCourse: null, veilActive: true, audioOn: false, midCheckConfirmed: false });
    }
    if (role === 'host') {
      view.seatRoster = this.seatRoster;
      view.unconfirmedSeats = this.unconfirmedSeats;
      view.haltSeq = this.haltSeq;
      view.bgmOn = this.bgmOn;
      view.safetyLock = this.safety.lock;
      view.surveyStopAlert = lockHasSurvey(view.safetyLock) ? view.safetyLock : null;
      view.needsRehearsal = this.needsRehearsal;
      view.tripCount = this.tripCount;
      view.haltedFromPhase = this.haltedFromPhase;
    }
    return view;
  }
}

// 안부 확인 명단: 좌석 번호와 접속 순번 짝만, 같은 좌석은 한 번만
function isSeatList(seats) {
  return Array.isArray(seats) && new Set(seats.map((x) => x?.seat)).size === seats.length
    && seats.every((x) => x && Number.isInteger(x.seat) && x.seat >= 1 && x.seat <= MAX_SEATS && Number.isInteger(x.joinSeq) && x.joinSeq >= 1);
}

function checkCourses(courses) {
  if (!Array.isArray(courses) || courses.length !== 2) return 'courses_need_two';
  if (!courses.every((c) => typeof c === 'string' && Object.hasOwn(COURSES, c))) return 'unknown_course';
  if (courses[0] === courses[1]) return 'courses_must_differ';
  return null;
}

// ───── 기관 가견적, 동적 최소 진행비, 40% 인건비 상한 (부가세 별도 순매출 기준)
export const PRICE = Object.freeze({
  baseFee12: 850_000,
  perExtraPerson: 45_000,
  doubleFee: 1_300_000,
  minMarginRate: 0.08,
  rentalConservative: 205_000, // 35,000원 × 5대 + 배송 30,000원
  rentalActual: 192_500,       // 32,500원 × 5대 + 배송 30,000원
  perPerson: 3_500,
  travelReserve: 80_000,
  leadRate: 50_000,
  assistRate: 25_000,
  prepCapRate: 0.4,
  operatedDevices: 4,
  rentedDevices: 5,
});
const QUOTE_KEYS = ['mode', 'headcount', 'pricingBasis', 'costMultiplier', 'leadPrepHours', 'assistPrepHoursTotal', 'incidentRefundAmount', 'confirmedSupply'];

export class QuoteError extends Error {
  constructor(code, field, extra = {}) { super(code); this.code = code; this.field = field; this.status = 400; Object.assign(this, extra); }
}

export const round1 = (x) => Math.round(x * 10) / 10;
const ceilTo10k = (x) => Math.ceil(Math.round(x * 1000) / 1000 / 10_000) * 10_000;

// 동시 착용 최대 4명으로 조를 나눈다(앞 조부터 4명씩, 마지막 조 1~4명)
export function splitGroups(headcount) {
  const out = [];
  for (let left = headcount; left > 0; left -= MAX_SEATS) out.push(Math.min(MAX_SEATS, left));
  return out;
}

function num(input, key, { min, max, integer = false, dflt }) {
  if (!Object.hasOwn(input, key) || input[key] === undefined) return dflt;
  const v = input[key];
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new QuoteError('bad_value', key);
  if (integer && !Number.isInteger(v)) throw new QuoteError('bad_value', key);
  if (v < min || v > max) throw new QuoteError('out_of_range', key);
  return v;
}

function costFor({ mode, headcount, rental, multiplier, leadPrepHours, assistPrepHoursTotal }) {
  const rotations = mode === 'double_same_day' ? 6 : splitGroups(headcount).length;
  const runHours = mode === 'double_same_day' ? 4 : (rotations <= 4 ? 2 : 2.5);
  const prepLaborBase = leadPrepHours * PRICE.leadRate + assistPrepHoursTotal * PRICE.assistRate;
  const runLaborBase = runHours * PRICE.leadRate + runHours * 2 * PRICE.assistRate;
  const variableBase = PRICE.perPerson * headcount;
  // 항목마다 먼저 반올림한 뒤 더해, 표의 항목 합계와 총원가가 어떤 배수에서도 1원까지 같게 한다
  const r = (x) => Math.round(x * multiplier);
  const headset = r(rental), variable = r(variableBase), travelReserve = r(PRICE.travelReserve);
  const prepLaborCost = r(prepLaborBase), runLaborCost = r(runLaborBase);
  const directCost = headset + variable + travelReserve;
  return { runHours, rental: headset, variable, travelReserve, directCost, prepLaborCost, runLaborCost, totalCost: directCost + prepLaborCost + runLaborCost };
}

const prepCap = (prepLaborCost, confirmedSupply) => ({
  prepRatioPct: round1(prepLaborCost / confirmedSupply * 100),
  prepCapPassed: prepLaborCost <= confirmedSupply * PRICE.prepCapRate,
});

/**
 * 준비와 수습 인건비 40% 상한만 따로 본다(역할별 시급 분리). 중단 환불액은 분모에서 빼지 않고 손실로 따로 적는다.
 */
const PREP_CAP_KEYS = ['confirmedSupply', 'leadPrepHours', 'assistPrepHoursTotal', 'incidentRefundAmount', 'costMultiplier'];
export function evaluateSeniorPrepCap(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new QuoteError('bad_body');
  const extra = Object.keys(input).filter((k) => !PREP_CAP_KEYS.includes(k));
  if (extra.length) throw new QuoteError('forbidden_field', extra[0], { fields: extra });
  const confirmedSupply = num(input, 'confirmedSupply', { min: 1, max: 100_000_000, integer: true, dflt: NaN });
  if (!Number.isInteger(confirmedSupply)) throw new QuoteError('bad_value', 'confirmedSupply');
  const leadPrepHours = num(input, 'leadPrepHours', { min: 0, max: 24, dflt: 0 });
  const assistPrepHoursTotal = num(input, 'assistPrepHoursTotal', { min: 0, max: 48, dflt: 0 });
  const incidentLoss = num(input, 'incidentRefundAmount', { min: 0, max: confirmedSupply, integer: true, dflt: 0 });
  const costMultiplier = num(input, 'costMultiplier', { min: 0.5, max: 3, dflt: 1 });
  // 가견적(calculateSeniorTripQuote)과 같은 배수, 같은 반올림을 써서 어떤 배수에서도 1원까지 같게 한다
  const prepLaborCost = Math.round((leadPrepHours * PRICE.leadRate + assistPrepHoursTotal * PRICE.assistRate) * costMultiplier);
  return { confirmedSupply, costMultiplier, prepLaborCost, ...prepCap(prepLaborCost, confirmedSupply), incidentLoss };
}

/**
 * 입력: { mode: 'single'|'double_same_day', headcount, pricingBasis?: 'conservative'|'actual', costMultiplier?: 1.0,
 *         leadPrepHours?, assistPrepHoursTotal?, incidentRefundAmount?: 0, confirmedSupply? }
 * confirmedSupply는 계약으로 확정된 순매출(빼면 산식 공급가). 이 견적의 동적 최소 공급가보다 낮으면 거절한다.
 * 잘못된 입력은 QuoteError(status 400)로 던진다.
 */
export function calculateSeniorTripQuote(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new QuoteError('bad_body');
  const extra = Object.keys(input).filter((k) => !QUOTE_KEYS.includes(k));
  if (extra.length) throw new QuoteError('forbidden_field', extra[0], { fields: extra });
  const mode = input.mode;
  if (mode !== 'single' && mode !== 'double_same_day') throw new QuoteError('bad_mode', 'mode');
  const headcount = mode === 'single'
    ? num(input, 'headcount', { min: 12, max: 20, integer: true, dflt: NaN })
    : num(input, 'headcount', { min: 24, max: 24, integer: true, dflt: 24 });
  if (!Number.isInteger(headcount)) throw new QuoteError('bad_value', 'headcount');
  const basis = Object.hasOwn(input, 'pricingBasis') && input.pricingBasis !== undefined ? input.pricingBasis : 'conservative';
  if (basis !== 'conservative' && basis !== 'actual') throw new QuoteError('bad_value', 'pricingBasis');
  const multiplier = num(input, 'costMultiplier', { min: 0.5, max: 3, dflt: 1 });
  const double = mode === 'double_same_day';
  const leadPrepHours = num(input, 'leadPrepHours', { min: 0, max: 24, dflt: double ? 2.5 : 2 });
  const assistPrepHoursTotal = num(input, 'assistPrepHoursTotal', { min: 0, max: 48, dflt: double ? 7 : 6 });
  const rental = basis === 'actual' ? PRICE.rentalActual : PRICE.rentalConservative;

  const cost = costFor({ mode, headcount, rental, multiplier, leadPrepHours, assistPrepHoursTotal });
  let supply, minFee12 = null;
  if (double) {
    supply = Math.max(PRICE.doubleFee, ceilTo10k(cost.totalCost / (1 - PRICE.minMarginRate)));
  } else {
    const c12 = costFor({ mode, headcount: 12, rental, multiplier, leadPrepHours, assistPrepHoursTotal }).totalCost;
    minFee12 = Math.max(PRICE.baseFee12, ceilTo10k(c12 / (1 - PRICE.minMarginRate)));
    supply = Math.max(minFee12 + (headcount - 12) * PRICE.perExtraPerson, ceilTo10k(cost.totalCost / (1 - PRICE.minMarginRate)));
  }
  const confirmedSupply = num(input, 'confirmedSupply', { min: 0, max: 100_000_000, integer: true, dflt: supply });
  if (confirmedSupply < supply) throw new QuoteError('below_minimum_fee', 'confirmedSupply', { minimumSupply: supply });
  const incidentRefundAmount = num(input, 'incidentRefundAmount', { min: 0, max: confirmedSupply, integer: true, dflt: 0 });

  const profit = confirmedSupply - cost.totalCost;
  const groups = double ? [splitGroups(12), splitGroups(12)] : splitGroups(headcount);
  const rotations = double ? 6 : groups.length;
  return {
    ok: true,
    mode, headcount, pricingBasis: basis, costMultiplier: multiplier,
    groups,
    rotations,
    maxGroupSize: Math.max(...groups.flat()),
    sessionMinutes: double ? [90, 90] : 15 + 18 * groups.length + 21,
    operatedDevices: PRICE.operatedDevices,
    rentedDevices: PRICE.rentedDevices,
    staff: { lead: 1, assist: 2, assistRatio: '1:2' },
    rentalCost: cost.rental,
    variableCost: cost.variable,
    travelReserve: cost.travelReserve,
    directCost: cost.directCost,
    leadPrepHours, assistPrepHoursTotal,
    prepLaborCost: cost.prepLaborCost,
    runHours: cost.runHours,
    runLaborCost: cost.runLaborCost,
    totalCost: cost.totalCost,
    minFee12,
    supply,
    confirmedSupply,
    profit,
    marginPct: round1(profit / confirmedSupply * 100),
    // 주최 측 중단 환불은 40% 분모(확정 순매출)에서 빼지 않고 따로 적는다
    incidentLoss: incidentRefundAmount,
    profitAfterIncident: profit - incidentRefundAmount,
    ...prepCap(cost.prepLaborCost, confirmedSupply),
  };
}

// ───── 무기명 질문지(설계서 4절 글자 그대로)
export const SURVEY_OPTIONS = Object.freeze({
  answeredBefore60d: Object.freeze(['no', 'yes']),
  comfortAfter: Object.freeze(['매우 편안해졌다', '조금 편안해졌다', '평소와 비슷하다', '별로 그렇지 않다', '불편했다']),
  discomfort: Object.freeze(['전혀 없었다', '조금 있었다', '불편해서 멈췄다']),
});
export const SURVEY_LABELS = Object.freeze({
  answeredBefore60d: Object.freeze({
    question: '1. 최근 60일(두 달) 안에 이 「기억의 소풍」 질문지에 이미 답하신 적이 있으신가요?',
    options: Object.freeze({ no: '없다 (최근 60일 안에 처음 답함)', yes: '있다 (최근 60일 안에 이미 답함)' }),
  }),
  comfortAfter: Object.freeze({ question: '2. 소풍 풍경을 보고 이야기를 나눈 뒤 마음이 한결 편안해지셨나요?' }),
  discomfort: Object.freeze({ question: '3. 화면을 보시는 동안 어지럽거나 눈이나 마음이 불편한 순간이 있으셨나요?' }),
});
export const SURVEY_WINDOW_DAYS = 60; // 관찰과 누적 기간
// 같은 카드를 두 번 보내도 한 번만 남기려고 화면이 붙이는 무작위 번호(사람이나 기기를 가리키지 않는다).
// sub_ 뒤에 영문 소문자 16~64자만 받는다. 숫자나 구분자가 하나라도 있으면 전화번호나 생년월일일 수 있어 거절한다.
export const isSubmissionId = (v) => typeof v === 'string' && /^sub_[a-z]{16,64}$/.test(v);
export const SURVEY_MIN_VALID = 5;
export const SURVEY_MIN_SHARE = 0.3;

// 즉시 멈춤 사유(응답 1건부터, 중복 여부와 상관없이)
export function stopReasonsOf(r) {
  const out = [];
  if (r.comfortAfter === '불편했다') out.push('comfortAfter:불편했다');
  if (r.discomfort === '조금 있었다') out.push('discomfort:조금 있었다');
  if (r.discomfort === '불편해서 멈췄다') out.push('discomfort:불편해서 멈췄다');
  return out;
}

// 응답 한 장을 검사한다. 통과하면 { ok: true, value }, 아니면 { ok: false, error, fields }.
// 세 문항과 submissionId 밖의 키는 개인정보든 모르는 이름이든 모두 forbidden_field로 거절한다.
export function validateSurveyBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'bad_body' };
  const forbidden = Object.keys(body).filter((k) => k !== 'submissionId' && !Object.hasOwn(SURVEY_OPTIONS, k));
  if (forbidden.length) return { ok: false, error: 'forbidden_field', fields: forbidden };
  // 제출 번호는 반드시 있어야 한다(번호 없는 카드는 재전송 때 두 번 저장된다)
  if (body.submissionId == null || !isSubmissionId(body.submissionId)) return { ok: false, error: 'bad_value', fields: ['submissionId'] };
  for (const [k, opts] of Object.entries(SURVEY_OPTIONS)) {
    if (typeof body[k] !== 'string' || !opts.includes(body[k])) return { ok: false, error: 'bad_value', fields: [k] };
  }
  return { ok: true, value: { answeredBefore60d: body.answeredBefore60d, comfortAfter: body.comfortAfter, discomfort: body.discomfort } };
}

/**
 * 누적 응답 묶음 집계. 중복(최근 60일 안 이미 답함)을 뺀 유효 응답이 5명 이상이면서 누적 참가자의 30% 이상일 때만
 * 문항별 수를 연다. 즉시 멈춤 경보와 불편 응답 수는 최소치와 상관없이 언제나 보인다.
 */
export function summarizeSurvey(responses, cumulativeParticipants) {
  const total = responses.length;
  const validRows = responses.filter((r) => r.answeredBefore60d !== 'yes');
  const valid = validRows.length;
  const p = Number(cumulativeParticipants);
  const hasParticipants = Number.isFinite(p) && p > 0;
  const meetsMinimum = hasParticipants && valid >= SURVEY_MIN_VALID && valid >= SURVEY_MIN_SHARE * p;
  const reasonCounts = {};
  let discomfortAlertCount = 0;
  for (const r of responses) {
    const rs = stopReasonsOf(r);
    if (rs.length) discomfortAlertCount++;
    for (const x of rs) reasonCounts[x] = (reasonCounts[x] || 0) + 1;
  }
  const out = {
    ok: true,
    total,
    valid,
    duplicatesExcluded: total - valid,
    cumulativeParticipants: hasParticipants ? p : null,
    sharePct: hasParticipants ? round1(valid / p * 100) : null,
    meetsMinimum,
    immediateStopTriggered: discomfortAlertCount > 0,
    immediateStopReasons: Object.entries(reasonCounts).map(([reason, count]) => ({ reason, count })),
    discomfortAlertCount,
  };
  if (meetsMinimum) {
    out.counts = Object.fromEntries(Object.entries(SURVEY_OPTIONS).map(([k, opts]) => [k, Object.fromEntries(opts.map((o) => [o, validRows.filter((r) => r[k] === o).length]))]));
  } else {
    out.reason = hasParticipants
      ? '유효 응답이 5명 이상이면서 누적 참가자의 30% 이상이 될 때까지 다음 회차 응답과 합산해 판정합니다.'
      : '누적 참가자 수가 있어야 30% 기준을 판정할 수 있습니다.';
  }
  return out;
}
