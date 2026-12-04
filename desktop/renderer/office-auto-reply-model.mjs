/* 「자동 답장 비서」(무료 1 · 2, 12-04) 작업 화면의 줄 자료. DOM이 없다.
   본체(desktop/src/office-feature-auto-reply.cjs snapshot)의 판을 화면이 쓸 꼴로 옮긴다: 채널 둘, 초안 줄과 상태, 큰 결론 문장, 설정 요약, 오류 문구.
   이 화면은 보내지 않는다. 초안을 고치고 복사하거나 메일 앱으로 넘기는 데까지다.
   화면 글에는 가운뎃점과 줄표를 쓰지 않고, 개발자 말 대신 평범한 말을 쓴다. 시험: desktop/tests/office-auto-reply-room.test.mjs */
import { looksSecret } from './office-employee-rules-model.mjs';

export { looksSecret };
export const REPLY_FEATURE = 'auto-reply';
export const REPLY_NAME = '자동 답장 비서';
export const REPLY_CHANNELS = Object.freeze([['mail', '메일과 메시지'], ['sns', 'SNS 댓글']]);
export const REPLY_PLATFORMS = Object.freeze([['instagram', 'Instagram'], ['youtube', 'YouTube'], ['threads', 'Threads'], ['x', 'X'], ['blog', 'Blog']]);
export const REPLY_LIMIT = Object.freeze({ sender: 120, subject: 200, incoming: 3000, reply: 2000, signature: 120, rules: 10, rule: 160, pages: 10, label: 60, handle: 100, min: 15, max: 1440 });
export const REPLY_TONES = Object.freeze([
  Object.freeze({ id: 'polite_warm', name: '공손하고 따뜻하게', description: '상대를 존중하고 예의 바르며 부드러운 말투로, 핵심만 간단명료하게 답합니다.' }),
  Object.freeze({ id: 'concise_polite', name: '간단명료하고 정중하게', description: '군더더기를 빼고 정중하게 두세 문장으로 바로 답합니다.' }),
  Object.freeze({ id: 'formal', name: '격식 있고 차분하게', description: '공식 안내에 어울리는 차분하고 단정한 존댓말로 답합니다.' }),
]);
export const REPLY_WARN = '확인되지 않은 가격, 할인, 환불이나 납품 약속이 들어 있을 수 있습니다. 보내기 전에 내용을 확인하고 고쳐 주세요.';
export const REPLY_SECRET = '비밀번호나 로그인 키로 보이는 글이 있습니다. 그 부분을 지워야 저장하거나 복사할 수 있습니다.';

const CODE_SAY = Object.freeze({
  VALUE: '적은 값을 확인해 주세요.',
  SECRET_DETECTED: '비밀번호나 로그인 키로 보이는 글이 있어 하지 않았습니다. 그 부분을 지운 뒤 다시 해 주세요.',
  LIMIT: '구독 한도에 닿았습니다. 다시 채워진 뒤 해 주세요.',
  DUPLICATE: '이미 등록한 페이지입니다.',
  NOT_FOUND: '그 항목을 찾지 못했습니다. 화면을 다시 읽었습니다.',
  PAGE_OFF: '꺼 둔 페이지입니다. 설정에서 켠 뒤 다시 해 주세요.',
  BUSY: '앞의 일을 하는 중입니다. 끝나면 다시 눌러 주세요.',
  NOT_READY: '아직 답장 초안이 없습니다.',
  SENT: '보냄으로 표시한 답장은 고칠 수 없습니다.',
  NO_ADDRESS: '받는 사람의 메일 주소를 찾지 못해 메일 앱을 열지 못했습니다.',
  OPEN_FAILED: '메일 앱을 열지 못했습니다.',
  LOCKED: '보냄으로 표시한 글은 고치거나 확인 대기로 되돌릴 수 없습니다.',
  INVALID_TRANSITION: '이 글은 지금 그 상태로 바꿀 수 없습니다. 화면을 다시 읽었습니다.',
  AI: '답장을 쓰지 못했습니다. 잠시 뒤 다시 해 주세요.',
  COLLECT: '새 문의를 읽지 못했습니다. 잠시 뒤 다시 해 주세요.',
  NO_CLI: '이 부서의 AI 도구를 찾지 못했습니다. 설치한 뒤 다시 해 주세요.',
  LOGIN: '이 부서의 AI 도구에 로그인한 뒤 다시 해 주세요.',
  BROKEN: '저장해 둔 설정이나 초안을 읽지 못했습니다.',
  STORAGE: '저장하지 못했습니다. 잠시 뒤 다시 해 주세요.',
  NOT_AVAILABLE: '지금은 쓸 수 없습니다. 잠시 뒤 다시 해 주세요.',
  NOT_ALLOWED: '이 계정에서는 자동 답장 비서를 쓸 수 없습니다.',
  FORBIDDEN: '이 계정에서는 자동 답장 비서를 쓸 수 없습니다.',
  SIGN_IN_REQUIRED: '로그인을 확인하는 중입니다. 잠시 뒤 다시 해 주세요.',
  AUTH_CHANGED: '로그인이 바뀌어 하지 않았습니다.',
});
/* 같은 LIMIT라도 페이지 등록에서는 열 곳 한도, 그 밖에서는 구독 한도다 */
export const replyCodeSay = (code, action = '') => (code === 'LIMIT' && action === 'sns-page-add' ? 'SNS 페이지는 열 곳까지 등록할 수 있습니다.'
  : code && Object.hasOwn(CODE_SAY, code) ? CODE_SAY[code] : '하지 못했습니다. 잠시 뒤 다시 해 주세요.');
