'use strict';
/*
 * 「자동 답장」(무료 1, 12-04). 메일 · 사업자 메시지 · SNS 댓글의 말투와 답장 초안을 한곳에서 정한다.
 * - 저장: features/autoreply/<부서>/list.json(공통 설정 · 채널 셋 · 초안 30개까지).
 * - 이 기능에는 밖으로 보내는 길이 없다. 공식 발송 동의(officialConsent)가 없는 채널은 늘 draft_only이고, auto_send를 보내도 CONSENT_REQUIRED로 거절한다.
 *   동의를 켜는 동작은 여기에 없다(공식 연결이 생길 때 그 연결이 켠다). 승인한 초안도 「복사해서 보내기 준비됨」까지다.
 * - 초안은 받은 사실만 쓴다. 값 · 주소 · 시간을 묻는 문의에는 「(… 알려 주세요)」 자리를 남긴다.
 */
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const C = require('./office-feature-common.cjs');
const {fail, cleanLine, lineOk, textOk, only, plainObject} = C;

const id = 'autoreply';
const CHANNELS = Object.freeze(['mail', 'businessMessage', 'snsComment']);
const TONES = Object.freeze(['polite', 'friendly', 'concise']);
const CADENCES = Object.freeze([30, 60, 180, 0]);
const LIMIT = Object.freeze({drafts: 30, inquiry: 2000, reply: 3000, signature: 200, topics: 20, topic: 40});
const DRAFT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const CONSENT_NOTE = Object.freeze({
  mail: '공식 발송 연결 전에는 초안만 준비합니다.',
  businessMessage: '공식 발송 연결 전에는 초안만 준비합니다. 카카오톡 개인 대화는 공식 길이 없어 연결하지 않습니다.',
  snsComment: '공식 발송 연결 전에는 초안만 준비합니다. 틱톡처럼 공식 길을 확인하지 않은 곳은 연결하지 않습니다.',
});
const dirOf = ctx => ctx.store.dir(ctx.member, id, ctx.dept.id);

const emptyList = () => ({v: 1, config: {tone: 'polite', cadenceMinutes: 0, quietHours: {enabled: false, startHour: 21, endHour: 8}, signature: '', forbiddenTopics: []},
  channels: Object.fromEntries(CHANNELS.map(k => [k, {enabled: false, mode: 'draft_only', officialConsent: false, consentNote: CONSENT_NOTE[k], connectedLabel: ''}])), drafts: []});
const hour = v => Number.isInteger(v) && v >= 0 && v <= 23;
const quietOk = q => plainObject(q) && only(q, ['enabled', 'startHour', 'endHour']) && typeof q.enabled === 'boolean' && hour(q.startHour) && hour(q.endHour);
const topicsOk = v => Array.isArray(v) && v.length <= LIMIT.topics && v.every(t => lineOk(t, LIMIT.topic) && norm(t));
const configOk = c => plainObject(c) && TONES.includes(c.tone) && CADENCES.includes(c.cadenceMinutes) && quietOk(c.quietHours) && textOk(c.signature, LIMIT.signature) && topicsOk(c.forbiddenTopics);
const channelOk = c => plainObject(c) && typeof c.enabled === 'boolean' && ['draft_only', 'auto_send'].includes(c.mode) && typeof c.officialConsent === 'boolean' && lineOk(c.consentNote, 300) && lineOk(c.connectedLabel, 80);
const draftOk = d => plainObject(d) && DRAFT_ID.test(d.id || '') && CHANNELS.includes(d.channelId) && Number.isFinite(d.at) && textOk(d.inquiry, LIMIT.inquiry) && textOk(d.reply, LIMIT.reply) &&
  ['pending', 'approved', 'dismissed'].includes(d.status) && typeof d.needsHuman === 'boolean' && Array.isArray(d.topics) && d.topics.every(t => lineOk(t, LIMIT.topic)) && [null, 'copy_ready'].includes(d.delivery ?? null);
