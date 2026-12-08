/* SYNK PATH 사전예약: 화면 동작.
 * 원본: SYNK-appsscript/experiences/path-reserve/app.mjs (공개 주소 https://synk.im/reserve/path/)
 * 하는 일: 화면 언어 고르기(?lang, 없으면 기기 언어가 한국어면 한국어, 아니면 영어), 들어온 곳(?from), 사전예약 보내기.
 * 보내기: 홈페이지 문의 구글 폼(copy.mjs FORM)의 formResponse에 바로 보낸다(no-cors라 응답을 못 읽는다. 요청이 끝나면 접수로 본다).
 * 문의 내용(받는 쪽 website-inquiry-registration.mjs의 app-reserve가 이 꼴만 사전예약으로 센다):
 *   [SYNK 사전예약]
 *   관심: 유학 · 취업
 *   들어온 곳: <from> · 화면 언어 한국어|영어
 *   다시 등록: ...   (이메일을 고쳐 다시 보낸 때만)
 * 기록: 이 기기에는 아무것도 남기지 않는다.
 */
import { FORM, INTERESTS, LANGS, COPY } from './copy.mjs?v=2';

export const PUBLIC_URL = 'https://synk.im/reserve/path/';
export const DEFAULT_FROM = 'path-reserve';
export const MIN_FILL_MS = 2000;
// 받는 쪽 관심 줄의 구분 글자(화면에는 쓰지 않는다).
const JOIN = ' · ';

/** 화면 언어: ?lang=ko|en이 먼저, 없으면 기기 언어가 ko로 시작하면 한국어, 아니면 영어. */
export function pickLang(search, navLangs) {
  const q = new URLSearchParams(search || '').get('lang');
  if (q && LANGS.includes(q)) return q;
  for (const raw of navLangs || []) {
    const x = String(raw || '').toLowerCase();
    if (x === 'ko' || x.startsWith('ko-')) return 'ko';
  }
  return 'en';
}

/** 들어온 곳(?from): 영소문자, 숫자, 하이픈 40자까지만 받고, 아니면 path-reserve. */
export function fromKey(search) {
  const raw = String(new URLSearchParams(search || '').get('from') || '').trim().toLowerCase();
  return /^[a-z0-9][a-z0-9-]{0,39}$/.test(raw) ? raw : DEFAULT_FROM;
}

/** 이메일: 구글 폼과 <input type="email">이 거절할 꼴을 미리 막는다. */
export function validEmail(s) {
  const v = String(s || '').trim();
  const m = /^([a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64})@((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,24}|xn--[a-z0-9]{2,59}))$/i.exec(v);
  if (!m || v.length > 254) return false;
  return !/^\.|\.$|\.\./.test(m[1]);
}

/** 고른 관심 칸을 INTERESTS 순서대로, 아는 것만 남긴다. */
export function pickedInterests(interests) {
  const set = new Set(interests || []);
  return INTERESTS.filter((i) => set.has(i.id));
}

/** 보내기 전 확인. 맞으면 null, 아니면 copy의 오류 글 키. */
export function validate({ interests, email, consent, openedAt, now } = {}) {
  if (!pickedInterests(interests).length) return 'errInterest';
  if (!validEmail(email)) return 'errEmail';
  if (!consent) return 'errConsent';
  if (typeof openedAt === 'number' && typeof now === 'number' && now - openedAt < MIN_FILL_MS) return 'errTooFast';
  return null;
}

/** 문의 내용 본문. */
export function buildBody({ interests, from, lang, resubmit, prevEmail, email } = {}) {
  const picked = pickedInterests(interests).map((i) => i.record);
  const src = /^[a-z0-9][a-z0-9-]{0,39}$/.test(String(from || '')) ? from : DEFAULT_FROM;
  const lines = [
    FORM.marker,
    `관심: ${picked.join(JOIN)}`,
    `들어온 곳: ${src}${JOIN}화면 언어 ${lang === 'en' ? '영어' : '한국어'}`,
  ];
  if (resubmit) {
    const prev = String(prevEmail || '').trim();
    const same = !prev || prev.toLowerCase() === String(email || '').trim().toLowerCase();
    lines.push(`다시 등록: 앞서 ${same ? '같은 이메일' : prev}로 보낸 사전예약을 고쳐 다시 보냄(앞 등록은 버림)`);
  }
  return lines.join('\n');
}

/** 구글 폼에 보낼 값. */
export function buildPayload(v = {}) {
  const p = new URLSearchParams();
  p.set(FORM.email, String(v.email || '').trim());
  p.set(FORM.type, FORM.typeValue);
  p.set(FORM.body, buildBody({ ...v, email: String(v.email || '').trim() }));
  p.set(FORM.consent, FORM.consentValue);
  return p;
}

/** 친구에게 보낼 주소. */
export function shareUrl(lang, base = PUBLIC_URL) {
  const u = new URL(base);
  u.search = '';
  u.searchParams.set('from', 'friend');
  u.searchParams.set('lang', LANGS.includes(lang) ? lang : 'ko');
  return u.toString();
}

/** 완료 글을 이메일 앞과 뒤로 나눈다(이메일은 textContent로 따로 넣는다). */
export function doneText(lang) {
  const t = (COPY[lang] || COPY.ko).doneBody;
  const i = t.indexOf('{email}');
  return i < 0 ? { before: t, after: '' } : { before: t.slice(0, i), after: t.slice(i + '{email}'.length) };
}

/* ---------- 화면 ---------- */