export const replyRefused = code => ['NOT_ALLOWED', 'AUTH_CHANGED', 'SIGN_IN_REQUIRED', 'FORBIDDEN'].includes(code);

const str = v => (typeof v === 'string' ? v : '');
const arr = v => (Array.isArray(v) ? v : []);
export const replyCount = v => [...str(v)].length;
export function replyTones(snap) {
  const t = arr(snap?.tones).filter(x => x && typeof x.id === 'string' && str(x.name));
  return t.length ? t.map(x => ({ id: x.id, name: x.name, description: str(x.description) })) : REPLY_TONES;
}
export function replyEvery(minutes) {
  const n = Number(minutes);
  if (!Number.isInteger(n) || n < 1) return '';
  return n % 60 === 0 ? `${n / 60}시간마다` : n < 60 ? `${n}분마다` : `${Math.floor(n / 60)}시간 ${n % 60}분마다`;
}
/* 보내기 직전의 글자 수 검사. 칸마다 [값, 한도 이름, 안내에 쓸 말]. 넘긴 첫 칸의 안내를 준다 */
export function replyTooLong(rows) {
  const bad = rows.find(([v, k]) => replyCount(v) > REPLY_LIMIT[k]);
  return bad ? `${bad[2]} ${REPLY_LIMIT[bad[1]]}자까지 쓸 수 있습니다.` : '';
}
/* 확인 주기 단추. 정해진 셋이 아니면 직접 입력이다 */
export const replyEveryOf = n => (n === 60 ? '60' : n === 30 ? '30' : n === 180 ? '180' : 'custom');

