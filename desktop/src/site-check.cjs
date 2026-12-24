'use strict';
/* 내 사이트 점검이 하는 일만 모은 파일. 주소 하나를 검사하고(checkUrl), 이름을 다듬고(cleanLabel), 정말 열리는지 본다(createChecker).
   언제 보고 어디에 남기고 무엇을 부를지는 src/cards/site-watch.cjs와 표준(src/standard)이 맡는다.
   - 주소 검사는 office-page-fetch.cjs의 validatePageUrl, publicAddress, publicLookup을 그대로 쓴다. 기본 포트만, 자격 증명 없이,
     IP 리터럴은 바로 막고, 비밀값처럼 보이는 주소(hasSecret, 민감한 쿼리 이름)는 저장하지 않는다
   - 접속은 검증한 IP로만 하되(lookup 고정, DNS 리바인딩 방어) 주소 글은 바꾸지 않아 SNI와 인증서 검증이 그대로 선다. 인증서 검증은 끄지 않는다
   - 시간 안에 답을 못 받은 주소는 「죽음」이 아니라 보지 못한 것(unknown)이다. 서버는 살아 답하는데 점검만 막는 곳(로그인, 봇 확인)과 공개 주소가 아닌 데로 넘어가는 곳은 고장이 아니라 볼 수 없는 것(guarded)이다
   - 고장이라고 말하기 전에 한 번 더 본다
   - 손님의 브라우저가 여는 곳은 이 점검도 연다. GET으로 묻고, 쿠키를 심고 제자리로 돌려보내는 곳에는 그 쿠키를 돌려주고, 스무 번까지 따라가고, 한글이 그대로 든 주소로도 옮겨 가고, 규칙에 조금 어긋난 머리글도 읽는다.
     이 PC의 보안 프로그램이 https를 들여다보느라 바꿔 놓은 인증서도 브라우저처럼 Windows의 목록을 보고 믿는다 */
const dns = require('node:dns').promises, http = require('node:http'), https = require('node:https'), net = require('node:net'), tls = require('node:tls'), { X509Certificate } = require('node:crypto'), { domainToUnicode } = require('node:url'), { setTimeout: pause } = require('node:timers/promises');
const { validatePageUrl, publicAddress, publicLookup } = require('./office-page-fetch.cjs');
const { CONTROL, hasSecret } = require('./solio-member-file.cjs');
const { UA } = require('./oss-collect.cjs');
const { privateText } = require('./office-page-privacy.cjs');
const { dayOf } = require('./standard/solio-card.cjs');

const LIMITS = Object.freeze({ urls: 10, urlLength: 512, label: 60, redirects: 20, urlMs: 7000, addressMs: 2500, againMs: 2000, headBytes: 256 * 1024, warnDays: 14, lastDays: 3 }); // addressMs: 주소가 여럿인 곳에서 하나를 기다려 주는 시간. 기본값(0.25초)은 먼 나라의 서버에 짧다
const DAY = 864e5;
const REDIRECT = new Set([301, 302, 303, 307, 308]), SHUT = new Set([401, 403, 406, 418, 429]);
/* 서버는 살아 있는데 이 점검에는 열어 주지 않는다는 답. 이름이 없는 번호(430, 490, 999)는 자동 점검을 막는 곳들이 지어 쓴다. 오백 번대는 이름이 없어도 서버의 고장이다 */
const shutBy = code => SHUT.has(code) || (code >= 400 && (code < 500 || code > 599) && !http.STATUS_CODES[code]);
const SAFE_ID = /^[A-Za-z0-9_-]{4,64}$/;
// 새로 저장할 주소(add)에만 쓰는 이름 규칙이다. 판마다 늘 수 있어 이미 저장된 주소를 읽거나 열어 볼 때는 쓰지 않는다
const SECRET_PARAMS = new Set(['token', 'key', 'secret', 'auth', 'password', 'passwd', 'pwd', 'apikey', 'api_key', 'access_token', 'id_token',
  'refresh_token', 'auth_token', 'authorization', 'sig', 'signature', 'sessionid', 'session_id', 'jsessionid', 'phpsessid', 'sid', 'jwt', 'bearer',
  'cookie', 'x-amz-signature', 'x-amz-credential', 'x-amz-security-token', 'x-goog-signature', 'x-goog-credential']);
