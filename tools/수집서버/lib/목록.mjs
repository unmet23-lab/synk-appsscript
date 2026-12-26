// 예약표 읽기와 회차 셈(설계 6-2 · 6-3). 시각은 모두 한국 시각이다.
import path from 'node:path';
import { 코드자리, 읽기JSON, 칸들, 줄들, 누가들, 서울, 서울날, 서울에서, 서울ISO, 하루 } from './바탕.mjs';

// 구독 갱신을 확인하기 전까지 이 예약의 추가 실행은 그록에서만 한다.
// 예약 시각 기준이라 전환 전에 만들어진 원문과 과거 기록의 담당은 바뀌지 않는다.
export const 뮤즈만료 = Date.parse('2026-12-22T00:00:00+09:00');
const 인수대상 = new Set(['contest-muse', 'pulse-briefs-grok', 'shift-b2b-leads-grok', 'engine-news-grok',
  'content-radio-muse', 'info-muse', 'lecturer-muse', 'benchmark-product-muse']);
export const 인수예약 = j => j.lane === 'muse' && 인수대상.has(j.id);
export function 회차담당(job, slot) {
  return slot >= 뮤즈만료 && 인수예약(job) ? { ...job, lane: 'grok', who: 'grok', takeover: 뮤즈만료 } : job;
}

const 내보내기꼴 = ['contest-report', 'path-md', 'content-md', 'radio-md', 'radar-json', 'none'];
const 때꼴 = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

/** 쉬게 한 일의 회차인가: 선택 칸 pausedFrom부터 pausedUntil 앞까지(pausedUntil이 없으면 끝없이). 없는 회차로 세므로 되살려도 밀린 회차가 한꺼번에 돌지 않는다. */
export const 쉬는회차 = (job, slot) => job.pausedFrom !== undefined && slot >= Date.parse(job.pausedFrom) && !(slot >= Date.parse(job.pausedUntil ?? ''));
/** 쉬게 한 일의 구글 문서는 늦은 답을 받는 사흘 뒤부터 열지 않고, 되살리면 곧바로 다시 연다. */
export const 문서닫음 = (job, now) => 쉬는회차(job, now) && 쉬는회차(job, now - 3 * 하루);
const 시각인가 = (v) => { const t = Date.parse(v); return Number.isFinite(t) && 서울ISO(t) === v; }; // 11월 31일처럼 없는 날은 다음 달로 읽히니 되짚어 본다

/** 목록.json을 읽고 꼴을 본다. 틀리면 던진다(잘못된 예약표로 돌지 않게). */
export function 목록읽기(file = path.join(코드자리, '목록.json')) {
  const raw = 읽기JSON(file);
  if (!raw || !Array.isArray(raw.jobs)) throw Error('목록.json에 jobs가 없다');
  const ids = new Set();
  return raw.jobs.map((job, i) => {
    const 틀림 = (칸) => { throw Error(`목록.json jobs[${i}].${칸}이 틀렸다`); };
    if (typeof job?.id !== 'string' || !/^[a-z0-9-]{2,60}$/.test(job.id) || ids.has(job.id)) 틀림('id');
    ids.add(job.id);
    if (!칸들.includes(job.section)) 틀림('section');
    if (!누가들.includes(job.who)) 틀림('who');
    if (!줄들.includes(job.lane) || (job.who === 'gemini') !== (job.lane === 'docs') || (job.who !== 'gemini' && job.who !== job.lane)) 틀림('lane');
    const s = job.schedule;
    if (!s || !Array.isArray(s.times) || !s.times.length || !s.times.every((t) => 때꼴.test(t))) 틀림('schedule.times');
    if (s.weekdays !== null && !(Array.isArray(s.weekdays) && s.weekdays.length && s.weekdays.every((d) => Number.isInteger(d) && d >= 1 && d <= 7))) 틀림('schedule.weekdays');
    if (!Number.isInteger(job.deadlineMin) || job.deadlineMin < 1) 틀림('deadlineMin');
    if (!Number.isInteger(job.timeoutMin) || job.timeoutMin < 1) 틀림('timeoutMin');
    if (typeof job.prompt !== 'string' || !/^요청문\/[^/\\]+\.md$/.test(job.prompt)) 틀림('prompt');
    if (!내보내기꼴.includes(job.export)) 틀림('export');
    // 선택 칸 runner: docs 줄 안에서 문서 태스크 대신 서버가 agy(Ultra 구독)로 직접 부르는 일(12-11 contest-gemini)
    if (!(job.runner === undefined || (job.lane === 'docs' && job.runner === 'agy'))) 틀림('runner');
    // 선택 칸 list: 코드가 담아 둔 새 글을 붙여 읽는 일(목록보기.mjs). max는 한 회차에 읽을 글 수, olderMin은 담은 지 이만큼 지난 글만, main은 글이 없으면 부르지 않는 일
    const l = job.list;
    if (!(l === undefined || (Number.isInteger(l?.max) && l.max > 0 && (l.olderMin === undefined || Number.isInteger(l.olderMin)) && (l.main === undefined || l.main === true)))) 틀림('list');
    // 선택 칸 pausedFrom · pausedUntil · pauseReason: 쉬게 한 일(줄은 지우지 않는다). 셋 가운데 하나라도 있으면 쉬기 시작하는 시각과 까닭이 있어야 한다
    if ((job.pausedFrom ?? job.pausedUntil ?? job.pauseReason) !== undefined && !(시각인가(job.pausedFrom) && typeof job.pauseReason === 'string' && job.pauseReason.trim()
      && (job.pausedUntil === undefined || (시각인가(job.pausedUntil) && Date.parse(job.pausedUntil) > Date.parse(job.pausedFrom))))) 틀림('pausedFrom');
    return Object.freeze({ ...job, schedule: Object.freeze({ times: [...s.times].sort(), weekdays: s.weekdays ? [...s.weekdays] : null }) });
  });
}

/** [from, to] 사이(둘 다 포함)의 회차 시각들(ms, 오름차순). 쉬게 한 회차는 없는 것으로 센다. */
export function 회차들(job, from, to) {
  const out = [];
  for (let day = from - 하루; day <= to + 하루; day += 하루) {
    const 날 = 서울날(day);
    const 요일 = 서울(서울에서(날)).요일;
    if (job.schedule.weekdays && !job.schedule.weekdays.includes(요일)) continue;
    for (const 때 of job.schedule.times) {
      const t = 서울에서(날, 때);
      if (t >= from && t <= to && !out.includes(t) && !쉬는회차(job, t)) out.push(t);
    }
  }
  return out.sort((a, b) => a - b);
}

/** 지금 또는 그 앞의 가장 늦은 회차(8일 안에서 찾는다). 없으면 null. */
export function 최근회차(job, now) {
  const list = 회차들(job, now - 8 * 하루, now);
  return list.length ? list[list.length - 1] : null;
}

/** 회차의 마감 시각(ms). */
export const 마감시각 = (job, slot) => slot + job.deadlineMin * 60e3;
