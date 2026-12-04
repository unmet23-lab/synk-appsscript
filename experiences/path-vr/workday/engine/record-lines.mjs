/** 체험 기록 한 장의 글. recordCells() gives the sheet in cells, where the learner's own words stand apart from
 * SYNK's fixed sentences; recordLines() joins the same cells into plain rows. The workday page, the PDF, the PATH app
 * and the employer's check page all read from here, so they never say different things. It imports only the fixed
 * words (record-words.mjs), never the experience engine, so the app and the check page stay small. */
import { keptDay } from './record-words.mjs';

const EVENTS_ONLY = '이 기록은 체험에서 일어난 일을 적은 것입니다. 한국어 실력이나 일하는 기술을 재지 않았고, 채용 여부를 판단하는 자료가 아닙니다.';
/** The device sheet's notice. The second line is the plain promise while the page has no keep button. */
export const RECORD_NOTICE = Object.freeze([EVENTS_ONLY, '본인이 자기 기기에서 만들었습니다. SYNK는 이 기록을 받거나 보관하지 않고, 고용주에게 보내지 않습니다.']);
/** The same notice on a page that shows 「내 계정에 남기기」: the promise then names the button. */
export const KEEPABLE_NOTICE = Object.freeze([EVENTS_ONLY, '본인이 자기 기기에서 만들었습니다. 「내 계정에 남기기」를 누르지 않으면 SYNK는 이 기록을 받거나 보관하지 않고, 고용주에게 보내지 않습니다.']);
/** The notice of a sheet the learner kept in their SYNK account: the first sentence is the same, the second says where it is now. */
export const keptNotice = (keptAt) => [EVENTS_ONLY, `본인이 ${keptDay(keptAt)} SYNK 계정에 남긴 기록입니다. 남긴 뒤로 바뀌지 않았고, 확인 주소는 본인이 켜고 끕니다. SYNK는 이 기록을 고용주에게 먼저 보내지 않습니다.`];

/** The sheet as it goes to the learner's account: the device notice comes off (the account copy says its own),
 * and the job's review note stays as its own field so a check page always shows it. */
export function keptRecord(record) {
  const { notice = [], ...rest } = record;
  return { ...rest, reviewNote: notice.filter((line) => !RECORD_NOTICE.includes(line) && !KEEPABLE_NOTICE.includes(line)).join(' ') };
}

// One row is SYNK's fixed text, with the learner's own words after it when there are any. join is how the two read on one line.
const fixed = (text) => ({ text });
const typed = (text, value) => ({ text, own: { join: ': ', label: '본인이 적음', value } });

/** Counts are plain tallies of what happened, never "N out of M". A kept sheet (keptAt given) carries the account
 * notice and the day it was kept instead of the device's. */
export function recordCells(record, { keptAt = null } = {}) {
  const { completed, korean } = record;
  const answered = [korean.voice ? `말로 답한 것 ${korean.voice}번` : '', korean.text ? `글로 답한 것 ${korean.text}번` : '', korean.example ? `예시 문장으로 답한 것 ${korean.example}번` : '', korean.reported ? `고른 일만 보고한 것 ${korean.reported}번` : ''].filter(Boolean);
  const sections = [
    { title: '끝까지 했는가', rows: [fixed([
      `마친 장면 ${completed.scenes}개(모두 ${completed.of}개)`,
      completed.minutes ? `걸린 시간 ${completed.minutes}분` : '',
      completed.replayedScenes ? `다시 한 장면 ${completed.replayedScenes}개` : '',
    ].filter(Boolean).join(' · '))] },
    { title: '한국어로 한 일', rows: [
      // A turn the device could not make out is left off on purpose (it must not read as the learner's Korean),
      // so the empty line says only what this sheet holds, not that the learner never answered.
      answered.length ? answered.join(' · ') : '이 기록에 적힌 답이 없습니다.',
      korean.voice + korean.text ? `힌트나 예시를 열지 않고 답한 것 ${korean.unaided}번` : '',
      korean.replays === null ? `힌트 ${korean.hints}번` : `다시 듣기 ${korean.replays}번 · 힌트 ${korean.hints}번`,
      ...korean.turns,
    ].filter(Boolean).map(fixed) },
    { title: record.ownForeign ? '모국어나 외국어로 전한 것' : '모국어로 전한 것', rows: (record.own || []).map(fixed) },
    { title: '일터의 도구를 다룬 것', rows: (record.tools || []).map(fixed) },
    { title: '일터에서 고른 것', rows: record.choices.length ? record.choices.map((choice) => ({
      text: `${choice.scene}: ${choice.text}${choice.how ? ` · ${choice.how}` : ''}`,
      ...(choice.reason ? { own: { join: ' — 까닭: ', label: '까닭, 본인이 적음', value: choice.reason } } : {}),
    })) : [fixed('고른 갈림길이 아직 없습니다.')] },
    { title: '체험 뒤 본인의 답', rows: [
      record.reflection.decision ? fixed(`오늘 해 보니: ${record.reflection.decision}`) : null,
      record.reflection.hard ? typed('이 일에서 힘들 것 같은 점', record.reflection.hard) : null,
    ].filter(Boolean) },
    { title: '일자리 준비(본인이 적음, 증빙은 본인이 따로 냄)', rows: record.ladder.map((item) => typed(item.label, item.value)) },
  ].filter((section) => section.rows.length);
  return {
    heading: `체험 기록 — ${record.job.title}`,
    edition: `PATH 일터 체험 · ${record.job.role}`,
    facts: [
      record.name ? { label: '이름', value: record.name, own: true } : null,
      { label: '체험한 날', value: record.issuedAt },
      keptAt ? { label: '계정에 남긴 날', value: keptDay(keptAt) } : null,
      { label: '본 방식', value: record.view },
      record.speak ? { label: '답한 방식', value: record.speak } : null,
    ].filter(Boolean),
    sections: sections.map((section, index) => ({ ...section, title: `${index + 1}. ${section.title}` })),
    // A record shown before it is kept (keptRecord, or the one read back from the same-tab note) is still on the device.
    notice: !keptAt && record.notice ? record.notice : [...(keptAt ? keptNotice(keptAt) : RECORD_NOTICE), ...(record.reviewNote ? [record.reviewNote] : [])],
    serial: { label: keptAt ? '기록 번호' : '기록 번호(본인 기기에서 만듦)', value: record.serial },
  };
}

/** The same sheet as plain rows: what the PDF draws and what a reader without the marks sees. */
export function recordLines(record, options) {
  const cells = recordCells(record, options);
  return {
    heading: cells.heading, edition: cells.edition, notice: cells.notice,
    meta: cells.facts.map((fact) => `${fact.label} ${fact.value}`),
    sections: cells.sections.map((section) => ({ title: section.title, rows: section.rows.map((row) => (row.own ? `${row.text}${row.own.join}${row.own.value}` : row.text)) })),
    serial: `${cells.serial.label} ${cells.serial.value}`,
  };
}