// 하이픈 · 밑줄을 뺀 이름으로 한 번 더 본다(session-id · idToken · access-token · client-secret · api-key 같은 변형을 한 번에 막는다)
const SECRET_NORM = new Set(['token', 'accesstoken', 'authtoken', 'idtoken', 'refreshtoken', 'apikey', 'secret', 'clientsecret', 'password', 'passwd', 'pwd',
  'authorization', 'sig', 'signature', 'sessionid', 'jsessionid', 'phpsessid', 'sid', 'jwt', 'bearer', 'cookie', 'xamzsignature', 'xamzcredential',
  'xamzsecuritytoken', 'xgoogsignature', 'xgoogcredential']);
// 접두사가 붙은 *_session · *-session(user_session · app-session 등)은 값과 무관하게 막는다(7차 재검수 GA3)
const SECRET_PARAM_TAIL = /(?:^|[_-])(?:token|secret|password|passwd|pwd|apikey|api[_-]?key|signature|session[_-]?id|jsessionid|phpsessid|jwt|bearer)$|[_-]session$/;
const secretName = key => SECRET_PARAMS.has(key) || SECRET_NORM.has(key.replace(/[-_]/g, '')) || SECRET_PARAM_TAIL.test(key)
  || /(?:access|auth|id|refresh)token$/.test(key.replace(/[-_]/g, ''));
// 이름이 정확히 session일 때만 ?session=morning 같은 공개 일정 값으로 보고, 값이 토큰처럼 생겼을 때만 막는다
const sessionName = key => key === 'session';
const tokenLike = value => /^[\da-f]{16,}$/i.test(value) || /^[A-Za-z0-9._-]{24,}$/.test(value) || hasSecret(value);
// OAuth · SSO 콜백 경로의 code · state는 일회용 인가 값이다. 쇼핑몰의 ?code=할인코드는 이런 경로가 아니라 받는다(office-page-privacy.cjs의 callbackPath와 맞춘다)
const OAUTH_PATH = /(?:^|\/)(?:oauth2?|authorize|callback|signin-oidc|auth|sso|login|signin)(?:\/|$)|\/(?:[\w-]+[_-])?login\/?$/i;
const OAUTH_PARAMS = new Set(['code', 'state']);
const TLS_REASON = Object.freeze({
  CERT_HAS_EXPIRED: 'SSL_EXPIRED',
  ERR_TLS_CERT_ALTNAME_INVALID: 'SSL_MISMATCH',
  DEPTH_ZERO_SELF_SIGNED_CERT: 'SSL_UNTRUSTED',
  SELF_SIGNED_CERT_IN_CHAIN: 'SSL_UNTRUSTED',
  UNABLE_TO_GET_ISSUER_CERT: 'SSL_UNTRUSTED',
  UNABLE_TO_GET_ISSUER_CERT_LOCALLY: 'SSL_UNTRUSTED',
});
const ROOTLESS = new Set(['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'SELF_SIGNED_CERT_IN_CHAIN', 'UNABLE_TO_GET_ISSUER_CERT', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY']); // 누가 내준 인증서인지 모른다는 답
const problem = code => Object.assign(new Error(code), { code });