function mount(doc, win) {
  const $ = (id) => doc.getElementById(id);
  const form = $('form');
  if (!form) return;
  const state = {
    lang: pickLang(win.location.search, win.navigator.languages || [win.navigator.language]),
    from: fromKey(win.location.search),
    openedAt: Date.now(),
    sending: false,
    resubmit: false,
    prevEmail: '',
    lastEmail: '',
  };
  const live = $('live');
  const say = (msg) => { if (live) { live.textContent = ''; win.setTimeout(() => { live.textContent = msg; }, 30); } };
  const T = () => COPY[state.lang];

  function apply() {
    const t = T();
    doc.documentElement.lang = t.htmlLang;
    doc.title = t.title;
    for (const el of doc.querySelectorAll('[data-t]')) {
      const k = el.getAttribute('data-t');
      if (k in t) el.textContent = t[k];
    }
    for (const el of doc.querySelectorAll('[data-t-attr]')) {
      for (const pair of el.getAttribute('data-t-attr').split(';')) {
        const [attr, k] = pair.split(':').map((s) => s.trim());
        if (attr && k in t) el.setAttribute(attr, t[k]);
      }
    }
    for (const el of doc.querySelectorAll('[data-href-en]')) {
      const target = state.lang === 'en' ? el.getAttribute('data-href-en') : el.getAttribute('data-href-ko');
      if (target) el.setAttribute('href', target);
    }
    for (const b of doc.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', String(b.getAttribute('data-lang') === state.lang));
    if (state.lastEmail) fillDone(state.lastEmail);
    const shareOut = $('share-state');
    if (shareOut && shareOut.dataset.mode === 'copied') shareOut.textContent = t.copied;
    else if (shareOut && shareOut.dataset.mode === 'url') shareOut.textContent = shareUrl(state.lang);
    const err = $('send-error');
    if (err && err.dataset.key) err.textContent = t[err.dataset.key] || '';
    const sub = $('f-submit');
    if (sub) sub.textContent = state.sending ? t.sending : t.submit;
  }

  function fillDone(email) {
    const body = $('done-body');
    const { before, after } = doneText(state.lang);
    const span = doc.createElement('span');
    span.className = 'pr-mail';
    span.textContent = email;
    body.replaceChildren(doc.createTextNode(before), span, doc.createTextNode(after));
  }

  function showError(key, field, focusTarget = field) {
    const err = $('send-error');
    err.dataset.key = key || '';
    err.textContent = key ? T()[key] : '';
    err.hidden = !key;
    for (const el of form.querySelectorAll('[aria-invalid]')) el.removeAttribute('aria-invalid');
    if (field) field.setAttribute('aria-invalid', 'true');
    if (focusTarget && typeof focusTarget.focus === 'function') focusTarget.focus();
    if (key) say(T()[key]);
  }

  function values() {
    return {
      interests: [...form.querySelectorAll('input[name="interest"]:checked')].map((i) => i.value),
      email: $('f-email').value.trim(),
      consent: $('f-consent').checked,
      from: state.from,
      lang: state.lang,
      resubmit: state.resubmit,
      prevEmail: state.prevEmail,
    };
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (state.sending) return;
    const v = values();
    const key = validate({ ...v, openedAt: state.openedAt, now: Date.now() });
    if (key) {
      if (key === 'errInterest') {
        showError(key, $('interests'), form.querySelector('input[name="interest"]'));
      } else {
        const field = key === 'errEmail' ? $('f-email') : key === 'errConsent' ? $('f-consent') : null;
        showError(key, field);
      }
      return;
    }
    showError(null);
    state.sending = true;
    const sub = $('f-submit');
    sub.disabled = true;
    sub.textContent = T().sending;
    try {
      await win.fetch(FORM.action, { method: 'POST', mode: 'no-cors', body: buildPayload(v) });
      state.lastEmail = v.email;
      fillDone(v.email);
      form.hidden = true;
      $('done').hidden = false;
      const shareOut = $('share-state');
      shareOut.dataset.mode = '';
      shareOut.textContent = '';
      $('done-title').focus();
      say(T().doneTitle);
    } catch {
      showError('errSend');
    } finally {
      state.sending = false;
      sub.disabled = false;
      sub.textContent = T().submit;
    }
  });

  $('again').addEventListener('click', () => {
    state.resubmit = true;
    state.prevEmail = state.lastEmail;
    state.openedAt = Date.now();
    showError(null);
    const shareOut = $('share-state');
    shareOut.dataset.mode = '';
    shareOut.textContent = '';
    $('f-consent').checked = false;
    $('done').hidden = true;
    form.hidden = false;
    $('f-email').focus();
    if (typeof $('f-email').select === 'function') $('f-email').select();
  });

  $('share').addEventListener('click', async () => {
    const url = shareUrl(state.lang);
    const out = $('share-state');
    const t = T();
    if (win.navigator.share) {
      try { await win.navigator.share({ title: t.title, text: t.shareText, url }); return; }
      catch (err) { if (err && err.name === 'AbortError') return; }
    }
    try {
      await win.navigator.clipboard.writeText(url);
      out.dataset.mode = 'copied';
      out.textContent = t.copied;
      say(t.copied);
    } catch {
      out.dataset.mode = 'url';
      out.textContent = url;
    }
  });

  for (const b of doc.querySelectorAll('[data-lang]')) {
    b.addEventListener('click', () => {
      state.lang = b.getAttribute('data-lang');
      const u = new URL(win.location.href);
      u.searchParams.set('lang', state.lang);
      win.history.replaceState(null, '', u.pathname + u.search + u.hash);
      apply();
    });
  }

  apply();
  doc.documentElement.classList.add('js');
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') mount(document, window);
