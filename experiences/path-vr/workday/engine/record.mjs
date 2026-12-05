/** 체험 기록 한 장 — what happened in the experience, written from the session data.
 * It lists events only. There is no score, grade, recommendation or fit judgement anywhere:
 * nobody has measured this record against real work, and before a job-placement registration
 * SYNK may not recommend a person to an employer (design 4-4, 4-10). It states only what the
 * page can confirm: which option was pressed and how the turn was answered — never what was
 * said. The learner types every free-text field and hands the sheet to an employer themselves.
 * Only when the learner presses 「내 계정에 남기기」 does the sheet (as keptRecord) go to their own SYNK
 * account; from there the learner alone may open a check address (docs/계정기록_설계.md). */
import { sceneSayIds, sceneWorkIds } from './session.mjs';
import { LANGUAGE_NAMES } from './job-schema.mjs';
import { fill } from './i18n.mjs';
import { RECORD_LIMITS, PRODUCED, CHOICE_HOW, choiceKey, keptDay, dropHidden } from './record-words.mjs';

export { RECORD_LIMITS, CHOICE_HOW, choiceKey, keptDay };

/** The Korean words of the sheet, by key. When the learner picks a language, the page shows each row with its
 * translation from i18n/ui under it; the Korean rows themselves never change. */
export const RECORD_WORDS = Object.freeze({
  'record.notice.1': '이 기록은 체험에서 일어난 일을 적은 것입니다. 한국어 실력이나 일하는 기술을 재지 않았고, 채용 여부를 판단하는 자료가 아닙니다.',
  // The keep button is not on the page yet (switch off, design 2판 8절). When it ships, this line says
  // 「'내 계정에 남기기'를 누르지 않으면」 and the old line joins a retired list that keptRecord also drops.
  'record.notice.2': '본인이 자기 기기에서 만들었습니다. SYNK는 이 기록을 받거나 보관하지 않고, 고용주에게 보내지 않습니다.',
  'record.heading': '체험 기록 — {title}',
  'record.edition': 'PATH 일터 체험 · {role}',
  'record.meta.name': '이름 {name}',
  'record.meta.date': '체험한 날 {date}',
  'record.meta.view': '본 방식 {view}',
  'record.meta.speak': '답한 방식 {speak}',
  'record.serial': '기록 번호(본인 기기에서 만듦) {serial}',
  'record.view.screen': '화면',
  'record.speak.voice': '음성',
  'record.speak.text': '글',
  'record.speak.mixed': '음성과 글',
  'record.section.done': '끝까지 했는가',
  'record.section.korean': '한국어로 한 일',
  'record.section.own': '모국어로 전한 것',
  'record.section.ownForeign': '모국어나 외국어로 전한 것',
  'record.section.tools': '일터의 도구를 다룬 것',
  'record.section.choices': '일터에서 고른 것',
  'record.section.reflection': '체험 뒤 본인의 답',
  'record.section.ladder': '준비 사다리(본인이 적음, 증빙은 본인이 따로 냄)',
  'record.done.scenes': '마친 장면 {scenes}개(모두 {of}개)',
  'record.done.minutes': '걸린 시간 {minutes}분',
  'record.done.replayed': '다시 한 장면 {count}개',
  'record.korean.voice': '말로 답한 것 {count}번',
  'record.korean.text': '글로 답한 것 {count}번',
  'record.korean.example': '예시 문장으로 답한 것 {count}번',
  'record.korean.reported': '고른 일만 보고한 것 {count}번',
  'record.korean.none': '이 기록에 적힌 답이 없습니다.',
  'record.korean.unaided': '힌트나 예시를 열지 않고 답한 것 {count}번',
  'record.korean.hints': '힌트 {hints}번',
  'record.korean.replays': '다시 듣기 {replays}번 · 힌트 {hints}번',
  ...Object.fromEntries(Object.entries(PRODUCED).map(([mode, how]) => [`record.produced.${mode}`, how])),
  'record.produced.reported': '고른 일만 보고함',
  'record.own.own-voice': '{language}로 말함',
  'record.own.own-text': '{language}로 씀',
  'record.own.example': '예시를 보고 전함',
  'record.language.own': '모국어',
  ...Object.fromEntries(Object.entries(LANGUAGE_NAMES).map(([code, name]) => [`record.language.${code}`, name])),
  'record.choices.none': '고른 갈림길이 아직 없습니다.',
  'record.choice.reason': '까닭',
  'record.reflection.decision': '오늘 해 보니',
  'record.reflection.hard': '이 일에서 힘들 것 같은 점',
});
const W = RECORD_WORDS;
export const RECORD_NOTICE = Object.freeze([W['record.notice.1'], W['record.notice.2']]);
/** The notice of a sheet the learner kept in their SYNK account: the first sentence is the same, the second says where it is now. */
export const keptNotice = (keptAt) => [RECORD_NOTICE[0], `본인이 ${keptDay(keptAt)} SYNK 계정에 남긴 기록입니다. 남긴 뒤로 바뀌지 않았고, 확인 주소는 본인이 켜고 끕니다. SYNK는 이 기록을 고용주에게 먼저 보내지 않습니다.`];
const VIEW = Object.freeze({ screen: W['record.view.screen'], quest: 'Quest' });
const SPEAK = Object.freeze({ voice: W['record.speak.voice'], text: W['record.speak.text'], mixed: W['record.speak.mixed'] });
// A turn said on to a guest in the learner's own language (relay out). It is not Korean, so it never joins the Korean tallies.
const OWN = Object.freeze({ 'own-voice': true, 'own-text': true, example: true });
/** 「모국어로 말함」, or for a person who speaks one language 「영어로 말함」. */
const ownHow = (language, produced) => (produced === 'example' ? W['record.own.example'] : fill(W[`record.own.${produced}`], { language: language ? LANGUAGE_NAMES[language] || language : W['record.language.own'] }));
/** Back from a row's Korean to the words it was made of, for the learner's language: how a turn was answered, and how it was passed on. */
const HOW_KEY = new Map([...Object.keys(PRODUCED), 'reported'].map((mode) => [W[`record.produced.${mode}`], `record.produced.${mode}`]));
const OWN_HOW = new Map(['', ...Object.keys(LANGUAGE_NAMES)].flatMap((language) => Object.keys(OWN).map((produced) => [ownHow(language, produced), { language, produced }])));
/** 「라벨 · 방식」 as its label and its way of answering. A label may hold ' · ' itself; the way it was answered never does. */
const splitRow = (row) => { const at = row.lastIndexOf(' · '); return at < 0 ? [row, ''] : [row.slice(0, at), row.slice(at + 3)]; };
/** The learner's words as one line: runs of space become one, and hidden letters and direction marks go (they show nothing). */
const trim = (value, limit) => Array.from(dropHidden(String(value ?? '').replace(/\s+/gu, ' ')).replace(/ {2,}/gu, ' ').trim()).slice(0, limit).join('');
const ymd = (date, separator) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join(separator);

