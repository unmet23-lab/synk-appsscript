'use strict';
/* 솔리오 표준, 까닭 사전(2026-12-24 1판).
   솔리오가 멈출 수 있는 까닭은 이 스물한 가지뿐이다. 까닭마다 문장 하나, 다음 할 일 하나가 있다.
   기능은 새 까닭을 지어내지 못한다. 사전에 없는 까닭은 모두 OURS(솔리오 쪽 문제)가 되고, 원래 이름은 기록에만 남는다.
   - turn: 누가 풀 일인가. you 사장님이 한 번 해 주시면 풀림, wait 기다리면 저절로 풀림, look 사장님이 한 번 보셔야 함, ours 우리가 고칠 일
   - again: 저절로 다시 해 볼 때까지의 분. null이면 저절로 다시 하지 않는다. 5분짜리는 거듭 멈출 때마다 두 배로 쉰다(길어야 하루)
   - does: 단추가 하는 일. login 로그인 창, fill 적는 자리 열기, pick 다시 고르기, connect 다시 잇기, plan 요금제, retry 다시 하기, look 새로 보기, sent 보낸 곳 열고 나갔는지 답하기, restart 새로 시작, update 새 판 받기
   - tap: 사장님이 누르신 일이 막혔을 때의 문장. 보내기와 적기는 저절로 다시 하지 않으므로 「저절로 다시 합니다」라고 말하지 않는다
   - sure: 이 까닭으로 멈췄으면 밖으로 아무것도 나가지 않은 것이 확실한가(보내던 중일 때만 본다)
   까닭이 아닌 것 둘: 「지금 하고 있습니다」는 같은 일의 답을 함께 받고, 「손님이 취소함」은 앞 얼굴로 조용히 돌아간다 */