async function loadList(store, dir, verifiedConsent = null) {
  const v = await store.readJson(path.join(dir, 'list.json'), {missing: emptyList()});
  if (!plainObject(v) || v.v !== 1 || !configOk(v.config) || !plainObject(v.channels) || !CHANNELS.every(k => channelOk(v.channels[k])) ||
      !Array.isArray(v.drafts) || v.drafts.length > LIMIT.drafts || !v.drafts.every(draftOk)) throw fail('BROKEN');
  // 호스트가 동의를 확인해 주지 않은 채널은 저장본이 어떻게 적혔든 동의 없는 초안 대기열이다
  for (const k of CHANNELS) {
    const c = v.channels[k];
    if (typeof verifiedConsent !== 'function' || verifiedConsent(k) !== true) Object.assign(c, {officialConsent: false, consentNote: CONSENT_NOTE[k], connectedLabel: ''});
    if (c.officialConsent !== true) c.mode = 'draft_only';
  }
  return v;
}

// ───────────── 초안 ─────────────

// 안 보이는 이음 글자를 끼워 금지 주제를 피하지 못하게 빼고 본다
const norm = s => String(s || '').toLowerCase().replace(/[\s\u200c\u200d]+/g, '');
const matched = (text, topics) => { const t = norm(text); return topics.filter(x => t.includes(norm(x))); };
/* 문의가 묻는 것. 받은 사실이 없으므로 답 자리는 자리표시로 둔다 */
const ASKS = Object.freeze([
  [/얼마|가격|비용|견적|요금|금액|단가/, '가격', '가격을'],
  [/어디|위치|주소|오시는|찾아가|주차/, '위치', '주소를'],
  [/몇\s*시|영업|운영\s*시간|휴무|쉬는/, '영업시간', '영업시간을'],
  [/예약|방문/, '예약', '예약 가능한 시간을'],
  [/배송|택배|도착/, '배송', '배송 일정을'],
  [/환불|교환|취소|반품/, '환불', '환불 기준을'],
  [/전화|연락처|번호/, '연락처', '연락 방법을'],
]);
const hasFinal = w => { const c = w.charCodeAt(w.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0; };
const ga = w => w + (hasFinal(w) ? '이' : '가'), yo = w => w + (hasFinal(w) ? '이에요' : '예요');
const WORDS = Object.freeze({
  polite: {hello: n => `안녕하세요${n ? `, ${n}입니다` : ''}. 문의해 주셔서 감사합니다.`, ask: (k, v) => `문의하신 ${k} 안내입니다. 「(${v} 알려 주세요)」`, general: '남겨 주신 내용을 확인했습니다. 「(답변 내용을 알려 주세요)」',
    work: w => `저희가 하는 일은 ${w}입니다.`, human: '남겨 주신 내용은 담당자가 직접 확인한 뒤 다시 안내해 드리겠습니다.', bye: '더 궁금하신 점이 있으시면 편하게 말씀해 주십시오. 감사합니다.'},
  friendly: {hello: n => `안녕하세요${n ? `, ${yo(n)}` : ''}! 물어봐 주셔서 고마워요.`, ask: (k, v) => `${ga(k)} 궁금하셨군요. 「(${v} 알려 주세요)」`, general: '남겨 주신 이야기 잘 읽었어요. 「(답변 내용을 알려 주세요)」',
    work: w => `저희가 하는 일은 ${yo(w)}.`, human: '이 내용은 담당자가 직접 확인하고 다시 알려 드릴게요.', bye: '또 궁금한 게 있으면 언제든 편하게 남겨 주세요!'},
  concise: {hello: n => `안녕하세요${n ? `, ${n}입니다` : ''}.`, ask: (k, v) => `${k}: 「(${v} 알려 주세요)」`, general: '「(답변 내용을 알려 주세요)」', work: null, human: '담당자가 확인한 뒤 답변드리겠습니다.', bye: '감사합니다.'},
});
/* facts: {name, work}. 우리 이름과 하는 일은 브랜드 가이드와 사업계획서에서 확인된 것만 */
function composeReply(config, facts, inquiry) {
  const topics = matched(inquiry, config.forbiddenTopics), w = WORDS[config.tone], work = cleanLine(facts?.work, 60);
  const lines = [w.hello(cleanLine(facts?.name, 60))];
  if (topics.length) lines.push(w.human);
  else {
    const asks = ASKS.filter(([re]) => re.test(inquiry)).slice(0, 3);
    lines.push(...(asks.length ? asks.map(([, k, v]) => w.ask(k, v)) : [w.general]));
    if (work && w.work) lines.push(w.work(work));
  }
  lines.push(w.bye);
  if (config.signature.trim()) lines.push('', config.signature.trim());
  const reply = lines.join('\n').slice(0, LIMIT.reply);
  // 서명이나 하는 일 소개에 금지 주제가 섞여도 사람이 보게 한다
  const all = [...new Set([...topics, ...matched(reply, config.forbiddenTopics)])];
  return {reply, topics: all, needsHuman: all.length > 0};
}
async function factsOf(ctx) {
  const plan = await C.planFacts(ctx);
  let brand = null;
  try { brand = await require('./office-feature-branding.cjs').latestBrandGuide(ctx); } catch { brand = null; }
  return {name: brand?.name || '', work: plan.products[0] || plan.industry[0] || '', planReady: plan.ready, brandReady: !!brand};
}
const blanks = text => (String(text).match(/「\([^」]*알려 주세요\)」/g) || []).length;
const view = d => ({id: d.id, channelId: d.channelId, at: d.at, inquiry: d.inquiry, reply: d.reply, status: d.status, needsHuman: d.needsHuman, topics: d.topics.slice(), blanks: blanks(d.reply),
  delivery: d.delivery ?? null, deliveryLabel: d.delivery === 'copy_ready' ? '복사해서 보내기 준비됨' : ''});

async function snapshot(ctx) {
  let list, broken = false;
  try { list = await loadList(ctx.store, dirOf(ctx), ctx.verifiedConsent); } catch (e) { if (e.code !== 'BROKEN') throw e; list = emptyList(); broken = true; }
  const facts = await factsOf(ctx);
  return {broken, config: list.config, channels: CHANNELS.map(k => ({id: k, ...list.channels[k], consentNote: list.channels[k].officialConsent ? list.channels[k].consentNote : CONSENT_NOTE[k]})),
    drafts: list.drafts.map(view).sort((a, b) => b.at - a.at), facts: {brandReady: facts.brandReady, planReady: facts.planReady}, limit: LIMIT.drafts};
}

async function act(ctx) {
  const {store, member, action} = ctx;
  const args = plainObject(ctx.args) ? ctx.args : {}, dir = dirOf(ctx), clock = ctx.now || Date.now;
  const current = ctx.current || (() => true), check = () => { if (!current()) throw fail('AUTH_CHANGED'); };
  const saveList = list => store.writeJson(dir, 'list.json', list, current);
  const withList = (work, {renew = false} = {}) => store.line(member, async () => {
    check();
    let list;
    // 깨진 설정은 손님이 설정을 다시 저장할 때만 새로 시작한다
    try { list = await loadList(store, dir, ctx.verifiedConsent); } catch (e) { if (e.code !== 'BROKEN' || !renew) throw e; list = emptyList(); }
    check();
    return work(list);
  });
  const draftArg = keys => only(args, ['draftId', ...keys]) && typeof args.draftId === 'string' && DRAFT_ID.test(args.draftId);
  const withDraft = work => withList(async list => {
    const d = list.drafts.find(x => x.id === args.draftId);
    if (!d) return {ok: false, code: 'NOT_FOUND'};
    work(d, list);
    await saveList(list);
    return {ok: true, draft: view(d)};
  });
  const recheck = (d, list) => { d.topics = matched(d.inquiry + '\n' + d.reply, list.config.forbiddenTopics); d.needsHuman = d.topics.length > 0; };
  switch (action) {
    case 'config-save':
      if (!Object.keys(args).length || !only(args, ['tone', 'cadenceMinutes', 'quietHours', 'signature', 'forbiddenTopics'])) return {ok: false, code: 'VALUE'};
      return withList(async list => {
        const next = {...list.config, ...args};
        if (!configOk(next)) return {ok: false, code: 'VALUE'};
        list.config = {tone: next.tone, cadenceMinutes: next.cadenceMinutes, quietHours: {enabled: next.quietHours.enabled, startHour: next.quietHours.startHour, endHour: next.quietHours.endHour},
          signature: next.signature.trim(), forbiddenTopics: [...new Set(next.forbiddenTopics.map(t => t.trim()))]};
        // 금지 주제가 바뀌면 기다리는 초안의 경고도 다시 본다
        for (const d of list.drafts) if (d.status === 'pending') recheck(d, list);
        await saveList(list);
        return {ok: true, config: list.config};
      }, {renew: true});
    case 'channel-update':
      if (!only(args, ['channelId', 'enabled', 'mode']) || !CHANNELS.includes(args.channelId) || (args.enabled === undefined && args.mode === undefined) ||
          (args.enabled !== undefined && typeof args.enabled !== 'boolean') || (args.mode !== undefined && !['draft_only', 'auto_send'].includes(args.mode))) return {ok: false, code: 'VALUE'};
      return withList(async list => {
        const c = list.channels[args.channelId];
        if (args.mode === 'auto_send' && c.officialConsent !== true) return {ok: false, code: 'CONSENT_REQUIRED'};
        if (args.enabled !== undefined) c.enabled = args.enabled;
        if (args.mode !== undefined) c.mode = args.mode;
        await saveList(list);
        return {ok: true, channel: {id: args.channelId, ...c}};
      });
    case 'draft-create': {
      if (!only(args, ['channelId', 'inquiry']) || !CHANNELS.includes(args.channelId) || !textOk(args.inquiry, LIMIT.inquiry) || !args.inquiry.trim()) return {ok: false, code: 'VALUE'};
      const facts = await factsOf(ctx);
      return withList(async list => {
        if (list.drafts.length >= LIMIT.drafts) {
          // 이미 처리한 초안 가운데 가장 오래된 것을 비운다. 기다리는 초안은 지우지 않는다
          const old = list.drafts.filter(d => d.status !== 'pending').sort((a, b) => a.at - b.at)[0];
          if (!old) return {ok: false, code: 'DRAFTS_FULL'};
          list.drafts = list.drafts.filter(d => d !== old);
        }
        const inquiry = args.inquiry.trim(), made = composeReply(list.config, facts, inquiry);
        const draft = {id: randomUUID(), channelId: args.channelId, at: clock(), inquiry, reply: made.reply, status: 'pending', needsHuman: made.needsHuman, topics: made.topics, delivery: null};
        list.drafts.push(draft);
        await saveList(list);
        return {ok: true, draft: view(draft)};
      });
    }
    case 'draft-edit':
      if (!draftArg(['reply']) || !textOk(args.reply, LIMIT.reply) || !args.reply.trim()) return {ok: false, code: 'VALUE'};
      // 고친 글은 금지 주제를 다시 보고 다시 확인을 받는다
      return withDraft((d, list) => { d.reply = args.reply.trim(); recheck(d, list); d.status = 'pending'; d.delivery = null; });
    case 'draft-status':
      if (!draftArg(['status', 'reply']) || (args.reply !== undefined && (!textOk(args.reply, LIMIT.reply) || !args.reply.trim())) || !['approved', 'dismissed'].includes(args.status)) return {ok: false, code: 'VALUE'};
      // 보내지 않는다. 승인은 손님이 복사해서 직접 보낼 준비가 됐다는 뜻이다
      // 고친 글(reply)이 함께 오면 글과 상태를 한 번에 저장한다
      return withDraft((d, list) => { if (args.reply !== undefined) { d.reply = args.reply.trim(); recheck(d, list); } d.status = args.status; d.delivery = args.status === 'approved' ? 'copy_ready' : null; });
    case 'draft-delete':
      if (!draftArg([])) return {ok: false, code: 'VALUE'};
      return withList(async list => {
        const kept = list.drafts.filter(x => x.id !== args.draftId);
        if (kept.length === list.drafts.length) return {ok: false, code: 'NOT_FOUND'};
        list.drafts = kept;
        await saveList(list);
        return {ok: true};
      });
    default:
      return {ok: false, code: 'VALUE'};
  }
}

async function run() { throw fail('PROVIDER'); }

module.exports = {id, name: '자동 답장', tier: 'free', attach: dept => /고객|지원|CS|마케팅|영업|운영/i.test(dept?.name || ''), snapshot, act, run,
  // 시험용
  composeReply, emptyList, CONSENT_NOTE, LIMIT};
