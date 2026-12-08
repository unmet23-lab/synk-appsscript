// Hint languages for international students: Korean stays the working language on screen, and the
// visitor's own language sits under it (captions, the speaking dock, the closing card's expressions).
// Pure helpers, no DOM, so every wording is testable in Node.

export const LANGS = Object.freeze(['ko', 'mn', 'en', 'vi', 'zh', 'uz']);
export const LANG_STORAGE_KEY = 'synk-path-medical-hint-lang';

// Each option is written in its own language so a visitor finds theirs at a glance.
export const LANG_LABELS = Object.freeze({
  ko: '한국어',
  mn: 'Монгол',
  en: 'English',
  vi: 'Tiếng Việt',
  zh: '中文',
  uz: 'Oʻzbek'
});

// Short strings shown in the visitor's language. Korean mode shows none of them.
export const HINT_UI = Object.freeze({
  mn: Object.freeze({
    title: 'Солонгос мөрийн доор монгол орчуулга гарна',
    say: 'Солонгосоор ингэж хэлээд үзээрэй',
    tip: 'Монгол тайлбар',
    record: 'Монгол хэлээр сурсан'
  }),
  en: Object.freeze({
    title: 'Each Korean line comes with English below it',
    say: 'Try saying it in Korean like this',
    tip: 'In English',
    record: 'Studied with English hints'
  }),
  vi: Object.freeze({
    title: 'Mỗi câu tiếng Hàn có bản dịch tiếng Việt bên dưới',
    say: 'Hãy thử nói bằng tiếng Hàn như sau',
    tip: 'Giải thích tiếng Việt',
    record: 'Luyện tập với gợi ý tiếng Việt'
  }),
  zh: Object.freeze({
    title: '每句韩语下方都会显示中文翻译',
    say: '试着用韩语这样说',
    tip: '中文说明',
    record: '使用中文提示完成练习'
  }),
  uz: Object.freeze({
    title: 'Har bir koreyscha satr ostida oʻzbekcha tarjima chiqadi',
    say: 'Koreys tilida shunday aytib koʻring',
    tip: 'Oʻzbekcha izoh',
    record: 'Oʻzbekcha yordam bilan mashq qilindi'
  })
});

/** Any input to one of the six language ids (zh-Hans reads as zh); unknown values fall back to Korean. */
export function normalizeLang(lang) {
  const id = String(lang ?? '').trim().toLowerCase().slice(0, 2);
  return LANGS.includes(id) ? id : 'ko';
}

/** The lang attribute for text in that language: Chinese hints are Simplified, so zh-Hans. */
export function langTag(lang) {
  const id = normalizeLang(lang);
  return id === 'zh' ? 'zh-Hans' : id;
}

/** Start language: the address (?hint=mn, then ?lang=mn) wins over the remembered choice. */
export function initialLang({ search = '', stored = '' } = {}) {
  let params;
  try {
    params = new URLSearchParams(search);
  } catch {
    params = new URLSearchParams();
  }
  for (const key of ['hint', 'lang']) {
    const v = params.get(key);
    if (v && LANGS.includes(String(v).toLowerCase().slice(0, 2))) return normalizeLang(v);
  }
  return normalizeLang(stored);
}

/** Hint strings for a language, or null in Korean mode. */
export function hintUi(lang) {
  return HINT_UI[normalizeLang(lang)] || null;
}

/** Korean line plus the visitor's line for one clip. Korean mode leaves the second line empty. */
export function captionPair(clip, lang = 'ko') {
  const ko = clip?.captions?.ko || clip?.caption || '';
  const id = normalizeLang(lang);
  const native = id === 'ko' ? '' : clip?.captions?.[id] || '';
  return { ko, native };
}

/** Joined form for the headset caption bar: two lines when a hint language is on. */
export function captionJoined(pair) {
  if (!pair?.ko) return '';
  return pair.native ? `${pair.ko}\n${pair.native}` : pair.ko;
}

/** A Korean sentence to try aloud in the speaking dock, with its meaning in the visitor's language.
 * Korean mode returns null (the prompt above the microphone is enough). */
export function dockHint(snap, pilot, lang = 'ko') {
  const ui = hintUi(lang);
  if (!ui || !snap?.voiceOn || !snap.caseId) return null;
  const k = (pilot?.cases || []).find((c) => c.id === snap.caseId);
  if (!k) return null;
  const id = normalizeLang(lang);
  const src = snap.voiceKind === 'apology' ? k.apology : k.voice;
  const byOrder = snap.voiceKind !== 'apology' && snap.approvedOrder ? src?.sayHintByOrder?.[snap.approvedOrder] : null;
  if (byOrder?.ko) return { label: ui.say, ko: byOrder.ko, native: byOrder[id] || '' };
  if (!src?.sayHint) return null;
  return { label: ui.say, ko: src.sayHint, native: src.sayHintTranslations?.[id] || '' };
}

/** The closing card's field expression in the visitor's language, or null in Korean mode. */
export function tipNative(caseData, lang = 'ko') {
  const ui = hintUi(lang);
  const text = caseData?.voice?.tipTranslations?.[normalizeLang(lang)] || '';
  if (!ui || !text) return null;
  return { label: ui.tip, text };
}
