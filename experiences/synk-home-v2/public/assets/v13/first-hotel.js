(function () {
  'use strict';

  if (!window.SynkFirst || typeof window.SynkFirst.mount !== 'function') return;
  const { root, en, btn, el, copy, feedback } = window.SynkFirst.mount('hotel');
  if (!root) return;

  const isEn = typeof en === 'boolean'
    ? en
    : Boolean(
        document.documentElement &&
        document.documentElement.lang &&
        document.documentElement.lang.startsWith('en')
      );

  const COPY = isEn
    ? {
        eyebrow: 'Hotel Front-Desk Practice',
        title: 'Calm Hotel Front-Desk Practice',
        lead: 'Review the clues for a checkout billing question and a shift handover, choose the most reliable action, and practice the exact words to say on duty.',
        principleNotice: 'Core principle: hold and verify facts first—never mention another room number to a guest, never assume a billing error or assign fault before checking, and never state an unfinished task as already done.',
        stepProgress: function (idx, total, statusText) {
          return 'Scenario ' + idx + ' of ' + total + ' · ' + statusText;
        },
        statuses: {
          choosing: 'Pick the most appropriate response from the three choices below.',
          recommendedSelected: 'Reliable choice—this response protects accuracy, calmness, and trust.',
          cautionSelected: 'This choice can cause confusion or distress. Review the specific reason below and try again.',
          completed: 'You have completed both front-desk practice scenarios.'
        },
        actions: {
          retry: 'Try again',
          nextScenario: 'Next scenario',
          practiceToggle: 'Mark self-practice',
          practiceDoneNote: 'Self-practice marked. This check only records your own practice and does not record or evaluate actual speech.',
          copyScript: 'Copy staff script',
          reset: 'Start over'
        },
        labels: {
          cautionHeading: 'Why this needs caution',
          recommendedHeading: 'Why this works best',
          avoidLinePrefix: 'Phrase to avoid: ',
          completedEyebrow: 'Free Practice Completed',
          completedTitle: 'Both Front-Desk Scenarios Completed',
          completedSummary: 'In Scenario 1, without mentioning another room number to the guest or assuming a billing error before verification, you held payment, checked the original voucher, confirmed with a supervisor, and corrected the bill and apologized after verification. In Scenario 2, you clearly separated completed towel delivery from the pending heating check and handed over the guest follow-up.',
          pathsEyebrow: 'Learning & Training Options',
          pathsTitle: 'Free Practice vs. Enterprise Team Training',
          freeCardEyebrow: 'Free Individual Practice',
          freeCardBody: 'Both interactive scenarios above are free, and you can continue practicing a full hotel shift flow online at no cost.',
          freeCardLink: 'Open free SYNK PATH hotel practice',
          paidCardEyebrow: 'Paid Enterprise Training & Quote',
          paidCardBody: 'Custom paid training programs and quotes for hotel or resort teams are available in the enterprise section right below.',
          paidCardLink: 'Move to enterprise training and quote below'
        },
        scenarios: [
          {
            id: 'checkout_1105_1150',
            scenarioTitle: 'Scenario 1 · Room 1105 Checkout Bill & Room 1150 Minibar Slip',
            situation: 'At checkout, the guest from Room 1105 reviews the bill and says they never used the minibar. Looking at the paperwork, you see two documents together: the Room 1105 bill and an attached minibar slip marked Room 1150.',
            clues: [
              {
                tag: 'Clue 1 · Room 1105 Checkout Bill',
                main: 'Guest Room: 1105 · Minibar charge listed on invoice',
                detail: 'The departing guest calmly states that nobody opened or used the minibar during the stay.'
              },
              {
                tag: 'Clue 2 · Room 1150 Minibar Slip',
                main: 'Slip Room Number: 1150 · Attached to the Room 1105 bill',
                detail: 'The room numbers differ (1105 vs. 1150). Never mention another room number to the guest or assume a billing error before checking the original voucher.'
              }
            ],
            question: 'What is the most reliable action for the front-desk staff to take right now?',
            practiceHeading: 'Self-Practice: What to Say to the Guest',
            practiceGuide: 'Read the script on your own (actual speech is not recorded or evaluated). Confirm that you do not mention another room number or assume a billing error upfront, and follow the order: hold payment, check the original voucher, confirm with a supervisor, then correct and apologize after verification.',
            options: [
              {
                id: 'hold_and_verify',
                label: 'Hold payment, check the original voucher, confirm with a supervisor, and correct the bill and apologize after verification—without mentioning another room number',
                isRecommended: true,
                reason: 'Holding payment first avoids an unverified charge while protecting privacy by not mentioning another room number to the guest. You check the original voucher and confirm with a supervisor before deciding whether the charge is wrong, then correct the bill, reconfirm with the guest, and apologize.',
                staffLine: 'I will put the payment on hold first while we check the minibar item you mentioned. I will verify the original voucher right away and confirm with my supervisor; once confirmed, we will correct the bill if needed, review the updated statement with you, and sincerely apologize for the inconvenience.'
              },
              {
                id: 'charge_first',
                label: 'Charge the full invoice amount first and tell the guest a refund will be issued later if confirmed',
                isRecommended: false,
                reason: 'A room-number discrepancy is already visible in the desk paperwork. Charging the full amount before verifying creates avoidable financial stress and refund delays. Hold payment first, check the original voucher, and confirm with a supervisor.',
                staffLine: 'Please pay the full total on the bill first, and if it turns out to be wrong later, we will process a refund.'
              },
              {
                id: 'blame_staff',
                label: 'Mention the other room number to the guest, assume a wrong charge by the night shift before checking, or question the guest first',
                isRecommended: false,
                reason: 'Mentioning another room number to the guest exposes room information, and assuming a billing error, blaming a coworker, or doubting the guest before checking the original voucher damages trust. Hold payment, check the original voucher, and confirm with a supervisor before correcting and apologizing.',
                staffLine: 'A slip for Room 1150 is mixed in here, so the night clerk billed you wrong—or are you certain nobody in your room opened the minibar?'
              }
            ]
          },
          {
            id: 'shift_handover',
            scenarioTitle: 'Scenario 2 · Shift Handover (Pending Heating Check · Completed Towels)',
            situation: 'It is shift change time at the front desk. Two guest requests came in earlier: extra towel delivery for one room has already been completed, while a heating inspection request for another room is still unfinished.',
            clues: [
              {
                tag: 'Handover Clue 1 · Towel Delivery Completed',
                main: 'Status: Completed · Extra towels delivered to the room',
                detail: 'No further room visit is needed; record clearly as a finished item so work is not duplicated.'
              },
              {
                tag: 'Handover Clue 2 · Heating Check Pending',
                main: 'Status: Pending · Heating inspection not yet finished',
                detail: 'Requires the incoming shift to verify inspection progress and update the guest once confirmed.'
              }
            ],
            question: 'Which handover action and message best prepares the incoming shift?',
            practiceHeading: 'Self-Practice: What to Say at Shift Handover',
            practiceGuide: 'Read the handover on your own (actual speech is not recorded or evaluated) and check that completed work (towels), pending work (heating check), and the exact guest update action stay clearly separated.',
            options: [
              {
                id: 'lump_together',
                label: 'Group both items together as being handled and mainly emphasize that the towels were delivered',
                isRecommended: false,
                reason: 'Blending a completed delivery with an unfinished heating check makes it easy for the next shift to assume everything is resolved and miss following up on the room heating.',
                staffLine: 'Today’s room requests are being taken care of, and we already got those extra towels delivered earlier.'
              },
              {
                id: 'separate_clear_handover',
                label: 'Separate the completed towel delivery from the pending heating check, and hand over the check-and-update action clearly',
                isRecommended: true,
                reason: 'Drawing a clear boundary between finished towel delivery and the unfinished heating check ensures the incoming staff tracks the inspection and informs the guest accurately.',
                staffLine: 'Here is our shift handover. The extra towel delivery request is completed. In the other room, the heating check request is still pending—please confirm the inspection status and update the guest as soon as it is checked.'
              },
              {
                id: 'promise_done_soon',
                label: 'Tell the guest right now that the heating check is practically done and will wrap up immediately',
                isRecommended: false,
                reason: 'Promising completion on an unfinished heating check before verifying its real status risks breaking your word if maintenance needs more time. Hand over the pending status honestly and update after checking.',
                staffLine: 'Your towels were delivered, and the heating check will definitely be finished right away, so everything is all set.'
              }
            ]
          }
        ]
      }
    : {
        eyebrow: '호텔 프런트 실무 연습',
        title: '호텔 프런트 차분한 대응 연습',
        lead: '체크아웃 계산서 확인과 교대 인계 상황에서 단서를 비교해 가장 믿음직한 행동을 고르고, 직원이 현장에서 바로 쓸 수 있는 말을 직접 연습해 보세요.',
        principleNotice: '대응 원칙: 먼저 보류하고 사실부터 확인합니다. 손님에게 다른 객실 번호를 언급하거나 확인 전에 잘못된 청구라거나 누구의 책임이라고 단정하지 않으며, 아직 끝나지 않은 일을 완료된 것처럼 확정해 말하지 않습니다.',
        stepProgress: function (idx, total, statusText) {
          return '진행 ' + idx + ' / ' + total + '. ' + statusText;
        },
        statuses: {
          choosing: '세 가지 선택지 중 가장 알맞은 대응을 골라 보세요.',
          recommendedSelected: '차분하고 정확한 대응을 잘 골랐습니다.',
          cautionSelected: '이 선택은 손님이나 다음 근무자에게 혼선과 불편을 줄 수 있습니다. 아래 구체적인 이유를 확인하고 다시 시도해 보세요.',
          completed: '두 가지 프런트 대응 연습을 모두 살펴보았습니다.'
        },
        actions: {
          retry: '다시 시도하기',
          nextScenario: '다음 상황 보기',
          practiceToggle: '스스로 연습 표시',
          practiceDoneNote: '스스로 연습 표시를 남겼습니다. 본인의 연습 여부만 기록하며 실제 말하기를 녹음하거나 평가하지 않습니다.',
          copyScript: '직원 멘트 복사',
          reset: '처음부터 다시하기'
        },
        labels: {
          cautionHeading: '이 선택을 피해야 하는 이유',
          recommendedHeading: '이 대응이 가장 안전한 이유',
          avoidLinePrefix: '피해야 할 표현: ',
          completedEyebrow: '무료 가상 실습 완료',
          completedTitle: '두 가지 프런트 대응 연습을 마쳤습니다',
          completedSummary: '상황 1에서는 손님에게 다른 객실 번호를 언급하거나 확인 전에 잘못된 청구로 단정하지 않고 결제 보류, 원전표 대조, 책임자 확인 뒤 정정과 사과로 이어지는 순서를 익혔고, 상황 2에서는 완료된 수건 배달과 미완료된 난방 점검을 분리해 후속 조치를 명확히 인계했습니다.',
          pathsEyebrow: '이용 경로 구분 안내',
          pathsTitle: '무료 실습과 기업 맞춤 교육 구분',
          freeCardEyebrow: '개인 무료 실습',
          freeCardBody: '이 화면의 가상 실습 2가지는 무료이며, 호텔 하루 근무 흐름을 더 이어서 연습하는 온라인 실습도 무료로 이용할 수 있습니다.',
          freeCardLink: '무료 SYNK PATH 호텔 실습 바로가기',
          paidCardEyebrow: '기업 유료 교육 및 견적',
          paidCardBody: '호텔과 리조트 팀 단위 맞춤 유료 교육과 도입 견적 상담은 바로 아래 기업 교육 섹션에서 확인하실 수 있습니다.',
          paidCardLink: '아래 기업 교육과 견적 안내 보기'
        },
        scenarios: [
          {
            id: 'checkout_1105_1150',
            scenarioTitle: '상황 1. 체크아웃 1105호 계산서와 1150호 미니바 확인표',
            situation: '1105호 손님이 체크아웃 계산서를 확인하시더니 미니바를 이용한 적이 없다고 말씀하십니다. 프런트 서류를 확인해 보니 1105호 계산서에 1150호라고 적힌 미니바 확인표가 붙어 있습니다.',
            clues: [
              {
                tag: '단서 1. 1105호 체크아웃 계산서',
                main: '체크아웃 객실 1105호, 미니바 청구 내역 포함',
                detail: '손님은 투숙 기간 중 미니바를 이용한 적이 없다고 차분히 설명하고 계십니다.'
              },
              {
                tag: '단서 2. 1150호 미니바 확인표',
                main: '표기된 객실 번호 1150호, 1105호 계산서에 함께 첨부됨',
                detail: '계산서(1105호)와 확인표(1150호)의 객실 번호가 다릅니다. 손님에게 다른 객실 번호를 언급하거나 확인 전에 잘못된 청구라거나 누구의 책임이라고 단정하지 말고 원전표부터 확인해야 합니다.'
              }
            ],
            question: '이때 프런트 직원이 해야 할 가장 알맞은 행동은 무엇인가요?',
            practiceHeading: '손님께 할 말 스스로 연습',
            practiceGuide: '실제 말하기를 녹음하거나 평가하지 않으니 스스로 읽어 보며 연습해 보세요. 손님에게 다른 객실 번호를 언급하거나 확인 전에 잘못된 청구로 단정하지 않고, ① 결제 보류 ② 원전표 대조 ③ 책임자 확인 ④ 사실 확인 후 정정과 재확인, 정중한 사과 순서로 전달되는지 확인합니다.',
            options: [
              {
                id: 'hold_and_verify',
                label: '손님에게 타 객실 번호 언급이나 오청구 단정 없이 결제를 보류하고, 원전표 대조와 책임자 확인을 거친 뒤 확인 결과에 따라 정정하고 사과한다',
                isRecommended: true,
                reason: '손님에게 다른 객실 번호를 언급하지 않아 객실 정보를 보호하고, 확인 전에 잘못된 청구로 단정하지도 않는 안전한 절차입니다. 결제를 먼저 보류한 뒤 원전표 대조와 책임자 확인을 거치고, 사실 확인 후 내역을 정정하고 다시 확인하며 정중히 사과합니다.',
                staffLine: '말씀해 주신 미니바 내역은 결제를 먼저 보류해 두겠습니다. 바로 원전표를 대조하고 책임자 확인을 거친 뒤, 사실이 확인되는 대로 필요한 정정을 반영해 계산서를 다시 확인해 드리고 불편을 드린 점 정중히 사과드리겠습니다.'
              },
              {
                id: 'charge_first',
                label: '일단 계산서 금액대로 전액 결제하고 나중에 확인되면 환불해 드린다고 안내한다',
                isRecommended: false,
                reason: '서류상 객실 번호 불일치 단서가 이미 보이는데 확인 없이 결제부터 진행하면 손님께 부담을 드리고 취소와 환불 절차까지 번거로워집니다. 결제를 먼저 보류하고 원전표 대조와 책임자 확인부터 진행해야 합니다.',
                staffLine: '우선 계산서에 나온 금액대로 결제해 주시면, 저희가 나중에 확인해서 차액을 환불해 드리겠습니다.'
              },
              {
                id: 'blame_staff',
                label: '손님에게 다른 객실 번호를 언급하며 확인 전에 잘못된 청구나 야간 근무자 실수로 단정하거나 손님부터 의심한다',
                isRecommended: false,
                reason: '손님에게 타 객실 번호를 언급하면 객실 정보 보호에 어긋나며, 원전표를 확인하기도 전에 잘못된 청구로 단정하거나 동료 실수나 손님 이용 여부를 추궁하면 신뢰가 무너집니다. 결제 보류, 원전표 대조, 책임자 확인 뒤 정정과 사과 순서로 대응해야 합니다.',
                staffLine: '1150호 전표가 섞여 들어간 걸 보니 야간 근무자가 잘못 청구한 게 맞네요. 혹시 어젯밤에 일행분이 미니바를 여신 적도 정말 없으신가요?'
              }
            ]
          },
          {
            id: 'shift_handover',
            scenarioTitle: '상황 2. 교대 근무 인계 (난방 점검 미완료, 수건 배달 완료)',
            situation: '프런트 근무 교대 시간입니다. 앞선 근무 중 들어온 두 객실의 요청 가운데 한 객실의 수건 추가 배달은 이미 끝났지만, 다른 객실의 난방 점검 요청은 아직 완료되지 않았습니다.',
            clues: [
              {
                tag: '인계 단서 1. 수건 배달 완료',
                main: '처리 상태 완료, 객실 수건 전달 끝남',
                detail: '중복 방문하지 않도록 완료된 건으로 분명히 구분해 전달해야 합니다.'
              },
              {
                tag: '인계 단서 2. 난방 점검 미완료',
                main: '처리 상태 미완료, 객실 난방 점검 확인 필요',
                detail: '다음 근무자가 점검 상태를 이어서 확인하고 손님께 진행 상황을 안내해야 합니다.'
              }
            ],
            question: '다음 근무자에게 어떤 조치와 말로 인계하는 것이 가장 정확할까요?',
            practiceHeading: '교대 인계 멘트 스스로 연습',
            practiceGuide: '실제 말하기를 녹음하거나 평가하지 않으니 스스로 읽어 보며 ① 완료된 수건 배달 ② 미완료된 난방 점검 ③ 확인 후 손님 안내 조치가 섞이지 않고 또렷하게 구분되는지 연습해 보세요.',
            options: [
              {
                id: 'lump_together',
                label: '두 요청을 묶어 전반적으로 처리 중이라고 짧게 말하고 수건 배달 완료만 먼저 강조한다',
                isRecommended: false,
                reason: '완료된 수건 배달과 미완료된 난방 점검을 섞어서 말하면 다음 근무자가 난방 점검까지 끝난 줄로 오해해 후속 확인을 놓칠 수 있습니다.',
                staffLine: '객실 요청 건들은 다 챙기고 있고요, 아까 요청 들어온 수건 배달은 잘 갖다 드렸습니다.'
              },
              {
                id: 'separate_clear_handover',
                label: '완료된 수건 배달과 미완료된 난방 점검을 분명히 나누고, 점검 확인 후 손님 안내 조치를 인계한다',
                isRecommended: true,
                reason: '끝난 일(수건 배달)과 남은 일(난방 점검)을 또렷하게 분리해 전달해야 다음 근무자가 난방 점검 진행 상태를 놓치지 않고 확인해 손님께 정확히 안내할 수 있습니다.',
                staffLine: '교대 인계 말씀드립니다. 수건 추가 배달 요청 건은 객실 전달이 완료되었습니다. 다른 객실의 난방 점검 요청 건은 아직 미완료 상태이니, 점검 진행 상황을 확인한 뒤 손님께 결과를 안내해 주시기 바랍니다.'
              },
              {
                id: 'promise_done_soon',
                label: '점검 상태를 확인하기 전에 손님께 난방 점검이 곧 끝난다고 먼저 확정해 안내한다',
                isRecommended: false,
                reason: '아직 완료되지 않은 난방 점검을 확인도 하기 전에 금방 끝난다고 단정해 약속하면, 수리가 길어질 때 손님과의 약속을 어기게 되어 불신이 커집니다.',
                staffLine: '손님, 수건은 이미 전달되었고 난방 점검도 금방 다 끝날 예정이니 걱정하지 않으셔도 됩니다.'
              }
            ]
          }
        ]
      };

  const state = {
    scenarioIndex: 0,
    selectedOptionId: null,
    practicedAloud: false,
    completed: false
  };

  function focusSafely(node) {
    if (!node || typeof node.focus !== 'function') return;
    try {
      node.focus({ preventScroll: true });
    } catch (err) {
      node.focus();
    }
  }

  root.textContent = '';

  const eyebrowEl = el('p', 'sf-eyebrow', COPY.eyebrow);
  const titleEl = el('h2', 'sf-title', COPY.title);
  titleEl.id = 'sf-hotel-title';
  const leadEl = el('p', 'sf-lead', COPY.lead);
  const principleEl = el('p', 'sf-note', COPY.principleNotice);

  root.appendChild(eyebrowEl);
  root.appendChild(titleEl);
  root.appendChild(leadEl);
  root.appendChild(principleEl);

  const practicePanel = el('section', 'sf-panel');
  practicePanel.setAttribute('aria-labelledby', 'sf-hotel-scenario-heading');

  const progressEl = el('p', 'sf-note');
  progressEl.setAttribute('role', 'status');
  progressEl.setAttribute('aria-live', 'polite');

  const scenarioHeading = el('h3', 'sf-sub');
  scenarioHeading.id = 'sf-hotel-scenario-heading';
  scenarioHeading.tabIndex = -1;

  const situationEl = el('p');
  const cluesGrid = el('div', 'sf-grid');

  const questionEl = el('p');
  questionEl.id = 'sf-hotel-question';

  const choicesRow = el('div', 'sf-row');
  choicesRow.setAttribute('role', 'group');
  choicesRow.setAttribute('aria-labelledby', 'sf-hotel-question');

  const resultBox = el('div', 'sf-result');
  resultBox.hidden = true;

  const resultAnnounce = el('div');
  resultAnnounce.setAttribute('aria-live', 'polite');
  resultAnnounce.setAttribute('aria-atomic', 'true');

  const resultInteractive = el('div');

  resultBox.appendChild(resultAnnounce);
  resultBox.appendChild(resultInteractive);

  practicePanel.appendChild(progressEl);
  practicePanel.appendChild(scenarioHeading);
  practicePanel.appendChild(situationEl);
  practicePanel.appendChild(cluesGrid);
  practicePanel.appendChild(questionEl);
  practicePanel.appendChild(choicesRow);
  practicePanel.appendChild(resultBox);

  root.appendChild(practicePanel);

  const completePanel = el('section', 'sf-panel');
  completePanel.setAttribute('aria-labelledby', 'sf-hotel-complete-heading');
  completePanel.hidden = true;

  const completeEyebrow = el('p', 'sf-eyebrow', COPY.labels.completedEyebrow);
  const completeHeading = el('h3', 'sf-sub', COPY.labels.completedTitle);
  completeHeading.id = 'sf-hotel-complete-heading';
  completeHeading.tabIndex = -1;
  const completeSummary = el('p', '', COPY.labels.completedSummary);

  const completeActions = el('div', 'sf-row');
  const resetBtn = btn(
    COPY.actions.reset,
    function () {
      state.scenarioIndex = 0;
      state.selectedOptionId = null;
      state.practicedAloud = false;
      state.completed = false;
      completePanel.hidden = true;
      renderScenario();
      focusSafely(scenarioHeading);
    },
    'sf-btn sf-alt'
  );
  resetBtn.setAttribute('data-reset', 'reset');
  completeActions.appendChild(resetBtn);

  completePanel.appendChild(completeEyebrow);
  completePanel.appendChild(completeHeading);
  completePanel.appendChild(completeSummary);
  completePanel.appendChild(completeActions);

  if (typeof feedback === 'function') {
    const feedbackEl = feedback('hotel');
    if (feedbackEl) {
      completePanel.appendChild(feedbackEl);
    }
  }

  root.appendChild(completePanel);

  const pathsPanel = el('section', 'sf-panel');
  pathsPanel.setAttribute('aria-labelledby', 'sf-hotel-paths-heading');

  const pathsEyebrow = el('p', 'sf-eyebrow', COPY.labels.pathsEyebrow);
  const pathsHeading = el('h3', 'sf-sub', COPY.labels.pathsTitle);
  pathsHeading.id = 'sf-hotel-paths-heading';

  const pathsGrid = el('div', 'sf-grid');

  const freeCard = el('div', 'sf-panel');
  freeCard.appendChild(el('p', 'sf-eyebrow', COPY.labels.freeCardEyebrow));
  freeCard.appendChild(el('p', '', COPY.labels.freeCardBody));
  const freeLinkWrap = el('p');
  const freeLink = el('a', 'sf-link', COPY.labels.freeCardLink);
  freeLink.setAttribute('href', '/path/workday/');
  freeLinkWrap.appendChild(freeLink);
  freeCard.appendChild(freeLinkWrap);

  const paidCard = el('div', 'sf-panel');
  paidCard.appendChild(el('p', 'sf-eyebrow', COPY.labels.paidCardEyebrow));
  paidCard.appendChild(el('p', '', COPY.labels.paidCardBody));
  const paidLinkWrap = el('p');
  const paidLink = el('a', 'sf-link', COPY.labels.paidCardLink);
  paidLink.setAttribute('href', '#hotel-team');
  paidLinkWrap.appendChild(paidLink);
  paidCard.appendChild(paidLinkWrap);

  pathsGrid.appendChild(freeCard);
  pathsGrid.appendChild(paidCard);

  pathsPanel.appendChild(pathsEyebrow);
  pathsPanel.appendChild(pathsHeading);
  pathsPanel.appendChild(pathsGrid);

  root.appendChild(pathsPanel);

  let currentChoiceButtons = [];

  function updateProgressBar() {
    const total = COPY.scenarios.length;
    const currentNum = state.scenarioIndex + 1;
    let statusMsg = COPY.statuses.choosing;

    if (state.selectedOptionId) {
      const scenario = COPY.scenarios[state.scenarioIndex];
      const chosen = findOption(scenario, state.selectedOptionId);
      if (chosen) {
        if (chosen.isRecommended) {
          statusMsg = state.completed ? COPY.statuses.completed : COPY.statuses.recommendedSelected;
        } else {
          statusMsg = COPY.statuses.cautionSelected;
        }
      }
    }

    progressEl.textContent = COPY.stepProgress(currentNum, total, statusMsg);
  }

  function findOption(scenario, optionId) {
    for (let i = 0; i < scenario.options.length; i += 1) {
      if (scenario.options[i].id === optionId) return scenario.options[i];
    }
    return null;
  }

  function renderResult() {
    const scenario = COPY.scenarios[state.scenarioIndex];
    const chosen = state.selectedOptionId ? findOption(scenario, state.selectedOptionId) : null;

    resultAnnounce.textContent = '';
    resultInteractive.textContent = '';

    if (!chosen) {
      resultBox.hidden = true;
      return;
    }

    resultBox.hidden = false;

    if (!chosen.isRecommended) {
      resultAnnounce.appendChild(el('p', 'sf-eyebrow', COPY.labels.cautionHeading));
      resultAnnounce.appendChild(el('p', '', chosen.reason));
      resultAnnounce.appendChild(
        el('p', 'sf-note', COPY.labels.avoidLinePrefix + '"' + chosen.staffLine + '"')
      );

      const retryRow = el('div', 'sf-row');
      const retryBtn = btn(
        COPY.actions.retry,
        function () {
          state.selectedOptionId = null;
          state.practicedAloud = false;
          state.completed = false;
          completePanel.hidden = true;
          syncChoicePressedStates();
          updateProgressBar();
          renderResult();
          if (currentChoiceButtons.length > 0) {
            focusSafely(currentChoiceButtons[0]);
          }
        },
        'sf-btn sf-alt'
      );
      retryBtn.setAttribute('data-retry', 'retry');
      retryRow.appendChild(retryBtn);
      resultInteractive.appendChild(retryRow);
      return;
    }

    resultAnnounce.appendChild(el('p', 'sf-eyebrow', COPY.labels.recommendedHeading));
    resultAnnounce.appendChild(el('p', '', chosen.reason));

    const scriptPanel = el('div', 'sf-panel');
    scriptPanel.appendChild(el('p', 'sf-eyebrow', scenario.practiceHeading));
    scriptPanel.appendChild(el('p', '', '"' + chosen.staffLine + '"'));
    resultAnnounce.appendChild(scriptPanel);

    const practiceGuideEl = el('p', 'sf-note', scenario.practiceGuide);
    resultInteractive.appendChild(practiceGuideEl);

    const practiceStatusSlot = el('div');
    practiceStatusSlot.setAttribute('role', 'status');
    practiceStatusSlot.setAttribute('aria-live', 'polite');
    function syncPracticeStatus() {
      practiceStatusSlot.textContent = '';
      if (state.practicedAloud) {
        practiceStatusSlot.appendChild(el('p', 'sf-note', COPY.actions.practiceDoneNote));
      }
    }
    syncPracticeStatus();

    const scriptCopySlot = el('div');
    const actionRow = el('div', 'sf-row');

    const practiceBtn = btn(
      COPY.actions.practiceToggle,
      function () {
        state.practicedAloud = !state.practicedAloud;
        practiceBtn.setAttribute('aria-pressed', state.practicedAloud ? 'true' : 'false');
        syncPracticeStatus();
      },
      'sf-btn sf-alt'
    );
    practiceBtn.setAttribute('aria-pressed', state.practicedAloud ? 'true' : 'false');
    actionRow.appendChild(practiceBtn);

    const copyScriptBtn = btn(
      COPY.actions.copyScript,
      function () {
        scriptCopySlot.textContent = '';
        copy(chosen.staffLine, scriptCopySlot);
      },
      'sf-btn sf-alt'
    );
    actionRow.appendChild(copyScriptBtn);

    const isLastScenario = state.scenarioIndex >= COPY.scenarios.length - 1;
    if (!isLastScenario) {
      const nextBtn = btn(
        COPY.actions.nextScenario,
        function () {
          state.scenarioIndex += 1;
          state.selectedOptionId = null;
          state.practicedAloud = false;
          renderScenario();
          focusSafely(scenarioHeading);
        },
        'sf-btn'
      );
      nextBtn.setAttribute('data-next', 'next');
      actionRow.appendChild(nextBtn);
    }

    resultInteractive.appendChild(actionRow);
    resultInteractive.appendChild(practiceStatusSlot);
    resultInteractive.appendChild(scriptCopySlot);
  }

  function syncChoicePressedStates() {
    for (let i = 0; i < currentChoiceButtons.length; i += 1) {
      const buttonEl = currentChoiceButtons[i];
      const choiceId = buttonEl.getAttribute('data-choice');
      buttonEl.setAttribute('aria-pressed', choiceId === state.selectedOptionId ? 'true' : 'false');
    }
  }

  function handleSelectOption(optionId) {
    const scenario = COPY.scenarios[state.scenarioIndex];
    const chosen = findOption(scenario, optionId);
    if (!chosen) return;

    state.selectedOptionId = optionId;
    state.practicedAloud = false;

    const isLastScenario = state.scenarioIndex >= COPY.scenarios.length - 1;
    state.completed = Boolean(chosen.isRecommended && isLastScenario);
    completePanel.hidden = !state.completed;

    syncChoicePressedStates();
    updateProgressBar();
    renderResult();
  }

  function renderScenario() {
    const scenario = COPY.scenarios[state.scenarioIndex];

    scenarioHeading.textContent = scenario.scenarioTitle;
    situationEl.textContent = scenario.situation;

    cluesGrid.textContent = '';
    scenario.clues.forEach(function (clue) {
      const clueCard = el('div', 'sf-panel');
      clueCard.appendChild(el('p', 'sf-eyebrow', clue.tag));
      clueCard.appendChild(el('p', '', clue.main));
      clueCard.appendChild(el('p', 'sf-note', clue.detail));
      cluesGrid.appendChild(clueCard);
    });

    questionEl.textContent = scenario.question;

    choicesRow.textContent = '';
    currentChoiceButtons = [];

    scenario.options.forEach(function (opt) {
      const choiceBtn = btn(
        opt.label,
        function () {
          handleSelectOption(opt.id);
        },
        'sf-btn sf-alt'
      );
      choiceBtn.setAttribute('data-choice', opt.id);
      choiceBtn.setAttribute('aria-pressed', opt.id === state.selectedOptionId ? 'true' : 'false');
      currentChoiceButtons.push(choiceBtn);
      choicesRow.appendChild(choiceBtn);
    });

    updateProgressBar();
    renderResult();
  }

  renderScenario();
})();