const WHY = Object.freeze({
  SIGN_IN: {turn: 'you', again: null, sure: true, say: '로그인이 풀려 잠시 멈췄습니다.', button: '로그인', does: 'login'},
  NEED: {turn: 'you', again: null, sure: true, say: '{need:이} 아직 없어 준비하지 못했습니다.', shut: '{need:을} 열지 못해 아직 하지 못했습니다. {need} 쪽을 먼저 봐 주세요.', button: '{do}', does: 'fill'}, // shut: 없는 것이 아니라, 함께 읽는 기능의 자료를 열지 못했다
  BAD_FILE: {turn: 'you', again: null, sure: true, say: '넣으신 파일을 열지 못했습니다. 암호가 걸렸거나 너무 큰 파일일 수 있습니다.', button: '다른 파일 고르기', does: 'pick'},
  BAD_VALUE: {turn: 'you', again: null, sure: true, say: '{what:을} 다시 확인해 주세요.', button: '고치기', does: 'fill'},
  RECONNECT: {turn: 'you', again: null, sure: true, say: '{where} 연결이 풀렸습니다.', button: '다시 잇기', does: 'connect'},
  PLAN: {turn: 'you', again: null, sure: true, say: '지금 요금제에는 들어 있지 않은 기능입니다.', button: '요금제 보기', does: 'plan'},
  DISK: {turn: 'you', again: null, sure: false, say: 'PC에 남은 공간이 없어 저장하지 못했습니다. 앞서 저장한 것은 그대로 있습니다.', button: '다시 저장', does: 'retry'},
  FULL: {turn: 'you', again: null, sure: true, say: '{name}에 담을 수 있는 만큼 찼습니다. 지난 것을 정리하시면 이어집니다. 앞서 적으신 것은 그대로 있습니다.', button: '지난 것 정리', does: 'fill'},

  OFFLINE: {turn: 'wait', again: 1, sure: false, say: '인터넷이 끊겨 있습니다. 이어지면 저절로 다시 합니다.', tap: '인터넷이 끊겨 아직 하지 않았습니다. 이어지면 다시 눌러 주세요.', button: null},
  SLOW: {turn: 'wait', again: 5, sure: false, say: '{where}의 답이 늦습니다. 잠시 뒤 저절로 다시 합니다.', tap: '{where}의 답이 늦어 끝내지 못했습니다. 잠시 뒤 다시 눌러 주세요.', button: null},
  LIMIT: {turn: 'wait', again: 720, sure: true, say: '오늘 쓸 수 있는 만큼 다 썼습니다. 내일 저절로 이어집니다.', tap: '오늘 쓸 수 있는 만큼 다 썼습니다. 남은 것은 내일 다시 눌러 주세요.', button: null},
  LOCKED: {turn: 'wait', again: 1, sure: false, say: '다른 프로그램이 저장 파일을 잡고 있습니다. 잠시 뒤 저절로 다시 합니다.', tap: '다른 프로그램이 저장 파일을 잡고 있어 아직 하지 않았습니다. 잠시 뒤 다시 눌러 주세요.', button: null},
  CLOSING: {turn: 'wait', again: null, sure: false, say: '앱을 닫거나 자료를 지우는 중이라 하지 않았습니다.', button: null},

  SWITCHED: {turn: 'look', again: null, sure: false, say: '다른 계정으로 바뀌어 앞 계정의 일은 멈췄습니다.', button: '지금 계정으로 보기', does: 'look'},
  CHANGED: {turn: 'look', again: null, sure: true, say: '보시는 사이 내용이 바뀌어 아직 하지 않았습니다.', button: '새 내용 보기', does: 'look'},
  UNSURE: {turn: 'look', again: null, sure: false, say: '보내는 중에 끊겨 나갔는지 확실하지 않습니다. 두 번 나가지 않게 멈춰 두었습니다.', button: '보낸 곳 확인', does: 'sent'},
  GONE: {turn: 'look', again: null, sure: true, say: '이미 지워졌거나 찾을 수 없습니다.', button: '목록 보기', does: 'look'},
  REFUSED: {turn: 'look', again: 5, sure: true, say: '{where}에서 받아 주지 않았습니다.', button: '다시 하기', does: 'retry'},

  BROKEN: {turn: 'ours', again: null, sure: true, say: '저장해 둔 파일이 깨졌고 되살릴 짝도 없습니다. 깨진 파일은 지우지 않고 따로 두었습니다.', button: '새로 시작', does: 'restart'},
  NEWER: {turn: 'ours', again: null, sure: true, say: '더 새 판의 솔리오가 저장한 자료라 건드리지 않았습니다. 앱을 새 판으로 바꾸면 그대로 열립니다.', button: '새 판 받기', does: 'update'},
  OURS: {turn: 'ours', again: 5, sure: false, say: '솔리오 쪽 문제로 멈췄습니다. 어디서 멈췄는지 적어 두었습니다.', button: '다시 하기', does: 'retry'},
});

/* 손님이 고르기 창을 닫은 것처럼 스스로 그만둔 일. 멈춤이 아니다. ERR_로 시작하는 것은 접속 부품이 낸 이름이다. 저쪽이 흐름을 끊은 것(ERR_HTTP2_STREAM_CANCEL)을 그만두신 것으로 읽으면 이미 나간 답장을 또 보내게 된다 */
const CANCEL = /^(?!ERR_)(?:.*_)?CANCEL(?:L?ED)?$/;
/* 지금 코드가 쓰는 이름과 운영체제가 내는 이름을 스물한 가지로 모은다. 옮기는 동안 옛 부품을 그대로 불러도 까닭은 표준으로 나온다.
   이름만으로 뜻이 갈리는 것(INVALID_…, …_LIMIT, …_FAILED, …_UNAVAILABLE)은 일부러 넣지 않았다. 기능을 옮기는 사람이 카드에서 정하고, 정하지 않으면 OURS로 모인다 */
