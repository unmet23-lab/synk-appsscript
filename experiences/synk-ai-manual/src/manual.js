/* AI 매뉴얼 라이브 웹북 — 화면 동작.
 * 원본: SYNK-appsscript/experiences/synk-ai-manual/src/manual.js (설계: ../설계.md)
 * 위쪽은 노드 시험과 빌드가 함께 쓰는 순수 함수, 아래쪽은 화면이다(document가 없으면 순수 함수만 내보낸다).
 * 글은 모두 textContent로 그린다. 사용자 글이나 자료 글을 innerHTML에 넣지 않는다(설계 D7).
 * 움직임: 복사 단추 글 바뀜(복사됨을 안다) · 킷 탭 젤리 옮김(보는 파일을 안다) · 점검표 줄이 옅어짐(남은 일을 안다) · 문턱이 접힘(들어왔음을 안다)
 *   · 강의장 화면 글이 바뀔 때 0.28초 나타남(다음 장으로 넘어갔음을 안다). 움직임 줄이기면 모두 바로 바뀐다. 계속 도는 움직임은 없다.
 * 겉은 강의실 판(2026-12-01): 이번 주는 강의장 화면에 한 장씩 뜨고(한눈에 → 판결 → 헛돈 경보 → 레시피), 아래 흰 칸에 자세한 글이 있다.
 */
