'use strict';
/*
 * 「자동 답장 비서」의 공식 메일 발송(12-04 솔리오 후속 1번).
 * - 읽기 전용 메일 연결(office-mail*.cjs, gmail.readonly · Mail.Read)과 따로 둔다. 발송 동의는 발송 스코프만 받고, 읽기 연결의 토큰을 쓰지 않는다.
 *   OAuth 앱 설정도 따로다: SYNK_MAIL_SEND_* 환경 변수, mail-send-oauth-clients.json, 패키징 기본값(runtime.mailSend)만 읽고, 읽기 전용 mail-oauth-clients.json으로 물러나지 않는다.
 *   그래서 발송 권한을 Google 쪽에서 거두어도 읽기 연결은 끊기지 않는다.
 * - 스코프 계약(요청한 것 = 받아들이는 것):
 *   Gmail: openid email gmail.send(userinfo.email은 email의 긴 이름).
 *   Outlook: openid profile email offline_access User.Read Mail.Send. 이 여섯 밖의 스코프(Mail.Read · Mail.ReadWrite · Files.Read 등)가 하나라도 오거나
 *   발송 스코프가 빠지면 MAIL_SCOPE.
 * - 동의: PKCE(S256) · 랜덤 state · timingSafeEqual · 127.0.0.1/localhost 루프백(office-mail-oauth의 browserCode를 발송 스코프로 쓴다).
 * - 저장: <userData>/OfficeAutoReplyMail/<회원>/send-grants.enc. secrets로 암호화한다. 읽기는 연 파일(fd)에서만 하고, 이름으로 본 파일 · 연 파일 · 다시 본 이름이
 *   같은 파일이며 그 실제 자리가 회원 폴더 바로 아래인지 본다. 쓰기는 같은 폴더에 O_CREAT|O_EXCL로 연 임시 파일 fd에 쓰고 fsync한 뒤, 폴더 · 대상 · 임시 파일을
 *   다시 대조하고 이름을 바꿔 넣는다(solio-member-file.cjs의 readRegular · writeAtomic과 같은 방식). 폴더나 파일이 심링크 · 정션 · 하드 링크면 읽지도 쓰지도 않는다.
 * - 화면에는 제공자, 주소, 연결 시각, 다시 연결할지만 준다. refreshToken과 접근 토큰은 본체 밖으로 나가지 않고 오류와 기록에도 남기지 않는다.
 * - 보내기: 제공자와 보내는 주소(fromAddress)를 반드시 받는다. 첫 연결로 물러나지 않는다. 받는 사람 한 명, 제목 200자, 본문 3,000자.
 *   헤더에는 줄바꿈과 제어 글자를 넣지 않는다(헤더 끼워 넣기 차단).
 * - 연결 해제: 제공자마다 세대 번호를 올리고 진행 중인 발송을 바로 멈춘다. 토큰 갱신 뒤와 보내기 요청 바로 앞에 세대 · 중단 신호 · 저장된 연결(같은 grantId ·
 *   주소, 다시 연결 표시 없음)을 다시 본다. Gmail은 Google 철회 주소에 토큰 철회를 한 번 청한다(실패해도 이 PC의 연결은 지운다).
 * - 보내기 요청이 실제로 나갔는지(dispatched)를 함께 돌려준다. 나간 뒤 답이 끊기거나 5xx면(본문 내용과 상관없이) 보냈는지 모르는 것(MAIL_SEND_UNCERTAIN)이다.
 *   제공자가 4xx로 분명히 받지 않았다고 답한 것에만 refused: true를 단다.
 * - 연결 해제는 부르자마자 그 제공자를 「해제 중」으로 막고, 보내기는 마지막 대조(로그인 · 세대 · 해제 중 · 볼트에 확정된 연결)와 fetch 사이에 기다림이 없다.
 * - 발송용 Gmail 앱이 읽기 전용 Gmail 앱과 같은 Google Cloud 프로젝트면 연결을 거절하고(MAIL_CONFIG_PROJECT_SHARED), 해제할 때 Google 철회를 건너뛴다.
 *   읽기 전용 설정은 세 상태(absent · present · unknown)로 읽는다. 파일을 읽지 못했거나 깨졌으면(unknown) 「없음」으로 보지 않고 철회를 건너뛴다(3차 P1-1).
 * - 401(MAIL_RECONNECT)의 답에는 볼트가 실제로 그 연결을 다시 연결 필요로 적었는지(reconnectMarked)와 그 연결의 주소(fromAddress) · 연결 시각(connectedAt)을 함께 싣는다(3차 P2-1, 4차 P2-1).
 * - 로그인이 바뀌면 진행 중인 동의와 발송을 바로 멈춘다(AUTH_CHANGED).
 */
const fs = require('./write-guard.cjs').fsp;
const fsSync = require('./write-guard.cjs').fs;
const path = require('node:path');
const os = require('node:os');
const {randomUUID} = require('node:crypto');
const {setTimeout: delay} = require('node:timers/promises');
const {ID: MEMBER} = require('./site-visits.cjs');
const {fail, grantText, current: checkSignal, jsonRequest, bearer} = require('./office-mail-http.cjs');
const {browserCode} = require('./office-mail-oauth.cjs');
const {readRegular, checkRegular, sameFile, sameKey, syncOf, CREATE_FLAGS} = require('./solio-member-file.cjs');