/** PW-YYYYMMDD-XXXXXX. Made on the device from the date and random bytes; it is a label for the
 * learner's own copy. A kept copy keeps the label in the learner's own account; a check address
 * uses its own separate code, never this label. */
export function recordSerial(date, randomBytes) {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = Array.from(randomBytes || []).slice(0, 6);
  if (bytes.length !== 6 || bytes.some((value) => !Number.isInteger(value) || value < 0 || value > 255)) throw new RangeError('기록 번호에는 무작위 바이트 6개가 필요해요.');
  return `PW-${ymd(date, '')}-${bytes.map((value) => alphabet[value % alphabet.length]).join('')}`;
}

/** films: whether this run could play any film. Without films nothing was heard, so the sheet does not count replays. */
export function buildRecord(job, data, { name = '', reasons = {}, hard = '', decision = '', ladder = {}, view = 'screen', date = new Date(), serial, films = true } = {}) {
  if (!serial) throw new TypeError('기록 번호가 필요해요.');
  const done = job.scenes.filter((scene) => data.scenes?.[scene.id]?.done === true);
  const steps = new Map();
  for (const scene of job.scenes) for (const step of scene.steps) if (['say', 'report', 'relay', 'work'].includes(step.type)) steps.set(step.id, step);
  const outward = (id) => steps.get(id)?.type === 'relay' && steps.get(id).direction === 'out';
  const asked = done.flatMap((scene) => sceneSayIds(scene));
  const answered = asked.map((id) => ({ id, entry: data.says?.[id] })).filter(({ entry }) => entry);
  const entries = answered.filter(({ id }) => !outward(id));
  const languageOf = (id) => job.cast?.[steps.get(id)?.who]?.language || '';
  const ownEntries = answered.filter(({ id, entry }) => outward(id) && OWN[entry.produced]);
  const own = ownEntries.map(({ id, entry }) => `${steps.get(id).record} · ${ownHow(languageOf(id), entry.produced)}`);
  const ownForeign = ownEntries.some(({ id }) => languageOf(id));
  // A report sent with 「말하지 않고 보고하기」 is stored as example, but there is no example sentence in a report: it is its own tally.
  const isReport = (id) => steps.get(id)?.type === 'report';
  const count = (mode) => entries.filter(({ id, entry }) => entry.produced === mode && !(mode === 'example' && isReport(id))).length;
  const reported = entries.filter(({ id, entry }) => entry.produced === 'example' && isReport(id)).length;
  const direct = entries.filter(({ entry }) => entry.produced === 'voice' || entry.produced === 'text');
  const modes = new Set(direct.map(({ entry }) => entry.produced));
  const activeMs = done.reduce((sum, scene) => sum + (data.scenes[scene.id].activeMs || 0), 0);
  const how = (id) => (isReport(id) && data.says?.[id]?.produced === 'example' ? W['record.produced.reported'] : PRODUCED[data.says?.[id]?.produced] || '');
  const choices = job.closing.forks.flatMap((fork) => {
    const chosen = data.forks?.[fork.id], step = steps.get(fork.id);
    if (!chosen || !step || data.scenes?.[data.forkScene?.[fork.id]]?.done !== true) return [];
    // The option's own words, as pressed. A report states only whether the key event was in it.
    const text = step.type === 'report' ? step.record[chosen] : step.options.find((option) => option.id === chosen)?.label;
    return text ? [{ scene: fork.scene, text, how: how(fork.id), reason: trim(reasons[fork.id], RECORD_LIMITS.reason) }] : [];
  });
  const turns = entries.filter(({ id, entry }) => ['say', 'relay'].includes(steps.get(id)?.type) && !steps.get(id).options && PRODUCED[entry.produced]).map(({ id }) => `${steps.get(id).record} · ${how(id)}`);
  // Tools of the job the learner handled: what was done, never whether it was right.
  const tools = done.flatMap((scene) => sceneWorkIds(scene)).filter((id) => data.works?.[id]).map((id) => steps.get(id).record);
  const decisionLabel = job.closing.reflection.decisions.find((item) => item.id === decision)?.label || '';
  return {
    job: { id: job.id, title: job.title, role: job.role, edition: job.edition },
    serial, issuedAt: ymd(date, '-'),
    name: trim(name, RECORD_LIMITS.name),
    view: VIEW[view] || VIEW.screen,
    speak: modes.size === 2 ? SPEAK.mixed : modes.has('voice') ? SPEAK.voice : modes.has('text') ? SPEAK.text : '',
    // A scene left open counts its time, so a sheet tells at most ten hours; the counts stop at 9999 the same way.
    completed: { scenes: done.length, of: job.scenes.length, minutes: Math.min(RECORD_LIMITS.minutes, activeMs > 0 ? Math.max(1, Math.round(activeMs / 60000)) : 0), replayedScenes: done.filter((scene) => (data.scenes[scene.id].finishes ?? 1) > 1).length },
    korean: { voice: count('voice'), text: count('text'), example: count('example'), reported, unaided: direct.filter(({ entry }) => !entry.helped).length, replays: films ? Math.min(RECORD_LIMITS.count, data.counts?.replays || 0) : null, hints: Math.min(RECORD_LIMITS.count, data.counts?.hints || 0), turns },
    choices, tools, own, ownForeign,
    reflection: { hard: trim(hard, RECORD_LIMITS.hard), decision: decisionLabel },
    ladder: job.closing.ladder.items.map((item) => ({ label: item.label, value: trim(ladder[item.id], RECORD_LIMITS.ladder) })).filter((item) => item.value),
    notice: [...RECORD_NOTICE, ...(job.reviewNote ? [job.reviewNote] : [])],
  };
}

