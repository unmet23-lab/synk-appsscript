import { randomUUID } from 'node:crypto';
import { isWorkspaceOwner } from './workspace-owner.mjs';
import { checkBaseReply, checkQuoteText, editedMailHash, quoteBinding, quoteGrants, quoteClaims, quoteHash } from './inquiry-quote.mjs';
import { openInvitation, confirmInvitation } from './inquiry-acceptance.mjs';
import { quoteOutput } from './inquiry-quote-pdf.mjs';
import { inquirySendIssue, mailOutcome } from './pulse-mail.mjs';
import { quoteKind, rightsRow } from './inquiry-routing.mjs';
import {
  CRM_KINDS, DAY_MS, CRM_ID_RE, fail, sha256, plain, kstDay, cleanText, oneLine, normalizeEmail,
  inquiryCustomerName,
} from './crm-hub-values.mjs';

export function createCrmActions({
  store, clientProjects, websiteInquiries, companyWork, pulseMail, pulseMarketing, postPerformance,
  audit, nowIso, liveUser, resolveCustomerId, readInquiryMeta, addCustomerNote, replyCards = () => new Map(), opsApprovals = null, logFailure = () => {},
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
    // card와 together: 사람이 창을 열 때 본 승인함 초안과, 그 초안이 함께 답하는 다른 문의들(번호와 그때의 revision). 보낸 뒤 이 목록만 답변 완료로 바꾼다
    const short = (v) => typeof v === 'string' && v.length > 0 && v.length <= 300;
    if ((input.card !== undefined && !(plain(input.card) && short(input.card.id) && short(input.card.fingerprint))) ||
        (input.together !== undefined && (!Array.isArray(input.together) || input.together.length > 100 ||
          input.together.some((r) => !plain(r) || typeof r.id !== 'string' || !okInquiryId(r.id) || !Number.isSafeInteger(r.revision) || r.revision < 0)))) {
      throw fail('함께 답하는 문의를 확인하지 못했어요. 창을 닫고 다시 열어 주세요.', 400, 'SYNK_INQUIRY_BAD_TOGETHER');
    }
  }
  // 사람이 화면에서 적은 제목과 글은 메일 중계가 받는 꼴로 맞춘다(pulse-mail-relay/relay.gs relayCheck_). 맞지 않는 글은 몇 번을 눌러도 나가지 않는다
  function relaySubject(raw) {
    const text = oneLine(cleanText(raw, 200, '메일 제목', true), 200);
    const subject = /^(?:\[SYNK\] |\[SYNK PULSE\]|〔SYNK PULSE〕)/.test(text) ? text : '[SYNK] ' + text.replace(/^\[SYNK\]/, '');
    if (subject.length > 150) throw fail('메일 제목은 150자 안으로 줄여 주세요.');
    return subject;
  }
  function relayBody(raw) {
    const body = cleanText(typeof raw === 'string' ? raw.replace(/\r\n?|[\v\f\u0085\u2028\u2029]/g, '\n').replace(/\t/g, ' ') : raw, Infinity, '답변 내용', true);
    if (body.length > 4000) throw fail('답장 글은 4,000자 안으로 줄여 주세요.');
    return body;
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
    // 승인함에서 답장 글을 고쳤으면 그 글이 나간다. 지문과 승인 증명은 PC가 보낸 처음 글(base)로 맞춘다
    const finalBody=(grant.reply??body)+'\n\n'+out.appendix;
    checkQuoteText(subject,finalBody);
    return {out,body:finalBody,base:body,reply:grant.reply};
  }

  // 마지막 비동기 작업(PDF 생성)을 마친 뒤 주소별 잠금 안에서 원문과 권한을 다시 읽고 발송을 기록한다.
  function startQuote(user,input,subject,address,prepared) {
    const a=input.quoteApproval;
    return store.transaction(()=>{
      const grant=readGrant(a);
      if (grant.proof!==prepared.out.quoteProof||grant.mailHash!==editedMailHash(quoteHash([subject,prepared.base]),prepared.reply))throw changedQuote();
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
        const kind=quoteKind(r);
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

  // 사람이 초안과 다른 답장을 따로 적어 둔 문의
  const ownDraft = (row, draft) => Boolean(row.draftEdited && row.replyDraft?.trim() && row.replyDraft !== row.classification?.draft && row.replyDraft !== draft);
  // 「이대로 보내기」(input.asIs)는 문의를 다시 열어 보지 않고 누른다. 초안을 올린 뒤 그 분 쪽에서 달라진 것이 있으면 그 까닭을 돌려준다(없으면 null, 2026-12-26).
  // PC 도구가 보내기 직전에 하던 확인(tools/문의답장/실행.mjs 결정회차)과 같은 잣대다: 지난 글까지 하나라도 권리 요청으로 보이거나, 문의가 더 들어왔거나, 다른 답장이 나갔거나,
  // 메일 기록 없이(전화나 다른 메일로) 답하고 다른 문의를 정리했거나, 보낼 문의에 사람이 따로 적어 둔 답장이 있다
  const NEWS = {
    unread: ['이 분의 지난 문의를 읽지 못했어요.', '문의 접수에서 직접 확인해 주세요.'],
    rights: ['이 분이 개인정보를 지워 달라거나 메일을 그만 보내라고 하신 글이 있어요.', '문의 접수에서 직접 확인해 주세요.'],
    newer: ['이 초안을 쓴 뒤 이 분이 문의를 더 남기셨어요.', '문의 접수에서 새 글을 읽고 고쳐서 보내시거나, 새 글까지 담은 초안을 기다려 주세요.'],
    replied: ['이 초안을 쓴 뒤 이 분께 다른 답장이 나갔어요.', '문의 접수에서 나간 답장을 먼저 확인해 주세요.'],
    handled: ['이 초안을 쓴 뒤 답변을 마치신 이 분의 다른 문의가 있어요.', '따로 답하셨는지 문의 접수에서 먼저 확인해 주세요.'],
    drafted: ['이 문의에 따로 적어 두신 답장이 있어요.', '문의 접수에서 그 글을 먼저 확인해 주세요.'],
  };
  function newsSince(user, { rows, at, body }, inquiry) {
    const lineKey = normalizeEmail(inquiry.email || '');
    let items = null;
    try { items = websiteInquiries.workspace(user)?.items; } catch { items = null; }
    if (!Array.isArray(items)) return NEWS.unread;
    const theirs = items.filter((r) => r && normalizeEmail(r.email || '') === lineKey), inCard = new Set(rows.map((r) => r.id)), since = Date.parse(at);
    const before = (time) => Date.parse(time) <= since;
    if (theirs.some(rightsRow)) return NEWS.rights;
    // 앞서 고쳤지만 뒤늦게 들어온 글(editedAt)도 초안을 쓸 때는 보지 못한 글이다
    if (theirs.some((r) => !inCard.has(r.id) && ['consultation', 'vendor'].includes(r.routing?.kind) && [r.importedAt || r.createdAt, r.submittedAt || r.createdAt, r.editedAt || at].some((when) => !before(when)))) return NEWS.newer;
    const sent = theirs.map((r) => replySentMs(r.id));
    if (sent.includes(undefined)) return NEWS.unread;
    if (sent.some((ms) => ms !== null && !(ms <= since))) return NEWS.replied;
    if (theirs.some((r) => !inCard.has(r.id) && ['replied', 'closed'].includes(r.status) && !before(r.updatedAt))) return NEWS.handled;
    return ownDraft(inquiry, body) ? NEWS.drafted : null;
  }
  // 승인함의 답장 초안을 고쳐서 보낼 창에 넣을 것(2026-12-25). 카드에는 주소도 문의 번호도 없어 지문으로 이은 문의를 함께 돌려준다.
  // 한 통으로 여러 건에 답하는 초안이면 PC 도구처럼 초안과 같은 말로 온 문의 가운데 따로 적어 둔 답장이 없는 가장 나중 것으로 보낸다.
  // 말이 다른 문의(캐스팅북이 넣어 준 영어 기본 문장)로 보내면 중계에 닿기 전에 멈춘다. 창은 이 카드와 나머지 문의들을 들고 있다가 보낼 때 돌려준다.
  // 앞서 누른 답장이 나갔는지 아직 모르면 그때의 문의로 다시 연다. 발송 번호에 문의 번호가 들어 있어, 그사이 다른 문의로 바뀌면 같은 글이 한 통 더 나간다
  function replyCard(actor, { id = '', fingerprint = '' } = {}) {
    const user = liveUser(actor);
    if (user.role !== 'admin') throw fail('답장 초안은 회사 관리자만 열 수 있어요.', 403, 'FORBIDDEN');
    const card = [...replyCards(user).values()].find((c) => c.id === id && c.fingerprint === fingerprint && !c.quote);
    if (!card) throw fail('이 초안을 쓴 뒤 문의가 바뀌었거나 이미 답한 문의예요. 새로 불러온 뒤 다시 확인해 주세요.', 409, 'SYNK_REPLY_CARD_CHANGED');
    if (card.sending) throw fail('이미 보내기로 하신 답장이에요. 결정을 되돌린 뒤 고쳐 주세요.', 409, 'SYNK_REPLY_CARD_SENDING');
    const rows = card.rows.map(({ id: rowId }) => { const got = websiteInquiries.get(user, rowId); return got?.item || got; });
    rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id));
    const fits = rows.filter((row) => !inquirySendIssue(store, { key: `inquiry-reply:${row.id}:`, to: row.email, body: card.body }));
    const pressed = rows.find((row) => readInquiryMeta(row.id)?.replyUnsure?.key.startsWith(`inquiry-reply:${row.id}:`));
    const inquiry = pressed || fits.find((row) => !ownDraft(row, card.body)) || fits[0] || rows[0];
    const news = newsSince(user, card, inquiry);
    return { inquiry, subject: card.subject, body: card.body, checks: news ? [news[0] + ' 문의 접수에서 먼저 읽어 주세요.', ...card.checks] : card.checks, card: { id: card.id, fingerprint: card.fingerprint },
      together: rows.filter((row) => row !== inquiry).map(({ id: rowId, revision }) => ({ id: rowId, revision })) };
  }
  // 사람이 직접 답하는 문의에 승인함 초안이 올라와 있으면 그 카드. 찾지 못해도 답장은 보낸다
  function openCardOf(user, inquiryId) {
    try {
      const card = replyCards(user).get(inquiryId);
      return card && !card.quote ? card : null;
    } catch (error) { logFailure('SYNK_CRM_REPLY_CARD_FAILED', error); return null; }
  }

  // 중계로 보낸 답장의 발송 기록. 나갔는지 몰라 남겨 둔 표시(replyUnsure)는 이때 지운다
  function putReceipt(id, at, subject, key) {
    const { replyUnsure, ...meta } = readInquiryMeta(id) || {};
    store.put(CRM_KINDS.inquiryMeta, id, { ...meta, id, replySentAt: at, replyDelivery: 'relay', replySubject: subject.slice(0, 120), replyKey: key, updatedAt: at });
  }
  // 손님이 적은 물음의 지문. 글은 남기지 않고, 나갔는지 모르는 사이 물음이 바뀌었는지만 가른다
  const askedOf = (row) => sha256([row.type, row.message].join('\0')).slice(0, 12);
  // 그때 답 초안 칸에 있던 글의 지문. 나갔는지 모르는 사이 누가 새 답장을 적어 두었는지 가른다. 같은 글을 거듭 눌러도 처음 누른 때의 것을 둔다
  const draftOf = (row) => sha256(String(row.replyDraft || '')).slice(0, 12);
  function putUnsure(id, key, subject, now) {
    const { replyUnsure: before, ...meta } = readInquiryMeta(id) || {}, first = before?.key === key ? before : { at: nowIso(), ...now };
    store.put(CRM_KINDS.inquiryMeta, id, { ...meta, id, replyUnsure: { key, at: first.at, subject: subject.slice(0, 120), asked: first.asked, ...(first.draft ? { draft: first.draft } : {}) } });
  }
  // 그 메일로 남긴 표시를 지운다. 아직 모르는 채로 다시 남길 때는 이번에도 함께 답한 문의(but)의 것만 둔다
  function dropUnsure(key, but = []) {
    for (const { replyUnsure, ...meta } of store.all(CRM_KINDS.inquiryMeta)) if (replyUnsure?.key === key && !but.includes(meta.id)) store.put(CRM_KINDS.inquiryMeta, meta.id, meta);
  }
  // 중계의 답을 잃어 나갔는지 모르는 답장은 그 문의에 replyUnsure(열쇠, 때, 제목)로 남는다. 같은 글은 열쇠가 같아 다시 눌러도 한 통이지만, 다른 글이면 두 통이 될 수 있다
  // (고친 글이 나갔는지 모르는 채 승인함의 처음 초안을 승인하는 때). 그래서 이 분께 다른 글을 보내기 전에 중계에 묻는다. 나갔으면 그 문의를 답한 것으로 적고 멈추고,
  // 나가지 않았으면 표시를 지우고 보낸다. 아직 모르면 사람에게는 까닭을 알리고, PC가 보내는 답장은 중계가 꺼졌을 때처럼 나중에 다시 하게 한다(true)
  async function settleUnsure(user, lineKey, key, { byHand, asIs }, context) {
    const marks = new Map();
    for (const { id, replyUnsure: unsure } of store.all(CRM_KINDS.inquiryMeta)) {
      if (!unsure || unsure.key === key) continue;
      let row = null;
      try { const got = websiteInquiries.get(user, id); row = got?.item || got; } catch { continue; /* 지운 문의 */ }
      if (normalizeEmail(row?.email || '') === lineKey) marks.set(unsure.key, [...(marks.get(unsure.key) || []), { id, row, unsure }]);
    }
    // 한 통으로 여러 건에 답했으면 그 문의마다 같은 열쇠가 남아 있다
    for (const rows of marks.values()) {
      const { unsure } = rows[0], state = await pulseMail.sentState?.(unsure.key);
      if (state === 'sent') {
        for (const { id, row, unsure: { asked } } of rows) {
          putReceipt(id, unsure.at, unsure.subject, unsure.key);
          // 그사이 손님이 물음을 고쳤으면 나간 메일은 그 물음에 답한 것이 아니다. 발송 기록만 남기고 답할 문의로 둔다
          if (!['new', 'reviewing'].includes(row.status) || asked !== askedOf(row)) continue;
          try { websiteInquiries.update(user, id, { revision: row.revision, status: 'replied' }, context); } catch { /* 그사이 고쳐진 문의의 상태는 덮지 않는다 */ }
        }
        throw fail('앞서 누르신 답장이 이미 나갔어요. 새로 불러온 뒤 다시 확인해 주세요.', 409, 'SYNK_INQUIRY_SENT_MEANWHILE');
      }
      // 보내다 끊긴 메일은 중계도 이레 동안 모른다고만 답한다. 담당자가 보낸 편지함을 보고 나면 다시 보낼 수 있게 한다.
      // 창을 열지 않고 누르는 「이대로 보내기」는 그러지 않는다. 중계가 발송 기록을 지울 만큼 지난 「나가지 않았다」도 믿지 않는다
      const passed = Date.parse(nowIso()) - Date.parse(unsure.at);
      if (asIs && (state === 'sending' || passed > RELAY_KEEPS)) throw fail(MAIL_CUT, 409, 'SYNK_INQUIRY_SENT_UNREADABLE');
      const checked = byHand && state === 'sending' && passed > 10 * 60000;
      if (state !== 'none' && !checked) {
        if (!byHand) return true;
        throw fail('앞서 누르신 답장이 나갔는지 아직 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요.', 409, 'SYNK_INQUIRY_SENT_UNREADABLE');
      }
      dropUnsure(unsure.key);
    }
    return false;
  }

  async function sendInquiryReply(actor, inquiryId, input = {}, context = {}) {
    const user = liveUser(actor, { write: true });
    if (user.role !== 'admin') throw fail('홈페이지 문의 메일 발송은 회사 관리자만 할 수 있어요.', 403, 'FORBIDDEN');
    if (!websiteInquiries) throw fail('문의 접수 서비스가 연결되어 있지 않아요.', 503);
    if (!plain(input) || input.confirmSend !== true) throw fail('실제 메일을 보내기 전에 발송 확인을 체크해 주세요.');
    if (/[\r\n]/.test(String(input.subject || ''))) throw fail('메일 제목에는 줄바꿈을 넣을 수 없어요.');
    const quote=context.quoteReply===true;
    // PC 도구의 보내기는 발송 기록 확인 값을 늘 함께 준다. 값이 없으면 사람이 화면에서 직접 보내는 답장이다
    const byHand = !quote && input.expectSent === undefined;
    const subject = byHand ? relaySubject(input.subject) : oneLine(cleanText(input.subject, 200, '메일 제목', true), 200);
    const body = byHand ? relayBody(input.body) : cleanText(input.body, 6000, '답변 내용', true);
    checkExpectShapes(input);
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
      { subject, body:prepared?.body??body, lineKey, line, seenRevision, prepared, byHand }));
  }

  // 중계가 발송 기록을 지울 만큼(7일, relay.gs KEEP_MS. 하루 앞서 본다) 지나면 「나가지 않았다」를 믿을 수 없다
  const RELAY_KEEPS = 6 * 86400000;
  const MAIL_CUT = '메일을 보내던 중 끊겨 나갔는지 알 수 없어요. 회사 메일의 보낸 편지함을 확인해 주세요. 나가지 않았으면 10분 뒤에 글을 조금 고쳐 다시 보내 주세요.';
  // 받는 분의 줄에 선 뒤의 보내기. 줄을 기다린 사이 앞 보내기가 이 문의나 그 분의 다른 문의를 바꿨을 수 있어 문의를 다시 읽고 번호와 발송 기록을 본다
  async function sendInquiryReplyInLine(user, inquiryId, input, context, { subject, body, lineKey, line, seenRevision, prepared, byHand }) {
    if(prepared){
      context.authorize?.();
      if(liveUser(user,{write:true}).role!=='admin')throw changedQuote();
    }
    const replyKey = 'inquiry-reply:' + inquiryId + ':' + sha256(subject + '\0' + body).slice(0, 12);
    const asIs = byHand && input.asIs === true;
    // 중계에 묻는 동안 바뀐 것은 아래에서 다시 읽어 본다
    if (pulseMail?.active?.() && await settleUnsure(user, lineKey, prepared ? '' : replyKey, { byHand, asIs }, context)) return { ok: false, relayOff: true };
    // 나갔는지 모르게 된 답장을 다시 누른 것이면 그것부터 중계에 묻는다. 이미 나갔으면 다시 보내 달라고 하지 않고, 그사이 온 새 글과 상관없이 아래에서 나간 것으로 적는다.
    // 아직 모르면 「보내지 않았어요」라고 하지 않는다
    const lost = byHand ? readInquiryMeta(inquiryId)?.replyUnsure : null, repeat = lost?.key === replyKey;
    const pressed = repeat && pulseMail?.active?.() ? await pulseMail.sentState?.(replyKey) : 'none';
    const detail = websiteInquiries.get(user, inquiryId);
    const row = detail?.item || detail;
    if (!row) throw fail('해당 문의를 찾지 못했어요.', 404);
    const recipientEmail = normalizeEmail(row.email || '');
    // 줄을 기다린 사이 주소가 바뀌거나 지워진 문의와 번호가 바뀐 문의는 「보낼 주소 없음」(400)보다 먼저 「바뀜」(409)으로 돌려보내 보내는 쪽이 새로 읽게 한다(11회차 GPT)
    const sameAddress = (recipientEmail || 'inquiry:' + inquiryId) === lineKey;
    // 담당자가 답이 끊겨 그대로 한 번 더 누른 것이면 앞의 답장이 이미 나갔고, 문의 번호는 그 발송이 바꾼 것이다. 바뀐 문의라고 하면 새로 열어 또 쓰게 된다
    const before = byHand && sameAddress && seenRevision !== row.revision ? readInquiryMeta(inquiryId) : null;
    if (before?.replyKey === replyKey) {
      return { ok: true, relayOff: false, sentAt: before.replySentAt, item: row, message: '앞서 누르신 답장이 이미 나갔어요. 한 통 더 보내지 않았어요.' };
    }
    if (!sameAddress || seenRevision !== row.revision) {
      throw fail('그사이 다른 창에서 문의 내용이 바뀌었어요. 새로 불러온 뒤 다시 보내 주세요.', 409, 'CONFLICT');
    }
    if (row.source === 'solio-app' || !recipientEmail) {
      throw fail('이 문의에는 회신할 이메일 주소가 없어 메일로 보낼 수 없어요.', 400, 'NO_EMAIL');
    }
    // 창을 연 뒤 함께 답하는 다른 문의에 답장 메일이 나갔으면(자동 답장) 한 통을 더 보내지 않는다. 상태만 손으로 바꾼 문의는 그대로 두고 보낸다
    const sentMeanwhile = ({ id, revision }) => {
      try {
        const got = websiteInquiries.get(user, id), other = got?.item || got;
        return other?.status === 'replied' && other.revision !== revision && replySentMs(id) !== null;
      } catch { return false; /* 지운 문의 */ }
    };
    const waited = line.relayedWhileWaiting();
    if (waited || (byHand && (input.together || []).some(sentMeanwhile))) {
      throw fail(waited ? '그사이 이 분께 다른 답장 메일을 보냈거나 보내는 중이었어요. 새로 불러온 뒤 다시 확인해 주세요.'
        : '이 분의 다른 문의에 그사이 답장이 나갔어요. 나간 답장을 먼저 확인해 주세요. 그래도 보내시려면 「함께 답변 완료로 바꿀게요」를 끄고 다시 눌러 주세요.', 409, 'SYNK_INQUIRY_SENT_MEANWHILE');
    }
    checkExpectSent(input.expectSent);
    checkExpectRevisions(user, input.expectRevisions, lineKey);
    checkNoUnseenRows(user, input.expectSent, lineKey);
    // 중계가 꺼져 물을 수 없거나 발송 기록이 지워질 만큼 지났으면 다시 보내지도 PC에 넘기지도 않는다
    if (repeat && pressed !== 'sent' && (!pulseMail?.active?.() || Date.parse(nowIso()) - Date.parse(lost.at) > RELAY_KEEPS)) throw fail(MAIL_CUT, 409, 'SYNK_INQUIRY_SENT_UNREADABLE');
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
    // 이미 나간 답장과 똑같은 글은 중계가 두 번 보내지 않는다. 「한 통 더」를 고르고 누르셨으니 보냈다고 하지 않고 까닭을 알린다
    if (byHand && readInquiryMeta(inquiryId)?.replyKey === replyKey) {
      throw fail('이 문의에 이미 나간 답장과 똑같은 글이라 한 통 더 보내지 않았어요. 다시 보내시려면 글을 조금 고쳐 주세요.', 409, 'SYNK_INQUIRY_SAME_REPLY');
    }
    // 사람이 직접 보내는 답장이면 이 문의에 지금 이어진 초안을 먼저 찾아 둔다. 보내고 나면 문의 상태가 바뀌어 카드와 이어지지 않는다. PC가 보낸 카드는 PC가 스스로 끝낸다
    const linked = byHand ? openCardOf(user, inquiryId) : null;
    // 창을 열 때 본 문의들만 함께 답한 것으로 친다. 그 뒤에 온 문의는 이 글이 답하지 않았으니 새 문의로 남아 다음 초안을 받는다
    const shown = byHand ? input.card : undefined, sameCard = Boolean(shown && linked?.id === shown.id && linked.fingerprint === shown.fingerprint);
    if (asIs && pressed !== 'sent') {
      const news = sameCard ? newsSince(user, linked, row) : null;
      if (pressed !== 'none' && (news || !sameCard)) throw fail(pressed === 'sending' ? MAIL_CUT : '앞서 누르신 답장이 나갔는지 아직 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요.', 409, 'SYNK_INQUIRY_SENT_UNREADABLE');
      if (news) throw fail('보내지 않았어요. ' + news.join(' '), 409, 'SYNK_REPLY_CARD_NEWS');
      if (!sameCard) throw fail('이 초안을 쓴 뒤 문의가 바뀌었거나 이미 답한 문의예요. 새로 불러온 뒤 다시 확인해 주세요.', 409, 'SYNK_REPLY_CARD_CHANGED');
    }
    const others = byHand ? (input.together || []).filter((r) => r.id !== inquiryId) : [];
    // 그사이 바뀐 문의와, 사람이 초안과 다른 답장을 따로 적어 둔 문의는 함께 답한 것으로 치지 않는다
    const joins = ({ id, revision }, draft) => {
      if (id === inquiryId) return false;
      try {
        const other = websiteInquiries.get(user, id), r = other?.item || other;
        return Boolean(r) && revision === r.revision && normalizeEmail(r.email) === recipientEmail && !ownDraft(r, draft);
      } catch { return false; /* 발송 이후 변경된 문의는 PC가 재조회해 대조한다. */ }
    };
    // PC가 보내는 답장은 함께 답한 문의를 PC가 옮긴다. 나갔는지 모르게 되면 그 문의들에도 표시가 있어야 하니 그 초안의 카드에서 찾는다
    const pcCard = byHand || prepared ? null : openCardOf(user, inquiryId), pcRows = pcCard?.body.trim() === body.trim() ? pcCard.rows : [];
    const joined = byHand ? others.filter((r) => joins(r, sameCard ? linked.body : undefined)).map((r) => r.id) : pcRows.filter((r) => joins(r, body)).map((r) => r.id);
    // 이 메일이 답하는 물음과 그때의 답 초안은 보내기 앞에 적어 둔다. 보내는 사이 손님이 고친 물음을 답한 것으로 치지 않고, 누가 새로 적은 답장을 덮지 않는다
    const asked = new Map((prepared ? input.quoteApproval.rowIds : [inquiryId, ...joined]).map((id) => { const got = websiteInquiries.get(user, id), r = got?.item || got; return [id, { asked: askedOf(r), draft: draftOf(r) }]; }));
    const mark = byHand ? readInquiryMeta(inquiryId)?.replyUnsure : null, again = mark?.key === replyKey ? mark : null;
    const invitation=prepared?startQuote(user,input,subject,recipientEmail,prepared):null;
    const key = invitation?.key ?? replyKey;
    let verdict;
    try {
      verdict = pressed === 'sent' ? { kind: 'sent', code: 'duplicate' } : await pulseMail.sendDirect({ key, to: recipientEmail, subject, body:invitation?.wire??body, ...(prepared?{quotePdf:prepared.out.pdf}:{}) });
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
      if(prepared&&(verdict?.kind!=='sent'||verdict.code==='duplicate')){
        // PC는 나갔는지 모르는 견적을 다시 보내지 않는다. 담당자가 이 문의에 직접 답할 때 중계에 먼저 물어 두 통이 되지 않게 표시를 남긴다
        for(const id of input.quoteApproval.rowIds)putUnsure(id,key,subject,asked.get(id));
        throw fail('발송 여부를 확인하기 전에는 다시 보내지 않습니다.',502,'SYNK_QUOTE_UNCONFIRMED');
      }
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
    // 답을 잃었으면 이미 나갔는지 중계에 한 번 묻는다. 그래도 모르면 표시를 남기고 같은 글로만 다시 보내게 한다
    const unsure = !['sent', 'duplicate'].includes(verdict?.kind) && mailOutcome(verdict) === 'maybe';
    if (unsure && await pulseMail.sentState?.(key) !== 'sent') {
      // 함께 답한 문의에도 같은 표시를 남긴다. 나간 것으로 밝혀지면 함께 답변 완료가 되어, 이미 답한 문의에 또 답하지 않는다
      const ids = [inquiryId, ...joined];
      dropUnsure(key, ids);
      for (const id of ids) putUnsure(id, key, subject, asked.get(id));
      throw fail(verdict?.kind === 'unknown' ? MAIL_CUT
        : '메일이 나갔는지 확인하지 못했어요. 글을 고치지 말고 그대로 한 번 더 눌러 주세요. 이미 나간 메일은 다시 나가지 않아요.', 502, 'MAIL_SEND_UNCONFIRMED');
    }
    if (!unsure && !['sent', 'duplicate'].includes(verdict?.kind)) {
      // 답장 글의 말이 문의하신 분의 말과 다르면 중계에 닿기 전에 멈춘다(pulse-mail.mjs inquirySendIssue). 다시 눌러도 같으니 고칠 것을 말해 준다
      throw fail(verdict?.code === 'language-mismatch' ? '문의하신 분이 쓴 말과 답장 글의 말이 달라 보내지 않았어요. 같은 말로 고쳐 주세요.'
        : '메일 중계 전송에 실패했어요. 잠시 후 다시 시도하거나 직접 메일 앱으로 보내 주세요.', 502, 'MAIL_SEND_FAILED');
    }
    const sentAt = nowIso();
    const receipt = id => putReceipt(id, sentAt, subject, key);
    if(prepared){
      // 한 통이 덮는 개별 문의에 모두 같은 발송 증거를 남긴다. 상태 수정과 달리 PC가 끊겨도 이 기록은 남는다.
      store.transaction(()=>{
        confirmInvitation(store,invitation.link,sentAt);
        invitation.link.rowIds.forEach(receipt);
      });
    }else receipt(inquiryId);
    audit(user, 'website-inquiry-reply-sent', inquiryId);
    let updated = null;
    // 앞서 누른 것이 나갔는지 모르는 사이 손님이 물음을 고쳤으면 그때 나간 메일은 새 물음에 답한 것이 아니고, 다른 담당자가 새 답장을 적어 두었으면 그 글을 덮을 수 없다. 나간 사실만 남긴다
    let statusSyncPending = Boolean(again && (again.asked !== askedOf(row) && (unsure || verdict.code === 'duplicate') || again.draft && again.draft !== draftOf(row) && ownDraft(row, body)));
    if (!statusSyncPending) try {
      updated = websiteInquiries.update(user, inquiryId, {
        revision: row.revision,
        status: 'replied',
        replyDraft: body,
      }, context);
    } catch {
      // 동시 수정 충돌(409)이나 갱신 오류 시 다른 담당자의 변경을 덮어쓰지 않고 발송 완료 사실만 안전하게 알린다
      statusSyncPending = true;
    }
    // 한 통으로 함께 답한 다른 문의도 답변 완료로 옮긴다
    const moveTogether = (rows, draft) => rows.flatMap(({ id, revision }) => {
      if (!joins({ id, revision }, draft)) return [];
      try {
        const moved = websiteInquiries.update(user, id, { revision, status: 'replied', replyDraft: body }, context);
        return moved?.item?.status === 'replied' ? [{ id, revision: moved.item.revision }] : [];
      } catch { return []; }
    });
    const quoteMoved = prepared ? moveTogether(input.quoteApproval.rowIds.map((id) => ({ id, revision: input.expectRevisions[id] })), prepared.base) : [];
    const moved = moveTogether(others, sameCard ? linked.body : undefined);
    for (const { id } of moved) receipt(id);
    dropUnsure(key);
    // 직접 답한 초안은 승인함에서 닫는다. 창을 연 뒤 다시 올라온 초안은 그 안의 문의에 모두 답했을 때만 닫고, 답하지 않은 문의가 남았으면 PC가 다음 회차에 남은 문의로 새로 쓴다.
    // 닫지 못해도 메일은 이미 나갔고, 남은 카드를 승인해도 PC가 보내기 전에 답변 완료인 문의를 보고 멈춘다
    const answered = new Set([inquiryId, ...moved.map((r) => r.id)]);
    for (const card of [shown, !sameCard && linked?.rows.every((r) => answered.has(r.id)) ? linked : null].filter(Boolean)) {
      try { opsApprovals?.closeByHand?.(user, card); } catch (error) { logFailure('SYNK_CRM_REPLY_CARD_CLOSE_FAILED', error); }
    }
    const left = shown && linked && !sameCard ? linked.rows.filter((r) => r.id !== inquiryId && !others.some((o) => o.id === r.id)).length : 0;
    const togetherNote = (!others.length ? '' : moved.length === others.length ? ` 함께 답한 다른 문의 ${others.length}건도 답변 완료로 바꿨어요.`
      : ` 함께 답한 다른 문의 ${others.length}건 가운데 ${others.length - moved.length}건은 그사이 바뀌었거나 따로 적어 둔 답장이 있어 그대로 두었어요.`) +
      (left ? ` 이 분의 다른 문의 ${left}건은 답하지 않은 채 남아 있어요.` : '');
    return {
      ok: true,
      relayOff: false,
      ...(prepared?{quoteMoved,quoteReplyBody:body,...(prepared.reply?{quoteReplyText:prepared.reply}:{})}:{}),
      sentAt,
      ...(statusSyncPending ? { statusSyncPending: true } : {}),
      item: updated?.item || row,
      message: statusSyncPending
        ? '답변 메일은 나갔지만 그사이 문의가 바뀌어 상태와 적어 두신 글은 그대로 두었어요. 새로고침한 뒤 확인해 주세요.'
        : '고객에게 답변 메일을 보냈고 상태를 답변 완료로 바꿨어요.' + togetherNote,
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
    replyCard, sendInquiryReply, convertInquiry, performancePreview, sharePerformanceReport, clipMessengerMessage,
    assist,
  };
}