const OLD = Object.freeze({
  SWITCHED: /^(?:(?:[A-Z]+_)*(?:AUTH|ACCOUNT|SESSION|MEMBER)_CHANGED|ACCOUNT_SWITCHING|(?:[A-Z]+_)*ACCOUNT_MISMATCH)$/,
  SIGN_IN: /^(?:SIGN_IN_REQUIRED|LOGIN|AUTH|ACCOUNT|NO_ACCOUNT|SIGNED_OUT|NO_LOGIN|LOGIN_REQUIRED|NOT_SIGNED_IN|UNAUTHORIZED|(?:[A-Z]+_)*(?:AUTH_REQUIRED|SESSION_EXPIRED))$/,
  RECONNECT: /^(?:RECONNECT|TOKEN_EXPIRED|INVALID_GRANT|CONSENT_REVOKED|NOT_CONNECTED|DISCONNECTED|(?:MAIL|CAL|CHATGPT|GOOGLE|NAVER)_(?:AUTH|TOKEN|SIGN_IN|RECONNECT))$/,
  OFFLINE: /^(?:ENOTFOUND|EAI_AGAIN|ENET(?:UNREACH|DOWN|RESET)|EHOSTUNREACH|EADDRNOTAVAIL|OFFLINE|ERR_(?:INTERNET_DISCONNECTED|NETWORK_[A-Z_]+|NAME_[A-Z_]+|DNS_[A-Z_]+|ADDRESS_UNREACHABLE|(?:PROXY|TUNNEL)_CONNECTION_FAILED))$/, // 이 PC에서 밖으로 나가지 못했다. NETWORK_IO_SUSPENDED는 PC가 잠든 것, NETWORK_ACCESS_DENIED는 보안 프로그램이 막은 것이다
  LOCKED: /^(?:EPERM|EBUSY|EACCES|LOCKED|(?:[A-Z]+_)*FILE_(?:BUSY|LOCKED))$/, // FILE_BUSY가 아래의 BUSY에 먼저 걸리지 않게 앞에 둔다
  SLOW: /(?:^|_)(?:TIMEOUT|TIMED_OUT|ETIMEDOUT|DEADLINE|BUSY|IN_PROGRESS|ALREADY_RUNNING)$|^(?:TimeoutError|AbortError|ABORT_ERR|TEMPORARY)$/,
  LIMIT: /(?:^|_)(?:QUOTA|RATE|RATE_LIMITED|RATE_LIMIT|DAILY_LIMIT|USAGE_LIMIT|EXTRA_USAGE)$|^(?:LIMIT|LIMIT_EXCEEDED)$/,
  DISK: /^(?:ENOSPC|EDQUOT|DISK_FULL)$/,
  FULL: /^(?:(?:[A-Z]+_)*(?:STORAGE|STORE|QUEUE|HIDDEN)_FULL|FULL|TOO_MANY)$/,
  CLOSING: /^(?:DATA_DELETING|CLOSING|QUITTING|SHUTDOWN|SUPERSEDED|DISPOSED)$/,
  CHANGED: /^(?!CERT_|ERR_)(?:.*_)?(?:STALE|CONFLICT|REVISION|OUTDATED|CHANGED|CHANGING|EXPIRED)$/, // 저쪽 서버의 인증서가 끝난 것(CERT_HAS_EXPIRED)은 아래의 REFUSED다
  GONE: /(?:^|_)(?:NOT_FOUND|GONE|MISSING)$|^(?:ENOENT|NOT_THERE|UNKNOWN_ROW)$/,
  BROKEN: /(?:^|_)(?<!NOT_)(?:BROKEN|CORRUPT|CORRUPTED|DAMAGED)$/,
  NEWER: /^(?:NEWER|NEWER_VERSION|VERSION_NEWER|STATE_VERSION|UNSUPPORTED_VERSION)$/,
  PLAN: /^(?:PLAN|PLAN_REQUIRED|UPGRADE_REQUIRED|NOT_ALLOWED|NOT_ENTITLED|PAYMENT_REQUIRED)$/,
  BAD_FILE: /^(?:BAD_FILE|INVALID_FILE|(?:[A-Z]+_)*(?:FILE|PDF|SHOT|IMAGE|DOCX|XLSX|HWP)_(?:TYPE|TOO_LARGE|BIG|SHAPE|FORMAT|UNSUPPORTED|ENCRYPTED|PASSWORD)|TOO_LARGE|TOO_BIG|FILE_TYPE|ENCRYPTED|FORMAT|IMAGE|OCR)$/,
  NEED: /^(?:EMPTY|(?:[A-Z]+_)*(?<!NOT_)(?:REQUIRED|EMPTY)|NO_PRICE|CONSENT|NO_CLI|NO_FOLDER|NOT_READY)$/,
  BAD_VALUE: /^(?:VALUE|INVALID|INVALID_INPUT|BAD_INPUT|BAD_VALUE|TOO_LONG|DUPLICATE|OVERLAP|(?:[A-Z]+_)*INPUT)$/,
  REFUSED: /^(?:ECONN(?:REFUSED|RESET|ABORTED)|EHOSTDOWN|EPIPE|EPROTO|REFUSED|SERVER|SERVER_ERROR|HTTP_STATUS|UNAVAILABLE|TEMPORARY_UNAVAILABLE|(?:[A-Z]+_)*(?:NETWORK|TLS)|(?:[A-Z]+_)*SERVER_UNAVAILABLE|HPE_[A-Z_]+|UND_ERR_(?:SOCKET|RES_[A-Z_]+)|ERR_(?:CONNECTION|SSL|HTTP2|QUIC|CONTENT|RESPONSE|TOO_MANY_REDIRECTS)(?:_[A-Z0-9_]+)?|ERR_[A-Z_]+_(?:RESPONSE|CHUNKED_ENCODING)|(?:[A-Z]+_)*CERT(?:_[A-Z]+)*|UNABLE_TO_VERIFY_LEAF_SIGNATURE)$/, // 닿기는 했으나 저쪽이 끊거나 알 수 없는 답을 했다. CERT는 저쪽 서버의 인증서를 믿을 수 없다(끝남, 스스로 만듦, 이름이 다름)
});