/* 초안의 상태 배지. tone: gold · block · dim · '' */
export function replyStatus(d) {
  switch (d?.status) {
    case 'writing': return { label: '작성 중', tone: 'dim' };
    case 'failed': return { label: '쓰지 못함', tone: 'block' };
    case 'approved': return { label: '확인함', tone: '' };
    case 'sent': return { label: '보냄', tone: 'dim' };
    case 'dismissed': return { label: '숨김', tone: 'dim' };
    default: return d?.safetyWarning ? { label: '주의 확인 필요', tone: 'block' } : { label: '초안 준비됨', tone: 'gold' };
  }
}
/* 서울 시각으로 「12월 4일 오후 3시 5분」 */
export function replyWhen(t) {
  if (!Number.isFinite(t)) return '';
  const d = new Date(t + 9 * 3600e3), h = d.getUTCHours(), m = d.getUTCMinutes();
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${h < 12 ? '오전' : '오후'} ${h % 12 || 12}시${m ? ` ${m}분` : ''}`;
}
const platformName = key => REPLY_PLATFORMS.find(([k]) => k === key)?.[1] || '';
export const replyPages = snap => arr(snap?.list?.sns?.pages).filter(p => p && typeof p.id === 'string')
  .map(p => ({ id: p.id, platform: platformName(p.platform), label: str(p.label), handle: str(p.handle), active: p.active === true }));
export function replyItem(d, snap) {
  const page = d.channel === 'sns' ? replyPages(snap).find(p => p.id === d.pageId) : null;
  const mailto = str(d.mailto?.url);
  return { id: d.id, channel: d.channel, where: page ? `${page.platform} ${page.label}`.trim() : d.channel === 'mail' ? '메일' : 'SNS 댓글',
    sender: str(d.sender) || '보낸 사람 모름', replyTo: str(d.replyTo), subject: str(d.subject), incoming: str(d.incomingText), reply: str(d.replyText), status: d.status, prevStatus: ['pending', 'approved', 'sent', 'failed'].includes(d.prevStatus) ? d.prevStatus : '', pageId: str(d.pageId), wasSent: d.wasSent === true || d.status === 'sent',
    badge: replyStatus(d), warning: d.safetyWarning === true && d.status !== 'sent', when: replyWhen(d.at), at: Number(d.at) || 0,
    mailto: /^mailto:/i.test(mailto) ? mailto : '', whole: d.mailto?.body !== false };
}
/* 채널의 초안 줄(새것이 먼저). hidden이면 숨긴 것만 */
export function replyItems(snap, channel, hidden = false) {
  return arr(snap?.drafts).filter(d => d && typeof d.id === 'string' && d.channel === channel && (d.status === 'dismissed') === hidden)
    .map(d => replyItem(d, snap)).sort((a, b) => b.at - a.at);
}
export const replyPending = (snap, channel = null) => arr(snap?.drafts).filter(d => d?.status === 'pending' && (!channel || d.channel === channel)).length;

export function replyStage(snap) {
  if (!snap) return 'loading';
  if (snap.ok === false) return 'error';
  return snap.broken ? 'broken' : 'ready';
}
/* 큰 결론 문장 두 줄 */
export function replyHeadline(snap) {
  const ask = '받은 메일이나 SNS 댓글을 붙여 넣으면 공손한 답장 초안을 써 드립니다.';
  const stage = replyStage(snap);
  if (stage === 'loading') return ['자동 답장 비서를 여는 중입니다.', ''];
  if (stage === 'error') return ['자동 답장 비서를 읽지 못했습니다.', replyRefused(snap?.code) ? replyCodeSay(snap.code) : '잠시 뒤 다시 열어 주세요.'];
  if (stage === 'broken') return ['저장해 둔 설정이나 초안을 읽지 못했습니다.', '앱을 다시 켜도 같으면 문의해 주세요.'];
  const drafts = arr(snap.drafts).filter(Boolean), live = drafts.filter(d => d.status === 'pending');
  if (live.length) {
    const warn = live.filter(d => d.safetyWarning).length;
    const what = [live.some(d => d.channel === 'mail') && '메일', live.some(d => d.channel === 'sns') && 'SNS 댓글'].filter(Boolean).join('과 ');
    return [`확인을 기다리는 답장 초안이 ${live.length}건 있습니다.`, warn ? `이 가운데 ${warn}건은 보내기 전에 약속한 내용을 확인해 주세요.` : `${what}을 공손하고 간단명료한 말투로 써 두었습니다.`];
  }
  if (drafts.some(d => d.status === 'writing')) return ['답장 초안을 쓰고 있습니다.', '다 쓰면 아래 목록에서 바로 확인할 수 있습니다.'];
  if (drafts.some(d => d.status !== 'dismissed')) return ['확인을 기다리는 답장 초안이 없습니다.', ask];
  return [ask, '직접 보내실 때까지 아무것도 나가지 않습니다.'];
}
/* 채널 요약 줄: 자동 확인, 말투, 자동 연결의 솔직한 상태 */
export function replySummary(snap, channel) {
  const c = snap?.list?.[channel] || {}, tone = replyTones(snap).find(t => t.id === c.tone) || REPLY_TONES[0], auto = snap?.autoCheck?.[channel] === true;
  const note = channel === 'sns' ? (auto ? '' : 'SNS 댓글은 받은 글을 붙여 넣으면 공손한 답장 초안을 써 드립니다.')
    : snap?.mailConnected === true ? (c.on ? '연결된 메일함을 설정한 주기로 자동 확인해 새 문의 초안을 만듭니다.' : '메일함이 연결되어 있습니다. 자동 확인을 켜면 설정한 주기로 새 문의 초안을 만듭니다.')
      : '메일함이 아직 연결되지 않았습니다. 받은 메일을 붙여 넣으면 답장 초안을 써 드립니다.';
  // 저절로 읽는 연결이 없으면 켜짐이라고 말하지 않는다
  return { check: channel === 'sns' && !auto ? '붙여 넣은 댓글만' : channel === 'mail' && snap?.mailConnected !== true ? '메일함 연결 필요' : c.on ? `켜짐, ${replyEvery(c.intervalMinutes)}` : '꺼짐', tone: tone.name, last: replyWhen(snap?.lastCheckedAt?.[channel] ?? NaN), note };
}

/* 본체 attach와 같은 부서에 선다 */
export const attachesAutoReply = d => ['마케팅부', '고객지원부', '운영부', '영업부'].includes(d?.name);
export function replyTaskLine(task) {
  if (task && ['queued', 'running'].includes(task.status)) return { line: '답장 초안을 쓰고 있습니다', when: '' };
  return { line: '메일과 SNS 댓글의 답장 초안을 씁니다', when: '' };
}