// 퍼센트 인코딩 한 겹을 이어진 묶음마다 푼다. 깨진 바이트(%FF, EUC-KR 등)가 섞인 묶음은 ASCII 자리(%00~%7F)만 풀어
// 한 군데가 깨졌다고 주소 전체를 풀지 못하는 일이 없게 한다
function decodeOnce(s) {
  return String(s).replace(/(?:%[0-9A-Fa-f]{2})+/g, seq => {
    try { return decodeURIComponent(seq); } catch {
      return seq.replace(/%([0-7][0-9A-Fa-f])/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    }
  });
}
// 퍼센트 인코딩을 두 겹까지 푼다
function safeDecode(value) {
  let cur = String(value || '');
  for (let i = 0; i < 2; i++) {
    const next = decodeOnce(cur);
    if (next === cur) break;
    cur = next;
  }
  return cur;
}
/* 저장하거나 따라갈 주소 하나를 검사해 URL로 돌려준다. 틀리면 VALUE · BLOCKED · SECRET_IN_URL을 던진다.
   forStorage: true는 새로 저장할 주소(add)라 비밀값 규칙까지 본다. false는 이미 저장된 주소 읽기(load · probe)와 리다이렉트 따라가기로
   구문, 방식, 기본 포트, 사설 주소만 본다. 규칙이 늘었다고 예전 주소를 읽지 못하면 사용자가 지울 수도 없다 */
function checkUrl(value, { forStorage = true } = {}) {
  if (typeof value !== 'string' || !value || value.length > (forStorage ? LIMITS.urlLength : 2048)) throw problem('VALUE');
  if (forStorage && hasSecret(value)) throw problem('SECRET_IN_URL');
  // 포트는 그 방식의 기본 포트(빈 포트)만 받는다. 다른 포트는 내부 서비스로 가는 길이라 형식 오류가 아니라 차단이다
  // (validatePageUrl은 http에 443처럼 다른 방식의 기본 포트도 받는다)
  let parsed = null;
  try { parsed = new URL(value); } catch { parsed = null; }
  if (parsed && /^https?:$/.test(parsed.protocol) && parsed.port !== '') throw problem('BLOCKED');
  let url;
  try { url = validatePageUrl(value); } catch (e) { throw problem(e.status === 'blocked' ? 'BLOCKED' : 'VALUE'); }
  // 저장할 주소는 #뒤 조각(#token=…)까지 본 뒤 지운다(검사는 아래 사설 주소 검사 다음에 한다)
  const whole = forStorage ? new URL(url.href) : null;
  url.hash = '';
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  // validatePageUrl이 이미 막지만, 내부 IP 리터럴은 여기서 한 번 더 막는다
  if (net.isIP(host) && !publicAddress(host)) throw problem('BLOCKED');
  if (!net.isIP(host) && (host === 'localhost' || host.endsWith('.localhost') || !host.includes('.'))) throw problem('BLOCKED');
  if (forStorage) {
    if (hasUrlSecret(whole, value)) throw problem('SECRET_IN_URL');
    if (url.href.length > LIMITS.urlLength) throw problem('VALUE');
  }
  return url;
}
/* 경로 매개변수 한 구간(;a=1;b=2)을 [이름, 값] 쌍으로 나눈다. ;로만 자르고 &로는 자르지 않는다
   (디코딩한 경로의 Lock%26Key → Lock&Key가 별도 매개변수로 잘리지 않게, 8차 재검수 GA1) */
function parseMatrixParams(segment) {
  const pairs = [];
  for (const part of String(segment).slice(1).split(';')) {
    const idx = part.indexOf('=');
    const [name, val] = idx < 0 ? [part, ''] : [part.slice(0, idx), part.slice(idx + 1)];
    if (name === '' && val === '') continue;
    pairs.push([name, val]);
  }
  return pairs;
}
/* 파싱한 주소 하나에 비밀값이 들었는지 본다(자격 증명 · 비밀값 꼴 · 쿼리 · 매트릭스 · #조각 · 중첩 주소). checkUrl(저장용)과 이름 칸 검사가 같이 쓴다 */
function hasUrlSecret(url, rawText, depth = 0) {
  if (url.username || url.password) return true;
  // 퍼센트 인코딩(%2D · %5F · %3D 등)으로 감춘 비밀값도 풀어서 본다
  const texts = [rawText, url.href, url.pathname, url.search, url.hash];
  for (const t of [...texts]) texts.push(safeDecode(t));
  for (const [name, val] of url.searchParams) texts.push(name, val, safeDecode(name), safeDecode(val));
  // 매트릭스 조각(;x=1)을 뺀 경로로도 인증 경로를 본다(/signin-oidc;x=1?code=a 우회 방지)
  const paths = [url.pathname, safeDecode(url.pathname)];
  for (const p of paths) for (const [fields] of p.matchAll(/;[^/]+/g)) for (const [name, val] of parseMatrixParams(fields)) texts.push(name, val, safeDecode(name), safeDecode(val));
  if (texts.some(t => hasSecret(t))) return true;
  const onAuthPath = paths.some(p => OAUTH_PATH.test(p) || OAUTH_PATH.test(p.replace(/;[^/]*/g, '')));
  const leaks = (params, auth = onAuthPath) => { try { checkParams(params, auth); return false; } catch (e) { if (e?.code === 'SECRET_IN_URL') return true; throw e; } };
  if (leaks(url.searchParams)) return true;
  // 경로 매개변수(/shop;jsessionid=… · /shop%3Btoken=…)도 쿼리와 같은 규칙으로 본다(7차 재검수 GA5)
  for (const p of paths) for (const [fields] of p.matchAll(/;[^/]+/g)) if (leaks(parseMatrixParams(fields))) return true;
  // 쿼리 값 안에 중첩된 주소(?next=https://…/signin-oidc?code=…)도 같은 규칙으로 본다
  if (depth < 3) {
    for (const [, val] of url.searchParams) {
      for (const cand of [val, safeDecode(val)]) {
        if (!cand || !/[?#@;]/.test(cand) || !/^(?:https?:\/\/|\/)/i.test(cand)) continue;
        let nested = null;
        try { nested = new URL(cand, 'https://example.invalid'); } catch { nested = null; }
        if (nested && hasUrlSecret(nested, cand, depth + 1)) return true;
      }
    }
  }
  // #뒤 조각의 쿼리(#token=abc · #/signin-oidc?code=…)도 같은 규칙으로 본다. 원문 q만 URLSearchParams에 넘겨 Lock%26Key(&) 오탐을 막는다
  if (url.hash) {
    const frag = url.hash.slice(1);
    const qIdx = frag.indexOf('?');
    const hashPath = qIdx >= 0 ? frag.slice(0, qIdx) : '';
    const hashAuth = onAuthPath || (hashPath ? [hashPath, safeDecode(hashPath)].some(p => OAUTH_PATH.test(p) || OAUTH_PATH.test(p.replace(/;[^/]*/g, ''))) : false);
    const q = qIdx >= 0 ? frag.slice(qIdx + 1) : frag.includes('=') ? frag : '';
    if (q && leaks(new URLSearchParams(q), hashAuth)) return true;
  }
  return false;
}
/* 이름 칸 검사. 이름 속 주소는 주소 칸과 같은 규칙(hasUrlSecret)으로 보고, 공개 주소(할인 ?code=&state= 등)는 빼고
   남은 평문만 privateText로 본다(8차 재검수 GA2). 깨져서 파싱 못한 주소는 남겨 privateText가 보게 한다 */
const LABEL_URL = /https?:\/\/[^\s"'<>“”‘’]+|(?<=^|[\s([{"'“‘])\/[^\s"'<>“”‘’]*[?;#][^\s"'<>“”‘’]+/gi;
function labelHasSecret(label) {
  const text = String(label ?? '');
  if (hasSecret(text) || hasSecret(safeDecode(text))) return true;
  let rest = text;
  for (const [tok] of text.matchAll(LABEL_URL)) {
    let u;
    try { u = new URL(tok, 'https://example.invalid'); } catch { continue; }
    if (hasUrlSecret(u, tok)) return true;
    rest = rest.replace(tok, ' ');
  }
  return privateText(rest);
}
// 쿼리 · 경로 매개변수 묶음 하나를 비밀값 이름 규칙으로 본다
function checkParams(params, onAuthPath) {
  for (const [name, val] of params) {
    const key = safeDecode(name).toLowerCase();
    if (hasSecret(name) || hasSecret(val) || hasSecret(key) || hasSecret(safeDecode(val))) throw problem('SECRET_IN_URL');
    if (secretName(key)) throw problem('SECRET_IN_URL');
    if (sessionName(key) && tokenLike(safeDecode(val))) throw problem('SECRET_IN_URL');
    if (onAuthPath && OAUTH_PARAMS.has(key)) throw problem('SECRET_IN_URL');
  }
}
/* 사람이 읽는 주소. 한글 도메인은 xn--가 아니라, 한글 경로는 %ED가 아니라 적으신 글자로 보인다. 글자가 아닌 것은 원래 꼴로 둔다 */
const hostOf = url => domainToUnicode(url.hostname) || url.hostname;
const readable = url => url.href.replace(url.hostname, hostOf(url)).replace(/(?:%[0-9a-f]{2})+/gi, seq => {
  try { return [...decodeURIComponent(seq)].map(c => (/[\p{L}\p{M}\p{N}]/u.test(c) ? c : encodeURIComponent(c))).join(''); } catch { return seq; }
});
/* 이름을 적지 않으셨거나 옛 판이 도메인을 그대로 넣어 둔 것이면 사람이 읽는 도메인이 이름이다 */
function cleanLabel(value, url, { forStorage = true } = {}) {
  if (value === undefined || value === null || value === '' || value === url.hostname) return hostOf(url).slice(0, LIMITS.label);
  if (typeof value !== 'string' || [...value].length > LIMITS.label || CONTROL.test(value) || (forStorage && hasSecret(value))) throw problem('VALUE');
  const text = value.trim();
  return text || hostOf(url).slice(0, LIMITS.label);
}

/* 받은 쿠키를 브라우저처럼 챙긴다(RFC 6265). 준 곳에만, Domain을 적었으면 그 도메인 안에서만, 적힌 경로에만, 기간 안에만 돌려주고, 보안 연결에서만 쓰라고 한 것(Secure)은 http에 싣지 않는다 */
const under = (path, at) => at === path || at.startsWith(path.endsWith('/') ? path : path + '/');
const inside = (host, domain) => host === domain || (host.endsWith('.' + domain) && !net.isIP(host));
const cookiesFor = (jar, url, at) => [...jar.values()].filter(c => (c.wide ? inside(url.hostname, c.host) : url.hostname === c.host) && under(c.path, url.pathname) && (!c.safe || url.protocol === 'https:') && !(c.until <= at)).map(c => (c.name ? `${c.name}=${c.value}` : c.value)).join('; ');
const dated = text => /jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec/i.test(text) && /\d:\d/.test(text); // 0이나 -1은 날이 아니라 「기간 없이」라는 뜻으로 쓴 것이다
function keepCookies(jar, url, lines, at) {
  for (const line of lines) {
    const [pair, ...rest] = line.split(';'), eq = pair.indexOf('='), name = pair.slice(0, Math.max(eq, 0)).trim(), value = pair.slice(eq + 1).trim(), says = {};
    for (const part of rest) { const [key, ...text] = part.split('='); says[key.trim().toLowerCase()] = text.join('=').trim(); } // 같은 칸이 둘이면 뒤의 것
    const domain = (says.domain ?? '').replace(/^\./, '').toLowerCase();
    if ((!name && !value) || /[^\t\x20-\x7e\x80-\xff]/.test(pair) || (domain && (!domain.includes('.') || !inside(url.hostname, domain)))) continue; // 남의 도메인에 심으려는 것은 브라우저도 버린다
    const host = domain || url.hostname, path = says.path?.startsWith('/') ? says.path : url.pathname.replace(/\/[^/]*$/, '') || '/', key = [name, host, !!domain, path].join(' ');
    const until = /^-?\d+$/.test(says['max-age']) ? at + Number(says['max-age']) * 1000 : dated(says.expires) ? Date.parse(says.expires) : NaN;
    if (until <= at) jar.delete(key); // 지우라는 뜻이다
    else if (jar.size < 60 || jar.has(key)) jar.set(key, { name, value, host, wide: !!domain, path, until, safe: 'secure' in says });
  }
}
/* 옮겨 가라는 주소에 한글을 그대로 적는 곳이 있다. 노드는 한 바이트를 한 글자로 읽어 두므로, 브라우저처럼 UTF-8이면 그 글로 되돌리고 아니면(EUC-KR) 바이트마다 %를 붙인다 */
function readTarget(raw) {
  if (typeof raw !== 'string' || !/[\x80-\xff]/.test(raw)) return raw;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(raw, 'latin1')); } catch { return raw.replace(/[\x80-\xff]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase()); }
}
/* 이 PC가 따로 믿는 뿌리 인증서까지 넣은 한 벌. 처음 필요할 때 한 번 만들어 이어 쓴다. 중간 인증서는 넣지 않는다. 이 PC에만 우연히 있는 것으로 이어지면 손님께 뜨는 경고를 못 본다 */
let own;
function pcRoots() {
  const rooted = pem => { try { const c = new X509Certificate(pem); return c.subject === c.issuer; } catch { return false; } };
  if (own === undefined) try { own = tls.createSecureContext({ ca: [...tls.getCACertificates('default'), ...tls.getCACertificates('system').filter(rooted)] }); } catch { own = null; }
  return own;
}
/* 접속 하나. 머리만 받고 바로 끊는다. NODE_TLS_REJECT_UNAUTHORIZED=0이 걸린 PC에서도 인증서 검증을 끄지 않는다. lookup, requestImpl, trust, now, limits는 시험이 바꿔 끼운다 */
function createChecker({ lookup = (host, options) => dns.lookup(host, options), requestImpl = null, trust = pcRoots, now = Date.now, limits = {} } = {}) {
  const lim = { ...LIMITS, ...limits }, pinned = publicLookup(lookup); // 검증한 공개 IP로만 소켓을 잇는다. 사설이나 예약 주소가 하나라도 섞이면 막는다
  const once = (url, cookie, signal, roots) => new Promise((resolve, reject) => {
    const safe = url.protocol === 'https:', send = requestImpl || (safe ? https.request : http.request);
    const got = res => {
      const cert = (safe && res.socket?.getPeerCertificate?.()) || {}, end = Date.parse(cert.valid_to), from = Date.parse(cert.valid_from), h = res.headers ?? {};
      resolve({ http: res.statusCode || 0, to: readTarget(h.location), end, life: Number.isNaN(from) ? Infinity : end - from, cookies: [h['set-cookie'] ?? []].flat(), asks: /challenge|captcha/i.test(`${h['cf-mitigated']} ${h['x-amzn-waf-action']}`) }); // asks: 사람인지 묻는 화면(Cloudflare, AWS)
      res.destroy();
    };
    const req = send(url, { method: 'GET', agent: false, lookup: pinned, signal, insecureHTTPParser: true, maxHeaderSize: lim.headBytes, autoSelectFamilyAttemptTimeout: lim.addressMs, ...(safe ? { rejectUnauthorized: true, ...(roots ? { secureContext: roots } : {}) } : {}), headers: { 'User-Agent': UA, Accept: 'text/html,*/*', ...(cookie ? { Cookie: cookie } : {}) } }, got);
    req.on('upgrade', (res, socket) => { got(res); socket.destroy(); }); // 말을 바꾸자는 답(101)은 여느 답의 자리로 오지 않는다
    req.on('error', reject); req.on('close', () => reject(problem('CLOSED'))); req.end(); // 답도 오류도 없이 닫혀도 여기서 끝난다
  });
  const ask = (url, cookie, signal) => once(url, cookie, signal).catch(error => { const roots = ROOTLESS.has(error?.code) && trust(); if (!roots) throw error; return once(url, cookie, signal, roots); });
  function errorResult(err) {
    const code = err?.code || '';
    if (['BLOCKED', 'VALUE'].includes(code) || err?.status === 'blocked') return ['guarded', 'BLOCKED'];
    if (code === 'ENOTFOUND' || err?.status === 'error') return ['error', 'DNS'];
    if (code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE') return ['warn', 'SSL_CHAIN']; // 중간 인증서를 빠뜨린 곳. 브라우저는 대개 스스로 찾아 연다
    if (TLS_REASON[code]) return ['error', TLS_REASON[code]];
    if (/^(?:ERR_SSL_|ERR_TLS_|CERT_|UNABLE_TO_|ERR_OSSL_|EPROTO$)/.test(code)) return ['error', 'SSL_ERROR'];
    if (code === 'ECONNREFUSED') return ['error', 'REFUSED'];
    if (code === 'HPE_INVALID_CONSTANT') return ['error', 'HTTP_STATUS']; // 웹 서버의 말이 아니다. 브라우저에도 화면이 뜨지 않는다
    if (/^HPE_/.test(code)) return ['guarded', 'ODD']; // 답은 왔는데 노드가 읽지 못하는 꼴이다. 브라우저는 읽는다
    return ['unknown', 'NETWORK'];
  }
  async function look(address, signal) {
    const over = AbortSignal.any([signal, AbortSignal.timeout(lim.urlMs)]), jar = new Map();
    let first = null, seen = null; // first 지나온 인증서 가운데 가장 먼저 끝나는 것 {end 끝나는 때, life 온 기간}, seen 마지막으로 받은 응답 번호
    const done = (status, reason = null) => ({ status, reason, http: seen, certUntil: first && dayOf(first.end) });
    try {
      let url = checkUrl(address, { forStorage: false });
      for (let hop = 0; ; hop++) {
        const res = await ask(url, cookiesFor(jar, url, now()), over);
        seen = res.http;
        if (res.end < (first?.end ?? Infinity)) first = { end: res.end, life: res.life };
        if (REDIRECT.has(res.http) && res.to && URL.canParse(res.to, url)) {
          if (hop >= lim.redirects) return done('error', 'TOO_MANY_REDIRECTS');
          keepCookies(jar, url, res.cookies, now());
          url = checkUrl(new URL(res.to, url).href, { forStorage: false }); // 옮겨 간 주소도 같은 검사(공개 주소, 기본 포트)를 지나야 따라간다
          continue;
        }
        const left = first ? first.end - now() : Infinity, within = (days, part) => left < Math.min((days + 1) * DAY, first?.life / part), shut = res.asks || shutBy(res.http); // 45일이나 엿새짜리는 끝나기 얼마 전에야 저절로 바뀐다. 온 기간의 끝자락에 들어서도 그대로일 때 말한다
        if (left <= 0) return done('error', 'SSL_EXPIRED');
        if (!shut && !(res.http >= 200 && res.http < 300)) return done('error', 'HTTP_STATUS'); // 어디로 가라는지 없는 옮김도 손님께는 빈 화면이다
        if (within(lim.warnDays, 5)) return { ...done('warn', within(lim.lastDays, 15) ? 'SSL_ENDING' : 'SSL_EXPIRING'), ...(shut ? { shut } : {}) };
        return shut ? done('guarded', 'SHUT') : done('ok');
      }
    } catch (e) {
      seen = null; first = null; // 옮겨 간 곳에서 막혔다. 앞 자리의 응답 번호와 인증서 날짜를 이곳의 것처럼 말하지 않는다
      return over.aborted ? done('unknown', 'TIMEOUT') : done(...errorResult(e));
    }
  }
  /* 주소 하나 → {status: ok | warn | guarded | error | unknown, reason, http, certUntil, shut 인증서를 먼저 알리느라 가려진, 막아 둔 곳}. 던지지 않는다. 껐다 켜는 중일 수 있는 고장(이름 풀이, 거절, 5xx)은 잠깐 뒤 한 번 더 보고 정한다 */
  return async function check(address, signal) {
    const v = await look(address, signal);
    if (v.status !== 'error' || !(['DNS', 'REFUSED'].includes(v.reason) || v.http >= 500)) return v;
    await pause(lim.againMs, null, { signal }).catch(() => {});
    return look(address, signal);
  };
}

module.exports = { createChecker, checkUrl, cleanLabel, labelHasSecret, hostOf, readable, LIMITS, SAFE_ID };
