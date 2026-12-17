/* 「자동 답장 비서」(무료 1 · 2, 12-04) 작업 화면의 줄 자료. DOM이 없다.
   본체(desktop/src/office-feature-auto-reply.cjs snapshot)의 판을 화면이 쓸 꼴로 옮긴다: 채널 둘, 초안 줄과 상태, 큰 결론 문장, 설정 요약, 오류 문구.
   본체가 확인한 공식 메일 발송 연결(snap.mailSend, snap.channels)이 있을 때만 확인함으로 둔 메일 초안을 공식 메일로 보낸다(12-04 후속 1번). 없으면 복사하거나 메일 앱으로 넘기는 데까지다.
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
export const REPLY_SEND_NAMES = Object.freeze({ gmail: 'Gmail', outlook: 'Outlook' });
/* 사람이 채워야 할 빈자리: 「(가격을 알려 주세요)」 */
export const REPLY_PLACEHOLDER = /「\(|알려 주세요\)」/;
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
  NOT_SUPPORTED: '이 글은 공식 메일로 보낼 수 없습니다. 복사해서 보내 주세요.',
  CONSENT_REQUIRED: '공식 메일 발송이 연결되어 있지 않습니다. 메일 탭에서 발송을 연결하거나 복사해서 보내 주세요.',
  APPROVAL_REQUIRED: '확인함으로 표시한 답장만 보낼 수 있습니다.',
  HUMAN_REVIEW_REQUIRED: '확인할 약속이 남아 있어 보내지 않았습니다. 글을 고친 뒤 다시 확인해 주세요.',
  DRAFT_INCOMPLETE: '채워야 할 빈자리가 남아 있어 보내지 않았습니다.',
  ALREADY_SENT: '이미 공식 메일로 보낸 답장입니다.',
  MAIL_CONFIG: '이 PC에는 공식 메일 발송 설정이 아직 없습니다. 지금은 복사해서 보내 주세요.',
  MAIL_SCOPE: '메일 보내기 권한만 허락해 주셔야 연결됩니다. 다시 연결해 주세요.',
  MAIL_CANCELLED: '메일 발송 연결을 마치지 않았습니다.',
  MAIL_TIMEOUT: '동의를 기다리는 시간이 지났습니다. 다시 연결해 주세요.',
  MAIL_RECONNECT: '메일 발송 연결이 끊겼습니다. 다시 연결해 주세요.',
  MAIL_CHANGED: '연결한 메일 계정이 바뀌어 보내지 않았습니다. 다시 연결해 주세요.',
  MAIL_NOT_CONNECTED: '공식 메일 발송이 연결되어 있지 않습니다.',
  MAIL_BUSY: '앞의 메일 일을 하는 중입니다. 끝나면 다시 눌러 주세요.',
  MAIL_LIMIT: '메일 서비스의 보내기 한도에 닿았습니다. 잠시 뒤 다시 해 주세요.',
  MAIL_REJECTED: '메일 서비스가 이 메일을 받지 않았습니다. 받는 사람 주소와 제목을 확인해 주세요.',
  MAIL_STORAGE: '메일 발송 연결을 안전하게 저장하지 못했습니다.',
  MAIL_NETWORK: '메일 서비스에 닿지 못했습니다. 잠시 뒤 다시 해 주세요.',
  MAIL_SEND_UNCERTAIN: '발송 결과를 확인하지 못했습니다. 보낸편지함을 확인한 뒤 선택해 주세요.',
  MAIL_TOO_MANY_UNCERTAIN: '발송 결과를 확인하지 못한 답장이 너무 많이 쌓여 새로 보내지 않았습니다. 보낸편지함을 확인한 뒤 남은 답장을 먼저 정리해 주세요.',
  MAIL_SEND_IN_PROGRESS: '이 답장을 공식 메일로 보내는 중입니다. 끝날 때까지 메일 앱으로 넘기거나 고칠 수 없습니다.',
  MAIL_CONFIG_PROJECT_SHARED: '이 PC의 Gmail 보내기 설정이 메일 읽기 설정과 묶여 있어, 보내기 연결을 끊으면 읽기 연결도 함께 끊길 수 있습니다. 그래서 연결하지 않았습니다. 지금은 복사해서 보내 주세요.',
  MAIL_SENDER_CHANGED: '보내는 메일 계정이 확인할 때와 달라 보내지 않았습니다. 보내는 계정을 다시 확인해 주세요.',
  MAIL_DRAFT_CHANGED: '확인한 뒤 답장 글이 바뀌어 보내지 않았습니다. 글을 다시 확인해 주세요.',
  MAIL_DISCONNECTED: '메일 발송 연결이 해제되어 보내지 않았습니다.',
});
/* 보냈는지 모르는 답장의 안내 */
export const REPLY_UNCERTAIN = '발송 결과를 확인하지 못했습니다. 보낸편지함을 확인한 뒤 선택해 주세요.';
/* 연결 해제 뒤 안내. Gmail은 Google 쪽 권한까지 거두었는지, Outlook은 Microsoft 계정 권한 페이지를 알린다 */
export function replyDisconnectSay(provider, revoked, readKept = false) {
  const name = REPLY_SEND_NAMES[provider] || '메일';
  // 메일 읽기 연결을 지키려고 Google 쪽 권한을 일부러 두었다. 연결된 앱에서 지우라고 권하면 읽기 연결까지 끊긴다
  if (provider === 'gmail' && readKept) return `${name} 공식 발송 연결을 이 PC에서 해제했습니다. 메일 읽기 연결이 함께 끊기지 않도록 Google 계정의 권한은 그대로 두었습니다.`;
  if (provider === 'gmail') return revoked ? `${name} 공식 발송 연결을 해제하고 Google 계정의 권한도 거두었습니다.`
    : `${name} 공식 발송 연결을 이 PC에서 해제했습니다. Google 계정의 권한은 거두지 못했으니 Google 계정 설정의 연결된 앱에서 솔리오를 지워 주세요.`;
  return `${name} 공식 발송 연결을 이 PC에서 해제했습니다. Microsoft 계정의 앱 권한 페이지에서도 솔리오의 권한을 해제할 수 있습니다.`;
}
/* 발송 설정이 없는 PC에서 연결 단추를 눌렀을 때 */
export const replySendSetup = name => `${name} 공식 발송 설정이 이 PC에 아직 없습니다. 지금은 답장을 복사해서 보내 주세요.`;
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
    case 'approved': return d.delivery === 'sending' ? { label: '보내는 중', tone: 'dim' } : d.delivery === 'uncertain' ? { label: '발송 확인 필요', tone: 'block' } : { label: '확인함', tone: '' };
    case 'sent': return { label: d.delivery === 'sent' ? '공식 메일로 보냄' : '보냄', tone: 'dim' };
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
    mailto: /^mailto:/i.test(mailto) && d.delivery !== 'sending' && d.delivery !== 'uncertain' ? mailto : '', whole: d.mailto?.body !== false,
    delivered: d.delivery === 'sent', sentWhen: replyWhen(d.sentAt ?? NaN), sentProvider: REPLY_SEND_NAMES[d.sentProvider] || '', sentTo: str(d.sentTo),
    // 지금 공식 메일로 보내는 중인 답장(본체가 진행 중 발송으로 알려 준 것). 메일 앱 열기 · 고치기 · 정리를 막는다
    sending: d.delivery === 'sending',
    // 보냈는지 모르는 답장(발송 도중 끊김). 손님이 보낸편지함을 본 뒤 정리한다
    uncertain: d.delivery === 'uncertain', tryWhen: replyWhen(d.sendAttemptedAt ?? NaN), tryProvider: REPLY_SEND_NAMES[d.sendProvider] || '', tryFrom: str(d.sendFrom), tryTo: str(d.sendTo),
    approvalHash: /^[0-9a-f]{64}$/.test(str(d.approvalHash)) ? d.approvalHash : '' };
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

