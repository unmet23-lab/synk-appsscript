// Language kit of the hotel front and the export trade desk: the whole screen follows the chosen language,
// and the address keeps it (?lang=). Words come from the workplace's i18n_hints.mjs.
import { htmlLang, make } from './workplace_app.mjs?v=1';

const JOB_TAB_KEY = { hub: 'hubTab', hotel: 'hotelTab', trade: 'tradeTab', medical: 'medicalTab', kbeauty: 'kbeautyTab', cafe: 'cafeTab', startup: 'startupTab', airport: 'airportTab' };

/**
 * words: i18n_hints.mjs. card: record_card.mjs. slug: public folder. reserveFrom: id on the reserve link.
 * text: { titleTab, lead, rush, start, badges, switchId, switchText } screen words (Korean keys).
 * applyOwn(app): the workplace's own labels. noticeSelector: where the pilot notice sits.
 * personMeta(app, item, raw): the closing card's meta line for one person.
 */
export function screenLanguage({ words, card, slug, reserveFrom, text, applyOwn = () => {}, noticeSelector = '.notice', personMeta }) {
  const { LANGS, captionLines, common, langFromSearch, normalizeLang, personName, tipTranslation, tr, voiceHintView, withLang } = words;

  function create(app) {
    const { $, pilot, state, sfx, stage, ui, render, renderDebrief, setCaptions, setMuted, withBoothQuery } = app;
    const { view } = app.job;
    const T = (ko) => tr(ui.lang, ko);
    app.common = (key) => common(ui.lang, key);
    app.orderLabel = (o) => [o.no, T(o.status), T(o.note)].filter(Boolean).join(' ');

    const LINKS = [...document.querySelectorAll('nav.job-switch a.job-tab'), $(text.switchId), $('btn-other-jobs')];
    LINKS.forEach((a) => { a.dataset.href = a.getAttribute('href'); });

    function applyLang(lang, { push = false } = {}) {
      ui.lang = normalizeLang(lang);
      const L = ui.lang;
      document.documentElement.lang = htmlLang(L);
      document.querySelectorAll('.lang-opt').forEach((b) => b.setAttribute('aria-pressed', b.dataset.lang === L ? 'true' : 'false'));
      if (push) {
        const url = new URL(location.href);
        if (L === 'ko') url.searchParams.delete('lang');
        else url.searchParams.set('lang', L);
        history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`);
      }
      $('lang-switch').setAttribute('aria-label', T('언어 선택'));
      document.querySelectorAll('.job-tab[data-job]').forEach((el) => { el.textContent = common(L, JOB_TAB_KEY[el.dataset.job]); });
      document.querySelector('nav.job-switch').setAttribute('aria-label', T('직무 선택'));
      LINKS.forEach((a) => a.setAttribute('href', withBoothQuery(withLang(a.dataset.href, L))));
      $('btn-reserve-path').setAttribute('href', `/reserve/path/?from=${reserveFrom}&lang=${L}`);
      document.querySelector('.title-copy h1').textContent = common(L, text.titleTab);
      document.querySelector('.title-copy p').textContent = T(text.lead);
      document.querySelector('.mode-toggle').setAttribute('aria-label', T('근무 방식'));
      document.querySelectorAll('.mode-opt').forEach((b) => { b.textContent = T(b.dataset.mode === 'rush' ? text.rush : '기본 근무'); });
      $('btn-start').textContent = T(text.start);
      document.querySelectorAll(noticeSelector).forEach((el) => { el.textContent = common(L, 'notice'); });
      $('btn-cc').textContent = common(L, 'cc');
      $('done-badges').setAttribute('aria-label', T(text.badges));
      $('btn-replay').textContent = common(L, 'replay');
      $('btn-save-record').textContent = common(L, 'saveRecord');
      if ($('btn-share-record')) $('btn-share-record').textContent = common(L, 'shareRecord');
      $('btn-reserve-path').textContent = common(L, 'reserve');
      $(text.switchId).textContent = T(text.switchText);
      $('btn-other-jobs').textContent = common(L, 'otherJobsLink');
      applyOwn(app);
      // A student who picked their own language gets captions, unless they already chose for themselves.
      if (L !== 'ko' && !ui.captions && !ui.captionsChosen) setCaptions(true, { auto: true });
      else setCaptions(ui.captions, { auto: true });
      setMuted(ui.muted);
      app.forgetPaper();
      render();
      if (state.snapshot().phase === 'complete') renderDebrief();
    }

    // ---------- record card ----------
    function showSaveToast(message) {
      const el = $('save-toast');
      el.textContent = message;
      el.classList.add('show');
      clearTimeout(ui.saveTimer);
      ui.saveTimer = setTimeout(() => el.classList.remove('show'), 2800);
    }

    const cardModel = () => card.buildRecordCardModel({ job: app.job.key, debriefView: ui.recordView, lang: ui.lang, dateText: card.formatCardDate(new Date()) });

    async function shareRecord() {
      if (ui.sharing || !ui.recordView) return { ok: false };
      ui.sharing = true;
      const btn = $('btn-share-record');
      if (btn) btn.disabled = true;
      try {
        const shareUrl = `https://synk.im/path/${slug}/${ui.lang !== 'ko' ? `?lang=${ui.lang}` : ''}`;
        const res = await card.shareRecordCard(cardModel(), shareUrl);
        const said = { 'file-share': 'recordShared', 'download-and-copy': 'recordSavedCopied', 'download-only': 'recordSaved' }[res.mode];
        if (said) { sfx.playTap(); showSaveToast(common(ui.lang, said)); }
        return res;
      } finally {
        ui.sharing = false;
        if (btn) btn.disabled = false;
      }
    }

    async function saveRecord() {
      if (!ui.recordView) return { ok: false };
      const model = cardModel();
      const res = await card.downloadRecordCard(model, model.filename);
      if (res.ok) {
        sfx.playTap();
        showSaveToast(common(ui.lang, 'recordSaved'));
      }
      return res;
    }

    return {
      T,
      mutedIsPressed: true,
      dockClass: () => '',
      bodyClass: () => (ui.lang !== 'ko' ? ' lang-hint' : ''),
      // Two lines: the Korean line as spoken on film, then the chosen language under it.
      syncCaption(snap) {
        const line = view.captionText(snap, ui.captions, pilot);
        const lines = captionLines(snap.clip, line, ui.lang);
        const ko = make('span', 'cap-ko');
        ko.lang = 'ko';
        ko.textContent = lines.ko;
        const trLine = make('span', 'cap-tr');
        trLine.lang = htmlLang(ui.lang);
        trLine.textContent = lines.tr;
        trLine.classList.toggle('hidden', !lines.tr);
        $('caption').replaceChildren(ko, trLine);
        $('caption').classList.toggle('hidden', !line);
        stage.setXrCaption(line);
      },
      // Speaking helper for every hint language: what to do in the student's language and a Korean line to say.
      renderVoiceHint(snap) {
        const help = voiceHintView(ui.lang, snap, pilot);
        $('voice-hint-box').classList.toggle('hidden', !help);
        if (!help) return;
        $('vh-label').textContent = help.label;
        $('vh-guide').textContent = help.guide;
        $('vh-example').textContent = help.example;
        $('vh-example-tr').textContent = help.exampleTr;
      },
      debrief(raw) {
        const v = view.debriefView(raw, pilot);
        ui.recordView = v;
        return {
          modeLabel: T(v.modeLabel),
          title: T(v.title),
          total: v.total ? T(`근무 시간 ${v.total}`) : '',
          badges: v.badges.map(T),
          altMode: v.altMode,
          altModeLabel: T(v.altModeLabel),
          cards: (v.cases || v.guests).map((c, i) => {
            const cls = v.cases ? 'case' : 'guest';
            const tip = make('p', `${cls}-tip`, c.tip);
            tip.lang = 'ko';
            const tips = [tip];
            const meaning = tipTranslation(ui.lang, c.id);
            if (meaning) {
              const p = make('p', 'case-tip-tr', meaning);
              p.lang = htmlLang(ui.lang);
              tips.push(p);
            }
            return { id: c.id, name: personName(ui.lang, c.id, c.name), reaction: T(c.reaction), meta: personMeta(app, c, raw, i), spoken: c.spoken, tips };
          })
        };
      },
      bindControls() {
        document.querySelectorAll('.lang-opt').forEach((b) => b.addEventListener('click', () => applyLang(b.dataset.lang, { push: true })));
      },
      begin() { applyLang(ui.lang); },
      shareRecord,
      saveRecord,
      handle: {
        setLang: (lang) => { applyLang(lang, { push: true }); return ui.lang; },
        langs: LANGS,
        recordModel: () => (ui.recordView ? cardModel() : null),
        saveRecord
      }
    };
  }

  return {
    normalizeLang,
    failText: (ko) => tr(langFromSearch(location.search), ko),
    fields: () => ({ lang: langFromSearch(location.search), saveTimer: 0, recordView: null }),
    create
  };
}
