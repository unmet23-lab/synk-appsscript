#!/usr/bin/env node
/** 모국어 팩 손질 도구. 공개하지 않는다(서버 목록에 없다). 쓰는 법:
 *   node experiences/path-vr/workday/i18n/build.mjs --검사
 *        모든 팩을 지금 장면표와 화면 코드에 대 본다(빠진 키, 빈 번역, 남는 키, 원문 지문, {자리}와 「」). 걸리면 종료코드 1
 *   node experiences/path-vr/workday/i18n/build.mjs --입력 <폴더> [--언어 vi,uz]
 *        번역할 단위를 직업·언어마다 JSON으로 낸다. 몽골어·베트남어 힌트에는 job.json에 이미 있는 값을 함께 싣는다
 *   node experiences/path-vr/workday/i18n/build.mjs --모으기 <번역 폴더> --보낸 <그때 낸 --입력 폴더> [--언어 …]
 *        번역 결과(text.<lang>.json은 한국어 → 번역, <job>.<lang>.hint.json과 ui.<lang>.json은 키 → 번역)를 팩으로 엮고
 *        키마다 원문 지문을 적는다. 키로 받은 번역은 보낸 입력의 지문이 지금 원문과 같을 때만 넣는다(그사이 한국어가 바뀐 키는 빠지고
 *        --검사가 이름을 댄다). 몽골어·베트남어 힌트는 결과가 없으면 job.json의 값을 그대로 쓴다. 결과 파일이 없거나 못 읽은 팩,
 *        넣을 번역이 하나도 없는 팩은 덮지 않고 그대로 두며 종료코드 1로 끝난다
 *   node experiences/path-vr/workday/i18n/build.mjs --대조글 <폴더> [--언어 …] [--직업 care-home,ui]
 *        tools/현지어대조.js · tools/몽골어대조.js에 넣을 「한국어 / --- / 번역」 글과 줄 번호 → 키 표를 낸다 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { jobUnits, cardUnits, checkPack, fingerprint, PACK_LANGUAGES, PACK_SCHEMA } from '../engine/i18n.mjs';
import * as record from '../engine/record.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORKDAY = path.resolve(HERE, '..');
const JOBS = path.join(WORKDAY, 'jobs');
export const UI_SOURCES = Object.freeze(['play.mjs', 'hub.mjs']);
export const UI_PAGES = Object.freeze(['index.html', 'play.html']);
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const writeJson = (file, value) => writeFile(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');

/** The jobs that have a scene table, in catalogue order. */
export async function catalogue() {
  const index = await readJson(path.join(JOBS, 'index.json'));
  const jobs = [];
  for (const entry of index.jobs || []) {
    const job = await readJson(path.join(JOBS, entry.id, 'job.json')).catch(() => null);
    if (job) jobs.push({ entry, job });
  }
  return { index, jobs };
}

/** M('키', '한국어') calls of one page module. */
export const pageCalls = (source) => [...source.matchAll(/\bM\(\s*'([\w.-]+)',\s*'((?:[^'\\\n]|\\.)*)'/gu)].map((match) => ({ key: match[1], ko: match[2].replace(/\\(.)/gu, '$1') }));
/** data-ui elements of one page: an element holding only text. */
export const pageMarks = (html) => [...html.matchAll(/\sdata-ui="([\w.-]+)"[^>]*>([^<]*)</gu)].map((match) => ({ key: match[1], ko: match[2].trim() }));

