import {
  CRM_KINDS, DAY_MS, fail, kstDay, cleanText, oneLine, hoursSince, daysUntil, inquiryRoomOf,
  inquiryCustomerName, inquiryChannelOf, clipText, buildReminderDrafts,
} from './crm-hub-values.mjs';

export function createCrmReminders({ store, audit, access, buildCustomerRecords }) {
  const { sourceReader, nowIso, waitlistOnlyInquiry, requireCrm, logFailure, liveUser, canAccessCrm } = access;

  function buildReminders(user, { includeDismissed = false, src = sourceReader(user) } = {}) {
    const now = nowIso(), nowMs = Date.parse(now), today = kstDay(now);
    const list = [];
    const dismissalOf = id => store.get(CRM_KINDS.reminderDismissals, user.id + ':' + id);
    const isDismissed = id => {
      const d = dismissalOf(id);
      if (!d) return false;
      if (d.until && d.until > now) return true;
      return d.done === true;
    };

    // 1) PULSE 시안 72시간+ 무응답 / 다음 연락일 도래
    for (const proj of src.projects()) {
      if (proj.stage === 'archived') continue;
      const latestPreview = (proj.versions || []).filter(v => v.kind === 'preview').at(-1);
      const previewAtMs = latestPreview?.createdAt ? Date.parse(latestPreview.createdAt) : NaN;
      const customerRespondedAfterPreview = Number.isFinite(previewAtMs) && (proj.messages || []).some(m => {
        if (m.author !== 'customer') return false;
        const msgMs = Date.parse(m.at || '');
        return Number.isFinite(msgMs) && msgMs >= previewAtMs;
      });
      if (proj.stage !== 'delivered' && latestPreview && !latestPreview.approvedAt && latestPreview.createdAt && !customerRespondedAfterPreview) {
        const waitH = hoursSince(latestPreview.createdAt, nowMs);
        if (waitH >= 72) {
          const id = `pulse-preview:${proj.id}:${latestPreview.id || 'latest'}`;
          if (includeDismissed || !isDismissed(id)) {
            list.push({
              id,
              projectId: proj.id,
              kind: 'pulse_preview_idle',
              room: 'pulse',
              priority: waitH >= 120 ? 0 : 1,
              title: `${proj.title} 시안 확인 안내`,
              customerName: proj.customerName || '고객',
              reason: `시안을 올린 지 ${Math.floor(waitH / 24)}일(${waitH}시간)째 고객 응답이 없어요.`,
              waitingSince: latestPreview.createdAt,
              waitingHours: waitH,
              dueDate: proj.dueDate || '',
              recommendedLang: proj.locale === 'en' ? 'en' : 'ko',
              drafts: buildReminderDrafts({ kind: 'pulse_preview_idle', customerName: proj.customerName, title: proj.title, waitingHours: waitH }),
              href: '/?tab=crm&section=projects&project=' + encodeURIComponent(proj.id),
            });
          }
        }
      }
      if (proj.nextContactDate && proj.nextContactDate <= today) {
        const id = `pulse-followup:${proj.id}:${proj.nextContactDate}`;
        const diff = daysUntil(proj.nextContactDate, today);
        if (includeDismissed || !isDismissed(id)) {
          list.push({
            id,
            projectId: proj.id,
            kind: 'pulse_followup_due',
            room: 'pulse',
            priority: diff !== null && diff < 0 ? 0 : 1,
            title: `${proj.title} 약속된 후속 연락`,
            customerName: proj.customerName || '고객',
            reason: diff !== null && diff < 0 ? `다음 연락일이 ${-diff}일 지났어요.` : '오늘 고객에게 연락하기로 잡힌 날이에요.',
            waitingSince: proj.nextContactDate + 'T00:00:00+09:00',
            waitingHours: hoursSince(proj.nextContactDate + 'T00:00:00+09:00', nowMs),
            dueDate: proj.nextContactDate,
            recommendedLang: proj.locale === 'en' ? 'en' : 'ko',
            drafts: buildReminderDrafts({ kind: 'pulse_followup_due', customerName: proj.customerName, title: proj.title }),
            href: '/?tab=crm&section=projects&project=' + encodeURIComponent(proj.id) + '&followUp=1',
          });
        }
      }
    }

    // 2) 홈페이지 문의 24시간+ 미답변
    for (const row of src.inquiries()) {
      if (!['new', 'reviewing'].includes(row.status) || waitlistOnlyInquiry(row)) continue;
      const waitH = hoursSince(row.createdAt, nowMs);
      if (waitH < 24) continue;
      const id = `inquiry-overdue:${row.id}`;
      if (!includeDismissed && isDismissed(id)) continue;
      const who = inquiryCustomerName(row);
      const label = row.classification?.label || row.type || '고객 문의';
      list.push({
        id,
        kind: 'inquiry_overdue',
        room: inquiryRoomOf(row),
        priority: waitH >= 48 ? 0 : 1,
        title: `${label} 답변 지연`,
        customerName: who,
        reason: `문의 접수 후 ${waitH}시간째 답변이 나가지 않았어요.`,
        waitingSince: row.createdAt,
        waitingHours: waitH,
        dueDate: '',
        recommendedLang: 'ko',
        drafts: buildReminderDrafts({ kind: 'inquiry_overdue', customerName: who, title: label, waitingHours: waitH }),
        href: '/?tab=crm&section=inquiries&inquiryId=' + encodeURIComponent(row.id),
      });
    }

    // 3) PATH 유학 상담 마감 D-7 또는 48시간+ 대기
    for (const c of src.pathCases()) {
      if (c.status === 'closed') continue;
      const left = daysUntil(c.deadline, today);
      const waitH = hoursSince(c.updatedAt || c.createdAt, nowMs);
      const nearDeadline = left !== null && left <= 7;
      const idle = waitH >= 48 && c.status !== 'answered';
      if (!nearDeadline && !idle) continue;
      const id = `path-reminder:${c.id}:${c.deadline || 'wait'}`;
      if (!includeDismissed && isDismissed(id)) continue;
      const lang = ['ko', 'mn', 'en'].includes(c.lang) ? c.lang : 'ko';
      const reason = nearDeadline
        ? (left < 0 ? `유학 정착 기한이 ${-left}일 지났어요.` : left === 0 ? '유학 정착 기한이 오늘이에요.' : `유학 정착 기한이 ${left}일 남았어요.`)
        : `상담 접수 후 ${waitH}시간째 기다리고 있어요.`;
      list.push({
        id,
        caseId: c.id,
        kind: 'path_deadline_soon',
        room: 'path',
        priority: c.urgent || (left !== null && left <= 2) ? 0 : 1,
        title: c.wants ? c.wants.slice(0, 60) : '유학 정착 상담 확인',
        customerName: '유학 상담 학생',
        reason,
        waitingSince: c.updatedAt || c.createdAt,
        waitingHours: waitH,
        dueDate: c.deadline || '',
        recommendedLang: lang,
        drafts: buildReminderDrafts({ kind: 'path_deadline_soon', customerName: '', title: c.wants || '유학 정착 준비', dueDate: c.deadline }),
        href: '/?tab=crm&section=path&caseId=' + encodeURIComponent(c.id),
      });
    }

    list.sort((a, b) => a.priority - b.priority || b.waitingHours - a.waitingHours || a.id.localeCompare(b.id));
    return list;
  }

  function listReminders(actor) {
    const user = requireCrm(actor);
    const items = buildReminders(user);
    return { items, total: items.length, generatedAt: nowIso() };
  }

  function dismissReminder(actor, id, input = {}) {
    const user = requireCrm(actor, { write: true });
    const cleanId = cleanText(String(id || ''), 160, '리마인더 ID', true);
    const snoozeDays = input?.snoozeDays === undefined ? 3 : Number(input.snoozeDays);
    if (![0, 1, 3, 7].includes(snoozeDays)) throw fail('다시 알림 기간은 1일, 3일, 7일 또는 완료(0) 중에서 골라 주세요.');
    const at = nowIso();
    const until = snoozeDays > 0 ? new Date(Date.parse(at) + snoozeDays * DAY_MS).toISOString() : null;
    const record = { id: cleanId, userId: user.id, done: snoozeDays === 0, until, at };
    store.put(CRM_KINDS.reminderDismissals, user.id + ':' + cleanId, record);
    audit(user, 'crm-reminder-dismissed', cleanId);
    return { ok: true, dismissal: record };
  }

  // 접수 자동 분류(cs-triage: 등급 · 부서 · 자주 묻는 질문)가 이 문의를 나눈 때. 문의 줄의 분류(classification)는 읽을 때마다 새로 계산해 시각이 없어 자동 분류 기록(csTriageMeta)의 시각을 쓴다.
  // 분류 결과가 바뀌어 다시 나눴으면 그때(reclassifiedAt), 아니면 처음 나눈 때(triagedAt). 기록이 없으면(솔리오 피드백, 자동 분류 전에 들어온 문의) ''
  function inquiryClassifiedAt(id, onError = null) {
    let meta = null;
    try { meta = store.get('csTriageMeta', id); } catch (error) { meta = null; onError?.(error); }
    for (const at of [meta?.reclassifiedAt, meta?.triagedAt]) {
      const ms = typeof at === 'string' ? Date.parse(at) : NaN;
      if (Number.isFinite(ms)) return new Date(ms).toISOString();
    }
    return '';
  }

  // 사무실 자세히 칸의 고객 요약. 합쳐진 고객 기록(buildCustomerRecords, 고객 관리의 고객 기록과 같은 권한 범위)에서 문의 수, 프로젝트 수,
  // 처음 함께한 날(문의 · 프로젝트 · 상담이 처음 생긴 날, 한국 날짜)부터 지난 날 수, 가장 최근에 만든 프로젝트의 담당, 이 문의를 뺀 최근 문의 · 프로젝트 5개(새것부터)를 문의 id별로 낸다.
  // 고객 기록 계산이 실패하면 운영 기록에 남기고 빈 표를 돌려(고객 요약 null) 긴급 대기는 그대로 연다.
  // 이력은 고객마다 타임라인을 한 번만 훑어 최근 문의 · 프로젝트 여섯 개를 잡아 두고, 문의마다 자기를 빼고 다섯을 쓴다(같은 고객 문의가 쌓여도 타임라인을 다시 훑지 않는다)
  function inquiryCustomerSummaries(user, src, inquiryIds, now) {
    const out = new Map();
    let records;
    try { records = buildCustomerRecords(user, src); } catch (error) { logFailure('SYNK_CRM_URGENT_CUSTOMER_SUMMARY_FAILED', error); return out; }
    const today = kstDay(now);
    for (const record of records) {
      let recent = null, base = null;
      for (const inquiry of record.inquiries) {
        if (!inquiryIds.has(inquiry.id)) continue;
        if (!recent) {
          recent = [];
          for (const entry of record.timeline) {
            if (entry.kind !== 'project' && entry.kind !== 'inquiry') continue;
            recent.push({ id: entry.id, row: { kind: entry.kind, title: String(entry.title || ''), date: kstDay(entry.at) } });
            if (recent.length === 6) break;
          }
          const firstDay = kstDay(record._firstAt);
          const since = firstDay ? daysUntil(today, firstDay) : null;
          base = {
            inquiries: record.inquiries.length,
            projects: record.projects.length,
            sinceDays: since === null ? null : Math.max(0, since),
            ownerName: record._latestProject?.ownerName || '',
          };
        }
        out.set(inquiry.id, {
          ...base,
          history: recent.filter(entry => entry.id !== 'inq:' + inquiry.id).slice(0, 5).map(entry => ({ ...entry.row })),
        });
      }
    }
    return out;
  }

  function urgentQueue(actor) {
    const user = liveUser(actor);
    const now = nowIso(), nowMs = Date.parse(now);
    const items = [];
    const src = sourceReader(user);
    // 문의 전문 · 메일 주소 · 고객 요약은 문의 자세히(websiteInquiries.get: 관리자만)와 고객 기록(requireCrm)을 둘 다 열 수 있는 사람에게만 싣는다.
    // 지금은 문의 줄이 관리자에게만 오르므로(safeInquiries) 문의 줄이 있으면 늘 참이다. 문의 줄을 다른 역할로 넓혀도 이 세 칸이 함께 넓어지지 않게 따로 본다
    const inquiryDetail = user.role === 'admin' && canAccessCrm(user);
    // 분류 기록을 못 읽으면 시각은 비우고 운영 기록에는 요청마다 한 번만 남긴다
    let triageLogged = false;
    const triageError = error => { if (triageLogged) return; triageLogged = true; logFailure('SYNK_CRM_URGENT_TRIAGE_META_FAILED', error); };
    const openInquiries = src.inquiries().filter(row => ['new', 'reviewing'].includes(row.status) && !waitlistOnlyInquiry(row));
    // 고객 기록은 문의 줄이 있을 때만 한 번 계산해 문의 줄들이 나눠 쓴다
    const customers = inquiryDetail && openInquiries.length
      ? inquiryCustomerSummaries(user, src, new Set(openInquiries.map(row => row.id)), now)
      : null;

    // 1) 홈페이지 신규·검토중 문의 / 솔리오 앱 피드백 (관리자)
    for (const row of openInquiries) {
      const waitH = hoursSince(row.createdAt, nowMs);
      const isSolio = row.source === 'solio-app';
      const label = row.classification?.label || row.type || '고객 문의';
      items.push({
        id: 'crm-inq:' + row.id,
        kind: 'inquiry',
        room: inquiryRoomOf(row),
        priority: row.status === 'new' && waitH >= 24 ? 0 : row.status === 'new' ? 1 : 2,
        title: `${isSolio ? '[솔리오] ' : ''}${label}`,
        customerName: inquiryCustomerName(row),
        summary: String(row.message || '').slice(0, 180),
        waitingSince: row.createdAt,
        waitingHours: waitH,
        dueDate: '',
        href: '/?tab=crm&section=inquiries&inquiryId=' + encodeURIComponent(row.id),
        draftReply: row.replyDraft || '',
        channel: inquiryChannelOf(row),
        inquiryType: row.classification?.label || row.type || '',
        classifiedAt: inquiryClassifiedAt(row.id, triageError),
        ...(inquiryDetail ? {
          email: oneLine(row.email || '', 320),
          message: clipText(row.message, 4000),
          customer: customers?.get(row.id) || null,
        } : {}),
      });
    }

    // 2) PATH 급함 · 위험확인 · 새 상담 (PATH 권한자)
    const queuedPathIds = new Set();
    for (const c of src.pathCases()) {
      if (c.status === 'closed') continue;
      if (!c.urgent && !c.needsCheck && c.status !== 'new' && !c.waiting) continue;
      queuedPathIds.add(c.id);
      const waitH = hoursSince(c.updatedAt || c.createdAt, nowMs);
      items.push({
        id: 'crm-path:' + c.id,
        kind: 'path_case',
        room: 'path',
        priority: c.urgent || c.needsCheck ? 0 : 1,
        title: c.urgent ? `[긴급] ${c.wants || '유학 정착 상담'}` : (c.wants || '새 유학 정착 상담'),
        customerName: '유학 상담 학생',
        summary: c.needsCheck ? '위험 여부 직접 확인이 필요한 학생 상담이에요.' : '학생이 상담사의 답변을 기다리고 있어요.',
        waitingSince: c.updatedAt || c.createdAt,
        waitingHours: waitH,
        dueDate: c.deadline || '',
        href: '/?tab=crm&section=path&caseId=' + encodeURIComponent(c.id),
        draftReply: '',
      });
    }

    // 3) 방치 · 마감 리마인더 (문의 지연 및 이미 오른 유학 상담과 중복되는 건 제외)
    for (const r of buildReminders(user, { src })) {
      if (r.kind === 'inquiry_overdue') continue;
      if (r.kind === 'path_deadline_soon' && r.caseId && queuedPathIds.has(r.caseId)) continue;
      items.push({
        id: 'crm-rem:' + r.id,
        reminderId: r.id,
        kind: 'reminder',
        room: r.room,
        priority: r.priority,
        title: r.title,
        customerName: r.customerName,
        summary: r.reason,
        waitingSince: r.waitingSince,
        waitingHours: r.waitingHours,
        dueDate: r.dueDate,
        href: r.href,
        draftReply: r.drafts?.[r.recommendedLang || 'ko'] || '',
        recommendedLang: r.recommendedLang || 'ko',
        drafts: r.drafts,
      });
    }

    items.sort((a, b) => a.priority - b.priority || b.waitingHours - a.waitingHours || a.id.localeCompare(b.id));
    return { items, total: items.length, generatedAt: now };
  }

  return { listReminders, dismissReminder, urgentQueue };
}
