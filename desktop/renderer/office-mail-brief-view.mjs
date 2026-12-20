/* 「자동 답장 비서」 안의 메일 비서 보고 패널.
   검정 방 1px 헤어라인 위계를 따르고 모든 데이터는 textContent로만 그린다.
   조회 아래에 liveSpot() 하나를 두고 상세 버튼 아래에는 aria-hidden 안내로 같은 글을 표시한다. */

import { isTestMail, tallyItems } from './office-mail-brief/format.mjs';
import { buildBriefHeader } from './office-mail-brief/header.mjs';
import { getDraftState } from './office-mail-brief/draft-state.mjs';
import { createDraftEditor } from './office-mail-brief/draft-editor.mjs';
import { buildReplyGuidance, buildLongWait } from './office-mail-brief/reply-guidance.mjs';
import { summarizeReport, appendReportHeader, appendAgenda, appendChanges } from './office-mail-brief/report.mjs';
import { appendCalendar } from './office-mail-brief/calendar.mjs';
import { appendWeek, appendContacts, appendIssues } from './office-mail-brief/week.mjs';
import { buildMailList } from './office-mail-brief/mail-list.mjs';

export function mailBriefParts(K, sc) {
  if (!sc || !sc.brief) return [];
  const { el, btn, num, jelly } = K;
  const brief = sc.brief;
  const only = brief.only === true || sc.briefOnly === true;
  const providers = Array.isArray(brief.providers) ? brief.providers : [];
  const activeConnected = only ? (providers.length ? providers.some(p => p.connected && !p.reconnect) : !!brief.connected) : !!brief.connected;
  const needsReconnect = only && !activeConnected && providers.some(p => p.reconnect);
  const rep = brief.report || null;
  const busy = !!sc.busy;
  const view = { el, btn, num, jelly, sc, brief, only, providers, activeConnected, needsReconnect, rep, busy };
  const drafts = getDraftState(K, view);

  /* 접힌 상태: 기존 답장 화면을 가리지 않는 한 줄 진입 바 */
  if (!only && !sc.briefOpen) {
    const bar = el('section', 'ar-brief ar-brief-closed');
    bar.setAttribute('aria-label', '메일 비서');
    const row = el('div', 'ar-brief-bar');
    const info = el('div', 'ar-brief-barinfo');
    info.append(el('strong', 'ar-brief-kicker', '메일 비서'));

    if (rep) {
      const items = (Array.isArray(rep.items) ? rep.items : []).filter(it => !isTestMail(it));
      const { urgent, need, direct, wait } = tallyItems(items);
      const summary = el('span', 'ar-brief-bartext');
      summary.append(el('span', '', rep.title || rep.period || '최근 보고'));
      for (const [lab, cnt, cls] of [['긴급', urgent, urgent > 0 ? 'is-urgent' : ''], ['답장 필요', need, need > 0 ? 'is-need' : ''], ['직접 처리', direct, direct > 0 ? 'is-need' : ''], ['회신 대기', wait, '']]) {
        if ((rep.partial || (rep.originals == null && lab === '직접 처리')) && cnt === 0) continue;
        const cell = el('span', 'ar-brief-barstat');
        cell.append(el('span', '', lab), num(cnt + '건', cls));
        summary.append(cell);
      }
      if (rep.partial) summary.append(el('span', 'ar-brief-stale', '일부 조회'));
      if (brief.error) summary.append(el('span', 'ar-brief-stale', '지난 결과'));
      info.append(summary);
    } else if (!brief.connected) {
      info.append(el('span', 'ar-brief-bartext', '사무실에서 메일함을 연결하면 중요 메일과 답장할 건을 정리합니다.'));
    } else {
      info.append(el('span', 'ar-brief-bartext', '최근 메일에서 긴급 문의와 답장할 건을 추려 봅니다.'));
    }

    const openBtn = btn('메일 비서 열기', 'ar-brief-toggle', '', 'oss-ghost ar-brief-accent');
    openBtn.setAttribute('aria-expanded', 'false');
    row.append(info, openBtn);
    bar.append(row);
    return [bar];
  }

  const sec = buildBriefHeader(K, view);
  if (!rep) {
    if (busy || activeConnected) {
      const empty = el('div', 'ar-brief-empty');
      empty.append(el('p', '', busy ? '요청을 처리하고 있습니다.' : '저장된 보고서가 없습니다. 최근 7일 정리나 빠른 조회로 시작해 보세요.'));
      sec.append(empty);
    }
    return [sec];
  }

  const editor = createDraftEditor(view, drafts);
  const coachBlock = buildReplyGuidance(view, drafts.attachedLife);
  const lwBlock = buildLongWait(view, editor.makeEditableDraft);
  const summary = summarizeReport(rep);
  const header = appendReportHeader(sec, view, summary);
  appendCalendar(sec, view, summary, drafts);
  appendAgenda(sec, view, summary.todoItems);
  if (coachBlock) sec.append(coachBlock);
  if (lwBlock) sec.append(lwBlock);

  appendChanges(sec, view, header);
  const weekHolder = appendWeek(sec, view);
  appendContacts(sec, view, summary.items, weekHolder);
  const invalidOriginals = appendIssues(sec, view, summary.originals);
  return buildMailList(sec, view, summary, {
    editor, attachedLife: drafts.attachedLife, weekHolder, isStaleReport: header.isStaleReport, invalidOriginals,
  });
}
