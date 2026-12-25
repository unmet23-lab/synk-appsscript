/* SYNK 사전예약 — 화면 동작.
 * 원본: SYNK-appsscript/experiences/synk-reserve/src/app.js
 * 하는 일: 화면 언어 고르기(?lang → 다른 SYNK 앱에서 고르신 말 → 기기 언어 → 영어), 들어온 곳(?from), 철수한 TOPIK 4급 반에서 온 사람에게 안내(?notice=topik4), 사전예약 보내기.
 * 첫 화면(12-07 두 칸 판): 홈의 세 칸 짜임 그대로 SYNK WORLD · 몽글 앱 두 칸. 칸을 누르면 아래 폼으로 내려가며 그 앱이 골라진다.
 *   몽글 칸의 간판 불은 화면에 보일 때만 켜지고, 움직임 줄이기면 다 켜진 모습만 둔다. WORLD 칸은 드라마 촬영 장면 한 장이다.
 * 보내기: 홈페이지 문의 구글 폼(copy.js FORM)의 formResponse에 바로 보낸다(no-cors라 응답을 못 읽는다 — 요청이 끝나면 접수로 본다).
 *   그래서 이메일은 폼보다 깐깐하게 미리 보고, 완료 판에 「다시 적기」와 문의 주소를 둔다.
 * 문의 내용(받는 쪽 website-inquiry-registration.mjs의 app-reserve가 이 꼴만 「사전예약」으로 세고, 관심 줄의 앱 이름으로 앱마다 따로 센다):
 *   [SYNK 사전예약]
 *   관심: 몽글 앱 · SYNK WORLD   (고른 앱. 솔리오 쪽은 「솔리오」)
 *   들어온 곳: <from> · 화면 언어 한국어|영어|몽골어
 *   다시 등록: …                 (이메일을 고쳐 다시 보낸 때만)
 * 폼 상태: 새 접수 폼(form) · 이메일 정정 폼(fix) · 완료 판(done) 셋이고, 전환은 모두 enter() 하나를 거친다. 보내기 직전에는 요청이
 *   접수 기록과 맞는지 다시 본다(설계 검토 reserve-live-final-20261209).
 * 기록: 적으신 것과 솔리오에게 하신 대답은 이 기기에 남기지 않는다. 화면 언어만 주소와, SYNK 앱들이 함께 쓰는 상자(play-common/me)에 남긴다.
 * 솔리오 쪽(/reserve/solio/, <html data-page="solio"> — 11-30): 같은 폼 · 같은 동작에 copy.js SOLIO 글을 얹는다.
 *   관심은 고르기 칸 없이 「솔리오」 하나로 보내고, 화면 언어는 한국어 · 영어만 둔다(몽골어 기기는 영어로 연다).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./copy.js'));
  else root.SynkReserve = factory(root.SynkReserveCopy);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (C) {
  'use strict';

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // 몽골어 서수 「2-р」와 「TOPIK-ийн」처럼 숫자 · 라틴 낱말에 붙은 키릴 어미가 하이픈에서 갈리지 않게 묶는다.
  // 「수집·이용」처럼 「·」로 이은 말도 한 덩어리로(/ub/ keepDots와 같은 규칙, 11-23 검수).
  const keep = s => esc(s)
    .replace(/\(TOPIK [^()]{1,8}\)/g, m => `<span class="nw">${m}</span>`)
    .replace(/[^\s·]+(?:·[^\s·]+)+/g, m => `<span class="nw">${m}</span>`)
    .replace(/(?:\d+|[A-Za-z]+)-[а-яёөүА-ЯЁӨҮ]+/g, m => `<span class="nw">${m}</span>`);

  /** 화면 언어: ?lang이 먼저, 없으면 기기 언어(몽골어 → 몽골어, 한국어 → 한국어), 아니면 영어. */
  function pickLang(search, navLangs) {
    const q = new URLSearchParams(search || '').get('lang');
    if (q && C.LANGS.includes(q)) return q;
    for (const raw of navLangs || []) {
      const x = String(raw || '').toLowerCase();
      if (x === 'mn' || x.startsWith('mn-')) return 'mn';
      if (x === 'ko' || x.startsWith('ko-')) return 'ko';
    }
    return 'en';
  }

  /** 들어온 곳(?from): 영소문자 · 숫자 · 하이픈 40자까지만 받고, 아니면 direct. */
  function fromKey(search) {
    const raw = String(new URLSearchParams(search || '').get('from') || '').trim().toLowerCase();
    return /^[a-z0-9][a-z0-9-]{0,39}$/.test(raw) ? raw : 'direct';
  }

  /** 이메일: 구글 폼과 <input type="email">이 거절할 꼴을 미리 막는다. @ 앞은 브라우저와 같은 ASCII 글자만 받는다
   * (한글 · 키릴이 섞이면 checkValidity와 판정이 어긋나 오류 줄이 사라졌다 다시 뜬다 — 11-23 검수). */
  function validEmail(s) {
    const v = String(s || '').trim();
    const m = /^([a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64})@((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24})$/i.exec(v);
    if (!m || v.length > 254) return false;
    return !/^\.|\.$|\.\./.test(m[1]);
  }

  /** 쪽: <html data-page="solio">면 솔리오 사전예약 쪽, 아니면 SYNK 사전예약 쪽. */
  function pageOf(attr) { return attr === 'solio' ? 'solio' : 'main'; }
  /** 솔리오 쪽에는 몽골어 글이 없어 영어로 연다. */
  function pageLang(lang, page) { return page === 'solio' && lang === 'mn' ? 'en' : lang; }
  /** 화면 글: 솔리오 쪽은 그 언어 글 위에 SOLIO 글을 얹는다. */
  function copyFor(lang, page) { return page === 'solio' && C.SOLIO[lang] ? Object.assign({}, C[lang], C.SOLIO[lang]) : C[lang]; }

  /** 보낼 관심: 솔리오 쪽은 늘 솔리오 하나, 사전예약 쪽은 고른 칸(몽글 앱 · SYNK WORLD · 둘 다)의 앱들. */
  function interestsFor(page, pick) { return page === 'solio' ? ['solio'] : Object.prototype.hasOwnProperty.call(C.PICKS, pick) ? C.PICKS[pick].slice() : []; }
  /** 메인 사전예약 쪽(/reserve/)에 노출되는 관심 목록(12-08: 솔리오 앱 제외, 두 앱만 노출). */
  function visibleInterests() { return C.INTERESTS.filter(o => !o.mainHidden); }

  function validate(v) {
    const err = {};
    if (v.needApp && !(v.interests && v.interests.length)) err.app = 'errApp';
    if (!validEmail(v.email)) err.email = 'errEmail';
    if (v.consent !== true) err.consent = 'errConsent';
    return err;
  }

  /** 고른 관심 → 「몽글 앱 · SYNK WORLD」. 목록 순서를 따르고 모르는 값은 버린다. 하나도 없으면 「(안 고름)」. */
  function interestRecord(ids) {
    const set = new Set(ids || []);
    const picked = C.INTERESTS.filter(x => set.has(x.id)).map(x => x.record);
    return picked.length ? picked.join(' · ') : '(안 고름)';
  }

  function buildBody(v) {
    const lines = [
      C.FORM.marker,
      `관심: ${interestRecord(v.interests)}`,
      `들어온 곳: ${v.from || 'direct'} · 화면 언어 ${(C[v.lang] || C.en).record}`,
    ];
    // 앞 응답과 짝지을 수 있게 앞서 보낸 이메일을 적는다(/ub/와 같은 꼴). 셀 때와 출시 안내 때 앞 등록을 버린다.
    if (v.resubmit) {
      const prev = String(v.prevEmail || '').trim();
      const same = !prev || prev.toLowerCase() === String(v.email || '').trim().toLowerCase();
      lines.push(`다시 등록: 앞서 ${same ? '같은 이메일' : prev}로 보낸 사전예약을 고쳐 다시 보냄(앞 등록은 버림)`);
    }
    return lines.join('\n');
  }

  function buildPayload(v) {
    const p = new URLSearchParams();
    p.set(C.FORM.email, String(v.email || '').trim());
    p.set(C.FORM.type, C.FORM.typeValue);
    p.set(C.FORM.body, buildBody(v));
    p.set(C.FORM.consent, C.FORM.consentValue);
    p.set('fvv', '1');
    p.set('pageHistory', '0');
    return p;
  }

  /** 친구에게 보낼 주소 — 들어온 곳은 friend, 화면 언어는 그대로, 안내 띠(notice)는 뺀다. */
  function shareUrl(base, lang) {
    const u = new URL(base);
    u.search = '';
    u.hash = '';
    u.searchParams.set('from', 'friend');
    u.searchParams.set('lang', lang);
    return u.toString();
  }

  /** 1회용 체험(src/play/) 주소 — 로그인과 이 기기 기록을 쓰지 않는다. 들어온 곳은 사전예약 쪽으로 돌아올 때까지 이어 준다. */
  function playUrl(lang, from) {
    const q = new URLSearchParams({ lang });
    if (from && from !== 'direct') q.set('from', from);
    return `/reserve/play/?${q}`;
  }

  /** 완료 글: 사전예약 쪽은 고른 앱에 맞춘 글, 솔리오 쪽은 doneBody. 이메일은 함수로 끼운다 — 문자열로 넘기면 이메일 속 $&·$$ 같은 글자가 치환 패턴으로 읽힌다(11-23 검수). */
  function doneText(t, page, interests, email) {
    const set = new Set(interests || []);
    const key = page === 'solio' ? 'doneBody' : set.has('mongle') && set.has('world') ? 'doneBoth' : set.has('world') ? 'doneWorld' : 'doneMongle';
    const e = String(email || '').trim();
    return String(t[key] || '').replace('{email}', () => e);
  }

  /** 이미 앱을 고르고 온 사람의 앱(?app=world|mongle, synk.im/level/의 「열리면 메일 받기」). 모르는 값은 버린다. */
  function wantedApp(search) {
    const v = new URLSearchParams(search || '').get('app');
    return C.APPS.some(a => a.id === v) ? v : '';
  }

  /** 솔리오 추천: TOPIK 3급부터는 SYNK LEVEL(4급 따기), 그 아래는 SYNK HANGUL 365(한글 첫 글자부터 2급까지) — 결정 12-22. */
  function guidePick(level) { return level === 't3' || level === 't4' ? 'world' : 'mongle'; }
  /** 추천 까닭 글(copy.js GUIDE.<언어>.why)의 열쇠. SYNK LEVEL은 3급이면 다음 급, 4급 이상이면 지내는 곳(한국 · 곧 한국 · 한국 밖, 여쭙지 않았으면 world-t4), SYNK HANGUL 365는 수준.
   *  까닭 글은 앱 칸의 설명을 되풀이하지 않고 대답한 사람의 처지에 맞춘 한마디다(12-07 맹검: 솔리오 칸과 앱 칸이 같은 소개를 두 번 했다). */
  function guideWhyKey(pick, level, place) {
    if (pick === 'world') return level === 't3' ? 'world-t3' : ['kr', 'soon', 'out'].includes(place) ? `world-${place}` : 'world-t4';
    return `mongle-${level === 't1' ? 't1' : 't0'}`;
  }
  /** 솔리오 안내를 켤지: 사전예약 첫 쪽에서만. 앱을 고르고 온 사람에게는 다시 묻지 않는다. 주소의 ?guide=0이면 끄고 ?guide=1이면 켠다(두 판을 견줄 때). 그 밖에는 copy.js GUIDE.on. */
  function guideOn(search, page) {
    if (page !== 'main' || wantedApp(search)) return false;
    const q = new URLSearchParams(search || '').get('guide');
    return q === '0' ? false : q === '1' ? true : Boolean(C.GUIDE && C.GUIDE.on);
  }

  /** ig-* 링크로 온 몽골어 손님에게만 사전예약 첫 쪽 머리말에 이름 카드 칸을 낸다. */
  function showNameCardPanel(lang, from, page) {
    return page === 'main' && lang === 'mn' && typeof from === 'string' && from.startsWith('ig-');
  }

  /** 그 밖의 몽골어 손님(이름 카드에서 온 경우 제외)에게는 기존 띠를 낸다. 칸과 띠는 동시에 서지 않는다. */
  function showNameCardRibbon(lang, from, page) {
    return page === 'main' && lang === 'mn' && from !== 'name-hangul' && !showNameCardPanel(lang, from, page);
  }

  /** 익명 행동 한 줄 보내기. 이름 카드 칸 누름(reserve_name_card_open)이 기본이고, 등록 마침(reserve_signup_done)은 action과 sentKey를 주어 같은 길로 보낸다.
   *  칸이 보이거나 폼을 만질 때 방문 자산을 미리 받아 두고, 보낼 때는 기다림 없이 바로 보낸다. 이메일도 고른 앱도 보내지 않는다. */
  function createNameCardTracker(opts = {}) {
    const action = opts.action || 'reserve_name_card_open';
    const doc = 'doc' in opts ? opts.doc : (typeof document !== 'undefined' ? document : undefined);
    const win = 'win' in opts ? opts.win : (typeof window !== 'undefined' ? window : undefined);
    const visitAsset = opts.visitAsset
      || doc?.querySelector?.('script[type="module"][src*="/assets/v10/visit-count.js"]')?.getAttribute?.('src')
      || '/assets/v10/visit-count.js?v=37cff7e301e4';
    const load = 'load' in opts ? opts.load : (u => import(u));
    const post = 'fetch' in opts ? opts.fetch : 'post' in opts ? opts.post : (typeof fetch === 'function' ? fetch : undefined);
    const getHref = typeof opts.getHref === 'function'
      ? opts.getHref
      : () => (opts.href !== undefined ? opts.href : (win?.location?.href ?? globalThis.location?.href ?? ''));
    const getStorage = () => {
      if ('storage' in opts) return opts.storage;
      if ('sessionStorage' in opts) return opts.sessionStorage;
      try { return (win || globalThis).sessionStorage; } catch { return null; }
    };
    const SENT_KEY = opts.sentKey || 'synk.reserve.name_card_open.sent';
    const onSite = href => {
      try { return /(^|\.)synk\.im$/.test(new URL(href).hostname); } catch { return false; }
    };
    let warmed = false;
    let warming = null;
    let visitMod = null;
    let sent = false;

    function warm() {
      if (warmed || !onSite(getHref())) return warming;
      warmed = true;
      try {
        const res = load(visitAsset);
        if (res && typeof res.then === 'function') {
          warming = res.then(mod => { visitMod = mod || null; }, () => {});
        } else {
          visitMod = res || null;
          warming = Promise.resolve();
        }
      } catch {
        warming = Promise.resolve();
      }
      return warming;
    }

    function send() {
      const href = getHref();
      if (!onSite(href)) return 'skip';
      const stored = (() => {
        try {
          const storage = getStorage();
          return storage ? storage.getItem(SENT_KEY) : null;
        } catch {
          return null;
        }
      })();
      if (sent || stored) return 'skip';
      if (doc?.prerendering || !visitMod) return 'skip';
      try {
        if (visitMod.pageOf(href) !== '/reserve/' || !visitMod.counting(win, doc)) return 'skip';
      } catch {
        return 'skip';
      }
      if (typeof post !== 'function' || !visitMod.FORM || !visitMod.FORM.action || !visitMod.FORM.record) return 'skip';
      sent = true;
      try {
        const storage = getStorage();
        if (storage) storage.setItem(SENT_KEY, '1');
      } catch {}
      try {
        const p = post(visitMod.FORM.action, {
          method: 'POST',
          mode: 'no-cors',
          keepalive: true,
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          body: new URLSearchParams({
            [visitMod.FORM.record]: JSON.stringify({ 판: 'action-v1', 쪽: '/reserve/', 행동: action }),
          }),
        });
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch {}
      return 'sent';
    }

    return { warm, send };
  }

  const api = { pickLang, fromKey, validEmail, validate, interestRecord, buildBody, buildPayload, shareUrl, playUrl, pageOf, pageLang, copyFor, interestsFor, visibleInterests, doneText, wantedApp, guidePick, guideWhyKey, guideOn, showNameCardPanel, showNameCardRibbon, createNameCardTracker };
  if (typeof document === 'undefined') return api;

  /* ───────── 화면 ───────── */
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const params = new URLSearchParams(location.search);
  const PAGE = pageOf(document.documentElement.dataset.page);
  const me = globalThis.SynkMe?.start('reserve'); // 상자를 못 받았으면 지금처럼 기기 언어로 열고 처음부터 묻는다
  const reduceMotion = (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) || me?.calm() === true;
  const state = {
    lang: pageLang((!C.LANGS.includes(params.get('lang')) && me?.lang()) || pickLang(location.search, navigator.languages || [navigator.language]), PAGE),
    from: fromKey(location.search),
    notice: params.get('notice') === 'topik4',
    openedAt: Date.now(),
    sending: false,
    errors: {},
    sendErr: '',
    share: null,
    done: null,
    // 앱 id별 접수 기록({ email, interests, pick }). 접수 하나가 기록 하나이고 「둘 다」는 두 앱이 같은 기록을 가리킨다. 정정은 기록을 통째로
    // 갈아 끼워, 앱 하나가 늘 기록 하나에만 속한다. 다른 앱을 보다가 이미 접수한 앱으로 돌아오면 그 완료 판을 되살린다(검수 GA2 · GA4 · GA10)
    submitted: {},
    resubmit: false,
    resubmitTarget: null, // 이메일을 고치는 중인 접수 기록. 고치는 동안은 이 기록의 앱으로만 보낸다(검수 GA3 · GA7)
    prevEmail: '',
    userPicked: false, // 사람이 직접 앱을 골랐으면(칸 · 고르기 칸) 솔리오 추천이 그 고름을 바꾸지 않는다
  };
  const T = () => copyFor(state.lang, PAGE);
  const live = msg => { const el = $('#live'); if (el) { el.textContent = ''; setTimeout(() => { el.textContent = msg; }, 40); } };
  const FIELDS = ['app', 'email', 'consent'];
  const nameCardTracker = createNameCardTracker();
  const signupTracker = createNameCardTracker({ action: 'reserve_signup_done', sentKey: 'synk.reserve.signup_done.sent' });

  function render() {
    const t = T();
    document.documentElement.lang = t.htmlLang;
    {
      const tri = document.querySelector('main .tri');
      const panel = document.getElementById('rs-name-card-panel');
      let nameCard = document.getElementById('rs-name-card');

      if (!tri) {
        if (nameCard) {
          nameCard.remove();
        }
        if (panel) {
          panel.hidden = true;
        }
      } else {
        const hasState = typeof state === 'object' && state !== null;
        const panelOn = hasState && showNameCardPanel(state.lang, state.from, PAGE);
        const ribbonOn = hasState && showNameCardRibbon(state.lang, state.from, PAGE);
        if (panel) {
          panel.hidden = !panelOn;
          if (panelOn) nameCardTracker.warm();
        }
        if (!nameCard) {
          nameCard = document.createElement('a');
          nameCard.id = 'rs-name-card';
          nameCard.setAttribute('href', 'https://synk.im/korean/name/');
          nameCard.textContent = 'Нэрээ хангыль үсгээр бичиж үзээрэй'; // 휴대폰에서 한 줄이어야 첫 화면이 밀리지 않는다
        }
        const refNode = document.querySelector('.rs-head .rs-nav') || tri;
        if (refNode && refNode.parentNode && nameCard.nextElementSibling !== refNode) {
          refNode.parentNode.insertBefore(nameCard, refNode);
        }
        nameCard.hidden = !ribbonOn;
      }
    }
    document.title = t.title;
    const desc = $('meta[name="description"]');
    if (desc) desc.setAttribute('content', t.description);
    $$('[data-t]').forEach(el => { const v = t[el.dataset.t]; if (typeof v === 'string') el.innerHTML = keep(v); });
    $$('[data-t-attr]').forEach(el => el.dataset.tAttr.split(',').forEach(pair => { const [attr, key] = pair.split(':'); if (t[key] != null) el.setAttribute(attr, t[key]); }));
    $$('[data-app-name]').forEach(el => { const a = C.APPS.find(x => x.id === el.dataset.appName); if (a) el.textContent = a[state.lang]; });
    fitNames();
    // 앱 고르기 칸의 굵은 글 폭을 미리 잡는 글(reserve.css .rs-app>span::after)
    $$('.rs-app > span').forEach(s => { s.dataset.label = s.textContent; });
    $$('[data-lang]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === state.lang)));
    const notice = $('#notice');
    if (notice) notice.hidden = !state.notice;
    $$('[data-world]').forEach(a => a.setAttribute('href', playUrl(state.lang, state.from)));
    markPicked(false);
    showErrors();
    const se = $('#send-error');
    se.textContent = state.sendErr ? t[state.sendErr] : '';
    se.hidden = !state.sendErr;
    showShare();
    const top = $('.rs-sign-say .rs-try');
    if (top) top.hidden = false;
    if (state.done) renderDone();
    bandsRender();
    // 솔리오 안내는 지금 차례의 글을 새 언어로 바로 다시 쓴다(한 자씩 치지 않는다). 대답 직후 다음 차례로 넘어가는 중이면 그 차례를 바로 그린다.
    if (G.on && G.step && G.step !== 'off') { topFree(); guideStep(G.next || G.step, true); }
  }

  function pickValue() { const r = $('input[name="app"]:checked'); return r ? r.value : ''; }

  /** 폼 값. 이메일을 고치는 중이면 앱과 앞 이메일을 고치는 기록에서 가져온다. 라디오를 어떻게 건드려도 다른 앱으로 정정이 나가지 않는다(검수 GA3 · GA7). */
  function values() {
    const f = $('#form');
    const fix = state.resubmit ? state.resubmitTarget : null;
    const pick = fix ? fix.pick || '' : pickValue();
    return {
      email: f.elements.email.value,
      pick,
      interests: fix ? fix.interests.slice() : interestsFor(PAGE, pick),
      needApp: PAGE === 'main',
      consent: f.elements.consent.checked,
      from: state.from, lang: state.lang, resubmit: state.resubmit, prevEmail: fix ? String(fix.email || '').trim() : state.prevEmail,
    };
  }

  /** 고를 수 있는 칸을 지금 상태에 맞춘다(설계 검토 3번 · 4번).
   *  보내는 동안에는 앱 고르기 · 이메일 · 동의와 솔리오의 「다시 물어보기」를 모두 잠그고, 다 보내면 풀린다(검수 GA2). 이메일을 고치는 동안에는 고치는 접수의 앱 하나만 남긴다(검수 GA3 · GA7).
   *  새 접수 폼에서는 하나라도 접수했으면 「둘 다」를 잠근다. 이미 접수한 앱 칸은 열어 두고, 누르면 appPick이 그 완료 판으로 보낸다. */
  function syncRadios() {
    const fix = state.resubmit ? state.resubmitTarget : null;
    const any = Object.keys(state.submitted).length > 0;
    $$('input[name="app"]').forEach(r => { r.disabled = state.sending || (fix ? r.value !== fix.pick : r.value === 'both' && any); });
    const f = $('#form');
    if (f && f.elements) for (const k of ['email', 'consent']) if (f.elements[k]) f.elements[k].disabled = state.sending;
    const ask = $('.s-again');
    if (ask) ask.disabled = state.sending; // 다시 물으면 골라 둔 앱이 풀려, 보내고 있는 신청과 화면이 어긋난다
  }

  /** 화면 전환은 모두 여기 하나를 거친다(설계 검토 2번). done(기록)은 그 접수의 완료 판, fix(기록)는 그 접수의 이메일을 고치는 폼,
   *  form(앱)은 아직 접수하지 않은 앱의 새 접수 폼이다. 폼 · 완료 판 숨김, 오류와 보내기 실패 안내, 친구에게 보내기 결과, 동의, 라디오 잠금,
   *  정정 표시와 앞 이메일, 이메일 칸 값을 여기서 한꺼번에 정해 어느 입구로 들어와도 앞 화면의 것이 남지 않는다(검수 GA1 · GA5).
   *  보내는 동안에는 아무것도 바꾸지 않는다(검수 GA2). */
  function enter(view, target) {
    if (state.sending) return;
    const f = $('#form');
    const se = $('#send-error');
    if (view === 'done') {
      if (!target) return;
      Object.assign(state, { done: target, share: null, resubmit: false, resubmitTarget: null, prevEmail: '', sendErr: '', errors: {} });
      f.hidden = true;
      $('#done').hidden = false;
      syncRadios();
      showErrors();
      showShare();
      if (se) { se.textContent = ''; se.hidden = true; }
      renderDone();
      return;
    }
    if (view === 'fix') {
      if (!target) return;
      // 고치는 동안은 사람이 고른 것으로 잠가, 솔리오 추천이 앱 고름을 바꾸지 못하게 한다(검수 GA8).
      Object.assign(state, { done: null, share: null, resubmit: true, resubmitTarget: target, prevEmail: String(target.email || '').trim(), userPicked: true, sendErr: '', errors: {} });
      $('#done').hidden = true;
      f.hidden = false;
      // 이메일 칸에는 고치는 접수의 이메일을 되돌려 둔다. 다른 앱을 다른 이메일로 접수한 뒤에도 이 접수의 이메일이 보인다(검수 GA1).
      if (f.elements && f.elements.email) f.elements.email.value = state.prevEmail;
      if (f.elements && f.elements.consent) f.elements.consent.checked = false;
      if (target.pick) { const r = $(`input[name="app"][value="${target.pick}"]`); if (r) r.checked = true; }
      syncRadios();
      state.openedAt = Date.now() - 2000;
      render();
      return;
    }
    // 새 접수 폼. 완료 판이나 정정 폼에서 왔으면 오류 · 동의를 풀어, 앞 접수의 상태가 새 접수로 이어지지 않게 한다(검수 GA5).
    // 같은 폼 안에서 앱만 골랐을 때는 아직 고치지 않은 이메일 · 동의 오류를 유지한다(검수 r4 GA2). 이메일 칸 값은 그대로 둔다(검수 GC1).
    const fresh = Boolean(state.done || state.resubmit);
    Object.assign(state, { done: null, share: null, resubmit: false, resubmitTarget: null, prevEmail: '', sendErr: '', errors: fresh ? {} : state.errors });
    $('#done').hidden = true;
    f.hidden = false;
    if (fresh && f.elements && f.elements.consent) f.elements.consent.checked = false;
    syncRadios();
    if (target) { const r = $(`input[name="app"][value="${target}"]`); if (r && !r.disabled) r.checked = true; }
    // 잠긴 칸이나 이미 접수한 앱이 골라진 채로 새 접수 폼에 남지 않게 한다.
    const cur = $('input[name="app"]:checked');
    if (cur && (cur.disabled || interestsFor(PAGE, cur.value).some(id => state.submitted[id]))) cur.checked = false;
    if (!fresh && state.errors.app && $('input[name="app"]:checked')) {
      state.errors = Object.assign({}, state.errors);
      delete state.errors.app;
    }
    showErrors();
    showShare();
    if (se) { se.textContent = ''; se.hidden = true; }
    const top = $('.rs-sign-say .rs-try');
    if (top) top.hidden = false;
    markPicked(true);
  }

  /** 고른 칸에 on을 달고, 젤리(회색 홈 안의 말랑한 흰 알약)를 그 칸 밑에 둔다. :has()를 못 쓰는 브라우저에서도 고른 칸이 보이게 클래스로도 단다.
   * move면 앞쪽 끝이 먼저 닿고 뒤쪽 끝이 따라오며 옮겨 간다(synk.im AI 강의 솔리오 단락의 젤리 줄과 같은 움직임, 11-27). 움직임 줄이기면 바로 옮긴다. */
  let jellyAt = null;
  function markPicked(move) {
    const seg = $('.rs-apps');
    if (!seg) return;
    let on = null;
    $$('.rs-app', seg).forEach(l => { const c = Boolean(l.querySelector('input').checked); l.classList.toggle('on', c); if (c) on = l; });
    seg.classList.toggle('picked', Boolean(on));
    const post = $('.rs-post');
    if (post) post.dataset.show = on ? on.querySelector('input').value : 'both';
    const jelly = $('.jelly', seg);
    if (!jelly || !on || !on.offsetWidth) { if (!on) jellyAt = null; return; }
    const to = { x: on.offsetLeft, w: on.offsetWidth };
    if (move && jellyAt && !reduceMotion && jelly.animate && (jellyAt.x !== to.x || jellyAt.w !== to.w)) {
      const r = to.x > jellyAt.x, L = (a, c, k) => a + (c - a) * k;
      const l = r ? L(jellyAt.x, to.x, 0.22) : L(jellyAt.x, to.x, 0.78);
      const rr = r ? L(jellyAt.x + jellyAt.w, to.x + to.w, 0.78) : L(jellyAt.x + jellyAt.w, to.x + to.w, 0.22);
      jelly.animate([
        { transform: `translateX(${jellyAt.x}px) scaleY(1)`, width: `${jellyAt.w}px` },
        { transform: `translateX(${l}px) scaleY(.88)`, width: `${rr - l}px`, offset: 0.45 },
        { transform: `translateX(${to.x}px) scaleY(1.05)`, width: `${to.w}px`, offset: 0.78 },
        { transform: `translateX(${to.x}px) scaleY(1)`, width: `${to.w}px` },
      ], { duration: 480, easing: 'cubic-bezier(.3,.7,.25,1)' });
    }
    jelly.style.transform = `translateX(${to.x}px)`;
    jelly.style.width = `${to.w}px`;
    jellyAt = to;
  }

  function showErrors() {
    const t = T();
    const err = state.errors;
    FIELDS.forEach(k => {
      const box = $(`#err-${k}`);
      if (!box) return;
      box.textContent = err[k] ? t[err[k]] : '';
      box.hidden = !err[k];
      const field = $(`[data-field="${k}"]`);
      if (field) field.classList.toggle('bad', Boolean(err[k]));
      // 앱 고르기는 묶음 상자(일반 div라 aria-invalid가 안 먹는다) 대신 라디오 단추마다 단다(12-07 화면 검수 카본 B4).
      const els = k === 'app' ? $$('input[name="app"]') : [fieldEl(k)];
      for (const el of els) if (el) { if (err[k]) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid'); }
    });
  }
  function fieldEl(k) { return k === 'email' ? $('#f-email') : k === 'consent' ? $('#f-consent') : $('.rs-apps'); }
  function focusField(k) { const el = k === 'app' ? ($('input[name="app"]:checked') || $('input[name="app"]')) : fieldEl(k); if (el) el.focus(); }

  /** 완료 판. 이메일은 한 덩어리(.rs-mail)로 끼워 하이픈에서 꺾이지 않게 한다.
   * WORLD를 고른 등록은 완료 판에 「1화 먼저 해 보기」가 뜨니 왼쪽의 같은 링크를 숨긴다(링크는 늘 하나만). */
  function renderDone() {
    const d = state.done;
    const MARK = '\u0000';
    const parts = doneText(T(), PAGE, d.interests, MARK).split(MARK);
    const body = $('#done-body');
    if (parts.length < 2) body.textContent = parts[0];
    else {
      const mail = document.createElement('span');
      mail.className = 'rs-mail';
      mail.textContent = String(d.email || '').trim();
      body.replaceChildren(parts[0], mail, parts.slice(1).join(MARK));
    }
    const withGo = (d.interests || []).includes('world');
    const go = $('#done-go');
    if (go) go.hidden = !withGo;
    const top = $('.rs-sign-say .rs-try');
    if (top) top.hidden = Boolean(go) && withGo;
  }

  async function submit(e) {
    e.preventDefault();
    if (state.sending) return;
    const t = T();
    state.sendErr = '';
    $('#send-error').hidden = true;
    const v = values();
    const err = validate(v);
    if (!err.email && !$('#f-email').checkValidity()) err.email = 'errEmail';
    state.errors = err;
    showErrors();
    const first = FIELDS.find(k => err[k]);
    if (first) {
      focusField(first);
      live(t[err[first]]);
      return;
    }
    if (Date.now() - state.openedAt < 2000) { state.sendErr = 'errTooFast'; render(); live(t.errTooFast); return; }
    // 보내기 직전 관문(설계 검토 5번): 접수 기록과 어긋나는 요청은 보내지 않고 그 기록의 완료 판으로 돌린다. 어느 입구로 화면이 바뀌었든 마지막에 여기서 막는다.
    const back = rec => { if (rec) { enter('done', rec); $('#done-title').focus(); } };
    if (state.resubmit) {
      // 정정: 고치는 기록과 관심이 똑같고, 그 기록이 아직 그 앱들의 접수 기록이며, 이메일이 실제로 바뀌었을 때만 보낸다.
      const target = state.resubmitTarget;
      const ids = target ? target.interests : [];
      const intact = target && ids.length > 0 && v.interests.length === ids.length && ids.every((id, i) => v.interests[i] === id && state.submitted[id] === target);
      if (!intact) { back(target && state.submitted[ids[0]]); return; }
      const mail = s => String(s || '').trim().toLowerCase();
      if (mail(v.email) === mail(target.email)) { back(target); return; } // 같은 이메일로는 다시 보내지 않는다(설계 검토 P2)
    } else {
      // 새 접수: 이미 접수한 앱과 겹치면(「둘 다」 포함) 보내지 않는다(설계 검토 P1).
      const dup = v.interests.find(id => state.submitted[id]);
      if (dup) { back(state.submitted[dup]); return; }
    }
    const fresh = !state.resubmit; // 이메일을 고쳐 다시 보낸 것은 같은 분이라 새 등록으로 세지 않는다
    signupTracker.warm();
    state.sending = true;
    syncRadios(); // 보내는 동안 앱 고르기 · 이메일 · 동의를 잠근다(검수 GA2)
    const btn = $('#f-submit');
    btn.disabled = true;
    btn.textContent = t.sending;
    let done = null;
    try {
      await fetch(C.FORM.action, { method: 'POST', mode: 'no-cors', body: buildPayload(v) });
      done = { email: String(v.email || '').trim(), interests: v.interests.slice(), pick: v.pick };
      for (const id of done.interests) state.submitted[id] = done;
      if (fresh) signupTracker.send();
    } catch (x) {
      state.sendErr = 'errSend';
    } finally {
      state.sending = false;
      syncRadios();
      btn.disabled = false;
      btn.textContent = T().submit;
    }
    // 잠금을 푼 뒤에 화면을 바꾼다(enter는 보내는 동안 아무것도 하지 않는다).
    if (done) { enter('done', done); $('#done-title').focus(); return; }
    render();
    live(t.errSend);
    btn.focus();
  }

  /** 완료 판 → 다시 적기(이메일을 잘못 적었을 때). 그 접수의 앱만 고를 수 있는 정정 폼을 열고 이메일 칸으로 간다. */
  function again() {
    if (state.sending || !state.done) return;
    enter('fix', state.done);
    $('#f-email').focus();
    $('#f-email').select();
  }

  async function share() {
    const t = T();
    const url = shareUrl(location.href, state.lang);
    try {
      if (navigator.share) { await navigator.share({ title: t.title, text: t.shareText, url }); return; }
    } catch (x) { if (x && x.name === 'AbortError') return; }
    try {
      await navigator.clipboard.writeText(url);
      state.share = { key: 'copied' };
    } catch (x) {
      state.share = { url };
    }
    showShare();
    // 숨어 있던 결과 줄이 나타나면 화면 낭독기가 읽지 않을 수 있어 #live로도 알린다(11-23 검수).
    live($('#share-state').textContent);
  }

  /** 친구에게 보내기 결과 줄. 빈 줄은 숨겨 완료 판 아래에 빈 칸이 생기지 않게 한다(11-23 검수). */
  function showShare() {
    const el = $('#share-state');
    const t = T();
    el.textContent = state.share ? (state.share.key ? t[state.share.key] : state.share.url) : '';
    el.hidden = !el.textContent;
  }

  function setLang(lang) {
    if (!C.LANGS.includes(lang) || pageLang(lang, PAGE) !== lang || lang === state.lang) return;
    state.lang = lang;
    me?.pick('lang', lang);
    const u = new URL(location.href);
    u.searchParams.set('lang', lang);
    history.replaceState(null, '', u.toString());
    render();
  }

  /** 칸을 누르면 그 앱을 고르고 폼으로 부드럽게 내려간다. */
  function pickFromPanel(e) {
    const a = e.currentTarget;
    if (!$(`input[name="app"][value="${a.dataset.pick}"]`) || !$('#signup')) return;
    e.preventDefault();
    goPick(a.dataset.pick, e.detail === 0);
  }

  /** 그 앱을 고르고 폼으로 내려가며 초점도 폼으로 옮긴다. 키보드로 눌렀거나 마우스 기기면 이메일 칸(바로 쓸 수 있게),
   * 터치 기기와 화면 낭독기는 폼 제목(가상 키보드가 갑자기 뜨지 않게). 등록을 마친 뒤에는 완료 제목으로 간다.
   * (12-07 화면 검수 A1: 화면만 내려가고 초점이 위 칸 링크에 남아, 터치 기기의 키보드 사용자와 화면 낭독기가 폼을 놓쳤다.) */
  function goPick(pick, keyboard, byGuide) {
    const r = $(`input[name="app"][value="${pick}"]`);
    const box = $('#signup');
    if (!r || !box) return;
    const go = el => { box.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' }); if (el) el.focus({ preventScroll: true }); };
    // 보내는 동안에는 화면도 고름도 바꾸지 않고 폼으로 내려가기만 한다(검수 GA2).
    if (state.sending) { go(null); return; }
    // 이미 접수한 앱이 하나라도 들었으면 그 접수의 완료 판으로 간다. 판단은 늘 앱별 접수 기록으로 한다(검수 GA4). 다른 앱의 완료 판이나 폼
    // (이메일 정정 중 포함)을 보던 중이어도 같다(검수 GA2 · GA10: WORLD 접수 뒤 몽글 칸을 눌렀다가 WORLD로 돌아오면 새 WORLD 폼이 열려 두 번 접수될 뻔했다).
    const hit = interestsFor(PAGE, pick).find(x => state.submitted[x]);
    if (hit) { enter('done', state.submitted[hit]); go($('#done-title')); return; }
    // 아직 접수하지 않은 앱이면 그 앱으로 새 접수 폼을 연다. 이메일을 고치던 중이었으면 고치던 등록과 짝이 끊기니 정정 표시도 지운다.
    enter('form', pick);
    // 솔리오의 「이 앱 소식 받기」는 추천을 받아들인 것이라 사람이 고른 것으로 치지 않는다. 「다시 물어보기」로 다른 앱을 추천받으면 폼도 따라간다
    // (12-07 화면 검수 카본 B1: 위에는 새 추천 표가 붙었는데 폼에는 첫 추천이 남아 다른 앱으로 등록될 뻔했다).
    state.userPicked = !byGuide;
    go(formFocus(keyboard));
  }
  /** 폼에 닿은 사람의 초점: 마우스나 자판을 쓰면 이메일 칸, 손으로 누르면 제목(자판이 저절로 올라와 폼을 가리지 않게) */
  function formFocus(keyboard) {
    const fine = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
    return keyboard || fine ? $('#f-email') : $('#sign-t');
  }

  /** 폼의 앱 고르기를 사람이 직접 눌렀을 때(누르기 · 화살표 · 스페이스). 사람이 고른 것으로 치고(솔리오 추천이 바꾸지 못하게, 검수 GB2),
   *  새 접수 폼에서 이미 접수한 앱을 누르면 칸을 누를 때처럼 그 접수의 완료 판으로 간다(설계 검토 P1: 폼 라디오로 같은 앱을 두 번 접수할 뻔했다).
   *  잠긴 칸이거나 보내는 중이면 아무것도 하지 않는다. 더 할 일이 없으면(완료 판으로 갔거나 막혔으면) true. */
  function appPick(r) {
    if (!r || r.name !== 'app' || state.sending || r.disabled) return true;
    state.userPicked = true;
    if (state.resubmit) return false;
    const hit = interestsFor(PAGE, r.value).find(x => state.submitted[x]);
    if (!hit) return false;
    enter('done', state.submitted[hit]);
    $('#done-title').focus();
    return true;
  }

  /** 폼 안에서 무엇을 바꿀 때마다(입력 · 고르기). 앱 고르기면 appPick을 먼저 거친다.
   *  오류가 난 뒤에는 입력하는 동안 다시 본다(고친 뒤 첫 클릭 순간 오류 줄이 사라지며 단추가 움직이지 않게). */
  function formInput(e) {
    if (e && e.target && e.target.name === 'app' && appPick(e.target)) return;
    markPicked(true);
    if (Object.keys(state.errors).length) { state.errors = validate(values()); showErrors(); }
  }

  /* ───────── 솔리오 안내(12-07 유호님 생각) ─────────
   * 묻는 동안은 솔리오 칸 하나가 첫 화면을 다 쓴다(같은 날 유호님 「아예 마스코트만 꽉 채워서」). 솔리오가 통통 떨어져 들어와 한국어 수준과
   * 지내는 곳을 묻고, 답을 들으면 앱 하나를 추천한다. 추천하면 .tri에 data-pick이 붙어 솔리오 칸이 왼쪽(휴대폰은 맨 위)으로 좁아지고 앱 칸 둘이
   * 열려, 추천한 앱 칸이 넓게 「너에겐 이게 맞아」 표를 달고 선다(칸 넓이는 reserve.css). 차례 사이는 morph()가 잇는다.
   * 폼의 앱 고르기도 추천한 앱으로 미리 골라 둔다(사람이 이미 직접 골랐으면 그대로 둔다). 대답은 어디에도 보내거나 남기지 않는다.
   * 움직임: 떨어져 눌렸다 튀어 오르기, 말하는 동안 살짝 출렁, 대답하면 폴짝, 생각할 때 갸웃, 가끔 눈 깜빡임, 눈은 마우스 쪽을 본다.
   * 움직임 줄이기면 모두 빼고 글도 한 번에 보인다. 말풍선 글은 화면 낭독기가 #s-live로 한 번에 읽는다. */
  const G = { on: false, step: '', next: '', level: '', place: '', pick: '', known: null, round: 0, timers: [], focusNext: false, topMin: 0 };
  // 묻는 동안은 글 칸(.s-top)이 줄어들지 않게 한다. 대답 줄이 줄거나 사라지면(생각 차례) 남는 자리를 무대가 받아 휴대폰 솔리오가 커지며
  // 내려앉았고, 넓은 화면은 글 묶음이 다시 가운데로 앉아 질문이 위아래로 흔들렸다(12-07 녹화). 지난 차례의 높이를 하한(--top-min)으로 잡는다.
  // 대답을 누른 순간(다음 차례를 그리기 전)에 잰다. 창 크기나 언어가 바뀌면 글이 다르게 꺾이니 풀었다가 다음 대답부터 다시 잡는다.
  function topHold(box) {
    const top = box && $('.s-top', box);
    if (!top || $('.tri').dataset.pick || top.offsetHeight <= G.topMin) return;
    G.topMin = top.offsetHeight;
    box.style.setProperty('--top-min', `${G.topMin}px`);
  }
  function topFree() {
    G.topMin = 0;
    const box = $('#guide');
    if (box) box.style.removeProperty('--top-min');
  }
  const later = (fn, ms) => { const id = setTimeout(fn, ms); G.timers.push(id); return id; };
  const clearLater = () => { G.timers.forEach(clearTimeout); G.timers = []; };
  const gT = () => C.GUIDE[state.lang] || C.GUIDE.en;
  // quiet(언어를 바꿀 때)는 읽어 주지 않고 글만 바꾼다. 화면 낭독기가 위에서부터 읽어도 바뀐 언어의 말이 단추보다 먼저 나온다(12-07 화면 검수 카본 B3).
  // 앞서 건 60ms 타이머는 새로 부를 때 지운다: 언어를 바꾼 직후 옛 언어 글이 새 글을 덮지 않게(검수 GB5).
  let sLiveT = 0;
  const sLive = (msg, quiet) => {
    const el = $('#s-live');
    if (!el) return;
    clearTimeout(sLiveT);
    if (quiet) { el.setAttribute('aria-live', 'off'); el.textContent = msg; setTimeout(() => el.setAttribute('aria-live', 'polite'), 120); return; }
    el.textContent = ''; sLiveT = setTimeout(() => { el.textContent = msg; }, 60);
  };

  // 말 글을 글자마다 감싼다 — 한 자씩 켜도 줄바꿈 자리가 처음부터 같아서 글이 밀리지 않는다. 숫자 · 라틴에 붙은 몽골어 어미는 한 덩어리로 둔다.
  // 앱 이름(copy.js 이름표의 모든 언어 · 꼴)도 뒤에 붙은 조사 · 어미와 함께 한 덩어리다(좁은 솔리오 칸에서 「SYNK / WORLD야」로 갈렸다, 12-07 qa17).
  // 이름을 바꿔도 여기는 그대로 둔다. 긴 이름부터 맞춰 보므로 한 이름이 다른 이름을 품어도 긴 쪽이 이긴다.
  const NAME_FORMS = Object.values(C.NAMES)
    .flatMap(n => [n.ko, n.en, ...(n.mn && typeof n.mn === 'object' ? Object.values(n.mn) : [n.mn])])
    .filter(x => typeof x === 'string' && x)
    .sort((a, b) => b.length - a.length);
  const reEsc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const KEEP_NAME = new RegExp(`(?:${NAME_FORMS.map(reEsc).join('|')})(?:[가-힣]+|-[а-яёөүА-ЯЁӨҮ]+)?`);
  /** 한 자씩 치지 않는 글(추천 까닭)에서는 이름 속 띄어쓰기를 줄바꿈 없는 칸으로 바꿔 이름이 두 줄로 갈리지 않게 한다.
   *  다만 「SYNK HANGUL 365」처럼 SYNK로 시작하는 긴 이름(12자 넘게)은 좁은 칸에서 넘치지 않게 SYNK 뒤에서만 꺾일 수 있다(12-17).
   *  「SYNK LEVEL」처럼 짧은 이름은 한 덩어리로 둔다(꺾이면 「SYNK / LEVEL이야」로 갈렸다). */
  const LONG_NAMES = NAME_FORMS.filter(n => n.replace(/-[а-яёөүА-ЯЁӨҮ]+$/, '').length > 12 && /^SYNK \S/.test(n)); // 몽골어 격 어미(-ийн)는 빼고 잰다
  const nameKeep = n => (LONG_NAMES.includes(n) ? `SYNK ${n.slice(5).replace(/ /g, ' ')}` : n.replace(/ /g, ' '));
  const keepNames = text => NAME_FORMS.reduce((t, n) => (n.includes(' ') ? t.split(n).join(nameKeep(n)) : t), text);
  function charHtml(text) {
    const wrap = s => Array.from(s).map(ch => (ch === ' ' ? ' ' : `<span class="c">${esc(ch)}</span>`)).join('');
    const re = new RegExp(`${KEEP_NAME.source}|(?:\\d+|[A-Za-z]+)-[а-яёөүА-ЯЁӨҮ]+`, 'g');
    let out = '', last = 0;
    // SYNK로 시작하는 긴 이름은 SYNK와 나머지를 따로 묶어, 좁은 솔리오 칸에서는 「SYNK / HANGUL 365야」로 꺾인다(한 덩어리로는 칸 밖으로 넘쳤다, 12-17)
    const nw = s => `<span class="nw">${wrap(s)}</span>`;
    const chunk = s => (LONG_NAMES.some(n => s.startsWith(n)) ? `${nw('SYNK')} ${nw(s.slice(5))}` : nw(s));
    for (let m; (m = re.exec(text));) { out += wrap(text.slice(last, m.index)) + chunk(m[0]); last = m.index + m[0].length; }
    return out + wrap(text.slice(last));
  }

  function guideText() {
    const g = gT();
    const lv = g.levels.find(x => x.id === G.level), pl = g.places.find(x => x.id === G.place);
    if (G.step === 'level') return { say: G.round ? g.again : g.hello, opts: g.levels.map(x => ({ k: 'level', v: x.id, label: x.label })) };
    if (G.step === 'place') return { say: `${lv ? `${lv.say} ` : ''}${g.where}`, opts: g.places.map(x => ({ k: 'place', v: x.id, label: x.label })) };
    if (G.step === 'think') return { say: `${pl ? `${pl.say} ` : ''}${g.think}`, opts: [] };
    return { say: (G.known ? g.known : g.found)[G.pick], why: g.why[guideWhyKey(G.pick, G.level, G.place)], opts: [] };
  }

  /** 한 차례를 그린다. instant면(언어를 바꿀 때 · 움직임 줄이기) 글을 한 번에 보이고, 아니면 한 자씩 친다. delay는 솔리오가 떨어지는 동안 말만 미루는 시간이다.
   *  대답 칸은 말이 끝나기를 기다리지 않고 처음부터 세운다. 말이 다 나올 때까지 감춰 두니 첫 화면에서 3초쯤 고를 것이 보이지 않았다(12-25). */
  function guideStep(step, instant, delay = 0) {
    const box = $('#guide');
    if (!box) return;
    clearLater();
    G.step = step;
    G.next = '';
    $('.tri').dataset.step = step;
    const now = Boolean(instant || reduceMotion);
    const x = guideText();
    const say = $('.s-say', box), why = $('.s-why', box), opts = $('.s-opts', box);
    say.innerHTML = charHtml(x.say);
    say.classList.toggle('all', now);
    why.textContent = keepNames(x.why || '');
    why.hidden = !x.why;
    why.classList.toggle('on', now);
    opts.innerHTML = (x.opts.length ? '<span class="s-jelly" aria-hidden="true"></span>' : '') + x.opts.map(o => `<button type="button" class="s-opt" data-k="${o.k}" data-v="${o.v}"><span class="s-opt-t">${keep(o.label)}</span></button>`).join('');
    optAt = null;
    opts.classList.remove('lit');
    opts.hidden = !x.opts.length;
    if (x.opts.length) opts.setAttribute('aria-label', x.say); else opts.removeAttribute('aria-label');
    $('.s-skip', box).hidden = step === 'done';
    $('.s-again', box).hidden = step !== 'done';
    $$('.tri > .pn .pn-go').forEach(b => { b.hidden = !(step === 'done' && b.closest('.pn').classList.contains('rec')); });
    sLive(x.why ? `${x.say} ${x.why}` : x.say, instant);
    const takeFocus = () => {
      // 「음… 잠깐만」(think)에는 누를 것이 없으니 초점 옮기기를 추천 차례까지 아껴 둔다(12-07 화면 검수 카본 B2: 여기서 써 버려 초점이 맨 위로 빠졌다).
      // 그 사이 사람이 안내 밖(예: 이메일 칸)으로 초점을 옮겼으면 빼앗지 않는다(검수 B2).
      const ae = document.activeElement;
      if (G.focusNext && ae && ae !== document.body && !box.contains(ae)) G.focusNext = false;
      if (G.focusNext && step !== 'think') { G.focusNext = false; const f = step === 'done' ? $('.tri > .pn.rec .pn-go') : $('.s-opt', opts); if (f) f.focus({ preventScroll: true }); }
    };
    const after = () => {
      say.classList.add('all');
      why.classList.add('on');
      if (!x.opts.length) takeFocus();
      if (step === 'think') later(guideDone, reduceMotion ? 300 : 700);
    };
    if (x.opts.length) {
      if (!now) $$('.s-opt', opts).forEach((b, i) => { if (b.animate) b.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: i * 60, easing: 'cubic-bezier(.22,.8,.22,1)', fill: 'backwards' }); });
      takeFocus(); // 대답 칸과 함께 바로 옮긴다. 말이 끝난 뒤에 옮기면 그사이 사람이 고른 다른 대답에서 초점을 빼앗는다
    }
    if (now) { after(); return; }
    if (step === 'think') think();
    typeIn(say, after, delay);
  }

  /** 솔리오 대답 칸의 젤리: 마우스 · 초점이 간 대답 밑으로 흰 알약이 옮겨 간다(기억 jelly-tabs-not-pill-chips, 11-27 AI 강의 솔리오 단락의 젤리 줄). */
  let optAt = null;
  function optLight(b) {
    const opts = b && b.parentNode, j = opts && $('.s-jelly', opts);
    if (!j || !b.offsetHeight) return;
    const to = { y: b.offsetTop, h: b.offsetHeight };
    $$('.s-opt', opts).forEach(o => o.classList.toggle('lit', o === b));
    if (optAt && opts.classList.contains('lit') && !reduceMotion && j.animate && optAt.y !== to.y) {
      const down = to.y > optAt.y, L = (a, c, k) => a + (c - a) * k;
      const top = down ? L(optAt.y, to.y, 0.22) : L(optAt.y, to.y, 0.78);
      const bot = down ? L(optAt.y + optAt.h, to.y + to.h, 0.78) : L(optAt.y + optAt.h, to.y + to.h, 0.22);
      j.animate([
        { transform: `translateY(${optAt.y}px) scaleX(1)`, height: `${optAt.h}px` },
        { transform: `translateY(${top}px) scaleX(.96)`, height: `${bot - top}px`, offset: 0.45 },
        { transform: `translateY(${to.y}px) scaleX(1.02)`, height: `${to.h}px`, offset: 0.78 },
        { transform: `translateY(${to.y}px) scaleX(1)`, height: `${to.h}px` },
      ], { duration: 420, easing: 'cubic-bezier(.3,.7,.25,1)' });
    }
    j.style.transform = `translateY(${to.y}px)`;
    j.style.height = `${to.h}px`;
    opts.classList.add('lit');
    optAt = to;
  }
  // 초점이 보이는 때(키보드로 옮겼을 때)만 젤리를 켠다. 마우스로 「다시 물어보기」를 누른 뒤 코드가 첫 대답으로 초점을 옮기면
  // 첫 줄이 이미 골라진 것처럼 하얗게 켜졌다(12-07 다시 묻기 이음 캡처).
  const focusShown = el => { try { return el.matches(':focus-visible'); } catch { return true; } };
  function optDim(opts) {
    if (!opts || $('.s-opt.chosen', opts) || (opts.contains(document.activeElement) && focusShown(document.activeElement)) || opts.matches(':hover')) return;
    opts.classList.remove('lit');
    $$('.s-opt', opts).forEach(o => o.classList.remove('lit'));
  }

  function typeIn(el, done, delay = 0) {
    const cs = $$('.c', el);
    const per = Math.max(14, Math.min(36, 1400 / Math.max(1, cs.length)));
    const speak = () => talk(cs.length * per);
    if (delay) later(speak, delay); else speak();
    let i = 0;
    const tick = () => { if (cs[i]) cs[i++].classList.add('on'); if (i < cs.length) later(tick, per); else later(done, 180); };
    later(tick, delay + 100);
  }

  function guideAnswer(e) {
    const b = e.target.closest('.s-opt');
    if (!b || b.disabled) return;
    G.focusNext = e.detail === 0 || document.activeElement === b;
    G[b.dataset.k] = b.dataset.v;
    $$('.s-opt', b.parentNode).forEach(o => { o.disabled = true; o.classList.toggle('chosen', o === b); });
    optLight(b);
    // 솔리오가 아직 말하는 중에 골랐으면 남은 말을 한 번에 보이고 말하는 출렁임을 멈춘다
    clearLater();
    $('.s-say', $('#guide')).classList.add('all');
    if (orb.talking) orb.talking.cancel();
    hop();
    topHold($('#guide'));
    G.next = b.dataset.k === 'level' ? 'place' : 'think';
    later(() => guideStep(G.next), reduceMotion ? 0 : 420);
  }

  /** 묻는 동안(솔리오 칸 하나가 첫 화면을 다 쓰는 동안)이면 html에 g-ask를 단다. 넓은 화면의 위 줄 언어 단추가 검은 칸 위에서 흰색이 된다. */
  function syncAsk() {
    const tri = $('.tri');
    document.documentElement.classList.toggle('g-ask', Boolean(tri && tri.classList.contains('g') && !tri.dataset.pick));
  }

  /** 차례가 바뀔 때 화면을 잇는다(reserve.css .vt). kind는 done(추천) · again(다시 묻기) · skip(질문 없이 보기).
   *  View Transitions가 있으면 바뀌기 전과 뒤를 찍어, 검은 솔리오 칸을 접거나 펼치고 앱 칸을 그 가장자리에 붙여 밀어 넣거나 빼며 솔리오를 날린다.
   *  없거나 움직임 줄이기 · 숨은 탭이면 바로 바꾼다. after는 이음이 끝난 뒤(바로 바꾸면 곧바로) 할 일이다(폴짝 · 추천한 칸 보기).
   *  이음이 겹쳐 앞의 것이 건너뛰어져도 콘솔에 오류가 남지 않게 약속을 모두 받는다. */
  let vtN = 0;
  const canMorph = () => !reduceMotion && typeof document.startViewTransition === 'function' && !document.hidden;
  const rectOf = el => (el && el.getClientRects().length ? el.getBoundingClientRect() : null);
  function morph(kind, change, after) {
    const html = document.documentElement;
    const done = () => { if (after) after(); };
    if (!canMorph()) { html.classList.remove('vt-pre'); change(); done(); return; }
    const tri = $('.tri'), s0 = rectOf($('#guide')), apps0 = $$('.tri > .pn-w, .tri > .pn-m').map(rectOf).filter(Boolean);
    vtN++;
    html.classList.add('vt', `vt-${kind}`);
    const end = () => { vtN = Math.max(0, vtN - 1); if (!vtN) html.classList.remove('vt', 'vt-done', 'vt-again', 'vt-skip'); };
    const update = () => {
      html.classList.remove('vt-pre');
      change();
      tri.classList.add('vt-in');
      // 앱 칸이 솔리오 칸 가장자리에 붙어 움직일 거리: 넓은 화면은 가로, 휴대폰 · 태블릿 세로는 세로. 들어올 때는 바뀌기 전 솔리오 칸 끝에서,
      // 나갈 때(다시 묻기)는 바뀐 뒤 솔리오 칸 끝까지.
      const wide = !(typeof matchMedia === 'function' && matchMedia('(max-width: 900px)').matches);
      const s1 = rectOf($('#guide')), apps1 = $$('.tri > .pn-w, .tri > .pn-m').map(rectOf).filter(Boolean);
      const edge = kind === 'again' ? s1 : s0, apps = kind === 'again' ? apps0 : apps1;
      let dx = 0, dy = 0;
      if (edge && apps.length) {
        if (wide) dx = Math.round(edge.right + 10 - Math.min(...apps.map(r => r.left)));
        else dy = Math.round(edge.bottom + 10 - Math.min(...apps.map(r => r.top)));
      }
      html.style.setProperty('--vt-dx', `${dx}px`);
      html.style.setProperty('--vt-dy', `${dy}px`);
    };
    let t;
    try { t = document.startViewTransition(update); } catch (e) { end(); update(); done(); return; }
    const quiet = () => {};
    if (t.ready) t.ready.catch(quiet);
    if (t.updateCallbackDone) t.updateCallbackDone.catch(quiet);
    t.finished.then(() => { end(); done(); }, () => { end(); done(); });
  }

  /** 추천한 앱을 폼에 골라 두고 두 칸을 보인다. 급수를 이미 알려 주신 분께는 이것이 첫 화면이라, 옮겨 가는 움직임 없이 솔리오만 떨어진다. */
  function guideDone() {
    const first = Boolean(G.known && !G.step);
    G.pick = guidePick(G.level);
    // 하나라도 접수한 뒤에는 추천이 폼의 고름을 건드리지 않는다(새 접수 폼은 enter가 정한다).
    if (!state.userPicked && !state.done && !state.sending && !state.resubmit && !Object.keys(state.submitted).length) {
      const r = $(`input[name="app"][value="${G.pick}"]`);
      if (G.known) G.was = $('input[name="app"]:checked')?.value ?? '';
      if (r) { r.checked = true; if (state.errors.app) { state.errors = validate(values()); showErrors(); } markPicked(false); }
    }
    const show = () => {
      $('.tri').dataset.pick = G.pick;
      $$('.tri > .pn-w, .tri > .pn-m').forEach(pn => {
        const rec = pn.classList.contains(G.pick === 'world' ? 'pn-w' : 'pn-m');
        pn.classList.toggle('rec', rec);
        const b = $('.pn-pick', pn);
        if (b) b.hidden = !rec;
      });
      syncAsk();
      guideStep('done', false, first ? drop() : 0);
    };
    if (first) { show(); return; }
    const go = () => morph('done', show, () => {
      // 자리를 잡으면 폴짝 뛰고 추천한 칸 쪽을 잠시 본다(옮겨 가는 동안 움직이면 날아가는 솔리오가 둘로 겹쳐 보였다, 12-07 vt1).
      if (G.step !== 'done') return;
      hop();
      const rec = $(G.pick === 'world' ? '.tri > .pn-w' : '.tri > .pn-m');
      if (rec) lookAt(rec, 2600);
    });
    // 앞 말(「음… 잠깐만」)을 먼저 지우고 옮겨 간다: 접히는 칸 사이로 앞 말이 비치지 않게.
    if (canMorph()) { document.documentElement.classList.add('vt-pre'); later(go, 200); } else go();
  }

  function guideClearPick() {
    delete $('.tri').dataset.pick;
    $$('.tri > .pn').forEach(p => { p.classList.remove('rec'); const b = $('.pn-pick', p); if (b) b.hidden = true; const go = $('.pn-go', p); if (go) go.hidden = true; });
  }

  function guideAgain() {
    if (G.known) {
      G.known.undo();
      G.known = null;
      // 묻지 않고 골라 둔 앱은 고르기 전으로 되돌린다. 직접 고르신 앱은 둔다.
      const now = $('input[name="app"]:checked'), was = $(`input[name="app"][value="${G.was}"]`);
      if (!state.userPicked && now?.value === G.pick) { now.checked = false; if (was) was.checked = true; markPicked(false); }
    }
    G.level = G.place = G.pick = '';
    G.round++;
    G.focusNext = true;
    gazeHold = 0;
    eyesTo(0, 0);
    morph('again', () => {
      guideClearPick();
      syncAsk();
      guideStep('level');
    }, () => { if (G.step === 'level') hop(); });
  }

  /** 「질문 없이 볼게」: 솔리오 칸이 왼쪽으로 접히며 사라지고 두 칸 판이 올라온다. 초점은 첫 앱 칸(WORLD)으로. */
  function guideSkip() {
    clearLater();
    G.step = 'off';
    const box = $('#guide'), tri = $('.tri');
    morph('skip', () => {
      box.hidden = true;
      tri.classList.remove('g');
      delete tri.dataset.step;
      guideClearPick();
      syncAsk();
      const first = $('.pn-w .pn-in a');
      if (first) first.focus({ preventScroll: true });
    });
  }

  /* 솔리오의 움직임(WAAPI). 몸은 .s-orbw(떨어지기) > .s-bob(폴짝 · 출렁 · 갸웃) > svg, 눈은 .so-eyes(보는 쪽) > .so-eye(깜빡임). */
  const orb = {};
  const canMove = () => !reduceMotion && Boolean(orb.w && orb.w.animate);
  function drop() {
    if (!canMove()) return 0;
    const fall = 'cubic-bezier(.5,0,.9,.45)';
    orb.w.animate([
      { transform: 'translateY(-160%) scale(.9,1.1)', opacity: 0, easing: fall },
      { transform: 'translateY(-110%) scale(.92,1.08)', opacity: 1, offset: 0.2, easing: fall },
      { transform: 'translateY(0) scale(1,1)', offset: 0.46, easing: 'cubic-bezier(.2,.8,.3,1)' },
      { transform: 'translateY(0) scale(1.15,.84)', offset: 0.55, easing: 'cubic-bezier(.3,0,.5,1)' },
      { transform: 'translateY(-14%) scale(.96,1.05)', offset: 0.71, easing: 'cubic-bezier(.5,0,.75,.45)' },
      { transform: 'translateY(0) scale(1.05,.95)', offset: 0.85, easing: 'ease-out' },
      { transform: 'translateY(0) scale(1,1)' },
    ], { duration: 1200, delay: 300, fill: 'backwards' });
    const shade = [
      { opacity: 0, transform: 'scale(.35)' }, { opacity: 0.35, transform: 'scale(.55)', offset: 0.2 }, { opacity: 1, transform: 'scale(1)', offset: 0.46 },
      { opacity: 1, transform: 'scale(1.12,1)', offset: 0.55 }, { opacity: 0.7, transform: 'scale(.86)', offset: 0.71 }, { opacity: 1, transform: 'scale(1.04,1)', offset: 0.85 },
      { opacity: 1, transform: 'scale(1)' },
    ];
    [orb.pool, orb.contact].forEach(s => s && s.animate(shade, { duration: 1200, delay: 300, fill: 'backwards' }));
    return 300 + 620;
  }
  function squint(ms) { orb.eye.forEach(e => e.animate([{ transform: 'scaleY(1)' }, { transform: 'scaleY(.45)', offset: 0.25 }, { transform: 'scaleY(.45)', offset: 0.7 }, { transform: 'scaleY(1)' }], { duration: ms })); }
  function hop() {
    if (!canMove()) return;
    orb.bob.animate([
      { transform: 'translateY(0) scale(1,1)' },
      { transform: 'translateY(0) scale(1.08,.9)', offset: 0.16 },
      { transform: 'translateY(-15%) scale(.96,1.05)', offset: 0.46 },
      { transform: 'translateY(0) scale(1.05,.95)', offset: 0.78 },
      { transform: 'translateY(0) scale(1,1)' },
    ], { duration: 560, easing: 'ease-in-out' });
    squint(600);
  }
  function talk(ms) {
    // 칸을 옮겨 가는 동안(.vt)은 출렁이지 않는다: 바뀌기 전 그림과 겹쳐 솔리오가 둘로 보인다
    if (!canMove() || ms < 150 || document.documentElement.classList.contains('vt')) return;
    orb.talking = orb.bob.animate([{ scale: '1 1' }, { scale: '1.018 .976' }, { scale: '1 1' }], { duration: 240, iterations: Math.max(1, Math.round(ms / 240)), easing: 'ease-in-out' });
  }
  function think() {
    if (!canMove()) return;
    orb.bob.animate([{ rotate: '0deg' }, { rotate: '-9deg', offset: 0.3 }, { rotate: '-9deg', offset: 0.75 }, { rotate: '0deg' }], { duration: 1300, easing: 'ease-in-out' });
    look(-14, -10, 1100);
  }
  function blinkLoop() {
    const blink = () => {
      if (G.step === 'off') return;
      if (!document.hidden) orb.eye.forEach(e => e.animate([{ transform: 'scaleY(1)' }, { transform: 'scaleY(.1)', offset: 0.45 }, { transform: 'scaleY(1)' }], { duration: 170, easing: 'ease-in-out' }));
      setTimeout(blink, 2600 + Math.random() * 2400);
    };
    setTimeout(blink, 2400);
  }
  // 눈이 보는 쪽: 마우스를 따라가다가, 생각하거나 추천할 때는 정한 쪽을 잠시 본다. 몸 안에서 가로 16 · 세로 9(그림 단위)까지만 움직인다.
  let gazeHold = 0, gazeRaf = 0, gazeAt = null;
  const eyesTo = (dx, dy) => { if (orb.eyes) orb.eyes.style.transform = `translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px)`; };
  function look(dx, dy, ms) { gazeHold = Date.now() + ms; eyesTo(dx, dy); }
  function lookAt(el, ms) {
    if (!canMove()) return;
    const r = el.getBoundingClientRect(), o = orb.w.getBoundingClientRect();
    const dx = r.left + r.width / 2 - (o.left + o.width / 2), dy = r.top + Math.min(r.height / 2, 240) - (o.top + o.height * 0.65);
    const d = Math.hypot(dx, dy) || 1;
    look((dx / d) * 16, (dy / d) * 9, ms);
  }
  function follow(e) {
    gazeAt = e;
    if (gazeRaf) return;
    gazeRaf = requestAnimationFrame(() => {
      gazeRaf = 0;
      if (Date.now() < gazeHold || G.step === 'off' || document.documentElement.classList.contains('vt')) return;
      const o = orb.w.getBoundingClientRect();
      if (!o.width) return;
      const dx = gazeAt.clientX - (o.left + o.width / 2), dy = gazeAt.clientY - (o.top + o.height * 0.65);
      const d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / (o.width * 1.4));
      eyesTo((dx / d) * 16 * k, (dy / d) * 9 * k);
    });
  }

  function guideStart() {
    const box = $('#guide');
    if (!box || !guideOn(location.search, PAGE)) return;
    Object.assign(orb, { w: $('.s-orbw', box), bob: $('.s-bob', box), eyes: $('.so-eyes', box), eye: $$('.so-eye', box), pool: $('.s-pool', box), contact: $('.s-contact', box) });
    G.on = true;
    box.hidden = false;
    $('.tri').classList.add('g');
    syncAsk();
    const opts = $('.s-opts', box);
    opts.addEventListener('click', guideAnswer);
    const lightFrom = e => { const b = e.target.closest('.s-opt'); if (b && !b.disabled && (e.type !== 'focusin' || focusShown(b))) optLight(b); };
    opts.addEventListener('pointerover', lightFrom);
    opts.addEventListener('focusin', lightFrom);
    opts.addEventListener('pointerleave', () => setTimeout(() => optDim(opts), 0));
    opts.addEventListener('focusout', () => setTimeout(() => optDim(opts), 0));
    $('.s-skip', box).addEventListener('click', guideSkip);
    $('.s-again', box).addEventListener('click', guideAgain);
    // 키보드로 눌렀을 때만 이메일 칸으로 간다(e.detail === 0). 손가락으로 누르면 폼 제목으로 — 가상 키보드가 갑자기 뜨지 않게(검수 reserve-world-screen 카본 B1).
    $$('.tri > .pn .pn-go').forEach(b => b.addEventListener('click', e => goPick(G.pick, e.detail === 0, true)));
    G.known = me?.seat('먼저 권할 앱') ?? null;
    if (G.known) { G.level = G.known.value; guideDone(); } // 급수를 알려 주신 분께는 묻지 않고 바로 권한다
    else guideStep('level', false, drop()); // 솔리오가 떨어지는 동안에도 고를 것은 이미 서 있다
    if (canMove()) { addEventListener('pointermove', follow, { passive: true }); blinkLoop(); }
    // 붙잡은 글 칸 높이는 폭이 바뀔 때만 푼다(휴대폰 주소창이 접히며 높이만 바뀔 때 풀면 솔리오가 스크롤 중에 움직인다)
    let lastW = innerWidth;
    addEventListener('resize', () => { if (innerWidth !== lastW) { lastW = innerWidth; topFree(); } }, { passive: true });
  }

  /** 앱 칸마다 글 아래끝(칸 위에서 잰 px)을 --tb로 적는다(솔리오 판과 두 칸 판 모두). 칸 넓이가 바뀌어 글이 다시 꺾이면 다시 잰다.
   *  두 칸 판에서 재지 않아 WORLD 그림이 칸 아래에만 붙고 두 배우와 조명이 글 뒤로 들어갔다(12-07 qa31).
   *  reserve.css가 WORLD 두 배우와 몽글 간판을 이 아래에 놓는다(좁은 칸에서도 글이 그림의 주인공을 덮지 않게). 표(.pn-pick)는 칸 위끝에 따로 붙어 빼고 잰다. */
  /** 칸 이름(.pn-in b)이 꺾쇠까지 한 줄에 들어갈 글자 크기를 CSS가 고르도록, 이름 폭이 글자 크기의 몇 배인지 재서 --fit에 둔다.
   * 이름표나 화면 언어가 바뀌거나 글꼴을 받은 뒤에 다시 잰다(재기 전에는 CSS가 옛 이름 SYNK WORLD의 6.6을 쓴다). */
  function fitNames() {
    $$('.pn-in b').forEach(b => {
      const size = parseFloat(getComputedStyle(b).fontSize);
      if (!size) return;
      const s = b.style, ws = s.whiteSpace, w = s.width;
      s.whiteSpace = 'nowrap';
      s.width = 'max-content';
      const fit = b.getBoundingClientRect().width / size;
      s.whiteSpace = ws;
      s.width = w;
      if (fit > 0) s.setProperty('--fit', (fit + 0.1).toFixed(2));
    });
  }

  function watchTextBottom() {
    const panels = $$('.tri > .pn-w, .tri > .pn-m');
    if (!panels.length || typeof ResizeObserver !== 'function') return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      for (const p of panels) {
        const top = p.getBoundingClientRect().top;
        let b = 0;
        for (const el of $$('.pn-in > :not(.pn-pick):not([hidden])', p)) b = Math.max(b, el.getBoundingClientRect().bottom - top);
        if (b > 0) p.style.setProperty('--tb', `${Math.ceil(b)}px`);
      }
    };
    const soon = () => { if (!raf) raf = requestAnimationFrame(measure); };
    const ro = new ResizeObserver(soon);
    panels.forEach(p => { ro.observe(p); $$('.pn-in > *', p).forEach(el => ro.observe(el)); });
  }

  /** 두 칸의 움직임: 화면에 반쯤 보일 때만 몽글 칸에 불을 켠다(.run). 칸에 영상이 있으면 그때만 받아 돌린다. 움직임 줄이기면 그대로 둔다. */
  function watchPanels() {
    const panels = $$('.pn');
    if (!panels.length) return;
    if (reduceMotion || !('IntersectionObserver' in window)) { document.documentElement.classList.add('still'); return; }
    const io = new IntersectionObserver(es => {
      for (const x of es) {
        const pn = x.target, v = $('video', pn);
        pn.classList.toggle('run', x.isIntersecting);
        if (!v) continue;
        if (x.isIntersecting) { if (!v.getAttribute('src')) v.src = v.dataset.src; v.play().catch(() => {}); }
        else if (!v.paused) v.pause();
      }
    }, { threshold: 0.45 });
    panels.forEach(p => io.observe(p));
  }

  /* ───────── 두 앱 띠(12-07 유호님 「지금 좀 단촐하고 좀 뭔가 아쉬워」) ─────────
   * 멈추기 단추: 5초 넘게 움직이는 것은 멈출 수 있어야 한다. 누르면 그 띠만 멈추고, 다시 누르면 잇는다. 움직임 줄이기면 단추가 숨은 채다. */
  function pauseButton(btn, onToggle) {
    if (!btn) return;
    btn.hidden = false;
    btn.addEventListener('click', () => {
      const paused = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', String(paused));
      btn.setAttribute('aria-label', T()[paused ? 'bdPlay' : 'bdPause']);
      onToggle(paused);
    });
  }

  /** 좁은 화면에서는 줄 목록이 무대 아래에 있어, 줄을 누르면 바뀐 무대가 화면 밖일 수 있다. 무대가 60% 넘게 안 보이면 무대가 다 보이게 조금만 올린다. */
  function showStage(el) {
    const r = el.getBoundingClientRect(), seen = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
    if (seen < r.height * 0.6) el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' });
  }

  /* WORLD 띠: 만들고 있는 앱을 녹화한 영상 넷(src/clips/<언어>/…, 11-26 판의 휴대폰 다섯 대에 쓰던 녹화)을 휴대폰 틀에서 차례로 돌린다.
   * 휴대폰이 40% 넘게 보일 때만 받아서 돌리고(preload none), 영상이 끝나면 다음 단계로, 단계를 누르면 그 영상으로 간다.
   * 지금 단계의 왼쪽 세로 줄이 영상 진행만큼 찬다(--p). 화면 언어를 바꾸면 그 언어의 녹화로 같은 단계를 다시 튼다.
   * 움직임 줄이기면 영상을 틀지 않고 단계마다 첫 장면(포스터)만 바꿔 보인다. */
  const TOUR = ['card-actor', 'talk', 'special', 'fans-actor'];
  const W = { v: null, steps: [], i: 0, lang: '', seen: false, paused: false, raf: 0 };
  const clip = (i, ext) => `clips/${state.lang}/${TOUR[i]}.${ext}`;
  function tourMark() {
    W.steps.forEach((b, k) => { if (k === W.i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); b.style.removeProperty('--p'); });
  }
  function tourTick() {
    W.raf = 0;
    const v = W.v, b = W.steps[W.i];
    if (b && v.duration) b.style.setProperty('--p', Math.min(1, v.currentTime / v.duration).toFixed(4));
    if (!v.paused && !v.ended) W.raf = requestAnimationFrame(tourTick);
  }
  function tourLoad(i) {
    W.i = i;
    W.lang = state.lang;
    W.v.poster = clip(i, 'webp');
    if (reduceMotion) W.v.removeAttribute('src');
    else W.v.src = clip(i, 'mp4');
    tourMark();
  }
  function tourPlay() {
    if (reduceMotion || W.paused || !W.seen) return;
    if (!W.v.getAttribute('src') || W.lang !== state.lang) tourLoad(W.i);
    const p = W.v.play();
    if (p && p.catch) p.catch(() => {});
  }
  function tourWorld() {
    const box = $('#world-in');
    if (!box) return;
    W.v = $('.wi-vid', box);
    W.steps = $$('.wi-step', box);
    W.lang = state.lang;
    W.v.poster = clip(0, 'webp');
    W.v.addEventListener('play', () => { if (!W.raf) W.raf = requestAnimationFrame(tourTick); });
    W.v.addEventListener('ended', () => { tourLoad((W.i + 1) % TOUR.length); tourPlay(); });
    // 단계를 누르면 그 녹화로 간다. 휴대폰이 화면 밖이면 보이게 올리고, 보이는 순간 관찰자가 튼다.
    W.steps.forEach((b, k) => b.addEventListener('click', () => { tourLoad(k); showStage($('.wi-phone', box)); tourPlay(); }));
    if (reduceMotion || !('IntersectionObserver' in window)) return;
    pauseButton($('.bd-pause', box), paused => { W.paused = paused; if (paused) W.v.pause(); else tourPlay(); });
    new IntersectionObserver(es => {
      for (const x of es) { W.seen = x.isIntersecting; if (W.seen) tourPlay(); else W.v.pause(); }
    }, { threshold: 0.4 }).observe($('.wi-phone', box));
  }

  /* 몽글 띠: 몽글 앱 첫 시안의 「나, 일주일 길」을 한 바퀴 보인다. 몽글이 하루에 한 가게씩 길을 따라 폴짝폴짝 오르고(그날 가게 둘레만 제 빛깔),
   * 닿으면 그날 읽은 간판 글자가 버터색으로 켜진다. 일곱째 날 학교까지 켜지면 빛바랜 길 전체가 제 빛깔을 되찾고, 잠시 뒤 첫날로 돌아간다.
   * 자리표는 시안 원고.html의 MG(몽글 발끝 · 크기) · ROAD(걷는 길) · LIT(그날 가게) 그대로다(panels/mongle-street.py 머리 참고).
   * 날을 누르면 그날까지 읽은 모습으로 바로 가고 거기서 잇는다. 그림이 40% 넘게 보일 때만 돈다. 움직임 줄이기면 다 켜진 길(일곱째 날)이다. */
  const MS = {
    mg: [[33, 95.2, 1], [51, 73.8, 0.84], [46.6, 63.4, 0.74], [51, 54, 0.67], [51, 40.5, 0.6], [46.5, 33.4, 0.56], [74.5, 19.3, 0.5]],
    road: {
      2: [[33, 95.2], [42.5, 88.6], [48.8, 81.2], [51, 73.8]], 3: [[51, 73.8], [51.8, 69.8], [49.6, 66.3], [46.6, 63.4]],
      4: [[46.6, 63.4], [47.6, 60.2], [49.4, 57], [51, 54]], 5: [[51, 54], [53, 49.6], [52.6, 45], [51, 40.5]],
      6: [[51, 40.5], [49.8, 38.3], [47.8, 35.9], [46.5, 33.4]],
      7: [[46.5, 33.4], [48.4, 30.4], [51, 27], [54.5, 23.6], [59, 21], [64.5, 19.8], [70, 19.4], [74.5, 19.3]],
    },
    at: [[79, 81.5], [26, 66], [77, 53], [26.5, 46], [76.5, 31], [30, 27], [76.5, 17.5]],
  };
  // walk: 걷는 중인 한 구간({ d, left, startedAt, anim, hop, paused, finish }). 멈추면 그 자리에 세웠다가 남은 시간(left)만큼 이어 걷는다.
  const M = { ms: null, mo: null, days: [], lits: {}, d: 0, t: 0, seen: false, paused: false, run: false, hold: 0, walk: null };
  /** 날을 누른 뒤 그 모습에 머무는 시간. 일곱째 날은 다 켜진 길을 저절로 돌 때만큼(3.8초) 보인다. */
  const mHold = d => (d === 7 ? 3800 : 2600);
  const mLater = (fn, ms) => { clearTimeout(M.t); M.t = setTimeout(fn, ms); };
  function mPlace(d) {
    const [x, y, s] = MS.mg[Math.max(1, d) - 1];
    Object.assign(M.mo.style, { left: `${x}%`, top: `${y}%`, transform: `scale(${s})` });
  }
  function mSpot(d) {
    const [x, y] = MS.at[Math.max(1, d) - 1];
    M.ms.style.setProperty('--sx', `${x}%`);
    M.ms.style.setProperty('--sy', `${y}%`);
  }
  function mMark(d) { M.days.forEach((b, k) => { if (k === d - 1) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }); }
  function mLight(d, pop) {
    C.DAYS[d - 1].lit.forEach((k, i) => {
      const el = M.lits[k];
      if (!el) return;
      el.classList.add('on');
      if (pop && el.animate) el.animate([{ opacity: 0, transform: 'scale(1.18)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 420, delay: i * 260, fill: 'backwards', easing: 'cubic-bezier(.3,1.3,.5,1)' });
    });
  }
  /** d일째까지 읽은 모습으로 바로 둔다(0이면 아직 아무것도 읽지 않은 첫 아침). */
  function mSet(d) {
    Object.values(M.lits).forEach(el => el.classList.remove('on'));
    for (let k = 1; k <= d; k += 1) mLight(k, false);
    M.ms.classList.toggle('all', d === 7);
    mPlace(d); mSpot(d); mMark(d);
    M.d = d;
  }
  function mHop(n, ms) {
    const im = $('img', M.mo);
    return im.animate ? im.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-11px)', offset: 0.5 }, { transform: 'translateY(0)' }], { duration: ms, iterations: n, easing: 'ease-in-out' }) : null;
  }
  function mStep() {
    if (M.paused || !M.seen) { M.run = false; return; }
    M.run = true;
    const d = M.d >= 7 ? 1 : M.d + 1;
    if (d === 1) {
      // 새 한 주: 불을 끄고 몽글을 정류장에 다시 세운 뒤 첫날 간판을 켠다. 간판을 켜기 전까지는 M.d를 0으로 둬서,
      // 그 사이에 멈췄다 이으면 첫 아침(mSet(0))부터 다시 시작해 첫날 간판이 빠지지 않고 켜진다.
      mSet(0);
      if (M.mo.animate) M.mo.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500 });
      mMark(1);
      mLater(() => { M.d = 1; mLight(1, true); mHop(1, 420); mLater(mStep, 2200); }, 900);
      return;
    }
    const R = MS.road[d], s0 = MS.mg[d - 2][2], s1 = MS.mg[d - 1][2], seg = 420, n = R.length - 1;
    mMark(d); mSpot(d);
    M.d = d;
    // 도착 자리(mPlace)는 걷기가 끝난 뒤에 고정한다. 미리 두면 멈출 때 걷기를 끊는 순간 도착점으로 순간이동한다(검수 GA3 · GA9).
    // 인라인 자리를 도착점에 둔 뒤에 걷기를 끊어야 깜빡이지 않고 그 자리에 머문다.
    const finish = () => {
      const w = M.walk;
      M.walk = null;
      mPlace(d);
      if (w && w.anim && w.anim.cancel) w.anim.cancel();
      if (w && w.hop && w.hop.cancel) w.hop.cancel();
      mLight(d, true);
      if (d < 7) { mLater(mStep, 1900); return; }
      mLater(() => { M.ms.classList.add('all'); mLater(mStep, 3800); }, 900);
    };
    if (!M.mo.animate) { mPlace(d); mLater(finish, seg * n + 120); return; }
    const dur = seg * n;
    const anim = M.mo.animate(R.map((q, i) => ({ left: `${q[0]}%`, top: `${q[1]}%`, transform: `scale(${(s0 + (s1 - s0) * i / n).toFixed(3)})` })), { duration: dur, fill: 'forwards' });
    const hop = mHop(n, seg);
    M.walk = { d, left: dur + 120, startedAt: Date.now(), anim, hop, paused: false, finish };
    mLater(finish, M.walk.left);
  }
  /** 안 보이거나 멈춘 동안 부른 기다림은 M.hold에 두었다가, 다시 보일 때 그만큼 머문다(휴대폰에서 날을 누르면 무대가 올라온 뒤에 보이므로). */
  function mGo(wait) { if (M.paused || !M.seen) { M.hold = wait; return; } M.run = true; M.hold = 0; mLater(mStep, wait); }
  /** 몽글 무대 안에서 도는 움직임 모두: 걷기 · 폴짝 · 첫날 나타나기 · 간판 팝(스크립트)과 가게 둘레 빛 · 다 켜진 길(CSS 전환).
   *  무대 하위를 한 번에 읽고(subtree), 그렇게 못 읽는 곳에서도 빠지지 않게 몽글 · 몽글 그림 · 간판을 따로 읽어 겹치지 않게 합친다. */
  function mAnims() {
    const all = new Set();
    const add = list => { for (const a of list || []) all.add(a); };
    if (M.ms && M.ms.getAnimations) { try { add(M.ms.getAnimations({ subtree: true })); } catch (x) { add(M.ms.getAnimations()); } }
    for (const el of [M.mo, M.mo ? $('img', M.mo) : null, ...Object.values(M.lits)]) if (el && el.getAnimations) add(el.getAnimations());
    return [...all];
  }
  /** CSS가 만든 전환 · 애니메이션. 날을 누를 때 끊지 않는다(끊으면 클래스나 값이 다시 바뀔 때까지 되살아나지 않는다). */
  const mCss = a => 'animationName' in a || 'transitionProperty' in a;
  /** mPause가 세운 움직임을 그 자리에서 잇는다. 끝난 것은 다시 틀지 않는다(끝난 것을 play()하면 처음으로 되감긴다). */
  const mPlay = () => { for (const a of mAnims()) if (a.playState === 'paused' && a.play) a.play(); };
  /** 멈추기 · 화면 밖: 걷는 중이면 그 자리에 세우고 남은 시간을 적어 둔다. 이미 다 걸은 걷기(finished)는 건드리지 않는다
   *  (끝난 걷기를 멈췄다 play()하면 처음 자리로 되감긴다). 걷기 밖의 첫날 나타나기 · 첫날 폴짝 · 간판 팝 · 가게 둘레 빛도 그 자리에 세운다(검수 GA6). */
  function mPause() {
    clearTimeout(M.t);
    M.run = false;
    const w = M.walk;
    if (w && !w.paused) {
      w.left = Math.max(0, w.left - (Date.now() - w.startedAt));
      w.paused = true;
      if (w.anim && w.anim.pause && w.anim.playState !== 'finished') w.anim.pause();
      if (w.hop && w.hop.pause && w.hop.playState !== 'finished') w.hop.pause();
    }
    for (const a of mAnims()) if (a.playState === 'running' && a.pause) a.pause();
  }
  /** 이어 보기 · 화면에 다시 보임: 걷다 멈춘 구간은 그 자리에서 남은 만큼 이어 걷고, 아니면 지금 날의 모습에서 다음 날로 간다.
   *  다음 날로 가기 전 기다림은 멈춘 동안 누른 날의 기다림(M.hold)이 먼저고, 일곱째 날은 다 켜진 길만큼, 그 밖의 날은 wait
   *  (멈추기를 풀면 700ms, 화면에 다시 보이면 900ms)다. */
  function mResume(wait = 900) {
    if (M.paused || !M.seen) return;
    const w = M.walk;
    if (w) {
      M.run = true;
      w.paused = false;
      w.startedAt = Date.now();
      if (w.anim && w.anim.play && w.anim.playState === 'paused') w.anim.play();
      if (w.hop && w.hop.play && w.hop.playState === 'paused') w.hop.play();
      mPlay();
      mLater(w.finish, w.left);
      return;
    }
    if (!M.d) {
      // 첫날 간판을 켜기 전에 멈췄으면 세워 둔 CSS 전환은 이어 주고, 첫날 나타나기만 버린 뒤 첫 아침부터 다시 시작한다(첫날 간판이 빠지지 않게).
      mPlay();
      mStop();
      mSet(0);
      mGo(M.hold || 500);
      return;
    }
    // 세워 둔 첫날 폴짝 · 간판 팝은 그 자리에서 마저 움직인다. mSet은 간판 클래스만 다시 달 뿐 WAAPI 팝을 끊지 않는다.
    mPlay();
    mSet(M.d);
    mGo(M.hold || (M.d === 7 ? mHold(7) : wait));
  }
  /** 날을 누르면 무대의 스크립트 움직임을 바로 끊고, 멈춰 있던 CSS 전환(가게 둘레 빛 --sx · --sy 등)은 현재 자리에서 다시 풀어 준다.
   *  걷기를 끊지 않으면 걷기가 mPlace()의 인라인 자리를 덮어 누른 날로 가지 않고(검수 GB3), 간판 팝을 끊지 않으면 누르는 순간 꺼진 간판이 잠깐 켜져 보이며(설계 검토 P2),
   *  멈춘 CSS 전환을 두면 같은 날을 눌렀을 때 조명이 이동 중간에 굳고(검수 r4 GA1), finish()로 끝내면 다른 날을 눌렀을 때 앞 목적지로 먼저 튄다(검수 r5 GA1). */
  function mStop() {
    clearTimeout(M.t);
    M.walk = null;
    for (const a of mAnims()) {
      if (!mCss(a)) { if (a.cancel) a.cancel(); continue; }
      if (a.playState === 'paused' && a.play) a.play();
    }
  }
  function walkMongle() {
    const box = $('#mongle-in');
    if (!box) return;
    M.ms = $('.ms', box);
    M.mo = $('.ms-mo', box);
    M.days = $$('.mi-day', box);
    $$('.ms-lit', box).forEach(el => { M.lits[el.dataset.lit] = el; });
    if (reduceMotion || !('IntersectionObserver' in window)) {
      mSet(7);
      M.days.forEach((b, k) => b.addEventListener('click', () => { mSet(k + 1); showStage(M.ms); }));
      return;
    }
    mSet(0);
    M.days.forEach((b, k) => b.addEventListener('click', () => { mStop(); mSet(k + 1); showStage(M.ms); mGo(mHold(k + 1)); }));
    pauseButton($('.bd-pause', box), paused => { M.paused = paused; if (paused) mPause(); else mResume(700); });
    new IntersectionObserver(es => {
      for (const x of es) {
        M.seen = x.isIntersecting;
        if (!M.seen) mPause(); else if (!M.run && !M.paused) mResume();
      }
    }, { threshold: 0.4 }).observe(M.ms);
  }

  /** 화면 언어가 바뀌면 띠의 날 이름 · 낱말 뜻 · 멈추기 단추 이름을 그 언어로, WORLD 녹화도 그 언어로 바꾼다. */
  function bandsRender() {
    const t = T();
    if (!t.miDay) return; // 솔리오 쪽은 띠가 없다
    const gloss = t.miGloss && t.miGloss !== '-' ? t.miGloss.split('|') : [];
    $$('.mi-day').forEach((b, k) => {
      $('.mi-d', b).textContent = t.miDay.replace('{n}', String(k + 1));
      $('.mi-g', b).textContent = gloss[k] || '';
      $('.mi-nk', b).textContent = t.miNew;
    });
    $$('.bd-pause').forEach(b => b.setAttribute('aria-label', t[b.getAttribute('aria-pressed') === 'true' ? 'bdPlay' : 'bdPause']));
    if (W.v && W.lang !== state.lang) {
      const playing = !W.v.paused;
      tourLoad(W.i);
      if (playing) tourPlay();
    }
  }

  function start() {
    render();
    const nameCardPanel = $('#rs-name-card-panel');
    if (nameCardPanel) nameCardPanel.addEventListener('click', () => { nameCardTracker.send(); });
    $$('[data-lang]').forEach(b => b.addEventListener('click', () => setLang(b.dataset.lang)));
    $('#form').addEventListener('submit', submit);
    $('#form').addEventListener('focusin', () => { signupTracker.warm(); }, { once: true });
    $('#form').addEventListener('input', formInput);
    $('#form').addEventListener('change', formInput);
    // 추천으로 이미 골라진 칸을 사람이 다시 누르면 값이 같아 input · change가 나지 않는다. 누른 것만으로 사람이 고른 것으로 친다(검수 GB2).
    const apps = $('.rs-apps');
    if (apps) apps.addEventListener('click', e => { const l = e.target && e.target.closest && e.target.closest('.rs-app'); if (l) appPick($('input', l)); });
    $('#share').addEventListener('click', share);
    $('#again').addEventListener('click', again);
    $$('[data-pick]').forEach(a => a.addEventListener('click', pickFromPanel));
    // 고르기 칸 폭은 창 폭 · 글꼴 받기 · 화면 언어에 따라 바뀐다. 바뀔 때마다 젤리를 제자리에 다시 둔다.
    if ('ResizeObserver' in window) { const ro = new ResizeObserver(() => markPicked(false)); $$('.rs-app').forEach(l => ro.observe(l)); }
    else addEventListener('resize', () => markPicked(false), { passive: true });
    watchPanels();
    watchTextBottom();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitNames, () => {});
    tourWorld();
    walkMongle();
    guideStart();
    const want = PAGE === 'main' && wantedApp(location.search);
    if (want) { state.userPicked = true; enter('form', want); $('#signup').scrollIntoView({ block: 'start' }); formFocus(false).focus({ preventScroll: true }); }
    // 발의 큰 synk는 홈 v12처럼 칸이 20% 넘게 보일 때 아래에서 올라온다(그 전에는 숨겨, 폼 아래로 「k」 기둥만 검은 네모로 걸려 보이지 않게 — 12-07 맹검).
    const mark = $('.rs-mark');
    if (mark && !reduceMotion && 'IntersectionObserver' in window) { mark.classList.add('io'); new IntersectionObserver((es, o) => { if (es.some(x => x.isIntersecting)) { mark.classList.add('on'); o.disconnect(); } }, { threshold: 0.2 }).observe(mark); }
    document.documentElement.classList.add('js');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
  return api;
});
