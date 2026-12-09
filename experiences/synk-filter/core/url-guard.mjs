// SYNK Filter 링크 안전 1차 판정 (WaveC v0.6 2.1절 guardUrl 1~4번, 순수 동기)
// - 1: 스킴(https만, 1단계 웹 http는 https로 한 번 올림)
// - 2: 자격 증명, 443 밖 포트, 8 · 10 · 16진 IP 표기, 전역 유니캐스트가 아닌 IP 리터럴
// - 3: 퍼센트 부호를 푼 URL의 개인정보 · 토큰 · 비공개 공유 경로 · 한 번 쓰는 동작 주소
// - 4: 유사 도메인 · 퓨니코드 · 단축 주소 · .zip/.mov → caution
// - blocked 9종 모두 비밀값 · 쿼리 · 경로를 지운 displayUrl만 남긴다.
// 서버 페처가 매 홉 같은 함수를 다시 돌린다. DOM · Node 의존 없음.

export const TRACKING_PARAMS = Object.freeze(['fbclid', 'gclid', 'igshid', 'si', 'mc_cid', 'mc_eid', 'ref_src', 'spm']);
const isTracking = (name) => /^utm_/i.test(name) || TRACKING_PARAMS.includes(name.toLowerCase());

export const HOSTLESS_SCHEMES = Object.freeze(['javascript', 'data', 'file', 'blob', 'about', 'intent']);
export const BLOCKED_SCHEMES = Object.freeze(['javascript', 'data', 'file', 'blob', 'ftp', 'chrome', 'intent', 'about']);
const MASK_PATH = '[보안상 가려진 경로]';
const MASK_ADDR = '[보안상 가려진 주소]';
const MASK_HOST = '[보안상 가려진 호스트]';

// ── IP 판정 (라디오 제작기 isGlobalUnicastIp와 같은 대역표, Node net 없이) ──
const V4_STRICT = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const V4_BLOCK = [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4], ['255.255.255.255', 32]];
const v4int = (ip) => ip.split('.').reduce((n, o) => n * 256 + Number(o), 0);
const inV4 = (ip, [base, bits]) => bits === 0 || Math.floor(v4int(ip) / 2 ** (32 - bits)) === Math.floor(v4int(base) / 2 ** (32 - bits));

export function isIPv4(s) { return V4_STRICT.test(String(s)); }

export function parseIPv6(ip) {
  let s = String(ip).replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  let tail = [];
  const v4 = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (v4) {
    if (!V4_STRICT.test(v4[2])) return null;
    const n = v4int(v4[2]);
    tail = [Math.floor(n / 65536) & 0xFFFF, n & 0xFFFF];
    s = v4[1].endsWith('::') ? v4[1] : v4[1].slice(0, -1);
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const part = (x) => (x ? x.split(':') : []);
  const head = part(halves[0]), back = halves.length === 2 ? part(halves[1]) : [];
  const fill = 8 - tail.length - head.length - back.length;
  if (halves.length === 2 && fill < 1) return null;
  const groups = halves.length === 2 ? [...head, ...Array(fill).fill('0'), ...back] : head;
  const all = [...groups.map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN)), ...tail];
  if (all.length !== 8 || all.some((g) => Number.isNaN(g))) return null;
  return all.reduce((n, g) => (n << 16n) | BigInt(g), 0n);
}
const V6_BLOCK = [['::', 128], ['::1', 128], ['::ffff:0:0', 96], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64], ['2001::', 32], ['2001:db8::', 32], ['2002::', 16],
  ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['3fff::', 20], ['::', 96]];
const inV6 = (n, [base, bits]) => (n >> BigInt(128 - bits)) === (parseIPv6(base) >> BigInt(128 - bits));

/** IANA 전역 유니캐스트만 참(사설, 루프백, 링크로컬, 100.64/10, 0/8, ULA, IPv4 내장 IPv6, 문서용, 멀티캐스트는 거짓). */
export function isGlobalUnicastIp(ip) {
  const s = String(ip || '').trim().replace(/^\[|\]$/g, '');
  if (isIPv4(s)) return !V4_BLOCK.some((r) => inV4(s, r));
  if (s.includes(':')) {
    const n = parseIPv6(s);
    if (n === null) return false;
    if ((n >> 125n) !== 1n) return false;
    return !V6_BLOCK.some((r) => inV6(n, r));
  }
  return false;
}

