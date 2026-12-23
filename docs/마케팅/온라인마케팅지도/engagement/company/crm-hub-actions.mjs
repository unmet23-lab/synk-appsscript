import { randomUUID } from 'node:crypto';
import { isWorkspaceOwner } from './workspace-owner.mjs';
import { checkBaseReply, checkQuoteText, quoteBinding, quoteGrants, quoteClaims, quoteHash } from './inquiry-quote.mjs';
import { openInvitation, confirmInvitation } from './inquiry-acceptance.mjs';
import { quoteOutput } from './inquiry-quote-pdf.mjs';
import {
  CRM_KINDS, DAY_MS, CRM_ID_RE, fail, sha256, plain, kstDay, cleanText, oneLine, normalizeEmail,
  inquiryCustomerName,
} from './crm-hub-values.mjs';

export function createCrmActions({
  store, clientProjects, websiteInquiries, companyWork, pulseMail, pulseMarketing, postPerformance,
  audit, nowIso, liveUser, resolveCustomerId, readInquiryMeta, addCustomerNote,
}) {
  // 같은 받는 분께 가는 문의 메일 보내기는 한 줄로 세운다. 앞 보내기가 발송 기록과 상태를 남긴 뒤에 다음 보내기가 문의 번호와 발송 기록을 다시 본다.
  // 문의 답장 자동화가 승인한 답장을 보내는 순간 담당자가 같은 분의 다른 문의로 직접 답장해 두 통이 나가지 않게 한다(2026-12-14 문의 답장 GD2)
  // 줄마다 중계에 닿았을 수 있는 보내기 수를 센다. 줄에서 기다리는 사이 앞 보내기가 중계에 닿았으면, 발송 기록 확인 값(expectSent)을 주지 않은
  // 보내기(담당자가 화면에서 직접 보내기)도 보내지 않고 409로 돌려보낸다. 자동 답장과 직접 보내기 가운데 어느 쪽이 먼저 줄에 서도 한 통만 나간다(12-14 문의 답장 11회차 GPT)
  const inquiryReplyLines = new Map();
  async function inOneLine(key, work) {
    const line = inquiryReplyLines.get(key) || { tail: Promise.resolve(), relayed: 0 };
    const before = line.tail;
    const relayedSeen = line.relayed;
    let release;
    const mine = new Promise((resolve) => { release = resolve; });
    const tail = before.then(() => mine);
    line.tail = tail;
    inquiryReplyLines.set(key, line);
    try {
      await before;
      return await work({
        relayedWhileWaiting: () => line.relayed !== relayedSeen,
        markRelayed: () => { line.relayed += 1; },
      });
    } finally {
      release();
      if (line.tail === tail) inquiryReplyLines.delete(key);
    }
  }
  // 그 문의의 마지막 발송 시각(ms). 기록이 없으면(값이 없거나 null이거나 빈 글) null이고, 기록은 있는데 읽을 수 없는 시각이면 undefined다.
  // 읽을 수 없는 기록을 「발송 없음」으로 보면 이미 나간 메일 위에 또 보낼 수 있어 견주기 전에 멈춘다(12회차 GPT)
  const replySentMs = (id) => {
    const at = readInquiryMeta(id)?.replySentAt;
    if (at === undefined || at === null || at === '') return null;
    const ms = typeof at === 'number' ? at : typeof at === 'string' && at.trim() ? Date.parse(at) : NaN;
    return Number.isFinite(ms) && Math.abs(ms) <= 8.64e15 ? ms : undefined;
  };
  // expectSent: { 문의 id: 그 문의의 마지막 발송 시각(ms) 또는 null }. 보내는 쪽이 마지막으로 읽은 그 분의 발송 기록이다. 하나라도 지금과 다르면
  // 그사이 그 분께 다른 메일이 나간 것이니 보내기 전에 409로 거절한다(값이 없으면 보지 않는다. 사람이 화면에서 보내는 길은 그대로다)
  // 꼴을 모두 본 뒤에 기록과 견준다. 잘못된 항목이 하나라도 있으면 앞 항목의 기록이 지금과 달라도 400이다. 시각은 Date가 나타낼 수 있는 범위만 받는다(11회차 GPT)
  const plausibleSentMs = (v) => v === null || (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 8.64e15);
  const okInquiryId = (id) => /^[A-Za-z0-9_.:-]{1,200}$/.test(id);
  // 두 확인 값(expectSent, expectRevisions)의 꼴은 받는 분의 줄에 서기 전에 모두 본다. 꼴이 틀린 요청은 줄을 차지하지 않고,
  // 줄 안의 견주기(409)가 다른 확인 값의 꼴 오류(400)를 가리지 않는다(12회차 GPT · 카본)
  function checkExpectShapes(input) {
    if (input.expectSent !== undefined) {
      const entries = plain(input.expectSent) ? Object.entries(input.expectSent) : null;
      if (!entries || entries.length > 100 || entries.some(([id, expected]) => !okInquiryId(id) || !plausibleSentMs(expected))) {
        throw fail('발송 기록 확인 값을 확인해 주세요.', 400, 'SYNK_INQUIRY_BAD_EXPECT_SENT');
      }
    }
    if (input.expectRevisions !== undefined) {
      const entries = plain(input.expectRevisions) ? Object.entries(input.expectRevisions) : null;
      if (!entries || entries.length > 100 || entries.some(([id, rev]) => !okInquiryId(id) || !Number.isSafeInteger(rev) || rev < 0)) {
        throw fail('함께 답하는 문의 확인 값을 확인해 주세요.', 400, 'SYNK_INQUIRY_BAD_EXPECT_REVISIONS');
      }
    }
  }
  // 꼴은 checkExpectShapes가 줄에 서기 전에 봤다
  function checkExpectSent(expectSent) {
    if (expectSent === undefined) return;
    const entries = Object.entries(expectSent);
    if (entries.some(([id]) => replySentMs(id) === undefined)) {
      throw fail('이 분의 발송 기록을 읽지 못해 보내지 않았어요. 문의 접수에서 직접 확인해 주세요.', 409, 'SYNK_INQUIRY_SENT_UNREADABLE');
    }
    if (entries.some(([id, expected]) => replySentMs(id) !== expected)) {
      throw fail('그사이 이 분께 다른 답장 메일이 나갔어요. 새로 불러온 뒤 다시 확인해 주세요.', 409, 'SYNK_INQUIRY_SENT_MEANWHILE');
    }
  }
  // expectRevisions: { 문의 id: 보내는 쪽이 마지막으로 읽은 그 문의의 번호 }. 함께 답하는 그 분의 다른 문의가 그사이 고쳐졌거나(글, 상태) 없어졌거나
  // 다른 주소로 바뀌었으면 보내지 않고 409로 돌려보낸다. 보내는 쪽이 고친 글을 읽고 다시 쓰게 한다(값이 없으면 보지 않는다, 11회차 GPT)
  function checkExpectRevisions(user, expectRevisions, lineKey) {
    if (expectRevisions === undefined) return;
    for (const [id, rev] of Object.entries(expectRevisions)) {
      let other = null;
      try {
        const got = websiteInquiries.get(user, id);
        other = got?.item || got;
      } catch (error) {
        if (error?.status !== 404) throw error;
      }
      if (!other || other.revision !== rev || normalizeEmail(other.email || '') !== lineKey) {
        throw fail('함께 답하는 문의가 그사이 바뀌었어요. 새로 불러온 뒤 다시 확인해 주세요.', 409, 'SYNK_INQUIRY_ROWS_CHANGED');
      }
    }
  }
  // 확인 값(expectSent)을 준 보내기는 그 분 주소의 모든 문의가 확인 값에 있어야 한다. 보내는 쪽이 마지막으로 읽은 뒤 들어왔거나 이 주소로 바뀐 문의가
  // 있으면, 그 문의에 사람이 먼저 답했을 수 있으니(발송 기록이 있으면 그사이 발송, 없으면 새 문의) 보내지 않고 409로 돌려보내 다시 읽게 한다.
  // 확인 값에 든 문의의 기록만 견주면 그 틈의 발송을 놓친다(13회차 GPT). 확인 값이 없는 보내기(화면의 직접 보내기)는 그대로다
  function checkNoUnseenRows(user, expectSent, lineKey) {
    if (expectSent === undefined) return;
    let items = null;
    try { items = websiteInquiries.workspace(user)?.items; } catch { items = null; }
    if (!Array.isArray(items)) throw fail('이 분의 문의 목록을 읽지 못해 보내지 않았어요. 문의 접수에서 직접 확인해 주세요.', 409, 'SYNK_INQUIRY_SENT_UNREADABLE');
    const seen = new Set(Object.keys(expectSent));
    const unseen = items.filter((r) => r && normalizeEmail(r.email) === lineKey && !seen.has(String(r.id)));
    if (!unseen.length) return;
    const sent = unseen.map((r) => replySentMs(String(r.id)));
    if (sent.some((ms) => ms === undefined)) throw fail('이 분의 발송 기록을 읽지 못해 보내지 않았어요. 문의 접수에서 직접 확인해 주세요.', 409, 'SYNK_INQUIRY_SENT_UNREADABLE');
    if (sent.some((ms) => ms !== null)) throw fail('그사이 이 분께 다른 답장 메일이 나갔어요. 새로 불러온 뒤 다시 확인해 주세요.', 409, 'SYNK_INQUIRY_SENT_MEANWHILE');
    throw fail('그사이 이 분의 문의가 새로 들어왔어요. 새로 불러온 뒤 다시 확인해 주세요.', 409, 'SYNK_INQUIRY_ROWS_CHANGED');
  }

  const changedQuote = () => fail('승인한 견적과 문의가 달라 발송을 중단했어요.', 409, 'SYNK_QUOTE_CHANGED');
  const claimId = id => quoteHash(['v1',id]);
  function readGrant(approval) {
    const grant = store.get(quoteGrants,approval.decisionId);
    if (!grant?.dispatchedAt || grant.startedAt || grant.decisionId!==approval.decisionId ||
        grant.fingerprint!==approval.fingerprint || !isWorkspaceOwner(store,{id:grant.decidedBy})) throw changedQuote();
    return grant;
  }
  async function prepareQuote(inquiryId,input,subject,body) {
    const a=input.quoteApproval;
    const fields=['quoteApproval','expectRevisions','expectSent','revision','confirmSend','subject','body'];
    if (!plain(a)||Object.keys(a).length!==3||!fields.every(k=>Object.hasOwn(input,k))||Object.keys(input).length!==fields.length||
        typeof a.decisionId!=='string'||!/^[a-f0-9-]{36}$/.test(a.decisionId)||typeof a.fingerprint!=='string'||
        !Array.isArray(a.rowIds)||!a.rowIds.includes(inquiryId)||a.rowIds.length>100||new Set(a.rowIds).size!==a.rowIds.length||
        a.rowIds.some(id=>typeof id!=='string'||!okInquiryId(id)||!Object.hasOwn(input.expectRevisions,id)||!Object.hasOwn(input.expectSent,id)))throw changedQuote();
    checkBaseReply(subject,body);
    const grant=readGrant(a);
    const out=await quoteOutput(a.fingerprint,grant.quote,grant.amounts);
    if(out.quoteProof!==grant.proof)throw changedQuote();
    const finalBody=body+'\n\n'+out.appendix;
    checkQuoteText(subject,finalBody);
    return {out,body:finalBody,base:body};
  }

  // 마지막 비동기 작업(PDF 생성)을 마친 뒤 주소별 잠금 안에서 원문과 권한을 다시 읽고 발송을 기록한다.
  function startQuote(user,input,subject,address,prepared) {
    const a=input.quoteApproval;
    return store.transaction(()=>{
      const grant=readGrant(a);
      if (grant.proof!==prepared.out.quoteProof||grant.mailHash!==quoteHash([subject,prepared.base]))throw changedQuote();
      const rows=a.rowIds.map(id=>{
        const detail=websiteInquiries.get(user,id),r=detail?.item||detail;
        if (!r||r.id!==id||!['new','reviewing'].includes(r.status)||r.source==='solio-app'||r.classification?.isTest||
            r.classification?.category==='test'||r.salesPurpose?.suspected||['privacy','other'].includes(r.salesPurpose?.decision)||
            store.get(quoteClaims,claimId(id)))throw changedQuote();
        return r;
      });
      if(grant.quote.binding!==quoteBinding(address,subject,prepared.base,rows,Object.keys(input.expectSent)))throw changedQuote();
      const kinds=[];
      for(const r of rows){
        const first=String(r.message||'').normalize('NFC').split(/[\r\n\u2028\u2029\u0085\v\f]/u)[0].trim();
        const kind=['[한글 이름 선물 견적]','[Hangul name gift quote]'].includes(first)?'name':
          ['[호텔 프런트 교육 견적]','[Hotel front desk training quote]'].includes(first)?'hotel':'';
        if(![true,'위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.'].includes(r.consent))throw changedQuote();
        if(kind)kinds.push(kind);
      }
      if(JSON.stringify(kinds)!==JSON.stringify(grant.quote.lines.map(l=>l.kind)))throw changedQuote();
      const startedAt=nowIso(),decisionId=grant.decisionId;
      const invite=openInvitation(store,{...grant,startedAt},rows,prepared.body);
      if(!invite)throw changedQuote();
      checkQuoteText(subject,invite.wire);
      for(const row of rows)store.put(quoteClaims,claimId(row.id),{decisionId,startedAt});
      store.put(quoteGrants,decisionId,{...grant,startedAt});
      return {...invite,key:'inquiry-quote:'+quoteHash([address,rows.map(r=>[r.id,r.revision]).sort()])};
    });
  }

  async function sendInquiryReply(actor, inquiryId, input = {}, context = {}) {
    const user = liveUser(actor, { write: true });
    if (user.role !== 'admin') throw fail('홈페이지 문의 메일 발송은 회사 관리자만 할 수 있어요.', 403, 'FORBIDDEN');
    if (!websiteInquiries) throw fail('문의 접수 서비스가 연결되어 있지 않아요.', 503);
    if (!plain(input) || input.confirmSend !== true) throw fail('실제 메일을 보내기 전에 발송 확인을 체크해 주세요.');
    if (/[\r\n]/.test(String(input.subject || ''))) throw fail('메일 제목에는 줄바꿈을 넣을 수 없어요.');
    const subject = oneLine(cleanText(input.subject, 200, '메일 제목', true), 200);
    const body = cleanText(input.body, 6000, '답변 내용', true);
    checkExpectShapes(input);
    const quote=context.quoteReply===true;
    if(quote!==Object.hasOwn(input,'quoteApproval')||(!quote&&['quotePdf','quoteAmounts','quoteProof'].some(k=>Object.hasOwn(input,k))))throw changedQuote();
    const first = websiteInquiries.get(user, inquiryId);
    const firstRow = first?.item || first;
    if (!firstRow) throw fail('해당 문의를 찾지 못했어요.', 404);
    const lineKey = normalizeEmail(firstRow.email || '') || 'inquiry:' + inquiryId;
    // 번호를 주지 않는 보내기(화면의 직접 보내기)도 첫 읽기의 번호를 쥐고 줄 안에서 견준다. 줄을 기다린 사이 고쳐진 문의로 보내지 않게 한다(13회차 GPT)
    const seenRevision = input.revision !== undefined ? input.revision : firstRow.revision;
    // 값이 없으면 본문만 보내는 일반 경로와 견적 전용 경로를 교차하지 않는다.
    const prepared=quote?await prepareQuote(inquiryId,input,subject,body):null;
    return inOneLine(lineKey, (line) => sendInquiryReplyInLine(user, inquiryId, input, context,
      { subject, body:prepared?.body??body, lineKey, line, seenRevision, prepared }));
  }

  // 받는 분의 줄에 선 뒤의 보내기. 줄을 기다린 사이 앞 보내기가 이 문의나 그 분의 다른 문의를 바꿨을 수 있어 문의를 다시 읽고 번호와 발송 기록을 본다
  async function sendInquiryReplyInLine(user, inquiryId, input, context, { subject, body, lineKey, line, seenRevision, prepared }) {
    if(prepared){
      context.authorize?.();
      if(liveUser(user,{write:true}).role!=='admin')throw changedQuote();
    }
    const detail = websiteInquiries.get(user, inquiryId);
    const row = detail?.item || detail;
    if (!row) throw fail('해당 문의를 찾지 못했어요.', 404);
    const recipientEmail = normalizeEmail(row.email || '');
    // 줄을 기다린 사이 주소가 바뀌거나 지워진 문의와 번호가 바뀐 문의는 「보낼 주소 없음」(400)보다 먼저 「바뀜」(409)으로 돌려보내 보내는 쪽이 새로 읽게 한다(11회차 GPT)
    if ((recipientEmail || 'inquiry:' + inquiryId) !== lineKey || seenRevision !== row.revision) {
      throw fail('그사이 다른 창에서 문의 내용이 바뀌었어요. 새로 불러온 뒤 다시 보내 주세요.', 409, 'CONFLICT');
    }
    if (row.source === 'solio-app' || !recipientEmail) {
      throw fail('이 문의에는 회신할 이메일 주소가 없어 메일로 보낼 수 없어요.', 400, 'NO_EMAIL');
    }
    if (line.relayedWhileWaiting()) {
      throw fail('그사이 이 분께 다른 답장 메일을 보냈거나 보내는 중이었어요. 새로 불러온 뒤 다시 확인해 주세요.', 409, 'SYNK_INQUIRY_SENT_MEANWHILE');
    }
    checkExpectSent(input.expectSent);
    checkExpectRevisions(user, input.expectRevisions, lineKey);
    checkNoUnseenRows(user, input.expectSent, lineKey);
    if(prepared&&(!pulseMail?.active?.()||typeof pulseMail.sendDirect!=='function'))return {ok:false,relayOff:true};
    const [mailLocal, mailDomain] = recipientEmail.split('@');
    const mailtoUrl = `mailto:${encodeURIComponent(mailLocal)}@${encodeURIComponent(mailDomain)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    if (!pulseMail || typeof pulseMail.sendDirect !== 'function' || !pulseMail.active?.()) {
      return {
        ok: false,
        relayOff: true,
        mailtoUrl,
        message: '메일 중계가 아직 켜져 있지 않아요. 초안을 복사하거나 기본 메일 앱으로 보내 주세요.',
      };
    }
    const invitation=prepared?startQuote(user,input,subject,recipientEmail,prepared):null;
    const key = invitation?.key ?? 'inquiry-reply:' + inquiryId + ':' + sha256(subject + '\0' + body).slice(0, 12);
    let verdict;
    try {
      verdict = await pulseMail.sendDirect({ key, to: recipientEmail, subject, body:invitation?.wire??body, ...(prepared?{quotePdf:prepared.out.pdf}:{}) });
      if(prepared&&['deferred','failed','off'].includes(verdict?.kind)){
        // 중계가 전송 시작 전 거절을 확인한 경우에만 점유를 푼다. 연결 유실과 전송 중단은 해제하지 않는다.
        store.transaction(()=>{
          const a=input.quoteApproval;
          for(const id of a.rowIds){
            if(store.get(quoteClaims,claimId(id))?.decisionId===a.decisionId)store.remove(quoteClaims,claimId(id));
          }
          const {startedAt,...grant}=store.get(quoteGrants,a.decisionId);
          store.put(quoteGrants,a.decisionId,grant);
        });
        return {ok:false,relayOff:true};
      }
      if(prepared&&(verdict?.kind!=='sent'||verdict.code==='duplicate'))throw fail('발송 여부를 확인하기 전에는 다시 보내지 않습니다.',502,'SYNK_QUOTE_UNCONFIRMED');
    } finally {
      // 중계가 꺼져 있던 경우만 빼고 중계에 닿았을 수 있는 보내기는 모두 센다. 이 줄에서 기다리던 다음 보내기가 이것을 보고 보내지 않는다
      if (verdict?.kind !== 'off') line.markRelayed();
    }
    if (verdict?.kind === 'off') {
      return {
        ok: false,
        relayOff: true,
        mailtoUrl,
        message: '메일 중계가 꺼져 있어 직접 보내지 못했어요. 초안을 복사하거나 기본 메일 앱으로 보내 주세요.',
      };
    }
    if (!['sent', 'duplicate'].includes(verdict?.kind)) {
      throw fail('메일 중계 전송에 실패했어요. 잠시 후 다시 시도하거나 직접 메일 앱으로 보내 주세요.', 502, 'MAIL_SEND_FAILED');
    }
    const sentAt = nowIso();
    const receipt = id => store.put(CRM_KINDS.inquiryMeta,id,{
      ...(readInquiryMeta(id)||{id}),replySentAt:sentAt,replyDelivery:'relay',
      replySubject:subject.slice(0,120),updatedAt:sentAt,
    });
    if(prepared){
      // 한 통이 덮는 개별 문의에 모두 같은 발송 증거를 남긴다. 상태 수정과 달리 PC가 끊겨도 이 기록은 남는다.
      store.transaction(()=>{
        confirmInvitation(store,invitation.link,sentAt);
        invitation.link.rowIds.forEach(receipt);
      });
    }else receipt(inquiryId);
    audit(user, 'website-inquiry-reply-sent', inquiryId);
    let updated = null;
    let statusSyncPending = false;
    try {
      updated = websiteInquiries.update(user, inquiryId, {
        revision: row.revision,
        status: 'replied',
        replyDraft: body,
      }, context);
    } catch {
      // 동시 수정 충돌(409)이나 갱신 오류 시 다른 담당자의 변경을 덮어쓰지 않고 발송 완료 사실만 안전하게 알린다
      statusSyncPending = true;
    }
    const quoteMoved=[];
    if(prepared)for(const id of input.quoteApproval.rowIds){
      if(id===inquiryId)continue;
      try{
        const other=websiteInquiries.get(user,id),r=other?.item||other;
        if(!r||input.expectRevisions[id]!==r.revision||normalizeEmail(r.email)!==recipientEmail)continue;
        // 사용자가 이미 작성한 다른 초안은 기존 PC 절차가 보존하고 알린다.
        if(r.draftEdited&&r.replyDraft?.trim()&&r.replyDraft!==r.classification?.draft&&r.replyDraft!==prepared.base)continue;
        const moved=websiteInquiries.update(user,id,{revision:r.revision,status:'replied',replyDraft:body},context);
        if(moved?.item?.status==='replied')quoteMoved.push({id,revision:moved.item.revision});
      }catch{ /* 발송 이후 변경된 문의는 PC가 재조회해 대조한다. */ }
    }
    return {
      ok: true,
      relayOff: false,
      ...(prepared?{quoteMoved,quoteReplyBody:body}:{}),
      sentAt,
      ...(statusSyncPending ? { statusSyncPending: true } : {}),
      item: updated?.item || row,
      message: statusSyncPending
        ? '고객에게 답변 메일은 보냈지만 그사이 다른 담당자가 문의를 수정해 상태는 덮어쓰지 않았어요. 새로고침 후 확인해 주세요.'
        : '고객에게 답변 메일을 보냈고 상태를 답변 완료로 바꿨어요.',
    };
  }

  function convertInquiry(actor, inquiryId, input = {}, context = {}) {
    const user = liveUser(actor, { write: true });
    if (user.role !== 'admin') throw fail('문의 전환은 회사 관리자만 할 수 있어요.', 403, 'FORBIDDEN');
    if (!websiteInquiries) throw fail('문의 접수 서비스가 연결되어 있지 않아요.', 503);
    if (!plain(input)) throw fail('전환 정보를 확인해 주세요.');
    const target = input.target;
    if (!['pulse_project', 'path_work', 'shift_work'].includes(target)) {
      throw fail('전환할 대상을 광고 프로젝트, 유학 상담, 강의 일정 중에서 골라 주세요.');
    }
    const detail = websiteInquiries.get(user, inquiryId);
    const row = detail?.item || detail;
    if (!row) throw fail('해당 문의를 찾지 못했어요.', 404);
    const prevMeta = readInquiryMeta(inquiryId);
    const existingConversion = prevMeta?.conversions?.[target] || (prevMeta?.convertedTo?.target === target ? prevMeta.convertedTo : null);
    if (existingConversion) {
      return { alreadyConverted: true, convertedTo: existingConversion };
    }

    const at = nowIso();
    const defaultTitle = cleanText(
      String(input.title || `${inquiryCustomerName(row)} ${row.classification?.label || '문의'}`),
      120,
      '제목',
      true,
    );
    const customerName = cleanText(String(input.customerName || inquiryCustomerName(row)), 80, '고객 이름', true);
    const summaryText = String(row.message || '').slice(0, 1200);
    let convertedTo;

    if (target === 'pulse_project') {
      if (!clientProjects) throw fail('고객 프로젝트 서비스가 연결되어 있지 않아요.', 503);
      const created = clientProjects.save(user, {
        title: defaultTitle,
        customerName,
        contact: row.email || '',
        ownerId: input.ownerId || user.id,
        dueDate: typeof input.dueDate === 'string' ? input.dueDate : '',
        summary: summaryText.slice(0, 500),
        internalNotes: `[홈페이지 문의 전환 ${kstDay(at)}]\n이메일: ${row.email || '없음'}\n문의 유형: ${row.type || ''}\n원문:\n${summaryText}`,
      });
      const projectId = created.project.id;
      convertedTo = {
        target,
        id: projectId,
        title: created.project.title,
        href: '/?tab=crm&section=projects&project=' + encodeURIComponent(projectId),
        at,
      };
    } else {
      if (!companyWork) throw fail('회사 업무 서비스가 연결되어 있지 않아요.', 503);
      const company = target === 'path_work' ? 'PATH' : 'SHIFT';
      const saved = companyWork.save(user, company, null, {
        title: defaultTitle,
        date: typeof input.dueDate === 'string' ? input.dueDate : '',
        status: 'open',
        note: `[문의 전환 ${kstDay(at)}] ${row.email || ''}\n${summaryText}`.slice(0, 1900),
      });
      const workId = saved.item.id;
      convertedTo = {
        target,
        id: workId,
        title: saved.item.title,
        href: company === 'PATH'
          ? '/?tab=crm&section=path&workId=' + encodeURIComponent(workId)
          : '/?tab=lectures&workId=' + encodeURIComponent(workId),
        at,
      };
    }

    store.put(CRM_KINDS.inquiryMeta, inquiryId, {
      ...(prevMeta || { id: inquiryId }),
      convertedTo,
      conversions: { ...(prevMeta?.conversions || {}), [target]: convertedTo },
      updatedAt: at,
    });
    if (row.status === 'new') {
      try {
        websiteInquiries.update(user, inquiryId, { revision: row.revision, status: 'reviewing', replyDraft: row.replyDraft || '' }, context);
      } catch { /* 이미 바뀐 상태면 그대로 둔다 */ }
    }
    audit(user, 'website-inquiry-converted', inquiryId);
    return { alreadyConverted: false, convertedTo };
  }

  function performancePreview(actor, projectId) {
    const user = liveUser(actor);
    if (!clientProjects) throw fail('프로젝트 서비스가 연결되어 있지 않아요.', 503);
    const row = clientProjects.project(user, projectId, false);
    const now = nowIso();
    const prevShare = store.get(CRM_KINDS.performanceShares, row.id) || null;
    const readPostMetrics = item => {
      const cps = Array.isArray(item?.checkpoints)
        ? [...item.checkpoints].sort((a, b) => (Number(b?.hours || 0) - Number(a?.hours || 0)))
        : [];
      const pick = field => {
        for (const cp of cps) {
          const val = cp?.metrics?.[field];
          if (typeof val === 'number' && Number.isFinite(val) && val >= 0) return val;
        }
        // 체크포인트에도 최상위에도 관측값이 없으면 0이 아니라 null(미관측) — 미관측 지표가 이전 공유 값을 0으로 덮지 않게
        const raw = item?.[field];
        if (raw === null || raw === undefined || raw === '') return null;
        const top = Number(raw);
        return Number.isFinite(top) && top >= 0 ? top : null;
      };
      return { views: pick('views'), likes: pick('likes'), comments: pick('comments'), shares: pick('shares') };
    };
    const linkedIds = new Set([row.id, row.receiptId, row.publicationPackageId].filter(Boolean));
    let views = 0, likes = 0, comments = 0, shares = 0, matchedPosts = 0;
    let hasObservedViews = false, hasObservedReactions = false;
    if (postPerformance && typeof postPerformance.observations === 'function') {
      try {
        const obs = postPerformance.observations(user)?.entries || [];
        for (const item of obs) {
          const linkedById = Boolean(item?.projectId && item.projectId === row.id);
          const linkedByReceipt = Boolean(row.receiptId && item?.receiptId && item.receiptId === row.receiptId);
          const linkedByPkg = Boolean(item?.publicationPackageId && linkedIds.has(item.publicationPackageId));
          if (linkedById || linkedByReceipt || linkedByPkg) {
            matchedPosts++;
            const m = readPostMetrics(item);
            if (m.views !== null) hasObservedViews = true;
            if (m.likes !== null || m.comments !== null || m.shares !== null) hasObservedReactions = true;
            views += m.views ?? 0;
            likes += m.likes ?? 0;
            comments += m.comments ?? 0;
            shares += m.shares ?? 0;
          }
        }
      } catch { /* 관측이 없어도 수동 입력으로 공유 가능 */ }
    }
    const observedReactions = likes + comments + shares;
    return {
      project: { id: row.id, title: row.title, customerName: row.customerName, stage: row.stage, deliveredAt: row.deliveredAt || row.updatedAt || null },
      observed: { matchedPosts, views, reactions: observedReactions, likes, comments, shares },
      lastShared: prevShare,
      suggested: {
        title: oneLine(`${row.title} 성과 요약`, 80),
        headline: oneLine(`${row.customerName || '고객'}님 영상 납품 후 성과를 한 장으로 정리했어요`, 160),
        periodDays: prevShare?.periodDays ?? 14,
        views: hasObservedViews ? views : (prevShare?.views ?? 0),
        reactions: hasObservedReactions ? observedReactions : (prevShare?.reactions ?? 0),
        inquiries: prevShare?.inquiries ?? 0,
        orders: prevShare?.orders ?? 0,
        nextActions: ['반응이 좋았던 초반 장면을 후속 숏폼에도 이어서 활용해요', '유입이 많았던 채널에 고정 게시물과 문의 링크를 유지해요'],
      },
      generatedAt: now,
    };
  }

  function sharePerformanceReport(actor, projectId, input = {}) {
    const user = liveUser(actor, { write: true });
    if (!clientProjects || !pulseMarketing) throw fail('성과 공유 서비스가 연결되어 있지 않아요.', 503);
    const row = clientProjects.project(user, projectId, true);
    if (!plain(input)) throw fail('성과 공유 입력을 확인해 주세요.');
    const now = nowIso(), nowMs = Date.parse(now);
    const rawPeriod = input.periodDays === '' || input.periodDays === null || input.periodDays === undefined ? NaN : Number(input.periodDays);
    const periodDays = Math.min(90, Math.max(1, Number.isFinite(rawPeriod) ? Math.round(rawPeriod) : 14));
    const fromIso = new Date(nowMs - periodDays * DAY_MS).toISOString();
    const toIso = now;
    const safeMetric = val => {
      const n = val === '' || val === null || val === undefined ? 0 : Number(val);
      return Number.isFinite(n) && n > 0 ? Math.min(1e9, Math.round(n)) : 0;
    };
    const views = safeMetric(input.views);
    const reactions = safeMetric(input.reactions);
    const inquiries = safeMetric(input.inquiries);
    const orders = safeMetric(input.orders);
    const title = oneLine(input.title || `${row.title} 성과 요약`, 80);
    const headline = oneLine(input.headline || `최근 ${periodDays}일간 조회 ${views.toLocaleString('ko-KR')}회, 문의 ${inquiries.toLocaleString('ko-KR')}건이 확인됐어요`, 160);
    if (!title || !headline) throw fail('제목과 핵심 한 줄을 입력해 주세요.');

    const rawHighlights = Array.isArray(input.highlights) ? input.highlights : (typeof input.highlights === 'string' ? input.highlights.split(/\r?\n/) : []);
    const highlights = rawHighlights
      .map(line => oneLine(line, 550))
      .filter(Boolean)
      .slice(0, 4);
    const metricSummary = oneLine(
      `집계 기간 최근 ${periodDays}일 기준 조회수 ${views.toLocaleString('ko-KR')}회, 좋아요 및 반응 ${reactions.toLocaleString('ko-KR')}건, 유입 문의 ${inquiries.toLocaleString('ko-KR')}건, 확인된 주문 ${orders.toLocaleString('ko-KR')}건입니다.`,
      580,
    );
    const body = [metricSummary, ...highlights].slice(0, 6);
    const rawNextActions = Array.isArray(input.nextActions) ? input.nextActions : (typeof input.nextActions === 'string' ? input.nextActions.split(/\r?\n/) : []);
    const nextActions = rawNextActions
      .map(line => oneLine(line, 155))
      .filter(Boolean)
      .slice(0, 3);
    const runId = 'perf-' + kstDay(now).replace(/-/g, '') + '-' + randomUUID().slice(0, 6);

    const saved = pulseMarketing.save(user, row.id, {
      report: {
        kind: 'memo',
        version: 1,
        runId,
        title,
        measuredAt: { from: fromIso, to: toIso },
        notes: [oneLine(`담당자 ${user.name || 'SYNK'} 공유`, 200)],
        headline,
        body,
        nextActions,
      },
    });
    const shareRecord = {
      projectId: row.id,
      runId,
      title,
      headline,
      periodDays,
      views,
      reactions,
      inquiries,
      orders,
      sharedAt: now,
      sharedBy: user.id,
      sharedByName: user.name || '담당자',
    };
    store.put(CRM_KINDS.performanceShares, row.id, shareRecord);
    audit(user, 'crm-performance-report-shared', row.id);
    return { ok: true, report: saved.head, share: shareRecord, visibleInLounge: saved.visible };
  }

  function clipMessengerMessage(actor, input = {}) {
    const user = liveUser(actor, { write: true });
    if (!plain(input)) throw fail('붙일 대화 정보를 확인해 주세요.');
    const targetType = input.targetType;
    if (!['project', 'customer'].includes(targetType)) throw fail('붙일 대상은 프로젝트 또는 고객 중에서 골라 주세요.');
    const messageText = cleanText(input.messageText, 1200, '메시지 내용', true);
    const channelName = cleanText(String(input.channelName || '메신저'), 80, '대화방');
    const authorName = cleanText(String(input.authorName || user.name || '동료'), 60, '작성자');
    const at = nowIso();
    const stamp = kstDay(at);
    const clipLine = `[메신저 클립 ${stamp} ${channelName} / ${authorName}] ${messageText}`;

    if (targetType === 'project') {
      if (!clientProjects) throw fail('프로젝트 서비스가 연결되어 있지 않아요.', 503);
      const projectId = cleanText(String(input.targetId || ''), 64, '프로젝트 ID', true);
      const row = clientProjects.project(user, projectId, true);
      const nextNotes = [row.internalNotes || '', clipLine].filter(Boolean).join('\n\n');
      if (nextNotes.length > 2950) {
        throw fail('프로젝트 내부 메모가 가득 차서 더 붙일 수 없어요. 기존 메모를 정리하거나 통합 고객 메모로 붙여 주세요.', 400, 'NOTES_FULL');
      }
      const updated = clientProjects.save(user, {
        revision: row.revision,
        title: row.title,
        customerName: row.customerName,
        contact: row.contact || '',
        ownerId: row.ownerId,
        reviewerId: row.reviewerId || '',
        stage: row.stage,
        dueDate: row.dueDate || '',
        nextContactDate: row.nextContactDate || '',
        nextStep: row.nextStep || '',
        summary: row.summary || '',
        terms: row.terms || '',
        internalNotes: nextNotes,
      }, row.id);
      audit(user, 'crm-messenger-clipped-project', row.id);
      return {
        ok: true,
        targetType: 'project',
        targetId: row.id,
        href: '/?tab=crm&section=projects&project=' + encodeURIComponent(row.id) + '&note=1',
        project: updated.project,
      };
    }

    const customerKey = cleanText(String(input.targetId || ''), 120, '고객 ID', true);
    const href = input.channelId && input.messageId
      ? `/?tab=messenger&channelId=${encodeURIComponent(String(input.channelId))}&messageId=${encodeURIComponent(String(input.messageId))}`
      : '';
    // 메신저에 남은 구 UUID(병합 툼스톤) 링크는 지금의 정규 키로 풀어 넘긴다(권한 · 병합 경합 확인은 addCustomerNote 트랜잭션 안에서)
    const clipKey = CRM_ID_RE.test(customerKey.toLowerCase()) ? resolveCustomerId(customerKey.toLowerCase()) : customerKey;
    const saved = addCustomerNote(user, clipKey, { text: clipLine, fromMessenger: true, href });
    const canonicalKey = saved.profile.key;
    return {
      ok: true,
      targetType: 'customer',
      targetId: canonicalKey,
      href: '/?tab=crm&section=customers&customer=' + encodeURIComponent(canonicalKey),
      note: saved.note,
    };
  }

  function assist(actor, input = {}) {
    const user = liveUser(actor, { write: true });
    if (!plain(input)) throw fail('도우미 요청을 확인해 주세요.');
    const mode = input.mode;
    if (!['polish', 'translate', 'summarize'].includes(mode)) throw fail('도우미 모드를 확인해 주세요.');
    const lang = ['ko', 'mn', 'en'].includes(input.lang) ? input.lang : 'ko';
    const tone = ['polite', 'warm', 'concise'].includes(input.tone) ? input.tone : 'polite';

    if (mode === 'summarize') {
      const messages = Array.isArray(input.messages) ? input.messages.slice(-30) : [];
      const rawText = typeof input.text === 'string' ? input.text.trim() : '';
      if (!messages.length && !rawText) throw fail('요약할 대화나 본문이 비어 있어요.');
      const normalized = messages.length
        ? messages.map(m => ({ author: String(m?.author || '고객'), text: String(m?.text || '').replace(/\s+/g, ' ').trim() })).filter(m => m.text)
        : rawText.split(/\n+/).map(line => ({ author: '원문', text: line.trim() })).filter(m => m.text);
      const first = normalized[0]?.text || '';
      const lastCustomer = [...normalized].reverse().find(m => /고객|student|customer|문의/i.test(m.author))?.text || normalized.at(-1)?.text || '';
      const questionLike = normalized.find(m => /[?？]|요청|수정|문의|알려|가능|언제|비용|견적|비자|서류/.test(m.text))?.text || lastCustomer;
      const lines = [
        `1. 현재 상황: ${first.slice(0, 110)}${first.length > 110 ? '…' : ''}`,
        `2. 핵심 요청: ${questionLike.slice(0, 110)}${questionLike.length > 110 ? '…' : ''}`,
        `3. 다음 할 일: 최근 전달 내용(${lastCustomer.slice(0, 70)}${lastCustomer.length > 70 ? '…' : ''})을 확인하고 기한과 담당자를 맞춰 회신해 주세요.`,
      ];
      return { mode, lines, result: lines.join('\n'), note: '기록된 원문을 바탕으로 정리한 3줄 요약이에요.' };
    }

    const source = cleanText(input.text, 4000, '초안 내용', true);
    const cleaned = source.replace(/\s*·\s*/g, ', ').replace(/\s*—\s*/g, ', ').replace(/\n{3,}/g, '\n\n').trim();

    if (mode === 'polish') {
      if (lang === 'en') {
        const opener = tone === 'warm' ? 'Hello! Thank you for reaching out to SYNK.' : 'Hello, this is SYNK.';
        const closer = tone === 'concise' ? 'Please let us know if anything else is needed.' : 'Please feel free to reply anytime if you have additional questions or edits.';
        return { mode, lang, tone, result: `${opener}\n\n${cleaned}\n\n${closer}`, note: '영문 고객 응대 어조로 다듬은 초안이에요.' };
      }
      if (lang === 'mn') {
        const opener = 'Сайн байна уу, SYNK баг байна.';
        const closer = 'Асуух зүйл эсвэл нэмэлт санал байвал чөлөөтэй хариу бичээрэй.';
        return { mode, lang, tone, result: `${opener}\n\n${cleaned}\n\n${closer}`, note: '몽골어 인사말과 마무리로 정돈한 초안이에요. 본문 현지어는 발송 전 한 번 확인해 주세요.' };
      }
      const hasGreeting = /^(안녕|반갑|감사)/.test(cleaned);
      const hasClosing = /(감사합니다|부탁드립니다|알려 주세요|회신|연락 주세요)[.!?]?$/.test(cleaned);
      const opener = hasGreeting ? '' : (tone === 'warm' ? '안녕하세요, SYNK입니다. 소중한 의견 남겨 주셔서 감사합니다.\n\n' : tone === 'concise' ? '안녕하세요, SYNK 담당자입니다.\n\n' : '안녕하세요, SYNK입니다.\n\n');
      const closer = hasClosing ? '' : (tone === 'concise' ? '\n\n확인 후 편하게 회신 부탁드립니다.' : '\n\n추가로 궁금하시거나 조정하고 싶은 부분이 있으시면 언제든 편하게 말씀해 주세요. 감사합니다.');
      return { mode, lang, tone, result: `${opener}${cleaned}${closer}`, note: '담백하고 정중한 한국어 고객 응대 문안으로 다듬었어요.' };
    }

    // translate mode: 정직한 구조화 초안 제공 (유료 외부 API 임의 호출 금지)
    if (lang === 'en') {
      return {
        mode,
        lang,
        result: `Hello, this is SYNK.\n\nThank you for your message. Here is our update:\n${cleaned}\n\nPlease let us know if you have any questions or would like any adjustments.`,
        note: '영문 안내 틀에 원문을 넣은 초안이에요. 본문 세부 표현은 발송 전 영문으로 다듬어 주세요.',
        needsReview: true,
      };
    }
    if (lang === 'mn') {
      return {
        mode,
        lang,
        result: `Сайн байна уу, SYNK баг байна.\n\nТаны хүсэлтийн дагуу дараах мэдээллийг хүргэж байна:\n${cleaned}\n\nНэмэлт асуулт байвал чөлөөтэй хариу бичээрэй.`,
        note: '몽골어 안내 틀에 원문을 넣은 초안이에요. PATH 상담함의 전용 번역 버튼이나 현지어 검수 후 발송해 주세요.',
        needsReview: true,
      };
    }
    return {
      mode,
      lang: 'ko',
      result: `안녕하세요, SYNK입니다.\n\n${cleaned}\n\n확인 후 편하신 시간에 답변 부탁드립니다.`,
      note: '한국어 안내 초안이에요.',
      needsReview: false,
    };
  }

  return {
    sendInquiryReply, convertInquiry, performancePreview, sharePerformanceReport, clipMessengerMessage,
    assist,
  };
}
