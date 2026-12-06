/** 모국어 팩. A job is written in Korean, with Mongolian, Vietnamese and English hints inside its job.json.
 * The packs under i18n/ carry every learner language the experience offers (vi, uz, ne, mn) without touching
 * job.json, its audio or its films: i18n/<job>/<lang>.json holds one string per unit of that job, and
 * i18n/ui/<lang>.json the words of the pages around the jobs (status lines, the setup, the closing, the record sheet,
 * the cards). The packs are what the pages show; the Mongolian and Vietnamese hints in job.json stay as they were
 * and are used only when a pack cannot be read.
 * A unit is found by walking the scene table, so a new step or option needs no list kept by hand:
 *   hint  — a hint object: help in the learner's language behind 「힌트」, or always shown in the closing
 *   local — words written once per language: a guest's words, a guest's name, a booking cell
 *   text  — a Korean label shown outside practice: a scene title, a place, a closing line, a record label
 * Every translation carries a fingerprint of the Korean (and English) it was made from. A changed sentence or a
 * step put in between shifts or changes that source, so an old translation is never shown under new Korean.
 * Nothing here fetches, stores or sends anything. */

export const PACK_SCHEMA = 'synk-workday-i18n/1';
/** The languages a learner can pick, in the order the pages list them. English stays a hint language of job.json. */
export const PACK_LANGUAGES = Object.freeze(['vi', 'uz', 'ne', 'mn']);
export const NATIVE_NAMES = Object.freeze({ vi: 'Tiếng Việt', uz: 'Oʻzbekcha', ne: 'नेपाली', mn: 'Монгол хэл', en: 'English' });
// Language codes a scene table may write words in. Not 'id': that is also the name of every id field.
const LANGUAGE_KEYS = new Set(['ko', 'en', 'mn', 'vi', 'uz', 'ne', 'zh', 'ja', 'ru', 'my', 'km', 'th']);
const HANGUL = /[가-힣]/u;
// Korean that is not a label to gloss: a picture's description for screen readers, a person's name and their role in
// the cast, a point's name on a photograph (its hint says it), the edition and the words a job may use in a record.
const NOT_TEXT = /(?:^|\.)(?:alt|posterAlt)$|^cast\.[^.]+\.(?:name|role)$|\.points\.[^.]+\.label$|^allowedTerms\.|^edition$/u;
// Kept as a label of its own even where the object has a hint: what the record sheet and the closing quote.
const OWN_LABEL = new Set(['record', 'label']);
// The work screen the learner reads in Korean. The step's hint explains it; its localized cells are still units.
const PRACTICE = new Set(['tool']);

export const isLanguageObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).length > 0 && Object.entries(value).every(([key, item]) => LANGUAGE_KEYS.has(key) && typeof item === 'string');
const isPlainObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const isWords = (value) => typeof value === 'string' || (Array.isArray(value) && value.every((item) => typeof item === 'string' || (Array.isArray(item) && item.every((cell) => typeof cell === 'string'))));
const join = (path, part) => (path ? `${path}.${part}` : String(part));

/** The Korean an object says, for a translator reading a hint unit: its own strings and lists, not nested objects. */
function koreanOf(node) {
  const out = [];
  for (const [field, value] of Object.entries(node)) {
    if (field === 'hint' || field === 'record' || field === 'alt') continue;
    if (typeof value === 'string' && HANGUL.test(value)) out.push(value);
    else if (Array.isArray(value)) for (const item of value) {
      if (typeof item === 'string' && HANGUL.test(item)) out.push(item);
      else if (Array.isArray(item) && item.every((cell) => typeof cell === 'string')) out.push(item.join(' '));
    }
  }
  return out.join(' / ');
}
/** What a localized value stands for, in Korean: the meaning a guest's words carry, or the person it names. */
function contextOf(owner) {
  if (Array.isArray(owner)) return owner.filter((item) => typeof item === 'string').join(' ');
  if (!isPlainObject(owner)) return '';
  return [owner.meaning, owner.text, owner.role, owner.name].filter((item) => typeof item === 'string' && item).join(' / ');
}

