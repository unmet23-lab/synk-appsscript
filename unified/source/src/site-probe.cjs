'use strict';
// 솔리오 사무실 원클릭 「내 사이트와 공개 링크」 생존 점검(2026-12-07 설계 0절 P1-8 · 9 · 11 · 12, P2-3).
// - 회원마다 공개 주소를 10개까지 저장한다(userData/SolioSiteProbe/m-<sha256>.json, solio-member-file.cjs의 원자적 쓰기와 로그인 묶음 확인).
// - 주소 검사는 office-page-fetch.cjs의 validatePageUrl · publicAddress · publicLookup을 그대로 쓴다. 기본 포트만, 자격 증명 없이,
//   IP 리터럴은 바로 막고, 비밀값처럼 보이는 주소(hasSecret, 민감한 쿼리 이름)는 저장하지 않는다.
// - 점검은 HEAD(405 · 501이면 GET 머리만) 한 번과 리다이렉트 3번까지다. 접속은 검증한 IP로만 하되(lookup 고정, DNS 리바인딩 방어)
//   주소 글은 바꾸지 않아 SNI와 인증서 검증이 그대로 선다. 인증서 검증은 끄지 않는다.
// - 동시에 4개, 주소 하나 7초, 전체 10초다. 시간 안에 답을 못 받은 주소는 「확인 못함」(unknown)이지 「죽음」이 아니다.
const dns = require('node:dns').promises;
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const crypto = require('node:crypto');
const { validatePageUrl, publicAddress, publicLookup } = require('./office-page-fetch.cjs');
const { CONTROL, hasSecret, createLogin, memberBase, readMemberJson, writeAtomic, createLine, fsp } = require('./solio-member-file.cjs');
const { UA } = require('./oss-collect.cjs');
const { privateText } = require('./office-page-privacy.cjs');

const LIMITS = Object.freeze({ urls: 10, urlLength: 512, label: 60, redirects: 3, concurrency: 4, urlMs: 7000, runMs: 10000, warnDays: 14 });
const DAY = 864e5;
const REDIRECT = new Set([301, 302, 303, 307, 308]);
const SAFE_ID = /^[A-Za-z0-9_-]{4,64}$/;
// 새로 저장할 주소(add)에만 쓰는 이름 규칙이다. 판마다 늘 수 있어 이미 저장된 주소를 읽을 때(load · probe)는 쓰지 않는다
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
const SEED = Object.freeze({ id: 'default-synk', url: 'https://synk.im/', label: 'SYNK 홈', defaultSeed: true });
const TLS_REASON = Object.freeze({
  CERT_HAS_EXPIRED: 'SSL_EXPIRED',
  ERR_TLS_CERT_ALTNAME_INVALID: 'SSL_MISMATCH',
  DEPTH_ZERO_SELF_SIGNED_CERT: 'SSL_UNTRUSTED',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'SSL_UNTRUSTED',
  SELF_SIGNED_CERT_IN_CHAIN: 'SSL_UNTRUSTED',
});
const REASON_TEXT = Object.freeze({
  SSL_EXPIRED: '인증서 만료', SSL_EXPIRING: '인증서 만료 임박', SSL_MISMATCH: '인증서 주소 불일치', SSL_UNTRUSTED: '신뢰할 수 없는 인증서',
  SSL_ERROR: '보안 연결 실패', HTTP_STATUS: '오류 응답', TIMEOUT: '시간 안에 답 없음', BLOCKED: '내부 주소라 확인하지 않음',
  DNS: '주소를 찾을 수 없음', REFUSED: '접속 거부', NETWORK: '연결이 끊김', TOO_MANY_REDIRECTS: '이동이 너무 많음', VALUE: '주소 형식 오류',
  SECRET_IN_URL: '비밀값이 포함된 주소라 확인하지 않음',
});
const fail = code => ({ ok: false, code });
const problem = code => Object.assign(new Error(code), { code });
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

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
   구문 · 방식 · 기본 포트 · 사설 주소만 본다. 규칙이 늘었다고 예전 목록 전체가 BROKEN이 되면 사용자가 옛 주소를 지울 수도 없다 */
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
function cleanLabel(value, url) {
  if (value === undefined || value === null || value === '') return url.hostname.slice(0, LIMITS.label);
  if (typeof value !== 'string' || [...value].length > LIMITS.label || CONTROL.test(value) || hasSecret(value)) throw problem('VALUE');
  const text = value.trim();
  return text || url.hostname.slice(0, LIMITS.label);
}