/** The words of the pages: M() calls in the page code, data-ui elements, the record sheet and the catalogue cards. */
export async function uiUnits(index) {
  const units = new Map();
  const add = ({ key, ko }, where) => {
    const before = units.get(key);
    if (before && before.ko !== ko) throw new Error(`${where}: ${key}의 한국어가 앞의 것과 달라요(«${before.ko}» / «${ko}»).`);
    units.set(key, { key, kind: 'text', ko });
  };
  for (const file of UI_SOURCES) for (const call of pageCalls(await readFile(path.join(WORKDAY, file), 'utf8'))) add(call, file);
  for (const file of UI_PAGES) for (const mark of pageMarks(await readFile(path.join(WORKDAY, file), 'utf8'))) add(mark, file);
  for (const [key, ko] of Object.entries(record.RECORD_WORDS || {})) add({ key, ko }, 'engine/record.mjs');
  for (const entry of index.jobs || []) for (const unit of cardUnits(entry)) add(unit, 'jobs/index.json');
  return [...units.values()];
}

/** Every fault of every pack. */
export async function faults() {
  const { index, jobs } = await catalogue(), errors = [];
  for (const { entry, job } of jobs) for (const lang of PACK_LANGUAGES) errors.push(...checkPack(jobUnits(job), await readJson(path.join(HERE, entry.id, `${lang}.json`)).catch(() => null), { job: entry.id, lang }));
  const ui = await uiUnits(index);
  for (const lang of PACK_LANGUAGES) errors.push(...checkPack(ui, await readJson(path.join(HERE, 'ui', `${lang}.json`)).catch(() => null), { job: 'ui', lang }));
  return errors;
}

const option = (name) => { const at = process.argv.indexOf(name); return at > -1 ? process.argv[at + 1] : undefined; };
const languages = () => (option('--언어') ? option('--언어').split(',') : [...PACK_LANGUAGES]);
const inlineOf = (unit, lang) => (unit.kind === 'text' ? '' : unit.owner[unit.field][lang] || '');

async function inputs(folder) {
  const { index, jobs } = await catalogue();
  await mkdir(folder, { recursive: true });
  // print: the unit's fingerprint when it was sent, so --모으기 can tell a key whose Korean changed since.
  for (const lang of languages()) {
    for (const { entry, job } of jobs) {
      const rows = jobUnits(job).map((unit) => ({ key: unit.key, kind: unit.kind, ko: unit.ko, ...(unit.en ? { en: unit.en } : {}), ...Object.fromEntries(['mn', 'vi'].filter((code) => inlineOf(unit, code)).map((code) => [code, inlineOf(unit, code)])), print: fingerprint(unit) }));
      await writeJson(path.join(folder, `${entry.id}.${lang}.json`), { job: entry.id, lang, title: job.title, units: rows });
    }
    await writeJson(path.join(folder, `ui.${lang}.json`), { job: 'ui', lang, units: (await uiUnits(index)).map((unit) => ({ ...unit, print: fingerprint(unit) })) });
  }
  console.log(`번역 입력: ${folder}`);
}

/** Packs from translator output. The --입력 folder that was sent (--보낸) says which Korean each key had then: a key
 * translated from Korean that has changed since stays out, so --검사 names it. A pack whose result file is missing or
 * unreadable, or that would come out empty, is left as it is, and the run ends with code 1. */
