import { fmtDateTime } from './format.mjs';

export function buildReplyGuidance({ sc, rep, el, num, btn, busy }, attachedLife) {
  let coachBlock = null;
  const rawCoach = rep.coach && typeof rep.coach === 'object' && !Array.isArray(rep.coach) && typeof rep.coach.on === 'boolean'
    ? rep.coach
    : null;
  if (rawCoach) {
    const coachOn = rawCoach.on === true;
    const coachConfirm = coachOn && Boolean(sc.briefCoachConfirm || attachedLife?.coachConfirm);
    const coachSummary = typeof rawCoach.summary === 'string' ? rawCoach.summary.trim() : '';
    const coachSamples = typeof rawCoach.samples === 'number' && Number.isFinite(rawCoach.samples) && rawCoach.samples >= 0
      ? Math.floor(rawCoach.samples)
      : 0;
    const coachBox = el('div', 'ar-brief-coach');
    coachBox.setAttribute('role', 'region');
    coachBox.setAttribute('aria-label', '내 답장 방식');
    coachBox.style.width = '100%';
    coachBox.style.maxWidth = '100%';
    coachBox.style.boxSizing = 'border-box';
    coachBox.style.padding = '10px 12px';
    coachBox.style.marginTop = '8px';
    coachBox.style.border = '1px solid rgba(128, 128, 128, 0.25)';

    const coachTop = el('div', 'ar-brief-coachhead');
    coachTop.style.display = 'flex';
    coachTop.style.flexWrap = 'wrap';
    coachTop.style.alignItems = 'center';
    coachTop.style.justifyContent = 'space-between';
    coachTop.style.gap = '6px 10px';

    const coachMeta = el('div', 'ar-brief-coachmeta');
    coachMeta.style.display = 'flex';
    coachMeta.style.flexWrap = 'wrap';
    coachMeta.style.alignItems = 'center';
    coachMeta.style.gap = '6px 8px';
    coachMeta.style.minWidth = '0';
    coachMeta.append(
      el('strong', 'ar-brief-kicker', '내 답장 방식'),
      el('span', coachOn ? 'ar-brief-mode' : 'ar-brief-stale', coachOn ? '켜짐' : '꺼짐')
    );
    const sampleStat = el('span', 'ar-brief-barstat');
    sampleStat.append(el('span', '', '표본 '), num(coachSamples + '건'));
    coachMeta.append(sampleStat);

    const coachBtn = btn(
      coachOn ? '끄고 초기화' : '배우기',
      'ar-brief-coach',
      coachOn ? 'off' : 'on',
      coachOn ? 'oss-ghost' : 'oss-ghost ar-brief-accent',
      busy || coachConfirm
    );
    coachTop.append(coachMeta, coachBtn);
    coachBox.append(coachTop);

    if (coachConfirm) {
      const confirmWrap = el('div', 'ar-brief-coach-confirm');
      confirmWrap.style.marginTop = '8px';
      confirmWrap.style.padding = '8px 10px';
      confirmWrap.style.border = '1px solid rgba(128, 128, 128, 0.25)';
      const confirmMsg = el('p', 'ar-brief-privacy', '내 답장 방식을 끄고 학습 내용을 초기화할까요?');
      confirmMsg.style.margin = '0 0 6px';
      confirmMsg.style.overflowWrap = 'anywhere';
      const confirmActs = el('div', 'ar-brief-clearacts');
      confirmActs.style.display = 'flex';
      confirmActs.style.flexWrap = 'wrap';
      confirmActs.style.gap = '6px 8px';
      confirmActs.append(
        btn('확인', 'ar-brief-coach', 'confirm', 'oss-ghost ar-brief-accent', busy),
        btn('취소', 'ar-brief-coach', 'cancel', 'oss-ghost', busy)
      );
      confirmWrap.append(confirmMsg, confirmActs);
      coachBox.append(confirmWrap);
    }

    const coachGuide = el(
      'p',
      'ar-brief-privacy',
      '켜면 이 PC의 다음 7일 보고부터 보낸 답장의 반복 어투와 순서만 참고하며, 끄면 학습 내용을 초기화합니다.'
    );
    coachGuide.style.margin = '6px 0 0';
    coachGuide.style.overflowWrap = 'anywhere';
    coachBox.append(coachGuide);

    if (coachSummary) {
      const coachSumEl = el('p', 'ar-brief-detsum', coachSummary);
      coachSumEl.style.margin = '6px 0 0';
      coachSumEl.style.overflowWrap = 'anywhere';
      coachSumEl.style.wordBreak = 'break-word';
      coachBox.append(coachSumEl);
    }
    if (coachSamples === 0) {
      const noSampleEl = el('p', 'ar-brief-privacy', '학습된 표본이 없습니다. 서로 다른 대화의 유효한 답장 3건부터 학습합니다.');
      noSampleEl.style.margin = '6px 0 0';
      noSampleEl.style.overflowWrap = 'anywhere';
      coachBox.append(noSampleEl);
    } else if (coachSamples < 3 && !coachSummary) {
      const moreSampleEl = el('p', 'ar-brief-privacy', '서로 다른 대화의 유효한 답장 3건부터 학습합니다.');
      moreSampleEl.style.margin = '6px 0 0';
      moreSampleEl.style.overflowWrap = 'anywhere';
      coachBox.append(moreSampleEl);
    }
    coachBlock = coachBox;
  }
  return coachBlock;
}

