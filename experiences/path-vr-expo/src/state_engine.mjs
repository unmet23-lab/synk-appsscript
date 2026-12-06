// Pure deterministic state engine for SYNK PATH Photorealistic 360 VR Expo Experience.
// Zero DOM/Three.js dependencies so Node unit tests verify every step cleanly.

export function createExpoEngine(scenario) {
  const cloneRooms = () => scenario.rooms.map((r) => ({ ...r }));

  const state = {
    phase: 'title', // title | orientation | guest | summary
    orientationIndex: 0,
    guestIndex: 0,
    stepIndex: 0,
    lighting: 'day',
    clock: '09:00',
    langMode: 'en', // en | ko | hint
    rooms: cloneRooms(),
    assignedRoom: null,
    bellRings: 0,
    roomMistakes: 0,
    radioCalled: false,
    choiceOutcomes: [],
    lastChoiceOutcome: 'best',
    guestResolved: false,
    feedbackToast: '',
    feedbackKind: 'info', // info | good | warn
    activeExpression: 'welcome',
    activeSpeaker: 'eunjeong',
    activeModal: null // null | passport | pms | choice | radio | help
  };

  function getRoom(no) {
    return state.rooms.find((r) => r.no === String(no)) || null;
  }

  function currentOrientation() {
    if (state.phase !== 'orientation') return null;
    return scenario.orientation[state.orientationIndex] || null;
  }

  function currentGuest() {
    if (state.phase !== 'guest') return null;
    return scenario.guests[state.guestIndex] || null;
  }

  function currentStep() {
    const g = currentGuest();
    if (!g || state.guestResolved) return null;
    return g.steps[state.stepIndex] || null;
  }

  function currentTargetProp() {
    if (state.phase === 'orientation') {
      return currentOrientation()?.targetProp || null;
    }
    if (state.phase === 'guest' && !state.guestResolved) {
      return currentStep()?.prop || null;
    }
    return null;
  }

  function currentBeaconText() {
    if (state.phase === 'orientation') {
      return currentOrientation()?.beaconText || '';
    }
    if (state.phase === 'guest' && !state.guestResolved) {
      return currentStep()?.beacon || '';
    }
    return '';
  }

  function currentGuideText() {
    if (state.phase === 'title') {
      return '5성급 서울 호텔 프런트 현장을 360도 실사 VR로 체험해 보세요.';
    }
    if (state.phase === 'orientation') {
      return currentOrientation()?.hint || '';
    }
    if (state.phase === 'guest') {
      if (state.guestResolved) {
        return state.guestIndex < scenario.guests.length - 1
          ? '아래 버튼을 눌러 다음 손님을 맞이하세요.'
          : '모든 현장 응대를 마쳤습니다. 아래 버튼을 눌러 직무 체험 리포트를 확인하세요.';
      }
      return currentStep()?.guide || '';
    }
    return '박람회 체험을 모두 완주하셨습니다.';
  }

  function startExperience({ skipOrientation = false } = {}) {
    state.rooms = cloneRooms();
    state.orientationIndex = 0;
    state.guestIndex = 0;
    state.stepIndex = 0;
    state.assignedRoom = null;
    state.roomMistakes = 0;
    state.radioCalled = false;
    state.choiceOutcomes = [];
    state.lastChoiceOutcome = 'best';
    state.guestResolved = false;
    state.activeModal = null;
    state.feedbackToast = '';
    if (skipOrientation) {
      beginGuest(0);
    } else {
      state.phase = 'orientation';
      state.lighting = 'day';
      state.clock = '09:00';
      state.activeSpeaker = 'eunjeong';
      state.activeExpression = 'welcome';
    }
    return snapshot();
  }

  function beginGuest(index) {
    const g = scenario.guests[index];
    if (!g) {
      state.phase = 'summary';
      state.activeSpeaker = 'eunjeong';
      state.activeExpression = 'coach';
      state.activeModal = null;
      return snapshot();
    }
    state.phase = 'guest';
    state.guestIndex = index;
    state.stepIndex = 0;
    state.assignedRoom = null;
    state.lastChoiceOutcome = 'best';
    state.guestResolved = false;
    state.activeModal = null;
    state.lighting = g.lighting || 'day';
    state.clock = g.clock || '09:15';
    state.langMode = g.greeting?.en ? 'en' : 'ko';
    state.activeSpeaker = g.castId;
    state.activeExpression = g.castId === 'taejun' ? 'upset' : 'neutral';
    state.feedbackToast = '';
    // Flip 701 from OC -> OOO when night AC complaint guest arrives (story consistency!)
    if (g.onEnterRoomFlip) {
      const target = getRoom(g.onEnterRoomFlip.no);
      if (target) {
        target.status = g.onEnterRoomFlip.status;
        target.note = g.onEnterRoomFlip.note;
      }
    }
    return snapshot();
  }

  function ringBell() {
    state.bellRings += 1;
    if (state.phase === 'orientation' && currentOrientation()?.id === 'bell_test') {
      state.orientationIndex = 1;
      state.activeExpression = 'coach';
      state.feedbackToast = '딩~! 좋습니다. 이제 프런트 핵심 3단계를 확인해 보세요.';
      state.feedbackKind = 'good';
      return { advanced: true, snapshot: snapshot() };
    }
    state.feedbackToast = '딩~! 경쾌한 황동 벨 소리가 로비에 울려 퍼집니다.';
    state.feedbackKind = 'info';
    return { advanced: false, snapshot: snapshot() };
  }

  function finishOrientation() {
    if (state.phase !== 'orientation') return snapshot();
    return beginGuest(0);
  }

  function setLangMode(mode) {
    if (['en', 'ko', 'hint'].includes(mode)) {
      state.langMode = mode;
    }
    return snapshot();
  }

  function clickProp(propId) {
    if (propId === 'bell') {
      return ringBell();
    }
    if (state.phase !== 'guest' || state.guestResolved) {
      return { action: 'noop', snapshot: snapshot() };
    }
    const step = currentStep();
    if (!step) return { action: 'noop', snapshot: snapshot() };

    if (step.type === 'choice') {
      state.activeModal = 'choice';
      return { action: 'open_choice', snapshot: snapshot() };
    }

    if (propId !== step.prop) {
      state.feedbackToast = `지금 차례는 [${step.beacon}]입니다. 반짝이는 카운터 장비를 눌러 주세요.`;
      state.feedbackKind = 'info';
      return { action: 'guide_redirect', expected: step.prop, snapshot: snapshot() };
    }

    if (step.type === 'passport') {
      state.activeModal = 'passport';
      return { action: 'open_passport', snapshot: snapshot() };
    }
    if (step.type === 'pms') {
      state.activeModal = 'pms';
      return { action: 'open_pms', snapshot: snapshot() };
    }
    if (step.type === 'radio') {
      state.activeModal = 'radio';
      return { action: 'open_radio', snapshot: snapshot() };
    }
    if (step.type === 'encoder') {
      return encodeKeyCard();
    }
    return { action: 'noop', snapshot: snapshot() };
  }

  function confirmPassport() {
    const step = currentStep();
    if (!step || step.type !== 'passport') return snapshot();
    state.activeModal = null;
    state.stepIndex += 1;
    state.feedbackToast = '여권과 예약 요청 사항을 확인했습니다. 이제 객실 모니터(PMS)를 열어 주세요.';
    state.feedbackKind = 'good';
    return snapshot();
  }

  function callHousekeepingRadio() {
    const step = currentStep();
    if (!step || step.type !== 'radio') return snapshot();
    state.radioCalled = true;
    const room1004 = getRoom('1004');
    if (room1004) {
      room1004.status = 'VC';
      room1004.note = '하우스키핑 긴급 정비 완료, 냉방 21도 가동 중';
    }
    state.activeModal = null;
    state.stepIndex += 1;
    state.feedbackToast = '무전 응답: "1004호 이그제큐티브 킹 긴급 정비 완료했습니다! 바로 배정 가능합니다."';
    state.feedbackKind = 'good';
    return snapshot();
  }

  function selectRoom(roomNo) {
    const g = currentGuest();
    const step = currentStep();
    if (!g || !step || step.type !== 'pms') {
      return { ok: false, reason: '지금은 객실을 선택하는 단계가 아닙니다.', snapshot: snapshot() };
    }
    const room = getRoom(roomNo);
    if (!room) {
      return { ok: false, reason: '존재하지 않는 객실입니다.', snapshot: snapshot() };
    }
    if (room.no !== String(step.targetRoom)) {
      state.roomMistakes += 1;
      const meta = scenario.roomStatusMeta[room.status];
      const why = meta && !meta.assignable
        ? `${room.no}호는 [${meta.label}] 상태입니다. ${meta.reason}`
        : g.coachWrongVcRoom;
      state.feedbackToast = why;
      state.feedbackKind = 'warn';
      return { ok: false, reason: why, snapshot: snapshot() };
    }

    state.assignedRoom = room.no;
    state.activeModal = null;
    state.stepIndex += 1;

    const nextStep = currentStep();
    if (nextStep && nextStep.type === 'choice') {
      state.activeModal = 'choice';
      state.feedbackToast = `${room.no}호(${room.type})를 확인했습니다. 이제 고객 응대 멘트를 선택해 주세요.`;
      state.feedbackKind = 'good';
    } else {
      state.feedbackToast = `${room.no}호(${room.type}) 배정 완료! 이제 키카드 인코더를 눌러 객실 키카드를 발급하세요.`;
      state.feedbackKind = 'good';
    }
    return { ok: true, room, snapshot: snapshot() };
  }

  function pickChoice(optionId) {
    const g = currentGuest();
    const step = currentStep();
    if (!g || !step || step.type !== 'choice') {
      return { ok: false, snapshot: snapshot() };
    }
    const opt = step.options.find((o) => o.id === optionId);
    if (!opt) return { ok: false, snapshot: snapshot() };

    state.lastChoiceOutcome = opt.outcome;
    state.choiceOutcomes.push({
      guestId: g.id,
      optionId: opt.id,
      outcome: opt.outcome,
      label: opt.label
    });
    state.activeModal = null;

    // If VIP guest was told to wait for 604 instead of 902 upgrade, resolve immediately without issuing 902 gold key!
    if (opt.revertsToWait) {
      state.assignedRoom = null;
      state.guestResolved = true;
      const fw = g.farewellAlt || g.farewell;
      state.activeExpression = fw.expression || 'neutral';
      state.feedbackToast = `604호 대기 안내 완료. ${fw.managerNote}`;
      state.feedbackKind = 'info';
      return { ok: true, option: opt, snapshot: snapshot() };
    }

    state.stepIndex += 1;
    state.feedbackToast = opt.feedback;
    state.feedbackKind = opt.outcome === 'best' ? 'good' : 'info';
    return { ok: true, option: opt, snapshot: snapshot() };
  }

  function encodeKeyCard() {
    const g = currentGuest();
    const step = currentStep();
    if (!g || !step || step.type !== 'encoder') {
      return { action: 'noop', snapshot: snapshot() };
    }
    const room = getRoom(state.assignedRoom);
    const castName = (scenario.cast[g.castId]?.name || '').split(' ')[0];
    if (room) {
      room.status = 'OC';
      room.note = `${castName} 고객 입실 완료`;
    }
    state.guestResolved = true;
    state.activeModal = null;
    const fw = state.lastChoiceOutcome !== 'best' && g.farewellAlt ? g.farewellAlt : g.farewell;
    state.activeExpression = fw.expression || 'happy';
    state.feedbackToast = `${state.assignedRoom}호 객실 키카드 전달 완료! ${fw.managerNote}`;
    state.feedbackKind = state.lastChoiceOutcome === 'best' ? 'good' : 'info';
    return { action: 'encoded', roomNo: state.assignedRoom, snapshot: snapshot() };
  }

  function nextGuest() {
    if (state.phase !== 'guest' || !state.guestResolved) return snapshot();
    return beginGuest(state.guestIndex + 1);
  }

  function closeModal() {
    state.activeModal = null;
    return snapshot();
  }

  function openHelp() {
    state.activeModal = state.activeModal === 'help' ? null : 'help';
    return snapshot();
  }

  function getActiveDialogue() {
    if (state.phase === 'orientation') {
      const o = currentOrientation();
      return {
        speakerName: scenario.cast.eunjeong.name,
        speakerRole: scenario.cast.eunjeong.role,
        text: o ? o.line : '',
        bilingual: false
      };
    }
    if (state.phase === 'guest') {
      const g = currentGuest();
      const c = scenario.cast[g.castId];
      const fw = state.lastChoiceOutcome !== 'best' && g.farewellAlt ? g.farewellAlt : g.farewell;
      const src = state.guestResolved ? fw : g.greeting;
      const bilingual = Boolean(src.en);
      let text = src.ko || '';
      if (bilingual) {
        if (state.langMode === 'en') text = src.en;
        else if (state.langMode === 'hint') text = src.hint || src.ko;
        else text = src.ko;
      }
      return {
        speakerName: c.name,
        speakerRole: c.role,
        text,
        bilingual
      };
    }
    return {
      speakerName: scenario.cast.eunjeong.name,
      speakerRole: scenario.cast.eunjeong.role,
      text: '사흘 분량의 핵심 호텔 실무를 압축 체험으로 훌륭히 마치셨습니다.',
      bilingual: false
    };
  }

  function getSummaryReport() {
    const bestChoices = state.choiceOutcomes.filter((c) => c.outcome === 'best').length;
    const style =
      state.roomMistakes === 0 && bestChoices === 2
        ? '침착한 5성급 컨시어지형'
        : state.roomMistakes <= 2 && bestChoices >= 1
          ? '현장 적응 빠른 실무형'
          : '꼼꼼히 확인하며 배우는 성장형';
    return {
      guestsServed: scenario.guests.length,
      roomMistakes: state.roomMistakes,
      mistakes: state.roomMistakes,
      bestChoices,
      totalChoices: state.choiceOutcomes.length,
      bellRings: state.bellRings,
      style,
      skillsPracticed: [
        '객실 상태 코드 판독 (VC, VD, OC, OOO)',
        '글로벌 VIP 영문 응대 및 스위트 업그레이드 판단',
        '야간 설비 컴플레인 하우스키핑 무전 협업과 위기 복구'
      ]
    };
  }

  function snapshot() {
    return {
      phase: state.phase,
      orientationIndex: state.orientationIndex,
      guestIndex: state.guestIndex,
      stepIndex: state.stepIndex,
      lighting: state.lighting,
      clock: state.clock,
      langMode: state.langMode,
      rooms: state.rooms.map((r) => ({ ...r })),
      assignedRoom: state.assignedRoom,
      bellRings: state.bellRings,
      roomMistakes: state.roomMistakes,
      mistakes: state.roomMistakes,
      radioCalled: state.radioCalled,
      guestResolved: state.guestResolved,
      lastChoiceOutcome: state.lastChoiceOutcome,
      activeSpeaker: state.activeSpeaker,
      activeExpression: state.activeExpression,
      activeModal: state.activeModal,
      targetProp: currentTargetProp(),
      beaconText: currentBeaconText(),
      guideText: currentGuideText(),
      dialogue: getActiveDialogue(),
      guest: currentGuest(),
      orientation: currentOrientation(),
      step: currentStep(),
      feedbackToast: state.feedbackToast,
      feedbackKind: state.feedbackKind,
      summary: state.phase === 'summary' ? getSummaryReport() : null
    };
  }

  return {
    snapshot,
    startExperience,
    ringBell,
    finishOrientation,
    setLangMode,
    clickProp,
    confirmPassport,
    callHousekeepingRadio,
    selectRoom,
    pickChoice,
    encodeKeyCard,
    nextGuest,
    closeModal,
    openHelp
  };
}