/* 본체가 준 공식 메일 발송 연결. 본체가 이 판을 주지 않으면 null이고 화면은 예전과 같다 */
export function replyMailSend(snap) {
  const m = snap?.mailSend;
  if (!m || m.available !== true) return null;
  const connections = arr(m.connections).filter(c => c && Object.hasOwn(REPLY_SEND_NAMES, c.provider) && str(c.address))
    .map(c => ({ provider: c.provider, name: REPLY_SEND_NAMES[c.provider], address: c.address, reconnect: c.reconnect === true }));
  return { configured: { gmail: m.configured?.gmail === true, outlook: m.configured?.outlook === true }, connections, usable: connections.filter(c => !c.reconnect) };
}
/* 메일 채널에 공식 발송 동의가 있는지. 본체의 channels와 연결 목록이 모두 그렇다고 할 때만 참이다 */
export const replyOfficial = snap => snap?.channels?.mail?.officialConsent === true && (replyMailSend(snap)?.usable.length || 0) > 0;
/* 공식 메일로 보낼 수 없는 까닭. 없으면 빈 글 */
export function replySendBlock(it) {
  if (it.warning) return '확인할 약속이 남아 있어 보낼 수 없습니다. 글을 고쳐 저장한 뒤 다시 확인함으로 표시해 주세요.';
  if (REPLY_PLACEHOLDER.test(it.reply)) return '채워야 할 빈자리가 남아 있어 보낼 수 없습니다. 괄호 안의 내용을 채워 저장한 뒤 다시 확인함으로 표시해 주세요.';
  return '';
}
/* 받는 사람 · 보내는 주소 하나. 본체(office-auto-reply-mail-send.cjs addressOK) · preload(officeSendAddress)와 같은 규칙이다.
   o'connor 같은 따옴표 글자는 되고, 연속 점 · 앞뒤 점 · 빈칸 · 꺾쇠 · 쉼표 · 제어 글자 · 숫자뿐인 끝 이름은 받지 않는다 */
const ADDRESS_LOCAL = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const ADDRESS_DOMAIN = /^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
export function replyAddressOK(v) {
  if (typeof v !== 'string' || !v || v.length > 254 || /[\x00-\x20\x7f-\x9f\u2028\u2029]/.test(v)) return false;
  const at = v.lastIndexOf('@');
  if (at < 1 || at !== v.indexOf('@')) return false;
  const local = v.slice(0, at), domain = v.slice(at + 1);
  return local.length <= 64 && ADDRESS_LOCAL.test(local) && ADDRESS_DOMAIN.test(domain) && !/^\d+$/.test(domain.split('.').at(-1));
}
/* 보낼 주소의 처음 값: 답장 받을 주소, 없으면 보낸 사람의 주소 */
export function replySendTo(it) {
  const raw = str(it.replyTo) || str(it.sender), inner = /<([^<>\s]+)>\s*$/.exec(raw)?.[1] ?? raw.trim();
  return replyAddressOK(inner) ? inner : '';
}
/* 보낼 제목의 처음 값: 「Re: 받은 제목」, 없으면 「문의 답장」 */
export function replySendSubject(it) {
  const s = str(it.subject).replace(/\s+/g, ' ').trim();
  return [...(s ? (/^re\s*:/i.test(s) ? s : 'Re: ' + s) : '문의 답장')].slice(0, REPLY_LIMIT.subject).join('');
}