export function buildLongWait({ rep, el, num, btn, busy }, makeEditableDraft) {
  let lwBlock = null;
  const rawLw = rep.longWait && typeof rep.longWait === 'object' && !Array.isArray(rep.longWait)
    && (rep.longWait.partial === true || Array.isArray(rep.longWait.items))
    ? rep.longWait
    : null;
  if (rawLw) {
    const lwPartial = rawLw.partial === true;
    const lwItems = lwPartial || !Array.isArray(rawLw.items)
      ? []
      : rawLw.items.filter(x => x && typeof x === 'object' && !Array.isArray(x));
    const lwBox = el('details', 'ar-brief-longwait');
    if (typeof lwBox.setAttribute === 'function') lwBox.setAttribute('open', '');
    lwBox.open = true;
    lwBox.style.width = '100%';
    lwBox.style.maxWidth = '100%';
    lwBox.style.boxSizing = 'border-box';
    lwBox.style.padding = '10px 12px';
    lwBox.style.marginTop = '8px';
    lwBox.style.border = '1px solid rgba(128, 128, 128, 0.25)';

    const lwSum = el('summary', 'ar-brief-longwaitsum');
    lwSum.style.display = 'flex';
    lwSum.style.flexWrap = 'wrap';
    lwSum.style.alignItems = 'center';
    lwSum.style.gap = '6px 8px';
    lwSum.style.cursor = 'pointer';
    lwSum.append(el('strong', 'ar-brief-kicker', '장기 미회신'));
    if (!lwPartial) {
      lwSum.append(num(lwItems.length + '건', lwItems.length > 0 ? 'is-need' : ''));
    }
    if (typeof HTMLDetailsElement === 'undefined' || !(lwBox instanceof HTMLDetailsElement)) {
      lwSum.tabIndex = 0;
      const toggleLw = () => {
        const isOpen = lwBox.open === true || (typeof lwBox.hasAttribute === 'function' && lwBox.hasAttribute('open'));
        if (!isOpen) {
          if (typeof lwBox.setAttribute === 'function') lwBox.setAttribute('open', '');
          lwBox.open = true;
        } else {
          if (typeof lwBox.removeAttribute === 'function') lwBox.removeAttribute('open');
          lwBox.open = false;
        }
      };
      lwSum.addEventListener('click', e => {
        e.preventDefault();
        toggleLw();
      });
      lwSum.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleLw();
        }
      });
    }
    lwBox.append(lwSum);

    if (lwPartial) {
      const holdNote = el('p', 'ar-brief-privacy', '기록을 모두 읽지 못해 연락 추천을 보류했습니다.');
      holdNote.style.margin = '6px 0 0';
      holdNote.style.overflowWrap = 'anywhere';
      lwBox.append(holdNote);
    } else {
      const lwNote = el(
        'p',
        'ar-brief-privacy',
        lwItems.length === 0
          ? '최근 7일을 제외한 30일 내 견적과 제안입니다.'
          : '최근 7일을 제외한 30일 내 견적과 제안입니다. 이 대화에서 회신 미확인 상태이므로 다른 경로로 이미 답이 왔는지 먼저 확인해 주세요.'
      );
      lwNote.style.margin = '6px 0 0';
      lwNote.style.overflowWrap = 'anywhere';
      lwBox.append(lwNote);

      if (lwItems.length === 0) {
        const lwEmpty = el('p', 'ar-brief-privacy', '장기 미회신 항목이 없습니다.');
        lwEmpty.style.margin = '6px 0 0';
        lwBox.append(lwEmpty);
      } else {
        const lwList = el('ul', 'ar-brief-longwaitlist');
        lwList.style.listStyle = 'none';
        lwList.style.margin = '8px 0 0';
        lwList.style.padding = '0';
        lwList.style.maxWidth = '100%';
        for (const rawIt of lwItems) {
          const lwId = String(rawIt.id ?? '');
          const lwParty = String(rawIt.party ?? '').trim();
          const lwSubject = String(rawIt.subject ?? '').trim();
          const lwDate = String(rawIt.date ?? '').trim();
          const lwCanOpen = rawIt.canOpen === true;
          const lwSuggest = typeof rawIt.suggestion === 'string' && rawIt.suggestion.trim()
            ? rawIt.suggestion.replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '')
            : '';

          const li = el('li', 'ar-brief-longwaititem');
          li.style.padding = '8px 0';
          li.style.borderTop = '1px solid rgba(128, 128, 128, 0.2)';
          li.style.maxWidth = '100%';
          li.style.boxSizing = 'border-box';

          const itemTop = el('div', 'ar-brief-longwaittop');
          itemTop.style.display = 'flex';
          itemTop.style.flexWrap = 'wrap';
          itemTop.style.alignItems = 'center';
          itemTop.style.justifyContent = 'space-between';
          itemTop.style.gap = '4px 8px';

          const itemMeta = el('div', 'ar-brief-longwaitmeta');
          itemMeta.style.display = 'flex';
          itemMeta.style.flexWrap = 'wrap';
          itemMeta.style.alignItems = 'center';
          itemMeta.style.gap = '4px 8px';
          itemMeta.style.minWidth = '0';
          itemMeta.append(el('span', 'ar-brief-st', '이 대화에서 회신 미확인'));
          const partyEl = el('strong', 'ar-brief-party', lwParty || '상대 미확인');
          partyEl.style.overflowWrap = 'anywhere';
          partyEl.style.wordBreak = 'break-word';
          itemMeta.append(partyEl);
          if (lwDate) itemMeta.append(num(fmtDateTime(lwDate), 'ar-brief-date'));
          itemTop.append(itemMeta);

          if (lwCanOpen && lwId) {
            itemTop.append(btn('원문 보기', 'ar-brief-open', lwId, 'oss-ghost', busy));
          }

          const subjEl = el('p', 'ar-brief-detsubj', lwSubject || '(제목 없음)');
          subjEl.style.margin = '4px 0 0';
          subjEl.style.overflowWrap = 'anywhere';
          subjEl.style.wordBreak = 'break-word';
          li.append(itemTop, subjEl);

          if (lwSuggest) {
            const draftTitle = `${lwParty || lwSubject || '장기 미회신'} 연락 초안`;
            const lwDraftId = String(lwId || JSON.stringify([lwDate, lwParty, lwSubject]));
            li.append(makeEditableDraft(draftTitle, lwSuggest, 'longwait', lwDraftId));
          }
          lwList.append(li);
        }
        lwBox.append(lwList);
      }
    }
    lwBlock = lwBox;
  }
  return lwBlock;
}