/* 표준 까닭 하나를 만든다. words는 문장의 빈자리({name}, {need}, {do}, {where}, {what})를 채운다 */
function why(key, words = {}, cause = null) {
  if (!Object.hasOwn(WHY, key)) throw new TypeError('사전에 없는 까닭: ' + key);
  return Object.assign(new Error(key), {why: key, words, cause});
}
/* 우리 코드에서 터진 자리(파일:줄). 손님 자료가 섞일 수 있는 오류 글은 적지 않는다 */
const OWN_FILES = /node:|solio-(?:standard|keep|card|why)\.cjs/;
function mainFrame(e) {
  for (const s of String(e?.stack || '').split('\n').slice(1)) {
    if (OWN_FILES.test(s)) continue;
    const m = /([^\\/():]+\.(?:cjs|mjs|js)):(\d+):\d+\)?$/.exec(s.trim());
    if (m) return m[1] + ':' + m[2];
  }
  return null;
}
/* 던져진 것 무엇이든 스물한 가지 가운데 하나로. {key, words, raw(원래 이름), at(터진 자리), until(서버가 알려 준 다시 할 때)}. 손님이 그만둔 것은 key가 null이다 */
/* 오류의 이름. 노드의 fetch는 진짜 까닭을 cause에 넣어 주고, 시간 초과와 그만둠은 code가 이름이 아니라 수이고, 일렉트론의 접속은 글에만 「net::ERR_…」라고 적는다. 보안 연결의 이름에는 숫자와 빗금(SSL/TLS)도 든다. 보안 프로그램이 접속을 막으면 파일이 잠긴 것과 같은 이름(EACCES)이 나온다 */
const walled = e => [e, ...(Array.isArray(e?.errors) ? e.errors : [])].some(x => x?.syscall === 'connect' && /^E(?:ACCES|PERM)$/.test(x.code)); // 주소가 여럿인 곳은 하나씩 두드린 까닭을 묶어서(errors) 준다
const nameOf = e => ([walled(e) || walled(e?.cause) ? 'ERR_NETWORK_ACCESS_DENIED' : null, e?.code, e?.cause?.code, /\bnet::(ERR_[A-Z0-9_]+)/.exec(e?.message)?.[1], e?.name === 'Error' ? null : e?.name].find(x => typeof x === 'string' && x) ?? 'UNKNOWN').replaceAll('/', '_');
function toWhy(e) {
  if (e?.why && Object.hasOwn(WHY, e.why)) return {key: e.why, words: e.words || {}, raw: e.cause ? nameOf(e.cause) : null, at: null, until: e.until ?? null};
  const raw = nameOf(e);
  if (CANCEL.test(raw)) return {key: null, words: {}, raw, at: null, until: null};
  for (const [key, rule] of Object.entries(OLD)) if (rule.test(raw)) return {key, words: {}, raw, at: null, until: Date.parse(e?.later) || null};
  return {key: 'OURS', words: {}, raw, at: /^(?:BAD_|NO_)/.test(raw) ? null : mainFrame(e), until: null};
}