// ── 마스킹 ──
const schemeOf = (raw) => (/^\s*([a-z][a-z0-9+.-]*):/i.exec(String(raw)) || [])[1]?.toLowerCase() || '';
function rawHostOf(raw) {
  const m = /^\s*[a-z][a-z0-9+.-]*:\/\/([^/?#\\]*)/i.exec(String(raw));
  if (!m) return '';
  let auth = m[1];
  if (auth.includes('@')) auth = auth.slice(auth.lastIndexOf('@') + 1);
  if (auth.startsWith('[')) return auth.slice(0, auth.indexOf(']') + 1).toLowerCase();
  return auth.split(':')[0].toLowerCase();
}
/** 막은 주소를 비밀값 없이 보이는 꼴로 바꾼다. 호스트가 있으면 https://<호스트>/[보안상 가려진 경로], 없으면 <스킴>://[보안상 가려진 주소]. */
export function maskBlockedUrl(raw) {
  const scheme = schemeOf(raw) || 'https';
  const rawHost = HOSTLESS_SCHEMES.includes(scheme) ? '' : rawHostOf(raw);
  const host = rawHost === MASK_HOST || hostHasPii(rawHost) ? MASK_HOST : rawHost.replace(/[^a-z0-9.\-[\]:]/gi, '');
  if (!host) return `${scheme.replace(/[^a-z0-9+.-]/g, '')}://${MASK_ADDR}`;
  return `https://${host}/${MASK_PATH}`;
}

// ── 판정 도우미 ──
/* r1 B1: 통째 풀기가 실패하면(「/50%/user%40gmail.com」의 외톨이 %) 올바른 %XX와 올바른 UTF-8 여러 바이트 묶음만 골라 푼다. 최대 3번 */
function partialDecode(s) {
  return s.replace(/(?:%[0-9a-f]{2})+/gi, (run) => {
    try { return decodeURIComponent(run); } catch { /* 깨진 UTF-8이 섞인 묶음은 아래에서 앞에서부터 푼다 */ }
    const bytes = run.match(/%[0-9a-f]{2}/gi);
    let out = '';
    for (let i = 0; i < bytes.length;) {
      let done = false;
      for (let n = Math.min(4, bytes.length - i); n >= 1; n -= 1) {
        try { out += decodeURIComponent(bytes.slice(i, i + n).join('')); i += n; done = true; break; } catch { /* 더 짧게 */ }
      }
      if (!done) { out += bytes[i]; i += 1; }
    }
    return out;
  });
}
const safeDecode = (s) => {
  let out = String(s);
  for (let i = 0; i < 3; i += 1) {
    const src = out.replace(/\+/g, ' ');
    let d;
    try { d = decodeURIComponent(src); } catch { d = partialDecode(src); }
    if (d === out) break;
    out = d;
  }
  return out;
};

export function shannon(s) {
  const str = String(s);
  if (!str.length) return 0;
  const freq = new Map();
  for (const ch of str) freq.set(ch, (freq.get(ch) || 0) + 1);
  let h = 0;
  for (const c of freq.values()) { const p = c / str.length; h -= p * Math.log2(p); }
  return h;
}

const RE_EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;
const RE_RRN = /(?<!\d)\d{6}-[1-8]\d{6}(?!\d)/;
// r1 GB12: 하이픈 없는 휴대폰(01012345678)과 유선(02-123-4567 · 0311234567)도 잡는다
const RE_PHONE = /(?<!\d)(?:01[016789]-?\d{3,4}-?\d{4}|0(?:2|[3-6]\d)-?\d{3,4}-?\d{4})(?!\d)/;
const RE_BIZ = /(?<!\d)(\d{3})-(\d{2})-(\d{5})(?!\d)/g;
function validBizNo(d) {
  if (!/^\d{10}$/.test(d)) return false;
  const w = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  let sum = 0;
  for (let i = 0; i < 9; i += 1) sum += Number(d[i]) * w[i];
  sum += Math.floor((Number(d[8]) * 5) / 10);
  return (10 - (sum % 10)) % 10 === Number(d[9]);
}
const RE_RRN_BARE = /(?<!\d)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[1-8]\d{6}(?!\d)/;
/** 호스트(하위 도메인 포함)에 전화번호 · 신원 번호 · 사업자번호가 들었는가. 퍼센트 부호 · 전각 숫자를 풀고, 점으로 나눈 꼴도 본다. */
function hostHasPii(host) {
  const h = safeDecode(host).normalize('NFKC').replace(/[。．｡]/g, '.');
  if (isIPv4(h) || h.startsWith('[')) return false;
  return [h, h.replace(/[._]+/g, '-')].some((s) => RE_RRN.test(s) || RE_RRN_BARE.test(s) || RE_PHONE.test(s) || [...s.matchAll(RE_BIZ)].some((m) => validBizNo(m[1] + m[2] + m[3])));
}
const PII_QUERY_KEYS = new Set(['email', 'e-mail', 'mail', 'phone', 'tel', 'mobile', 'rrn', 'account']);
const TOKEN_WORDS = new Set(['token', 'key', 'secret', 'sig', 'signature', 'auth', 'session', 'sessionid', 'pass', 'password', 'passwd', 'otp', 'apikey', 'rlkey', 'jwt', 'credential', 'credentials']);
const QUERY_VALUE_ALLOW = new Set(['v', 'list', 'index', 't', 'pp', 'q', 'query', 'search', 'oid', 'aid', 'sid', 'sid1', 'sid2', 'idxno', 'no', 'id', 'page', 'p', 'cat', 'category', 'section', 'tag', 'lang', 'hl', 'feature', 'ab_channel', 'start', 'mode', 'action', 'op', 'cmd']);
/* 경로와 질의가 함께 쓰는 단 하나의 동작 낱말 목록: 토큰 길이와 무관하게 막는다 */
const ACTION_WORDS = new Set(['unsubscribe', 'confirm', 'confirmation', 'confirm-email', 'verify', 'verification', 'verify-email', 'validate', 'login', 'reset', 'reset-password', 'password-reset', 'approve', 'invite', 'invitation', 'cancel', 'revoke',
  'activate', 'activation', 'deactivate', 'logout', 'signout', 'sign-out', 'delete', 'remove', 'accept', 'decline', 'reject', 'claim', 'redeem', 'optout', 'opt-out']);
const ACTION_QUERY_NAMES = new Set(['action', 'mode', 'op', 'cmd', 'do', 'task']);
const MAGIC = ['magic-link', 'magic_link', 'magiclogin'];
/* r1 GB13: 바로 뒤 세그먼트가 토큰이면 한 번 쓰는 동작 주소다. UUID · 슬러그 예외보다 먼저 본다(「/verify/<UUID>」 「/reset/ab12-cd34-ef56」).
   login 뒤 슬러그(「/login/how-to-fix-2024」)는 읽는 글이라 여기서는 빼고, magic은 토큰이 뒤따를 때만 동작이다 */
const oneShotPath = (seg) => seg === 'magic' || (seg !== 'login' && ACTION_WORDS.has(seg));
const looksToken = (seg) => /^[A-Za-z0-9_\-.=~]{8,}$/.test(seg) && (/\d/.test(seg) || seg.length >= 20);
const nameParts = (name) => String(name).replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().split(/[_\-.[\]]+/).filter(Boolean);

/** 마지막 세그먼트가 하이픈 낱말 3개 이상인 복합 기사 슬러그인가 */
const isCompositeSlug = (seg) => String(seg).split('-').filter((w) => /^[a-z0-9가-힣]+$/i.test(w)).length >= 3 && !/[_]/.test(seg);

function urlPiiOrToken(u) {
  if (hostHasPii(u.hostname)) return true;
  const path = safeDecode(u.pathname);
  const params = [...u.searchParams.entries()].map(([k, v]) => [safeDecode(k), safeDecode(v)]);
  const flat = [path, ...params.map(([k, v]) => `${k}=${v}`)].join(' ');
  if (RE_EMAIL.test(flat) || RE_RRN.test(flat) || RE_PHONE.test(flat)) return true;
  for (const m of flat.matchAll(RE_BIZ)) if (validBizNo(m[1] + m[2] + m[3])) return true;
  const names = new Set(params.map(([k]) => k.toLowerCase()));
  for (const [k, v] of params) {
    const key = k.toLowerCase();
    if (PII_QUERY_KEYS.has(key) && v.trim()) return true;
    if (TOKEN_WORDS.has(key) || nameParts(k).some((p) => TOKEN_WORDS.has(p))) return true;
    if (key === 'code') {
      if (names.has('state') || names.has('oauth') || names.has('callback') || names.has('redirect_uri')) return true;
      if (v.length >= 24 && shannon(v) >= 3.8) return true;
      continue;
    }
    if (!QUERY_VALUE_ALLOW.has(key) && !/^\d+$/.test(v) && v.length > 20 && shannon(v) >= 3.8) return true;
  }
  const segs = path.split('/').filter(Boolean);
  for (let i = 0; i < segs.length - 1; i += 1) {
    const s = segs[i].toLowerCase(), next = segs[i + 1];
    if (['commit', 'tree', 'blob'].includes(s) && /^[0-9a-f]{40}$/i.test(next)) { i += 1; continue; }
    if (s === 'd' && next.length >= 28 && /^[A-Za-z0-9_-]+$/.test(next)) return true;
    if ((s === 's' || s === 'share') && next.length >= 20 && /^[A-Za-z0-9_-]+$/.test(next)) return true;
    if (s === 'reset' && next.length >= 8 && !isCompositeSlug(next)) return true;
  }
  return false;
}

function oneShotAction(u) {
  const rawSegs = u.pathname.split('/').filter(Boolean).map((s) => safeDecode(s).toLowerCase());
  const params = [...u.searchParams.entries()].map(([k, v]) => [safeDecode(k).toLowerCase(), safeDecode(v).toLowerCase()]);
  const last = rawSegs[rawSegs.length - 1] || '';
  const lastBare = last.replace(/\.(php|html?|aspx?|jsp|do)$/, '');
  const slugException = isCompositeSlug(lastBare);
  for (let i = 0; i < rawSegs.length - 1; i += 1) {
    if (oneShotPath(rawSegs[i].replace(/\.(php|html?|aspx?|jsp|do)$/, '')) && looksToken(rawSegs[i + 1])) return true;
  }
  // ① 원형 magic-link · magic_link · magiclogin (세그먼트 그대로 또는 슬러그가 아닌 세그먼트 안, 쿼리 이름)
  for (const seg of rawSegs) {
    const bare = seg.replace(/\.(php|html?|aspx?|jsp|do)$/, '');
    if (MAGIC.includes(bare)) return true;
    if (MAGIC.some((m) => bare.includes(m)) && !(seg === last && slugException)) return true;
  }
  for (const [k] of params) if (MAGIC.some((m) => k.includes(m))) return true;
  // ③ 쿼리 이름/값 일치
  for (const [k, v] of params) {
    if (ACTION_QUERY_NAMES.has(k) && ACTION_WORDS.has(v)) return true; // 값 전체가 같을 때만(「mode=login-history」는 읽는 화면)
    if (ACTION_WORDS.has(k)) return true;
  }
  // ② 마지막 세그먼트 단독 일치(상위 경로 무관) 및 직전 세그먼트 동작 경로
  if (slugException) return false;
  if (ACTION_WORDS.has(lastBare)) return true;
  // 두 낱말 동작 세그먼트(confirm-email, verify-account, reset-password, unsubscribe-all)
  const lastWords = lastBare.split('-');
  if (lastWords.length === 2 && lastWords[1] && ACTION_WORDS.has(lastWords[0])) return true;
  const prev = rawSegs[rawSegs.length - 2] || '';
  if (ACTION_WORDS.has(prev)) return true;
  return false;
}

// ── 유사 도메인 (caution) ──
export const LOOKALIKE_TARGETS = Object.freeze(['kbstar.com', 'shinhan.com', 'wooribank.com', 'hanabank.com', 'nonghyup.com', 'ibk.co.kr', 'kakaobank.com', 'tossbank.com', 'kbanknow.com', 'citibank.co.kr',
  'samsungcard.com', 'hyundaicard.com', 'lottecard.co.kr', 'bccard.com', 'shinhancard.com', 'cjlogistics.com', 'epost.go.kr', 'hanjin.co.kr', 'lotteglogis.com', 'gov.kr',
  'hometax.go.kr', 'nts.go.kr', 'police.go.kr', 'naver.com', 'daum.net', 'kakao.com', 'google.com', 'youtube.com', 'apple.com', 'coupang.com']);
export const SHORTENERS = Object.freeze(['bit.ly', 'bitly.com', 't.co', 'tinyurl.com', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly', 'rebrand.ly', 'cutt.ly', 'han.gl', 'me2.do', 'vo.la', 'url.kr', 'naver.me', 't.ly', 'shorturl.at', 'rb.gy', 'lnkd.in', 'tiny.cc']);
const MULTI_SUFFIX = ['co.kr', 'or.kr', 'go.kr', 'ac.kr', 'ne.kr', 're.kr', 'pe.kr', 'ms.kr', 'hs.kr', 'co.jp', 'or.jp', 'ne.jp', 'ac.jp', 'co.uk', 'org.uk', 'ac.uk', 'com.au', 'net.au', 'com.cn', 'com.tw', 'com.hk', 'com.sg', 'com.br'];

/* r1 GB21: 여러 사람이 하위 도메인을 나눠 쓰는 호스팅. 사이트 단위는 세 마디(「kim.github.io」 「a.tistory.com」) */
export const MULTI_TENANT_SUFFIX = Object.freeze(['github.io', 'gitlab.io', 'pages.dev', 'workers.dev', 'vercel.app', 'netlify.app', 'web.app', 'firebaseapp.com', 'herokuapp.com', 'onrender.com',
  'fly.dev', 'glitch.me', 'repl.co', 'blogspot.com', 'wordpress.com', 'tistory.com', 'substack.com', 'medium.com', 'notion.site', 'wixsite.com', 'weebly.com', 'carrd.co', 'azurewebsites.net',
  'cloudfront.net', 'appspot.com', 'neocities.org', 'bitbucket.io', 'surge.sh', 'framer.website', 'webflow.io']);

/** 등록 도메인(eTLD+1). 닫힌 두 마디 접미사 목록을 쓰고, 여러 사람이 나눠 쓰는 호스팅은 세 마디를 사이트 단위로 본다. */
export function registrableDomain(host) {
  const h = String(host || '').toLowerCase().replace(/\.+$/, '');
  if (!h || isIPv4(h) || h.includes(':')) return h;
  const parts = h.split('.');
  if (parts.length <= 2) return h;
  const last2 = parts.slice(-2).join('.');
  // 두 글자 국가 TLD 앞의 일반 낱말(co.nz · com.au · gov.uk …)은 공개 접미사로 보고 세 마디를 등록 도메인으로 친다
  if (/^(?:co|com|org|net|gov|edu|ac|go|or|ne)\.[a-z]{2}$/.test(last2) || MULTI_SUFFIX.includes(last2) || MULTI_TENANT_SUFFIX.includes(last2)) return parts.slice(-3).join('.');
  return last2;
}

function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) for (let j = 1; j <= b.length; j += 1) {
    dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return dp[a.length][b.length];
}
const labelOf = (domain) => domain.split('.')[0];
/* 보호 상표의 다른 공식 주소(GB22 예외) */
const OFFICIAL_ALIASES = Object.freeze(['google.co.kr', 'naver.net', 'daum.co.kr', 'kakaocorp.com', 'youtube.co.kr', 'apple.co.kr', 'coupang.net']);

function lookalike(host, rawHost) {
  const h = host.toLowerCase();
  if (/[^\x00-\x7f]/.test(rawHost)) return true;
  if (h.split('.').some((l) => l.startsWith('xn--'))) return true;
  if (/\.(zip|mov)$/.test(h)) return true;
  const reg = registrableDomain(h);
  if (SHORTENERS.includes(reg) || SHORTENERS.includes(h)) return true;
  if (LOOKALIKE_TARGETS.some((t) => h === t || h.endsWith(`.${t}`))) return false;
  const label = labelOf(reg);
  const swapped = label.replace(/0/g, 'o').replace(/1/g, 'l');
  for (const t of LOOKALIKE_TARGETS) {
    const tl = labelOf(t);
    if (tl.length < 4) continue;
    if (swapped === tl && label !== tl) return true;
    // r1 GB22: 공식 주소가 아닌데 이름 마디가 보호 상표와 똑같으면(「kbstar.net」 「naver.github.io」) 건너뛰지 않고 주의
    if (label === tl) return !OFFICIAL_ALIASES.some((a) => h === a || h.endsWith(`.${a}`));
    const d = editDistance(label, tl);
    if (d >= 1 && d <= (tl.length >= 6 ? 2 : 1)) return true;
  }
  return false;
}

/** 읽기용 주소 정규화: 스킴 · 호스트 소문자, 기본 포트와 조각 제거, 추적 인자 제거. URL 객체를 받아 문자열을 돌려준다. */
export function normalizeFetchUrl(u) {
  const out = new URL(u.toString());
  out.hash = '';
  out.hostname = out.hostname.toLowerCase().replace(/\.+$/, '');
  if (out.port === '443') out.port = '';
  for (const k of [...out.searchParams.keys()]) if (isTracking(k)) out.searchParams.delete(k);
  let s = out.toString();
  if (s.endsWith('?')) s = s.slice(0, -1);
  return s;
}

const TEXT_TLDS = 'com net org kr io dev ai co app gov edu jp cn me tv gg xyz info biz shop store site cloud tech news page link ly be to in uk de fr ch ca au se nl eu so sh fm im us ru br mx es it pl tw hk sg'.split(' ').join('|');
const URL_IN_VALUE = [
  /[a-z][a-z0-9+.-]*:[\\/]{2}/i,
  /(?<![A-Za-z])www\.\S|www\.[a-z0-9-]+\.[a-z]{2,}/i,
  new RegExp(`(?<![A-Za-z0-9])(?:[a-z0-9가-힣-]+\\.)+(?:${TEXT_TLDS})(?::\\d+|[/?#\\\\])`, 'i'),
  // 목록 밖 TLD라도 뒤에 /경로가 있으면 주소다. 런타임 · 프레임워크 이름(Node.js/Bun)만 뺀다
  /(?<![A-Za-z0-9.-])(?!(?:node|next|vue|nuxt|express|react|nest|three|d3|chart|ember|backbone|alpine|solid|socket|discord)\.js[/\\])(?:[a-z0-9-]+\.)+[a-z]{2,24}(?::\d+)?[/\\]/i,
  // 한글 · 유니코드 도메인 + 경로(「한글.한국/안내」). 마침표 뒤를 붙여 쓴 문장(「발표했다.서울/부산」)은 주소가 아니다
  /(?<![\p{L}\p{N}.-])(?=[^\s/]*[^\x00-\x7f][^\s/]*\/)(?:[\p{L}\p{N}-]+\.)+(?:(?<![다요죠음함]\.)|(?=(?:한국|닷컴|닷넷)\/))\p{L}{2,}\/\S/u,
  /(?<![A-Za-z0-9.])(?:\d{1,3}\.){3}\d{1,3}(?::\d+|[/?#\\])/,
  /(?<![A-Za-z0-9:/])\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*(?::\d+)?(?:[/?#\\]|$)/i,
];
/** 글 속에 주소(스킴 · www. · 스킴 없는 도메인/경로 · //host · IP)가 있으면 참. 화면 출구와 다듬기 관문이 함께 쓴다. */
export const hasUrlText = (text) => URL_IN_VALUE.some((re) => re.test(String(text ?? '')));

/** 주소(호스트 · 경로 · 질의) 속에 주민 · 외국인등록번호 13자리가 들었는가. 퍼센트 부호 · 전각 숫자를 풀고, 하이픈 · 점 · 빈칸으로 나눈 꼴도 본다. */
export const hasIdNumberInUrl = (raw) => /(?<!\d)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[-_.\s]?[1-8]\d{6}(?!\d)/.test(safeDecode(String(raw ?? '')).normalize('NFKC'));

const blocked = (raw, reasonCode) => ({ ok: false, url: maskBlockedUrl(raw), displayUrl: maskBlockedUrl(raw), verdict: 'block', reasonCode });

/**
 * guardUrl(raw, { upgradeHttp }) → { ok, url, displayUrl, verdict, reasonCode }
 * upgradeHttp: 1단계 웹 입력에서만 참(http를 https로 한 번 올림). 서버 홉 재검사에서는 거짓(http 내려감은 막음).
 */
export function guardUrl(raw, { upgradeHttp = true } = {}) {
  let text = String(raw ?? '').trim().replace(/[\u0000-\u001f\u007f]/g, '');
  const scheme = schemeOf(text);
  if (!scheme) return blocked(text, 'scheme_blocked');
  if (scheme === 'http') {
    if (!upgradeHttp) return blocked(text, 'scheme_blocked');
    text = `https${text.slice(4)}`;
  } else if (scheme !== 'https') {
    return blocked(text, 'scheme_blocked');
  }
  const am = /^https:\/\/([^/?#\\]*)/i.exec(text);
  if (!am) return blocked(text, 'scheme_blocked');
  const authority = am[1];
  if (!authority) return blocked(text, 'scheme_blocked'); // 빈 authority: 브라우저가 뒤 경로를 호스트로 읽는다
  if (authority.includes('@')) return blocked(text, 'credentials_in_url');
  const rawHost = authority.startsWith('[') ? authority.slice(0, authority.indexOf(']') + 1) : authority.split(':')[0];
  const portPart = authority.startsWith('[') ? authority.slice(authority.indexOf(']') + 1).replace(/^:/, '') : (authority.includes(':') ? authority.split(':')[1] : '');
  if (portPart && portPart !== '443') return blocked(text, 'port_blocked');
  // r1 B2: 퍼센트 부호 · 전각 숫자로 감싼 8 · 10 · 16진 IP(「%30x7f.1」 「０ｘ７ｆ.1」)도 풀고 NFKC로 맞춘 뒤 본다
  const hostDot = safeDecode(rawHost).normalize('NFKC').replace(/[。．｡]/g, '.').replace(/\.+$/, '');
  if (!rawHost.startsWith('[') && /^[0-9a-fx.]+$/i.test(hostDot) && /^(0x[0-9a-f]*|\d+)(\.(0x[0-9a-f]*|\d+))*$/i.test(hostDot) && !V4_STRICT.test(hostDot)) {
    return blocked(text, 'nonstandard_ip');
  }
  let u;
  try { u = new URL(text); } catch { return blocked(text, 'scheme_blocked'); }
  if (u.protocol !== 'https:') return blocked(text, 'scheme_blocked');
  if (u.port && u.port !== '443') return blocked(text, 'port_blocked');
  if (u.username || u.password) return blocked(text, 'credentials_in_url');
  const host = u.hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase();
  if (!host) return blocked(text, 'scheme_blocked');
  // 적힌 호스트와 브라우저가 읽은 호스트가 다르면(감싼 숫자 IP 등) 막는다
  let written = '';
  try { written = new URL(`https://${rawHost}`).hostname; } catch { /* 아래에서 막는다 */ }
  if (written !== u.hostname || (isIPv4(host) && rawHost.replace(/\.+$/, '') !== host)) return blocked(text, 'nonstandard_ip');
  const literal = isIPv4(host) || host.includes(':') ? host : null;
  if (literal && !isGlobalUnicastIp(literal)) return blocked(text, 'private_network');
  if (!literal && /^[\d.]+$/.test(host)) return blocked(text, 'nonstandard_ip');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) return blocked(text, 'private_network');
  // 3번: 추적 꼬리를 뗀 뒤 검사
  const cleaned = new URL(normalizeFetchUrl(u));
  if (urlPiiOrToken(cleaned)) return blocked(text, 'url_pii_or_token');
  if (oneShotAction(cleaned)) return blocked(text, 'one_shot_action_url');
  const url = cleaned.toString().replace(/\?$/, '');
  const verdict = lookalike(host, rawHost) ? 'caution' : 'safe';
  return { ok: true, url, displayUrl: url, verdict, reasonCode: null };
}

const RANK = { safe: 0, unknown: 1, caution: 2, block: 3 };
/** 무거운 순 block > caution > unknown > safe 로 합친다. */
export function mergeVerdict(...verdicts) {
  let best = 'safe';
  for (const v of verdicts.flat()) {
    const x = typeof v === 'string' ? v : v?.verdict;
    if (x in RANK && RANK[x] > RANK[best]) best = x;
  }
  return best;
}
