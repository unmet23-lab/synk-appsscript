/* AI 매뉴얼 라이브 웹북 — 개인 코드와 최신판 받기(2026-12-19, 설계: ../설계_개인코드.md).
 * 원본: SYNK-appsscript/experiences/synk-ai-manual/src/personal.js
 * 화면을 그리지 않는 부분만 둔다. 화면은 manual.js가 그린다.
 * 부록 2의 공용 코드는 이 브라우저 안에서 해시로만 확인하고 서버로 보내지 않는다. SYNK로 시작하는 열두 자만 개인 코드로 보고 회사 서버에 묻는다.
 * 브라우저에는 개인 코드 원문을 남기지 않는다. 서버가 준 열람 표(session)와 마지막으로 받은 기간만 남긴다.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynkManualPersonal = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const API = 'https://workspace.synk.im/api/store/reader/';
  const DAY_MS = 86400000;
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  const VERSION = /^\d{1,3}(\.\d{1,3}){1,2}$/;
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const str = v => typeof v === 'string' && v.trim().length > 0;

  /** 붙여 쓴 열두 자(대문자 · 숫자)가 개인 코드 꼴인가. 공용 코드는 SYNK로 시작하지 않는다. */
  function looksPersonal(compact) {
    return /^SYNK[0-9A-Z]{8}$/.test(String(compact || ''));
  }

  /** ISO 시각 → 한국 날짜(YYYY-MM-DD). 서버가 받을 판을 고르는 잣대와 같다. */
  function kstDay(iso) {
    const t = typeof iso === 'number' ? iso : Date.parse(iso);
    return Number.isFinite(t) ? new Date(t + 9 * 3600000).toISOString().slice(0, 10) : '';
  }
  /** 업데이트가 끝나는 날까지 남은 날(한국 날짜로 센다. 서버가 받을 판을 한국 날짜로 고르므로 영어 쪽도 같다). 오늘이 끝나는 날이면 0. */
  function daysLeft(updatesUntil, now) {
    const a = kstDay(updatesUntil), b = kstDay(now === undefined ? Date.now() : now);
    return a && b ? Math.round((Date.parse(a) - Date.parse(b)) / DAY_MS) : 0;
  }
  function isActive(grant, now) {
    return !!grant && Date.parse(grant.updatesUntil) > (now === undefined ? Date.now() : now);
  }
  /** 보일 주: 기간 안이면 모두, 끝났으면 끝난 날까지 올라온 주만. 코드를 열기 전에 나온 주는 늘 보인다. */
  function weeksFor(weeks, grant, now) {
    const list = Array.isArray(weeks) ? weeks : [];
    if (!grant || isActive(grant, now)) return list.slice();
    const end = kstDay(grant.updatesUntil);
    return list.filter(w => w.published <= end);
  }

  const fileOf = f => (isObj(f) && Number.isInteger(f.size) && f.size > 0 ? { size: f.size } : null);
  /** 서버 답이나 저장 값 → 쓰는 칸만. 꼴이 틀리면 null. */
  function cleanGrant(v) {
    if (!isObj(v) || (v.lang !== 'ko' && v.lang !== 'en') || !str(v.session) || v.session.length > 400) return null;
    if (!Number.isFinite(Date.parse(v.updatesUntil))) return null;
    let current = null;
    if (isObj(v.current) && VERSION.test(v.current.version) && DAY.test(v.current.releasedOn)) {
      const files = isObj(v.current.files) ? v.current.files : {};
      current = { version: v.current.version, releasedOn: v.current.releasedOn, files: { pdf: fileOf(files.pdf), kit: fileOf(files.kit) } };
    }
    const releases = (Array.isArray(v.releases) ? v.releases : [])
      .filter(r => isObj(r) && VERSION.test(r.version) && DAY.test(r.releasedOn) && Array.isArray(r.changes))
      .slice(0, 30)
      .map(r => ({ version: r.version, releasedOn: r.releasedOn, changes: r.changes.filter(str).slice(0, 12) }));
    // 화면이 쓰는 칸만 남긴다. 구매한 곳, 산 기간, 처음 연 때는 브라우저에 저장하지 않는다(처리방침의 글과 같다)
    return { lang: v.lang, updatesUntil: v.updatesUntil, session: v.session, current, releases };
  }
  function readGrant(raw) {
    try { const v = JSON.parse(raw || 'null'); return isObj(v) && v.v === 1 ? cleanGrant(v.g) : null; } catch (e) { return null; }
  }
  const grantJSON = (grant, day) => JSON.stringify({ v: 1, g: grant, at: day });

  /** 서버에 묻기. 던지지 않는다. { ok, status, code, body } — 닿지 못했으면 status 0. 코드와 표는 본문으로만 보낸다(주소에 남지 않는다). */
  async function ask(what, body, opts) {
    const o = opts || {};
    const fetcher = o.fetcher || globalThis.fetch;
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), o.timeoutMs || 12000);
    try {
      const r = await fetcher((o.base || API) + what, {
        method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: stop.signal,
        headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      });
      let data = null;
      try { data = await r.json(); } catch (e) { data = null; }
      return { ok: r.ok && isObj(data), status: r.status, code: isObj(data) ? String((isObj(data.error) ? data.error.code : data.code || data.error) || '') : '', body: data };
    } catch (e) {
      return { ok: false, status: 0, code: '', body: null };
    } finally { clearTimeout(timer); }
  }

  /** 열기: 코드나 열람 표 하나. 결과는 { grant } 또는 { why: 'invalid' | 'revoked' | 'session' | 'busy' | 'server' }.
   *  'session'은 서버가 그 열람 표를 더는 모를 때다(서명 열쇠가 바뀐 때). 코드를 다시 넣으면 된다.
   *  'revoked'는 서명이 맞는 표인데 코드가 거둬졌을 때뿐이다. 다른 오류로 저장값을 지우지 않는다. */
  async function open(input, opts) {
    const r = await ask('open', input.session ? { session: input.session } : { code: input.code }, opts);
    if (r.ok) { const grant = cleanGrant(r.body); return grant ? { grant } : { why: 'server' }; }
    if (r.status === 410 && r.code === 'READER_CODE_REVOKED') return { why: 'revoked' };
    if (r.status === 429) return { why: 'busy' };
    if (r.status === 404 && r.code === 'READER_CODE_INVALID') return { why: 'invalid' };
    if (r.status === 401 && r.code === 'READER_SESSION_INVALID') return { why: 'session' };
    return { why: 'server' };
  }
  /** 받을 주소 얻기: { url } 또는 { why: 'notReady' | 'revoked' | 'session' | 'busy' | 'server' }. 주소는 회사 서버의 것만 쓴다. */
  async function link(session, kind, opts) {
    const r = await ask('download', { session, kind }, opts);
    if (r.ok) {
      let u = null;
      try { u = new URL(r.body.url); } catch (e) { u = null; }
      const base = new URL((opts && opts.base) || API);
      return u && u.origin === base.origin ? { url: u.href } : { why: 'server' };
    }
    if (r.status === 410 && r.code === 'READER_CODE_REVOKED') return { why: 'revoked' };
    if (r.status === 429) return { why: 'busy' };
    if (r.status === 404 && r.code === 'RELEASE_NOT_READY') return { why: 'notReady' };
    if (r.status === 401 && r.code === 'READER_SESSION_INVALID') return { why: 'session' };
    return { why: 'server' };
  }

  return { API, looksPersonal, kstDay, daysLeft, isActive, weeksFor, cleanGrant, readGrant, grantJSON, ask, open, link };
});
