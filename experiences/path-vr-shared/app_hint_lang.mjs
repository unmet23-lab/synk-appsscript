// Language kit of the five desks whose screen stays Korean and shows hint lines in the visitor's language.
import { ALL_HINT_LANG_KEYS, arrowKeyGroup, make } from './workplace_app.mjs?v=1';

/**
 * hints: the workplace's hint_lang.mjs. card: its record_card.mjs. slug: public folder and reserve id.
 * rememberEverywhere: a pick is stored for every desk (airport).
 * quickCard: feedback uses the toast right after saving, as the newer desks do; otherwise the hint line.
 */
export function hintLanguage({ hints, card, slug, rememberEverywhere = false, quickCard = false }) {
  const { LANGS, LANG_LABELS, LANG_STORAGE_KEY, captionJoined, dockHint, hintUi, initialLang, langTag, normalizeLang } = hints;

  function readStoredLang(boothKiosk) {
    try { return (boothKiosk?.enabled ? sessionStorage : localStorage).getItem(LANG_STORAGE_KEY) || ''; } catch { return ''; }
  }

  function storeLang(lang, boothKiosk) {
    try {
      if (boothKiosk?.enabled) {
        for (const key of ALL_HINT_LANG_KEYS) sessionStorage.setItem(key, lang);
        return;
      }
      for (const key of rememberEverywhere ? ALL_HINT_LANG_KEYS : [LANG_STORAGE_KEY]) localStorage.setItem(key, lang);
    } catch {}
  }

  function create(app) {
    const { $, pilot, state, sfx, stage, ui, boothKiosk, hint, toast, render, renderDebrief, syncCaption, setCaptions, withBoothQuery } = app;
    const { view } = app.job;
    // The label a screen reader gets is Korean here in every hint language.
    app.orderLabel = view.orderLabel;

    const NAV_LINKS = [...document.querySelectorAll('nav.job-switch a.job-tab'), $('btn-back-lobby')].filter(Boolean);
    NAV_LINKS.forEach((a) => { a.dataset.href = a.getAttribute('href'); });

    function withHintLang(href, lang) {
      if (!href) return '';
      return withBoothQuery(lang === 'ko' ? href : `${href}${href.includes('?') ? '&' : '?'}lang=${lang}`);
    }

    function setLang(next, { remember = true } = {}) {
      ui.lang = normalizeLang(next);
      if (remember) storeLang(ui.lang, boothKiosk);
      document.querySelectorAll('.lang-opt').forEach((b) => b.setAttribute('aria-checked', b.dataset.lang === ui.lang ? 'true' : 'false'));
      const help = hintUi(ui.lang);
      $('lang-help').textContent = help ? help.title : '';
      $('lang-help').lang = help ? langTag(ui.lang) : '';
      NAV_LINKS.forEach((a) => a.setAttribute('href', withHintLang(a.dataset.href, ui.lang)));
      const reserve = $('btn-reserve-path');
      if (reserve) reserve.setAttribute('href', `/reserve/path/?from=path-${slug}-vr&lang=${ui.lang === 'ko' ? 'ko' : 'en'}`);
      // Choosing a hint language is asking for the lines on screen.
      if (ui.lang !== 'ko' && !ui.captions) setCaptions(true, { auto: true });
      else syncCaption();
      const snap = state.snapshot();
      if (snap.voiceOn) render(snap);
      if (snap.phase === 'complete') renderDebrief();
      return ui.lang;
    }

    // ---------- record card ----------
    const cardSpec = (extra) => card.recordCardSpec(state.buildDebrief(), { pilot, lang: ui.lang, ...extra });

    async function shareRecord() {
      const busy = quickCard ? 'sharing' : 'saving';
      if (ui[busy] || state.snapshot().phase !== 'complete') return { ok: false };
      ui[busy] = true;
      const btn = $('btn-share-record');
      if (btn) btn.disabled = true;
      if (!quickCard) sfx.playTap();
      try {
        const shareUrl = `https://synk.im/path/${slug}/${ui.lang !== 'ko' ? `?lang=${ui.lang}` : ''}`;
        const res = await card.shareRecordCard(cardSpec({ date: new Date() }), { shareUrl });
        const said = {
          'file-share': quickCard ? '체험 카드를 공유했어요' : '체험 기록 카드를 공유했어요',
          'download-and-copy': '카드를 저장하고 링크를 복사했어요',
          'download-only': quickCard ? '체험 기록 카드를 저장했어요' : '체험 기록 이미지를 저장했어요'
        }[res.mode];
        if (said && quickCard) { sfx.playTap(); toast(said, { badge: false }); }
        else if (said) hint(said, 3200);
        else if (res.mode !== 'cancelled') hint('카드를 공유하지 못했어요. 다시 눌러 주세요', quickCard ? 2600 : 3200);
        return res;
      } finally {
        ui[busy] = false;
        if (btn) btn.disabled = false;
      }
    }

    async function saveRecord() {
      if (ui.saving || state.snapshot().phase !== 'complete') return false;
      ui.saving = true;
      const btn = $('btn-save-record');
      btn.disabled = true;
      sfx.playTap();
      const ok = await card.saveRecordCard(cardSpec({ date: new Date() }));
      ui.saving = false;
      btn.disabled = false;
      hint(ok ? '체험 기록 이미지를 저장했어요' : '이미지를 저장하지 못했어요. 한 번 더 눌러 주세요', 3200);
      return ok;
    }

    return {
      T: (ko) => ko,
      mutedIsPressed: false,
      dockClass: (snap) => (dockHint(snap, pilot, ui.lang) ? ' hint-on' : ''),
      bodyClass: () => '',
      // Two lines: the Korean line as filmed, and the visitor's hint language under it.
      syncCaption(snap) {
        const pair = view.captionLines(snap, ui.captions, pilot, ui.lang);
        const el = $('caption');
        $('caption-ko').textContent = pair.ko;
        $('caption-native').textContent = pair.native;
        $('caption-native').lang = pair.native ? langTag(ui.lang) : '';
        el.classList.toggle('hidden', !pair.ko);
        el.classList.toggle('two-line', Boolean(pair.native));
        stage.setXrCaption(captionJoined(pair));
      },
      renderVoiceHint(snap) {
        const say = dockHint(snap, pilot, ui.lang);
        $('voice-hint').classList.toggle('hidden', !say);
        $('voice-hint-label').textContent = say ? say.label : '';
        $('voice-hint-ko').textContent = say ? say.ko : '';
        $('voice-hint-native').textContent = say ? say.native : '';
        $('voice-hint-native').lang = say ? langTag(ui.lang) : '';
      },
      debrief(raw) {
        const v = view.debriefView(raw, pilot, ui.lang);
        return {
          ...v,
          total: v.total ? `근무 시간 ${v.total}` : '',
          cards: v.cases.map((c) => {
            const tips = [make('p', 'case-tip', c.tip)];
            if (c.tipNative) {
              const native = make('p', 'case-tip-native');
              native.lang = langTag(ui.lang);
              native.append(make('span', 'case-tip-native-label', c.tipNative.label), document.createTextNode(c.tipNative.text));
              tips.push(native);
            }
            return { ...c, meta: [c.order, c.perks, c.time, c.method], tips };
          })
        };
      },
      bindControls() {
        const langBtns = [...document.querySelectorAll('.lang-opt')];
        langBtns.forEach((b) => {
          b.title = LANG_LABELS[b.dataset.lang] || '';
          b.addEventListener('click', () => { sfx.playTap(); setLang(b.dataset.lang); });
        });
        arrowKeyGroup(langBtns, (b) => setLang(b.dataset.lang));
      },
      begin() {
        setLang(ui.lang, { remember: false });
        render();
      },
      shareRecord,
      saveRecord,
      handle: { setLang, langs: () => [...LANGS], saveRecord, shareRecord, recordSpec: () => cardSpec() }
    };
  }

  return {
    normalizeLang,
    failText: (ko) => ko,
    fields: (boothKiosk) => ({
      lang: initialLang({ search: location.search, stored: readStoredLang(boothKiosk) }),
      saving: false
    }),
    create
  };
}