const PROVIDERS = Object.freeze(['gmail', 'outlook']);
const GMAIL_SEND = 'https://www.googleapis.com/auth/gmail.send';
const GMAIL_EMAIL = 'https://www.googleapis.com/auth/userinfo.email';
const GRAPH = 'https://graph.microsoft.com/';
/* Outlook 발송이 요청하고 받아들이는 스코프 여섯(짧은 이름, 소문자). 요청 문자열과 응답 검사가 이 한 목록을 함께 쓴다 */
const OUTLOOK_SCOPES = Object.freeze(['openid', 'profile', 'email', 'offline_access', 'user.read', 'mail.send']);
const OUTLOOK_REQUEST = 'openid profile email offline_access ' + GRAPH + 'User.Read ' + GRAPH + 'Mail.Send';
const GMAIL_SCOPES = Object.freeze([GMAIL_SEND, 'openid', 'email', GMAIL_EMAIL]);
const SEND_ENDPOINTS = Object.freeze({
  gmail: Object.freeze({auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', scope: 'openid email ' + GMAIL_SEND, host: '127.0.0.1',
    send: 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send', revoke: 'https://oauth2.googleapis.com/revoke'}),
  outlook: Object.freeze({auth: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize', token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    scope: OUTLOOK_REQUEST, host: 'localhost', send: 'https://graph.microsoft.com/v1.0/me/sendMail'}),
});
const LIMIT = Object.freeze({address: 254, subject: 200, body: 3000});
const FILE = 'send-grants.enc';
const same = (a, b) => !!a && !!b && a.synk_user_id === b.synk_user_id && a.sessionGeneration === b.sessionGeneration;
const problem = e => ({ok: false, code: typeof e?.code === 'string' && /^(MAIL_|AUTH_CHANGED|NOT_ALLOWED|CANCELLED)/.test(e.code) ? e.code : 'MAIL_NETWORK'});
/* 연결 해제 안내. Microsoft 소비자 계정에는 토큰 하나만 거두는 주소가 없어 계정 권한 페이지를 알린다 */
const REVOKE_NOTE = Object.freeze({
  gmailDone: 'Google 계정에서도 솔리오의 메일 보내기 권한을 거두었습니다.',
  gmailLeft: 'Google 계정의 권한은 거두지 못했습니다. Google 계정 설정의 「연결된 앱」에서 솔리오를 지워 주세요.',
  projectShared: '발송용 Gmail OAuth 앱은 읽기 전용과 다른 Google Cloud 프로젝트로 등록해야 합니다.',
  gmailShared: '메일 읽기 연결이 함께 끊기지 않도록 Google 계정의 권한은 거두지 않고 이 PC의 발송 연결만 지웠습니다. 발송용 Gmail OAuth 앱은 읽기 전용과 다른 Google Cloud 프로젝트로 등록해야 합니다.',
  outlook: 'Microsoft 계정의 앱 권한 페이지(account.live.com/consent/Manage)에서도 솔리오의 권한을 해제할 수 있습니다.',
});

/* 발송 동의 스코프만 받는다. 요청하지 않은 스코프(읽기 스코프 포함)가 하나라도 섞이면 거절한다 */
function checkedSendScopes(provider, scope) {
  if (!PROVIDERS.includes(provider) || typeof scope !== 'string' || !scope.trim()) throw fail('MAIL_SCOPE');
  if (provider === 'gmail') {
    const granted = new Set(scope.trim().split(/\s+/));
    if (!granted.has(GMAIL_SEND) || !granted.has('openid') || (!granted.has('email') && !granted.has(GMAIL_EMAIL)) ||
      [...granted].some(s => !GMAIL_SCOPES.includes(s))) throw fail('MAIL_SCOPE');
    return;
  }
  const granted = new Set(scope.trim().split(/\s+/).map(s => s.toLowerCase().replace(/^https:\/\/graph\.microsoft\.com\//, '')));
  if (!granted.has('mail.send') || !granted.has('user.read') || [...granted].some(s => !OUTLOOK_SCOPES.includes(s))) throw fail('MAIL_SCOPE');
}

// ───────────── OAuth 앱 설정(발송 전용) ─────────────

const GOOGLE_ID = /^[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/;
/* Google OAuth 클라이언트 번호 앞의 Google Cloud 프로젝트 번호(「<프로젝트 번호>-xxx.apps.googleusercontent.com」). 꼴이 아니면 빈 글 */
const googleProject = id => (typeof id === 'string' && /^(\d+)-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.exec(id)?.[1]) || '';
/* 두 Google 클라이언트가 같은 Google Cloud 프로젝트인지. Google의 토큰 철회(/revoke)는 같은 프로젝트의 토큰을 함께 거두므로,
   발송용과 읽기 전용이 같은 프로젝트면 발송 해제가 읽기 연결까지 끊는다 */
const sameGoogleProject = (a, b) => !!googleProject(a) && googleProject(a) === googleProject(b);
const MS_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* 발송 전용 OAuth 앱 설정 파일이 놓이는 자리. Windows는 %LOCALAPPDATA%, macOS는 ~/Library/Application Support, 그 밖은 XDG 설정 폴더다 */
function defaultSendClientDir(platform = process.platform, env = process.env, home = os.homedir()) {
  if (platform === 'win32') return path.join(env.LOCALAPPDATA || '', 'synk', 'solio-office-dev', 'office-access');
  if (platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'synk', 'solio-office-dev', 'office-access');
  return path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'synk', 'solio-office-dev', 'office-access');
}
/* {clientId, clientSecret} 꼴 하나를 검증한다. 꼴이 틀리면 null */
const googleClient = g => g && typeof g === 'object' && typeof g.clientId === 'string' && GOOGLE_ID.test(g.clientId)
  && (g.clientSecret == null || (typeof g.clientSecret === 'string' && g.clientSecret.length <= 512)) ? {id: g.clientId, secret: g.clientSecret || ''} : null;
const microsoftClient = m => m && typeof m === 'object' && typeof m.clientId === 'string' && MS_ID.test(m.clientId) ? {id: m.clientId} : null;
/* 발송 전용 OAuth 앱. ① 환경 변수(SYNK_MAIL_SEND_GOOGLE_CLIENT_ID · _SECRET, SYNK_MAIL_SEND_MICROSOFT_CLIENT_ID) → ② <dir>/mail-send-oauth-clients.json →
   ③ 패키징 기본값(bundled = runtime.json의 mailSend, {gmail: {clientId, clientSecret}, outlook: {clientId}}) 차례로 제공자마다 먼저 찾은 것을 쓴다.
   셋 모두 같은 꼴 검증(GOOGLE_ID · MS_ID · secret 512자)을 거친다. 읽기 전용의 mail-oauth-clients.json이나 읽기 전용 환경 변수는 보지 않는다 */
async function readSendClients(dir = defaultSendClientDir(), env = process.env, bundled = null) {
  const clients = {};
  const gid = env?.SYNK_MAIL_SEND_GOOGLE_CLIENT_ID, gsecret = env?.SYNK_MAIL_SEND_GOOGLE_CLIENT_SECRET, mid = env?.SYNK_MAIL_SEND_MICROSOFT_CLIENT_ID;
  if (typeof gid === 'string' && GOOGLE_ID.test(gid) && (gsecret == null || (typeof gsecret === 'string' && gsecret.length <= 512))) clients.gmail = {id: gid, secret: gsecret || ''};
  if (typeof mid === 'string' && MS_ID.test(mid)) clients.outlook = {id: mid};
  if (clients.gmail && clients.outlook) return clients;
  if (typeof dir === 'string' && path.isAbsolute(dir)) {
    try {
      const file = path.join(dir, 'mail-send-oauth-clients.json');
      if ((await fs.stat(file)).size <= 16384) {
        const parsed = JSON.parse((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
        if (!clients.gmail) { const g = googleClient(parsed?.gmail); if (g) clients.gmail = g; }
        if (!clients.outlook) { const m = microsoftClient(parsed?.outlook); if (m) clients.outlook = m; }
      }
    } catch { /* 설정 파일이 없거나 읽지 못하면 그 제공자는 다음 차례(패키징 기본값)로 간다 */ }
  }
  if (bundled && typeof bundled === 'object' && !Array.isArray(bundled)) {
    if (!clients.gmail) { const g = googleClient(bundled.gmail); if (g) clients.gmail = g; }
    if (!clients.outlook) { const m = microsoftClient(bundled.outlook); if (m) clients.outlook = m; }
  }
  return clients;
}

// ───────────── 메일 글 짓기 ─────────────

/* 받는 사람 하나. 화면(office-auto-reply-model.mjs replyAddressOK) · preload(officeSendAddress)와 같은 규칙이다.
   점으로 이은 보통 글자 local-part(o'connor 같은 따옴표 글자는 된다), 연속 점 · 앞뒤 점 · 빈칸 · 꺾쇠 · 쉼표 · 제어 글자 · 숫자뿐인 끝 이름은 받지 않는다 */
const LOCAL = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const DOMAIN = /^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
function addressOK(value) {
  if (typeof value !== 'string' || !value || value.length > LIMIT.address || /[\x00-\x20\x7f-\x9f\u2028\u2029]/.test(value)) return false;
  const at = value.lastIndexOf('@');
  if (at < 1 || at !== value.indexOf('@')) return false;
  const local = value.slice(0, at), domain = value.slice(at + 1);
  return local.length <= 64 && LOCAL.test(local) && DOMAIN.test(domain) && !/^\d+$/.test(domain.split('.').at(-1));
}
/* 헤더에 넣을 한 줄: 줄바꿈, 제어 글자, 보이지 않는 방향 글자를 받지 않는다 */
const HEADER_BAD = /[\x00-\x1f\x7f-\x9f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/;
function subjectOK(value) {
  return typeof value === 'string' && !!value.trim() && [...value].length <= LIMIT.subject && !HEADER_BAD.test(value) && value === value.toWellFormed();
}
const BODY_BAD = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;
function bodyOK(value) {
  return typeof value === 'string' && !!value.trim() && [...value].length <= LIMIT.body && !BODY_BAD.test(value) && value === value.toWellFormed();
}
/* 제목을 UTF-8 encoded-word(=?UTF-8?B?…?=)로. 「Subject: 」를 붙인 첫 줄도 78자를 넘지 않게 한 낱말을 39바이트까지 글자 단위로 끊고 CRLF + 빈칸으로 접는다 */
function encodeSubject(subject) {
  if (/^[\x20-\x7e]*$/.test(subject) && !/=\?/.test(subject) && subject.length <= 900) return subject;
  const words = [];
  let chunk = '';
  for (const ch of subject) {
    if (Buffer.byteLength(chunk + ch, 'utf8') > 39) { words.push(chunk); chunk = ''; }
    chunk += ch;
  }
  if (chunk) words.push(chunk);
  return words.map(w => '=?UTF-8?B?' + Buffer.from(w, 'utf8').toString('base64') + '?=').join('\r\n ');
}
/* RFC 2822 글 하나. 받는 사람 · 보내는 사람 · 제목이 헤더 규칙을 어기면 짓지 않는다(MAIL_ADDRESS · MAIL_SUBJECT · MAIL_BODY).
   RFC 2822 3.6이 꼭 있으라는 Date 헤더를 date(밀리초, 없으면 지금)로 단다. 시간대는 RFC 5322 3.3의 숫자 오프셋(+0000)으로 적는다(GMT는 옛 꼴이다) */
function encodeRfc2822({from, to, subject, body, date = Date.now()}) {
  if (!addressOK(to) || (from !== undefined && from !== '' && !addressOK(from))) throw fail('MAIL_ADDRESS');
  if (!subjectOK(subject)) throw fail('MAIL_SUBJECT');
  if (!bodyOK(body)) throw fail('MAIL_BODY');
  const when = new Date(date);
  if (!Number.isFinite(when.getTime())) throw fail('MAIL_BODY');
  const text = body.replace(/\r\n?/g, '\n').replace(/\n/g, '\r\n');
  const encoded = Buffer.from(text, 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n').trimEnd();
  const headers = [...(from ? ['From: ' + from] : []), 'To: ' + to, 'Subject: ' + encodeSubject(subject.trim()), 'Date: ' + when.toUTCString().replace(/ GMT$/, ' +0000'), 'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64'];
  return headers.join('\r\n') + '\r\n\r\n' + encoded + '\r\n';
}

// ───────────── 동의와 토큰 ─────────────

async function sendTokens({provider, client, fields, fetch, signal, previousScope}) {
  const config = SEND_ENDPOINTS[provider];
  const params = new URLSearchParams({...fields, client_id: client.id});
  if (provider === 'gmail' && client.secret) params.set('client_secret', client.secret);
  if (provider === 'outlook') params.set('scope', config.scope);
  const data = await jsonRequest(fetch, config.token, {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: params}, signal);
  // 성공한 답에 scope가 없으면 요청한 스코프 그대로라는 뜻이다
  const scope = data.scope ?? previousScope ?? config.scope;
  checkedSendScopes(provider, scope);
  if (!grantText(data.access_token) || !/^bearer$/i.test(data.token_type || '') || (data.refresh_token != null && !grantText(data.refresh_token))) throw fail('MAIL_RECONNECT');
  return {access: data.access_token, refreshToken: data.refresh_token, scope};
}
/* 누구의 메일함인지. gmail.send만으로는 Gmail 프로필을 읽지 못해 OpenID userinfo의 sub · email을 쓴다 */
async function sendIdentity(provider, access, fetch, signal) {
  let address, subject;
  if (provider === 'gmail') {
    const info = await jsonRequest(fetch, 'https://openidconnect.googleapis.com/v1/userinfo', {headers: bearer(access)}, signal);
    if (info.email_verified !== true) throw fail('MAIL_CHANGED');
    address = info.email; subject = info.sub;
  } else {
    const me = await jsonRequest(fetch, 'https://graph.microsoft.com/v1.0/me?$select=id,mail,userPrincipalName', {headers: bearer(access)}, signal);
    address = me.mail || me.userPrincipalName; subject = me.id;
  }
  if (!addressOK(address) || typeof subject !== 'string' || !subject.trim() || subject.length > 320) throw fail('MAIL_RECONNECT');
  return {address, subject};
}
async function authorizeSend({provider, client, open, fetch = globalThis.fetch, signal, timeoutMs}) {
  if (!SEND_ENDPOINTS[provider] || !client?.id) throw fail('MAIL_CONFIG');
  const {code, verifier, redirect} = await browserCode({provider, client, open, signal, timeoutMs, config: SEND_ENDPOINTS[provider]});
  const data = await sendTokens({provider, client, fields: {grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirect}, fetch, signal});
  if (!data.refreshToken) throw fail('MAIL_RECONNECT');
  const identity = await sendIdentity(provider, data.access, fetch, signal);
  return {...identity, refreshToken: data.refreshToken, scope: data.scope};
}
/* 저장한 동의로 새 접근 토큰을 받는다. 메일함 주인(sub · 주소)이 바뀌었으면 보내지 않는다 */
async function refreshSendGrant({provider, client, grant, fetch = globalThis.fetch, signal}) {
  const data = await sendTokens({provider, client, fields: {grant_type: 'refresh_token', refresh_token: grant.refreshToken}, fetch, signal, previousScope: grant.scope});
  const identity = await sendIdentity(provider, data.access, fetch, signal);
  if (identity.subject !== grant.subject || identity.address.toLowerCase() !== grant.address.toLowerCase()) throw fail('MAIL_CHANGED');
  return {...data, refreshToken: data.refreshToken || grant.refreshToken};
}
/* Google 토큰 철회(best-effort). 성공하면 true. 토큰은 본문으로만 보내고 오류에 담지 않는다 */
async function revokeGoogle(token, fetch = globalThis.fetch, timeoutMs = 10000) {
  if (!grantText(token) || typeof fetch !== 'function') return false;
  try {
    const response = await fetch(SEND_ENDPOINTS.gmail.revoke, {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      body: new URLSearchParams({token}).toString(), redirect: 'error', signal: AbortSignal.timeout(timeoutMs)});
    try { await response.body?.cancel?.(); } catch { /* 답 본문은 읽지 않는다 */ }
    return response.ok === true;
  } catch { return false; }
}

/* 보내기 요청. Outlook sendMail은 본문 없는 202로 답하므로 jsonRequest 대신 빈 답을 받는다.
   fetch를 부른 뒤의 오류에는 dispatched를 달고, 제공자가 분명히 받지 않았다고 답한 4xx(400 · 401 · 403 · 404 · 422 · 429 등)에만 refused를 단다.
   5xx는 본문에 무엇이 적혔든(ErrorQuotaExceeded · rateLimitExceeded 같은 글이 있어도) 서버가 받은 뒤 넘어졌을 수 있어 늘 보냈는지 모르는 것이다.
   4xx가 아닌 실패(3xx 등 400 미만, 5xx)는 본문을 보기 전에 늘 보냈는지 모르는 것으로 둔다(3차 P1-3).
   그 밖(끊김 · 시간 초과 · 너무 큰 답)도 보냈는지 모르는 것이다 */
async function sendRequest(fetch, url, options, signal) {
  checkSignal(signal);
  const timeout = AbortSignal.timeout(30000), cancel = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let dispatched = false;
  const mark = (e, refused = false) => Object.assign(e, {dispatched, refused: dispatched && refused});
  try {
    dispatched = true;
    const response = await fetch(url, {...options, redirect: 'error', signal: cancel});
    let size = 0; const chunks = [];
    if (!response.ok) {
      // 4xx(400~499)가 아니면(3xx · 5xx 등) 본문을 읽지 않고 바로 보냈는지 모름이다. 본문의 한도 · 거절 낱말로 확정 거절로 바꾸지 않는다
      if (!(response.status >= 400 && response.status <= 499)) {
        try { await response.body?.cancel?.(); } catch { /* 답 본문은 읽지 않는다 */ }
        throw mark(fail('MAIL_NETWORK'));
      }
      for await (const chunk of response.body || []) { size += chunk.length; if (size > 256 * 1024) break; chunks.push(chunk); }
      let body = null;
      try { body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null; } catch { body = null; }
      const remote = body?.error?.code ?? body?.error, reason = body?.error?.errors?.[0]?.reason;
      if (response.status === 429 || /^(?:rateLimitExceeded|userRateLimitExceeded|ErrorQuotaExceeded|ErrorExceededMessageLimit)$/i.test(reason || remote || '')) throw mark(fail('MAIL_LIMIT'), true);
      if (remote === 'invalid_grant' || remote === 'InvalidAuthenticationToken' || response.status === 401) throw mark(fail('MAIL_RECONNECT'), true);
      if (response.status === 403 || remote === 'ErrorAccessDenied') throw mark(fail('MAIL_SCOPE'), true);
      throw mark(fail('MAIL_REJECTED'), true);
    }
    // 2xx: 받은 것이다. 답 본문이 크거나 깨져도 메일 번호만 못 읽을 뿐 다시 보내면 안 된다
    for await (const chunk of response.body || []) { size += chunk.length; if (size > 256 * 1024) break; chunks.push(chunk); }
    let body = null;
    try { body = chunks.length && size <= 256 * 1024 ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null; } catch { body = null; }
    return body && typeof body === 'object' ? body : {};
  } catch (e) {
    if (typeof e?.code === 'string' && e.code.startsWith('MAIL_') && 'dispatched' in e) throw e;
    if (signal?.aborted) throw mark(fail('CANCELLED'));
    throw mark(fail('MAIL_NETWORK'));
  }
}

// ───────────── 저장 ─────────────

/* io는 시험이 끼워 넣는 파일 함수(lstat · open · realpath · mkdir 비동기, openSync · lstatSync 등 동기). 없으면 node:fs다 */
function createSendVault(userData, secrets, io = {lstat: fs.lstat, open: fs.open, realpath: fs.realpath, mkdir: fs.mkdir}) {
  const chains = new Map();
  /* 회원마다 이 본체가 마지막으로 읽거나 써서 확정한 연결 목록. 보내기 요청 바로 앞의 마지막 대조는 기다림 없이 이것을 본다(peek).
     이 볼트에 쓰는 것은 이 본체뿐이고 이름 바꾸기가 끝난 바로 그 틱에 고치므로, 디스크에 확정된 연결과 같다 */
  const committed = new Map();
  const S = name => syncOf(io, name);
  const root = () => path.join(userData, 'OfficeAutoReplyMail');
  function folder(member) {
    if (typeof member !== 'string' || !MEMBER.test(member) || ['.', '..'].includes(member)) throw fail('MAIL_STORAGE');
    return path.join(root(), member);
  }
  function secure() { if (!secrets?.available?.()) throw fail('MAIL_STORAGE'); }
  /* 회원 폴더가 있어야 할 실제 자리: userData의 실제 자리 바로 아래 OfficeAutoReplyMail/<회원> */
  function expected(member) {
    let base;
    try { base = S('realpathSync')(userData); } catch (e) { if (e.code === 'ENOENT') return null; throw fail('MAIL_STORAGE'); }
    return path.join(base, 'OfficeAutoReplyMail', member);
  }
  /* userData부터 회원 폴더까지 있는 마디가 모두 진짜 폴더이고 실제 자리가 기대한 곳인지. 없으면 null, 있으면 회원 폴더의 {real, stat} */
  function plainDir(member) {
    const want = expected(member);
    if (!want) return null;
    const parts = [[root(), path.dirname(want)], [folder(member), want]];
    let last = null;
    for (const [at, real] of parts) {
      let st;
      try { st = S('lstatSync')(at, {bigint: true}); } catch (e) { if (e.code === 'ENOENT') return null; throw fail('MAIL_STORAGE'); }
      if (st.isSymbolicLink() || !st.isDirectory()) throw fail('MAIL_STORAGE');
      let got;
      try { got = S('realpathSync')(at); } catch { throw fail('MAIL_STORAGE'); }
      if (!sameKey(got, real)) throw fail('MAIL_STORAGE');
      last = {real, stat: st};
    }
    return last;
  }
  /* 대상 파일이 있으면 보통 파일(링크 · 여러 이름 아님)인지 */
  function plainTarget(file) {
    let st;
    try { st = S('lstatSync')(file, {bigint: true}); } catch (e) { if (e.code === 'ENOENT') return; throw fail('MAIL_STORAGE'); }
    try { checkRegular(st); } catch { throw fail('MAIL_STORAGE'); }
  }
  function line(member, work) {
    const next = (chains.get(member) || Promise.resolve()).catch(() => {}).then(work);
    chains.set(member, next.catch(() => {}));
    return next;
  }
  async function read(member) {
    secure();
    const dir = plainDir(member);
    if (!dir) return {};
    let got;
    // 연 파일에서만 읽는다. 이름으로 본 파일, 연 파일, 다시 본 이름이 같은 파일이고 실제 자리가 회원 폴더 바로 아래여야 한다
    try { got = await readRegular(io, dir.real, path.join(folder(member), FILE), 64 * 1024); } catch { throw fail('MAIL_STORAGE'); }
    if (!got) return {};
    try {
      const raw = JSON.parse(secrets.decrypt(got.bytes));
      if (raw?.version !== 1 || raw.kind !== 'auto-reply-send' || raw.member !== member || !raw.links || typeof raw.links !== 'object') throw fail('MAIL_STORAGE');
      for (const [p, g] of Object.entries(raw.links)) {
        if (!PROVIDERS.includes(p) || !g || !grantText(g.refreshToken) || !addressOK(g.address) || typeof g.subject !== 'string' || !g.subject ||
          typeof g.scope !== 'string' || !Number.isSafeInteger(g.connectedAt) || typeof g.clientId !== 'string' ||
          (g.grantId !== undefined && typeof g.grantId !== 'string') || (g.needsReconnect !== undefined && typeof g.needsReconnect !== 'boolean')) throw fail('MAIL_STORAGE');
      }
      committed.set(member, structuredClone(raw.links)); // 부르는 쪽이 고쳐 쓰는 사본과 나눈다
      return raw.links;
    } catch { throw fail('MAIL_STORAGE'); }
  }
  async function write(member, links, guard) {
    secure();
    const encrypted = secrets.encrypt(JSON.stringify({version: 1, kind: 'auto-reply-send', member, links}));
    if (encrypted.length > 64 * 1024) throw fail('MAIL_STORAGE');
    const dir = folder(member), file = path.join(dir, FILE);
    let temp = null, renamed = false;
    try {
      plainDir(member); // 이미 있는 마디가 링크면 폴더를 만들지 않는다
      await io.mkdir(dir, {recursive: true, mode: 0o700});
      const held = plainDir(member);
      if (!held) throw fail('MAIL_STORAGE');
      plainTarget(file);
      temp = path.join(held.real, '.' + randomUUID() + '.tmp');
      // 임시 파일은 새로 만든 fd에만 쓴다. 이미 있는 이름(링크 포함)이면 열지 못한다
      const fd = S('openSync')(temp, CREATE_FLAGS, 0o600);
      let ours;
      try {
        /* 암호문을 한 바이트라도 쓰기 전에, 빈 임시 파일이 우리가 연 그 파일이고 실제 자리가 회원 폴더 바로 아래인지 먼저 본다.
           열기 직전에 회원 폴더가 정션 · 심링크로 바뀌었으면 여기서 멈추고 빈 파일만 지운다(바깥 폴더에 암호문이 한 번도 쓰이지 않는다) */
        ours = S('fstatSync')(fd, {bigint: true});
        checkRegular(ours);
        if (!sameFile(S('lstatSync')(temp, {bigint: true}), ours)) throw fail('MAIL_STORAGE');
        if (!sameKey(S('realpathSync')(path.dirname(temp)), held.real)) throw fail('MAIL_STORAGE');
        const now = plainDir(member);
        if (!now || !sameFile(now.stat, held.stat) || !sameKey(now.real, held.real)) throw fail('MAIL_STORAGE');
        S('writeFileSync')(fd, encrypted);
        S('fsyncSync')(fd);
      } finally { S('closeSync')(fd); }
      for (let retry = 0; ; retry++) {
        // 여기부터 이름 바꾸기까지 기다림이 없다: 같은 로그인인지, 폴더 · 대상 · 임시 파일이 그대로인지 다시 본다
        if (!guard()) throw fail('AUTH_CHANGED');
        const now = plainDir(member);
        if (!now || !sameFile(now.stat, held.stat) || !sameKey(now.real, held.real)) throw fail('MAIL_STORAGE');
        if (!sameFile(S('lstatSync')(temp, {bigint: true}), ours)) throw fail('MAIL_STORAGE');
        plainTarget(file);
        try { S('renameSync')(temp, path.join(held.real, FILE)); renamed = true; committed.set(member, structuredClone(links)); break; }
        catch (e) { if (retry >= 3 || !['EPERM', 'EBUSY'].includes(e.code)) throw e; }
        await delay(20 * (retry + 1));
      }
    } catch (e) { throw ['AUTH_CHANGED', 'MAIL_STORAGE'].includes(e?.code) ? e : fail('MAIL_STORAGE'); }
    finally { if (temp && !renamed) try { S('unlinkSync')(temp); } catch { /* 만들지 못한 임시 파일 */ } }
  }
  /* 마지막으로 확정한 연결 목록(기다림 없음). 아직 읽은 적이 없으면 null */
  const peek = member => committed.get(member) ?? null;
  return {read, write, line, secure, peek, file: member => path.join(folder(member), FILE)};
}

// ───────────── 본체 ─────────────

/* current()는 지금 로그인({synk_user_id, sessionGeneration}), authorized(a)는 이 계정이 사무실을 쓸 수 있는지다.
   clients는 발송 전용 OAuth 앱 설정(readSendClients)이다. 읽기 전용 메일의 설정으로 보내거나 동의받지 않는다.
   readOnlyClients는 읽기 전용 메일의 Gmail 앱 설정을 읽는 함수로, Google Cloud 프로젝트 번호를 견주는 데에만 쓴다(발송용이 같은 프로젝트면 연결을 거절하고,
   해제할 때 Google 철회를 건너뛴다). {status: 'absent' | 'present' | 'unknown', gmailClientId}를 돌려준다(office-mail-vault.cjs readGmailClientState).
   status가 없는 옛 꼴({gmail: {id}})은 gmail.id가 있을 때만 present이고, 그 밖은 모름(unknown)이다 */
function createAutoReplyMailSend({userData, secrets, current = () => null, authorized = async () => true, openExternal = async () => {}, clients = readSendClients,
  readOnlyClients = async () => ({status: 'absent'}), fetch = globalThis.fetch, authorize = authorizeSend, refresh = refreshSendGrant, revoke = revokeGoogle, now = Date.now, timeoutMs, io} = {}) {
  const vault = createSendVault(userData, secrets, io);
  const pending = new Map(), sending = new Set();
  /* 연결 해제가 진행 중인 '회원/제공자'(겹친 해제는 횟수로 센다). 이 동안 그 제공자의 새 발송은 들어오지도, 나가지도 못한다 */
  const disconnecting = new Map();
  const holdOff = k => disconnecting.set(k, (disconnecting.get(k) || 0) + 1);
  const release = k => { const n = (disconnecting.get(k) || 0) - 1; if (n > 0) disconnecting.set(k, n); else disconnecting.delete(k); };
  /* 읽기 전용 Gmail 앱의 상태: {status: 'absent'} · {status: 'present', id} · {status: 'unknown'}.
     파일이 정말 없거나(ENOENT) 깨지지 않은 설정에 Gmail 앱이 없을 때만 absent다. 읽지 못함 · 깨짐 · 이상한 꼴은 모두 unknown이다 */
  async function readOnlyGmail() {
    let r;
    try { r = await readOnlyClients(); } catch { return {status: 'unknown'}; }
    if (!r || typeof r !== 'object' || Array.isArray(r)) return {status: 'unknown'};
    if (typeof r.status === 'string') {
      if (r.status === 'absent') return {status: 'absent'};
      if (r.status === 'present' && typeof r.gmailClientId === 'string' && r.gmailClientId) return {status: 'present', id: r.gmailClientId};
      return {status: 'unknown'};
    }
    return typeof r.gmail?.id === 'string' && r.gmail.id ? {status: 'present', id: r.gmail.id} : {status: 'unknown'};
  }
  /* 발송용 Gmail 클라이언트가 읽기 전용과 같은 Google Cloud 프로젝트면 MAIL_CONFIG_PROJECT_SHARED */
  async function separateProject(clientId) {
    const read = await readOnlyGmail();
    if (read.status === 'present' && sameGoogleProject(clientId, read.id)) throw fail('MAIL_CONFIG_PROJECT_SHARED');
  }
  /* 회원/제공자마다 세대 번호와 진행 중인 발송의 중단기. 연결 해제가 세대를 올리고 모두 멈춘다 */
  const generations = new Map(), inflight = new Map();
  let closed = false;
  const member = a => a?.synk_user_id;
  const present = a => !closed && typeof member(a) === 'string' && MEMBER.test(member(a)) && same(a, current());
  async function guard(a) { if (!present(a)) throw fail('AUTH_CHANGED'); if (!await authorized(a) || !present(a)) throw fail('NOT_ALLOWED'); }
  const usable = (g, conf) => !g.needsReconnect && g.clientId === conf?.id;
  const generation = k => generations.get(k) || 0;
  function cut(k, reason) {
    generations.set(k, generation(k) + 1);
    for (const op of inflight.get(k) || []) { op.reason ??= reason; op.controller.abort(); }
  }

  /* 화면에 줄 연결 목록. 토큰은 빼고 제공자, 주소, 연결 시각, 다시 연결할지만 준다 */
  async function status(a) {
    try {
      await guard(a);
      const conf = await clients(), links = await vault.line(member(a), () => vault.read(member(a)));
      await guard(a);
      return {ok: true, configured: Object.fromEntries(PROVIDERS.map(p => [p, !!conf[p]])),
        connections: PROVIDERS.filter(p => links[p]).map(p => ({provider: p, address: links[p].address, connectedAt: links[p].connectedAt, reconnect: !usable(links[p], conf[p])}))};
    } catch (e) { return problem(e); }
  }
  async function connect(a, provider, {signal} = {}) {
    const key = member(a) + '/' + provider;
    let op, address = '';
    try {
      await guard(a);
      if (!PROVIDERS.includes(provider)) throw fail('MAIL_CONFIG');
      const client = (await clients())[provider];
      if (!client) throw fail('MAIL_CONFIG');
      // 발송 해제(Google 철회)가 읽기 연결까지 끊지 않도록, 발송용 Gmail 앱은 읽기 전용과 다른 Google Cloud 프로젝트여야 한다
      if (provider === 'gmail') await separateProject(client.id);
      vault.secure();
      if (pending.has(key)) throw fail('MAIL_BUSY');
      op = {account: a, controller: new AbortController()};
      pending.set(key, op);
      const stop = () => op.controller.abort();
      signal?.addEventListener('abort', stop, {once: true});
      try {
        const result = await authorize({provider, client, fetch, timeoutMs, signal: op.controller.signal,
          open: async url => { await guard(a); if (op.controller.signal.aborted) throw fail('MAIL_CANCELLED'); await openExternal(url); }});
        if (op.controller.signal.aborted) throw fail(present(a) ? 'MAIL_CANCELLED' : 'AUTH_CHANGED');
        checkedSendScopes(provider, result.scope);
        address = result.address;
        await guard(a);
        await vault.line(member(a), async () => {
          const links = await vault.read(member(a));
          // 새 동의는 새 grantId다. 그 전에 시작한 발송은 이 연결로 이어 가지 않는다. 다시 연결하면 다시 연결 표시가 풀린다
          links[provider] = {address: result.address, subject: result.subject, refreshToken: result.refreshToken, scope: result.scope, clientId: client.id, connectedAt: now(),
            grantId: randomUUID(), needsReconnect: false};
          await vault.write(member(a), links, () => present(a) && !op.controller.signal.aborted);
        });
      } finally { signal?.removeEventListener('abort', stop); }
      return {ok: true, provider, address};
    } catch (e) {
      // 로그인이 바뀌어 멈춘 동의는 취소가 아니라 계정 전환으로 알린다
      if (op?.controller.signal.aborted && !present(a)) return {ok: false, code: 'AUTH_CHANGED'};
      if (e?.code === 'MAIL_CONFIG_PROJECT_SHARED') return {ok: false, code: e.code, notice: REVOKE_NOTE.projectShared};
      return problem(e);
    } finally { if (op && pending.get(key) === op) pending.delete(key); }
  }
  /* 연결 해제. 세대를 올려 진행 중인 발송을 바로 멈추고, 이 PC의 연결을 지운 뒤 Gmail이면 Google에 토큰 철회를 청한다.
     부르자마자(기다림 없이) 그 제공자를 「해제 중」으로 세워, 권한 확인을 기다리는 사이에 새로 들어온 발송도 나가지 못하게 한다. 「해제 중」은 연결을 지운 뒤 푼다.
     발송용 Gmail 앱이 읽기 전용과 같은 Google Cloud 프로젝트면 Google 철회를 건너뛰고 이 PC의 연결만 지운다(읽기 연결 보호).
     돌려주는 providerRevoked는 제공자 쪽 권한까지 거두었는지, notice는 손님께 드릴 안내다 */
  async function disconnect(a, provider) {
    let held = null;
    try {
      if (!PROVIDERS.includes(provider)) { await guard(a); throw fail('MAIL_CONFIG'); }
      // 권한 확인을 기다리기 전에 먼저 막고 멈춘다. 막기와 멈추기는 아무것도 보내지 않으므로 지금 로그인이면 바로 한다
      if (present(a)) { held = member(a) + '/' + provider; holdOff(held); cut(held, 'MAIL_DISCONNECTED'); }
      await guard(a);
      const gkey = member(a) + '/' + provider;
      if (held !== gkey) { if (held) release(held); held = gkey; holdOff(held); }
      cut(gkey, 'MAIL_DISCONNECTED');
      const op = pending.get(gkey);
      if (op && same(op.account, a)) op.controller.abort();
      let token = null, tokenClient = '', failed = null;
      try {
        await vault.line(member(a), async () => {
          const links = await vault.read(member(a));
          if (!links[provider]) return;
          token = links[provider].refreshToken; tokenClient = links[provider].clientId;
          delete links[provider];
          await vault.write(member(a), links, () => present(a));
        });
      } catch (e) { failed = e; }
      // 연결을 지웠다(또는 지우지 못했다). 이제 새 발송은 저장된 연결이 없어 나가지 못하므로 막기를 푼다
      release(held); held = null;
      let providerRevoked = false, shared = false;
      if (provider === 'gmail' && token) {
        /* 철회하지 않는 경우: 읽기 전용 설정을 읽지 못했거나 깨졌다(unknown), 또는 읽기 전용 Gmail 앱이 있는데(present)
           그 프로젝트 번호나 저장된 동의 앱의 프로젝트 번호를 알 수 없거나, 저장된 동의의 앱 · 지금 발송 앱 가운데 하나라도 같은 프로젝트다.
           철회는 읽기 전용 Gmail 앱이 정말 없을 때(absent)와 분명히 다른 프로젝트일 때만 한다 */
        const read = await readOnlyGmail();
        let sendId = '';
        try { sendId = (await clients())?.gmail?.id || ''; } catch { sendId = ''; }
        shared = read.status !== 'absent' && (read.status !== 'present' || !googleProject(read.id) || !googleProject(tokenClient) ||
          sameGoogleProject(tokenClient, read.id) || sameGoogleProject(sendId, read.id));
        if (!shared) { try { providerRevoked = await revoke(token, fetch) === true; } catch { providerRevoked = false; } }
      }
      token = null;
      if (failed) throw failed;
      // readKept: 읽기 연결을 지키려고 Google 철회를 일부러 하지 않았다(화면은 「연결된 앱에서 지우라」고 권하지 않는다)
      return {ok: true, provider, providerRevoked, ...(shared ? {readKept: true} : {}),
        notice: provider === 'gmail' ? (shared ? REVOKE_NOTE.gmailShared : providerRevoked ? REVOKE_NOTE.gmailDone : REVOKE_NOTE.gmailLeft) : REVOKE_NOTE.outlook};
    } catch (e) { return problem(e); }
    finally { if (held) release(held); }
  }
  /* 한 통을 보낸다. provider와 fromAddress는 꼭 있어야 하고, 저장된 연결의 주소가 fromAddress와 달라지면 MAIL_SENDER_CHANGED다.
     beforeDispatch는 보내기 요청 바로 앞에 한 번 기다리는 함수다(보내는 중이라는 기록을 디스크에 남긴다). 실패하면 요청을 보내지 않는다.
     답에는 늘 dispatched(보내기 요청이 나갔는지)가 붙는다. 같은 회원의 발송은 한 번에 하나다 */
  async function sendMessage(a, {provider, fromAddress, to, subject, body, signal, beforeDispatch} = {}) {
    const key = member(a), gkey = key + '/' + provider;
    let op, dispatched = false, mine = false, grant = null;
    /* MAIL_RECONNECT일 때 볼트의 그 연결(이 발송을 시작한 grantId)이 실제로 다시 연결 필요로 적혀 있는지 */
    let reconnectMarked = false;
    try {
      await guard(a);
      if (!PROVIDERS.includes(provider)) throw fail('MAIL_CONFIG');
      if (!addressOK(fromAddress)) throw fail('MAIL_SENDER_CHANGED');
      // 이 제공자의 연결 해제가 진행 중이면(권한 확인을 기다리는 중이라도) 새 발송을 받지 않는다
      if (disconnecting.has(gkey)) throw fail('MAIL_DISCONNECTED');
      if (sending.has(key)) throw fail('MAIL_BUSY');
      sending.add(key); mine = true;
      const gen = generation(gkey);
      op = {account: a, controller: new AbortController(), reason: null};
      pending.set(key + '/#send', op);
      if (!inflight.has(gkey)) inflight.set(gkey, new Set());
      inflight.get(gkey).add(op);
      const stop = () => { op.reason ??= 'MAIL_CANCELLED'; op.controller.abort(); };
      signal?.addEventListener('abort', stop, {once: true});
      try {
        const conf = await clients(), links = await vault.line(key, () => vault.read(key));
        grant = links[provider] || null;
        if (!grant) throw fail('MAIL_NOT_CONNECTED');
        // 이미 다시 연결 필요로 적혀 있거나 앱이 바뀌었다: 상태 조회도 이 연결을 다시 연결로 보인다
        if (!usable(grant, conf[provider])) { reconnectMarked = true; throw fail('MAIL_RECONNECT'); }
        if (grant.address.toLowerCase() !== fromAddress.toLowerCase()) throw fail('MAIL_SENDER_CHANGED');
        // 짓지 못할 글이면 토큰을 받기 전에 멈춘다
        const raw = encodeRfc2822({from: grant.address, to, subject, body, date: now()});
        /* 아직 같은 연결인지: 세대, 중단 신호, 저장된 연결(같은 grantId · 주인 · 주소, 다시 연결 표시 없음) */
        const still = async () => {
          const halted = () => { if (op.controller.signal.aborted) throw fail(present(a) ? op.reason || 'MAIL_DISCONNECTED' : 'AUTH_CHANGED'); if (generation(gkey) !== gen || disconnecting.has(gkey)) throw fail('MAIL_DISCONNECTED'); };
          halted();
          const g = (await vault.line(key, () => vault.read(key)))[provider];
          if (!g || g.grantId !== grant.grantId || g.subject !== grant.subject || g.connectedAt !== grant.connectedAt) throw fail('MAIL_DISCONNECTED');
          if (g.address.toLowerCase() !== fromAddress.toLowerCase()) throw fail('MAIL_SENDER_CHANGED');
          if (g.needsReconnect === true) { reconnectMarked = true; throw fail('MAIL_RECONNECT'); }
          await guard(a);
          halted();
        };
        /* 보내기 요청 바로 앞의 마지막 대조. 기다림(await)이 하나도 없고, 이 함수가 끝난 같은 틱 안에서 fetch를 부른다.
           로그인 · 세대 · 중단 신호 · 해제 중 여부와, 볼트에 마지막으로 확정된 연결(같은 grantId · 주인 · 주소, 다시 연결 표시 없음)을 본다 */
        const final = () => {
          if (!present(a)) throw fail('AUTH_CHANGED');
          if (op.controller.signal.aborted) throw fail(op.reason || 'MAIL_DISCONNECTED');
          if (generation(gkey) !== gen || disconnecting.has(gkey)) throw fail('MAIL_DISCONNECTED');
          const g = vault.peek(key)?.[provider];
          if (!g || g.grantId !== grant.grantId || g.subject !== grant.subject || g.connectedAt !== grant.connectedAt) throw fail('MAIL_DISCONNECTED');
          if (g.address.toLowerCase() !== fromAddress.toLowerCase()) throw fail('MAIL_SENDER_CHANGED');
          if (g.needsReconnect === true) { reconnectMarked = true; throw fail('MAIL_RECONNECT'); }
        };
        await guard(a);
        let fresh;
        try { fresh = await refresh({provider, client: conf[provider], grant, fetch, signal: op.controller.signal}); }
        catch (e) {
          if (e?.code === 'MAIL_RECONNECT') reconnectMarked = await mark(a, provider, grant).catch(() => false);
          throw e;
        }
        // (가) 토큰을 받은 바로 뒤
        await still();
        if (fresh.refreshToken !== grant.refreshToken) await vault.line(key, async () => {
          const now2 = await vault.read(key);
          if (now2[provider]?.grantId !== grant.grantId || now2[provider]?.refreshToken !== grant.refreshToken) return;
          now2[provider] = {...now2[provider], refreshToken: fresh.refreshToken, scope: fresh.scope};
          await vault.write(key, now2, () => present(a) && generation(gkey) === gen);
        });
        if (typeof beforeDispatch === 'function') {
          await still();
          try { await beforeDispatch({provider, fromAddress: grant.address}); }
          catch (e) { throw fail(e?.code === 'AUTH_CHANGED' ? 'AUTH_CHANGED' : 'MAIL_RECORD'); }
        }
        // (나) 보내기 요청 바로 앞. 먼저 저장된 연결과 로그인 · 권한을 기다려 다시 보고(still), 그다음 기다림 없이 마지막 대조(final)를 한 뒤
        // 같은 틱에서 sendRequest를 부른다(sendRequest는 첫 await 전에 fetch를 부른다). 대조와 fetch 사이에 다른 일이 끼어들 틈이 없다
        const request = provider === 'gmail'
          ? [SEND_ENDPOINTS.gmail.send, {method: 'POST', headers: {...bearer(fresh.access), 'Content-Type': 'application/json'}, body: JSON.stringify({raw: Buffer.from(raw, 'utf8').toString('base64url')})}]
          : [SEND_ENDPOINTS.outlook.send, {method: 'POST', headers: {...bearer(fresh.access), 'Content-Type': 'application/json'},
            body: JSON.stringify({message: {subject: subject.trim(), body: {contentType: 'Text', content: body.replace(/\r\n?/g, '\n')}, toRecipients: [{emailAddress: {address: to}}]}, saveToSentItems: true})}];
        await still();
        final();
        dispatched = true;
        const res = await sendRequest(fetch, request[0], request[1], op.controller.signal);
        const messageId = typeof res.id === 'string' && res.id.length <= 512 && !/[\x00-\x1f]/.test(res.id) ? res.id : '';
        return {ok: true, provider, messageId, dispatched: true};
      } catch (e) {
        // 보내기 요청이 나간 뒤 제공자가 401로 답했으면 이 연결은 다시 연결해야 한다(화면의 다시 연결 단추).
        // 이 발송을 시작한 그 동의(grantId)에만 표시한다. 그사이 다시 연결한 새 동의는 옛 토큰의 401로 덮지 않는다
        if (e?.dispatched && e.refused && e.code === 'MAIL_RECONNECT' && grant) reconnectMarked = await mark(a, provider, grant).catch(() => false);
        throw e;
      } finally { signal?.removeEventListener('abort', stop); }
    } catch (e) {
      const sent = dispatched && e?.dispatched === true;
      // 요청이 나간 뒤 답이 끊기거나 멈췄으면(로그인 전환 · 연결 해제 포함) 메일 서비스가 받았는지 모른다
      if (sent && !e.refused) return {ok: false, code: 'MAIL_SEND_UNCERTAIN', dispatched: true};
      if (op?.controller.signal.aborted && !present(a)) return {ok: false, code: 'AUTH_CHANGED', dispatched: sent};
      // 연결 해제 · 호출한 쪽의 취소로 멈춘 것은 그 까닭으로 알린다
      if (op?.controller.signal.aborted && op.reason) return {ok: false, code: op.reason, dispatched: sent};
      // 요청이 나갔고 제공자가 4xx로 분명히 받지 않았다고 답한 것에만 refused를 단다. 기능은 refused 없이 나간 실패를 보냈는지 모름으로 본다
      const out = {...problem(e), dispatched: sent, ...(sent && e?.refused === true ? {refused: true} : {})};
      // 다시 연결: 볼트가 그 연결을 실제로 표시했는지와 그 연결의 주소를 함께 준다. 화면은 표시된 연결(제공자 + 주소)에만 다시 연결 단추를 보인다
      // 4차 P2-1: 이 발송이 쓴 연결의 연결 시각(connectedAt, 비밀이 아닌 연결 표지)도 싣는다. 같은 주소로 다시 연결한 새 연결은 시각이 달라 화면이 옛 401로 덮지 않는다
      if (out.code === 'MAIL_RECONNECT') Object.assign(out, {reconnectMarked: reconnectMarked === true, fromAddress: grant?.address || fromAddress,
        ...(Number.isSafeInteger(grant?.connectedAt) ? {connectedAt: grant.connectedAt} : {})});
      return out;
    } finally {
      if (op) { if (pending.get(key + '/#send') === op) pending.delete(key + '/#send'); inflight.get(gkey)?.delete(op); if (!inflight.get(gkey)?.size) inflight.delete(gkey); }
      if (mine) sending.delete(key);
    }
  }
  /* 토큰이 끊긴 연결은 지우지 않고 다시 연결할 것으로 표시한다(needsReconnect). 다시 연결하면 풀린다.
     지금 저장된 그 제공자의 동의가 정확히 expected(같은 grantId · 연결 시각)일 때만 적는다. 그 연결이 다시 연결 필요로 적혀 있게 되면 true,
     그사이 새로 연결해(다른 grantId) 건드리지 않았으면 false다 */
  async function mark(a, provider, expected) {
    return vault.line(member(a), async () => {
      const links = await vault.read(member(a));
      if (!links[provider] || typeof expected?.grantId !== 'string' || links[provider].grantId !== expected.grantId || links[provider].connectedAt !== expected.connectedAt) return false;
      if (links[provider].needsReconnect === true) return true;
      links[provider] = {...links[provider], needsReconnect: true};
      await vault.write(member(a), links, () => present(a));
      return true;
    });
  }
  function accountChanged(next) {
    for (const op of pending.values()) if (!same(next, op.account)) { op.reason ??= 'AUTH_CHANGED'; op.controller.abort(); }
  }
  return {status, connect, disconnect, sendMessage, accountChanged, close() { closed = true; accountChanged(null); }, vault};
}

module.exports = {createAutoReplyMailSend, createSendVault, readSendClients, defaultSendClientDir, checkedSendScopes, encodeRfc2822, encodeSubject, addressOK, subjectOK, bodyOK, authorizeSend, refreshSendGrant,
  revokeGoogle, sendRequest, googleProject, sameGoogleProject, SEND_ENDPOINTS, PROVIDERS, LIMIT, OUTLOOK_SCOPES, OUTLOOK_REQUEST, REVOKE_NOTE};