async function assemble(folder, sentFolder) {
  if (!existsSync(folder)) throw new Error(`번역 결과 폴더가 없어요: ${folder}`);
  if (!sentFolder || !existsSync(sentFolder)) throw new Error('--보낸 <그때 낸 --입력 폴더>를 함께 줘요. 그때의 한국어와 지금 한국어가 같은 키만 팩에 넣어요.');
  const { index, jobs } = await catalogue(), problems = [];
  const read = (dir, name) => readJson(path.join(dir, name)).catch((error) => { problems.push(`${dir === folder ? '결과' : '보낸 입력'} ${name}: ${error.code === 'ENOENT' ? '없어요' : '읽지 못했어요'}`); return null; });
  for (const lang of languages()) {
    const byKorean = await read(folder, `text.${lang}.json`);
    const write = async (job, units, keyed, sent) => {
      if (!keyed || !byKorean || !sent) return `${job} 그대로`;
      const printOf = new Map((sent.units || []).map((unit) => [unit.key, unit.print]));
      const texts = {}, source = {};
      let changed = 0;
      for (const unit of units) {
        const print = fingerprint(unit), mine = typeof keyed[unit.key] === 'string' ? keyed[unit.key].trim() : '';
        // A keyed translation counts only if its Korean is the one sent; one found by its Korean, or job.json's own value, is current.
        const current = mine && printOf.get(unit.key) === print;
        if (mine && !current) changed++;
        const value = current ? mine : unit.kind === 'text' ? byKorean[unit.ko] : inlineOf(unit, lang);
        if (typeof value !== 'string' || !value.trim()) continue;
        texts[unit.key] = value.trim(); source[unit.key] = print;
      }
      if (!Object.keys(texts).length) { problems.push(`${job}.${lang}: 넣을 번역이 없어 그대로 둬요`); return `${job} 그대로`; }
      await mkdir(path.join(HERE, job), { recursive: true });
      await writeJson(path.join(HERE, job, `${lang}.json`), { schema: PACK_SCHEMA, job, lang, texts, source });
      return `${job} ${Object.keys(texts).length}${changed ? `(한국어가 바뀐 키 ${changed}개 뺌)` : ''}`;
    };
    const counts = [];
    for (const { entry, job } of jobs) counts.push(await write(entry.id, jobUnits(job), await read(folder, `${entry.id}.${lang}.hint.json`), await read(sentFolder, `${entry.id}.${lang}.json`)));
    counts.push(await write('ui', await uiUnits(index), await read(folder, `ui.${lang}.json`), await read(sentFolder, `ui.${lang}.json`)));
    console.log(`${lang}: ${counts.join(', ')}`);
  }
  for (const problem of problems) console.log(`  ! ${problem}`);
  if (problems.length) process.exitCode = 1;
}

async function compareTexts(folder) {
  const { index, jobs } = await catalogue(), wanted = option('--직업')?.split(',');
  await mkdir(folder, { recursive: true });
  const clean = (value) => String(value).replace(/\s*\n\s*/gu, ' ').trim();
  const sets = [...jobs.map(({ entry, job }) => ({ id: entry.id, units: jobUnits(job) })), { id: 'ui', units: await uiUnits(index) }].filter((set) => !wanted || wanted.includes(set.id));
  for (const lang of languages()) for (const set of sets) {
    const pack = await readJson(path.join(HERE, set.id, `${lang}.json`)).catch(() => null);
    if (!pack) continue;
    const rows = set.units.filter((unit) => pack.texts?.[unit.key]);
    const korean = rows.map((unit, at) => `${at + 1}. ${clean(unit.ko || '(장면 맥락 없음)')}${unit.en ? ` ‖ 영어 힌트: ${clean(unit.en)}` : ''}`);
    const local = rows.map((unit, at) => `${at + 1}. ${clean(pack.texts[unit.key])}`);
    await writeFile(path.join(folder, `${set.id}.${lang}.txt`), `${korean.join('\n')}\n---\n${local.join('\n')}\n`, 'utf8');
    await writeJson(path.join(folder, `${set.id}.${lang}.keys.json`), rows.map((unit) => ({ key: unit.key, kind: unit.kind })));
  }
  console.log(`대조글: ${folder}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (option('--입력')) await inputs(path.resolve(option('--입력')));
  else if (option('--모으기')) await assemble(path.resolve(option('--모으기')), option('--보낸') && path.resolve(option('--보낸'))).catch((error) => { console.error(`멈춤: ${error.message}`); process.exitCode = 1; });
  else if (option('--대조글')) await compareTexts(path.resolve(option('--대조글')));
  else {
    const errors = await faults();
    for (const line of errors.slice(0, 200)) console.log(line);
    console.log(errors.length ? `걸림 ${errors.length}건` : '모든 팩이 원문과 맞아요.');
    process.exitCode = errors.length ? 1 : 0;
  }
}
