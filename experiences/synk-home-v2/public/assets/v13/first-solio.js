(function () {
  'use strict';

  if (!window.SynkFirst || typeof window.SynkFirst.mount !== 'function') return;
  const { root, en, btn, el, copy, feedback } = window.SynkFirst.mount('solio');
  if (!root) return;

  const docLang =
    (typeof document !== 'undefined' &&
      document.documentElement &&
      document.documentElement.lang) ||
    '';
  const isEn = docLang ? docLang.startsWith('en') : Boolean(en);

  const COPY_TEXT = isEn
    ? {
        eyebrow: 'Sample Scenario · Nothing Sent',
        title: 'Cake Order Reply Practice',
        lead: 'Use one set of shop rules across two fictional cake inquiries: spot what is missing each time and complete a polite reply draft with clear unconfirmed terms.',
        ruleTitle: 'Shop Rules (Fictional Example)',
        ruleBody:
          'Pickup hours are fixed from 12:00 to 18:00. Confirm pickup date, pickup time, and order quantity before guiding availability; reservation confirmation is sent separately.',
        ruleNoteFirst:
          'These rules apply to both inquiries below. Practice runs locally in your browser without sending messages.',
        ruleNoteSecond:
          'Reusing the same shop rules automatically—no need to re-enter them. Select only what is missing in this inquiry.',
        choices: [
          { key: 'date', label: 'Ask for pickup date' },
          { key: 'time', label: 'Ask for pickup time' },
          { key: 'quantity', label: 'Ask for quantity' }
        ],
        choiceMap: {
          date: 'Ask for pickup date',
          time: 'Ask for pickup time',
          quantity: 'Ask for quantity'
        },
        steps: [
          {
            badge: 'Sample Inquiry 1 of 2',
            heading: 'First Customer Message',
            customer:
              '“Hello, I would like to order 1 whole lemon cake for this Saturday, May 16. Is reservation available?”',
            prompt: 'Which missing detail should you ask for before checking availability?',
            answer: 'time',
            wrong: {
              date: 'The pickup date is already included: the customer wrote “this Saturday, May 16.” Check date, time, and quantity again and pick what is still missing.',
              quantity:
                'The order quantity is already included: the customer asked for “1 whole lemon cake.” Pick the missing detail needed for our 12:00–18:00 pickup window.'
            },
            correctNotice:
              'Correct. The draft asks for a pickup time within 12:00–18:00 and states clearly that the reservation is not confirmed yet.',
            draftHeading: 'Completed Reply Draft',
            draft:
              'Hello, thank you for inquiring about 1 whole lemon cake for Saturday, May 16. Store pickup is available between 12:00 and 18:00—please share your preferred pickup time so we can check availability. Please note that your reservation is not confirmed yet; we will send a separate confirmation after checking.'
          },
          {
            badge: 'Sample Inquiry 2 of 2 · Rules Reused',
            heading: 'Second Customer Message',
            customer:
              '“Hello, I plan to stop by for pickup next Sunday, May 24 at 2:00 PM. Could I order carrot mini cakes?”',
            prompt:
              'Without re-entering the shop rules, select the detail missing from this second inquiry.',
            stepNotice:
              'Moved to the second sample inquiry. The same shop rules remain active—pick the missing detail.',
            answer: 'quantity',
            wrong: {
              date: 'The pickup date is already there: the customer wrote “next Sunday, May 24.” Choose the required detail that was left out.',
              time: 'The pickup time is already there: unlike the first inquiry, this customer specified “2:00 PM” (within 12:00–18:00). Pick the detail missing this time.'
            },
            correctNotice:
              'Correct. Reusing the same rules, the second reply draft asks for the missing quantity and keeps the unconfirmed condition explicit.',
            draftHeading: 'Completed Reply Draft',
            draft:
              'Hello, thank you for inquiring about carrot mini cakes for pickup on Sunday, May 24 at 2:00 PM (within our 12:00–18:00 hours). Please let us know the quantity you need so we can check availability. Please note that your reservation is not confirmed yet; we will send a separate confirmation once quantity and schedule are checked.'
          }
        ],
        copyDraftBtn: 'Copy reply draft',
        nextBtn: 'Next inquiry',
        resetBtn: 'Start over',
        copyChoicesBtn: 'Copy my choices',
        copiedNote: 'Copied to clipboard.',
        doneEyebrow: 'Practice Complete · 2 Sample Inquiries',
        doneTitle: 'Two order inquiries completed with one set of shop rules',
        resetNotice: 'Reset to the first sample inquiry. Choose the missing detail to begin again.',
        formatSummaryNote: function (firstTrail, secondTrail) {
          return (
            'Your selections — 1st: ' +
            firstTrail +
            ' / 2nd: ' +
            secondTrail +
            ' (fictional practice, nothing sent).'
          );
        },
        formatSummaryClip: function (firstTrail, secondTrail, draft1, draft2) {
          return [
            '[Sample Cake Order Practice — My Selections]',
            'Shop rules: Pickup 12:00–18:00 / Check date, time, and quantity before guiding availability (confirmation is separate)',
            '1st inquiry selection: ' + firstTrail,
            '1st reply draft: ' + draft1,
            '2nd inquiry selection: ' + secondTrail,
            '2nd reply draft: ' + draft2
          ].join('\n');
        }
      }
    : {
        eyebrow: '가상 사례 연습, 실제로 보내지 않습니다',
        title: '케이크 주문 문의 대응 연습',
        lead: '한 번 정한 가게 운영 기준으로 두 건의 가상 손님 문의에서 빠진 항목을 차례로 짚고, 미확정 조건이 분명한 답장 초안을 완성해 보세요.',
        ruleTitle: '가게 운영 기준 (가상 예시)',
        ruleBody:
          '수령 가능 시간은 12:00~18:00 고정입니다. 수령 날짜, 수령 시각, 주문 수량을 모두 확인한 뒤 제작 가능 여부를 안내하며, 예약 확정은 별도로 진행합니다.',
        ruleNoteFirst:
          '위 기준은 두 건의 문의에 그대로 적용됩니다. 이 화면은 이해를 돕기 위한 가상 예시이며 실제 메시지는 전송되지 않습니다.',
        ruleNoteSecond:
          '같은 가게 기준을 자동 재사용 중입니다. 기준을 다시 입력하지 않고 이번 문의에서 빠진 항목만 골라 보세요.',
        choices: [
          { key: 'date', label: '수령 날짜 확인' },
          { key: 'time', label: '수령 시각 확인' },
          { key: 'quantity', label: '주문 수량 확인' }
        ],
        choiceMap: {
          date: '수령 날짜 확인',
          time: '수령 시각 확인',
          quantity: '주문 수량 확인'
        },
        steps: [
          {
            badge: '가상 문의 1 / 2',
            heading: '첫 손님 메시지',
            customer:
              '“안녕하세요. 이번 주 토요일(5월 16일)에 레몬 홀케이크 1개 주문하고 싶습니다. 예약 가능할까요?”',
            prompt: '가능 여부를 안내하기 전에 어떤 누락 항목을 먼저 확인해야 할까요?',
            answer: 'time',
            wrong: {
              date: '수령 날짜는 이미 적혀 있습니다. 손님이 “이번 주 토요일(5월 16일)”이라고 알려주었으니 날짜, 시각, 수량 중 아직 빠진 항목을 다시 골라 보세요.',
              quantity:
                '주문 수량은 이미 적혀 있습니다. 손님이 “레몬 홀케이크 1개”라고 밝혔으니 고정 수령 시간(12:00~18:00) 안내와 함께 물어볼 빠진 항목을 다시 골라 보세요.'
            },
            correctNotice:
              '정답입니다. 빠진 수령 시각(12:00~18:00 사이) 질문과 예약 미확정 조건이 함께 담긴 공손한 답장 초안이 완성되었습니다.',
            draftHeading: '완성된 답장 초안',
            draft:
              '안녕하세요. 5월 16일(토) 레몬 홀케이크 1개 문의 주셔서 감사합니다. 매장 수령은 12:00~18:00 사이에 가능하여, 희망하시는 수령 시각을 알려주시면 제작 가능 여부를 확인해 안내드리겠습니다. 현재는 예약 확정 전이며, 확인 후 확정 여부를 별도로 안내드립니다.'
          },
          {
            badge: '가상 문의 2 / 2, 같은 기준 그대로',
            heading: '둘째 손님 메시지',
            customer:
              '“안녕하세요. 다음 주 일요일(5월 24일) 오후 2시에 매장으로 찾으러 가려고 합니다. 당근 미니케이크 주문 가능할까요?”',
            prompt:
              '가게 기준을 다시 적을 필요 없이, 이번 문의에서 빠진 항목을 골라 답장을 완성해 보세요.',
            stepNotice:
              '둘째 가상 문의로 넘어왔습니다. 같은 가게 기준에서 이번에 빠진 항목을 골라 보세요.',
            answer: 'quantity',
            wrong: {
              date: '수령 날짜는 이미 적혀 있습니다. 손님이 “다음 주 일요일(5월 24일)”이라고 알려주었으니 아직 빠진 항목을 다시 골라 보세요.',
              time: '수령 시각은 이미 적혀 있습니다. 첫 문의와 달리 이번 손님은 수령 가능 시간(12:00~18:00) 안인 “오후 2시”를 적었으니 이번에 빠진 다른 항목을 골라 보세요.'
            },
            correctNotice:
              '정답입니다. 기준을 다시 입력하지 않고도 빠진 주문 수량 질문과 예약 미확정 안내가 담긴 둘째 답장 초안이 완성되었습니다.',
            draftHeading: '완성된 답장 초안',
            draft:
              '안녕하세요. 5월 24일(일) 오후 2시(수령 가능 시간 12:00~18:00 내) 당근 미니케이크 문의 주셔서 감사합니다. 주문하실 수량을 알려주시면 제작 가능 여부를 확인해 안내드리겠습니다. 현재는 예약 확정 전이며, 수량과 일정을 확인한 뒤 확정 여부를 별도로 안내드립니다.'
          }
        ],
        copyDraftBtn: '답장 초안 복사',
        nextBtn: '다음 문의',
        resetBtn: '다시하기',
        copyChoicesBtn: '선택 내역 복사',
        copiedNote: '클립보드에 복사했습니다.',
        doneEyebrow: '가상 사례 2건 연습 완료',
        doneTitle: '같은 가게 기준으로 두 번의 주문 문의 대응을 마쳤습니다',
        resetNotice: '첫 손님 문의로 돌아왔습니다. 빠진 항목을 다시 골라 보세요.',
        formatSummaryNote: function (firstTrail, secondTrail) {
          return (
            '본인 선택 기록 — 1차: ' +
            firstTrail +
            ' / 2차: ' +
            secondTrail +
            ' (가상 연습 사례이며 실제 발송되지 않습니다).'
          );
        },
        formatSummaryClip: function (firstTrail, secondTrail, draft1, draft2) {
          return [
            '[가상 케이크 주문 응대 연습 — 내 선택 기록]',
            '가게 기준: 수령 12:00~18:00 고정 / 날짜, 시각, 수량 확인 후 가능 여부 안내 (예약 확정은 별도)',
            '1차 문의 선택: ' + firstTrail,
            '1차 답장 초안: ' + draft1,
            '2차 문의 선택: ' + secondTrail,
            '2차 답장 초안: ' + draft2
          ].join('\n');
        }
      };

  function mountCopyAction(label, textToCopy, rowContainer, fallbackHost) {
    if (typeof copy !== 'function') return;
    const trigger = btn(
      label,
      function () {
        fallbackHost.textContent = '';
        try {
          Promise.resolve(copy(textToCopy, fallbackHost))
            .then(function () {
              if (
                !fallbackHost.childNodes.length &&
                !(fallbackHost.textContent && fallbackHost.textContent.trim())
              ) {
                const ok = el('p', 'sf-note', COPY_TEXT.copiedNote);
                ok.setAttribute('role', 'status');
                fallbackHost.appendChild(ok);
              }
            })
            .catch(function () {
              if (!fallbackHost.childNodes.length) {
                const ta = el('textarea', 'sf-result');
                ta.readOnly = true;
                ta.rows = 4;
                ta.value = textToCopy;
                fallbackHost.appendChild(ta);
                ta.focus();
                ta.select();
              }
            });
        } catch (_err) {
          if (!fallbackHost.childNodes.length) {
            const ta = el('textarea', 'sf-result');
            ta.readOnly = true;
            ta.rows = 4;
            ta.value = textToCopy;
            fallbackHost.appendChild(ta);
            ta.focus();
            ta.select();
          }
        }
      },
      'sf-btn sf-alt'
    );
    rowContainer.appendChild(trigger);
  }

  let stepIndex = 0;
  let picks = [[], []];
  let feedbackEl = null;

  const header = el('header');
  header.appendChild(el('p', 'sf-eyebrow', COPY_TEXT.eyebrow));
  header.appendChild(el('h2', 'sf-title', COPY_TEXT.title));
  header.appendChild(el('p', 'sf-lead', COPY_TEXT.lead));
  root.appendChild(header);

  const grid = el('div', 'sf-grid');
  root.appendChild(grid);

  const rulePanel = el('section', 'sf-panel');
  const ruleHeading = el('h3', 'sf-sub', COPY_TEXT.ruleTitle);
  ruleHeading.id = 'sf-cake-rule-heading';
  rulePanel.setAttribute('aria-labelledby', ruleHeading.id);
  const ruleBox = el('div', 'sf-result', COPY_TEXT.ruleBody);
  const ruleNote = el('p', 'sf-note', COPY_TEXT.ruleNoteFirst);
  rulePanel.appendChild(ruleHeading);
  rulePanel.appendChild(ruleBox);
  rulePanel.appendChild(ruleNote);
  grid.appendChild(rulePanel);

  const workPanel = el('section', 'sf-panel');
  const stepBadge = el('p', 'sf-eyebrow', COPY_TEXT.steps[0].badge);
  const stepHeading = el('h3', 'sf-sub', COPY_TEXT.steps[0].heading);
  stepHeading.id = 'sf-cake-step-heading';
  stepHeading.tabIndex = -1;
  workPanel.setAttribute('aria-labelledby', stepHeading.id);
  const customerBox = el('div', 'sf-result', COPY_TEXT.steps[0].customer);
  const choicePrompt = el('p', 'sf-note', COPY_TEXT.steps[0].prompt);
  choicePrompt.id = 'sf-cake-choice-prompt';

  const choiceRow = el('div', 'sf-row');
  choiceRow.setAttribute('role', 'group');
  choiceRow.setAttribute('aria-labelledby', choicePrompt.id);

  const choiceButtons = COPY_TEXT.choices.map(function (item) {
    const b = btn(
      item.label,
      function () {
        handleChoice(item.key);
      },
      'sf-btn sf-alt'
    );
    b.setAttribute('data-choice', item.key);
    b.setAttribute('aria-pressed', 'false');
    choiceRow.appendChild(b);
    return b;
  });

  const liveArea = el('div');
  liveArea.setAttribute('role', 'status');
  liveArea.setAttribute('aria-live', 'polite');

  const stepActionsRow = el('div', 'sf-row');
  stepActionsRow.hidden = true;
  const stepCopyFallback = el('div');

  workPanel.appendChild(stepBadge);
  workPanel.appendChild(stepHeading);
  workPanel.appendChild(customerBox);
  workPanel.appendChild(choicePrompt);
  workPanel.appendChild(choiceRow);
  workPanel.appendChild(liveArea);
  workPanel.appendChild(stepActionsRow);
  workPanel.appendChild(stepCopyFallback);
  grid.appendChild(workPanel);

  const donePanel = el('section', 'sf-panel');
  donePanel.hidden = true;
  const doneEyebrow = el('p', 'sf-eyebrow', COPY_TEXT.doneEyebrow);
  const doneHeading = el('h3', 'sf-sub', COPY_TEXT.doneTitle);
  doneHeading.id = 'sf-cake-done-heading';
  donePanel.setAttribute('aria-labelledby', doneHeading.id);
  const doneSummaryNote = el('p', 'sf-note');
  const doneActionsRow = el('div', 'sf-row');
  const doneCopyFallback = el('div');
  const feedbackSlot = el('div');

  donePanel.appendChild(doneEyebrow);
  donePanel.appendChild(doneHeading);
  donePanel.appendChild(doneSummaryNote);
  donePanel.appendChild(doneActionsRow);
  donePanel.appendChild(doneCopyFallback);
  donePanel.appendChild(feedbackSlot);
  root.appendChild(donePanel);

  function formatTrail(list, fallbackKey) {
    const keys = list.length ? list : [fallbackKey];
    return keys
      .map(function (k) {
        return COPY_TEXT.choiceMap[k] || k;
      })
      .join(' → ');
  }

  function updateStepView(announcement) {
    const current = COPY_TEXT.steps[stepIndex];
    stepBadge.textContent = current.badge;
    stepHeading.textContent = current.heading;
    customerBox.textContent = current.customer;
    choicePrompt.textContent = current.prompt;
    ruleNote.textContent =
      stepIndex === 0 ? COPY_TEXT.ruleNoteFirst : COPY_TEXT.ruleNoteSecond;

    choiceButtons.forEach(function (b) {
      b.setAttribute('aria-pressed', 'false');
    });

    stepActionsRow.textContent = '';
    stepActionsRow.hidden = true;
    stepCopyFallback.textContent = '';

    liveArea.textContent = '';
    if (announcement) {
      liveArea.appendChild(el('p', 'sf-note', announcement));
    }
  }

  function goNextStep() {
    stepIndex = 1;
    updateStepView(COPY_TEXT.steps[1].stepNotice);
    stepHeading.focus();
  }

  function resetAll() {
    stepIndex = 0;
    picks = [[], []];
    donePanel.hidden = true;
    doneActionsRow.textContent = '';
    doneCopyFallback.textContent = '';
    feedbackSlot.textContent = '';
    feedbackEl = null;

    updateStepView(COPY_TEXT.resetNotice);
    if (choiceButtons[0]) {
      choiceButtons[0].focus();
    }
  }

  function renderCompletion() {
    const firstTrail = formatTrail(picks[0], COPY_TEXT.steps[0].answer);
    const secondTrail = formatTrail(picks[1], COPY_TEXT.steps[1].answer);
    const summaryClip = COPY_TEXT.formatSummaryClip(
      firstTrail,
      secondTrail,
      COPY_TEXT.steps[0].draft,
      COPY_TEXT.steps[1].draft
    );

    doneSummaryNote.textContent = COPY_TEXT.formatSummaryNote(firstTrail, secondTrail);
    doneActionsRow.textContent = '';
    doneCopyFallback.textContent = '';

    const resetButton = btn(COPY_TEXT.resetBtn, resetAll, 'sf-btn sf-alt');
    resetButton.setAttribute('data-reset', '');
    doneActionsRow.appendChild(resetButton);

    mountCopyAction(
      COPY_TEXT.copyChoicesBtn,
      summaryClip,
      doneActionsRow,
      doneCopyFallback
    );

    if (!feedbackEl && typeof feedback === 'function') {
      const generated = feedback('solio');
      if (generated && generated.nodeType === 1) {
        feedbackEl = generated;
        feedbackSlot.appendChild(feedbackEl);
      }
    }

    donePanel.hidden = false;
  }

  function handleChoice(choiceKey) {
    const current = COPY_TEXT.steps[stepIndex];
    const stepHistory = picks[stepIndex];
    if (stepHistory[stepHistory.length - 1] !== choiceKey) {
      stepHistory.push(choiceKey);
    }

    choiceButtons.forEach(function (b) {
      const isSelected = b.getAttribute('data-choice') === choiceKey;
      b.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
    });

    liveArea.textContent = '';
    stepActionsRow.textContent = '';
    stepActionsRow.hidden = true;
    stepCopyFallback.textContent = '';

    if (choiceKey !== current.answer) {
      if (stepIndex === 1) {
        donePanel.hidden = true;
      }
      const reason = current.wrong[choiceKey] || '';
      liveArea.appendChild(el('div', 'sf-result', reason));
      return;
    }

    liveArea.appendChild(el('p', 'sf-note', current.correctNotice));
    liveArea.appendChild(el('p', 'sf-eyebrow', current.draftHeading));
    liveArea.appendChild(el('div', 'sf-result', current.draft));

    mountCopyAction(
      COPY_TEXT.copyDraftBtn,
      current.draft,
      stepActionsRow,
      stepCopyFallback
    );
    stepActionsRow.hidden = false;
    if (stepIndex === 0) {
      const nextButton = btn(COPY_TEXT.nextBtn, goNextStep, 'sf-btn');
      nextButton.setAttribute('data-next', '');
      stepActionsRow.appendChild(nextButton);
      stepActionsRow.hidden = false;
      return;
    }

    renderCompletion();
  }
})();
