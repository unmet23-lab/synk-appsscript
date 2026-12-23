import {
  sortSalesFollowups, normSales, itemStatuses, displayBadges, isFollowupDone,
  statusTone, normPreference, isTestMail, normClient, fmtShortDate, salesClientKey,
} from './format.mjs';
import { appendMessageDetail, appendClassification } from './detail.mjs';
import { appendDetailActions } from './detail-actions.mjs';

export function buildMailList(sec, view, summary, { editor, attachedLife, weekHolder, isStaleReport, invalidOriginals }) {
  const { sc, rep, brief, el, btn, num, jelly } = view;
  const { todoItems, doneItems, testItems, items, hasFollowups, byStatus, originals } = summary;
  /* 전체(빈 문자열 arg) 및 상태별 필터 */
  const salesItems = sortSalesFollowups(todoItems.filter(it => Boolean(normSales(it?.sales))));
  const chaseItems = todoItems.filter(it => it?.chase === true);
  const curFilter = sc.briefFilter ? String(sc.briefFilter) : '';
  const isFollowupFilter = curFilter === '치프 할 일' || curFilter === '영업 비서' || curFilter === '후속 연락' || curFilter === '완료한 일';
  const isSpecialFilter = (hasFollowups && isFollowupFilter) || curFilter === '시험 메일';
  if (curFilter && !isSpecialFilter && !byStatus.has(curFilter)) byStatus.set(curFilter, 0);
  const filterItems = [['전체', '', rep.partial && !items.length ? null : items.length, false]];
  if (hasFollowups) {
    filterItems.push(
      ['치프 할 일', '치프 할 일', todoItems.length, false],
      ['영업 비서', '영업 비서', salesItems.length, false],
      ['후속 연락', '후속 연락', chaseItems.length, false],
      ['완료한 일', '완료한 일', doneItems.length, false]
    );
  }
  for (const [st, cnt] of byStatus.entries()) {
    if (rep.originals == null && cnt === 0 && st !== curFilter && (st === '직접 처리' || st === '회신 선택')) continue;
    filterItems.push([st, st, rep.partial && cnt === 0 ? null : cnt, false]);
  }
  if (testItems.length > 0 || curFilter === '시험 메일') {
    filterItems.push(['시험 메일', '시험 메일', rep.partial && !testItems.length ? null : testItems.length, false]);
  }
  const filterTrack = jelly('상태별 필터', filterItems, curFilter, 'ar-brief-filter');
  filterTrack.classList.add('ar-brief-filters');
  sec.append(filterTrack);
  if (hasFollowups) {
    const dueSay = brief.on
      ? '기한이 명시된 업무는 3일 전, 하루 전, 당일에 알려드립니다.'
      : '정기 보고를 켜면 마감 3일 전과 하루 전, 당일에 알려드립니다.';
    sec.append(el('p', 'ar-brief-privacy', '같은 메일함을 연결해 두면 7일이 지나도 할 일이 남습니다. 메일을 참고로 바꾸면 그 메일의 요청은 완료로 세지 않고 목록에서 뺍니다. ' + dueSay));
  }

  const filtered = curFilter === '치프 할 일'
    ? (hasFollowups ? todoItems : [])
    : curFilter === '영업 비서'
      ? (hasFollowups ? salesItems : [])
      : curFilter === '후속 연락'
        ? (hasFollowups ? chaseItems : [])
        : curFilter === '완료한 일'
          ? (hasFollowups ? doneItems : [])
          : curFilter === '시험 메일'
            ? testItems
            : curFilter
              ? items.filter(it => itemStatuses(it).includes(curFilter))
              : items;

  if (!filtered.length) {
    const emptyBox = el('div', 'ar-brief-empty');
    if (curFilter === '치프 할 일') {
      emptyBox.append(el('p', '', '남아 있는 치프 할 일이 없습니다.'));
      if (items.length) emptyBox.append(btn('전체 목록 보기', 'ar-brief-filter', '', 'oss-ghost'));
    } else if (curFilter === '영업 비서') {
      emptyBox.append(el('p', '', '남아 있는 영업 비서 할 일이 없습니다.'));
      if (todoItems.length) emptyBox.append(btn('치프 할 일 보기', 'ar-brief-filter', '치프 할 일', 'oss-ghost'));
      else if (items.length) emptyBox.append(btn('전체 목록 보기', 'ar-brief-filter', '', 'oss-ghost'));
    } else if (curFilter === '후속 연락') {
      emptyBox.append(el('p', '', '3일 이상 기다리는 후속 연락 할 일이 없습니다.'));
      if (todoItems.length) emptyBox.append(btn('치프 할 일 보기', 'ar-brief-filter', '치프 할 일', 'oss-ghost'));
      else if (items.length) emptyBox.append(btn('전체 목록 보기', 'ar-brief-filter', '', 'oss-ghost'));
    } else if (curFilter === '완료한 일') {
      emptyBox.append(el('p', '', '완료한 일이 없습니다.'));
      if (items.length) emptyBox.append(btn('전체 목록 보기', 'ar-brief-filter', '', 'oss-ghost'));
    } else if (!curFilter || (!items.length && curFilter !== '시험 메일')) {
      emptyBox.append(el('p', '', rep.partial ? '일부 메일만 확인되어 표시할 항목이 없습니다. 다시 조회해 주세요.' : '조회된 기간에 정리할 메일이 없습니다.'));
      if (todoItems.length) emptyBox.append(btn('치프 할 일 보기', 'ar-brief-filter', '치프 할 일', 'oss-ghost'));
    } else {
      emptyBox.append(el('p', '', rep.partial ? `확인된 메일 중 '${curFilter}' 상태가 없습니다.` : `'${curFilter}' 상태의 메일이 없습니다.`));
      emptyBox.append(btn('전체 목록 보기', 'ar-brief-filter', '', 'oss-ghost'));
    }
    sec.append(emptyBox);
    return [sec];
  }

  const active = (sc.briefId != null && sc.briefId !== '' && filtered.find(it => String(it?.id) === String(sc.briefId))) || filtered[0];

  /* 좌측 목록(독립 스크롤) + 우측 선택 상세(독립 스크롤) */
  const grid = el('div', 'ar-brief-grid');
  const listWrap = el('div', 'ar-brief-listwrap');
  listWrap.setAttribute('role', 'region');
  listWrap.setAttribute('aria-label', '정리된 메일 목록');

  listWrap.addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = Array.from(listWrap.querySelectorAll('.ar-brief-row'));
    const idx = rows.indexOf(e.target);
    if (idx < 0) return;
    e.preventDefault();
    const next = rows[e.key === 'ArrowDown' ? Math.min(rows.length - 1, idx + 1) : Math.max(0, idx - 1)];
    if (next) next.focus();
  });

  const makeRow = (it, hideParty) => {
    const li = el('li', 'ar-brief-li');
    const isSel = active && String(it?.id) === String(active.id);
    const rowBtn = btn('', 'ar-brief-pick', it?.id ?? '', 'ar-brief-row' + (isSel ? ' is-active' : ''));
    if (isSel) rowBtn.setAttribute('aria-current', 'true');

    const topLine = el('span', 'ar-brief-rowtop');
    const rowBadges = displayBadges(it, isFollowupFilter);
    for (const stText of rowBadges) {
      const tone = isFollowupFilter && isFollowupDone(it) ? '' : statusTone(stText);
      topLine.append(el('span', ('ar-brief-st ' + tone).trim(), stText));
    }
    const rowPref = normPreference(it, isFollowupFilter);
    if (rowPref === 'high' || rowPref === 'low') {
      topLine.append(el('span', 'ar-brief-cat ar-brief-prefbadge', rowPref === 'high' ? '중요' : '덜 중요'));
    }
    const clientText = !isTestMail(it) ? normClient(it?.client) : '';
    const partyText = String(it?.party || '').trim();
    if (clientText && !/^(?:미확인|거래처 미확인|고객 미확인|상대방 미상|거래처 미상|고객 미상|미상|원문에서 확인|원문 확인|확인 필요|알 수 없음)$/.test(clientText)) {
      if (!hideParty && partyText && !/^(?:미확인|거래처 미확인|고객 미확인|상대방 미상|거래처 미상|고객 미상|미상|원문에서 확인|원문 확인|확인 필요|알 수 없음)$/.test(partyText) && partyText !== clientText) {
        topLine.append(el('span', 'ar-brief-party', partyText));
      }
      topLine.append(el('span', 'ar-brief-party', clientText));
    } else if (!hideParty) {
      topLine.append(el('span', 'ar-brief-party', partyText || (isFollowupFilter ? '원문에서 확인' : '거래처 미확인')));
    }
    if (it?.deadline) topLine.append(el('span', 'ar-brief-due', '기한 ' + it.deadline));
    if (it?.date) topLine.append(num(fmtShortDate(it.date), 'ar-brief-date'));

    const subjLine = el('span', 'ar-brief-subj', it?.subject || '(제목 없음)');
    const sumLine = el('span', 'ar-brief-sumline', it?.summary || '요약 없음');
    rowBtn.append(topLine, subjLine, sumLine);
    rowBtn.addEventListener('click', () => {
      const doc = sec.ownerDocument;
      const win = doc?.defaultView;
      if (win && win.innerWidth <= 820) {
        win.setTimeout(() => (doc.querySelector('#portal-entry .ar .ar-brief-detail') || doc.querySelector('.ar-brief-detail'))?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 20);
      }
    });
    li.append(rowBtn);
    return li;
  };

  if (rep.grouped && !isFollowupFilter) {
    const groups = new Map();
    for (const it of filtered) {
      const partyName = String(it?.party || '').trim() || '기타 거래처';
      if (!groups.has(partyName)) groups.set(partyName, []);
      groups.get(partyName).push(it);
    }
    for (const [partyName, groupItems] of groups.entries()) {
      const grp = el('div', 'ar-brief-group');
      const gHead = el('div', 'ar-brief-ghead');
      gHead.append(el('strong', 'ar-brief-gname', partyName), num(groupItems.length + '건', 'ar-brief-gcnt'));
      const ul = el('ul', 'ar-brief-list');
      for (const it of groupItems) ul.append(makeRow(it, true));
      grp.append(gHead, ul);
      listWrap.append(grp);
    }
  } else if (curFilter === '영업 비서') {
    const groups = new Map();
    for (const it of filtered) {
      const clientName = salesClientKey(it) || '고객 미확인';
      if (!groups.has(clientName)) groups.set(clientName, []);
      groups.get(clientName).push(it);
    }
    if (groups.size > 1) {
      for (const [clientName, groupItems] of groups.entries()) {
        const grp = el('div', 'ar-brief-group');
        const gHead = el('div', 'ar-brief-ghead');
        gHead.append(el('strong', 'ar-brief-gname', clientName), num(groupItems.length + '건', 'ar-brief-gcnt'));
        const ul = el('ul', 'ar-brief-list');
        for (const it of groupItems) ul.append(makeRow(it, false));
        grp.append(gHead, ul);
        listWrap.append(grp);
      }
    } else {
      const ul = el('ul', 'ar-brief-list');
      for (const it of filtered) ul.append(makeRow(it, false));
      listWrap.append(ul);
    }
  } else {
    const ul = el('ul', 'ar-brief-list');
    for (const it of filtered) ul.append(makeRow(it, false));
    listWrap.append(ul);
  }

  const detail = el('div', 'ar-brief-detail');
  detail.setAttribute('role', 'region');
  detail.setAttribute('aria-label', '선택한 메일 상세');

  if (active) {
    const selection = { active, curFilter, isFollowupFilter, detail };
    appendMessageDetail(selection, view, originals, invalidOriginals, editor);
    appendClassification(selection, view, weekHolder, isStaleReport);
    appendDetailActions(selection, view, attachedLife);
  }

  const makeJump = (label, getTarget) => {
    const b = el('button', 'ar-brief-jump', label);
    b.type = 'button';
    b.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      const target = getTarget();
      if (!target) return;
      target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return b;
  };
  if (active) {
    listWrap.setAttribute('tabindex', '-1');
    detail.setAttribute('tabindex', '-1');
    const jumpBar = el('div', 'ar-brief-jumpbar');
    jumpBar.append(el('span', 'ar-brief-jumplab', '선택: ' + (active.subject || '(제목 없음)')), makeJump('상세로 이동', () => detail));
    listWrap.prepend(jumpBar);
    detail.prepend(makeJump('목록으로 이동', () => listWrap));
  }

  grid.append(listWrap, detail);
  sec.append(grid);
  return [sec];
}
