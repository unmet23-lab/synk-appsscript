/* 「자동 답장」(무료 1, 12-04) 작업 화면의 줄 자료. DOM이 없다.
   본체(desktop/src/office-feature-autoreply.cjs snapshot)의 판을 화면이 쓸 꼴로 옮긴다. 이 화면은 밖으로 보내지 않는다. 시험: desktop/tests/office-next3-rooms.test.mjs */
import { roomCodeSay, roomRefused, roomUnsynced } from './office-feature-room-core.mjs';

export const AUTOREPLY_FEATURE = 'autoreply';
export const AUTOREPLY_NAME = '자동 답장';
export const attachesAutoreply = d => /고객|지원|CS|마케팅|영업|운영/i.test(d?.name || '');
export const REPLY_CHANNELS = Object.freeze([['mail', '메일'], ['businessMessage', '사업자 메시지'], ['snsComment', 'SNS 댓글']]);
export const REPLY_TONES = Object.freeze([['polite', '공손하게'], ['friendly', '친근하게'], ['concise', '간결하게']]);
export const REPLY_CADENCES = Object.freeze([[30, '30분'], [60, '1시간'], [180, '3시간'], [0, '직접 확인']]);
export const channelWord = id => (REPLY_CHANNELS.find(([k]) => k === id) || REPLY_CHANNELS[0])[1];

export const autoreplyCodeSay = roomCodeSay({
  CONSENT_REQUIRED: '공식 발송 동의가 없는 채널입니다. 지금은 초안만 준비합니다.',
  DRAFTS_FULL: '기다리는 초안이 서른 개입니다. 쓰지 않는 초안을 먼저 지워 주세요.',
  NOT_FOUND: '그 초안을 찾지 못했습니다. 화면을 다시 읽었습니다.',
});
const STATUS_WORD = Object.freeze({ pending: '확인 기다림', approved: '복사해서 보내기 준비됨', dismissed: '제외함' });

export function replyChannels(snap) {
  return REPLY_CHANNELS.map(([id, label]) => {
    const c = (Array.isArray(snap?.channels) ? snap.channels : []).find(x => x?.id === id) || {};
    const consent = c.officialConsent === true;
    return { id, label, on: c.enabled === true, mode: consent && c.mode === 'auto_send' ? '공식 발송' : '초안 대기', consent, note: String(c.consentNote || ''), connected: String(c.connectedLabel || '') };
  });
}
export function replyDrafts(snap) {
  return (Array.isArray(snap?.drafts) ? snap.drafts : []).filter(d => d && typeof d.id === 'string').map(d => ({ id: d.id, channel: channelWord(d.channelId), inquiry: String(d.inquiry || ''), reply: String(d.reply || ''),
    status: Object.hasOwn(STATUS_WORD, d.status) ? d.status : 'pending', statusWord: STATUS_WORD[d.status] || STATUS_WORD.pending, needsHuman: d.needsHuman === true, topics: (Array.isArray(d.topics) ? d.topics : []).map(String), blanks: Number.isInteger(d.blanks) ? d.blanks : 0 }));
}
export function autoreplyStage(snap) { return !snap ? 'loading' : snap.ok === false ? 'error' : snap.broken ? 'broken' : 'list'; }
export function autoreplyHeadline(snap, stage) {
  if (stage === 'loading') return ['자동 답장을 여는 중입니다.', ''];
  if (stage === 'error') return roomUnsynced(snap) ? ['최신 화면을 다시 읽지 못했습니다.', '저장한 내용은 반영됐습니다. 다시 불러와 이어서 진행해 주세요.'] : ['자동 답장을 읽지 못했습니다.', roomRefused(snap?.code) ? autoreplyCodeSay(snap.code) : '잠시 뒤 다시 불러와 주세요.'];
  if (stage === 'broken') return ['저장해 둔 답장 설정을 읽지 못했습니다.', '말투와 주기 설정을 다시 저장하면 새로 시작합니다.'];
  const on = replyChannels(snap).filter(c => c.on).length, waiting = replyDrafts(snap).filter(d => d.status === 'pending').length;
  const first = on || waiting ? `켠 채널 ${on}곳, 확인을 기다리는 초안 ${waiting}개입니다.` : '답장 말투를 정하고 초안을 시험해 볼 수 있습니다.';
  return [first, '솔리오가 대신 보내지 않습니다. 초안을 확인하고 복사해 직접 보내는 안전 모드입니다.'];
}
export function autoreplyTaskLine() { return { line: '답장 말투를 정하고 초안을 준비합니다', when: '' }; }
