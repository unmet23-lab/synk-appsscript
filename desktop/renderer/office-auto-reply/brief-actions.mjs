import { REPLY_SEND_NAMES, looksSecret } from '../office-auto-reply-model.mjs';
import { BRIEF_QUERY_MAX, briefSayCode } from './brief-messages.mjs';
import {
  normBrief, briefConnSig, isBriefIsoDay, BRIEF_RESTORE_UUID_RE,
  VALID_BRIEF_STATUS_FILTERS, VALID_BRIEF_CORRECTIONS,
} from './brief-model.mjs';
import { keepBriefExtras } from './brief-report.mjs';

// 화면에서 끝나는 동작은 처리 여부를, 본체 요청은 Promise와 응답 후 할 일을 돌려준다.
export function startBriefAction(room, { a, arg, f, my, onlyMode }) {
  const {
    changed, tell, act, okNow, briefNeedsConnAsk, makeBriefConnKey, briefFollowupUnreadable, briefUnreadable,
  } = room;
  switch (a) {
    // 메일 비서 보고 전환과 조회·예약·원문·초안·지우기
    case 'ar-brief-toggle': {
      if (!room.st.snap?.brief || onlyMode || room.st.misses > 0) return true;
      const open = room.st.briefOpen ?? Boolean(room.st.snap.brief.report);
      room.st.briefOpen = !open;
      if (!room.st.busy) { room.st.briefClear = false; room.st.briefDisconnect = null; }
      room.st.live = '';
      changed();
      return true;
    }
    case 'ar-brief-filter':
      room.st.briefFilter = arg;
      if (!room.st.busy) { room.st.briefClear = false; room.st.briefDisconnect = null; }
      room.st.live = '';
      changed();
      return true;
    case 'ar-brief-pick':
      if (arg) { room.st.briefId = arg; if (!room.st.busy) { room.st.briefClear = false; room.st.briefDisconnect = null; } room.st.live = ''; changed(); }
      return true;
    case 'ar-brief-scan': {
      const raw = arg === 'input' ? room.st.briefQuery : arg;
      const q = String(raw || '').replace(/\s+/g, ' ').trim();
      if (q.length > BRIEF_QUERY_MAX) { tell(`조회 요청은 ${BRIEF_QUERY_MAX}자 안으로 적어 주세요.`); return true; }
      if (q && looksSecret(q)) { tell(briefSayCode('SECRET_DETECTED', 'mail-brief', onlyMode)); return true; }
      if (!room.st.busy) { room.st.briefClear = false; room.st.briefDisconnect = null; }
      const request = act('mail-brief', q ? { query: q } : {}, '메일 보고를 정리했습니다.');
      const finish = res => {
        if (okNow(res, my)) { room.st.briefOpen = true; room.st.briefFilter = ''; room.st.briefId = null; changed(); }
      };
      return { request, finish };
    }
    case 'ar-brief-schedule': {
      if (!room.st.snap?.brief) return true;
      const on = room.st.snap.brief.on !== true;
      if (onlyMode && on && !normBrief(room.st.snap.brief)?.connected) return true;
      if (!room.st.busy) { room.st.briefClear = false; room.st.briefDisconnect = null; }
      return { request: act('mail-brief-schedule', { on }, on ? '솔리오 실행 중 오전 9시와 오후 5시에 정기 보고합니다.' : '정기 보고를 껐습니다.') };
    }
    case 'ar-brief-connect': {
      if (!onlyMode || room.st.busy) return true;
      if (arg === 'no') {
        room.st.briefConnect = null;
        room.briefConnKey = '';
        room.st.live = '';
        changed();
        return true;
      }
      const curBrief = normBrief(room.st.snap?.brief);
      if (arg.startsWith('yes:')) {
        const pid = arg.slice(4);
        if (!pid || pid !== room.st.briefConnect || !Object.hasOwn(REPLY_SEND_NAMES, pid) || !curBrief) return true;
        const prev = curBrief.providers.find(x => x.id === pid) || null;
        if ((prev && !prev.configured) || !briefNeedsConnAsk(curBrief) || makeBriefConnKey(curBrief) !== room.briefConnKey) {
          room.st.briefConnect = null;
          room.briefConnKey = '';
          changed();
          return true;
        }
        const name = REPLY_SEND_NAMES[pid];
        const isReconnect = Boolean(prev && (prev.connected || prev.reconnect || prev.address));
        const request = act('ar-brief-connect', { provider: pid }, res => {
          if (isReconnect && res?.preserved !== false && res?.reset !== true) {
            if (!room.st.snap?.brief?.report) {
              room.st.briefId = null;
              room.st.briefFilter = '';
            }
            return `${name} 메일함을 다시 연결했습니다. 보고와 일정, 분류, 완료와 발신자 설정을 유지했습니다.`;
          }
          room.st.briefId = null;
          room.st.briefFilter = '';
          return `${name} 메일함을 연결했습니다. 이전 보고서와 정기 보고 예약, 치프 할 일, 완료한 일이 초기화되었습니다. 새 기록은 같은 메일 연결을 유지하는 동안에만 남습니다. 발신자 설정도 함께 지워졌습니다. 분류 수정도 함께 지워졌습니다. 등록한 메일 일정과 당일 알림, 고친 초안, 입력한 실측 시간도 함께 지워졌습니다. 회사 일정 비서에 따로 추가한 일정은 남습니다.`;
        });
        const finish = () => {
          if (my === room.gen) {
            room.st.briefConnect = null;
            room.briefConnKey = '';
            changed();
          }
        };
        return { request, finish };
      }
      if (!Object.hasOwn(REPLY_SEND_NAMES, arg) || !curBrief) return true;
      const prev = curBrief.providers.find(x => x.id === arg) || null;
      const name = REPLY_SEND_NAMES[arg];
      if (prev && !prev.configured) {
        room.st.briefConnect = null;
        room.briefConnKey = '';
        tell(`${name} 연결 설정이 준비되지 않았습니다.`);
        return true;
      }
      room.st.briefClear = false;
      room.st.briefDisconnect = null;
      if (briefNeedsConnAsk(curBrief)) {
        room.st.briefConnect = arg;
        room.briefConnKey = makeBriefConnKey(curBrief);
        room.st.live = '';
        changed();
        return true;
      }
      room.st.briefConnect = null;
      room.briefConnKey = '';
      if (prev && (prev.connected || prev.reconnect || prev.address)) {
        return { request: act('ar-brief-connect', { provider: arg }, res => {
          const info = res && typeof res === 'object' && !Array.isArray(res) ? res : null;
          if (info && (info.reset === true || info.preserved === false)) {
            room.st.briefId = null;
            room.st.briefFilter = '';
            return `${name} 메일함을 연결했습니다. 이전 보고서와 정기 보고 예약, 치프 할 일, 완료한 일이 초기화되었습니다. 새 기록은 같은 메일 연결을 유지하는 동안에만 남습니다. 발신자 설정도 함께 지워졌습니다. 분류 수정도 함께 지워졌습니다. 등록한 메일 일정과 당일 알림, 고친 초안, 입력한 실측 시간도 함께 지워졌습니다. 회사 일정 비서에 따로 추가한 일정은 남습니다.`;
          }
          if (info && info.preserved === true) {
            if (!room.st.snap?.brief?.report) {
              room.st.briefId = null;
              room.st.briefFilter = '';
            }
            return `${name} 메일함을 다시 연결했습니다. 보고와 일정, 분류, 완료와 발신자 설정을 유지합니다.`;
          }
          return `${name} 메일함을 다시 연결했습니다.`;
        }) };
      }
      const hadSetup = Boolean(curBrief?.report || curBrief?.on);
      return { request: act('ar-brief-connect', { provider: arg }, () => {
        room.st.briefId = null;
        room.st.briefFilter = '';
        return hadSetup
          ? '메일함을 연결했습니다. 보고를 다시 조회하고 정기 보고를 다시 설정해 주세요.'
          : `${name} 메일함을 연결했습니다.`;
      }) };
    }
    case 'ar-brief-disconnect': {
      if (!onlyMode) return true;
      if (arg === 'no') {
        if (room.st.busy) return true;
        room.st.briefDisconnect = null;
        room.st.live = '';
        changed();
        return true;
      }
      if (arg.startsWith('ask:')) {
        const pid = arg.slice(4);
        if (room.st.busy || !Object.hasOwn(REPLY_SEND_NAMES, pid)) return true;
        const target = normBrief(room.st.snap?.brief)?.providers.find(x => x.id === pid);
        if (!target || (!target.connected && !target.reconnect && !target.address)) return true;
        room.st.briefClear = false;
        room.st.briefDisconnect = room.st.briefDisconnect === pid ? null : pid;
        room.st.live = '';
        changed();
        return true;
      }
      if (room.st.busy || !arg.startsWith('yes:')) return true;
      const pid = arg.slice(4);
      if (!pid || pid !== room.st.briefDisconnect || !Object.hasOwn(REPLY_SEND_NAMES, pid)) return true;
      const target = normBrief(room.st.snap?.brief)?.providers.find(x => x.id === pid);
      if (!target || (!target.connected && !target.reconnect && !target.address)) return true;
      const request = act('ar-brief-disconnect', { provider: pid }, `${REPLY_SEND_NAMES[pid]} 연결을 해제했습니다. 저장된 보고서와 정기 보고 예약이 초기화되었습니다. 발신자 설정도 함께 지워졌습니다. 분류 수정도 함께 지워졌습니다. 등록한 메일 일정과 당일 알림, 고친 초안, 입력한 실측 시간도 함께 지워졌습니다. 회사 일정 비서에 따로 추가한 일정은 남습니다.`);
      const finish = res => {
        if (okNow(res, my)) {
          room.st.briefDisconnect = null;
          room.st.briefClear = false;
          room.st.briefId = null;
          room.st.briefFilter = '';
          changed();
        }
      };
      return { request, finish };
    }
    case 'ar-brief-contact': {
      const targetId = typeof arg === 'string' ? arg.trim() : '';
      if (!targetId) return true;
      const curBrief = keepBriefExtras(room, normBrief(room.st.snap?.brief), room.st.snap?.brief);
      const repItems = Array.isArray(curBrief?.report?.items) ? curBrief.report.items : (Array.isArray(room.st.snap?.brief?.report?.items) ? room.st.snap.brief.report.items : []);
      const hit = repItems.find(i => i && i.test !== true && String(i.id ?? '').trim() === targetId);
      if (!hit) return true;
      if (!room.st.busy) { room.st.briefClear = false; room.st.briefDisconnect = null; room.st.briefHold = null; }
      const rootNode = f?.getRootNode?.() || null, chain = [];
      for (let p = f; p; p = p.parentElement) chain.push(p);
      room.st.briefFilter = '';
      room.st.briefId = String(hit.id);
      room.st.live = '';
      changed();
      const fn = typeof focusBriefDetail === 'function' ? focusBriefDetail : typeof focusBriefItem === 'function' ? focusBriefItem : typeof focusBrief === 'function' ? focusBrief : typeof focusDetail === 'function' ? focusDetail : null;
      if (fn) { try { fn.length ? fn(room.st.briefId) : fn(); } catch { try { fn(f); } catch {} } }
      else {
        const scope = (rootNode && chain.find(p => p.getRootNode?.() === rootNode)) || f?.ownerDocument || globalThis.document || null;
        const det = scope?.querySelector?.('.ar-brief-detail');
        if (det) { if (!det.hasAttribute?.('tabindex')) det.tabIndex = -1; det.focus?.(); det.scrollIntoView?.({ block: 'nearest' }); }
      }
      return true;
    }
    case 'ar-brief-measure':
    case 'ar-brief-measure-clear': {
      if (room.st.busy) return true;
      const curRep = keepBriefExtras(room, normBrief(room.st.snap?.brief), room.st.snap?.brief)?.report || room.st.snap?.brief?.report, rawRep = room.st.snap?.brief?.report;
      const rawKey = curRep?.localKey ?? rawRep?.localKey, curKey = typeof rawKey === 'string' && /^[0-9a-f]{64}$/.test(rawKey) ? rawKey : '';
      if (!curKey || curRep?.partial || rawRep?.partial || curRep?.evaluation?.partial || rawRep?.evaluation?.partial) return true;
      const rawArg = typeof arg === 'string' ? arg : '';
      if (a === 'ar-brief-measure-clear') {
        if (rawArg.trim() !== curKey) { tell('보고가 갱신되었습니다. 최신 보고에서 다시 시도해 주세요.'); return true; }
        room.st.briefClear = false; room.st.briefDisconnect = null;
        return { request: act('mail-brief-measure', { session: curKey, manual: null, assisted: null }, '저장된 실측 시간을 지웠습니다.') };
      }
      const [reqKey = '', rawM = '', rawA = ''] = rawArg.split('|');
      if (reqKey.trim() !== curKey) { tell('보고가 갱신되었습니다. 최신 보고에서 다시 입력해 주세요.'); return true; }
      const toMin = v => { const s = String(v ?? '').replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).trim(), n = /^[0-9]+$/.test(s) ? Number(s) : NaN; return Number.isSafeInteger(n) && n >= 1 && n <= 1440 ? n : null; };
      const manual = toMin(rawM), assisted = toMin(rawA);
      if (manual === null || assisted === null) { tell('수동 시간과 솔리오 사용 시간을 모두 1분에서 1440분 사이의 정수로 입력해 주세요.'); return true; }
      room.st.briefClear = false; room.st.briefDisconnect = null;
      return { request: act('mail-brief-measure', { session: curKey, manual, assisted }, '실측 시간을 저장했습니다.') };
    }
    case 'ar-brief-open':
      if (!arg) return true;
      if (!room.st.busy) { room.st.briefClear = false; room.st.briefDisconnect = null; }
      return { request: act('mail-brief-open', { id: arg }, '메일 원문을 열었습니다.') };
    case 'ar-brief-done':
      if (arg) {
        if (!room.st.busy) { room.st.briefClear = false; room.st.briefDisconnect = null; }
        const request = act('mail-brief-done', { id: arg }, '완료로 표시했습니다.');
        const finish = res => {
          if (okNow(res, my)) {
            const cleanId = String(arg).trim();
            if (room.st.briefDraftLife?.verifyMethods) {
              delete room.st.briefDraftLife.verifyMethods[arg];
              if (cleanId) delete room.st.briefDraftLife.verifyMethods[cleanId];
            }
            if (cleanId && typeof room.st.briefDraftLife?.verifyFocus === 'string' && room.st.briefDraftLife.verifyFocus.startsWith(`${cleanId}|`)) {
              delete room.st.briefDraftLife.verifyFocus;
            }
          }
        };
        return { request, finish };
      }
      return true;
    case 'ar-brief-reopen':
      if (arg) {
        if (!room.st.busy) { room.st.briefClear = false; room.st.briefDisconnect = null; }
        const request = act('mail-brief-reopen', { id: arg }, '다시 할 일에 넣었습니다.');
        const finish = res => {
          if (okNow(res, my)) {
            const cleanId = String(arg).trim();
            let cleared = false;
            if (room.st.briefDraftLife?.verifyMethods) {
              if (Object.hasOwn(room.st.briefDraftLife.verifyMethods, arg)) {
                delete room.st.briefDraftLife.verifyMethods[arg];
                cleared = true;
              }
              if (cleanId && Object.hasOwn(room.st.briefDraftLife.verifyMethods, cleanId)) {
                delete room.st.briefDraftLife.verifyMethods[cleanId];
                cleared = true;
              }
            }
            if (cleanId && typeof room.st.briefDraftLife?.verifyFocus === 'string' && room.st.briefDraftLife.verifyFocus.startsWith(`${cleanId}|`)) {
              delete room.st.briefDraftLife.verifyFocus;
            }
            if (cleared) changed();
          }
        };
        return { request, finish };
      }
      return true;
    case 'ar-brief-verify-method': {
      if (room.st.busy) return true;
      const rawArg = typeof arg === 'string' ? arg : '';
      const sep = rawArg.lastIndexOf('|');
      const targetId = (sep >= 0 ? rawArg.slice(0, sep) : '').trim();
      const method = (sep >= 0 ? rawArg.slice(sep + 1) : '').trim();
      if (!targetId || (method !== 'site' && method !== 'app' && method !== 'phone' && method !== 'elsewhere')) return true;
      const curBrief = keepBriefExtras(room, normBrief(room.st.snap?.brief), room.st.snap?.brief);
      const rawLocalKey = curBrief?.report?.localKey !== undefined ? curBrief.report.localKey : room.st.snap?.brief?.report?.localKey;
      const sessionKey = typeof rawLocalKey === 'string' ? rawLocalKey : '';
      if (!room.st.briefDraftLife || typeof room.st.briefDraftLife !== 'object') room.st.briefDraftLife = {};
      if (!room.st.briefDraftLife.verifyMethods || typeof room.st.briefDraftLife.verifyMethods !== 'object') room.st.briefDraftLife.verifyMethods = {};
      room.st.briefDraftLife.verifyMethods[targetId] = { session: sessionKey, method };
      room.st.briefDraftLife.verifyFocus = `${targetId}|${method}`;
      room.st.briefClear = false;
      room.st.briefDisconnect = null;
      room.st.live = '';
      changed();
      return true;
    }
    case 'ar-brief-verified': {
      if (room.st.busy) return true;
      const methodNames = { site: '사이트', app: '앱', phone: '전화', elsewhere: '기타' };
      const curBrief = keepBriefExtras(room, normBrief(room.st.snap?.brief), room.st.snap?.brief);
      const rawLocalKey = curBrief?.report?.localKey !== undefined ? curBrief.report.localKey : room.st.snap?.brief?.report?.localKey;
      const sessionKey = typeof rawLocalKey === 'string' ? rawLocalKey : '';
      const rawArg = typeof arg === 'string' ? arg : '';
      const sep = rawArg.lastIndexOf('|');
      const targetId = (sep >= 0 ? rawArg.slice(0, sep) : rawArg).trim();
      let method = (sep >= 0 ? rawArg.slice(sep + 1) : '').trim();
      if (!method && targetId) {
        const saved = room.st.briefDraftLife?.verifyMethods?.[targetId];
        if (saved && typeof saved === 'object' && (!sessionKey || !saved.session || saved.session === sessionKey)) method = String(saved.method || '');
      }
      if (!targetId || !Object.hasOwn(methodNames, method)) {
        if (targetId) tell('외부에서 처리한 방법을 먼저 선택해 주세요.');
        return true;
      }
      room.st.briefClear = false;
      room.st.briefDisconnect = null;
      const request = act(
        'mail-brief-verified',
        { session: rawLocalKey, id: targetId, method },
        r => r?.ok === true ? `${methodNames[method]} 처리 기록과 함께 완료로 표시했습니다.` : (briefSayCode(r?.code, 'mail-brief-verified', onlyMode) || '완료 기록을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.')
      );
      const finish = res => {
        if (okNow(res, my)) {
          if (room.st.briefDraftLife?.verifyMethods) delete room.st.briefDraftLife.verifyMethods[targetId];
          if (typeof room.st.briefDraftLife?.verifyFocus === 'string' && room.st.briefDraftLife.verifyFocus.startsWith(`${targetId}|`)) {
            delete room.st.briefDraftLife.verifyFocus;
          }
        } else if (my === room.gen && res && res.ok !== true && !room.st.live) {
          tell('완료 기록을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.');
        }
      };
      return { request, finish };
    }
    case 'ar-brief-coach': {
      if (room.st.busy || (arg !== 'on' && arg !== 'off' && arg !== 'confirm' && arg !== 'cancel')) return true;
      if (arg === 'off') {
        if (!room.st.briefCoachConfirm) {
          room.st.briefCoachConfirm = true;
          room.st.briefDraftLife.coachConfirm = true;
          room.st.briefClear = false;
          room.st.briefDisconnect = null;
          room.st.briefConnect = null;
          room.briefConnKey = '';
          changed();
        }
        return true;
      }
      if (arg === 'cancel') {
        if (room.st.briefCoachConfirm) {
          room.st.briefCoachConfirm = false;
          room.st.briefDraftLife.coachConfirm = false;
          changed();
        }
        return true;
      }
      if (arg === 'confirm' && !room.st.briefCoachConfirm) return true;
      const nextOn = arg === 'on';
      room.st.briefCoachConfirm = false;
      room.st.briefDraftLife.coachConfirm = false;
      room.st.briefClear = false;
      room.st.briefDisconnect = null;
      room.st.briefConnect = null;
      room.briefConnKey = '';
      return { request: act(
        'mail-brief-coach',
        { on: nextOn },
        nextOn ? '내 답장 방식 배우기를 켰습니다.' : '내 답장 방식을 끄고 초기화했습니다.'
      ) };
    }
    case 'ar-brief-delegate': {
      if (room.st.busy) return true;
      const rawTargetArg = typeof arg === 'string' ? arg : '';
      const sep = rawTargetArg.indexOf(':');
      if (sep <= 0) return true;
      const target = rawTargetArg.slice(0, sep);
      const id = rawTargetArg.slice(sep + 1);
      if ((target !== 'quote' && target !== 'order') || !id.trim()) return true;
      const repItems = room.st.snap?.brief?.report?.items;
      const briefItem = Array.isArray(repItems) ? repItems.find(x => x && String(x.id ?? '') === id) : null;
      if (briefItem && Array.isArray(briefItem.targets) && !briefItem.targets.includes(target)) return true;
      room.st.briefCoachConfirm = false;
      room.st.briefDraftLife.coachConfirm = false;
      room.st.briefClear = false;
      room.st.briefDisconnect = null;
      room.st.briefConnect = null;
      room.briefConnKey = '';
      const who = target === 'quote' ? '견적 비서' : '주문 비서';
      return { request: act(
        'mail-brief-delegate',
        { id, target },
        `${who} 검토 결과를 표시했습니다. 생성 결과는 암호화된 보고에 남지만 화면에서 사용자가 편집한 글은 저장되지 않습니다. 자동 등록이나 발송은 하지 않습니다.`
      ) };
    }
    case 'ar-brief-today': {
      const targetId = typeof arg === 'string' ? arg.trim() : '';
      if (!targetId) return true;
      const curBrief = keepBriefExtras(room, normBrief(room.st.snap?.brief), room.st.snap?.brief);
      const fups = Array.isArray(curBrief?.report?.followups) ? curBrief.report.followups : [];
      if (!fups.some(f => f && !f.done && f.id === targetId)) return true;
      if (!room.st.busy) { room.st.briefClear = false; room.st.briefDisconnect = null; room.st.briefHold = null; }
      room.st.briefFilter = '치프 할 일';
      room.st.briefId = targetId;
      changed();
      return true;
    }
    case 'ar-brief-deadline':
    case 'ar-brief-remind':
    case 'ar-brief-reset-deadline':
    case 'ar-brief-cancel-remind': {
      if (room.st.busy || room.st.briefDisconnect || room.st.briefConnect || briefFollowupUnreadable()) return true;
      if (globalThis.navigator?.onLine === false) return true;
      const curBrief = keepBriefExtras(room, normBrief(room.st.snap?.brief), room.st.snap?.brief);
      if (!curBrief || curBrief.offline === true || room.st.snap?.brief?.offline === true) return true;
      const providers = Array.isArray(curBrief.providers) ? curBrief.providers : [];
      const hasReconnect = Boolean(curBrief.reconnect || room.st.snap?.brief?.reconnect) || providers.some(p => p.reconnect);
      const isDisconnected = onlyMode
        ? !(providers.length ? providers.some(p => p.connected && !p.reconnect) : Boolean(curBrief.connected))
        : (room.st.snap?.brief?.connected === false || (providers.length > 0 && !providers.some(p => p.connected && !p.reconnect)));
      if (isDisconnected || hasReconnect) return true;
      const isClearAct = a === 'ar-brief-reset-deadline' || a === 'ar-brief-cancel-remind';
      const rawArg = typeof arg === 'string' ? arg : '';
      const sep = rawArg.lastIndexOf('|');
      const targetId = (sep >= 0 ? rawArg.slice(0, sep) : (isClearAct ? rawArg : '')).trim();
      const date = isClearAct ? '' : (sep >= 0 ? rawArg.slice(sep + 1).trim() : '');
      if (!targetId || (!isClearAct && !isBriefIsoDay(date))) return true;
      const fups = Array.isArray(curBrief.report?.followups) ? curBrief.report.followups : [];
      const matched = fups.filter(f => f && !f.done && f.id === targetId);
      if (matched.length !== 1) return true;
      const target = matched[0];
      if (!target.planning || typeof target.planning !== 'object') return true;
      if (a === 'ar-brief-reset-deadline' && target.planning.manual !== true) return true;
      if (a === 'ar-brief-cancel-remind' && !target.planning.wake) return true;
      const connSig = briefConnSig(room.st.snap?.brief);
      if (a === 'ar-brief-remind') {
        const today = isBriefIsoDay(target.planning.today) ? target.planning.today : '';
        if (!today || date <= today) {
          room.st.briefClear = false;
          room.st.briefId = targetId;
          room.st.briefHold = { dept: room.st.departmentId, conn: connSig, id: targetId, act: a, date, snap: room.st.snap, busy: false };
          tell('다시 알림은 내일부터 예약할 수 있습니다. 마감 알림은 유지됩니다.');
          return true;
        }
      }
      room.st.briefClear = false;
      room.st.briefId = targetId;
      room.st.briefHold = { dept: room.st.departmentId, conn: connSig, id: targetId, act: a, date: isClearAct ? '' : date, snap: room.st.snap, busy: true };
      const field = (a === 'ar-brief-deadline' || a === 'ar-brief-reset-deadline') ? 'due' : 'wake';
      return { request: act('mail-brief-plan', { id: targetId, field, date }, () => {
        const isOn = normBrief(room.st.snap?.brief)?.on === true;
        const offNote = !isOn && date ? ' 정기 보고가 켜져야 알림이 표시됩니다.' : '';
        if (a === 'ar-brief-deadline') return '마감일을 변경했습니다.' + offNote;
        if (a === 'ar-brief-remind') return '다시 알림을 예약했습니다.' + offNote;
        if (a === 'ar-brief-reset-deadline') return '원래 마감으로 되돌렸습니다.';
        return '다시 알림을 해제했습니다.';
      }) };
    }
    case 'ar-brief-skip': {
      const targetId = typeof arg === 'string' ? arg.trim() : '';
      if (!targetId || room.st.busy || room.st.briefDisconnect || room.st.briefConnect || briefFollowupUnreadable()) return true;
      if (globalThis.navigator?.onLine === false) return true;
      const curBrief = keepBriefExtras(room, normBrief(room.st.snap?.brief), room.st.snap?.brief);
      if (!curBrief || curBrief.offline === true || room.st.snap?.brief?.offline === true) return true;
      const providers = Array.isArray(curBrief.providers) ? curBrief.providers : [];
      const hasReconnect = Boolean(curBrief.reconnect || room.st.snap?.brief?.reconnect) || providers.some(p => p.reconnect);
      const isDisconnected = onlyMode
        ? !(providers.length ? providers.some(p => p.connected && !p.reconnect) : Boolean(curBrief.connected))
        : (room.st.snap?.brief?.connected === false || (providers.length > 0 && !providers.some(p => p.connected && !p.reconnect)));
      if (isDisconnected || hasReconnect) return true;
      const fups = Array.isArray(curBrief.report?.followups) ? curBrief.report.followups : [];
      const matched = fups.filter(f => f && !f.done && f.id === targetId);
      if (matched.length !== 1) return true;
      const comp = matched[0].completion;
      if (!comp || typeof comp !== 'object' || !BRIEF_RESTORE_UUID_RE.test(String(comp.token || ''))) return true;
      room.st.briefClear = false;
      room.st.briefId = targetId;
      room.st.briefHold = { dept: room.st.departmentId, conn: briefConnSig(room.st.snap?.brief), id: targetId, act: 'ar-brief-skip', date: '', snap: room.st.snap, busy: true };
      return { request: act('mail-brief-skip', { id: targetId, token: comp.token }, '완료 제안을 닫았습니다.') };
    }
    case 'ar-brief-high':
    case 'ar-brief-low':
    case 'ar-brief-normal': {
      if (room.st.busy) return true;
      if (!arg || ['치프 할 일', '영업 비서', '후속 연락', '완료한 일', '시험 메일'].includes(room.st.briefFilter)) return true;
      const bRep = normBrief(room.st.snap?.brief)?.report;
      if (bRep?.items?.some(i => i.id === arg && i.status.trim() === '시험 메일')) return true;
      if (bRep?.items?.some(i => Boolean(i.preference)) && bRep?.items?.some(i => i.id === arg && !i.preference)) return true;
      if (bRep?.followups?.some(f => f.id === arg) && !bRep?.items?.some(i => i.id === arg && i.status.trim() !== '시험 메일')) return true;
      if (!room.st.busy) { room.st.briefClear = false; room.st.briefDisconnect = null; }
      const level = a === 'ar-brief-high' ? 'high' : a === 'ar-brief-low' ? 'low' : 'normal';
      if (!room.st.busy) room.st.briefId = arg;
      return { request: act('mail-brief-priority', { id: arg, level }, '') };
    }
    case 'ar-brief-restore': {
      if (room.st.busy || room.st.briefDisconnect || room.st.briefConnect || briefUnreadable()) return true;
      if (typeof arg !== 'string' || !BRIEF_RESTORE_UUID_RE.test(arg)) return true;
      const curBrief = keepBriefExtras(room, normBrief(room.st.snap?.brief), room.st.snap?.brief);
      if (!curBrief) return true;
      const providers = Array.isArray(curBrief.providers) ? curBrief.providers : [];
      const hasReconnect = Boolean(curBrief.reconnect || room.st.snap?.brief?.reconnect) || providers.some(p => p.reconnect);
      const isDisconnected = onlyMode
        ? !(providers.length ? providers.some(p => p.connected && !p.reconnect) : Boolean(curBrief.connected))
        : (room.st.snap?.brief?.connected === false || (providers.length > 0 && !providers.some(p => p.connected && !p.reconnect)));
      if (isDisconnected || hasReconnect) return true;
      const bRep = curBrief.report;
      if (!bRep || bRep.partial || bRep.grouped) return true;
      const restorable = Array.isArray(bRep.restorable) ? bRep.restorable : [];
      if (!restorable.some(r => r && r.id === arg)) return true;
      room.st.briefClear = false;
      const matchBriefFilter = (item, flt) => {
        if (!flt) return true;
        const primary = String(item?.status || '참고').trim() || '참고';
        return primary === flt || (Array.isArray(item?.tags) && item.tags.some(t => String(t || '').trim() === flt));
      };
      return { request: act('mail-brief-classify', { id: arg, value: 'auto' }, () => {
        const nextRep = keepBriefExtras(room, normBrief(room.st.snap?.brief), room.st.snap?.brief)?.report;
        const nextItems = Array.isArray(nextRep?.items)
          ? nextRep.items.filter(i => String(i?.status || '').trim() !== '시험 메일')
          : [];
        const sameId = nextItems.filter(i => i?.id === arg);
        const found = sameId.length === 1 ? sameId[0] : null;
        if (found) {
          room.st.briefId = found.id;
          if (
            ['치프 할 일', '영업 비서', '후속 연락', '완료한 일', '시험 메일'].includes(room.st.briefFilter) ||
            (room.st.briefFilter && !matchBriefFilter(found, room.st.briefFilter))
          ) {
            const nextPrimary = String(found.status || '참고').trim() || '참고';
            room.st.briefFilter = VALID_BRIEF_STATUS_FILTERS.has(nextPrimary) && nextItems.some(i => matchBriefFilter(i, nextPrimary))
              ? nextPrimary
              : '';
          }
          return '자동 판단으로 복원했습니다.';
        }
        room.st.briefId = null;
        if (
          room.st.briefFilter &&
          !['치프 할 일', '영업 비서', '후속 연락', '완료한 일', '시험 메일'].includes(room.st.briefFilter) &&
          nextItems.length &&
          !nextItems.some(i => matchBriefFilter(i, room.st.briefFilter))
        ) {
          room.st.briefFilter = '';
        }
        return '자동 판단으로 복원했습니다. 같은 대화의 대표 메일이 바뀌어 현재 목록에는 표시되지 않습니다.';
      }) };
    }
    case 'ar-brief-class-auto':
    case 'ar-brief-class-reply':
    case 'ar-brief-class-direct':
    case 'ar-brief-class-note': {
      if (room.st.busy || room.st.briefDisconnect || room.st.briefConnect || briefUnreadable()) return true;
      if (!arg || ['치프 할 일', '영업 비서', '후속 연락', '완료한 일', '시험 메일'].includes(room.st.briefFilter)) return true;
      const curBrief = keepBriefExtras(room, normBrief(room.st.snap?.brief), room.st.snap?.brief);
      if (!curBrief) return true;
      const providers = Array.isArray(curBrief.providers) ? curBrief.providers : [];
      const hasReconnect = Boolean(curBrief.reconnect || room.st.snap?.brief?.reconnect) || providers.some(p => p.reconnect);
      const isDisconnected = onlyMode
        ? !(providers.length ? providers.some(p => p.connected && !p.reconnect) : Boolean(curBrief.connected))
        : (room.st.snap?.brief?.connected === false || (providers.length > 0 && !providers.some(p => p.connected && !p.reconnect)));
      if (isDisconnected || hasReconnect) return true;
      const bRep = curBrief.report;
      const prevAll = Array.isArray(bRep?.items) ? bRep.items : [];
      const matchedTargets = prevAll.filter(i => i?.id === arg && String(i?.status || '').trim() !== '시험 메일');
      const target = matchedTargets.length === 1 ? matchedTargets[0] : null;
      if (!target || String(target.status || '').trim() === '시험 메일' || target.done === true || String(target.status || '').trim() === '완료한 일') return true;
      if (!VALID_BRIEF_CORRECTIONS.has(target.correction)) return true;
      if (bRep?.followups?.some(f => f.id === arg) && !prevAll.some(i => i.id === arg && String(i.status || '').trim() !== '시험 메일')) return true;
      room.st.briefClear = false;
      const matchBriefFilter = (item, flt) => {
        if (!flt) return true;
        const primary = String(item?.status || '참고').trim() || '참고';
        return primary === flt || (Array.isArray(item?.tags) && item.tags.some(t => String(t || '').trim() === flt));
      };
      room.st.briefId = arg;
      const value = a === 'ar-brief-class-reply' ? 'reply'
        : a === 'ar-brief-class-direct' ? 'direct'
        : a === 'ar-brief-class-note' ? 'note'
        : 'auto';
      return { request: act('mail-brief-classify', { id: arg, value }, () => {
        const nextRep = keepBriefExtras(room, normBrief(room.st.snap?.brief), room.st.snap?.brief)?.report;
        const nextItems = Array.isArray(nextRep?.items)
          ? nextRep.items.filter(i => String(i?.status || '').trim() !== '시험 메일')
          : [];
        const sameId = nextItems.filter(i => i?.id === arg);
        const found = sameId.length === 1 ? sameId[0] : null;
        if (found) {
          room.st.briefId = found.id;
          if (room.st.briefFilter && !matchBriefFilter(found, room.st.briefFilter)) {
            const nextPrimary = String(found.status || '참고').trim() || '참고';
            room.st.briefFilter = VALID_BRIEF_STATUS_FILTERS.has(nextPrimary) && nextItems.some(i => matchBriefFilter(i, nextPrimary))
              ? nextPrimary
              : '';
          }
          return '선택한 원문의 분류를 저장했습니다.';
        }
        room.st.briefId = null;
        if (room.st.briefFilter && nextItems.length && !nextItems.some(i => matchBriefFilter(i, room.st.briefFilter))) {
          room.st.briefFilter = '';
        }
        const canRestore = Array.isArray(nextRep?.restorable) && nextRep.restorable.some(r => r && r.id === arg);
        return canRestore
          ? '선택한 원문의 분류를 저장했습니다. 같은 대화의 대표 원문이 바뀌어 이 메일은 현재 목록에서 빠졌습니다. 목록 위에서 자동 판단으로 되돌릴 수 있습니다.'
          : '선택한 원문의 분류를 저장했습니다. 같은 대화의 대표 원문이 바뀌어 이 메일은 현재 목록에서 빠졌습니다.';
      }) };
    }
    case 'ar-brief-draft': {
      if (!arg || onlyMode || ['치프 할 일', '영업 비서', '후속 연락', '완료한 일', '시험 메일'].includes(room.st.briefFilter)) return true;
      const bRep = normBrief(room.st.snap?.brief)?.report;
      if (bRep?.items?.some(i => i.id === arg && i.status.trim() === '시험 메일')) return true;
      if (bRep?.followups?.some(f => f.id === arg) && !bRep?.items?.some(i => i.id === arg && i.status.trim() !== '시험 메일')) return true;
      const request = act('mail-brief-draft', { id: arg }, r => (
        r.duplicate ? '이미 만든 답장 초안을 열었습니다. 내용을 확인해 주세요.'
        : r.queued ? '답장 초안 작성을 요청했습니다. 완료되면 초안 목록에 추가됩니다.'
        : '답장 초안을 작성했습니다. 내용을 확인해 주세요.'
      ));
      const finish = res => {
        const draftId = res?.draft?.id ? String(res.draft.id) : '';
        if (my === room.gen && draftId && (res?.ok === true || res?.code === 'DUPLICATE')) {
          room.st.tab = 'mail';
          room.st.settings = false;
          room.st.showHidden.mail = false;
          room.st.cur.mail = draftId;
          room.st.briefOpen = false;
          room.st.briefClear = false;
          changed();
        }
      };
      return { request, finish };
    }
    case 'ar-brief-clear': {
      if (arg === 'ask') { if (!room.st.busy) { room.st.briefClear = true; room.st.live = ''; changed(); } return true; }
      if (arg === 'no') { if (!room.st.busy) { room.st.briefClear = false; room.st.live = ''; changed(); } return true; }
      if (arg === 'yes') {
        const request = act('mail-brief-clear', {}, '저장한 보고와 정기 보고 설정을 지웠습니다. 등록한 메일 일정과 당일 알림, 고친 초안, 입력한 실측 시간도 함께 지워졌습니다. 회사 일정 비서에 따로 추가한 일정은 남습니다.');
        const finish = res => {
          if (okNow(res, my)) { room.st.briefClear = false; room.st.briefOpen = null; room.st.briefId = null; room.st.briefFilter = ''; changed(); }
        };
        return { request, finish };
      }
      return true;
    }
    default: return false;
  }
}