/* 끝소리에 받침이 있나. 한글은 글자로, 숫자는 읽는 소리로, 영문은 대문자 줄임말과 두 글자 도메인이면 글자 이름으로, 그 밖에는 낱말의 끝소리로 고른다(Club 클럽이, Street 스트리트가, GitHub 깃허브가).
   괄호 안의 덧붙임과 따옴표는 건너뛴다. 「내 가게(본점)이」가 아니라 「내 가게(본점)가」. %는 퍼센트라고 읽는다 */
function closed(word) {
  if (/%[^\p{L}\p{N}]*$/u.test(word)) return false;
  const bare = String(word).replace(/\s*[([{〔「『][^)\]}〕」』]*[)\]}〕」』]\s*$/u, '').replace(/[^\p{L}\p{N}]+$/u, '') || String(word).replace(/[^\p{L}\p{N}]+$/u, '');
  const c = bare.at(-1) ?? '', n = c.charCodeAt(0);
  if (n >= 0xac00 && n <= 0xd7a3) return (n - 0xac00) % 28 > 0;
  if (/\d/.test(c)) return '013678'.includes(c);
  const last = /[A-Za-z]+$/.exec(bare)?.[0] ?? '';
  if (/^[A-Z]+$/.test(last) || (last.length <= 2 && bare.endsWith('.' + last))) return /[lmnr]$/i.test(last);
  return /(?:[lmn]e?|ng|(?<!e[ea]|[ao][ai])(?<=[aeiou])[kt]|[aeiou][cp]|(?<=[aeiou])(?<!hu)b|ck|pp|tt|talk)$/i.test(last);
}
/* 받침에 맞는 조사. 「주소가」, 「가격이」 */
function josa(word, pair) {
  const [open, shut] = {이: ['가', '이'], 을: ['를', '을'], 은: ['는', '은']}[pair];
  return word + (closed(word) ? shut : open);
}
const BLANK = {name: '이 기능', need: '필요한 자료', where: '바깥 서비스', what: '적으신 값'};
function fill(text, words) {
  const full = {...BLANK, ...Object.fromEntries(Object.entries(words).filter(([, v]) => v))};
  full.do ??= full.need + ' 적기';
  return text && text.replace(/\{(\w+)(?::(.))?\}/g, (_, k, pair) => (pair ? josa(full[k], pair) : full[k]));
}
/* 화면에 나가는 꼴. 문장과 할 일은 늘 여기서만 나온다. waits는 기다리시면 저절로 다시 하는가, door는 풀어 주실 자리가 카드의 자리와 다를 때의 이름이다.
   tap은 저절로 다시 하지 않는 일이라 「다시 눌러 주세요」라고 하는 것이고, redo는 그 가운데 누르실 단추가 따로 남아 있지 않아 「다시 하기」를 함께 주는 것이다. via는 누르신 기능이 함께 읽는 다른 기능의 이름이다. 거기서 막혔으면 어느 기능의 일인지부터 말한다 */
const sayOf = ({key, words = {}, tap = false, redo = false, until = null}) => ({key, turn: WHY[key].turn, say: (words.via ? `${josa(words.via, '을')} 새로 준비하지 못해 아직 하지 않았습니다. ` : '') + fill((words.shut && WHY[key].shut) || (tap && !words.via && WHY[key].tap) || WHY[key].say, words), button: fill(WHY[key].button, words) ?? (redo ? '다시 하기' : null), does: (words.shut && !words.door ? 'retry' : WHY[key].does) ?? (redo ? 'retry' : null), door: words.door ?? null, waits: until !== null});

module.exports = {WHY, OLD, CANCEL, why, toWhy, sayOf, josa};