/** The sheet as it goes to the learner's account: the device notice comes off (the account copy says its own),
 * and the job's review note stays as its own field so a check page always shows it. */
export function keptRecord(record) {
  const { notice = [], ...rest } = record;
  return { ...rest, reviewNote: notice.filter((line) => !RECORD_NOTICE.includes(line)).join(' ') };
}

/** Every fixed sentence buildRecord can copy from this job's table into a record, and the most of each kind.
 * The server takes a kept record only when its fixed places hold these sentences (design 4-10: nothing written
 * by anyone else may appear under SYNK's name). Mirrors buildRecord; the tests hold the two together. */
export function recordPhrases(job) {
  const steps = job.scenes.flatMap((scene) => scene.steps);
  const outward = (step) => step.type === 'relay' && step.direction === 'out';
  const languageOf = (step) => job.cast?.[step.who]?.language || '';
  const turns = steps.filter((step) => ['say', 'relay'].includes(step.type) && !step.options && !outward(step) && step.record)
    .flatMap((step) => Object.values(PRODUCED).map((how) => `${step.record} · ${how}`));
  const own = steps.filter((step) => outward(step) && step.record)
    .flatMap((step) => Object.keys(OWN).map((produced) => `${step.record} · ${ownHow(languageOf(step), produced)}`));
  const tools = steps.filter((step) => step.type === 'work' && step.record).map((step) => step.record);
  const choices = job.closing.forks.flatMap((fork) => steps.filter((step) => step.id === fork.id).flatMap((step) => (step.type === 'report'
    ? Object.values(step.record || {}) : (step.options || []).map((option) => option.label)).filter(Boolean).map((text) => choiceKey(fork.scene, text))));
  const unique = (list) => [...new Set(list)];
  return {
    title: [job.title], role: [job.role], scenes: [job.scenes.length],
    asks: job.scenes.reduce((sum, scene) => sum + sceneSayIds(scene).length, 0),
    works: job.scenes.reduce((sum, scene) => sum + sceneWorkIds(scene).length, 0),
    forks: job.closing.forks.length,
    turns: unique(turns), own: unique(own), tools: unique(tools), choices: unique(choices),
    decisions: unique(job.closing.reflection.decisions.map((item) => item.label)),
    ladder: unique(job.closing.ladder.items.map((item) => item.label)),
    reviewNote: [job.reviewNote || ''],
  };
}

