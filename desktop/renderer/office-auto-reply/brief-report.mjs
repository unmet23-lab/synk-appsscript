import { REPLY_FEATURE } from '../office-auto-reply-model.mjs';
import {
  normBriefLongWait, normBriefCoach, normBriefHandoff, normBriefChanges, normBriefAttachments,
  normBriefRestorable, VALID_BRIEF_CORRECTIONS, BRIEF_RESTORE_UUID_RE, isBriefIsoDay,
  briefConnSig, tagBriefLife,
} from './brief-model.mjs';
import { attachCalendar } from './calendar.mjs';

export function keepBriefExtras(room, b, raw) {
  const { call } = room;
  if (!b || typeof b !== 'object' || !b.report || typeof b.report !== 'object') return b;
  const rawRep = raw && typeof raw === 'object' && raw.report && typeof raw.report === 'object' ? raw.report : null;
  const rawItems = Array.isArray(rawRep?.items) ? rawRep.items : [];
  const rawFollowups = Array.isArray(rawRep?.followups) ? rawRep.followups : [];
  const findRaw = (list, it, idx) => {
    const atIdx = list[idx];
    if (atIdx && typeof atIdx === 'object' && String(atIdx.id ?? '') === String(it?.id ?? '')) return atIdx;
    const id = String(it?.id ?? '');
    return id ? list.find(r => r && typeof r === 'object' && String(r.id ?? '') === id) || null : null;
  };
  const nextRep = { ...b.report };
  delete nextRep.changes;
  delete nextRep.attachments;
  delete nextRep.restorable;
  delete nextRep.fileCheck;
  const chg = normBriefChanges(b.report.changes !== undefined ? b.report.changes : rawRep?.changes);
  if (chg) nextRep.changes = chg;
  const att = normBriefAttachments(b.report.attachments !== undefined ? b.report.attachments : rawRep?.attachments);
  if (att) nextRep.attachments = att;
  const rst = normBriefRestorable(rawRep?.restorable, b.report.items);
  if (rst) nextRep.restorable = rst;
  const fc = typeof rawRep?.fileCheck === 'boolean' ? rawRep.fileCheck : b.report.fileCheck;
  if (typeof fc === 'boolean') nextRep.fileCheck = fc;
  delete nextRep.longWait;
  delete nextRep.coach;
  const lw = normBriefLongWait(b.report.longWait !== undefined ? b.report.longWait : rawRep?.longWait);
  if (lw) nextRep.longWait = lw;
  const coach = normBriefCoach(b.report.coach !== undefined ? b.report.coach : rawRep?.coach);
  if (coach) nextRep.coach = coach;
  delete nextRep.localKey;
  delete nextRep.notes;
  const VALID_BRIEF_NOTE_KINDS = new Set(['suggestion', 'personal', 'longwait', 'handoff:quote', 'handoff:order']);
  const rawLocalKey = b.report.localKey !== undefined ? b.report.localKey : rawRep?.localKey;
  const rawNotes = b.report.notes !== undefined ? b.report.notes : rawRep?.notes;
  if (typeof rawLocalKey === 'string' && /^[0-9a-f]{64}$/i.test(rawLocalKey) && Array.isArray(rawNotes)) {
    const clampNote = raw => {
      let t = raw.replace(/\r\n?/g, '\n');
      if (t.length > 4000) {
        t = t.slice(0, 4000);
        const lastCode = t.charCodeAt(3999);
        if (lastCode >= 0xd800 && lastCode <= 0xdbff) t = t.slice(0, 3999);
      }
      return t;
    };
    const prevBrief = room.st.snap?.brief;
    const prevRep = prevBrief?.report;
    let sameDept = true;
    if (typeof room.st.briefDraftScope === 'string' && room.st.briefDraftScope) {
      try {
        const parsed = JSON.parse(room.st.briefDraftScope);
        if (Array.isArray(parsed) && parsed.length > 0) sameDept = parsed[0] === String(room.st.departmentId ?? '');
      } catch {}
    }
    const bestByToken = new Map();
    if (
      sameDept && prevBrief && prevRep && prevRep.localKey === rawLocalKey && Array.isArray(prevRep.notes)
      && briefConnSig(prevBrief) === briefConnSig(b)
      && (Number(prevRep.at) || 0) === (Number(b.report.at) || 0)
      && String(prevRep.period ?? '') === String(b.report.period ?? '')
      && String(prevRep.title ?? '') === String(b.report.title ?? '')
    ) {
      for (const pn of prevRep.notes) {
        if (!pn || typeof pn !== 'object' || !VALID_BRIEF_NOTE_KINDS.has(pn.kind)) continue;
        if (typeof pn.token !== 'string' || !/^[0-9a-f]{64}$/i.test(pn.token)) continue;
        if (typeof pn.version !== 'number' || !Number.isSafeInteger(pn.version) || pn.version < 0) continue;
        if (pn.text !== undefined && pn.text !== null && typeof pn.text !== 'string') continue;
        const tk = JSON.stringify([pn.kind, pn.token]);
        const cur = bestByToken.get(tk);
        if (!cur || pn.version > cur.version) {
          bestByToken.set(tk, { version: pn.version, hasText: typeof pn.text === 'string', text: typeof pn.text === 'string' ? clampNote(pn.text) : undefined, fromPrev: true });
        }
      }
    }
    const seenNotes = new Set();
    const rawList = [];
    for (const n of rawNotes) {
      if (!n || typeof n !== 'object' || Array.isArray(n)) continue;
      if (typeof n.id !== 'string' || !n.id || !VALID_BRIEF_NOTE_KINDS.has(n.kind)) continue;
      if (typeof n.token !== 'string' || !/^[0-9a-f]{64}$/i.test(n.token)) continue;
      if (typeof n.version !== 'number' || !Number.isSafeInteger(n.version) || n.version < 0) continue;
      if (n.text !== undefined && n.text !== null && typeof n.text !== 'string') continue;
      const nk = JSON.stringify([n.kind, n.id]);
      if (seenNotes.has(nk)) continue;
      seenNotes.add(nk);
      const tk = JSON.stringify([n.kind, n.token]);
      const cur = bestByToken.get(tk);
      if (!cur || n.version > cur.version || (n.version === cur.version && (cur.fromPrev || (typeof n.text === 'string' && !cur.hasText)))) {
        bestByToken.set(tk, { version: n.version, hasText: typeof n.text === 'string', text: typeof n.text === 'string' ? clampNote(n.text) : undefined, fromPrev: false });
      }
      rawList.push({ id: n.id, kind: n.kind, token: n.token, tk });
    }
    nextRep.localKey = rawLocalKey;
    nextRep.notes = rawList.map(item => {
      const best = bestByToken.get(item.tk);
      const entry = { id: item.id, kind: item.kind, token: item.token, version: best.version };
      if (best.hasText) entry.text = best.text;
      return entry;
    });
  }
  const nextDraftScope = JSON.stringify([
    String(room.st.departmentId ?? ''),
    briefConnSig(b),
    Number(b.report.at) || 0,
    String(b.report.period ?? ''),
    String(b.report.title ?? ''),
    nextRep.localKey || '',
  ]);
  if ((room.st.briefDraftScope && room.st.briefDraftScope !== nextDraftScope) || (room.st.snap && !room.st.snap.brief?.report && room.st.briefDraftScope)) {
    room.st.briefDraftLife = {};
    room.st.briefCoachConfirm = false;
  }
  room.st.briefDraftScope = nextDraftScope;
  if (!coach || coach.on !== true) {
    room.st.briefCoachConfirm = false;
  }
  room.st.briefDraftLife.coachConfirm = room.st.briefCoachConfirm;
  if (nextRep.localKey && Array.isArray(nextRep.notes)) {
    const capGen = room.gen;
    const capDept = room.st.departmentId;
    const capScope = nextDraftScope;
    const capSession = nextRep.localKey;
    room.st.briefDraftLife.saveNote = async req => {
      if (!req || typeof req !== 'object') return { ok: false, code: 'INVALID_ARGS' };
      const { session, id, kind, token, version, text } = req;
      if (
        capGen !== room.gen
        || capDept !== room.st.departmentId
        || capScope !== room.st.briefDraftScope
        || session !== capSession
      ) {
        return { ok: false, code: 'STALE_SCOPE', stale: true };
      }
      if (
        typeof id !== 'string'
        || !id
        || !VALID_BRIEF_NOTE_KINDS.has(kind)
        || typeof token !== 'string'
        || !/^[0-9a-f]{64}$/i.test(token)
        || typeof version !== 'number'
        || !Number.isSafeInteger(version)
        || version < 0
        || (text !== null && (typeof text !== 'string' || text.length > 4000))
      ) {
        return { ok: false, code: 'INVALID_ARGS' };
      }
      const repBefore = room.st.snap?.brief?.report;
      if (repBefore) {
        if (repBefore.localKey !== capSession || !Array.isArray(repBefore.notes)) {
          return { ok: false, code: 'STALE_SCOPE', stale: true };
        }
        if (!repBefore.notes.some(n => n && n.id === id && n.kind === kind && n.token === token)) {
          return { ok: false, code: 'STALE_TOKEN', stale: true };
        }
      }
      let res;
      try {
        res = await call('featureAction', REPLY_FEATURE, capDept, 'mail-brief-note', {
          session: capSession,
          id,
          kind,
          token,
          version,
          text,
        });
      } catch {
        return { ok: false, code: 'CALL_FAILED' };
      }
      const repAfter = room.st.snap?.brief?.report;
      if (
        capGen !== room.gen
        || capDept !== room.st.departmentId
        || capScope !== room.st.briefDraftScope
        || !repAfter
        || repAfter.localKey !== capSession
        || !Array.isArray(repAfter.notes)
      ) {
        return { ok: false, code: 'STALE_SCOPE', stale: true };
      }
      const targetNote = repAfter.notes.find(n => n && n.id === id && n.kind === kind && n.token === token);
      if (!targetNote) {
        return { ok: false, code: 'STALE_TOKEN', stale: true };
      }
      if (
        !res
        || typeof res !== 'object'
        || res.ok !== true
        || typeof res.version !== 'number'
        || !Number.isSafeInteger(res.version)
        || res.version < 0
      ) {
        return {
          ok: false,
          code: typeof res?.code === 'string' && res.code ? res.code : 'SAVE_FAILED',
        };
      }
      const maxNoteVer = repAfter.notes.reduce((mx, n) => (n && n.kind === kind && n.token === token && typeof n.version === 'number' && n.version > mx ? n.version : mx), targetNote.version);
      if (res.version > maxNoteVer || (res.version === maxNoteVer && version === maxNoteVer)) {
        const syncedText = typeof text === 'string' ? text.replace(/\r\n?/g, '\n') : null;
        for (const peer of repAfter.notes) {
          if (!peer || peer.kind !== kind || peer.token !== token) continue;
          peer.version = res.version;
          if (syncedText === null) delete peer.text;
          else peer.text = syncedText;
        }
        targetNote.version = res.version;
        if (text === null) delete targetNote.text;
        else targetNote.text = text;
      }
      return { ok: true, version: res.version };
    };
  } else {
    delete room.st.briefDraftLife.saveNote;
  }
  if (Array.isArray(b.report.items)) {
    nextRep.items = b.report.items.map((it, idx) => {
      if (!it || typeof it !== 'object') return it;
      const src = findRaw(rawItems, it, idx);
      const copy = { ...it };
      delete copy.correction;
      delete copy.attachmentReview;
      delete copy.personal;
      delete copy.delegate;
      delete copy.targets;
      delete copy.handoff;
      const isTest = String(copy.status || '').trim() === '시험 메일';
      const isDone = copy.done === true || String(copy.status || '').trim() === '완료한 일';
      const isSentWait = copy.chase === true || String(copy.status || '').trim() === '회신 대기';
      if (!isTest && !isDone && !isSentWait) {
        const rawPersonal = it.personal !== undefined ? it.personal : src?.personal;
        if (typeof rawPersonal === 'string' && rawPersonal.trim()) copy.personal = rawPersonal;
        const rawDelegate = it.delegate !== undefined ? it.delegate : src?.delegate;
        if (rawDelegate === true) {
          copy.delegate = true;
          const rawTargets = it.targets !== undefined ? it.targets : src?.targets;
          if (Array.isArray(rawTargets)) {
            copy.targets = [...new Set(rawTargets.filter(t => t === 'quote' || t === 'order'))];
          }
        }
        const ho = normBriefHandoff(it.handoff !== undefined ? it.handoff : src?.handoff);
        if (ho) copy.handoff = ho;
      }
      delete copy.recommendation;
      const corr = it.correction !== undefined ? it.correction : src?.correction;
      if (!isTest && !isDone && typeof corr === 'string' && VALID_BRIEF_CORRECTIONS.has(corr)) copy.correction = corr;
      const rec = it.recommendation !== undefined ? it.recommendation : src?.recommendation;
      if (
        !isTest &&
        !isDone &&
        copy.correction === 'auto' &&
        rec &&
        typeof rec === 'object' &&
        !Array.isArray(rec) &&
        (rec.value === 'note' || rec.value === 'reply' || rec.value === 'direct') &&
        typeof rec.count === 'number' &&
        Number.isSafeInteger(rec.count) &&
        rec.count > 0
      ) {
        copy.recommendation = { value: rec.value, count: rec.count };
      }
      const rev = it.attachmentReview !== undefined ? it.attachmentReview : src?.attachmentReview;
      if (rev === true) copy.attachmentReview = true;
      return copy;
    });
  }

  attachCalendar(room, b, rawRep, nextRep);
  tagBriefLife(b, room.st.briefDraftLife);
  tagBriefLife(nextRep, room.st.briefDraftLife);
  tagBriefLife(nextRep.coach, room.st.briefDraftLife);
  tagBriefLife(nextRep.longWait, room.st.briefDraftLife);
  if (Array.isArray(nextRep.items)) {
    tagBriefLife(nextRep.items, room.st.briefDraftLife);
    if (nextRep.items[0]) tagBriefLife(nextRep.items[0], room.st.briefDraftLife);
  }
  if (Array.isArray(b.report.followups)) {
    nextRep.followups = b.report.followups.map((it, idx) => {
      if (!it || typeof it !== 'object') return it;
      const src = findRaw(rawFollowups, it, idx);
      const copy = { ...it };
      delete copy.correction;
      delete copy.attachmentReview;
      delete copy.planning;
      delete copy.completion;
      const rev = it.attachmentReview !== undefined ? it.attachmentReview : src?.attachmentReview;
      if (rev === true) copy.attachmentReview = true;
      const isDone = copy.done === true || String(copy.status || '').trim() === '완료한 일';
      const fId = typeof copy.id === 'string' ? copy.id.trim() : '';
      if (!isDone && fId) {
        const rawPlan = it.planning !== undefined ? it.planning : src?.planning;
        const pToday = typeof rawPlan?.today === 'string' ? rawPlan.today.trim() : '';
        const pDueOk = rawPlan && (rawPlan.due === undefined || rawPlan.due === '' || (typeof rawPlan.due === 'string' && isBriefIsoDay(rawPlan.due.trim())));
        const pWakeOk = rawPlan && (rawPlan.wake === undefined || rawPlan.wake === '' || (typeof rawPlan.wake === 'string' && isBriefIsoDay(rawPlan.wake.trim())));
        const pManualOk = rawPlan && (rawPlan.manual === undefined || typeof rawPlan.manual === 'boolean');
        const pOrigOk = rawPlan && (rawPlan.original === undefined || typeof rawPlan.original === 'string');
        if (rawPlan && typeof rawPlan === 'object' && !Array.isArray(rawPlan) && isBriefIsoDay(pToday) && pDueOk && pWakeOk && pManualOk && pOrigOk) {
          copy.planning = {
            due: typeof rawPlan.due === 'string' && rawPlan.due.trim() ? rawPlan.due.trim() : '',
            manual: rawPlan.manual === true,
            original: typeof rawPlan.original === 'string' ? rawPlan.original.replace(/[\r\n\t]+/g, ' ').trim() : '',
            wake: typeof rawPlan.wake === 'string' && rawPlan.wake.trim() ? rawPlan.wake.trim() : '',
            today: pToday,
          };
        }
        const rawComp = it.completion !== undefined ? it.completion : src?.completion;
        const cReason = typeof rawComp?.reason === 'string' ? rawComp.reason.trim() : '';
        const cAt = typeof rawComp?.at === 'string' ? rawComp.at.trim() : '';
        const cToken = typeof rawComp?.token === 'string' ? rawComp.token.trim() : '';
        if (
          rawComp &&
          typeof rawComp === 'object' &&
          !Array.isArray(rawComp) &&
          cReason &&
          cAt &&
          /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}|\b)/.test(cAt) &&
          !Number.isNaN(new Date(cAt).getTime()) &&
          BRIEF_RESTORE_UUID_RE.test(cToken)
        ) {
          copy.completion = { reason: cReason, at: cAt, token: cToken };
        }
      }
      return copy;
    });
  }
  delete nextRep.agenda;
  const rawAgenda = b.report.agenda !== undefined ? b.report.agenda : rawRep?.agenda;
  const agDay = rawAgenda && typeof rawAgenda === 'object' && !Array.isArray(rawAgenda) && typeof rawAgenda.day === 'string'
    ? rawAgenda.day.trim()
    : '';
  if (isBriefIsoDay(agDay) && Array.isArray(rawAgenda.ids)) {
    const fupList = Array.isArray(nextRep.followups) ? nextRep.followups : [];
    const openTodoIds = new Set(
      fupList
        .filter(f => f && typeof f === 'object' && f.done !== true && String(f.status || '').trim() !== '완료한 일')
        .map(f => (typeof f.id === 'string' ? f.id.trim() : ''))
        .filter(Boolean)
    );
    const seenAg = new Set();
    const cleanAgIds = [];
    for (const rawId of rawAgenda.ids) {
      const aid = typeof rawId === 'string' ? rawId.trim() : '';
      if (!aid || seenAg.has(aid) || !openTodoIds.has(aid)) continue;
      seenAg.add(aid);
      cleanAgIds.push(aid);
    }
    nextRep.agenda = { day: agDay, ids: cleanAgIds };
  }
  return { ...b, report: nextRep };
}
