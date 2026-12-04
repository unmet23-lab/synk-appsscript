/* 「자동 답장」(무료 1, 12-04) 작업 화면의 상태와 동작. DOM이 없다. 동작 이름과 값은 preload의 officeAutoreplyArgs와 같다.
   밖으로 보내는 동작은 없다. 승인한 초안은 복사해서 손님이 직접 보낸다 */
import { createRoomCore, oneLine, manyLines, roomRefused } from './office-feature-room-core.mjs';
import { AUTOREPLY_FEATURE, REPLY_CADENCES, REPLY_CHANNELS, REPLY_TONES, autoreplyCodeSay, autoreplyHeadline, autoreplyStage, replyChannels, replyDrafts } from './office-autoreply-model.mjs';

const copyDefault = text => { const c = globalThis.navigator?.clipboard; return c && typeof c.writeText === 'function' ? c.writeText(text) : Promise.reject(new Error('clipboard')); };

export function createAutoreplyRoom({ api = null, changed = () => {}, hidden = () => false, copyText = copyDefault, ...timers } = {}) {
  const core = createRoomCore({ feature: AUTOREPLY_FEATURE, api, changed, hidden, say: autoreplyCodeSay, ...timers, extra: () => ({ cur: null, pickSeq: 0, settings: false, channel: 'mail', want: {} }) });
  const okNow = core.okNow;
  const drafts = () => replyDrafts(core.st.snap);
  const current = () => drafts().find(d => d.id === core.st.cur) || drafts()[0] || null;
  /* 한 번 누르면 바로 바뀌는 설정(말투 · 주기). 답이 오기 전에도 고른 값이 먼저 보이고, 실패하면 되돌아간다 */
  async function quick(key, value, okText) {
    if (core.st.busy || (core.st.snap?.config?.[key]) === value) return;
    const my = core.gen();
    core.st.want = { [key]: value }; changed();
    await core.act('config-save', { [key]: value }, okText);
    if (my === core.gen()) { core.st.want = {}; changed(); }
  }
  return {
    get departmentId() { return core.st.departmentId; },
    open: core.open, close: core.close, reset: core.reset, dispose: core.reset, reload: () => core.load(),
    async handle(p) {
      const a = String(p?.act || ''), arg = String(p?.arg ?? ''), f = p?.fields && typeof p.fields === 'object' ? p.fields : {};
      if (!core.st.departmentId) return false;
      const my = core.gen(), d = current();
      switch (a) {
        case 'ar-retry': core.tell(''); void core.load(); return true;
        case 'ar-settings': core.st.settings = !core.st.settings; core.st.fieldSeq += 1; core.tell(''); return true;
        case 'ar-tone': if (REPLY_TONES.some(([k]) => k === arg)) await quick('tone', arg, '말투를 바꿨습니다. 다음 초안부터 이 말투로 씁니다.'); return true;
        case 'ar-cadence': { const n = REPLY_CADENCES.find(([k]) => String(k) === arg)?.[0]; if (n !== undefined) await quick('cadenceMinutes', n, '확인 주기를 저장했습니다.'); return true; }
        case 'ar-channel': {
          const c = replyChannels(core.st.snap).find(x => x.id === arg);
          if (c) await core.act('channel-update', { channelId: c.id, enabled: !c.on }, c.on ? `${c.label} 채널을 껐습니다.` : `${c.label} 채널을 켰습니다. 초안만 준비합니다.`);
          return true;
        }
        case 'ar-config-save': {
          const topics = [...new Set(String(f['ar-topics'] ?? '').split(/[\n,，]/).map(t => oneLine(t, 40)).filter(Boolean))];
          if (topics.length > 20) { core.tell('금지 주제는 스무 개까지 적을 수 있습니다.'); return true; }
          const start = Number(f['ar-start']), end = Number(f['ar-end']), hour = n => Number.isInteger(n) && n >= 0 && n <= 23;
          if (!hour(start) || !hour(end)) { core.tell('조용한 시간을 골라 주세요.'); return true; }
          const res = await core.act('config-save', { signature: manyLines(f['ar-signature'], 200), forbiddenTopics: topics, quietHours: { enabled: f['ar-quiet'] === 'on', startHour: start, endHour: end } }, '답장 설정을 저장했습니다.');
          if (okNow(res, my)) { core.st.settings = false; core.st.fieldSeq += 1; changed(); }
          return true;
        }
        case 'ar-test-channel': if (REPLY_CHANNELS.some(([k]) => k === arg)) { core.st.channel = arg; changed(); } return true;
        case 'ar-create': {
          const inquiry = manyLines(f['ar-inquiry'], 2000);
          if (!inquiry) { core.tell('시험해 볼 문의를 적어 주세요.'); return true; }
          const picked = core.st.pickSeq;
          const res = await core.act('draft-create', { channelId: core.st.channel, inquiry }, r => (r.draft?.needsHuman ? '금지 주제가 들어 있어 사람이 봐야 하는 초안으로 두었습니다.' : '답장 초안을 만들었습니다.'));
          if (okNow(res, my)) { // 기다리는 사이 손님이 직접 고른 초안이 있으면 그대로 둔다
            if (core.st.pickSeq === picked && res.draft?.id && drafts().some(x => x.id === res.draft.id)) core.st.cur = res.draft.id; core.st.clearSeq += 1; changed(); }
          return true;
        }
        case 'ar-pick': if (drafts().some(x => x.id === arg)) { core.st.cur = arg; core.st.pickSeq += 1; core.tell(''); } return true;
        case 'ar-edit': {
          if (!d) return true;
          const reply = manyLines(f['ar-reply-' + d.id], 3000);
          if (!reply) { core.tell('답장 글을 적어 주세요.'); return true; }
          if (reply === d.reply) { core.tell('바뀐 글이 없습니다.'); return true; }
          await core.act('draft-edit', { draftId: d.id, reply }, '고친 글을 저장했습니다.');
          return true;
        }
        case 'ar-approve': {
          if (!d) return true;
          // 고친 글을 저장하지 않고 승인하면 보이는 글과 승인한 글이 달라진다. 글과 승인을 한 번에 저장한다
          const typed = f['ar-reply-' + d.id] === undefined ? d.reply : manyLines(f['ar-reply-' + d.id], 3000);
          if (!typed) { core.tell('답장 글을 적어 주세요.'); return true; }
          await core.act('draft-status', { draftId: d.id, status: 'approved', ...(typed === d.reply ? {} : { reply: typed }) }, '승인했습니다. 복사해서 직접 보내시면 됩니다.');
          return true;
        }
        case 'ar-dismiss': if (d) await core.act('draft-status', { draftId: d.id, status: 'dismissed' }, '이 초안을 제외했습니다.'); return true;
        case 'ar-delete': {
          if (!d) return true;
          const picked = core.st.pickSeq, targetId = d.id, res = await core.act('draft-delete', { draftId: targetId }, '초안을 지웠습니다.');
          // 기다리는 사이 손님이 고른 다른 초안은 그대로 둔다
          if (okNow(res, my) && core.st.pickSeq === picked && core.st.cur === targetId) { core.st.cur = null; changed(); }
          return true;
        }
        case 'ar-copy': {
          if (!d) return true;
          const text = f['ar-reply-' + d.id] === undefined ? d.reply : String(f['ar-reply-' + d.id]);
          let ok = true;
          try { await copyText(text); } catch { ok = false; }
          if (my === core.gen()) core.tell(ok ? '초안을 복사했습니다. 보낼 곳에 붙여 넣어 주세요.' : '복사하지 못했습니다. 글을 직접 골라 복사해 주세요.');
          return true;
        }
        default: return false;
      }
    },
    scene(task, { deptName = '' } = {}) {
      const s = core.st.snap, stage = autoreplyStage(s), base = core.base(AUTOREPLY_FEATURE, deptName), say = autoreplyHeadline(s, stage);
      if (stage === 'loading' || stage === 'error') return { ...base, stage, say, retry: stage === 'error' && !roomRefused(s?.code) };
      const config = { ...s.config, ...core.st.want }, d = current(), settingsOpen = core.st.settings || stage === 'broken';
      const out = { ...base, stage, say, settingsOpen, clear: { seq: core.st.clearSeq, names: ['ar-inquiry'] }, tone: config.tone, cadence: String(config.cadenceMinutes), channels: replyChannels(s) };
      if (settingsOpen) { out.settings = { first: stage === 'broken', signature: config.signature || '', topics: (config.forbiddenTopics || []).join('\n'), quiet: { ...config.quietHours } }; return out; }
      out.testChannel = core.st.channel;
      out.drafts = drafts().map(x => ({ id: x.id, channel: x.channel, inquiry: x.inquiry.replace(/\s+/g, ' ').slice(0, 60), statusWord: x.statusWord, status: x.status, needsHuman: x.needsHuman, current: d?.id === x.id }));
      out.draft = d;
      return out;
    },
    busy: () => core.st.busy,
  };
}
