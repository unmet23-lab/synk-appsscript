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
import { RECORD_LIMITS, PRODUCED, CHOICE_HOW, choiceKey, keptDay, dropHidden } from './record-words.mjs';

export { RECORD_LIMITS, CHOICE_HOW, choiceKey, keptDay };

export const RECORD_NOTICE = Object.freeze([
  '이 기록은 체험에서 일어난 일을 적은 것입니다. 한국어 실력이나 일하는 기술을 재지 않았고, 채용 여부를 판단하는 자료가 아닙니다.',
  // The keep button is not on the page yet (switch off, design 2판 8절). When it ships, this line says
  // 「'내 계정에 남기기'를 누르지 않으면」 and the old line joins a retired list that keptRecord also drops.
  '본인이 자기 기기에서 만들었습니다. SYNK는 이 기록을 받거나 보관하지 않고, 고용주에게 보내지 않습니다.',
]);
/** The notice of a sheet the learner kept in their SYNK account: the first sentence is the same, the second says where it is now. */
export const keptNotice = (keptAt) => [RECORD_NOTICE[0], `본인이 ${keptDay(keptAt)} SYNK 계정에 남긴 기록입니다. 남긴 뒤로 바뀌지 않았고, 확인 주소는 본인이 켜고 끕니다. SYNK는 이 기록을 고용주에게 먼저 보내지 않습니다.`];
const VIEW = Object.freeze({ screen: '화면', quest: 'Quest' });
const SPEAK = Object.freeze({ voice: '음성', text: '글', mixed: '음성과 글' });
// A turn said on to a guest in the learner's own language (relay out). It is not Korean, so it never joins the Korean tallies.
const OWN = Object.freeze({ 'own-voice': '말함', 'own-text': '씀', example: '예시를 보고 전함' });
/** 「모국어로 말함」, or for a person who speaks one language 「영어로 말함」. */
const ownHow = (language, produced) => (produced === 'example' ? OWN.example : `${language ? `${LANGUAGE_NAMES[language] || language}로` : '모국어로'} ${OWN[produced]}`);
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
  const how = (id) => (isReport(id) && data.says?.[id]?.produced === 'example' ? '고른 일만 보고함' : PRODUCED[data.says?.[id]?.produced] || '');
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
 * the account notice and the day it was kept instead of the device's. */
export function recordLines(record, { keptAt = null } = {}) {
  const { completed, korean } = record;
  const answered = [korean.voice ? `말로 답한 것 ${korean.voice}번` : '', korean.text ? `글로 답한 것 ${korean.text}번` : '', korean.example ? `예시 문장으로 답한 것 ${korean.example}번` : '', korean.reported ? `고른 일만 보고한 것 ${korean.reported}번` : ''].filter(Boolean);
  const sections = [
    { title: '끝까지 했는가', rows: [[
      `마친 장면 ${completed.scenes}개(모두 ${completed.of}개)`,
      completed.minutes ? `걸린 시간 ${completed.minutes}분` : '',
      completed.replayedScenes ? `다시 한 장면 ${completed.replayedScenes}개` : '',
    ].filter(Boolean).join(' · ')] },
    { title: '한국어로 한 일', rows: [
      // A turn the device could not make out is left off on purpose (it must not read as the learner's Korean),
      // so the empty line says only what this sheet holds, not that the learner never answered.
      answered.length ? answered.join(' · ') : '이 기록에 적힌 답이 없습니다.',
      korean.voice + korean.text ? `힌트나 예시를 열지 않고 답한 것 ${korean.unaided}번` : '',
      korean.replays === null ? `힌트 ${korean.hints}번` : `다시 듣기 ${korean.replays}번 · 힌트 ${korean.hints}번`,
      ...korean.turns,
    ].filter(Boolean) },
    { title: record.ownForeign ? '모국어나 외국어로 전한 것' : '모국어로 전한 것', rows: record.own || [] },
    { title: '일터의 도구를 다룬 것', rows: record.tools || [] },
    { title: '일터에서 고른 것', rows: record.choices.length ? record.choices.map((choice) => `${choice.scene}: ${choice.text}${choice.how ? ` · ${choice.how}` : ''}${choice.reason ? ` — 까닭: ${choice.reason}` : ''}`) : ['고른 갈림길이 아직 없습니다.'] },
    { title: '체험 뒤 본인의 답', rows: [
      record.reflection.decision ? `오늘 해 보니: ${record.reflection.decision}` : '',
      record.reflection.hard ? `이 일에서 힘들 것 같은 점: ${record.reflection.hard}` : '',
    ].filter(Boolean) },
    { title: '준비 사다리(본인이 적음, 증빙은 본인이 따로 냄)', rows: record.ladder.map((item) => `${item.label}: ${item.value}`) },
  ].filter((section) => section.rows.length);
  return {
    heading: `체험 기록 — ${record.job.title}`,
    edition: `PATH 일터 체험 · ${record.job.role}`,
    meta: [record.name ? `이름 ${record.name}` : '', `체험한 날 ${record.issuedAt}`, keptAt ? `계정에 남긴 날 ${keptDay(keptAt)}` : '', `본 방식 ${record.view}`, record.speak ? `답한 방식 ${record.speak}` : ''].filter(Boolean),
    sections: sections.map((section, index) => ({ ...section, title: `${index + 1}. ${section.title}` })),
    // A record shown before it is kept (keptRecord, or the one read back from the same-tab note) is still on the device.
    notice: !keptAt && record.notice ? record.notice : [...(keptAt ? keptNotice(keptAt) : RECORD_NOTICE), ...(record.reviewNote ? [record.reviewNote] : [])],
    serial: keptAt ? `기록 번호 ${record.serial}` : `기록 번호(본인 기기에서 만듦) ${record.serial}`,
  };
}
