import {
  REPLY_FEATURE, REPLY_CHANNELS, REPLY_SEND_NAMES, replyStage, replyHeadline, replyItems,
  replyPages, replyPending, replySummary, replyMailSend, replyOfficial, replySendBlock, replyTones,
} from '../office-auto-reply-model.mjs';
import { normBrief, briefConnSig } from './brief-model.mjs';
import { keepBriefExtras } from './brief-report.mjs';

export function createReplyScene(room, {
  FORM, schedule, items, pickOf, textOf, sendValues, sendAccount, dirty, setting,
}) {
  const { briefNeedsConnAsk, makeBriefConnKey, briefUnreadable, briefFollowupUnreadable } = room;
  const briefReportIds = new WeakMap();
  let briefReportSeq = 0, briefSceneRev = 0, briefSceneKey = '';
  const briefReportId = rep => {
    if (!rep || typeof rep !== 'object') return 0;
    let id = briefReportIds.get(rep);
    if (!id) {
      id = ++briefReportSeq;
      briefReportIds.set(rep, id);
    }
    return id;
  };

  /* 장면. task는 이 부서의 가장 새 답장 업무 */
  const scene = (task, { deptName = '', mailBriefOnly = false } = {}) => {
    const s = room.st.snap, stage = replyStage(s);
    const briefOnly = stage === 'ready' ? s?.brief?.only === true : Boolean(room.st.briefOnly || mailBriefOnly);
    const ch = briefOnly ? 'mail' : room.st.tab;
    const say = briefOnly && (stage === 'loading' || !s) ? '메일 보고를 불러오고 있습니다.' : replyHeadline(s);
    const base = { kind: REPLY_FEATURE, departmentId: room.st.departmentId, deptName, busy: room.st.busy, live: room.st.live, fieldSeq: room.st.fieldSeq, clear: { seq: room.st.clearSeq, names: room.st.clearNames }, stage, say, briefOnly };
    const focusCurrent = room.st.focusCurrent; room.st.focusCurrent = false;
    if (stage !== 'ready') { schedule(false); return base; }
    const list = briefOnly ? [] : items(), pick = briefOnly ? null : pickOf(list), shown = briefOnly ? 0 : replyItems(s, ch, false).length, pages = briefOnly ? [] : replyPages(s);
    const running = !briefOnly && (s.running === true || (!!task && ['queued', 'running'].includes(task.status)));
    schedule(running);
    // 초안이 하나도 없으면 붙여 넣기가 펼쳐져 있다
    const showHidden = briefOnly ? false : room.st.showHidden[ch], composeOpen = !briefOnly && !showHidden && (room.st.compose[ch] ?? shown === 0);
    const out = { ...base, focusCurrent, tab: ch, running, settingsOpen: briefOnly ? false : room.st.settings,
      tabs: briefOnly ? [] : REPLY_CHANNELS.map(([id, label]) => ({ id, label, count: replyPending(s, id) })), summary: briefOnly ? '' : replySummary(s, ch),
      showHidden, hiddenCount: briefOnly ? 0 : replyItems(s, ch, true).length,
      compose: { open: composeOpen, ...Object.fromEntries(FORM.map(k => [k, briefOnly ? '' : (room.st.form[ch][k] || '')])), pages: pages.filter(x => x.active).map(x => ({ id: x.id, label: `${x.platform} ${x.label}`.trim() })) },
      items: list.map(i => ({ id: i.id, sender: i.sender, where: i.where, line: i.subject || i.incoming.replace(/\s+/g, ' ').slice(0, 80), badge: i.badge, current: !!pick && pick.id === i.id })) };
    // 메일 탭의 공식 발송 연결 줄. 본체가 연결 판을 주지 않으면 없다(예전 화면 그대로)
    const ms = !briefOnly ? replyMailSend(s) : null;
    out.mailSend = !briefOnly && ch === 'mail' && ms ? { configured: ms.configured, connections: ms.connections.map(c => ({ ...c })) } : null;
    // 메일 탭의 메일 비서 보고. 스냅샷 실패로 옛 판이 남았을 때는 오래된 보고를 숨기되, 보고 전용 판에서는 일반 답장으로 풀리지 않게 유지한다
    out.briefConnect = null;
    const brief = ch === 'mail' && (briefOnly || room.st.misses === 0) ? normBrief(s.brief) : null;
    if (brief) {
      const allItems = brief.report?.items || [];
      const bItems = allItems.filter(i => String(i?.status || '').trim() !== '시험 메일');
      const fups = Array.isArray(brief.report?.followups) ? brief.report.followups : null;
      const bFilter = room.st.briefFilter ? String(room.st.briefFilter) : '';
      const salesKey = it => {
        const normClient = v => (typeof v === 'string' ? v.replace(/[\r\n\t]+/g, ' ').trim() : '');
        const placeholderRe = /^(?:미확인|거래처 미확인|고객 미확인|상대방 미상|거래처 미상|고객 미상|미상|원문에서 확인|원문 확인|확인 필요|알 수 없음)$/;
        const client = normClient(it?.client);
        if (client && !placeholderRe.test(client)) return client;
        const party = normClient(it?.party);
        return party && !placeholderRe.test(party) ? party : '';
      };
      const vis = bFilter === '치프 할 일'
        ? (fups ? fups.filter(i => !i.done) : [])
        : bFilter === '영업 비서'
          ? (fups
              ? fups
                  .filter(i => !i.done && (i.sales === '견적 문의' || i.sales === '협업 제안'))
                  .map((it, idx) => ({ it, idx, key: salesKey(it) }))
                  .sort((a, b) => {
                    if (a.key && !b.key) return -1;
                    if (!a.key && b.key) return 1;
                    if (a.key !== b.key) {
                      const cmp = a.key.localeCompare(b.key, 'ko');
                      return cmp !== 0 ? cmp : (a.key < b.key ? -1 : 1);
                    }
                    return a.idx - b.idx;
                  })
                  .map(x => x.it)
              : [])
          : bFilter === '후속 연락'
            ? (fups ? fups.filter(i => !i.done && i.chase === true) : [])
            : bFilter === '완료한 일'
              ? (fups ? fups.filter(i => i.done) : [])
              : bFilter === '시험 메일'
                ? allItems.filter(i => String(i?.status || '').trim() === '시험 메일')
                : bFilter
                  ? bItems.filter(i => {
                      const primary = String(i?.status || '참고').trim() || '참고';
                      return primary === bFilter || (Array.isArray(i?.tags) && i.tags.some(t => String(t || '').trim() === bFilter));
                    })
                  : bItems;
      const bPick = vis.find(i => i.id === room.st.briefId) || vis[0] || null;
      const discOk = briefOnly && room.st.briefDisconnect && brief.providers.some(p => p.id === room.st.briefDisconnect && (p.connected || p.reconnect || p.address));
      const safeBrief = keepBriefExtras(room, brief, room.st.snap?.brief);
      const connOk = briefOnly && room.st.briefConnect && Object.hasOwn(REPLY_SEND_NAMES, room.st.briefConnect)
        && !safeBrief.providers.some(p => p.id === room.st.briefConnect && !p.configured)
        && briefNeedsConnAsk(safeBrief) && makeBriefConnKey(safeBrief) === room.briefConnKey;
      if (safeBrief?.report && Object.hasOwn(safeBrief.report, 'notes')) {
        Object.defineProperty(safeBrief.report, 'notes', {
          value: safeBrief.report.notes,
          enumerable: false,
          configurable: true,
          writable: true,
        });
      }
      const nextBriefSceneKey = `${room.gen}:${briefReportId(room.st.snap?.brief?.report)}:${room.st.briefDraftScope || ''}:${safeBrief?.report?.localKey || ''}`;
      if (nextBriefSceneKey !== briefSceneKey) {
        briefSceneKey = nextBriefSceneKey;
        briefSceneRev += 1;
      }
      out.brief = safeBrief;
      out.briefSceneRev = briefSceneRev;
      out.briefOpen = briefOnly ? true : (room.st.briefOpen ?? Boolean(brief.report));
      out.briefId = bPick ? bPick.id : null;
      out.briefFilter = room.st.briefFilter;
      out.briefQuery = room.st.briefQuery;
      out.briefClear = room.st.briefClear;
      out.briefDisconnect = discOk ? room.st.briefDisconnect : null;
      out.briefConnect = connOk ? room.st.briefConnect : null;
      if (room.st.briefWeekDept !== room.st.departmentId) { room.st.briefWeek = {}; room.st.briefWeekDept = room.st.departmentId; }
      out.briefUnreadable = briefUnreadable();
      out.briefFollowupUnreadable = briefFollowupUnreadable();
      if (room.st.briefHold) {
        const sameScope = room.st.briefHold.dept === room.st.departmentId
          && room.st.briefFilter === '치프 할 일'
          && Boolean(bPick && !bPick.done && bPick.id === room.st.briefHold.id)
          && !out.briefDisconnect && !out.briefConnect
          && briefConnSig(room.st.snap?.brief) === room.st.briefHold.conn;
        const reloadedOk = !room.st.briefHold.busy && !room.st.busy && room.st.snap !== room.st.briefHold.snap && !out.briefFollowupUnreadable;
        if (!sameScope || reloadedOk) room.st.briefHold = null;
      }
      out.briefHold = room.st.briefHold
        ? { id: room.st.briefHold.id, act: room.st.briefHold.act, date: room.st.briefHold.date, busy: Boolean(room.st.busy && room.st.briefHold.busy) }
        : null;
      out.briefWeek = room.st.briefWeek;
      out.briefWeekScope = String(room.st.departmentId || '');
      out.briefNotice = room.st.live || '';
      out.briefCoachConfirm = Boolean(room.st.briefCoachConfirm);
      out.briefDraftLife = room.st.briefDraftLife;
    }
    if (!briefOnly && pick && !room.st.settings) {
      out.detail = { ...pick, text: textOf(pick), editable: ['pending', 'approved'].includes(pick.status) && !pick.uncertain && !pick.sending };
      if (pick.sending) out.detail.send = { state: 'sending', when: pick.tryWhen, provider: pick.tryProvider, from: pick.tryFrom, to: pick.tryTo };
      else if (pick.delivered) out.detail.send = { state: 'sent', when: pick.sentWhen, provider: pick.sentProvider, to: pick.sentTo };
      else if (pick.uncertain) out.detail.send = { state: 'uncertain', when: pick.tryWhen, provider: pick.tryProvider, from: pick.tryFrom, to: pick.tryTo };
      else if (room.st.confirm?.draftId === pick.id) {
        const c = room.st.confirm;
        out.detail.send = { state: 'confirm', to: c.to, subject: c.subject, block: '', via: c.name, from: c.fromAddress, summary: c.summary, accounts: [] };
      } else if (pick.channel === 'mail' && pick.status === 'approved' && replyOfficial(s)) {
        const v = sendValues(pick), from = sendAccount(pick), block = replySendBlock(pick) || (dirty(pick) ? '고친 글이 있습니다. 초안을 저장하고 다시 확인함으로 표시한 뒤 보내 주세요.' : '');
        out.detail.send = { state: 'form', to: v.to, subject: v.subject, block, via: from?.name || '', from: from?.address || '', provider: from?.provider || '',
          accounts: ms.usable.map(c => ({ provider: c.provider, label: `${c.name} (${c.address})` })) };
      }
    }
    if (room.st.settings) {
      const v = setting(ch), tones = replyTones(s);
      out.settings = { ...v, rules: [...v.rules], tones: tones.map(t => ({ id: t.id, name: t.name })), toneDesc: tones.find(t => t.id === v.tone)?.description || '',
        pages: ch === 'sns' ? pages : [], page: { platform: 'instagram', label: '', handle: '', ...room.st.page } };
    }
    return out;
  };
  return scene;
}
