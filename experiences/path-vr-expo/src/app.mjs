import { createExpoEngine } from './state_engine.mjs';
import { createVrLobbyScene } from './vr_scene.mjs';
import { createVrSfx } from './sfx_vr.mjs';

const PROP_NAMES = {
  passport: '여권 트레이',
  pms: '객실 모니터(PMS)',
  radio: '하우스키핑 무전기',
  encoder: '키카드 인코더',
  bell: '황동 벨'
};

async function boot() {
  const res = await fetch('data/expo_scenario.json');
  if (!res.ok) throw new Error(`시나리오를 불러오지 못했습니다: ${res.status}`);
  const scenario = await res.json();

  const engine = createExpoEngine(scenario);
  const sfx = createVrSfx();

  // DOM references
  const canvas = document.getElementById('vr-canvas');
  const titleOverlay = document.getElementById('title-overlay');
  const btnStart = document.getElementById('btn-start-vr-kiosk');
  const btnEnterXrTitle = document.getElementById('btn-enter-xr-title');
  const btnEnterXrHud = document.getElementById('btn-enter-xr-hud');
  const xrStatusTitle = document.getElementById('xr-status-title');

  const hudTop = document.getElementById('hud-top');
  const hudBottom = document.getElementById('hud-bottom');
  const hudClock = document.getElementById('hud-clock');
  const hudTag = document.getElementById('hud-tag');
  const hudStepText = document.getElementById('hud-step-text');
  const btnHelp = document.getElementById('btn-help');
  const btnSound = document.getElementById('btn-sound');

  const toastEl = document.getElementById('toast');
  const hoverPill = document.getElementById('hover-pill');

  const speakerThumb = document.getElementById('speaker-thumb');
  const speakerName = document.getElementById('speaker-name');
  const speakerRole = document.getElementById('speaker-role');
  const langTabs = document.getElementById('lang-tabs');
  const dialogueText = document.getElementById('dialogue-text');
  const btnPrimaryCta = document.getElementById('btn-primary-cta');
  const btnSkipOrient = document.getElementById('btn-skip-orient');

  const modalBackdrop = document.getElementById('modal-backdrop');
  const modalKicker = document.getElementById('modal-kicker');
  const modalTitle = document.getElementById('modal-title');
  const modalBody = document.getElementById('modal-body');
  const btnModalClose = document.getElementById('btn-modal-close');

  const toolChips = Array.from(document.querySelectorAll('.tool-chip'));
  const langBtns = Array.from(document.querySelectorAll('.lang-btn'));

  let toastTimer = null;
  let lastSpeakerKey = '';
  let lastModalError = '';
  let lastModalKind = null;
  let focusBeforeModal = null;

  function showToast(msg, kind = 'info') {
    if (!msg) return;
    toastEl.textContent = msg;
    toastEl.className = `toast ${kind}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.add('hidden');
    }, 4200);
  }

  function setBackgroundInert(isOpen) {
    for (const el of [hudTop, hudBottom, titleOverlay]) {
      if ('inert' in el) el.inert = isOpen;
    }
  }

  function handleVrBoardAction(action) {
    if (!action) return;
    if (action.type === 'start') {
      btnStart.click();
    } else if (action.type === 'prop') {
      handlePropClick(action.propId);
    } else if (action.type === 'finish_orient') {
      sfx.playTap();
      scene.resetView();
      scene.hideKeycard();
      render(engine.finishOrientation());
    } else if (action.type === 'confirm_passport') {
      sfx.playTap();
      const next = engine.confirmPassport();
      showToast(next.feedbackToast, next.feedbackKind);
      render(next);
    } else if (action.type === 'select_room') {
      const r = engine.selectRoom(action.roomNo);
      if (!r.ok) {
        sfx.playWarn();
        lastModalError = r.reason;
        showToast(r.reason, 'warn');
      } else {
        sfx.playSuccess();
        lastModalError = '';
        showToast(r.snapshot.feedbackToast, r.snapshot.feedbackKind);
      }
      render(r.snapshot);
    } else if (action.type === 'call_radio') {
      sfx.playRadio();
      const next = engine.callHousekeepingRadio();
      showToast(next.feedbackToast, next.feedbackKind);
      render(next);
    } else if (action.type === 'pick_choice') {
      const r = engine.pickChoice(action.optionId);
      if (r.ok) {
        sfx.playTap();
        showToast(r.snapshot.feedbackToast, r.snapshot.feedbackKind);
        render(r.snapshot);
      }
    } else if (action.type === 'next_guest') {
      sfx.playTap();
      scene.resetView();
      scene.hideKeycard();
      const next = engine.nextGuest();
      if (next.phase === 'summary') sfx.playSuccess();
      render(next);
    } else if (action.type === 'lang') {
      sfx.playTap();
      render(engine.setLangMode(action.mode));
    } else if (action.type === 'replay') {
      sfx.playTap();
      lastModalError = '';
      scene.resetView();
      scene.hideKeycard();
      render(engine.startExperience({ skipOrientation: false }));
    }
  }

  const scene = createVrLobbyScene({
    canvas,
    scenario,
    onPropClick: (propId) => handlePropClick(propId),
    onHoverProp: (propId) => {
      const snap = engine.snapshot();
      if (snap.phase === 'title' || !propId) {
        hoverPill.classList.add('hidden');
        return;
      }
      hoverPill.textContent = PROP_NAMES[propId] || propId;
      hoverPill.classList.remove('hidden');
    },
    onXrState: (status, msg) => {
      xrStatusTitle.textContent = msg;
      // Show clear toast feedback when trying to enter VR during active play or without headset (CA4)
      if (status !== 'ready' && engine.snapshot().phase !== 'title') {
        showToast(msg, status === 'active' ? 'good' : 'info');
      }
    },
    onVrBoardAction: handleVrBoardAction
  });

  // Title background preview shows Manager Eunjeong warmly waiting in sunlit lobby
  scene.setLighting('day');
  scene.setCharacter('eunjeong', 'welcome', { walkIn: false });
  scene.setPassportOnTray(false);

  function render(snap) {
    const isTitle = snap.phase === 'title';
    titleOverlay.classList.toggle('hidden', !isTitle);
    hudTop.classList.toggle('hidden', isTitle);
    hudBottom.classList.toggle('hidden', isTitle || snap.phase === 'summary');

    scene.setLighting(snap.lighting);
    scene.drawPmsScreen(snap.rooms, snap.clock, snap.assignedRoom);
    scene.syncVrBoard(snap, lastModalError);

    if (!isTitle) {
      const actorKey = `${snap.activeSpeaker}:${snap.phase}:${snap.guestIndex}`;
      const walkIn = actorKey !== lastSpeakerKey && snap.phase === 'guest';
      lastSpeakerKey = actorKey;
      scene.setCharacter(snap.activeSpeaker, snap.activeExpression, { walkIn });
      scene.setPassportOnTray(snap.phase === 'guest');
      scene.setTargetProp(snap.targetProp, snap.beaconText);
    } else {
      scene.setTargetProp(null, '');
    }

    // Top HUD
    hudClock.textContent = snap.clock;
    if (snap.phase === 'orientation') {
      hudTag.textContent = snap.orientation?.title || '오리엔테이션';
    } else if (snap.phase === 'guest') {
      hudTag.textContent = snap.guest?.tag || '';
    } else if (snap.phase === 'summary') {
      hudTag.textContent = '체험 완료 리포트';
    }
    hudStepText.textContent = snap.beaconText || snap.guideText;

    // Speaker & Dialogue Strip
    const castInfo = scenario.cast[snap.activeSpeaker] || scenario.cast.eunjeong;
    const thumbUrl = castInfo.portraits[snap.activeExpression] || Object.values(castInfo.portraits)[0];
    speakerThumb.src = thumbUrl;
    speakerName.textContent = snap.dialogue.speakerName;
    speakerRole.textContent = snap.dialogue.speakerRole;
    dialogueText.textContent = snap.dialogue.text;
    dialogueText.lang = snap.dialogue.bilingual && snap.langMode === 'en' ? 'en' : 'ko';

    langTabs.classList.toggle('hidden', !snap.dialogue.bilingual);
    for (const b of langBtns) {
      const active = b.dataset.lang === snap.langMode;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    // Contextual primary CTA button on dialogue strip
    btnPrimaryCta.classList.add('hidden');
    btnSkipOrient.classList.add('hidden');

    if (snap.phase === 'orientation') {
      btnSkipOrient.classList.remove('hidden');
      if (snap.orientation?.id === 'tool_tour') {
        btnPrimaryCta.textContent = '이해했어요, 첫 손님 맞기';
        btnPrimaryCta.classList.remove('hidden');
        btnPrimaryCta.onclick = () => {
          sfx.playTap();
          scene.resetView();
          scene.hideKeycard();
          const next = engine.finishOrientation();
          showToast('첫 번째 손님이 호텔 정문에서 걸어옵니다.', 'info');
          render(next);
        };
      }
    } else if (snap.phase === 'guest' && snap.guestResolved) {
      const isLast = snap.guestIndex >= scenario.guests.length - 1;
      btnPrimaryCta.textContent = isLast ? '직무 체험 리포트 보기' : '다음 손님 맞이하기';
      btnPrimaryCta.classList.remove('hidden');
      btnPrimaryCta.onclick = () => {
        sfx.playTap();
        scene.resetView();
        scene.hideKeycard();
        const next = engine.nextGuest();
        if (next.phase === 'summary') {
          sfx.playSuccess();
        }
        render(next);
      };
    } else if (snap.phase === 'guest' && snap.step?.type === 'choice') {
      btnPrimaryCta.textContent = '고객 응대 멘트 선택하기';
      btnPrimaryCta.classList.remove('hidden');
      btnPrimaryCta.onclick = () => {
        sfx.playTap();
        render(engine.clickProp('choice').snapshot);
      };
    }

    // Highlight active quick-tool chip
    for (const chip of toolChips) {
      chip.classList.toggle('active-target', chip.dataset.prop === snap.targetProp);
    }

    // Render inspection modal or summary report with proper accessible focus & inert trapping (CA15)
    const nextModalKind = snap.phase === 'summary' ? 'summary' : snap.activeModal;
    const openingFresh = nextModalKind && nextModalKind !== lastModalKind;
    const closingNow = !nextModalKind && lastModalKind;
    if (openingFresh) {
      focusBeforeModal = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }

    if (snap.phase === 'summary') {
      setBackgroundInert(true);
      renderSummaryModal(snap);
    } else if (snap.activeModal) {
      setBackgroundInert(true);
      renderModal(snap);
    } else {
      modalBackdrop.classList.add('hidden');
      setBackgroundInert(false);
    }

    if (openingFresh) {
      const firstFocusable = modalBody.querySelector('button, [href], [tabindex]:not([tabindex="-1"])') || btnModalClose;
      firstFocusable?.focus?.();
    } else if (closingNow && focusBeforeModal && focusBeforeModal.isConnected) {
      focusBeforeModal.focus();
      focusBeforeModal = null;
    }
    lastModalKind = nextModalKind;
  }

  function renderModal(snap) {
    modalBackdrop.classList.remove('hidden');
    btnModalClose.classList.remove('hidden');
    modalBody.innerHTML = '';

    if (snap.activeModal === 'passport' && snap.guest) {
      const pp = snap.guest.passport;
      modalKicker.textContent = 'PASSPORT & RESERVATION FOLIO';
      modalTitle.textContent = '고객 여권 및 예약 내역';
      modalBody.innerHTML = `
        <div class="passport-grid">
          <div class="doc-field"><div class="doc-label">성명</div><div class="doc-val">${pp.holder}</div></div>
          <div class="doc-field"><div class="doc-label">여권 / 투숙 번호</div><div class="doc-val">${pp.docNo}</div></div>
          <div class="doc-field"><div class="doc-label">소속 / 국적</div><div class="doc-val">${pp.nationality}</div></div>
          <div class="doc-field"><div class="doc-label">고객 멤버십</div><div class="doc-val gold">${pp.vipTier}</div></div>
          <div class="doc-field full"><div class="doc-label">예약 객실</div><div class="doc-val">${pp.reservation}</div></div>
          <div class="doc-field full"><div class="doc-label">현장 요청 사항</div><div class="doc-val gold">${pp.request}</div></div>
        </div>
        <div class="modal-footer">
          <button id="btn-confirm-passport" class="btn btn-gold" type="button">여권 확인 완료</button>
        </div>
      `;
      document.getElementById('btn-confirm-passport').onclick = () => {
        sfx.playTap();
        const next = engine.confirmPassport();
        showToast(next.feedbackToast, next.feedbackKind);
        render(next);
      };
      return;
    }

    if (snap.activeModal === 'pms') {
      modalKicker.textContent = 'SYNK PMS  |  LIVE ROOM INVENTORY';
      modalTitle.textContent = '객실 모니터(PMS) | 배정할 객실 선택';
      const errHtml = lastModalError
        ? `<div class="modal-coach-err" role="alert"><strong>박은정 지배인 안내:</strong> ${lastModalError}</div>`
        : '';
      const cardsHtml = snap.rooms.map((r) => `
        <button type="button" class="room-card st-${r.status}" data-room="${r.no}">
          <div class="room-top">
            <span class="room-no">${r.no}호</span>
            <span class="room-badge badge-${r.status}">${r.status}</span>
          </div>
          <div class="room-type">${r.type}</div>
          <div class="room-view">${r.view}</div>
          <div class="room-note">${r.note}</div>
        </button>
      `).join('');

      modalBody.innerHTML = `
        <div class="pms-legend">
          <span class="legend-pill"><span class="dot dot-vc"></span>VC 빈방 청소 완료 (배정 가능)</span>
          <span class="legend-pill"><span class="dot dot-vd"></span>VD 빈방 청소 중</span>
          <span class="legend-pill"><span class="dot dot-oc"></span>OC 투숙 중</span>
          <span class="legend-pill"><span class="dot dot-ooo"></span>OOO 수리 중</span>
        </div>
        ${errHtml}
        <div class="pms-grid">${cardsHtml}</div>
      `;
      for (const btn of modalBody.querySelectorAll('.room-card')) {
        btn.onclick = () => {
          const pickedNo = btn.dataset.room;
          const res = engine.selectRoom(pickedNo);
          if (!res.ok) {
            sfx.playWarn();
            lastModalError = res.reason;
            showToast(res.reason, 'warn');
            render(res.snapshot);
            // Keep keyboard focus cleanly on the same room card after re-render (CA15)
            modalBody.querySelector(`[data-room="${pickedNo}"]`)?.focus?.();
          } else {
            sfx.playSuccess();
            lastModalError = '';
            showToast(res.snapshot.feedbackToast, res.snapshot.feedbackKind);
            render(res.snapshot);
          }
        };
      }
      return;
    }

    if (snap.activeModal === 'radio') {
      modalKicker.textContent = 'HOUSEKEEPING & ENGINEERING CHANNEL';
      modalTitle.textContent = '하우스키핑 무전기 호출';
      modalBody.innerHTML = `
        <div class="doc-field full" style="margin-bottom:14px;">
          <div class="doc-label">현재 현장 상황</div>
          <div class="doc-val">701호 냉난방기 고장 컴플레인 발생. 10층 1004호 이그제큐티브 킹(VD)의 긴급 정비 완료 확인이 필요합니다.</div>
        </div>
        <div class="modal-footer">
          <button id="btn-call-radio" class="btn btn-gold" type="button">무전 송신: "1004호 긴급 정비 완료 확인 부탁합니다"</button>
        </div>
      `;
      document.getElementById('btn-call-radio').onclick = () => {
        sfx.playRadio();
        const next = engine.callHousekeepingRadio();
        showToast(next.feedbackToast, next.feedbackKind);
        render(next);
      };
      return;
    }

    if (snap.activeModal === 'choice' && snap.step?.type === 'choice') {
      modalKicker.textContent = 'CONCIERGE RESPONSE';
      modalTitle.textContent = snap.step.prompt;
      const optsHtml = snap.step.options.map((o) => {
        const subHtml = o.subEn
          ? `<span lang="en">${o.subEn}</span> <span lang="ko">(${o.subKo})</span>`
          : o.sub;
        return `
        <button type="button" class="choice-btn" data-opt="${o.id}">
          <div class="choice-title">${o.label}</div>
          <div class="choice-sub">${subHtml}</div>
        </button>
      `;
      }).join('');
      modalBody.innerHTML = `<div class="choice-list">${optsHtml}</div>`;
      for (const btn of modalBody.querySelectorAll('.choice-btn')) {
        btn.onclick = () => {
          const res = engine.pickChoice(btn.dataset.opt);
          if (res.ok) {
            sfx.playTap();
            showToast(res.snapshot.feedbackToast, res.snapshot.feedbackKind);
            render(res.snapshot);
          }
        };
      }
      return;
    }

    if (snap.activeModal === 'help') {
      modalKicker.textContent = 'MANAGER COACHING NOTE';
      modalTitle.textContent = '박은정 지배인의 현장 조작 안내';
      modalBody.innerHTML = `
        <div class="doc-field full" style="margin-bottom:12px;">
          <div class="doc-label">지금 바로 하실 일</div>
          <div class="doc-val gold">${snap.guideText}</div>
        </div>
        <ul class="skill-list">
          <li><strong>360도 둘러보기:</strong> 화면을 마우스로 드래그하거나 하단의 ◀ 30° / 정면 / 30° ▶ 버튼(단축키 Q, R, E)으로 로비 전체를 볼 수 있습니다.</li>
          <li><strong>카운터 장비 사용:</strong> 대리석 카운터 위에서 금빛으로 빛나는 장비(여권 트레이, 객실 모니터(PMS), 하우스키핑 무전기, 키카드 인코더, 황동 벨)를 직접 누르거나 하단 단축 버튼(1~4, B)을 누르세요.</li>
          <li><strong>객실 코드 기준:</strong> 초록색 <strong>VC(빈방 청소 완료)</strong> 객실만 고객에게 바로 배정할 수 있습니다.</li>
        </ul>
      `;
    }
  }

  function renderSummaryModal(snap) {
    const rep = snap.summary;
    modalBackdrop.classList.remove('hidden');
    btnModalClose.classList.add('hidden');
    modalKicker.textContent = 'SYNK PATH VR  |  EXPERIENCE COMPLETE';
    modalTitle.textContent = '5성급 호텔 프런트 직무 체험 리포트';
    const skillsHtml = rep.skillsPracticed.map((s) => `<li>${s}</li>`).join('');
    modalBody.innerHTML = `
      <div class="doc-field full" style="margin-bottom:14px;">
        <div class="doc-label">박은정 지배인의 현장 총평</div>
        <div class="doc-val gold">${rep.style}</div>
        <p style="margin:8px 0 0; font-size:14px; color:#ddd4c6; line-height:1.55;">
          신속 체크인부터 영문 VIP 업그레이드, 야간 설비 컴플레인 무전 복구까지 실제 5성급 호텔 프런트의 핵심 흐름을 모두 완주하셨습니다.
        </p>
      </div>
      <div class="summary-stats">
        <div class="stat-box"><div class="stat-k">응대한 고객</div><div class="stat-v">${rep.guestsServed}명 완주</div></div>
        <div class="stat-box"><div class="stat-k">최적 응대 선택</div><div class="stat-v">${rep.bestChoices} / ${rep.totalChoices}</div></div>
        <div class="stat-box"><div class="stat-k">객실 판독 정정</div><div class="stat-v">${rep.roomMistakes}회</div></div>
      </div>
      <div class="doc-label" style="margin-bottom:8px;">오늘 직접 경험한 호텔 실무</div>
      <ul class="skill-list">${skillsHtml}</ul>
      <div class="release-banner" style="text-align:center;">체험 시안  |  2027년 2월 정식 출시 예정</div>
      <div class="modal-footer" style="justify-content:center; margin-top:18px;">
        <button id="btn-replay-vr" class="btn btn-gold" type="button">처음부터 다시 체험하기</button>
      </div>
    `;
    document.getElementById('btn-replay-vr').onclick = () => {
      sfx.playTap();
      lastModalError = '';
      scene.resetView();
      scene.hideKeycard();
      render(engine.startExperience({ skipOrientation: false }));
    };
  }

  function handlePropClick(propId) {
    const before = engine.snapshot();
    if (before.phase === 'title' || before.phase === 'summary') return;

    if (propId === 'bell') {
      sfx.playBell();
      scene.triggerBellAnim();
      const res = engine.ringBell();
      showToast(res.snapshot.feedbackToast, res.snapshot.feedbackKind);
      render(res.snapshot);
      return;
    }

    const res = engine.clickProp(propId);
    if (res.action === 'guide_redirect') {
      sfx.playTap();
      showToast(res.snapshot.feedbackToast, 'info');
      render(res.snapshot);
      return;
    }
    if (res.action === 'open_passport') {
      sfx.playPassport();
    } else if (res.action === 'open_pms') {
      sfx.playTap();
      lastModalError = '';
    } else if (res.action === 'open_radio') {
      sfx.playRadio();
    } else if (res.action === 'encoded') {
      sfx.playEncode();
      scene.triggerEncodeAnim();
      showToast(res.snapshot.feedbackToast, 'good');
    }
    render(res.snapshot);
  }

  // Event wiring
  btnStart.onclick = () => {
    sfx.startAmbience();
    sfx.playTap();
    scene.setIdleDrift(false);
    scene.resetView();
    scene.hideKeycard();
    render(engine.startExperience({ skipOrientation: false }));
  };

  btnSkipOrient.onclick = () => {
    sfx.playTap();
    scene.resetView();
    scene.hideKeycard();
    const next = engine.finishOrientation();
    showToast('오리엔테이션을 건너뛰고 첫 손님을 바로 맞이합니다.', 'info');
    render(next);
  };

  const triggerXr = async () => {
    sfx.startAmbience();
    const ok = await scene.enterXr();
    if (!ok) {
      showToast(xrStatusTitle.textContent || 'VR 헤드셋을 연결한 뒤 다시 눌러 주세요.', 'info');
      return;
    }
    if (engine.snapshot().phase === 'title') {
      scene.setIdleDrift(false);
      render(engine.startExperience({ skipOrientation: false }));
    }
  };
  btnEnterXrTitle.onclick = triggerXr;
  btnEnterXrHud.onclick = triggerXr;

  btnHelp.onclick = () => {
    sfx.playTap();
    render(engine.openHelp());
  };

  btnSound.onclick = () => {
    const nextMuted = sfx.setMuted(!sfx.muted);
    btnSound.textContent = nextMuted ? '소리 꺼짐' : '소리 켜짐';
    if (!nextMuted) sfx.playTap();
  };

  btnModalClose.onclick = () => {
    sfx.playTap();
    lastModalError = '';
    render(engine.closeModal());
  };

  for (const chip of toolChips) {
    chip.onclick = () => handlePropClick(chip.dataset.prop);
  }

  for (const b of langBtns) {
    b.onclick = () => {
      sfx.playTap();
      render(engine.setLangMode(b.dataset.lang));
    };
  }

  document.getElementById('btn-turn-left').onclick = () => scene.snapYaw(Math.PI / 6);
  document.getElementById('btn-turn-right').onclick = () => scene.snapYaw(-Math.PI / 6);
  document.getElementById('btn-reset-view').onclick = () => scene.resetView();

  // Physical key-code bindings so shortcuts work regardless of Korean/English IME (CA21)
  window.addEventListener('keydown', (e) => {
    const snap = engine.snapshot();
    if (e.key === 'Escape' && snap.activeModal && snap.phase !== 'summary') {
      render(engine.closeModal());
      return;
    }
    if (snap.phase === 'title' || snap.phase === 'summary') return;
    if (e.code === 'KeyB') handlePropClick('bell');
    else if (e.code === 'Digit1') handlePropClick('passport');
    else if (e.code === 'Digit2') handlePropClick('pms');
    else if (e.code === 'Digit3') handlePropClick('radio');
    else if (e.code === 'Digit4') handlePropClick('encoder');
    else if (e.code === 'KeyH') render(engine.openHelp());
    else if (e.code === 'KeyM') btnSound.click();
    else if (e.code === 'KeyQ' || e.code === 'ArrowLeft') scene.snapYaw(Math.PI / 6);
    else if (e.code === 'KeyE' || e.code === 'ArrowRight') scene.snapYaw(-Math.PI / 6);
    else if (e.code === 'KeyR') scene.resetView();
  });

  render(engine.snapshot());
}

boot().catch((err) => {
  console.error(err);
  const el = document.getElementById('xr-status-title');
  if (el) el.textContent = `초기화 오류: ${err.message}`;
});
