// 궤도 04 · 25분의 귀환 — 방 하나의 협동 미션 엔진(서버 전용, 외부 의존 없음)
// 정본: docs/오리진/EXPERIENCE/주말_우주정거장_팝업_설계_20261215.md 1절
//
// 비대칭 원칙: 정답(차단기 순서, 4자리 암호 전체)은 이 파일 밖으로 나가지 않는다.
// 손님 화면에는 getPlayerView(role)가 그 역할의 구역 정보와 그 역할의 암호 조각만 돌려준다.

import { randomInt } from 'node:crypto';

export const MISSION_MS = 25 * 60 * 1000;
export const BREAKER_LOCK_MS = 30_000;
export const COUNTDOWN_MS = 90_000;
export const SYNC_WINDOW_MS = 2_000;
export const AXIS_RANGE = 5;
export const AXES = ['pitch', 'yaw', 'roll'];
// 화면·경고에 함께 쓰는 3축 한국어 이름
export const AXIS_LABEL = Object.freeze({ pitch: '상하(pitch)', yaw: '좌우(yaw)', roll: '기울기(roll)' });

export const ROLE_SETS = Object.freeze({
  2: ['crew_a', 'crew_b'],
  3: ['power', 'oxygen', 'orbit_comms'],
  4: ['power', 'oxygen', 'orbit', 'comms'],
});

// 역할마다 맡은 구역과 암호 조각 자리
export const ROLE_INFO = Object.freeze({
  power: { label: '전력실', zones: ['power'], slots: [1] },
  oxygen: { label: '산소실', zones: ['oxygen'], slots: [2] },
  orbit: { label: '궤도실', zones: ['orbit'], slots: [3] },
  comms: { label: '통신실', zones: ['comms'], slots: [4] },
  orbit_comms: { label: '궤도·통신실', zones: ['orbit', 'comms'], slots: [3, 4] },
  crew_a: { label: 'A 전력·궤도', zones: ['power', 'orbit'], slots: [1, 3] },
  crew_b: { label: 'B 산소·통신', zones: ['oxygen', 'comms'], slots: [2, 4] },
});

export const YUNSEUL = Object.freeze({
  name: '지상 관제 · 윤슬',
  briefing: '안녕하세요, 지상 관제 윤슬이에요. 지금 궤도 04 주 전력이 떨어져서 25분 안에 복구하고 내려오셔야 해요. 어려운 버튼은 없고요, 각자 화면에 다른 정보가 뜨니까 서로 말로 맞추는 게 제일 빨라요. 혹시 어지러우면 말 안 하셔도 되니까 한 손만 바로 들어 주세요. 자, 들어갈게요.',
  hints: {
    1: '잠깐, 다들 자기 화면만 보고 계시죠? 지금 필요한 건 색깔이 아니라 옆 분 화면에 뜬 경고 기호예요. 한 번씩만 읽어 주세요.',
    2: '좋아요, 이제 속도만 맞추면 돼요. 혼자 누르지 말고 하나, 둘, 셋 하고 같이 가 볼까요?',
    3: '거의 다 왔어요! 각자 화면 오른쪽 위에 뜬 암호 조각을 #1부터 #4 순서대로 불러 주세요. 마지막엔 같이 눌러야 열려요.',
  },
  success: '도킹 완료! 방금 호흡 진짜 깔끔했어요. 25분 안에 내려온 팀 흔치 않거든요. 밖에서 오늘 기록 확인하시고, 다음 임무 열리면 또 봬요.',
  timeout: '아쉽지만 예비 전력이 다 떨어졌네요. 그래도 2단계까지 호흡 맞춘 건 정말 좋았어요. 다음엔 1단계만 2분 줄이면 바로 성공하실 거예요.',
});

export const PASSCODE_NOTICE = '이 4자리 숫자는 체험 안의 협동 퍼즐 암호이며 결제나 인증에 쓰지 않습니다.';
export const FALLBACK_NOTICE = '공유기나 서버가 멈추면 종이 단서 카드로 이어 가거나 100% 환불·재예약 중 손님이 직접 고릅니다.';

const SYMBOLS = ['▲', '●', '■', '◆', '✚', '★'];
const SYMBOL_NAMES = { '▲': '세모', '●': '동그라미', '■': '네모', '◆': '마름모', '✚': '십자', '★': '별' };
const COLORS = [
  { name: '주황', hex: '#e8772e' },
  { name: '초록', hex: '#3f9b5a' },
  { name: '파랑', hex: '#3a78c2' },
  { name: '노랑', hex: '#fed027' },
  { name: '흰색', hex: '#f4f4f4' },
  { name: '회색', hex: '#8a8a8a' },
];
const SLOT_LABELS = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6'];
const ORDER_WORDS = ['첫째', '둘째', '셋째'];

