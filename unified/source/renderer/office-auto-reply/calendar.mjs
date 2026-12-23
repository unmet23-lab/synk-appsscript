import { REPLY_FEATURE } from '../office-auto-reply-model.mjs';
import { tagBriefLife } from './brief-model.mjs';

export function attachCalendar(room, b, rawRep, nextRep) {
  const { briefUnreadable, changed, act, refused, call } = room;
  const calHex64Re = /^[0-9a-f]{64}$/i;
  const calUuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const calDayRe = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
  const calTimeRe = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
  const calKindTitles = { meeting: '미팅', submit: '제출 마감', pay: '결제 예정' };
  const isCalDay = v => {
    if (typeof v !== 'string' || !calDayRe.test(v)) return false;
    const [y, m, d] = v.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  };
  const normCalFromRep = (repSrc, fallbackSrc) => {
    const rawKey = repSrc?.localKey !== undefined ? repSrc.localKey : fallbackSrc?.localKey;
    const localKey = typeof rawKey === 'string' && calHex64Re.test(rawKey.trim()) ? rawKey.trim() : '';
    if (!localKey) return { localKey: '', calendar: null };
    const rawCal = repSrc?.calendar !== undefined ? repSrc.calendar : fallbackSrc?.calendar;
    if (!rawCal || typeof rawCal !== 'object' || Array.isArray(rawCal)) {
      return { localKey, calendar: null };
    }
    const zone = rawCal.zone === undefined ? 'Asia/Seoul' : (typeof rawCal.zone === 'string' ? rawCal.zone.trim() : '');
    if (zone !== 'Asia/Seoul' || (!Array.isArray(rawCal.proposals) && !Array.isArray(rawCal.events))) {
      return { localKey, calendar: null };
    }
    const events = [];
    const seenEv = new Set();
    if (Array.isArray(rawCal.events)) {
      for (const ev of rawCal.events) {
        if (!ev || typeof ev !== 'object' || Array.isArray(ev)) continue;
        const id = typeof ev.id === 'string' ? ev.id.trim() : '';
        const kind = typeof ev.kind === 'string' ? ev.kind.trim() : '';
        const day = typeof ev.day === 'string' ? ev.day.trim() : '';
        const rawTime = ev.time === undefined || ev.time === null ? '' : (typeof ev.time === 'string' ? ev.time.trim() : null);
        if (!calUuidRe.test(id) || seenEv.has(id) || !Object.hasOwn(calKindTitles, kind) || !isCalDay(day)) continue;
        if (rawTime === null || (rawTime !== '' && !calTimeRe.test(rawTime))) continue;
        if (typeof ev.subject !== 'string') continue;
        const evCopy = { id, kind, day, time: rawTime, subject: ev.subject.trim() };
        const mailId = typeof ev.mailId === 'string' ? ev.mailId.trim() : '';
        if (mailId) evCopy.mailId = mailId;
        seenEv.add(id);
        events.push(evCopy);
      }
    }
    const proposals = [];
    const seenProp = new Set();
    if (Array.isArray(rawCal.proposals)) {
      for (const p of rawCal.proposals) {
        if (!p || typeof p !== 'object' || Array.isArray(p)) continue;
        const id = typeof p.id === 'string' ? p.id.trim() : '';
        const mailId = typeof p.mailId === 'string' ? p.mailId.trim() : '';
        const kind = typeof p.kind === 'string' ? p.kind.trim() : '';
        if (!calUuidRe.test(id) || seenProp.has(id) || !mailId || !Object.hasOwn(calKindTitles, kind)) continue;
        const rawDay = p.day === undefined || p.day === null ? '' : (typeof p.day === 'string' ? p.day.trim() : null);
        const rawTime = p.time === undefined || p.time === null ? '' : (typeof p.time === 'string' ? p.time.trim() : null);
        if (rawDay === null || rawTime === null) continue;
        if (typeof p.reason !== 'string' || !p.reason.trim()) continue;
        seenProp.add(id);
        proposals.push({
          id,
          mailId,
          kind,
          day: isCalDay(rawDay) ? rawDay : '',
          time: calTimeRe.test(rawTime) ? rawTime : '',
          reason: p.reason.trim(),
        });
      }
    }
    return {
      localKey,
      calendar: { zone: 'Asia/Seoul', proposals, events },
    };
  };

  const calErrMessage = (code, fallback) => {
    const c = typeof code === 'string' ? code.trim().toUpperCase() : '';
    if (c === 'DATE' || c === 'INVALID_DATE' || c === 'BAD_DATE') {
      return '날짜 또는 시각 형식이 올바르지 않습니다. 서울 기준 날짜(YYYY-MM-DD)와 시각(HH:mm)을 다시 확인해 주세요.';
    }
    if (c === 'MAIL_CHANGED' || c === 'REPORT_CHANGED' || c === 'STALE' || c === 'SESSION' || c === 'SESSION_MISMATCH') {
      return '메일 보고 내용이 바뀌었습니다. 최신 보고를 새로 조회한 뒤 다시 진행해 주세요.';
    }
    if (c === 'VALUE' || c === 'INVALID_VALUE' || c === 'BAD_VALUE' || c === 'NOT_FOUND') {
      return '일정 입력값 또는 대상 항목을 확인할 수 없습니다. 내용을 확인한 뒤 다시 시도해 주세요.';
    }
    if (c === 'DUPLICATE' || c === 'CONFLICT' || c === 'ALREADY_EXISTS') {
      return '이미 같은 일시에 등록된 일정이 있습니다.';
    }
    if (c === 'BUSY') {
      return '다른 작업이 진행 중입니다. 잠시 후 다시 시도해 주세요.';
    }
    if (c === 'MAIL_CONNECT' || c === 'MAIL_RECONNECT' || c === 'MAIL_CONFIG' || c === 'MAIL_STORAGE') {
      return '메일 보고 상태를 확인할 수 없습니다. 연결 상태를 확인한 뒤 다시 조회해 주세요.';
    }
    return fallback || '일정 요청을 처리하지 못했습니다. 내용을 확인한 뒤 다시 시도해 주세요.';
  };

  const { localKey: curLocalKey, calendar: curCalendar } = normCalFromRep(b.report, rawRep);
  if (curLocalKey) {
    nextRep.localKey = curLocalKey;
  }
  if (curLocalKey && curCalendar) {
    nextRep.calendar = curCalendar;
    tagBriefLife(nextRep.calendar, room.st.briefDraftLife);

    const lifeRef = room.st.briefDraftLife;
    let calState = lifeRef.mailCalState;
    if (!calState || calState.localKey !== curLocalKey) {
      const carry = typeof lifeRef.mailCalCarryNotice === 'string' ? lifeRef.mailCalCarryNotice : '';
      lifeRef.mailCalCarryNotice = '';
      calState = {
        localKey: curLocalKey,
        inFlight: false,
        notice: carry,
        confirmCancelId: '',
        chiefPreview: null,
        chiefSaved: calState?.chiefSaved instanceof Set ? calState.chiefSaved : new Set(),
        propErrors: new Map(),
        eventNotices: new Map(),
        clearedProps: new Set(),
      };
      lifeRef.mailCalState = calState;
    } else if (typeof lifeRef.mailCalCarryNotice === 'string' && lifeRef.mailCalCarryNotice) {
      calState.notice = lifeRef.mailCalCarryNotice;
      lifeRef.mailCalCarryNotice = '';
    }

    const capturedSt = room.st;
    const capturedGen = room.gen;
    const capturedDept = room.st.departmentId;
    const capturedRole = room.st.snap?.role;
    const capturedKey = curLocalKey;
    const capturedLife = lifeRef;

    const readLiveSnapCal = () => normCalFromRep(capturedSt.snap?.brief?.report, null);
    const checkContext = reqSession => {
      if (
        room.st !== capturedSt ||
        room.gen !== capturedGen ||
        room.st.departmentId !== capturedDept ||
        room.st.snap?.role !== capturedRole ||
        room.st.briefDraftLife !== capturedLife
      ) {
        return 'SESSION';
      }
      if (briefUnreadable() || room.st.briefDisconnect || room.st.briefConnect) {
        return 'MAIL_CHANGED';
      }
      const { localKey: liveKey, calendar: liveCal } = readLiveSnapCal();
      if (!reqSession || reqSession !== capturedKey || liveKey !== capturedKey || !liveCal) {
        return 'MAIL_CHANGED';
      }
      return '';
    };
    const findLiveEvent = id => {
      const { calendar: liveCal } = readLiveSnapCal();
      if (!liveCal || !Array.isArray(liveCal.events)) return null;
      return liveCal.events.find(e => e && e.id === id) || null;
    };
    const sameLiveEvent = (id, kind, day, time) => {
      const ev = findLiveEvent(id);
      return Boolean(ev && ev.kind === kind && ev.day === day && ev.time === time);
    };
    const notifyUi = () => {
      if (room.st === capturedSt && room.gen === capturedGen && room.st.departmentId === capturedDept) {
        changed();
      }
    };

    lifeRef.mailCal = {
      setPropError(id, msg) {
        if (!id) return;
        if (msg) calState.propErrors.set(id, String(msg));
        else calState.propErrors.delete(id);
      },
      setCancelConfirm(id) {
        if (room.st.busy || calState.inFlight) return;
        calState.confirmCancelId = typeof id === 'string' ? id.trim() : '';
        notifyUi();
      },
      clearChiefPreview(id) {
        if (calState.chiefPreview && (!id || calState.chiefPreview.eventId === id)) {
          calState.chiefPreview = null;
          notifyUi();
        }
      },
      async registerEvent(payload) {
        if (room.st.busy || calState.inFlight) {
          const msg = calErrMessage('BUSY');
          return { ok: false, code: 'BUSY', message: msg };
        }
        const reqSession = typeof payload?.session === 'string' ? payload.session.trim() : '';
        const id = typeof payload?.id === 'string' ? payload.id.trim() : '';
        const cleanDay = typeof payload?.day === 'string' ? payload.day.trim() : '';
        const cleanTime = typeof payload?.time === 'string' ? payload.time.trim() : '';
        const ctxErr = checkContext(reqSession);
        if (ctxErr) {
          const msg = calErrMessage(ctxErr);
          calState.notice = msg;
          if (id) calState.propErrors.set(id, msg);
          notifyUi();
          return { ok: false, code: ctxErr, message: msg };
        }
        if (!calUuidRe.test(id)) {
          const msg = calErrMessage('VALUE');
          calState.notice = msg;
          notifyUi();
          return { ok: false, code: 'VALUE', message: msg };
        }
        const { calendar: liveCal } = readLiveSnapCal();
        const prop = Array.isArray(liveCal?.proposals)
          ? liveCal.proposals.find(p => p && p.id === id)
          : null;
        if (!prop) {
          const msg = calErrMessage('MAIL_CHANGED');
          calState.propErrors.set(id, msg);
          calState.notice = msg;
          notifyUi();
          return { ok: false, code: 'MAIL_CHANGED', message: msg };
        }
        if (!isCalDay(cleanDay)) {
          const msg = calErrMessage('DATE');
          calState.propErrors.set(id, msg);
          notifyUi();
          return { ok: false, code: 'DATE', message: msg };
        }
        if (prop.kind === 'meeting' && !cleanTime) {
          const msg = '미팅 일정은 서울 기준 시작 시각(HH:mm)을 입력해 주세요.';
          calState.propErrors.set(id, msg);
          notifyUi();
          return { ok: false, code: 'DATE', message: msg };
        }
        if (cleanTime !== '' && !calTimeRe.test(cleanTime)) {
          const msg = calErrMessage('DATE');
          calState.propErrors.set(id, msg);
          notifyUi();
          return { ok: false, code: 'DATE', message: msg };
        }
        const liveEvents = Array.isArray(liveCal?.events) ? liveCal.events : [];
        const isDup = liveEvents.some(ev => {
          if (ev.id === id) return true;
          if (cleanTime !== '' && ev.day === cleanDay && ev.time === cleanTime) return true;
          if (cleanTime === '' && ev.time === '' && ev.day === cleanDay && ev.kind === prop.kind && (!ev.mailId || ev.mailId === prop.mailId)) return true;
          return false;
        });
        if (isDup) {
          const msg = calErrMessage('DUPLICATE');
          calState.propErrors.set(id, msg);
          notifyUi();
          return { ok: false, code: 'DUPLICATE', message: msg };
        }

        calState.inFlight = true;
        calState.propErrors.delete(id);
        calState.notice = '';
        room.st.briefCoachConfirm = false;
        if (room.st.briefDraftLife) room.st.briefDraftLife.coachConfirm = false;
        room.st.briefClear = false;
        room.st.briefDisconnect = null;
        room.st.briefConnect = null;
        let res = null;
        try {
          res = await act(
            'mail-brief-event',
            { session: capturedKey, id, day: cleanDay, time: cleanTime },
            '메일 일정에 등록했습니다.'
          );
        } finally {
          calState.inFlight = false;
        }
        if (room.st !== capturedSt || room.gen !== capturedGen || room.st.departmentId !== capturedDept) {
          return { ok: false, code: 'SESSION' };
        }
        if (!res || res.ok === false || refused(res)) {
          const msg = calErrMessage(res?.code);
          if (room.st.briefDraftLife?.mailCalState) {
            room.st.briefDraftLife.mailCalState.propErrors.set(id, msg);
            room.st.briefDraftLife.mailCalState.notice = msg;
          } else {
            calState.propErrors.set(id, msg);
            calState.notice = msg;
          }
          room.st.live = msg;
          changed();
          return { ok: false, code: res?.code || 'ERROR', message: msg };
        }
        const okNotice = '메일 일정에 등록했습니다.';
        calState.clearedProps.add(id);
        calState.confirmCancelId = '';
        calState.notice = okNotice;
        if (room.st.briefDraftLife && room.st.briefDraftLife !== capturedLife) {
          room.st.briefDraftLife.mailCalCarryNotice = okNotice;
        } else if (room.st.briefDraftLife?.mailCalState) {
          room.st.briefDraftLife.mailCalState.clearedProps.add(id);
          room.st.briefDraftLife.mailCalState.notice = okNotice;
        }
        changed();
        return { ok: true };
      },

      async cancelEvent(payload) {
        if (room.st.busy || calState.inFlight) {
          const msg = calErrMessage('BUSY');
          return { ok: false, code: 'BUSY', message: msg };
        }
        const reqSession = typeof payload?.session === 'string' ? payload.session.trim() : '';
        const id = typeof payload?.id === 'string' ? payload.id.trim() : '';
        const ctxErr = checkContext(reqSession);
        if (ctxErr) {
          const msg = calErrMessage(ctxErr);
          if (id) calState.eventNotices.set(id, msg);
          calState.notice = msg;
          notifyUi();
          return { ok: false, code: ctxErr, message: msg };
        }
        if (!calUuidRe.test(id) || !findLiveEvent(id)) {
          const msg = calErrMessage('MAIL_CHANGED');
          if (id) calState.eventNotices.set(id, msg);
          calState.notice = msg;
          notifyUi();
          return { ok: false, code: 'MAIL_CHANGED', message: msg };
        }

        calState.inFlight = true;
        calState.eventNotices.delete(id);
        calState.notice = '';
        room.st.briefCoachConfirm = false;
        if (room.st.briefDraftLife) room.st.briefDraftLife.coachConfirm = false;
        room.st.briefClear = false;
        room.st.briefDisconnect = null;
        room.st.briefConnect = null;
        let res = null;
        try {
          res = await act(
            'mail-brief-cancel-event',
            { session: capturedKey, id },
            '메일 일정을 취소했습니다.'
          );
        } finally {
          calState.inFlight = false;
        }
        if (room.st !== capturedSt || room.gen !== capturedGen || room.st.departmentId !== capturedDept) {
          return { ok: false, code: 'SESSION' };
        }
        if (!res || res.ok === false || refused(res)) {
          const msg = calErrMessage(res?.code);
          if (room.st.briefDraftLife?.mailCalState) {
            room.st.briefDraftLife.mailCalState.eventNotices.set(id, msg);
            room.st.briefDraftLife.mailCalState.notice = msg;
          } else {
            calState.eventNotices.set(id, msg);
            calState.notice = msg;
          }
          room.st.live = msg;
          changed();
          return { ok: false, code: res?.code || 'ERROR', message: msg };
        }
        const okNotice = '메일 일정을 취소했습니다.';
        calState.confirmCancelId = '';
        if (calState.chiefPreview?.eventId === id) calState.chiefPreview = null;
        calState.eventNotices.delete(id);
        calState.notice = okNotice;
        if (room.st.briefDraftLife && room.st.briefDraftLife !== capturedLife) {
          room.st.briefDraftLife.mailCalCarryNotice = okNotice;
        } else if (room.st.briefDraftLife?.mailCalState) {
          room.st.briefDraftLife.mailCalState.confirmCancelId = '';
          if (room.st.briefDraftLife.mailCalState.chiefPreview?.eventId === id) {
            room.st.briefDraftLife.mailCalState.chiefPreview = null;
          }
          room.st.briefDraftLife.mailCalState.notice = okNotice;
        }
        changed();
        return { ok: true };
      },

      async previewChief(payload) {
        if (room.st.busy || calState.inFlight) {
          const msg = calErrMessage('BUSY');
          return { ok: false, code: 'BUSY', message: msg };
        }
        const reqSession = typeof payload?.session === 'string' ? payload.session.trim() : '';
        const id = typeof payload?.id === 'string' ? payload.id.trim() : '';
        const ctxErr = checkContext(reqSession);
        if (ctxErr) {
          const msg = calErrMessage(ctxErr);
          if (id) calState.eventNotices.set(id, msg);
          calState.chiefPreview = null;
          notifyUi();
          return { ok: false, code: ctxErr, message: msg };
        }
        const chiefApi = globalThis.synkDesktop?.solioChief;
        if (!chiefApi || typeof chiefApi.agenda !== 'function') {
          const msg = '이 PC의 메일 일정에만 등록됩니다.';
          if (id) calState.eventNotices.set(id, msg);
          calState.chiefPreview = null;
          notifyUi();
          return { ok: false, code: 'NO_CHIEF', message: msg };
        }
        const ev = calUuidRe.test(id) ? findLiveEvent(id) : null;
        if (!ev) {
          const msg = calErrMessage('MAIL_CHANGED');
          if (id) calState.eventNotices.set(id, msg);
          calState.chiefPreview = null;
          notifyUi();
          return { ok: false, code: 'MAIL_CHANGED', message: msg };
        }
        if (!isCalDay(ev.day) || !calTimeRe.test(ev.time)) {
          const msg = '시각이 없는 일정은 이 PC의 메일 일정에만 등록됩니다.';
          calState.eventNotices.set(id, msg);
          calState.chiefPreview = null;
          notifyUi();
          return { ok: false, code: 'NO_TIME', message: msg };
        }
        const title = calKindTitles[ev.kind] || '';
        const start = Date.parse(`${ev.day}T${ev.time}:00+09:00`);
        if (!title || !Number.isFinite(start)) {
          const msg = calErrMessage('DATE');
          calState.eventNotices.set(id, msg);
          calState.chiefPreview = null;
          notifyUi();
          return { ok: false, code: 'DATE', message: msg };
        }

        const busyTok = 'mail-brief-chief-preview';
        calState.inFlight = true;
        calState.chiefPreview = null;
        calState.eventNotices.delete(id);
        room.st.busy = busyTok;
        changed();
        try {
          const listRes = await chiefApi.agenda({ action: 'list', compartment: 'company' });
          if (checkContext(reqSession) || !sameLiveEvent(id, ev.kind, ev.day, ev.time)) {
            calState.chiefPreview = null;
            const msg = '보고 세션이 변경되어 회사 일정 확인을 중단했습니다.';
            calState.eventNotices.set(id, msg);
            return { ok: false, code: 'SESSION', message: msg };
          }
          const validSess = listRes && typeof listRes.session === 'string' && listRes.session.trim().length > 0;
          const validRev = listRes && listRes.revision !== undefined && listRes.revision !== null &&
            (typeof listRes.revision === 'number' ? Number.isFinite(listRes.revision) : String(listRes.revision).trim().length > 0);
          if (!listRes || listRes.ok !== true || !validSess || !validRev || !Array.isArray(listRes.events)) {
            const msg = '회사 일정 비서 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';
            calState.eventNotices.set(id, msg);
            return { ok: false, code: 'LIST_FAILED', message: msg };
          }
          const dupInChief = listRes.events.some(ce => {
            if (!ce || typeof ce !== 'object') return false;
            if (ce.cancelled === true || ce.canceled === true || ce.deleted === true || ce.active === false) return false;
            const stTxt = typeof ce.status === 'string' ? ce.status.trim().toLowerCase() : '';
            if (stTxt === 'cancelled' || stTxt === 'canceled' || stTxt === 'deleted') return false;
            const ceStart = typeof ce.start === 'number' ? ce.start : (typeof ce.start === 'string' ? Date.parse(ce.start) : NaN);
            return ceStart === start;
          });
          if (dupInChief) {
            const msg = '회사 일정 비서에 이미 같은 시각의 일정이 등록되어 있습니다.';
            calState.eventNotices.set(id, msg);
            return { ok: false, code: 'DUPLICATE', message: msg };
          }
          calState.chiefSaved.delete(`${id}:${start}`);

          const curChiefApi = globalThis.synkDesktop?.solioChief;
          if (!curChiefApi || typeof curChiefApi.agenda !== 'function') {
            const msg = '이 PC의 메일 일정에만 등록됩니다.';
            calState.eventNotices.set(id, msg);
            return { ok: false, code: 'NO_CHIEF', message: msg };
          }

          const previewRes = await curChiefApi.agenda({
            action: 'preview',
            compartment: 'company',
            session: listRes.session,
            revision: listRes.revision,
            title,
            start,
            minutes: 30,
            before: 0,
            after: 0,
            notes: '',
          });
          if (checkContext(reqSession) || !sameLiveEvent(id, ev.kind, ev.day, ev.time)) {
            calState.chiefPreview = null;
            const msg = '보고 세션이 변경되어 회사 일정 확인을 중단했습니다.';
            calState.eventNotices.set(id, msg);
            return { ok: false, code: 'SESSION', message: msg };
          }
          const previewData = (
            previewRes && previewRes.ok === true &&
            previewRes.session === listRes.session && previewRes.revision === listRes.revision &&
            previewRes.preview && typeof previewRes.preview === 'object' && !Array.isArray(previewRes.preview)
          ) ? previewRes.preview : null;
          if (!previewData || previewData.conflict || !Array.isArray(previewData.slots) || previewData.slots[0] !== start) {
            calState.chiefPreview = null;
            const msg = previewData?.conflict || (Array.isArray(previewData?.slots) && previewData.slots.length > 0 && previewData.slots[0] !== start)
              ? '해당 시각에 다른 회사 일정이 있어 추가할 수 없습니다. 일정 비서에서 시간을 확인해 주세요.'
              : '회사 일정 비서에서 일정 가능 여부를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.';
            calState.eventNotices.set(id, msg);
            return { ok: false, code: previewData?.conflict ? 'CONFLICT' : 'PREVIEW_FAILED', message: msg };
          }

          calState.chiefPreview = {
            eventId: id,
            localKey: capturedKey,
            chiefSession: listRes.session,
            chiefRevision: listRes.revision,
            title,
            start,
            day: ev.day,
            time: ev.time,
            kind: ev.kind,
          };
          calState.eventNotices.delete(id);
          return { ok: true };
        } catch {
          calState.chiefPreview = null;
          const msg = '회사 일정 비서 확인 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
          if (room.st === capturedSt && room.gen === capturedGen) {
            calState.eventNotices.set(id, msg);
          }
          return { ok: false, code: 'ERROR', message: msg };
        } finally {
          calState.inFlight = false;
          if (room.st === capturedSt && room.gen === capturedGen && room.st.departmentId === capturedDept && room.st.busy === busyTok) {
            room.st.busy = null;
          }
          notifyUi();
        }
      },

      async saveChief(payload) {
        if (room.st.busy || calState.inFlight) {
          const msg = calErrMessage('BUSY');
          return { ok: false, code: 'BUSY', message: msg };
        }
        const reqSession = typeof payload?.session === 'string' ? payload.session.trim() : '';
        const id = typeof payload?.id === 'string' ? payload.id.trim() : '';
        const pv = calState.chiefPreview;
        if (!pv || pv.eventId !== id || pv.localKey !== reqSession || pv.localKey !== capturedKey) {
          calState.chiefPreview = null;
          const msg = '일정 비서 확인 상태가 만료되었습니다. 일정 비서에서 다시 확인해 주세요.';
          if (id) calState.eventNotices.set(id, msg);
          notifyUi();
          return { ok: false, code: 'NO_PREVIEW', message: msg };
        }
        if (checkContext(reqSession) || !sameLiveEvent(id, pv.kind, pv.day, pv.time)) {
          calState.chiefPreview = null;
          const msg = '세션 또는 메일 일정이 변경되어 회사 일정에 저장하지 않았습니다.';
          calState.eventNotices.set(id, msg);
          notifyUi();
          return { ok: false, code: 'SESSION', message: msg };
        }
        if (calState.chiefSaved.has(`${id}:${pv.start}`)) {
          calState.chiefPreview = null;
          const msg = '이미 회사 일정 비서에 추가한 일정입니다.';
          calState.eventNotices.set(id, msg);
          notifyUi();
          return { ok: false, code: 'DUPLICATE', message: msg };
        }
        const chiefApi = globalThis.synkDesktop?.solioChief;
        if (!chiefApi || typeof chiefApi.agenda !== 'function') {
          calState.chiefPreview = null;
          const msg = '이 PC의 메일 일정에만 등록됩니다.';
          calState.eventNotices.set(id, msg);
          notifyUi();
          return { ok: false, code: 'NO_CHIEF', message: msg };
        }

        const busyTok = 'mail-brief-chief-save';
        calState.inFlight = true;
        room.st.busy = busyTok;
        changed();
        try {
          const checkRes = await call(
            'featureAction',
            REPLY_FEATURE,
            capturedDept,
            'mail-brief-event-check',
            { session: pv.localKey, id: pv.eventId }
          );
          if (
            room.st !== capturedSt ||
            room.gen !== capturedGen ||
            room.st.departmentId !== capturedDept ||
            room.st.snap?.role !== capturedRole ||
            room.st.briefDraftLife !== capturedLife
          ) {
            calState.chiefPreview = null;
            return { ok: false, code: 'SESSION' };
          }
          if (!checkRes || checkRes.ok !== true || refused(checkRes)) {
            calState.chiefPreview = null;
            const msg = calErrMessage(
              checkRes?.code,
              '현재 부서 권한 또는 메일 일정 상태를 확인할 수 없어 회사 일정에 저장하지 않았습니다.'
            );
            calState.eventNotices.set(id, msg);
            room.st.live = msg;
            return { ok: false, code: checkRes?.code || 'CHECK_FAILED', message: msg };
          }
          if (checkContext(reqSession) || !sameLiveEvent(id, pv.kind, pv.day, pv.time) || calState.chiefPreview !== pv) {
            calState.chiefPreview = null;
            const msg = '세션 또는 보고 상태가 변경되어 회사 일정 저장을 중단했습니다.';
            calState.eventNotices.set(id, msg);
            room.st.live = msg;
            return { ok: false, code: 'SESSION', message: msg };
          }
          const curChiefApi = globalThis.synkDesktop?.solioChief;
          if (!curChiefApi || typeof curChiefApi.agenda !== 'function') {
            calState.chiefPreview = null;
            const msg = '이 PC의 메일 일정에만 등록됩니다.';
            calState.eventNotices.set(id, msg);
            return { ok: false, code: 'NO_CHIEF', message: msg };
          }

          const saveRes = await curChiefApi.agenda({
            action: 'save',
            compartment: 'company',
            session: pv.chiefSession,
            revision: pv.chiefRevision,
            title: pv.title,
            start: pv.start,
            minutes: 30,
            before: 0,
            after: 0,
            notes: '',
          });
          calState.chiefPreview = null;
          if (!saveRes || saveRes.ok !== true || saveRes.conflict) {
            const msg = saveRes?.conflict
              ? '그사이 같은 시간에 다른 회사 일정이 생겨 저장하지 못했습니다. 일정 비서에서 다시 확인해 주세요.'
              : '회사 일정 비서에 저장하지 못했습니다. 일정 비서에서 다시 확인해 주세요.';
            if (room.st === capturedSt && room.gen === capturedGen && room.st.departmentId === capturedDept) {
              calState.eventNotices.set(id, msg);
              room.st.live = msg;
            }
            return { ok: false, code: saveRes?.conflict ? 'CONFLICT' : 'SAVE_FAILED', message: msg };
          }

          calState.chiefSaved.add(`${id}:${pv.start}`);
          const okMsg = '회사 일정 비서에 일정을 추가했습니다. 회사 일정은 따로 관리되며 구글 등 외부로 전송되지 않습니다.';
          if (room.st === capturedSt && room.gen === capturedGen && room.st.departmentId === capturedDept) {
            calState.eventNotices.set(id, okMsg);
            room.st.live = okMsg;
          }
          return { ok: true, message: okMsg };
        } catch {
          calState.chiefPreview = null;
          const msg = '회사 일정 비서에 저장하는 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
          if (room.st === capturedSt && room.gen === capturedGen && room.st.departmentId === capturedDept) {
            calState.eventNotices.set(id, msg);
            room.st.live = msg;
          }
          return { ok: false, code: 'ERROR', message: msg };
        } finally {
          calState.inFlight = false;
          if (room.st === capturedSt && room.gen === capturedGen && room.st.departmentId === capturedDept && room.st.busy === busyTok) {
            room.st.busy = null;
          }
          notifyUi();
        }
      },
    };
  } else {
    room.st.briefDraftLife.mailCal = null;
    room.st.briefDraftLife.mailCalState = null;
  }
}