/** The sheet as plain rows, shared by the on-screen paper and the PDF canvas so both say the same.
 * Counts are plain tallies of what happened — never "N out of M". A kept sheet (keptAt given) carries
 * the account notice and the day it was kept instead of the device's; those rows are in Korean only.
 * words (createWords() with a language set) adds gloss: the same rows in the learner's language, '' where a row has
 * none. What the learner wrote (reasons, answers, the hard part, ladder values) is not repeated there; the name row
 * keeps the name, as its Korean row does. */
export function recordLines(record, { keptAt = null, words = null } = {}) {
  const { completed, korean } = record;
  const say = (key, vars = {}) => fill(W[key], vars);
  const lang = words?.lang || '';
  const tr = (key, vars = {}) => (lang ? words.ui(key, W[key], vars) : '');
  const label = (value) => (lang && value ? words.label(value) : { ko: value, tr: value });
  // The learner's language for a label of the job, or '' when the pack has none.
  const gl = (value) => (lang && value ? words.text(value) : '');
  // A row made of a label and a translated note: the label may fall back to Korean, but a row with nothing translated stays out.
  const both = (value, note) => { const own = gl(value); return note ? `${own || value} · ${note}` : own; };
  const pair = (ko, gloss = '') => ({ ko, gloss: lang && gloss && gloss !== ko ? gloss : '' });
  const tally = (key, count) => (count ? pair(say(key, { count }), tr(key, { count })) : null);
  const answered = [tally('record.korean.voice', korean.voice), tally('record.korean.text', korean.text), tally('record.korean.example', korean.example), tally('record.korean.reported', korean.reported)].filter(Boolean);
  // Rows joined on one line: a part without a translation keeps its Korean there, so the parts that have one are not lost.
  const joined = (rows) => pair(rows.map((row) => row.ko).join(' · '), rows.some((row) => row.gloss) ? rows.map((row) => row.gloss || row.ko).join(' · ') : '');
  const howOf = (how) => (HOW_KEY.has(how) ? tr(HOW_KEY.get(how)) : '');
  const ownGloss = (part) => {
    if (!part) return '';
    if (part.produced === 'example') return tr('record.own.example');
    const language = part.language ? { ko: LANGUAGE_NAMES[part.language] || part.language, tr: tr(`record.language.${part.language}`) } : { ko: W['record.language.own'], tr: tr('record.language.own') };
    return tr(`record.own.${part.produced}`, { language });
  };
  const sections = [
    { title: 'record.section.done', rows: [joined([
      pair(say('record.done.scenes', { scenes: completed.scenes, of: completed.of }), tr('record.done.scenes', { scenes: completed.scenes, of: completed.of })),
      completed.minutes ? pair(say('record.done.minutes', { minutes: completed.minutes }), tr('record.done.minutes', { minutes: completed.minutes })) : null,
      completed.replayedScenes ? pair(say('record.done.replayed', { count: completed.replayedScenes }), tr('record.done.replayed', { count: completed.replayedScenes })) : null,
    ].filter(Boolean))] },
    { title: 'record.section.korean', rows: [
      // A turn the device could not make out is left off on purpose (it must not read as the learner's Korean),
      // so the empty line says only what this sheet holds, not that the learner never answered.
      answered.length ? joined(answered) : pair(W['record.korean.none'], tr('record.korean.none')),
      korean.voice + korean.text ? pair(say('record.korean.unaided', { count: korean.unaided }), tr('record.korean.unaided', { count: korean.unaided })) : null,
      korean.replays === null ? pair(say('record.korean.hints', { hints: korean.hints }), tr('record.korean.hints', { hints: korean.hints })) : pair(say('record.korean.replays', { replays: korean.replays, hints: korean.hints }), tr('record.korean.replays', { replays: korean.replays, hints: korean.hints })),
      ...korean.turns.map((row) => { const [turn, how] = splitRow(row); return pair(row, both(turn, howOf(how))); }),
    ].filter(Boolean) },
    { title: record.ownForeign ? 'record.section.ownForeign' : 'record.section.own', rows: (record.own || []).map((row) => { const [turn, how] = splitRow(row); return pair(row, both(turn, ownGloss(OWN_HOW.get(how)))); }) },
    { title: 'record.section.tools', rows: (record.tools || []).map((row) => pair(row, gl(row))) },
    { title: 'record.section.choices', rows: record.choices.length ? record.choices.map((choice) => {
      const ko = `${choice.scene}: ${choice.text}${choice.how ? ` · ${choice.how}` : ''}${choice.reason ? ` — ${W['record.choice.reason']}: ${choice.reason}` : ''}`;
      const scene = gl(choice.scene), text = gl(choice.text), note = howOf(choice.how);
      return pair(ko, scene || text || note ? `${scene || choice.scene}: ${text || choice.text}${note ? ` · ${note}` : ''}` : '');
    }) : [pair(W['record.choices.none'], tr('record.choices.none'))] },
    { title: 'record.section.reflection', rows: [
      record.reflection.decision ? pair(`${W['record.reflection.decision']}: ${record.reflection.decision}`, tr('record.reflection.decision') ? `${tr('record.reflection.decision')}: ${gl(record.reflection.decision) || record.reflection.decision}` : '') : null,
      record.reflection.hard ? pair(`${W['record.reflection.hard']}: ${record.reflection.hard}`, tr('record.reflection.hard')) : null,
    ].filter(Boolean) },
    { title: 'record.section.ladder', rows: record.ladder.map((item) => pair(`${item.label}: ${item.value}`, gl(item.label))) },
  ].filter((section) => section.rows.length).map((section, index) => ({ ...section, title: pair(`${index + 1}. ${W[section.title]}`, tr(section.title) ? `${index + 1}. ${tr(section.title)}` : '') }));
  const meta = [
    record.name ? pair(say('record.meta.name', { name: record.name }), tr('record.meta.name', { name: record.name })) : null,
    pair(say('record.meta.date', { date: record.issuedAt }), tr('record.meta.date', { date: record.issuedAt })),
    keptAt ? pair(`계정에 남긴 날 ${keptDay(keptAt)}`) : null,
    pair(say('record.meta.view', { view: record.view }), tr('record.meta.view', { view: record.view === VIEW.screen ? tr('record.view.screen') || record.view : record.view })),
    record.speak ? pair(say('record.meta.speak', { speak: record.speak }), tr('record.meta.speak', { speak: tr(`record.speak.${Object.keys(SPEAK).find((code) => SPEAK[code] === record.speak)}`) || record.speak })) : null,
  ].filter(Boolean);
  // A record shown before it is kept (keptRecord, or the one read back from the same-tab note) is still on the device.
  const notes = !keptAt && record.notice ? record.notice : [...(keptAt ? keptNotice(keptAt) : RECORD_NOTICE), ...(record.reviewNote ? [record.reviewNote] : [])];
  const notice = notes.map((row) => { const at = RECORD_NOTICE.indexOf(row); return pair(row, at >= 0 ? tr(`record.notice.${at + 1}`) : gl(row)); });
  const lines = {
    heading: say('record.heading', { title: record.job.title }),
    edition: say('record.edition', { role: record.job.role }),
    meta: meta.map((row) => row.ko),
    sections: sections.map((section) => ({ title: section.title.ko, rows: section.rows.map((row) => row.ko) })),
    notice: notice.map((row) => row.ko),
    serial: keptAt ? `기록 번호 ${record.serial}` : say('record.serial', { serial: record.serial }),
  };
  if (!lang) return lines;
  return { ...lines, gloss: {
    lang,
    heading: tr('record.heading', { title: label(record.job.title) }),
    edition: tr('record.edition', { role: label(record.job.role) }),
    meta: meta.map((row) => row.gloss),
    sections: sections.map((section) => ({ title: section.title.gloss, rows: section.rows.map((row) => row.gloss) })),
    notice: notice.map((row) => row.gloss),
    serial: keptAt ? '' : tr('record.serial', { serial: record.serial }),
  } };
}