// 역할이 맡은 일
const DUTY = {
  breakers: new Set(['power', 'crew_a']),
  valve: new Set(['oxygen', 'crew_b']),
  passcode: new Set(['comms', 'orbit_comms', 'crew_b']),
  dockLock: new Set(['orbit', 'orbit_comms', 'crew_a']),
};
// 2단계 추진기: 전력 쪽이 pitch·yaw, 산소 쪽이 roll을 민다
const THRUSTER_AXES = {
  power: ['pitch', 'yaw'], crew_a: ['pitch', 'yaw'],
  oxygen: ['roll'], crew_b: ['roll'],
};

const defaultRng = (n) => randomInt(n);

// 2000ms 성공과 2001ms 실패가 같은 숫자로 보이지 않게 소수 둘째 자리에서 올림한다
export function formatSpreadSec(spreadMs) {
  return (Math.ceil(spreadMs / 10) / 100).toFixed(2);
}

function shuffled(list, rng) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class OrbitRoom {
  /**
   * @param {{ id?: string, teamSize: number, nowMs?: number, rng?: (n:number)=>number, onRoomChanged?: (id:string)=>void }} opts
   * rng(n)은 0..n-1 정수를 돌려준다(시험에서 고정할 수 있게).
   * onRoomChanged(id)는 시간 흐름(tick)이 상태를 바꿀 때마다 불린다. 어느 조회 경로에서 tick이 돌든
   * 서버가 바로 방송할 수 있게 하려는 것이다.
   */
  constructor({ id = 'ROOM', teamSize, nowMs = Date.now(), rng = defaultRng, onRoomChanged = null } = {}) {
    const size = Number(teamSize);
    if (!ROLE_SETS[size]) throw new RangeError('teamSize는 2, 3, 4만 됩니다');
    this.id = id;
    this.teamSize = size;
    this.roles = ROLE_SETS[size].slice();
    this.rng = rng;
    this.onRoomChanged = typeof onRoomChanged === 'function' ? onRoomChanged : null;
    this.createdMs = nowMs;
    this.missionDeadlineMs = nowMs + MISSION_MS;
    this.stage = 1;
    this.status = 'running';
    this.veilActive = false;
    this.veilSinceMs = 0;
    this.paperFallback = false;
    this.version = 0;
    this.log = [{ atMs: nowMs, from: 'yunseul', text: YUNSEUL.briefing }];
    this.hintsSent = [];

    // 1단계 비밀: 올릴 기호 셋의 순서. 배치(어느 칸에 어떤 기호·색)는 오답 때마다 바뀐다.
    this.#breakerAnswer = shuffled(SYMBOLS, rng).slice(0, 3);
    this.#layoutBreakers();
    this.breakerAttempts = 0;
    this.lockUntilMs = 0;
    this.breakersCleared = false;
    this.valveOpen = false;

    // 2단계: 세 축의 처음 어긋남과 추진력 한도(한 번 누를 때 움직일 수 있는 최대값)
    const sign = () => (rng(2) ? 1 : -1);
    this.axes = {
      pitch: sign() * (18 + rng(20)),
      yaw: sign() * (14 + rng(20)),
      roll: sign() * (10 + rng(20)),
    };
    this.#thrustLimit = { pitch: 6 + rng(5), yaw: 6 + rng(5), roll: 6 + rng(5) };
    this.thrustWarning = null;
    this.dockingLocked = false;

    // 3단계: 4자리 협동 퍼즐 암호(결제·인증과 무관)
    this.#passcode = Array.from({ length: 4 }, () => rng(10)).join('');
    this.passcodeAttempts = 0;
    this.switchArmed = false;
    this.countdownStartedMs = 0;
    this.countdownDeadlineMs = 0;
    this.syncPresses = {};
    this.syncAttempts = 0;
    this.lastSyncSpreadMs = null;
    this.finishedMs = 0;
  }

  #breakerAnswer;
  #thrustLimit;
  #passcode;
  breakers = [];

  #layoutBreakers() {
    const symbols = shuffled(SYMBOLS, this.rng);
    const colors = shuffled(COLORS, this.rng);
    this.breakers = SLOT_LABELS.map((slot, i) => ({ slot, symbol: symbols[i], color: colors[i].name, colorHex: colors[i].hex }));
  }

  #bump() { this.version++; }
  #say(nowMs, text, from = 'yunseul') { this.log.push({ atMs: nowMs, from, text }); if (this.log.length > 60) this.log.shift(); }

  hasRole(role) { return this.roles.includes(role); }

  // 스위치 누르기는 만료 입력을 먼저 지우지 않는다. 그 입력까지 넣어 벌어진 폭(retry)을 알려 주고 그 자리에서 지운다.
  #guard(role, nowMs, { keepPresses = false } = {}) {
    this.#advance(nowMs, !keepPresses);
    if (!this.hasRole(role)) return { ok: false, error: 'unknown_role' };
    if (this.status !== 'running') return { ok: false, error: 'mission_over' };
    if (this.veilActive) return { ok: false, error: 'veil_active' };
    return null;
  }

  // 시간 흐름: 25분 상한과 90초 카운트다운
  // 3단계 동시 스위치 창이 열려 있으면 2초가 지난 입력도 여기서 바로 지운다(아무도 다시 누르지 않아도
  // 화면의 「누른 사람 수」가 옛 입력을 들고 있지 않게). 무엇이든 바뀌었으면 true를 돌려주고 방송을 부른다.
  tick(nowMs = Date.now()) { return this.#advance(nowMs, true); }

  #advance(nowMs, dropPresses) {
    if (this.status !== 'running' || this.veilActive) return false;
    const over = (this.switchArmed && nowMs > this.countdownDeadlineMs) || nowMs > this.missionDeadlineMs;
    if (!over) {
      if (dropPresses && this.stage === 3 && this.switchArmed && this.#dropStalePresses(nowMs) > 0) {
        this.#bump();
        this.onRoomChanged?.(this.id);
        return true;
      }
      return false;
    }
    this.status = 'failed_timeout';
    this.switchArmed = false;
    this.finishedMs = nowMs;
    this.#say(nowMs, YUNSEUL.timeout);
    this.#bump();
    this.onRoomChanged?.(this.id);
    return true;
  }

  // ───── 1단계 비상 전력 복구
  submitBreakers(role, sequence, nowMs = Date.now()) {
    const g = this.#guard(role, nowMs); if (g) return g;
    if (this.stage !== 1) return { ok: false, error: 'wrong_stage' };
    if (!DUTY.breakers.has(role)) return { ok: false, error: 'not_your_panel' };
    if (this.breakersCleared) return { ok: false, error: 'already_cleared' };
    if (nowMs < this.lockUntilMs) return { ok: false, error: 'locked', lockUntilMs: this.lockUntilMs };
    if (!Array.isArray(sequence) || sequence.length !== 3 || new Set(sequence).size !== 3
      || !sequence.every((s) => SLOT_LABELS.includes(s))) return { ok: false, error: 'bad_sequence' };
    this.breakerAttempts++;
    const symbols = sequence.map((s) => this.breakers.find((b) => b.slot === s).symbol);
    const right = symbols.every((s, i) => s === this.#breakerAnswer[i]);
    if (!right) {
      this.lockUntilMs = nowMs + BREAKER_LOCK_MS;
      this.#layoutBreakers();
      this.#say(nowMs, '전력 차단기 순서가 맞지 않아 30초 동안 잠기고 배치가 바뀌었습니다.', 'system');
      this.#bump();
      return { ok: false, error: 'wrong_sequence', lockUntilMs: this.lockUntilMs };
    }
    this.breakersCleared = true;
    this.#say(nowMs, '차단기 세 개가 올라갔습니다. 산소실 확인 밸브를 열어 주세요.', 'system');
    this.#bump();
    return { ok: true, breakersCleared: true };
  }

  confirmOxygenValve(role, nowMs = Date.now()) {
    const g = this.#guard(role, nowMs); if (g) return g;
    if (this.stage !== 1) return { ok: false, error: 'wrong_stage' };
    if (!DUTY.valve.has(role)) return { ok: false, error: 'not_your_panel' };
    if (!this.breakersCleared) return { ok: false, error: 'breakers_not_cleared' };
    this.valveOpen = true;
    this.stage = 2;
    this.#say(nowMs, '비상 전력이 돌아왔습니다. 2단계 궤도 정렬을 시작합니다.', 'system');
    this.#bump();
    return { ok: true, stage: 2 };
  }

  // ───── 2단계 궤도 정렬(3축 도킹)
  adjustAxis(role, axis, delta, nowMs = Date.now()) {
    const g = this.#guard(role, nowMs); if (g) return g;
    if (this.stage !== 2) return { ok: false, error: 'wrong_stage' };
    if (!AXES.includes(axis)) return { ok: false, error: 'bad_axis' };
    if (!(THRUSTER_AXES[role] || []).includes(axis)) return { ok: false, error: 'not_your_panel' };
    const d = Number(delta);
    if (!Number.isFinite(d) || d === 0 || !Number.isInteger(d)) return { ok: false, error: 'bad_delta' };
    if (Math.abs(d) > this.#thrustLimit[axis]) {
      this.thrustWarning = { axis, atMs: nowMs };
      this.#say(nowMs, `${AXIS_LABEL[axis]} 추진력 한도를 넘었습니다. 조금씩 나눠 밀어 주세요.`, 'system');
      this.#bump();
      return { ok: false, error: 'thrust_limit', warning: true };
    }
    this.axes[axis] = Math.max(-60, Math.min(60, this.axes[axis] + d));
    this.thrustWarning = null;
    this.#bump();
    return { ok: true, axis, inRange: Math.abs(this.axes[axis]) <= AXIS_RANGE };
  }

  lockDocking(role, nowMs = Date.now()) {
    const g = this.#guard(role, nowMs); if (g) return g;
    if (this.stage !== 2) return { ok: false, error: 'wrong_stage' };
    if (!DUTY.dockLock.has(role)) return { ok: false, error: 'not_your_panel' };
    const off = AXES.filter((a) => Math.abs(this.axes[a]) > AXIS_RANGE);
    if (off.length) return { ok: false, error: 'axis_out_of_range', axes: off };
    this.dockingLocked = true;
    this.stage = 3;
    this.#say(nowMs, '3축 도킹이 잠겼습니다. 3단계 최종 귀환 승인으로 넘어갑니다.', 'system');
    this.#bump();
    return { ok: true, stage: 3 };
  }

  // ───── 3단계 최종 귀환 승인
  submitPasscode(role, code, nowMs = Date.now()) {
    const g = this.#guard(role, nowMs); if (g) return g;
    if (this.stage !== 3) return { ok: false, error: 'wrong_stage' };
    if (!DUTY.passcode.has(role)) return { ok: false, error: 'not_your_panel' };
    if (this.switchArmed) return { ok: false, error: 'already_armed' };
    if (typeof code !== 'string' || !/^\d{4}$/.test(code)) return { ok: false, error: 'bad_code' };
    this.passcodeAttempts++;
    if (code !== this.#passcode) {
      this.switchArmed = false;
      this.#say(nowMs, '귀환 암호가 맞지 않습니다. 조각을 다시 불러 맞춰 주세요.', 'system');
      this.#bump();
      return { ok: false, error: 'wrong_code', switchArmed: false };
    }
    this.switchArmed = true;
    this.countdownStartedMs = nowMs;
    this.countdownDeadlineMs = nowMs + COUNTDOWN_MS;
    this.syncPresses = {};
    this.#say(nowMs, '귀환 스위치가 켜졌습니다. 90초 안에 모두 함께 눌러 주세요.', 'system');
    this.#bump();
    return { ok: true, switchArmed: true, countdownDeadlineMs: this.countdownDeadlineMs };
  }

  // 2.0초 슬라이딩 창: 지금 시각보다 2초 넘게 앞선 동시 스위치 입력만 지운다
  #dropStalePresses(nowMs) {
    let dropped = 0;
    for (const [r, ts] of Object.entries(this.syncPresses)) {
      if (nowMs - ts > SYNC_WINDOW_MS) { delete this.syncPresses[r]; dropped++; }
    }
    return dropped;
  }

  pressSyncSwitch(role, nowMs = Date.now()) {
    const g = this.#guard(role, nowMs, { keepPresses: true }); if (g) return g;
    if (this.stage !== 3 || !this.switchArmed) return { ok: false, error: 'switch_not_armed' };
    // 이미 누른 사람이 다시 누르면 옛 입력을 버리고 지금 시각으로 바꾼다.
    // 그래야 1초에 혼자 먼저 누른 기록이 89초의 동시 입력 판정을 망치지 않는다.
    const repressed = this.syncPresses[role] !== undefined;
    this.syncPresses[role] = nowMs;
    const times = this.roles.map((r) => this.syncPresses[r]).filter((t) => t !== undefined);
    if (times.length < this.roles.length) {
      this.#dropStalePresses(nowMs);
      this.#bump();
      return { ok: true, result: 'waiting', pressed: Object.keys(this.syncPresses).length, ...(repressed ? { refreshed: true } : {}) };
    }
    const spread = Math.max(...times) - Math.min(...times);
    this.lastSyncSpreadMs = spread;
    this.syncAttempts++;
    if (spread <= SYNC_WINDOW_MS) {
      this.status = 'returned_success';
      this.switchArmed = false;
      this.finishedMs = nowMs;
      this.#say(nowMs, YUNSEUL.success);
      this.#bump();
      return { ok: true, result: 'returned_success', spreadMs: spread };
    }
    // 통째로 지우지 않고 2초가 지난 옛 입력만 버린다. 방금 누른 사람과 2초 안의 입력은 남아
    // 늦게 온 사람이 다시 누르게 하지 않고, 나머지가 2초 안에 맞춰 누르면 바로 성공한다.
    this.#dropStalePresses(nowMs);
    this.#say(nowMs, `누른 시각이 2.00초 초과 (${formatSpreadSec(spread)}초)로 벌어졌습니다. 2초 안에 다 같이 다시 눌러 주세요.`, 'system');
    this.#bump();
    return { ok: true, result: 'retry', spreadMs: spread };
  }

  // ───── 진행자
  emergencyStop(nowMs = Date.now()) {
    if (this.veilActive) return { ok: true, veilActive: true };
    this.tick(nowMs);
    this.veilActive = true;
    this.veilSinceMs = nowMs;
    // 멈추기 전 눌러 둔 동시 스위치 입력은 다시 열었을 때 남지 않게 지운다
    this.syncPresses = {};
    this.#bump();
    return { ok: true, veilActive: true };
  }

  resumeRoom(nowMs = Date.now()) {
    if (!this.veilActive) return { ok: true, veilActive: false };
    // 멈춘 동안은 손님 시간에서 빼 준다
    const paused = Math.max(0, nowMs - this.veilSinceMs);
    if (this.status === 'running') {
      this.missionDeadlineMs += paused;
      if (this.switchArmed) this.countdownDeadlineMs += paused;
      if (this.lockUntilMs > this.veilSinceMs) this.lockUntilMs += paused;
    }
    this.veilActive = false;
    this.veilSinceMs = 0;
    this.#bump();
    return { ok: true, veilActive: false, pausedMs: paused };
  }

  sendHint(stage, nowMs = Date.now()) {
    const s = Number(stage);
    if (!YUNSEUL.hints[s]) return { ok: false, error: 'bad_hint_stage' };
    this.hintsSent.push({ stage: s, atMs: nowMs });
    this.#say(nowMs, YUNSEUL.hints[s]);
    this.#bump();
    return { ok: true, stage: s };
  }

  enablePaperFallback(nowMs = Date.now()) {
    this.paperFallback = true;
    this.#say(nowMs, FALLBACK_NOTICE, 'system');
    this.#bump();
    return { ok: true, paperFallback: true };
  }

  // REST와 WS가 함께 쓰는 한 입구. actor는 역할 이름 또는 'host'
  apply(actor, action = {}, nowMs = Date.now()) {
    const type = action.type;
    if (actor === 'host') {
      switch (type) {
        case 'emergency_stop': return this.emergencyStop(nowMs);
        case 'resume_room': return this.resumeRoom(nowMs);
        case 'send_hint': return this.sendHint(action.stage, nowMs);
        case 'enable_paper_fallback': return this.enablePaperFallback(nowMs);
        default: return { ok: false, error: 'unknown_action' };
      }
    }
    switch (type) {
      case 'submit_breakers': return this.submitBreakers(actor, action.sequence, nowMs);
      case 'confirm_oxygen_valve': return this.confirmOxygenValve(actor, nowMs);
      case 'adjust_axis': return this.adjustAxis(actor, action.axis, action.delta, nowMs);
      case 'lock_docking': return this.lockDocking(actor, nowMs);
      case 'submit_passcode': return this.submitPasscode(actor, action.code, nowMs);
      case 'press_sync_switch': return this.pressSyncSwitch(actor, nowMs);
      default: return { ok: false, error: 'unknown_action' };
    }
  }

  #common(nowMs) {
    return {
      roomId: this.id,
      teamSize: this.teamSize,
      roles: this.roles.map((r) => ({ role: r, label: ROLE_INFO[r].label })),
      stage: this.stage,
      status: this.status,
      veilActive: this.veilActive,
      paperFallback: this.paperFallback,
      serverNowMs: nowMs,
      missionDeadlineMs: this.missionDeadlineMs,
      missionMs: MISSION_MS,
      version: this.version,
      log: this.log.slice(-30),
      notices: { passcode: PASSCODE_NOTICE, fallback: FALLBACK_NOTICE },
      sync: {
        switchArmed: this.switchArmed,
        countdownDeadlineMs: this.switchArmed ? this.countdownDeadlineMs : 0,
        pressedCount: Object.keys(this.syncPresses).length,
        needed: this.roles.length,
        lastSpreadMs: this.lastSyncSpreadMs,
      },
    };
  }

  // 손님 한 사람 화면: 자기 구역 정보와 자기 암호 조각만
  getPlayerView(role, nowMs = Date.now()) {
    if (!this.hasRole(role)) throw new RangeError(`이 방에 없는 역할입니다: ${role}`);
    this.tick(nowMs);
    const info = ROLE_INFO[role];
    const view = {
      ...this.#common(nowMs),
      viewer: 'player',
      role,
      roleLabel: info.label,
      zones: info.zones.slice(),
      fragments: info.slots.map((slot) => ({ slot, digit: this.#passcode[slot - 1] })),
      can: {
        breakers: DUTY.breakers.has(role),
        valve: DUTY.valve.has(role),
        dockLock: DUTY.dockLock.has(role),
        passcode: DUTY.passcode.has(role),
        thrusters: (THRUSTER_AXES[role] || []).slice(),
      },
      clues: [],
      stage1: { breakersCleared: this.breakersCleared, valveOpen: this.valveOpen },
      stage2: { dockingLocked: this.dockingLocked },
      stage3: { pressedByMe: this.syncPresses[role] !== undefined },
    };
    // 1단계 경고 로그: 순서 첫째·둘째는 산소 쪽, 셋째는 통신 쪽에만
    const orderTo = (i) => (i < 2 ? DUTY.valve : DUTY.passcode);
    this.#breakerAnswer.forEach((sym, i) => {
      if (orderTo(i).has(role)) {
        view.clues.push({
          kind: 'breaker_order', order: i + 1, symbol: sym,
          text: `경고 ${i + 1}: ${ORDER_WORDS[i]}로 올릴 차단기는 ${sym} ${SYMBOL_NAMES[sym]} 기호입니다.`,
        });
      }
    });
    if (view.can.breakers) {
      view.stage1.breakers = this.breakers.map((b) => ({ ...b }));
      view.stage1.lockUntilMs = this.lockUntilMs > nowMs ? this.lockUntilMs : 0;
      view.stage1.attempts = this.breakerAttempts;
    }
    if (view.can.thrusters.length) {
      view.stage2.thrustLimits = Object.fromEntries(view.can.thrusters.map((a) => [a, this.#thrustLimit[a]]));
      view.stage2.thrustWarning = this.thrustWarning && view.can.thrusters.includes(this.thrustWarning.axis) ? this.thrustWarning : null;
    }
    if (info.zones.includes('orbit')) {
      // 궤도실 창밖 기준선: 지금 세 축이 얼마나 어긋났는지 보이는 곳은 여기뿐
      view.stage2.axes = { ...this.axes };
      view.stage2.range = AXIS_RANGE;
    }
    return view;
  }

  // 진행자 태블릿: 진행 상황만(정답과 단서 원문은 싣지 않는다)
  getHostView(nowMs = Date.now()) {
    this.tick(nowMs);
    return {
      ...this.#common(nowMs),
      viewer: 'host',
      hintsSent: this.hintsSent.slice(),
      progress: {
        breakerAttempts: this.breakerAttempts,
        lockUntilMs: this.lockUntilMs > nowMs ? this.lockUntilMs : 0,
        breakersCleared: this.breakersCleared,
        valveOpen: this.valveOpen,
        axesInRange: Object.fromEntries(AXES.map((a) => [a, Math.abs(this.axes[a]) <= AXIS_RANGE])),
        dockingLocked: this.dockingLocked,
        passcodeAttempts: this.passcodeAttempts,
        syncAttempts: this.syncAttempts,
        pressedRoles: Object.keys(this.syncPresses),
      },
    };
  }

  summary(nowMs = Date.now()) {
    this.tick(nowMs);
    return { id: this.id, teamSize: this.teamSize, roles: this.roles.slice(), stage: this.stage, status: this.status, veilActive: this.veilActive, createdMs: this.createdMs };
  }
}

export function createRoom(opts) { return new OrbitRoom(opts); }
