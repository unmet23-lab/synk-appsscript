import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { validateJob, FORBIDDEN_RECORD_WORDS } from '../workday/engine/job-schema.mjs';
import { createWorkdaySession } from '../workday/engine/session.mjs';
import { buildRecord, keptRecord, recordLines, RECORD_WORDS } from '../workday/engine/record.mjs';
import { planRecordSheet, paintRecordSheet, SHEET, SHEET_FONT, GLOSS_FONT } from '../workday/engine/record-sheet.mjs';
import { applyPack, checkPack, createWords, fill, fingerprint, jobUnits, NATIVE_NAMES, PACK_LANGUAGES, PACK_SCHEMA, placeholdersOf, quotesOf } from '../workday/engine/i18n.mjs';
import { faults, uiUnits, pageCalls, pageMarks, UI_SOURCES, UI_PAGES } from '../workday/i18n/build.mjs';
import { publicFiles, workdayJobFiles } from '../server.mjs';

const WORKDAY = fileURLToPath(new URL('../workday/', import.meta.url));
const JOBS = path.join(WORKDAY, 'jobs');
const I18N = path.join(WORKDAY, 'i18n');
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const index = await readJson(path.join(JOBS, 'index.json'));
const jobs = await Promise.all(index.jobs.map(async (entry) => ({ entry, job: await readJson(path.join(JOBS, entry.id, 'job.json')), manifest: await readJson(path.join(JOBS, entry.id, 'manifest.json')) })));
const packOf = (id, lang) => readJson(path.join(I18N, id, `${lang}.json`));
const uiPacks = Object.fromEntries(await Promise.all(PACK_LANGUAGES.map(async (lang) => [lang, await packOf('ui', lang)])));
const terms = (await readJson(path.join(I18N, 'terms.json'))).jobs;
// The letters each language is written in: a translation in the wrong script is a pack put in the wrong place.
// Uzbek is written in Latin letters here, so for it the check is only that no Cyrillic or Devanagari slipped in.
const SCRIPT = {
  vi: /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/iu,
  uz: /[A-Za-z]/u,
  ne: /[ऀ-ॿ]/u,
  mn: /[Ѐ-ӿ]/u,
};
const NOT_SCRIPT = { vi: /[Ѐ-ӿऀ-ॿ]/u, uz: /[Ѐ-ӿऀ-ॿ]/u, ne: /[Ѐ-ӿ]/u, mn: /[ऀ-ॿ]/u };
// A value with no words of a language in it: a time, a number, a code or a name written in Latin letters.
const NEUTRAL = /^[\p{N}\s:.,~–()/A-Za-z·'"«»“”-]*$/u;
const inScript = (lang, value) => SCRIPT[lang].test(value) || NEUTRAL.test(value);

/** Plays every scene to its end with the first option (on a work screen, the first one not tried yet), answering in writing. */
function playAll(job) {
  const session = createWorkdaySession(job);
  for (const scene of job.scenes) {
    let state = session.startScene(scene.id);
    for (let guard = 0; guard < 300 && state.phase !== 'scene-end'; guard++) {
      if (state.phase === 'line' || state.phase === 'note') state = session.advance();
      else if (state.phase === 'tour') state = session.finishTour();
      else if (state.phase === 'say' && state.say.kind === 'work') state = session.choose(state.say.options.find((option) => !option.tried).id);
      // Said on to a guest in the learner's own language: aloud, so the record names that language.
      else if (state.phase === 'say' && state.say.kind === 'relay' && state.say.direction === 'out') state = session.submitSay({ mode: 'own-voice' });
      else if (state.phase === 'say') {
        if (state.say.kind === 'fork') session.choose(state.say.options[0].id);
        if (state.say.kind === 'report') session.toggleItem(state.say.items[0].id);
        state = session.submitSay({ mode: 'text', text: '네, 알겠습니다.' });
      } else throw new Error(`${job.id}/${scene.id}: unexpected phase ${state.phase}`);
    }
    assert.equal(state.phase, 'scene-end', `${job.id}/${scene.id} reaches its end`);
  }
  return session;
}
/** A 2D context that measures text by a fixed advance: 1 em for Hangul, 0.55 em otherwise (as the engine test). */
function measuringContext() {
  const calls = [];
  return { calls, font: '', fillStyle: '', textBaseline: '', textAlign: '',
    measureText(value) { const px = Number(/(\d+)px/.exec(this.font)?.[1] || 16); let width = 0; for (const letter of String(value)) width += /[ᄀ-ᇿ⺀-꓏가-힣＀-￯]/u.test(letter) ? px : px * 0.55; return { width }; },
    fillRect(...box) { calls.push(['rect', ...box]); }, fillText(value, x, y) { calls.push(['text', value, x, y, this.font, this.textAlign]); } };
}
/** A job with one language pack written into it, the way the job page does before the session starts. */
async function localized(job, lang) {
  const copy = structuredClone(job), pack = await packOf(job.id, lang);
  return { job: copy, pack, ...applyPack(copy, pack) };
}
function wordsFor(lang, gloss = new Map()) {
  const words = createWords();
  words.set({ lang, ui: uiPacks[lang], gloss });
  return words;
}

test('every pack carries every unit of its job and of the pages, made from the Korean they say now', async () => {
  assert.deepEqual(PACK_LANGUAGES, ['vi', 'uz', 'ne', 'mn']);
  for (const lang of PACK_LANGUAGES) assert.ok(NATIVE_NAMES[lang], `${lang} has its own name`);
  // Missing, empty or extra keys, a translation made from other Korean, a changed {slot} or 「quote」.
  assert.deepEqual(await faults(), []);
  for (const { job } of jobs) for (const lang of PACK_LANGUAGES) {
    const pack = await packOf(job.id, lang);
    assert.equal(pack.schema, PACK_SCHEMA);
    for (const [key, value] of Object.entries(pack.texts)) {
      assert.ok(inScript(lang, value), `${job.id}/${lang}: ${key} is written in ${lang} («${value}»)`);
      assert.ok(!NOT_SCRIPT[lang].test(value), `${job.id}/${lang}: ${key} holds letters of another language`);
    }
  }
  for (const lang of PACK_LANGUAGES) for (const [key, value] of Object.entries(uiPacks[lang].texts)) {
    assert.ok(inScript(lang, value), `ui/${lang}: ${key} is written in ${lang} («${value}»)`);
    assert.ok(!NOT_SCRIPT[lang].test(value), `ui/${lang}: ${key} holds letters of another language`);
  }
});

test('a job opens in every learner language with nothing left out, and still passes its own check', async () => {
  for (const { job, manifest } of jobs) for (const lang of PACK_LANGUAGES) {
    const { job: copy, applied, skipped, gloss } = await localized(job, lang);
    assert.equal(skipped, 0, `${job.id}/${lang}: no unit is skipped`);
    assert.equal(applied, jobUnits(job).length, `${job.id}/${lang}: every unit is applied`);
    assert.ok(gloss.get(job.title), `${job.id}/${lang}: the title has a gloss`);
    // With the language added to the hint languages, the scene table's own check finds every hint and guest line in it.
    copy.hintLanguages = [...new Set([...copy.hintLanguages, lang])];
    assert.deepEqual(validateJob(copy, manifest).errors, [], `${job.id}/${lang} scene table`);
    // The audio of the look-around is untouched: a pack never writes a file path.
    for (const [place, value] of Object.entries(copy.places)) for (const point of value.points) assert.equal(point.audio, job.places[place].points.find((item) => item.id === point.id).audio);
  }
  // A pack for another job, language or schema is not applied at all; a stale unit is left out on its own.
  const { job } = jobs[0], pack = await packOf(job.id, 'vi');
  assert.equal(applyPack(structuredClone(job), { ...pack, job: 'other' }).applied, 0);
  assert.equal(applyPack(structuredClone(job), { ...pack, lang: 'fr' }).applied, 0);
  const [first] = jobUnits(job).filter((unit) => unit.kind === 'hint');
  const stale = structuredClone(pack); stale.source[first.key] = '00000000';
  const copy = structuredClone(job), result = applyPack(copy, stale);
  assert.equal(result.skipped, 1);
  assert.equal(jobUnits(copy).find((unit) => unit.key === first.key).owner.hint.vi, first.owner.hint.vi, 'the hint stays as job.json has it');
});

test('a hint names the job\'s core terms in Korean, in every language', async () => {
  for (const { job } of jobs) {
    const list = terms[job.id];
    assert.ok(Array.isArray(list) && list.length >= 4, `${job.id} has core terms`);
    for (const lang of PACK_LANGUAGES) {
      const pack = await packOf(job.id, lang);
      for (const unit of jobUnits(job).filter((item) => item.kind === 'hint')) for (const term of list) {
        if (unit.ko.includes(term)) assert.ok(pack.texts[unit.key].includes(term), `${job.id}/${lang}: ${unit.key} names 「${term}」`);
      }
    }
  }
});

test('one Korean label reads one way, and the card says the job\'s own name', async () => {
  for (const lang of PACK_LANGUAGES) {
    const seen = new Map();
    for (const { entry, job } of jobs) {
      const pack = await packOf(job.id, lang);
      for (const unit of jobUnits(job).filter((item) => item.kind === 'text')) {
        const before = seen.get(unit.ko);
        if (before) assert.equal(pack.texts[unit.key], before, `${lang}: 「${unit.ko}」 reads the same everywhere`);
        else seen.set(unit.ko, pack.texts[unit.key]);
      }
      assert.equal(uiPacks[lang].texts[`card.${entry.id}.title`], pack.texts.title, `${lang}: the card of ${entry.id} has the job's title`);
    }
    for (const unit of await uiUnits(index)) if (seen.has(unit.ko)) assert.equal(uiPacks[lang].texts[unit.key], seen.get(unit.ko), `${lang}: ${unit.key} reads like the job label`);
  }
});

test('no translation brings in a score, a grade or a recommendation', async () => {
  // The Korean words the record keeps out, and the same meaning in each language. A unit whose Korean says the word
  // (「점수나 등급이 없어요」) or names an allowed term may carry it; nothing else may. The words for 「verified」 are left
  // to the back-translation review: in these languages they are also the everyday words for 확인 and 본인 인증.
  const NATIVE = {
    vi: ['điểm số', 'xếp loại', 'xếp hạng', 'khuyến nghị', 'đề xuất', 'trúng tuyển', 'đạt yêu cầu', 'không đạt'],
    uz: ['reyting', 'tavsiya', 'yaroqli', 'muvofiq keladi', 'imtihondan oʻtdi', 'kafolatlan'],
    ne: ['ग्रेड', 'मूल्याङ्कन', 'सिफारिस', 'उत्तीर्ण', 'ग्यारेन्टी'],
    mn: ['зэрэглэл', 'үнэлгээ', 'зөвлөмж', 'тэнцсэн', 'тэнцээгүй'],
  };
  const sources = [];
  for (const { job } of jobs) sources.push({ id: job.id, units: jobUnits(job), allowed: job.allowedTerms || [] });
  sources.push({ id: 'ui', units: await uiUnits(index), allowed: [] });
  for (const lang of PACK_LANGUAGES) for (const { id, units, allowed } of sources) {
    const pack = id === 'ui' ? uiPacks[lang] : await packOf(id, lang);
    for (const unit of units) {
      const said = FORBIDDEN_RECORD_WORDS.some((word) => unit.ko.includes(word)) || allowed.some((word) => unit.ko.includes(word));
      if (said) continue;
      const value = pack.texts[unit.key].toLowerCase();
      for (const word of FORBIDDEN_RECORD_WORDS) assert.ok(!value.includes(word), `${id}/${lang}: ${unit.key} avoids 「${word}」`);
      if (unit.kind === 'hint') continue; // help behind 「힌트」 may say 「알맞은 말」; the back-translation review reads it
      for (const word of NATIVE[lang]) assert.ok(!value.includes(word.toLowerCase()), `${id}/${lang}: ${unit.key} avoids «${word}»`);
    }
  }
});

test('the page code says each sentence through M once, and every data-ui element is read', async () => {
  const units = await uiUnits(index);
  const keys = new Set(units.map((unit) => unit.key));
  for (const file of UI_SOURCES) {
    const source = await readFile(path.join(WORKDAY, file), 'utf8');
    const calls = pageCalls(source);
    // Every M( is a call the build reads: a sentence written another way would never be translated.
    assert.equal(calls.length, (source.match(/\bM\(/gu) || []).length, `${file}: every M( call is read`);
    for (const call of calls) assert.ok(keys.has(call.key), `${file}: ${call.key} is a page word`);
  }
  for (const file of UI_PAGES) {
    const html = await readFile(path.join(WORKDAY, file), 'utf8');
    const marks = pageMarks(html);
    assert.equal(marks.length, (html.match(/\sdata-ui="/gu) || []).length, `${file}: every data-ui element holds only words`);
    for (const mark of marks) assert.ok(mark.ko && keys.has(mark.key), `${file}: ${mark.key}`);
  }
  for (const key of Object.keys(RECORD_WORDS)) assert.ok(keys.has(key), `the record word ${key} is a page word`);
  for (const lang of PACK_LANGUAGES) assert.deepEqual(checkPack(units, uiPacks[lang], { job: 'ui', lang }), []);
});

test('the page words follow the Korean they were made from, and switch with the language', async () => {
  const ko = '「{scene}」 장면을 마쳤어요.';
  const pack = { schema: PACK_SCHEMA, job: 'ui', lang: 'vi', texts: { 'rest.title': 'Đã xong cảnh 「{scene}」.' }, source: { 'rest.title': fingerprint({ kind: 'text', ko }) } };
  const words = createWords();
  assert.equal(words.ui('rest.title', ko, { scene: '아침' }), '', 'no language, no gloss');
  words.set({ lang: 'vi', ui: pack, gloss: new Map([['아침 인계', 'Bàn giao ca sáng']]) });
  assert.equal(words.lang, 'vi');
  const scene = words.label('아침 인계');
  assert.deepEqual(scene, { ko: '아침 인계', tr: 'Bàn giao ca sáng' });
  assert.equal(words.ko(ko, { scene }), '「아침 인계」 장면을 마쳤어요.', 'the Korean line takes the Korean of a slot');
  assert.equal(words.ui('rest.title', ko, { scene }), 'Đã xong cảnh 「Bàn giao ca sáng」.', 'the gloss takes the translation of a slot');
  assert.equal(words.ui('rest.title', '「{scene}」 장면이 끝났어요.', { scene }), '', 'Korean changed after the translation: no gloss');
  assert.equal(words.label('저녁 인계').tr, '저녁 인계', 'a label without a translation stays Korean');
  words.set({ lang: 'uz', ui: pack, gloss: new Map() });
  assert.equal(words.ui('rest.title', ko, { scene }), '', 'a pack of another language is not used');
  words.set({ lang: 'fr', ui: pack });
  assert.equal(words.lang, '', 'only a learner language can be set');
  words.set({});
  assert.equal(words.text('아침 인계'), '');
  // Every page word of every language shows under its Korean, fills every slot and keeps the Korean button names.
  const units = await uiUnits(index);
  for (const lang of PACK_LANGUAGES) {
    const each = wordsFor(lang);
    for (const unit of units) {
      const vars = Object.fromEntries(placeholdersOf(unit.ko).map((name) => [name, { ko: `‹${name}›`, tr: `‹${name}:${lang}›` }]));
      const shown = each.ui(unit.key, unit.ko, vars);
      assert.ok(shown, `${lang}: ${unit.key} shows a translation`);
      // The sentence of the language that is set, not of another one (a loan word such as 「Chat」 may read alike).
      const own = Object.fromEntries(placeholdersOf(unit.ko).map((name) => [name, `‹${name}:${lang}›`]));
      assert.equal(shown, fill(uiPacks[lang].texts[unit.key], own), `${lang}: ${unit.key} is the ${lang} sentence`);
      assert.ok(!/\{[A-Za-z]+\}/u.test(shown), `${lang}: ${unit.key} leaves no slot unfilled («${shown}»)`);
      for (const name of placeholdersOf(unit.ko)) assert.ok(shown.includes(`‹${name}:${lang}›`), `${lang}: ${unit.key} puts the ${lang} words of {${name}} in`);
      for (const quote of quotesOf(unit.ko)) if (!quote.includes('{')) assert.ok(shown.includes(`「${quote}」`), `${lang}: ${unit.key} keeps 「${quote}」`);
      assert.ok(!each.ko(unit.ko, vars).includes(`:${lang}›`), `${unit.key}: the Korean line never takes a translated slot`);
    }
  }
});

test('the record in two languages keeps its Korean rows and adds the learner\'s language under each', async () => {
  for (const { job } of jobs) {
    const data = playAll(job).serialize();
    const record = buildRecord(job, data, { serial: 'PW-20261204-ABCDEF', date: new Date(2026, 11, 4), name: 'Bat', decision: job.closing.reflection.decisions[0].id, hard: '밤 근무', ladder: { [job.closing.ladder.items[0].id]: '3급' } });
    const plain = recordLines(record);
    assert.equal(plain.gloss, undefined, 'Korean alone has no second language');
    for (const lang of PACK_LANGUAGES) {
      const { gloss } = await localized(job, lang);
      const lines = recordLines(record, { words: wordsFor(lang, gloss) });
      const { gloss: under, ...korean } = lines;
      assert.deepEqual(korean, plain, `${job.id}/${lang}: the Korean rows are unchanged`);
      assert.equal(under.lang, lang);
      assert.equal(under.meta.length, plain.meta.length);
      assert.equal(under.sections.length, plain.sections.length);
      under.sections.forEach((section, at) => {
        assert.equal(section.rows.length, plain.sections[at].rows.length, `${job.id}/${lang}: section ${at + 1} rows line up`);
        assert.ok(section.title, `${job.id}/${lang}: section ${at + 1} has a title`);
      });
      assert.equal(under.notice.length, plain.notice.length);
      for (const value of [under.heading, under.edition, under.serial, ...under.meta, ...under.notice.slice(0, 2)]) assert.ok(value && inScript(lang, value), `${job.id}/${lang}: a gloss row in ${lang} («${value}»)`);
      assert.ok(under.heading.includes(gloss.get(job.title)), `${job.id}/${lang}: the heading names the job in ${lang}`);
      assert.ok(under.serial.endsWith('PW-20261204-ABCDEF'), 'the record number is kept as it is');
      // What the learner wrote is not repeated under it (only the name row keeps the name, as the Korean row does).
      assert.ok(!JSON.stringify(under).includes('밤 근무') && !JSON.stringify(under).includes('3급'), `${job.id}/${lang}: the learner's own words are not glossed`);
      assert.equal(under.meta.filter((row) => row.includes('Bat')).length, 1, `${job.id}/${lang}: the name stays in the name row only`);
      const everything = JSON.stringify(under);
      for (const word of FORBIDDEN_RECORD_WORDS) assert.ok(!everything.includes(word), `${job.id}/${lang}: the gloss avoids 「${word}」`);
    }
  }
});

test('a kept record shown in two languages: the rows only the account adds stay Korean, the rest lines up', async () => {
  const { job } = jobs.find((item) => item.job.id === 'care-home');
  const record = buildRecord(job, playAll(job).serialize(), { serial: 'PW-20261204-ABCDEF', date: new Date(2026, 11, 4), name: 'Bat', view: 'quest' });
  const kept = keptRecord(record), keptAt = '2026-12-04T15:30:00.000Z';
  for (const lang of PACK_LANGUAGES) {
    const { gloss } = await localized(job, lang);
    const words = wordsFor(lang, gloss);
    const { gloss: under, ...korean } = recordLines(kept, { keptAt, words });
    assert.deepEqual(korean, recordLines(kept, { keptAt }), `${lang}: the Korean rows are unchanged`);
    assert.equal(under.meta.length, korean.meta.length);
    assert.equal(under.notice.length, korean.notice.length);
    korean.meta.forEach((row, at) => assert.equal(!!under.meta[at], !row.startsWith('계정에 남긴 날'), `${lang}: «${row}»`));
    assert.ok(under.meta.some((row) => row.includes('Quest')), `${lang}: the way it was seen is the one on the sheet`);
    assert.ok(inScript(lang, under.notice[0]) && under.notice[1] === '' && under.serial === '', `${lang}: what only the account copy says has no translation yet`);
    // Every other row reads as on the device: the translations come from the rows themselves, not from a second copy.
    const device = recordLines(record, { words }).gloss;
    assert.deepEqual(under.sections, device.sections, `${lang}: the same rows, with the same translations`);
    assert.ok(under.sections.flatMap((section) => section.rows).filter(Boolean).length >= 8, `${lang}: the rows are translated`);
    // Read back before it is kept, the same record is the device sheet again.
    assert.deepEqual(recordLines(kept, { words }).gloss, device);
  }
});

test('a two-language sheet fits its margins in every language, Devanagari and tone marks included', async () => {
  const { job } = jobs.find((item) => item.job.id === 'care-home');
  const record = buildRecord(job, playAll(job).serialize(), { serial: 'PW-20261204-ABCDEF', date: new Date(2026, 11, 4), name: 'Sita Shrestha', decision: job.closing.reflection.decisions[0].id, hard: '밤 근무가 힘들 것 같아요.', ladder: { [job.closing.ladder.items[0].id]: '3급, 2026년 10월' } });
  for (const lang of PACK_LANGUAGES) {
    const { gloss } = await localized(job, lang);
    const lines = recordLines(record, { words: wordsFor(lang, gloss) });
    const context = measuringContext();
    const plan = planRecordSheet(context, lines);
    assert.ok(plan.pages.length <= 2, `${lang}: a usual record in two languages is one or two sheets (${plan.pages.length})`);
    assert.ok(plan.scale >= 0.85, `${lang}: the text is never shrunk below a readable size`);
    for (const [at, page] of plan.pages.entries()) {
      for (const item of page) if (item.text !== undefined) assert.ok(item.y + 10 < plan.limit, `${lang} sheet ${at + 1}: no row runs into the notice`);
      context.calls.length = 0;
      paintRecordSheet(context, plan, lines, at);
      const drawn = context.calls.filter((call) => call[0] === 'text');
      // The foot of each letter counts, so the translated record number under the Korean one is held to the margin too.
      for (const [, value, x, y, font] of drawn) assert.ok(x >= SHEET.margin - 1 && x <= SHEET.width - SHEET.margin + 1 && y + Number(/(\d+)px/u.exec(font)[1]) <= SHEET.height - SHEET.margin, `${lang} sheet ${at + 1}: «${value}» stays inside the margins`);
      // No line runs past the right margin: a long Nepali or Vietnamese row is wrapped like a Korean one.
      for (const [, value, x, , font, align] of drawn) {
        context.font = font;
        const width = context.measureText(value).width, left = align === 'right' ? x - width : align === 'center' ? x - width / 2 : x;
        assert.ok(left >= SHEET.margin - 1 && left + width <= SHEET.width - SHEET.margin + 1, `${lang} sheet ${at + 1}: «${value}» fits the line`);
      }
      assert.ok(drawn.some(([, value]) => value.startsWith('기록 번호')), `${lang} sheet ${at + 1}: carries the record number`);
      // The translated record number does not leave its smaller type on the address drawn after it.
      const address = drawn.find(([, value]) => value.startsWith('synk.im/path/workday'));
      assert.equal(address?.[4], `600 26px ${SHEET_FONT}`, `${lang} sheet ${at + 1}: the address keeps the type of the Korean sheet`);
      assert.ok(drawn.some(([, value]) => SCRIPT[lang].test(value)), `${lang} sheet ${at + 1}: shows the learner's language`);
    }
  }
});

test('a row and its translation stay on one sheet: a continued sheet never opens with a translation', async () => {
  const { job } = jobs.find((item) => item.job.id === 'care-home');
  const record = buildRecord(job, playAll(job).serialize(), { serial: 'PW-20261204-ABCDEF', date: new Date(2026, 11, 4), name: 'Bat', decision: job.closing.reflection.decisions[0].id });
  for (const lang of PACK_LANGUAGES) {
    const { gloss } = await localized(job, lang);
    const lines = recordLines(record, { words: wordsFor(lang, gloss) });
    // Every row that has a translation, as the record shows them.
    const pairs = lines.sections.flatMap((section, at) => section.rows.map((value, index) => [value, lines.gloss.sections[at].rows[index]])).filter(([, note]) => note);
    assert.ok(pairs.length >= 4, `${lang}: the record has translated rows to try`);
    let continued = 0;
    // Longer and longer records, so the foot of a sheet falls at every place in a row and its translation.
    for (let count = 10; count <= 70; count++) {
      const rows = Array.from({ length: count }, (_, n) => pairs[n % pairs.length]);
      const long = { ...lines, sections: [{ title: lines.sections[0].title, rows: rows.map(([value]) => value) }], gloss: { ...lines.gloss, sections: [{ title: lines.gloss.sections[0].title, rows: rows.map(([, note]) => note) }] } };
      for (const page of planRecordSheet(measuringContext(), long).pages.slice(1)) {
        continued++;
        const texts = page.filter((item) => item.text !== undefined);
        assert.ok(texts[0].text.endsWith('(이어서)'), `${lang}: a continued sheet says so first`);
        assert.ok(!texts[1].font.includes(GLOSS_FONT), `${lang} (${count} rows): a continued sheet opens with a Korean row, not with the translation of the row before («${texts[1].text}»)`);
      }
    }
    assert.ok(continued > 0, `${lang}: some of these records run onto a second sheet`);
  }
});

test('the pack tool sends each unit with the fingerprint of its Korean, and gathers nothing it cannot match', async () => {
  const run = (...args) => spawnSync(process.execPath, [path.join(I18N, 'build.mjs'), ...args], { encoding: 'utf8' });
  const scratch = await mkdtemp(path.join(tmpdir(), 'workday-i18n-'));
  const sent = path.join(scratch, 'sent'), empty = path.join(scratch, 'empty'), none = path.join(scratch, 'none');
  // The packs as they are now: the tool must leave every one of them as it found it.
  const packFiles = [];
  for (const entry of await readdir(I18N, { withFileTypes: true })) if (entry.isDirectory()) for (const lang of PACK_LANGUAGES) packFiles.push(path.join(I18N, entry.name, `${lang}.json`));
  const before = new Map(await Promise.all(packFiles.map(async (file) => [file, await readFile(file, 'utf8').catch(() => null)])));
  try {
    let result = run('--입력', sent, '--언어', 'vi');
    assert.equal(result.status, 0, result.stderr);
    for (const { entry, job } of jobs) {
      const { units } = await readJson(path.join(sent, `${entry.id}.vi.json`));
      assert.deepEqual(units.map((row) => row.print), jobUnits(job).map((unit) => fingerprint(unit)), `${entry.id}: each unit sent carries the fingerprint of its Korean now`);
    }
    assert.deepEqual((await readJson(path.join(sent, 'ui.vi.json'))).units.map((row) => row.print), (await uiUnits(index)).map((unit) => fingerprint(unit)), 'the page words sent carry their fingerprints');
    // Without the folder that was sent, or with nothing translated to gather, no pack is written and the run fails.
    await mkdir(empty, { recursive: true });
    for (const args of [['--모으기', none], ['--모으기', empty], ['--모으기', empty, '--보낸', none], ['--모으기', empty, '--보낸', sent, '--언어', 'vi']]) {
      result = run(...args);
      assert.equal(result.status, 1, `${args.join(' ')} ends in failure`);
    }
    assert.match(result.stdout, /그대로/u, 'it says each pack is left as it was');
  } finally {
    const changed = [];
    for (const [file, text] of before) {
      const now = await readFile(file, 'utf8').catch(() => null);
      if (now === text) continue;
      changed.push(path.relative(I18N, file));
      if (text === null) await rm(file, { force: true }); else await writeFile(file, text, 'utf8');
    }
    await rm(scratch, { recursive: true, force: true });
    assert.deepEqual(changed, [], 'the pack tool left every pack as it was');
  }
});

test('the packs of open jobs are served, and the tool that makes them is not', async () => {
  const served = new Set(await publicFiles());
  const jobFiles = await workdayJobFiles();
  for (const lang of PACK_LANGUAGES) {
    assert.ok(served.has(`workday/i18n/ui/${lang}.json`), `the page words in ${lang} are served`);
    for (const { entry } of jobs.filter((item) => item.entry.status === 'open')) assert.ok(jobFiles.includes(`workday/i18n/${entry.id}/${lang}.json`), `${entry.id}/${lang} is served`);
  }
  assert.ok(served.has('workday/engine/i18n.mjs'));
  assert.ok(![...served].some((file) => /^workday\/i18n\/(?:build\.mjs|terms\.json|검수)/u.test(file)), 'the pack tool, the term list and the review notes stay private');
  // Nothing in the language module names an occupation: it reads whatever the scene table says.
  assert.ok(!/어르신|요양|돌봄|간호|공장/.test(await readFile(path.join(WORKDAY, 'engine/i18n.mjs'), 'utf8')));
});