/** Every unit of one scene table, in reading order. owner[field] is the object a hint or local unit is written into. */
export function jobUnits(job) {
  const units = [];
  const visit = (value, path, flags, owner, field) => {
    if (typeof value === 'string') {
      if (!flags.practice && !flags.covered && HANGUL.test(value) && !NOT_TEXT.test(path)) units.push({ key: path, kind: 'text', ko: value });
      return;
    }
    if (isLanguageObject(value)) {
      // A person who speaks one language to every learner (cast.<id>.language) keeps their words as written.
      if (field !== 'hint' && typeof job.cast?.[owner?.who]?.language === 'string') return;
      units.push({ key: path, kind: field === 'hint' ? 'hint' : 'local', ko: field === 'hint' ? koreanOf(owner) : contextOf(owner), en: value.en || '', owner, field });
      return;
    }
    if (Array.isArray(value)) {
      const ids = value.map((item) => (isPlainObject(item) && typeof item.id === 'string' && item.id ? item.id : null));
      const byId = ids.length > 0 && ids.every(Boolean) && new Set(ids).size === ids.length;
      value.forEach((item, index) => visit(item, join(path, byId ? ids[index] : index), flags, value, index));
      return;
    }
    if (!isPlainObject(value)) return;
    const hinted = isLanguageObject(value.hint);
    if (hinted) visit(value.hint, join(path, 'hint'), { practice: flags.practice, covered: false }, value, 'hint');
    for (const [name, item] of Object.entries(value)) {
      if (name === 'hint') continue;
      // A hint covers the object's own words. Steps and options inside it are units of their own.
      // A line spoken in the learner's language keeps its Korean meaning as practice (「뜻: …」).
      const covered = (hinted && isWords(item) && !OWN_LABEL.has(name)) || (name === 'text' && isLanguageObject(value.foreign));
      visit(item, join(path, name), { practice: flags.practice || PRACTICE.has(name), covered }, value, name);
    }
  };
  visit(job, '', { practice: false, covered: false }, null, null);
  return units;
}
/** The units every pack of a job carries. */
export const packUnits = (job) => jobUnits(job);

/** The catalogue card of one job, as units of the page words (i18n/ui): what the picker shows of it. The title is on
 * the start button and in the record, the short name under the job's object, over its day and in the 「곧 열려요」
 * line, the summary and the people met beside the stage. */
export function cardUnits(entry) {
  return ['title', 'name', 'summary', 'meet'].filter((field) => typeof entry?.[field] === 'string' && entry[field]).map((field) => ({ key: `card.${entry.id}.${field}`, kind: 'text', ko: entry[field] }));
}