function createSiteProbe({
  userData, getAuthState, isViewer = () => false, now = Date.now, lookup = (host, options) => dns.lookup(host, options),
  requestImpl = null, onChanged = () => {}, fsImpl = fsp, limits = {},
} = {}) {
  if (typeof userData !== 'string' || !userData) throw new TypeError('userData is required');
  const { login, same } = createLogin(getAuthState);
  const base = memberBase(fsImpl, userData, 'SolioSiteProbe');
  const line = createLine();
  const lim = { ...LIMITS, ...(isObject(limits) ? limits : {}) };
  // 검증한 공개 IP로만 소켓을 잇는다. 사설 · 예약 주소가 하나라도 섞이면 BLOCKED
  const pinned = publicLookup(lookup);
  let last = null; // { id, generation, checkedAt, results: Map(id → result) }
  let active = null; // { held, promise }

  function changed() { try { onChanged(); } catch { /* 알림 실패는 점검을 막지 않는다 */ } }
  function account() {
    try { return getAuthState()?.account ?? null; } catch { return null; }
  }
  function viewer() { try { return isViewer(account()) === true; } catch { return false; } }

  /* 저장 파일 → { exists, broken, items, seedRemoved }. 깨진 파일은 덮어쓰지 않는다(snapshot은 BROKEN으로 알리고 add · remove · run은 거절).
     파일이 없을 때(null)만 미등록이다. 읽었는데 객체가 아니거나 items 배열이 없으면([] · "abc" · 123 · {}) 깨진 것이다 */
  async function load(held) {
    let raw = null;
    try { raw = await readMemberJson(fsImpl, base, held.id); } catch (e) {
      if (e.code !== 'BROKEN') throw e;
      return { exists: true, broken: true, seedRemoved: false, items: [], seeded: false };
    }
    if (raw !== null && (!isObject(raw) || !Array.isArray(raw.items))) return { exists: true, broken: true, seedRemoved: false, items: [], seeded: false };
    if (raw === null) {
      const seed = viewer();
      return { exists: false, broken: false, seedRemoved: false, items: seed ? [{ ...SEED }] : [], seeded: seed };
    }
    // 항목 하나라도 깨졌으면 조용히 버리지 않는다. 버린 채 저장하면 원본 항목이 사라지므로 통째로 BROKEN으로 보호한다
    const brokenData = { exists: true, broken: true, seedRemoved: false, items: [], seeded: false };
    if (raw.items.length > lim.urls) return brokenData;
    const items = [];
    const seen = new Set();
    for (const it of raw.items) {
      if (!isObject(it) || typeof it.id !== 'string' || !SAFE_ID.test(it.id) || seen.has(it.id)) return brokenData;
      let url;
      let label;
      // 구조와 주소 구문은 엄하게 보되 비밀값 규칙은 보지 않는다(office-page-fetch.cjs publicReadUrl과 같은 까닭: 옛 주소를 열어 지울 수 있게)
      try { url = checkUrl(it.url, { forStorage: false }); label = cleanLabel(it.label, url); } catch { return brokenData; }
      // 예전 판에서 저장된 비밀 포함 주소는 목록을 잠그지 않고 열어 둔다(지울 수 있게). 화면에는 쿼리를 가리고 점검 요청은 보내지 않는다
      let legacySecret = false;
      try { checkUrl(it.url, { forStorage: true }); } catch (e) { if (e?.code === 'SECRET_IN_URL') legacySecret = true; }
      seen.add(it.id);
      // 비밀 포함 옛 주소는 출처(origin)만, 이름은 도메인만 내보낸다(경로 · 매트릭스 · 쿼리에 든 비밀값과 같은 주소를 담은 이름까지 가린다)
      // 주소는 괜찮아도 이름에 인증 콜백 주소 같은 비밀이 들었으면 이름만 도메인으로 가린다
      const labelSecret = !legacySecret && labelHasSecret(label);
      items.push({ id: it.id, url: url.href, label, ...(legacySecret ? { legacySecret: true, shownUrl: url.origin, shownLabel: url.hostname } : {}),
        ...(labelSecret ? { labelSecret: true, shownLabel: url.hostname } : {}),
        ...(it.defaultSeed === true ? { defaultSeed: true } : {}), ...(Number.isFinite(it.addedAt) ? { addedAt: it.addedAt } : {}) });
    }
    return { exists: true, broken: false, seedRemoved: raw.seedRemoved === true, items, seeded: false };
  }
  async function save(held, data) {
    const text = JSON.stringify({ version: 1, seedRemoved: data.seedRemoved === true, items: data.items.map(({ id, url, label, defaultSeed, addedAt }) => ({ id, url, label, ...(defaultSeed ? { defaultSeed: true } : {}), ...(addedAt ? { addedAt } : {}) })) });
    await writeAtomic(fsImpl, base, held.id, text, () => same(held));
  }
  // 화면으로 내보내는 주소와 이름. 비밀 포함 옛 주소는 origin과 도메인만, 이름만 비밀이면 이름만 도메인으로 내보낸다
  const shown = it => (it.legacySecret ? { url: it.shownUrl, label: it.shownLabel, secretMasked: true }
    : it.labelSecret ? { url: it.url, label: it.shownLabel, secretMasked: true } : { url: it.url, label: it.label });
  const mineLast = held => (last && last.id === held.id && last.generation === held.generation ? last : null);
  function view(held, data) {
    const l = mineLast(held);
    return {
      ok: true, limit: lim.urls, ...(data.broken ? { broken: true } : {}), checkedAt: l?.checkedAt ?? null, running: !!active && active.held.id === held.id && active.held.generation === held.generation,
      items: data.items.map(it => ({ id: it.id, label: it.label, ...shown(it), ...(it.defaultSeed ? { defaultSeed: true } : {}), result: l?.results.get(it.id) ?? null })),
    };
  }
  async function guarded(work) {
    const held = login();
    if (!held) return fail('SIGN_IN_REQUIRED');
    try {
      const out = await work(held);
      return same(held) ? out : fail('AUTH_CHANGED');
    } catch (e) {
      return fail(['AUTH_CHANGED', 'STORAGE', 'BROKEN', 'SYMLINK'].includes(e?.code) ? e.code : 'STORAGE');
    }
  }

  const snapshot = () => guarded(async held => {
    const data = await load(held);
    // 손상된 목록을 빈 목록(정상)처럼 보이지 않는다
    if (data.broken) return { ok: false, code: 'BROKEN', broken: true, limit: lim.urls, items: [] };
    return view(held, data);
  });

  function add(input) {
    if (!isObject(input)) return Promise.resolve(fail('VALUE'));
    let url, label;
    try { url = checkUrl(input.url, { forStorage: true }); label = cleanLabel(input.label, url); } catch (e) { return Promise.resolve(fail(e.code)); }
    // 이름에 인증 콜백 주소 · 비밀 쿼리 같은 비밀값이 든 경우도 저장하지 않는다
    if (labelHasSecret(label)) return Promise.resolve(fail('SECRET_IN_URL'));
    return guarded(held => line(held.id, async () => {
      const data = await load(held);
      if (data.broken) return fail('BROKEN');
      if (data.items.some(it => it.url === url.href)) return fail('DUPLICATE');
      if (data.items.length >= lim.urls) return fail('LIMIT');
      const item = { id: 'u' + crypto.randomBytes(8).toString('hex'), url: url.href, label, addedAt: now() };
      data.items.push(item);
      await save(held, data);
      changed();
      return { ...view(held, data), added: item.id };
    }));
  }

  function remove(input) {
    const id = isObject(input) ? input.id : input;
    if (typeof id !== 'string' || !SAFE_ID.test(id)) return Promise.resolve(fail('VALUE'));
    return guarded(held => line(held.id, async () => {
      const data = await load(held);
      if (data.broken) return fail('BROKEN');
      const at = data.items.findIndex(it => it.id === id);
      if (at < 0) return fail('NOT_FOUND');
      const [gone] = data.items.splice(at, 1);
      // 기본 제안을 지웠으면 다시 뜨지 않게 남긴다(파일이 생기면 제안은 더 이상 메모리에서 붙지 않는다)
      if (gone.defaultSeed) data.seedRemoved = true;
      await save(held, data);
      mineLast(held)?.results.delete(id);
      changed();
      return view(held, data);
    }));
  }

  /* ── 점검 ── */
  function once(url, method, signal) {
    return new Promise((resolve, reject) => {
      const send = requestImpl || (url.protocol === 'https:' ? https.request : http.request);
      let req;
      try {
        // NODE_TLS_REJECT_UNAUTHORIZED=0이 걸린 환경에서도 인증서 검증을 끄지 않는다
        req = send(url, { method, agent: false, lookup: pinned, signal, ...(url.protocol === 'https:' ? { rejectUnauthorized: true } : {}), headers: { 'User-Agent': UA, Accept: '*/*' } }, res => {
          let validTo = null;
          if (url.protocol === 'https:') { try { validTo = res.socket?.getPeerCertificate?.()?.valid_to || null; } catch { validTo = null; } }
          const out = { http: res.statusCode || 0, location: res.headers?.location, validTo };
          // 본문은 쓰지 않는다. GET도 머리만 받고 바로 끊는다(본문 4KB 상한보다 적게 읽는다)
          try { res.destroy(); } catch { /* 이미 닫힘 */ }
          resolve(out);
        });
      } catch (e) { reject(e); return; }
      req.on('error', reject);
      req.end();
    });
  }
  function errorResult(err) {
    const code = err?.code || '';
    if (err?.status === 'blocked') return { status: 'error', reason: 'BLOCKED' };
    if (err?.status === 'error') return { status: 'error', reason: 'DNS' };
    if (TLS_REASON[code]) return { status: 'error', reason: TLS_REASON[code] };
    if (/^(?:ERR_SSL_|ERR_TLS_|CERT_|UNABLE_TO_|ERR_OSSL_)/.test(code)) return { status: 'error', reason: 'SSL_ERROR' };
    if (code === 'ENOTFOUND') return { status: 'error', reason: 'DNS' };
    if (code === 'ECONNREFUSED') return { status: 'error', reason: 'REFUSED' };
    if (['BLOCKED', 'VALUE'].includes(code)) return { status: 'error', reason: code };
    return { status: 'unknown', reason: 'NETWORK' };
  }
  async function probe(item, runSignal) {
    const out = { id: item.id, status: 'unknown', reason: null, http: null, ms: null, sslDaysLeft: null, redirected: false };
    const finish = r => ({ ...out, ...r, ...(r.reason ? { reasonText: REASON_TEXT[r.reason] || null } : {}) });
    // 비밀값이 든 옛 주소로는 바깥 요청(HEAD · GET)을 한 번도 보내지 않는다
    if (item.legacySecret) return finish({ status: 'error', reason: 'SECRET_IN_URL' });
    if (runSignal.aborted) return finish({ status: 'unknown', reason: 'TIMEOUT' });
    const signal = AbortSignal.any([runSignal, AbortSignal.timeout(lim.urlMs)]);
    const started = now();
    let url;
    try { url = checkUrl(item.url, { forStorage: false }); } catch (e) { return finish({ status: 'error', reason: e.code === 'BLOCKED' ? 'BLOCKED' : 'VALUE' }); }
    // 리다이렉트 중간 홉을 포함해 지나온 HTTPS 인증서 중 가장 이른 만료 시각
    let minEnd = null;
    try {
      for (let hop = 0; ; hop++) {
        const seeCert = r => {
          if (url.protocol !== 'https:' || !r.validTo) return;
          const end = Date.parse(r.validTo);
          if (Number.isFinite(end) && (minEnd === null || end < minEnd)) minEnd = end;
        };
        let res = await once(url, 'HEAD', signal);
        // HEAD를 받지 않는 서버도 HEAD 연결에서 본 인증서는 버리지 않는다(GET 쪽 인증서와 함께 가장 이른 만료를 본다)
        seeCert(res);
        if (res.http === 405 || res.http === 501) {
          // HEAD에서 이미 만료된 인증서를 봤으면 GET을 더 보내지 않는다. 리다이렉트 · 최종 응답의 만료는 아래에서 같은 규칙으로 끝낸다
          if (minEnd !== null && minEnd <= now()) {
            out.http = res.http;
            out.ms = Math.max(0, now() - started);
            return finish({ status: 'error', reason: 'SSL_EXPIRED', sslDaysLeft: Math.min(-1, Math.floor((minEnd - now()) / DAY)) });
          }
          res = await once(url, 'GET', signal);
          seeCert(res);
        }
        if (REDIRECT.has(res.http) && res.location) {
          // 이미 만료된 인증서를 지났으면 더 따라가지 않는다
          if (minEnd !== null && minEnd <= now()) {
            return finish({ status: 'error', reason: 'SSL_EXPIRED', http: res.http, redirected: true, sslDaysLeft: Math.min(-1, Math.floor((minEnd - now()) / DAY)) });
          }
          if (hop >= lim.redirects) return finish({ status: 'error', reason: 'TOO_MANY_REDIRECTS', http: res.http, redirected: true });
          // 리다이렉트 대상도 같은 검사(공개 주소 · 기본 포트)를 지나야 따라간다
          url = checkUrl(new URL(res.location, url).href, { forStorage: false });
          out.redirected = true;
          continue;
        }
        out.http = res.http;
        out.ms = Math.max(0, now() - started);
        // 만료는 「시각이 지났다」일 때만이다. 오늘 안에 끝나는(0일 남은) 인증서는 아직 유효한 임박 경고다
        let expired = false;
        if (minEnd !== null) {
          expired = minEnd <= now();
          out.sslDaysLeft = expired ? Math.min(-1, Math.floor((minEnd - now()) / DAY)) : Math.floor((minEnd - now()) / DAY);
        }
        if (expired) return finish({ status: 'error', reason: 'SSL_EXPIRED' });
        if (res.http >= 400 || res.http < 200) return finish({ status: 'error', reason: 'HTTP_STATUS' });
        if (out.sslDaysLeft !== null && out.sslDaysLeft <= lim.warnDays) return finish({ status: 'warn', reason: 'SSL_EXPIRING' });
        return finish({ status: 'ok', reason: null });
      }
    } catch (err) {
      if (signal.aborted) return finish({ status: 'unknown', reason: 'TIMEOUT' });
      return finish(errorResult(err));
    }
  }

  async function run() {
    const held = login();
    if (!held) return fail('SIGN_IN_REQUIRED');
    if (active) {
      if (active.held.id === held.id && active.held.generation === held.generation) return active.promise;
      return fail('BUSY');
    }
    const promise = (async () => {
      let data;
      try { data = await load(held); } catch (e) { return fail(e?.code === 'BROKEN' ? 'BROKEN' : 'STORAGE'); }
      if (data.broken) return fail('BROKEN');
      const checkedAt = now();
      if (!data.items.length) return { ok: true, items: [], checkedAt };
      const budget = new AbortController();
      const timer = setTimeout(() => budget.abort(), lim.runMs);
      timer.unref?.();
      const results = new Array(data.items.length);
      let next = 0;
      async function worker() {
        while (next < data.items.length) {
          const i = next++;
          results[i] = await probe(data.items[i], budget.signal).catch(() => ({ id: data.items[i].id, status: 'unknown', reason: 'NETWORK', http: null, ms: null, sslDaysLeft: null, redirected: false }));
        }
      }
      try {
        await Promise.all(Array.from({ length: Math.min(lim.concurrency, data.items.length) }, worker));
      } finally { clearTimeout(timer); }
      if (!same(held)) return fail('AUTH_CHANGED');
      last = { id: held.id, generation: held.generation, checkedAt, results: new Map(results.map(r => [r.id, r])) };
      return { ok: true, checkedAt, items: data.items.map((it, i) => ({ ...results[i], label: it.label, ...shown(it) })) };
    })().finally(() => { if (active?.promise === promise) active = null; changed(); });
    active = { held: { id: held.id, generation: held.generation }, promise };
    changed();
    const result = await promise;
    return same(held) ? result : fail('AUTH_CHANGED');
  }

  function accountChanged() {
    const held = login();
    if (!held || !mineLast(held)) last = null;
    changed();
  }

  return { snapshot, add, remove, run, accountChanged };
}

module.exports = { createSiteProbe, checkUrl, LIMITS, SEED, REASON_TEXT, TLS_REASON };