(function (root, factory) {
  const C = typeof module === 'object' && module.exports ? require('./copy.js') : root.SynkManualCopy;
  const api = factory(C);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynkManual = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (C) {
  'use strict';

  /* ───────── 순수 함수 ───────── */

  const LIGHTS = ['keep', 'watch', 'change'];
  const PLACEHOLDER = /\b(TODO|TBD|FIXME|lorem)\b|예시 ?글|자리 ?글|여기에 ?(적|쓰)/i;
  const DAY = /^\d{4}-\d{2}-\d{2}$/;

  /** 코드: 대문자로 바꾸고 0-9 · A-Z 밖 글자(띄어쓰기 · 하이픈 · 전각 하이픈 따위)를 뺀다. */
  function normalizeCode(s) {
    return String(s || '').normalize('NFKC').toUpperCase().replace(/[^0-9A-Z]/g, '');
  }

  /** 꼴만 본다: 길이, 쓰지 않는 글자. 맞으면 null, 아니면 { kind, n | ch }. */
  function codeProblem(s, R) {
    const v = normalizeCode(s);
    const r = R || C.READER;
    const bad = [...v].find(ch => !r.alphabet.includes(ch));
    if (bad) return { kind: 'char', ch: bad };
    if (v.length !== r.length) return { kind: 'length', n: v.length };
    return null;
  }

  function hex(buf) {
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }

  /** SHA-256(salt + 코드)를 16진수로. subtle은 Web Crypto(브라우저 · 노드 모두 globalThis.crypto.subtle). */
  async function hashCode(code, R, subtle) {
    const r = R || C.READER;
    const s = subtle || (globalThis.crypto && globalThis.crypto.subtle);
    if (!s) throw new Error('no-crypto');
    return hex(await s.digest('SHA-256', new TextEncoder().encode(r.salt + normalizeCode(code))));
  }

  async function checkCode(code, R, subtle) {
    const r = R || C.READER;
    if (codeProblem(code, r)) return null;
    const h = await hashCode(code, r, subtle);
    return r.hashes.includes(h) ? h : null;
  }

  function isMonday(day) {
    if (!DAY.test(day)) return false;
    const d = new Date(day + 'T00:00:00Z');
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day && d.getUTCDay() === 1;
  }

  const str = v => typeof v === 'string' && v.trim().length > 0;

  /** 패치노트 꼴 검사. 빌드는 하나라도 있으면 멈춘다. */
  function validatePatchnotes(data) {
    const errors = [];
    const add = (where, msg) => errors.push(`${where}: ${msg}`);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return ['맨 위가 객체가 아니에요'];
    if (data.version !== 1) add('version', '1이어야 해요');
    if (data.season !== null) {
      const s = data.season;
      if (!s || typeof s !== 'object') add('season', 'null이거나 { name, start, promised }여야 해요');
      else {
        if (!str(s.name)) add('season.name', '비었어요');
        if (!isMonday(s.start)) add('season.start', '월요일 날짜(YYYY-MM-DD)여야 해요');
        if (!Number.isInteger(s.promised) || s.promised < 1) add('season.promised', '1 이상의 정수여야 해요');
      }
    }
    if (!Array.isArray(data.weeks) || !data.weeks.length) { add('weeks', '한 주 이상 있어야 해요'); return errors; }
    const seen = new Set();
    let prev = null;
    data.weeks.forEach((w, i) => {
      const at = `weeks[${i}]${w && w.week ? ` (${w.week})` : ''}`;
      if (!w || typeof w !== 'object') { add(at, '객체가 아니에요'); return; }
      if (!isMonday(w.week)) add(at + '.week', '그 주 월요일 날짜(YYYY-MM-DD)여야 해요');
      if (seen.has(w.week)) add(at + '.week', '겹쳐요');
      seen.add(w.week);
      if (prev && w.week >= prev) add(at + '.week', '새 주가 맨 앞이어야 해요(날짜가 내려가는 순서)');
      prev = w.week;
      if (!DAY.test(w.published || '')) add(at + '.published', '올린 날짜(YYYY-MM-DD)여야 해요');
      else if (w.published < w.week) add(at + '.published', '그 주 월요일보다 앞이에요');
      if (w.revised !== undefined) {
        if (!w.revised || !DAY.test(w.revised.date || '') || !str(w.revised.note)) add(at + '.revised', '{ date, note }여야 해요');
        else if (w.revised.date < w.published) add(at + '.revised.date', '올린 날보다 앞이에요');
      }
      const v = w.verdict || {};
      if (!LIGHTS.includes(v.light)) add(at + '.verdict.light', 'keep · watch · change 가운데 하나여야 해요');
      for (const k of ['headline', 'body']) if (!str(v[k])) add(`${at}.verdict.${k}`, '비었어요');
      const wa = w.waste || {};
      for (const k of ['name', 'why', 'instead']) if (!str(wa[k])) add(`${at}.waste.${k}`, '비었어요');
      const r = w.recipe || {};
      for (const k of ['title', 'when', 'prompt']) if (!str(r[k])) add(`${at}.recipe.${k}`, '비었어요');
      if (!Array.isArray(w.summary) || w.summary.length !== 3 || !w.summary.every(str)) add(at + '.summary', '세 줄이어야 해요');
      const allowed = new Set(['week', 'published', 'revised', 'verdict', 'waste', 'recipe', 'summary']);
      for (const k of Object.keys(w)) if (!allowed.has(k)) add(at + '.' + k, '모르는 칸이에요');
      if (PLACEHOLDER.test(JSON.stringify(w))) add(at, '자리 글(TODO · 예시 글 따위)이 남았어요');
    });
    return errors;
  }

  /** 책 본문 꼴 검사: 지휘 스위치 열둘, 점검표 넷, 킷 안내. */
  function validateBook(data) {
    const errors = [];
    const add = (where, msg) => errors.push(`${where}: ${msg}`);
    if (!data || typeof data !== 'object') return ['맨 위가 객체가 아니에요'];
    const sw = data.switches;
    if (!Array.isArray(sw) || sw.length !== 12) add('switches', '열두 개여야 해요');
    else {
      const ids = new Set();
      sw.forEach((s, i) => {
        for (const k of ['id', 'group', 'name', 'when', 'prompt']) if (!str(s && s[k])) add(`switches[${i}].${k}`, '비었어요');
        if (s && ids.has(s.id)) add(`switches[${i}].id`, '겹쳐요');
        if (s) ids.add(s.id);
      });
    }
    const ck = data.checklist;
    if (!Array.isArray(ck) || ck.length !== 4) add('checklist', '네 개여야 해요');
    else ck.forEach((c, i) => { for (const k of ['id', 'text']) if (!str(c && c[k])) add(`checklist[${i}].${k}`, '비었어요'); });
    if (!Array.isArray(data.kitHowto) || !data.kitHowto.length || !data.kitHowto.every(str)) add('kitHowto', '한 줄 이상이어야 해요');
    if (PLACEHOLDER.test(JSON.stringify(data))) add('book', '자리 글(TODO · 예시 글 따위)이 남았어요');
    return errors;
  }

  /** JSON을 <script type="application/json"> 안에 넣을 글로. </script> · <!-- 로 끊기지 않게 < 를 바꾼다(설계 D7). */
  function jsonForScript(value) {
    const LS = String.fromCharCode(0x2028), PS = String.fromCharCode(0x2029);
    return JSON.stringify(value).replace(/</g, '\\u003c').split(LS).join('\\u2028').split(PS).join('\\u2029');
  }

  /** 보일 주: 받은 JSON이 맞으면 그것, 아니면 폴백. 받은 맨 앞 주가 폴백보다 옛것이면(캐시) 폴백 주를 맨 앞에 더한다. */
  function pickWeeks(fetched, fallbackWeek) {
    const ok = fetched && Array.isArray(fetched.weeks) && fetched.weeks.length && validatePatchnotes(fetched).length === 0;
    if (!ok) return { weeks: fallbackWeek ? [fallbackWeek] : [], season: null, stale: true };
    const weeks = fetched.weeks.slice();
    if (fallbackWeek && fallbackWeek.week > weeks[0].week) weeks.unshift(fallbackWeek);
    return { weeks, season: fetched.season, stale: false };
  }

  function fill(t, vars) {
    return String(t).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? String(vars[k]) : m));
  }

  /** 「지금까지 N회」 또는 시즌 회차(시즌 시작 뒤 주만 센다 — 설계 D8). */
  function countLabel(weeks, season, T) {
    const t = T || C.T;
    if (!season) return fill(t.countAll, { n: weeks.length });
    const latest = weeks[0] && weeks[0].week;
    if (!latest || latest < season.start) return fill(t.countPreseason, { name: season.name });
    const k = weeks.filter(w => w.week >= season.start).length;
    return fill(t.countSeason, { name: season.name, promised: season.promised, k });
  }

  /** '2026-12-07' → '12월 7일' */
  function fmtDate(day) {
    const m = DAY.exec(day || '') && day.split('-');
    return m ? `${Number(m[1])}월 ${Number(m[2])}일` : '';
  }
  function dateParts(day) {
    const m = DAY.exec(day || '') && day.split('-');
    return m ? [`${Number(m[1])}월`, `${Number(m[2])}일`] : ['', ''];
  }

  /** '2026-12-21' → '12월 3주차 업데이트'. 그 달의 몇째 월요일인지로 센다(주는 늘 월요일이다). */
  function weekTitle(day, T) {
    const t = T || C.T;
    const m = DAY.exec(day || '') && day.split('-');
    return m ? fill(t.weekTitle, { m: Number(m[1]), n: Math.ceil(Number(m[2]) / 7) }) : '';
  }
  /** '2026-12-23' → '12.23'(강의장 화면 오른쪽 위 도장) */
  function stamp(day) {
    const m = DAY.exec(day || '') && day.split('-');
    return m ? `${Number(m[1])}.${Number(m[2])}` : '';
  }

  const fold = s => String(s || '').normalize('NFC').toLowerCase();
  function weekText(w) {
    return [w.verdict.headline, w.verdict.body, w.waste.name, w.waste.why, w.waste.instead, w.recipe.title, w.recipe.when, w.recipe.prompt, ...(w.summary || []), w.revised ? w.revised.note : ''].join('\n');
  }
  /** 낱말 거르기. 띄어 쓴 낱말은 모두 들어 있어야 맞는다. 빈 낱말이면 모두. */
  function filterWeeks(weeks, q) {
    const words = fold(q).split(/\s+/).filter(Boolean);
    if (!words.length) return weeks.slice();
    return weeks.filter(w => { const t = fold(weekText(w)); return words.every(x => t.includes(x)); });
  }
  /** 굵게 할 마디: [{ text, hit }]. 화면은 hit 마디만 <b>로 만들고 글은 textContent로 넣는다. */
  function splitHits(text, q) {
    const s = String(text || '');
    const words = fold(q).split(/\s+/).filter(Boolean);
    if (!words.length) return [{ text: s, hit: false }];
    const f = fold(s);
    const marks = new Array(s.length).fill(false);
    // NFC 대소문자 바꾸기로 길이가 바뀌는 글자는 드물다. 길이가 다르면 굵게 하지 않는다.
    if (f.length !== s.length) return [{ text: s, hit: false }];
    for (const w of words) { let i = f.indexOf(w); while (i !== -1) { for (let j = i; j < i + w.length; j++) marks[j] = true; i = f.indexOf(w, i + w.length); } }
    const out = [];
    for (let i = 0; i < s.length; i++) {
      const last = out[out.length - 1];
      if (last && last.hit === marks[i]) last.text += s[i];
      else out.push({ text: s[i], hit: marks[i] });
    }
    return out;
  }

  /** 이메일(사전예약 쪽과 같은 잣대). */
  function validEmail(s) {
    const v = String(s || '').trim();
    const m = /^([a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64})@((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24})$/i.exec(v);
    if (!m || v.length > 254) return false;
    return !/^\.|\.$|\.\./.test(m[1]);
  }

  /** 들어온 곳(?from): 영소문자 · 숫자 · 하이픈 40자까지만, 아니면 direct. */
  function fromKey(search) {
    const raw = String(new URLSearchParams(search || '').get('from') || '').trim().toLowerCase();
    return /^[a-z0-9][a-z0-9-]{0,39}$/.test(raw) ? raw : 'direct';
  }

  /** 문의 내용 세 줄(설계 「주간 메일 신청」 D4). */
  function buildBody(from) {
    return [C.FORM.marker, C.FORM.consentLine, `들어온 곳: ${from || 'direct'} · 화면 언어 한국어`].join('\n');
  }
  function buildPayload(email, from) {
    const p = new URLSearchParams();
    p.set(C.FORM.email, String(email || '').trim());
    p.set(C.FORM.type, C.FORM.typeValue);
    p.set(C.FORM.body, buildBody(from));
    p.set(C.FORM.consent, C.FORM.consentValue);
    p.set('fvv', '1');
    p.set('pageHistory', '0');
    return p;
  }

  /** 점검표 저장 값 → 고른 id 모음. 모르는 id는 버린다. */
  function readChecks(raw, items) {
    const ids = new Set(items.map(i => i.id));
    try { const v = JSON.parse(raw || '[]'); return new Set(Array.isArray(v) ? v.filter(x => ids.has(x)) : []); } catch (e) { return new Set(); }
  }

  /** 주소의 #k=코드 를 읽는다. 다른 # 조각은 그대로 둔다. */
  function codeFromHash(hash) {
    const m = /(?:^#|&)k=([^&]*)/.exec(String(hash || ''));
    if (!m) return null;
    try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
  }

  function fmtBytes(n) {
    if (!(n > 0)) return '';
    return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`;
  }

  const api = { normalizeCode, codeProblem, hashCode, checkCode, isMonday, validatePatchnotes, validateBook, jsonForScript, pickWeeks, fill, countLabel, fmtDate, dateParts, weekTitle, stamp, filterWeeks, splitHits, validEmail, fromKey, buildBody, buildPayload, readChecks, codeFromHash, fmtBytes };
  if (typeof document === 'undefined') return api;

  /* ───────── 화면 ───────── */

  const T = C.T;
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const narrow = matchMedia('(max-width: 760px)');

  /** 요소 짓기. 글은 textContent로만. */
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    return el;
  }

  const store = (() => {
    try { const k = '__synk_probe'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return localStorage; } catch (e) { return null; }
  })();
  const readJSON = id => { const el = document.getElementById(id); if (!el) return null; try { return JSON.parse(el.textContent); } catch (e) { return null; } };
  const BOOKDATA = readJSON('book-data') || { switches: [], checklist: [], kitHowto: [] };
  const FALLBACK = readJSON('pn-fallback');
  const ASSETS = readJSON('asset-info') || {};

  /* 복사: 클립보드 → 숨은 글 상자 → 안 되면 글을 골라 두고 길게 눌러 달라고 한다. */
  async function copyText(text) {
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; } } catch (e) { /* 다음 길 */ }
    const ta = h('textarea', { 'aria-hidden': 'true', tabindex: '-1', readonly: true, class: 'mn-offscreen' });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }
  function selectAll(el) {
    const r = document.createRange(); r.selectNodeContents(el);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }
  function copyButton(getText, target, label) {
    const b = h('button', { type: 'button', class: 'mn-copy', 'aria-label': label ? `${label} ${T.copy}` : T.copy },
      h('span', { class: 'mn-copy-ic', 'aria-hidden': 'true' }), h('span', { class: 'mn-copy-t', text: T.copy }));
    let timer = 0;
    b.addEventListener('click', async () => {
      const ok = await copyText(getText());
      const t = $('.mn-copy-t', b);
      clearTimeout(timer);
      if (ok) { b.dataset.state = 'done'; t.textContent = T.copied; }
      else { b.dataset.state = 'fail'; t.textContent = T.copyFail; if (target) selectAll(target); }
      live(ok ? T.copied : T.copyFail);
      timer = setTimeout(() => { b.dataset.state = ''; t.textContent = T.copy; }, ok ? 1600 : 3200);
    });
    return b;
  }
  function live(msg) { const el = $('#mn-live'); if (el) { el.textContent = ''; setTimeout(() => { el.textContent = msg; }, 30); } }

  const lightLabel = light => (C.LIGHTS[light] || {}).label || '';
  const lightClass = (base, light) => base + (light === 'change' ? ' is-change' : '');
  function promptBox(text, label) {
    const pre = h('pre', { class: 'mn-prompt', tabindex: '0' });
    pre.textContent = text;
    return h('div', { class: 'mn-promptbox' }, pre, h('div', { class: 'mn-promptbar' }, copyButton(() => text, pre, label)));
  }

  /* ── 이번 주: 강의장 화면 ── */
  // 0 = 한눈에, 1 = 판결, 2 = 헛돈 경보, 3 = 레시피
  const SLIDES = 3;
  function renderSlides(state) {
    const root = $('#slides');
    const w = state.weeks[0];
    const i = Math.max(0, Math.min(SLIDES, state.slide || 0));
    state.slide = i;
    if (!w) { root.replaceChildren(h('div', {}, h('p', { class: 's-t', text: T.empty }))); return; }
    const k = (left, right, leftClass) => h('p', { class: 's-k' }, h('span', { class: leftClass || null, text: left }), h('span', { class: 'mono', text: right }));
    const pos = `${i} / ${SLIDES}`;
    let slide;
    if (i === 0) {
      const row = (n, label, text, cls) => h('li', {}, h('button', { type: 'button', 'data-to': n }, h('b', { class: cls || null, text: label }), h('span', { text })));
      slide = h('div', { class: 's-cover' },
        k(T.screenTag, stamp(w.revised ? w.revised.date : w.published)),
        h('p', { class: 's-t', text: weekTitle(w.week) }),
        h('ol', { class: 's-l' },
          row(1, lightLabel(w.verdict.light), w.verdict.headline, w.verdict.light === 'change' ? 'is-change' : ''),
          row(2, T.waste, w.waste.name),
          row(3, T.recipe, w.recipe.title)));
    } else if (i === 1) {
      slide = h('div', {}, k(lightLabel(w.verdict.light), pos, w.verdict.light === 'change' ? 'is-change' : ''), h('p', { class: 's-t', text: w.verdict.headline }), h('p', { class: 's-d', text: w.verdict.body }));
    } else if (i === 2) {
      slide = h('div', {}, k(T.waste, pos), h('p', { class: 's-t', text: w.waste.name }), h('p', { class: 's-d', text: `${T.wasteInstead} · ${w.waste.instead}` }));
    } else {
      slide = h('div', {}, k(T.recipe, pos), h('p', { class: 's-t', text: w.recipe.title }), h('p', { class: 's-d', text: `${T.recipeWhen} · ${w.recipe.when}` }));
    }
    root.replaceChildren(slide);
    $('#slide-pos').textContent = i === 0 ? T.slideAll : pos;
    const [prev, next] = $$('#slide-ctl button');
    prev.disabled = i === 0; next.disabled = i === SLIDES;
  }
  function goSlide(state, i) { state.slide = Math.max(0, Math.min(SLIDES, i)); renderSlides(state); }

  /* ── 이번 주: 아래 흰 칸(판결 · 헛돈 경보 · 레시피) ── */
  function renderWeek(state) {
    const root = $('#week-body');
    root.replaceChildren();
    const w = state.weeks[0];
    if (!w) { root.append(h('p', { class: 'mn-note', text: T.empty })); return; }
    const meta = h('p', { class: 'mn-meta' },
      h('span', { class: 'num', text: fill(T.updated, { date: fmtDate(w.revised ? w.revised.date : w.published) }) }),
      h('span', { class: 'num', text: countLabel(state.weeks, state.season) }));
    const verdict = h('div', { class: 'mn-wk mn-grid' },
      h('div', {}, h('p', { class: lightClass('mn-lbl', w.verdict.light), text: lightLabel(w.verdict.light) }), meta),
      h('div', {}, h('h3', { class: 'mn-verdict-h', text: w.verdict.headline }), h('p', { class: 'mn-verdict-b', text: w.verdict.body }),
        w.revised ? h('p', { class: 'mn-revised' }, h('span', { class: 'num', text: fill(T.revised, { date: fmtDate(w.revised.date) }) }), w.revised.note) : null));
    const waste = h('div', { class: 'mn-wk mn-grid mn-waste' },
      h('p', { class: 'mn-lbl', text: T.waste }),
      h('div', {}, h('h3', { text: w.waste.name }),
        h('dl', { class: 'mn-dl' }, h('dt', { text: T.wasteWhy }), h('dd', { text: w.waste.why }), h('dt', { text: T.wasteInstead }), h('dd', { text: w.waste.instead }))));
    const recipe = h('div', { class: 'mn-wk mn-grid mn-recipe' },
      h('p', { class: 'mn-lbl', text: T.recipe }),
      h('div', {}, h('h3', { text: w.recipe.title }),
        h('p', { class: 'mn-when' }, h('span', { class: 'mn-when-k', text: T.recipeWhen }), w.recipe.when),
        promptBox(w.recipe.prompt, w.recipe.title)));
    root.append(verdict, waste, recipe);
    if (state.stale) root.prepend(h('p', { class: 'mn-note mn-stale', role: 'status', text: T.stale }));
  }

  /* ── 지난 주 ── */
  function hitsInto(el, text, q) {
    for (const part of splitHits(text, q)) el.append(part.hit ? h('b', { text: part.text }) : document.createTextNode(part.text));
    return el;
  }
  function weekDetail(w, q) {
    const box = h('div', { class: 'mn-detail' });
    box.append(hitsInto(h('p', { class: 'mn-detail-b' }), w.verdict.body, q));
    if (w.revised) box.append(h('p', { class: 'mn-revised' }, h('span', { class: 'num', text: fill(T.revised, { date: fmtDate(w.revised.date) }) }), hitsInto(h('span'), w.revised.note, q)));
    box.append(
      h('div', { class: 'mn-sub-wk mn-waste' }, h('p', { class: 'mn-lbl', text: T.waste }), hitsInto(h('h4'), w.waste.name, q),
        h('dl', { class: 'mn-dl' }, h('dt', { text: T.wasteWhy }), hitsInto(h('dd'), w.waste.why, q), h('dt', { text: T.wasteInstead }), hitsInto(h('dd'), w.waste.instead, q))),
      h('div', { class: 'mn-sub-wk mn-recipe' }, h('p', { class: 'mn-lbl', text: T.recipe }), hitsInto(h('h4'), w.recipe.title, q),
        h('p', { class: 'mn-when' }, h('span', { class: 'mn-when-k', text: T.recipeWhen }), hitsInto(h('span'), w.recipe.when, q)),
        promptBox(w.recipe.prompt, w.recipe.title)));
    return box;
  }
  function renderArchive(state) {
    const list = $('#archive-list');
    const q = $('#archive-q').value;
    const past = state.weeks.slice(1);
    const shown = filterWeeks(past, q);
    $('#archive-count').textContent = fill(T.weeksCount, { n: shown.length });
    list.replaceChildren();
    if (!past.length) { list.append(h('li', { class: 'mn-note', text: T.empty })); return; }
    if (!shown.length) { list.append(h('li', { class: 'mn-note', text: T.noMatch })); return; }
    for (const w of shown) {
      const [mo, da] = dateParts(w.week);
      const id = `wk-${w.week}`;
      const open = state.open.has(w.week);
      const btn = h('button', { type: 'button', class: 'mn-row-btn', 'aria-expanded': String(open), 'aria-controls': id },
        h('span', { class: lightClass('mn-row-light', w.verdict.light), text: lightLabel(w.verdict.light) }),
        hitsInto(h('span', { class: 'mn-row-h' }), w.verdict.headline, q),
        h('span', { class: 'mn-row-tog', 'aria-hidden': 'true' }));
      btn.addEventListener('click', () => { if (state.open.has(w.week)) state.open.delete(w.week); else state.open.add(w.week); renderArchive(state); $(`[aria-controls="${id}"]`).focus(); });
      const li = h('li', { class: 'mn-row' + (open ? ' is-open' : '') },
        h('time', { class: 'mn-row-date num', datetime: w.week }, h('span', { text: mo }), h('span', { text: da })),
        h('div', { class: 'mn-row-main' }, btn, open ? Object.assign(weekDetail(w, q), { id }) : h('div', { id, hidden: true })));
      list.append(li);
    }
  }

  /* ── 젤리 탭(AI 강의 쪽 솔리오 단락과 같은 판) ── */
  function jellyTabs(bar, tabs, onPick) {
    const jelly = h('span', { class: 'jelly', 'aria-hidden': 'true' });
    bar.prepend(jelly);
    bar.classList.add('on');
    let at = null;
    const place = (b, move) => {
      const to = { x: b.offsetLeft, w: b.offsetWidth };
      const end = [`translateX(${to.x}px)`, to.w + 'px'];
      if (move && at && !still && jelly.animate && (at.x !== to.x || at.w !== to.w)) {
        const r = to.x > at.x, L = (a, c, t) => a + (c - a) * t;
        const l = r ? L(at.x, to.x, 0.22) : L(at.x, to.x, 0.78), rr = r ? L(at.x + at.w, to.x + to.w, 0.78) : L(at.x + at.w, to.x + to.w, 0.22);
        jelly.animate([{ transform: `translateX(${at.x}px) scaleY(1)`, width: at.w + 'px' }, { transform: `translateX(${l}px) scaleY(.88)`, width: (rr - l) + 'px', offset: 0.45 },
          { transform: `translateX(${to.x}px) scaleY(1.05)`, width: to.w + 'px', offset: 0.78 }, { transform: `translateX(${to.x}px) scaleY(1)`, width: to.w + 'px' }], { duration: 480, easing: 'cubic-bezier(.3,.7,.25,1)' });
      }
      jelly.style.transform = end[0]; jelly.style.width = end[1]; at = to;
    };
    const pick = (b, focus) => {
      tabs.forEach(t => { const on = t === b; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
      place(b, true); onPick(b);
      if (focus) b.focus();
      b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: still ? 'auto' : 'smooth' });
    };
    tabs.forEach((b, i) => {
      b.addEventListener('click', () => pick(b));
      b.addEventListener('keydown', e => {
        if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); pick(tabs[e.key === 'Home' ? 0 : tabs.length - 1], true); return; }
        const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (k) { e.preventDefault(); pick(tabs[(i + k + tabs.length) % tabs.length], true); }
      });
    });
    const edge = () => { bar.classList.toggle('more-l', bar.scrollLeft > 2); bar.classList.toggle('more-r', bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 2); };
    bar.addEventListener('scroll', edge, { passive: true });
    const first = tabs.find(t => t.getAttribute('aria-selected') === 'true') || tabs[0];
    requestAnimationFrame(() => { place(first, false); edge(); });
    addEventListener('resize', () => { const cur = tabs.find(t => t.getAttribute('aria-selected') === 'true'); if (cur) place(cur, false); edge(); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { const cur = tabs.find(t => t.getAttribute('aria-selected') === 'true'); if (cur) place(cur, false); });
    return { pick };
  }

  /* ── 스타터 킷 ── */
  async function renderKit() {
    const root = $('#kit-body');
    const zip = $('#kit-zip');
    if (ASSETS.zipBytes) $('#kit-size').textContent = fmtBytes(ASSETS.zipBytes);
    zip.setAttribute('href', ASSETS.zip || C.KIT.file);
    zip.setAttribute('download', C.KIT.downloadName);
    const how = $('#kit-howto');
    how.replaceChildren(...(BOOKDATA.kitHowto || []).map(line => h('li', { text: line })));
    root.replaceChildren(h('p', { class: 'mn-note', role: 'status', text: T.kitLoading }));
    let kit = null;
    try {
      const r = await fetch(ASSETS.kit || 'data/kit.json', { cache: 'no-cache' });
      if (r.ok) kit = await r.json();
    } catch (e) { kit = null; }
    if (!kit || !Array.isArray(kit.files) || !kit.files.length) { root.replaceChildren(h('p', { class: 'mn-note', role: 'status', text: T.kitFail })); return; }
    const files = kit.files;
    const bar = h('div', { class: 'tour-tabs mn-tabs', role: 'tablist', 'aria-label': T.kitTabs });
    const tabs = files.map((f, i) => h('button', { type: 'button', role: 'tab', id: `kt-${i}`, 'aria-selected': String(i === 0), 'aria-controls': 'kit-panel', tabindex: i === 0 ? '0' : '-1', class: 'num' }, f.name));
    bar.append(...tabs);
    const pre = h('pre', { class: 'mn-file', tabindex: '0' });
    const panel = h('div', { id: 'kit-panel', role: 'tabpanel', 'aria-labelledby': 'kt-0', class: 'mn-filepanel' }, pre);
    let cur = files[0];
    const show = b => { const i = tabs.indexOf(b); cur = files[i]; pre.textContent = cur.text; panel.setAttribute('aria-labelledby', b.id); };
    const head = h('div', { class: 'mn-filehead' }, bar, copyButton(() => cur.text, pre, null));
    root.replaceChildren(h('div', { class: 'mn-filebox' }, head, panel));
    show(tabs[0]);
    jellyTabs(bar, tabs, show);
  }

  /* ── 지휘 스위치 ── */
  function renderSwitches() {
    const root = $('#switches-body');
    root.replaceChildren();
    const groups = [];
    for (const s of BOOKDATA.switches || []) { let g = groups.find(x => x.name === s.group); if (!g) groups.push(g = { name: s.group, items: [] }); g.items.push(s); }
    for (const g of groups) {
      root.append(h('h3', { class: 'mn-group', text: g.name }));
      root.append(h('ul', { class: 'mn-switches' }, ...g.items.map(s => h('li', { class: 'mn-switch' },
        h('h4', { text: s.name }),
        h('p', { class: 'mn-when' }, h('span', { class: 'mn-when-k', text: T.switchWhen }), ' ', s.when),
        promptBox(s.prompt, s.name)))));
    }
  }

  /* ── 발행 전 점검 ── */
  function renderChecklist() {
    const items = BOOKDATA.checklist || [];
    const root = $('#check-body');
    const read = () => readChecks(store ? store.getItem(C.STORE.checklist) : null, items);
    let done = read();
    const status = h('p', { class: 'mn-remain', role: 'status' });
    const list = h('ul', { class: 'mn-checks' });
    const save = () => { if (store) try { store.setItem(C.STORE.checklist, JSON.stringify([...done])); } catch (e) { /* 저장 못 함 */ } };
    const paint = () => {
      const n = items.length - done.size;
      status.replaceChildren(n ? h('span', { class: 'num', text: fill(T.remaining, { n }) }) : h('span', { text: T.allDone }));
      $$('li', list).forEach(li => li.classList.toggle('is-done', done.has(li.dataset.id)));
    };
    for (const it of items) {
      const id = `ck-${it.id}`;
      const box = h('input', { type: 'checkbox', id });
      box.checked = done.has(it.id);
      box.addEventListener('change', () => { if (box.checked) done.add(it.id); else done.delete(it.id); save(); paint(); });
      list.append(h('li', { 'data-id': it.id }, box, h('label', { for: id, text: it.text })));
    }
    const reset = h('button', { type: 'button', class: 'mn-textbtn', text: T.reset });
    reset.addEventListener('click', () => { done = new Set(); save(); $$('input', list).forEach(b => { b.checked = false; }); paint(); $('input', list) && $('input', list).focus(); });
    root.replaceChildren(list, h('div', { class: 'mn-checkfoot' }, status, reset));
    paint();
  }

  /* ── 주간 메일 ── */
  function renderMail() {
    const root = $('#mail-body');
    if (!C.MAIL.open) { root.replaceChildren(h('p', { class: 'mn-note', text: T.mailOff })); return; }
    const from = fromKey(location.search);
    const err = h('p', { class: 'mn-err', id: 'mail-err', role: 'alert' });
    const email = h('input', { id: 'mail-email', type: 'email', inputmode: 'email', autocomplete: 'email', maxlength: '254', placeholder: T.emailPlaceholder, required: true, 'aria-describedby': 'mail-err' });
    const consent = h('input', { id: 'mail-consent', type: 'checkbox', required: true });
    const send = h('button', { type: 'submit', class: 'go arr', text: T.send });
    const form = h('form', { class: 'mn-mail', novalidate: true },
      h('p', { class: 'mn-lead', text: T.mailLead }),
      h('label', { for: 'mail-email', class: 'mn-label', text: T.email }), email,
      h('p', { class: 'mn-privacy' }, T.mailPrivacy, ' ', h('a', { href: '/privacy/#ai-manual-weekly', target: '_blank', rel: 'noopener', text: T.privacyLink })),
      h('label', { class: 'mn-consent' }, consent, h('span', { text: T.consent })),
      err, send);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      err.textContent = '';
      if (!validEmail(email.value) || !email.checkValidity()) { err.textContent = T.errEmail; email.focus(); return; }
      if (!consent.checked) { err.textContent = T.errConsent; consent.focus(); return; }
      send.disabled = true; send.textContent = T.sending;
      try {
        await fetch(C.FORM.action, { method: 'POST', mode: 'no-cors', body: buildPayload(email.value, from) });
        root.replaceChildren(h('p', { class: 'mn-done', role: 'status', text: fill(T.done, { email: email.value.trim() }) }));
      } catch (x) {
        err.textContent = T.errSend; send.disabled = false; send.textContent = T.send;
      }
    });
    root.replaceChildren(form);
  }

  /* ── 문턱 ── */
  function savedHash() {
    if (!store) return null;
    try { const v = JSON.parse(store.getItem(C.STORE.reader) || 'null'); return v && C.READER.hashes.includes(v.h) ? v.h : null; } catch (e) { return null; }
  }
  function remember(hash) {
    if (!store) return false;
    try { store.setItem(C.STORE.reader, JSON.stringify({ h: hash, at: new Date().toISOString().slice(0, 10) })); return true; } catch (e) { return false; }
  }

  let unlocked = false;
  async function unlock(opts) {
    if (unlocked) return;
    unlocked = true;
    const gate = $('#gate');
    const book = $('#book');
    const slides = $('#slides');
    document.body.classList.add('is-open');
    book.hidden = false;
    $('#gate-note').hidden = true;
    // 저장된 코드로 바로 열 때는 문턱을 그리지 않는다. 코드를 넣어 열 때만 강의장 화면의 코드 칸이 0.24초 접힌다(들어왔음을 안다).
    const showSlides = () => { gate.hidden = true; slides.hidden = false; $('#slide-ctl').hidden = false; };
    if (still || !(opts && opts.focus)) showSlides();
    else { gate.classList.add('is-leaving'); setTimeout(showSlides, 240); }
    const state = { weeks: [], season: null, stale: true, open: new Set(), slide: 0 };
    const fallbackWeek = FALLBACK && FALLBACK.week ? FALLBACK : null;
    let fetched = null;
    try {
      const r = await fetch(ASSETS.patch || 'data/patchnotes.json', { cache: 'no-cache' });
      if (r.ok) fetched = await r.json();
    } catch (e) { fetched = null; }
    Object.assign(state, pickWeeks(fetched, fallbackWeek));
    renderSlides(state);
    renderWeek(state);
    $('#slide-ctl').addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) goSlide(state, state.slide + Number(b.dataset.go)); });
    slides.addEventListener('click', e => { const b = e.target.closest('[data-to]'); if (b) goSlide(state, Number(b.dataset.to)); });
    // 방향키: 강의장(위 검은 칸)에 초점이 있거나 아무 데도 없을 때만 넘긴다. 킷 탭 · 입력 칸의 방향키는 건드리지 않는다.
    addEventListener('keydown', e => {
      if (e.altKey || e.ctrlKey || e.metaKey || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
      const a = document.activeElement;
      if (a && a !== document.body && !a.closest('.mn-top')) return;
      if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) return;
      goSlide(state, state.slide + (e.key === 'ArrowRight' ? 1 : -1));
    });
    $('#archive-q').addEventListener('input', () => renderArchive(state));
    renderArchive(state);
    renderSwitches();
    renderChecklist();
    renderMail();
    renderKit();
    if (opts && opts.noStore) $('#week-body').prepend(h('p', { class: 'mn-note', role: 'status', text: T.noStore }));
    // 구역 주소(#kit 따위)로 왔으면 그 구역으로, 아니면 강의장 화면에 초점을 둔다(맨 위에서 이번 주가 바로 보인다).
    const target = location.hash && /^#(week|archive|kit|switches|check|mail)$/.test(location.hash) ? $(location.hash) : null;
    if (target) { const hd = $('h2', target); if (hd) { hd.tabIndex = -1; hd.focus({ preventScroll: true }); } target.scrollIntoView({ block: 'start' }); }
    else if (opts && opts.focus) setTimeout(() => slides.focus({ preventScroll: true }), still ? 0 : 250);
    watchToc();
  }

  function gateMessage(msg) { const el = $('#code-err'); el.textContent = msg; }
  async function tryCode(raw, fromLink) {
    const btn = $('#code-go');
    const p = codeProblem(raw);
    if (p) {
      if (!fromLink) gateMessage(p.kind === 'char' ? fill(T.codeBadChar, { ch: p.ch }) : fill(T.codeShort, { n: p.n }));
      return false;
    }
    btn.disabled = true; btn.textContent = T.opening; btn.classList.remove('arr');
    let hash = null;
    try { hash = await checkCode(raw); } catch (e) { gateMessage(T.noCrypto); btn.disabled = false; btn.textContent = T.open; btn.classList.add('arr'); return false; }
    btn.disabled = false; btn.textContent = T.open; btn.classList.add('arr');
    if (!hash) { if (!fromLink) gateMessage(T.codeWrong); return false; }
    const kept = remember(hash);
    gateMessage('');
    await unlock({ focus: true, noStore: !kept });
    return true;
  }

  /* 차례: 지금 읽는 구역을 굵게. 열리기 전에는 잠긴 구역을 누르면 코드 칸으로 간다. */
  let tocWatched = false;
  function watchToc() {
    if (tocWatched || !('IntersectionObserver' in window)) return;
    tocWatched = true;
    const links = $$('.mn-toc a');
    const io = new IntersectionObserver(es => {
      for (const e of es) if (e.isIntersecting) links.forEach(a => a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + e.target.id));
    }, { rootMargin: '-30% 0px -60% 0px' });
    $$('#book > section').forEach(s => io.observe(s));
  }

  function init() {
    const form = $('#gate-form');
    form.addEventListener('submit', e => { e.preventDefault(); tryCode($('#code').value, false); });
    $('#code').addEventListener('input', () => gateMessage(''));
    if (/KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\//i.test(navigator.userAgent)) $('#inapp').hidden = false;
    // 책의 QR · 링크: #k=코드. 읽고 나면 주소에서 지운다(서버로 가지 않는 조각이지만 화면 주소에 남기지 않는다).
    const linkCode = codeFromHash(location.hash);
    if (linkCode !== null) {
      history.replaceState(null, '', location.pathname + location.search);
      $('#code').value = linkCode;
      tryCode(linkCode, false);
      return;
    }
    if (savedHash()) unlock({ focus: false });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  return api;
});