/** A short fingerprint (FNV-1a, 32 bits) of the Korean, and for a hint the English, a translation was made from. */
export function fingerprint(unit) {
  let hash = 0x811c9dc5;
  for (const char of `${unit.kind}\u0000${unit.ko || ''}\u0000${unit.en || ''}`) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/** 「{name}」 slots in a template. A translation must keep the same ones. */
export const placeholdersOf = (text) => [...String(text ?? '').matchAll(/\{([A-Za-z]+)\}/gu)].map((match) => match[1]).sort();
/** 「…」 quotes: a button or a choice named in Korean on the page. A translation keeps them as they are. */
export const quotesOf = (text) => [...String(text ?? '').matchAll(/「([^」]*)」/gu)].map((match) => match[1]).sort();
export function fill(template, vars = {}) {
  return String(template ?? '').replace(/\{([A-Za-z]+)\}/gu, (whole, name) => (Object.hasOwn(vars, name) ? String(vars[name]) : whole));
}
const usable = (unit, pack) => {
  const value = pack?.texts?.[unit.key];
  return typeof value === 'string' && value.trim() !== '' && pack.source?.[unit.key] === fingerprint(unit);
};

/** Every fault of one pack against the units it must carry: a missing, empty or extra key, a translation made from
 * other Korean, a changed slot or quote. The tests and the publish list use this; the pages use applyPack(). */
export function checkPack(units, pack, { job = 'ui', lang = '' } = {}) {
  const where = `${job}/${lang}`, errors = [];
  if (!pack || pack.schema !== PACK_SCHEMA) return [`${where}: 팩 형식이 ${PACK_SCHEMA}가 아니에요.`];
  if (lang && pack.lang !== lang) errors.push(`${where}: 언어 코드가 ${pack.lang}로 적혀 있어요.`);
  if (pack.job !== job) errors.push(`${where}: 팩의 job이 ${pack.job}로 적혀 있어요.`);
  const texts = isPlainObject(pack.texts) ? pack.texts : {}, source = isPlainObject(pack.source) ? pack.source : {};
  const wanted = new Set(units.map((unit) => unit.key));
  for (const unit of units) {
    const value = texts[unit.key];
    if (typeof value !== 'string' || !value.trim()) { errors.push(`${where}: ${unit.key} 번역이 비어 있어요.`); continue; }
    if (source[unit.key] !== fingerprint(unit)) errors.push(`${where}: ${unit.key}의 원문이 번역한 뒤에 바뀌었어요(지문 ${source[unit.key] || '없음'} → ${fingerprint(unit)}).`);
    if (value !== value.trim()) errors.push(`${where}: ${unit.key} 앞뒤에 빈칸이 있어요.`);
    if (unit.kind !== 'local' && placeholdersOf(unit.ko).join() !== placeholdersOf(value).join()) errors.push(`${where}: ${unit.key}의 {자리}가 원문과 달라요.`);
    if (unit.kind === 'text' && quotesOf(unit.ko).join('|') !== quotesOf(value).join('|')) errors.push(`${where}: ${unit.key}의 「」 안 한국어가 원문과 달라요.`);
  }
  for (const key of new Set([...Object.keys(texts), ...Object.keys(source)])) if (!wanted.has(key)) errors.push(`${where}: ${key}는 원문에 없는 칸이에요.`);
  return errors;
}

/** Writes a pack into a job in memory and returns the gloss table for its labels. A unit whose translation is missing
 * or was made from other Korean is left out on its own: that hint stays as job.json has it (or is not offered), and
 * that label shows Korean alone. The job's hint languages are not changed. */
export function applyPack(job, pack) {
  const lang = pack?.lang, gloss = new Map();
  if (!PACK_LANGUAGES.includes(lang) || pack?.schema !== PACK_SCHEMA || pack?.job !== job.id) return { applied: 0, skipped: 0, gloss };
  let applied = 0, skipped = 0;
  for (const unit of jobUnits(job)) {
    if (!usable(unit, pack)) { skipped++; continue; }
    applied++;
    const value = pack.texts[unit.key];
    if (unit.kind === 'text') { if (!gloss.has(unit.ko)) gloss.set(unit.ko, value); continue; }
    unit.owner[unit.field][lang] = value;
  }
  return { applied, skipped, gloss };
}
/** The words of the pages in one language. set({ lang, ui, gloss }) takes the page pack of that language as it was
 * fetched (i18n/ui/<lang>.json) and the gloss table of the open job (applyPack). ui(key, korean, vars) is the
 * translation of a Korean template, shown only when the pack's fingerprint says it was made from that very Korean: a
 * sentence changed in the page code after its translation stands alone in Korean until the pack is made again. A slot
 * value is kept as it is, or written as { ko, tr } when it has words of its own in each language (label() makes one
 * from a job label). text(korean) is the gloss of a job label. Each gives '' when there is none. */
export function createWords() {
  let lang = '', texts = {}, source = {}, gloss = new Map();
  const prints = new Map();
  const printOf = (korean) => { if (!prints.has(korean)) prints.set(korean, fingerprint({ kind: 'text', ko: korean })); return prints.get(korean); };
  const text = (korean) => (lang && gloss.get(String(korean ?? ''))) || '';
  const side = (vars, pick) => Object.fromEntries(Object.entries(vars || {}).map(([name, value]) => [name, isPlainObject(value) ? pick(value) : value]));
  const said = (key, korean) => {
    const value = Object.hasOwn(texts, key) ? texts[key] : '';
    return lang && typeof value === 'string' && value.trim() && source[key] === printOf(String(korean ?? '')) ? value : '';
  };
  return Object.freeze({
    set(next = {}) {
      const pack = next.ui, code = PACK_LANGUAGES.includes(next.lang) ? next.lang : '';
      const fits = !!code && isPlainObject(pack) && pack.schema === PACK_SCHEMA && pack.job === 'ui' && pack.lang === code;
      lang = code;
      texts = fits && isPlainObject(pack.texts) ? pack.texts : {};
      source = fits && isPlainObject(pack.source) ? pack.source : {};
      gloss = next.gloss instanceof Map ? next.gloss : new Map();
    },
    get lang() { return lang; },
    ko: (korean, vars) => fill(korean, side(vars, (value) => value.ko)),
    ui: (key, korean, vars) => { const value = said(key, korean); return value ? fill(value, side(vars, (item) => item.tr || item.ko)) : ''; },
    label: (korean) => ({ ko: korean, tr: text(korean) || korean }),
    text,
  });
}
