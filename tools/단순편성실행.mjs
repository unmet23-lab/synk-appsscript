#!/usr/bin/env node
// 단순 편성 L0 실행기(2026-12-10) — 마스터 설계 2-2절 13~14번.
//
// 왜: 공모 멈춤 감시(3시간마다 Sonnet)와 초보 수집 · 수요 스캔 판단 · 오늘 편 게시 · 스레드 받침(Opus + 7만 9천 파일 워크트리)은
//   앞단 도구가 만든 산출물을 확인하고 목록을 정렬하는 일이 대부분이다. 원천이 비었거나 이미 끝난 회차에도 워크트리를 풀고 Opus를 띄워
//   exit 124(워크트리 타임아웃)로 죽곤 했다. 이 실행기는 LLM도 워크트리도 없이 공용 작업본(읽기)에서 결정론으로 판정하고,
//   판단이 정말 필요한 회차만 「에스컬레이션」으로 워커에게 넘긴다.
//
//   node tools/단순편성실행.mjs --작업 <id> [--저장소 <공용 작업본>] [--날짜 YYYY-MM-DD] [--회차 08|14] [--드라이런] [--json]
//   node tools/단순편성실행.mjs --작업 <id> --완료표시 [--날짜 …] [--회차 …]   워커가 회차를 끝냈다는 표시를 남긴다(같은 날 · 같은 회차 재실행이 L0로 끝난다)
//     완료 표시는 초보 수집(회차 + 원천 해시) · 수요 스캔(기획인계 해시) · 게시 · 스레드(날짜)가 읽는다. 원천이 바뀌면 표시는 무효다.
//     원천이 있는 작업의 완료 표시는 시작 인계를 대야 한다: --인계해시 <시작인계해시> 또는 --실행토큰 <실행토큰>(둘 다 판정 JSON에 있다).
//     둘 다 없으면 그 회차의 시작 기록이 모두 같은 인계일 때만 받는다.
//     공모 감시는 3시간마다 새로 보는 감시라 완료 표시를 받지 않는다(끝 코드 2).
//
// 작업: contest-stall-watch(= synk-contest-stall-watch) · synk-beginner-collect · synk-monday-trend-scan-2 · synk-daily-publish · synk-daily-threads
// 판정: l0_completed(완결 — 워커 불필요) · escalate(워커 필요). 기록은 <저장소>/.tmp/L0편성/<날짜>/<id>[_<회차>].json(--드라이런이면 쓰지 않음).
// 끝 코드: 0 완결 · 4 에스컬레이션(워커 필요) · 3 완료 표시 거절(시작 뒤 인계가 바뀜) · 2 쓰는 법 · 1 오류. --json이면 마지막 줄에 판정 JSON 한 줄.
// 클로드예약(tools/클로드예약/실행.js)은 목록.json의 l0Runner가 있는 작업에서 이 실행기를 먼저 부르고, 완결이면 워크트리와 워커를 건너뛴다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CODE_ROOT = path.resolve(HERE, '..');

export const JOBS = Object.freeze(['contest-stall-watch', 'synk-beginner-collect', 'synk-monday-trend-scan-2', 'synk-daily-publish', 'synk-daily-threads']);
const ALIAS = Object.freeze({ 'synk-contest-stall-watch': 'contest-stall-watch' });

export const kstDate = (ms = Date.now()) => new Date(ms).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 10);
export const kstHour = (ms = Date.now()) => Number(new Date(ms).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(11, 13));

export function normalizeJob(id) {
  const j = ALIAS[id] || id;
  return JOBS.includes(j) ? j : null;
}

function defaultRepo() {
  try { return require('./lib/공용작업본.js').공용작업본(CODE_ROOT); } catch { return CODE_ROOT; }
}

const exists = (p) => { try { return fs.statSync(p).isFile() && fs.statSync(p).size > 0; } catch { return false; } };
const readJson = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return undefined; } };

export function paths(repo, date) {
  const scan = path.join(repo, '.tmp', '수요스캔', date);
  return {
    scan,
    trend: path.join(repo, 'docs', '마케팅', '트렌드스캔'),
    l0: path.join(repo, '.tmp', 'L0편성', date),
  };
}

// 완료 표시를 읽는 작업 — 여기 없는 작업(공모 감시)은 --완료표시를 받지 않는다
export const MARKABLE_JOBS = Object.freeze(['synk-beginner-collect', 'synk-monday-trend-scan-2', 'synk-daily-publish', 'synk-daily-threads']);

export function doneMarkerPath(repo, job, date, round = null) {
  return path.join(paths(repo, date).l0, job === 'synk-beginner-collect' ? `${job}_${round}.done.json` : `${job}.done.json`);
}

/** L0 판정 기록 파일 — <저장소>/.tmp/L0편성/<날짜>/<id>[_<회차>].json. */
export function l0RecordPath(repo, job, date, round = null) {
  return path.join(paths(repo, date).l0, job === 'synk-beginner-collect' ? `${job}_${round}.json` : `${job}.json`);
}

/** GD16 — 실행 토큰별 시작 인계 기록. 다른 실행의 판정이 덮어쓰지 못하게 파일을 나눈다. */
const startPrefix = (repo, job, date, round) => l0RecordPath(repo, job, date, round).replace(/\.json$/, '.start-');
const TOKEN = /^[\w-]{1,80}$/;
const HASH = /^[0-9a-f]{64}$/i;
/** 토큰의 시작 인계 해시. 토큰이 없으면 그 회차 시작 기록이 모두 같은 해시일 때만 그 값(없음 · 깨짐 · 엇갈림은 null). */
function startHashOf(repo, job, date, round, token) {
  const prefix = startPrefix(repo, job, date, round);
  const dir = path.dirname(prefix);
  let files = token ? [`${prefix}${token}.json`] : [];
  if (!token) { try { files = fs.readdirSync(dir).filter((n) => n.startsWith(path.basename(prefix)) && n.endsWith('.json')).map((n) => path.join(dir, n)); } catch { /* 폴더 없음 */ } }
  const hashes = new Set(files.map((f) => { const r = readJson(f); return r && HASH.test(r.시작인계해시) ? r.시작인계해시.toLowerCase() : null; }));
  return hashes.size === 1 ? [...hashes][0] : null;
}
function startRecords(repo, job, dates) {
  const root = path.join(repo, '.tmp', 'L0편성');
  const ls = (d) => { try { return fs.readdirSync(d); } catch { return []; } };
  const name = new RegExp(`^${job}(?:_(08|14))?\\.start-([\\w-]+)\\.json$`);
  return (dates || ls(root)).flatMap((d) => ls(path.join(root, d)).flatMap((n) => {
    const m = name.exec(n);
    const r = m && readJson(path.join(root, d, n));
    return r && r.작업 === job && (r.date ?? r.날짜) === d ? [{ date: d, round: m[1], token: m[2], hash: r.시작인계해시, at: Date.parse(r.때) }] : [];
  }));
}
/** r4 GA5 — 이 작업의 완료 표시들(날짜 폴더 이름과 표시 안 날짜가 같고 시각이 읽히는 것만). */
function doneRecords(repo, job) {
  const root = path.join(repo, '.tmp', 'L0편성');
  const ls = (d) => { try { return fs.readdirSync(d); } catch { return []; } };
  const name = new RegExp(`^${job}(?:_(08|14))?\\.done\\.json$`);
  return ls(root).flatMap((d) => ls(path.join(root, d)).flatMap((n) => {
    const m = name.exec(n);
    const r = m && readJson(path.join(root, d, n));
    return r && r.작업 === job && r.날짜 === d && Number.isFinite(Date.parse(r.때)) ? [{ date: d, round: m[1], at: Date.parse(r.때) }] : [];
  }));
}
/** GA12 · GA4 · GA11 — 완료 표시를 찍을 날짜 · 회차. 자정을 넘겼거나 한참 뒤 재시도해도 시작 기록을 따른다. */
function markTarget({ repo, job, o, nowMs, date, round }) {
  const pick = (rs) => (new Set(rs.map((r) => `${r.date}|${r.round}`)).size === 1 ? { date: rs[0].date, round: rs[0].round || round } : { 거절: 'START_HANDOFF_UNVERIFIED' });
  const mine = (r) => !o.round || !r.round || r.round === o.round;
  if (o.token) {
    const all = startRecords(repo, job, null).filter((r) => r.token === o.token && mine(r));
    const rs = all.filter((r) => !o.date || r.date === o.date);
    return all.length && !rs.length ? { 거절: 'START_DATE_MISMATCH', 시작날짜: all[0].date } : pick(rs);
  }
  if (o.date) return { date, round };
  const hashOk = (r) => !o.startHash || (r.hash && r.hash.toLowerCase() === o.startHash.toLowerCase());
  // GA4 · GA11 — 시간 창으로 자르지 않는다. 오늘 기록이 없으면 그 전의 가장 최근 시작 기록에 묶는다
  const recent = startRecords(repo, job, null).filter((r) => mine(r) && hashOk(r) && Number.isFinite(r.at) && r.date <= date);
  const isOpen = (r) => { const done = readJson(doneMarkerPath(repo, job, r.date, r.round)); return !(done && Number.isFinite(Date.parse(done.때)) && Date.parse(done.때) >= r.at); };
  // 가장 늦게 시작한 (날짜, 회차) 슬롯 — 그 슬롯 안 시작 인계가 엇갈리면 거절(GD16)
  const pickLatestSlot = (rs) => {
    const last = rs.reduce((a, r) => (r.at > a.at ? r : a));
    const slot = rs.filter((r) => r.date === last.date && r.round === last.round);
    return new Set(slot.map((r) => String(r.hash || '').toLowerCase())).size === 1 ? { date: last.date, round: last.round || round } : { 거절: 'START_HANDOFF_UNVERIFIED' };
  };
  // A3 — 오늘 열린 시작 기록이 있으면 어제 것은 보지 않고, 오전 회차를 오후에 끝내도 그 회차로 묶는다
  const todayOpen = recent.filter((r) => r.date === date && isOpen(r));
  if (todayOpen.length) return pickLatestSlot(todayOpen);
  // GA12 — 오늘 시작이 하나도 없으면 어제 시작(이미 완료 표시를 찍은 재시도 포함)에 묶어 오늘 완료 표시를 미리 만들지 않는다
  if (startRecords(repo, job, [date]).some((r) => mine(r) && hashOk(r))) return { date, round };
  const before = recent.filter((r) => r.date < date);
  if (!before.length) {
    // 시작 기록이 있으면 오늘 슬롯을 미리 채우지 않는다
    if (startRecords(repo, job, null).some(mine)) return { 거절: 'NO_ACTIVE_EXECUTION_TO_COMPLETE' };
    // r4 GA5 · GA9 · GA13 — 시작 기록이 하나도 없는 작업(판정 없이 바로 끝낸 게시): 오늘 완료 표시가 있으면 그 재시도라 오늘에 묶고,
    // 완료 표시가 처음이면 오늘이다. 앞 날짜의 완료 표시만 있으면 그 재시도인지 오늘 새 게시인지 가릴 근거가 없으니
    // 오늘 것을 미리 찍지 않고 거절한다(오늘 게시를 끝냈으면 --날짜를 대고 다시 부른다)
    const done = doneRecords(repo, job).filter((r) => mine(r) && r.date <= date);
    if (!done.length || done.some((r) => r.date === date)) return { date, round };
    return { 거절: 'NO_ACTIVE_EXECUTION_TO_COMPLETE' };
  }
  // r4 GA4 · GA13 — 오늘 시작이 없을 때 인자 없는 완료 표시는 언제나 전날 가장 늦게 시작한 실행 하나에 묶는다.
  // 열린 회차만 고르면 첫 호출이 밤 회차를 닫은 뒤 재시도가 남은 오전 회차를 닫으므로, 열림 여부로 거르지 않는다
  const lastDate = before.reduce((a, r) => (r.date > a ? r.date : a), '');
  return pickLatestSlot(before.filter((r) => r.date === lastDate));
}
function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try { fs.writeFileSync(tmp, text); fs.renameSync(tmp, file); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}

/** 회차 원천 파일 — 완료 표시가 묶이는 인계(초보 수집: 릴스 · 카본 · 도구 인기, 수요 스캔: 기획인계). */
function sourceFilesOf(job, repo, date, round) {
  const p = paths(repo, date);
  if (job === 'synk-beginner-collect') return ['릴스.md', `카본조사_${round}.md`, ...(round === '08' ? ['도구인기.md'] : [])].map((n) => path.join(p.scan, n));
  if (job === 'synk-monday-trend-scan-2') return [path.join(p.scan, '기획인계.json')];
  return [];
}

/** 회차 인계 해시 — 원천 파일 이름과 내용(없으면 「없음」)의 SHA-256. */
export function sourceHash(job, repo, date, round) {
  const h = crypto.createHash('sha256');
  for (const f of sourceFilesOf(job, repo, date, round)) {
    h.update(path.basename(f)).update('\0');
    try { h.update(fs.readFileSync(f)); } catch { h.update('<없음>'); }
    h.update('\0');
  }
  return h.digest('hex');
}

/** 같은 회차 · 같은 인계에 대한 완료 표시가 있는가. */
export function doneMarkerValid(repo, job, date, round) {
  const m = readJson(doneMarkerPath(repo, job, date, round));
  // GD17 — 파일이 있다는 것만으로 완료로 보지 않는다: 작업 · 날짜 · 회차 · 시각 · 인계 해시가 모두 맞아야 한다
  if (!m || typeof m !== 'object' || m.작업 !== job || m.날짜 !== date || typeof m.때 !== 'string' || !Number.isFinite(Date.parse(m.때))) return false;
  if (job === 'synk-beginner-collect' && m.회차 !== round) return false;
  if (sourceFilesOf(job, repo, date, round).length) return HASH.test(m.인계해시) && m.인계해시 === sourceHash(job, repo, date, round);
  return true;
}

const verdict = (job, date, extra) => ({ 작업: job, 날짜: date, ...extra });
const completed = (job, date, 까닭, 점검, extra = {}) => verdict(job, date, { 판정: 'l0_completed', 완결: true, 까닭, 점검, ...extra });
const escalate = (job, date, 까닭, 점검, extra = {}) => verdict(job, date, { 판정: 'escalate', 완결: false, 까닭, 점검, ...extra });

/** 공모 멈춤 감시 — tools/공모멈춤감시.js 기본 호출(읽기 전용)의 JSON을 보고, 볼 것이 하나도 없으면 완결. */
export function judgeContestStall({ date, contestJson }) {
  const job = 'contest-stall-watch';
  if (!contestJson || typeof contestJson !== 'object' || Array.isArray(contestJson)) return escalate(job, date, '공모멈춤감시 결과를 읽지 못함 — 워커가 직접 본다', [], { 원천상태: '읽기 실패' });
  // 필수 배열 칸이 모두 있어야 「볼 것 0건」을 믿는다 — 빈 객체 · 형식이 바뀐 결과를 0건으로 세지 않는다
  const 필수 = ['볼것', '급한공고', '접수여유', '세션글대기'];
  const 틀림 = 필수.filter((k) => !Array.isArray(contestJson[k]));
  if (틀림.length) return escalate(job, date, `공모멈춤감시 결과 형식이 다르다(${틀림.join(' · ')} 배열 없음) — 워커가 직접 본다`, 틀림.map((k) => ({ 항목: k, 상태: '배열 아님' })), { 원천상태: '스키마 불일치' });
  const n = (k) => contestJson[k].length;
  const 점검 = [
    { 항목: '볼것', 수: n('볼것') }, { 항목: '급한공고', 수: n('급한공고') }, { 항목: '접수여유', 수: n('접수여유') }, { 항목: '세션글대기', 수: n('세션글대기') },
  ];
  if (contestJson.급한공고오류) 점검.push({ 항목: '급한공고오류', 글: String(contestJson.급한공고오류).slice(0, 200) });
  const 합 = 점검.reduce((s, x) => s + (x.수 || 0), 0);
  if (합 === 0 && !contestJson.급한공고오류) return completed(job, date, '마감 7일 안 준비 중 · 제작 중 공고와 급한 공고가 없다 — 세션을 볼 일이 없다', 점검);
  return escalate(job, date, `볼 공고 · 알림 ${합}건 — 세션 상태 관찰(앱 MCP)이 필요하다`, 점검);
}

/** 초보 수집 — 같은 인계의 완료 표시가 있거나 원천이 모두 비었으면 완결. 산출 파일만으로는 완결하지 않는다(GD15 — 그 뒤 새 인계가 왔을 수 있다). */
export function judgeBeginnerCollect({ repo, date, round }) {
  const job = 'synk-beginner-collect';
  const p = paths(repo, date);
  const out = path.join(p.trend, `${date}_초보수집_${round}.md`);
  const 원천 = [
    { 항목: '릴스.md', 있음: exists(path.join(p.scan, '릴스.md')) },
    { 항목: `카본조사_${round}.md`, 있음: exists(path.join(p.scan, `카본조사_${round}.md`)) },
    ...(round === '08' ? [{ 항목: '도구인기.md', 있음: exists(path.join(p.scan, '도구인기.md')) }] : []),
  ];
  const 점검 = [...원천, { 항목: `산출 ${path.basename(out)}`, 있음: exists(out) }];
  if (doneMarkerValid(repo, job, date, round)) return completed(job, date, '이번 회차 · 같은 원천에 완료 표시가 있다 — 다시 넘기지 않는다', [...점검, { 항목: '완료 표시', 있음: true }], { 회차: round });
  if (!원천.some((x) => x.있음)) return completed(job, date, '원천(릴스 · 카본 · 도구 인기)이 모두 비었다 — 다시 모으지 않고 원천 상태만 남긴다', 점검, { 회차: round, 원천상태: '모두 비었음' });
  return escalate(job, date, `${exists(out) ? '산출은 있으나 지금 인계의 완료 표시가 없다 · ' : ''}원천 ${원천.filter((x) => x.있음).length}/${원천.length}개가 있다 — 기준 대조와 수요 장부 반영은 워커가 한다`, 점검, { 회차: round });
}

/** 수요 스캔 판단 — 기획인계가 없으면(원천 인계 없음) · 같은 인계의 완료 표시가 있으면 완결(산출 파일만으로는 완결하지 않는다). 인계가 깨졌으면 조용히 넘기지 않고 워커에게 올린다. */
export function judgeTrendScan({ repo, date }) {
  const job = 'synk-monday-trend-scan-2';
  const p = paths(repo, date);
  const 인계경로 = path.join(p.scan, '기획인계.json');
  const out = path.join(p.trend, `${date}.md`);
  const 인계 = fs.existsSync(인계경로) ? readJson(인계경로) : undefined;
  const 인계상태 = !fs.existsSync(인계경로) ? '없음' : 인계 === undefined || 인계 === null || typeof 인계 !== 'object' ? '깨짐' : '있음';
  const 점검 = [{ 항목: '기획인계.json', 상태: 인계상태 }, { 항목: `산출 ${path.basename(out)}`, 있음: exists(out) }];
  if (인계상태 === '깨짐') return escalate(job, date, '기획인계.json이 깨졌다(JSON 파싱 실패) — 처리할 일이 있는지 판단할 수 없어 워커 · 점검으로 올린다', 점검, { 원천상태: '인계 깨짐', 오류: 'HANDOFF_JSON_CORRUPT' });
  if (인계상태 !== '있음') return completed(job, date, `원천 인계 ${인계상태} — 다시 모으지 않고 「원천 인계 없음」으로 남긴다(끝 코드 4와 같은 뜻)`, 점검, { 원천상태: `인계 ${인계상태}` });
  if (doneMarkerValid(repo, job, date, null)) return completed(job, date, '오늘 같은 기획인계에 완료 표시가 있다 — 다시 넘기지 않는다', [...점검, { 항목: '완료 표시', 있음: true }]);
  return escalate(job, date, `${exists(out) ? '산출은 있으나 지금 인계의 완료 표시가 없다 · ' : ''}기획인계가 있다 — 기획 후보 · 순위 · 장부 · 텔레그램은 워커가 한다`, 점검);
}

/** 게시 · 스레드 — 브라우저 게시는 워커 몫이다. 같은 날 완료 표시가 있으면(재실행) 완결. */
export function judgePublishLike({ repo, date, job }) {
  const 완료 = doneMarkerValid(repo, job, date, null);
  const 점검 = [{ 항목: '완료 표시', 있음: 완료 }];
  if (job === 'synk-daily-publish') 점검.push({ 항목: '두채널편성.js', 있음: fs.existsSync(path.join(repo, 'tools', '두채널편성.js')) });
  if (완료) return completed(job, date, '오늘 회차를 이미 끝냈다(완료 표시) — 다시 게시하지 않는다', 점검);
  return escalate(job, date, '오늘 게시 · 받침이 아직이다 — 브라우저 게시는 워커가 한다', 점검);
}

function defaultContestRunner(repo) {
  const tool = [path.join(repo, 'tools', '공모멈춤감시.js'), path.join(CODE_ROOT, 'tools', '공모멈춤감시.js')].find((p) => fs.existsSync(p));
  if (!tool) return null;
  const r = spawnSync(process.execPath, [tool], { cwd: repo, encoding: 'utf8', windowsHide: true, timeout: 60_000 });
  if (r.status !== 0) return null;
  try { return JSON.parse(r.stdout); } catch { return null; }
}

/** 판정 하나. 부수효과 없음(contestRunner 제외). */
export function decide({ job, repo, date, round, contestRunner = defaultContestRunner }) {
  switch (job) {
    case 'contest-stall-watch': return judgeContestStall({ date, contestJson: contestRunner(repo) });
    case 'synk-beginner-collect': return judgeBeginnerCollect({ repo, date, round });
    case 'synk-monday-trend-scan-2': return judgeTrendScan({ repo, date });
    case 'synk-daily-publish':
    case 'synk-daily-threads': return judgePublishLike({ repo, date, job });
    default: throw new Error(`모르는 작업: ${job}`);
  }
}

export function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--드라이런') o.dryRun = true;
    else if (a === '--json') o.json = true;
    else if (a === '--완료표시') o.markDone = true;
    else if (a === '--도움' || a === '-h' || a === '--help') o.help = true;
    else if (['--작업', '--저장소', '--날짜', '--회차', '--인계해시', '--실행토큰'].includes(a)) {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} 뒤에 값이 없다`);
      o[{ '--작업': 'job', '--저장소': 'repo', '--날짜': 'date', '--회차': 'round', '--인계해시': 'startHash', '--실행토큰': 'token' }[a]] = v;
      i += 1;
    } else throw new Error(`모르는 인자: ${a}`);
  }
  return o;
}

/** CLI 본체 — { code, result }. 시험은 nowMs · contestRunner를 넘긴다. */
export function run(argv, { nowMs = Date.now(), contestRunner, log = console.log } = {}) {
  let o;
  try { o = parseArgs(argv); } catch (e) { log(e.message); return { code: 2 }; }
  if (o.help || !o.job) {
    log('사용: node tools/단순편성실행.mjs --작업 <contest-stall-watch|synk-beginner-collect|synk-monday-trend-scan-2|synk-daily-publish|synk-daily-threads> [--저장소 <경로>] [--날짜 YYYY-MM-DD] [--회차 08|14] [--드라이런] [--json] [--실행토큰 <토큰>] [--완료표시 [--인계해시 <시작 때 sha256>]]');
    return { code: o.help ? 0 : 2 };
  }
  const job = normalizeJob(o.job);
  if (!job) { log(`모르는 작업: ${o.job}`); return { code: 2 }; }
  if (o.date && !/^\d{4}-\d{2}-\d{2}$/.test(o.date)) { log(`--날짜 꼴이 아니다: ${o.date}`); return { code: 2 }; }
  if (o.round && !['08', '14'].includes(o.round)) { log(`--회차는 08 · 14: ${o.round}`); return { code: 2 }; }
  if (o.token && !TOKEN.test(o.token)) { log(`--실행토큰 꼴이 아니다: ${o.token}`); return { code: 2 }; }
  const repo = path.resolve(o.repo || defaultRepo());
  let date = o.date || kstDate(nowMs);
  let round = o.round || (kstHour(nowMs) < 12 ? '08' : '14');

  if (o.markDone) {
    if (!MARKABLE_JOBS.includes(job)) { log(`${job}은 완료 표시를 읽지 않는 감시 작업이다 — --완료표시를 받지 않는다`); return { code: 2 }; }
    const t = markTarget({ repo, job, o, nowMs, date, round });
    if (t.거절) {
      const refused = { 작업: job, 날짜: date, ...t };
      // GA4 · GA11 — 시작 기록은 있는데 묶을 대상을 정할 수 없으면 오늘 날짜로 가짜 완료 표시를 만들지 않는다(끝 코드 2)
      if (t.거절 === 'NO_ACTIVE_EXECUTION_TO_COMPLETE') {
        log(o.json ? JSON.stringify(refused) : '완료 표시 거절 · 끝낼 실행을 시작 기록에서 찾지 못했다(--실행토큰이나 --날짜를 준다)');
        return { code: 2, result: refused };
      }
      log(o.json ? JSON.stringify(refused) : `완료 표시 거절 · 시작 기록과 다르다(${t.시작날짜 || '--실행토큰'})`);
      return { code: 3, result: refused };
    }
    ({ date, round } = t);
    const marker = doneMarkerPath(repo, job, date, round);
    const 인계해시 = sourceFilesOf(job, repo, date, round).length ? sourceHash(job, repo, date, round) : null;
    // GD13 — 시작 때 인계 해시를 받았으면 그 사이 새 인계가 들어왔는지 보고, 달라졌으면 새 인계를 완료로 덮지 않는다
    // GA49 · GD16 — --인계해시가 없으면 실행 토큰의 시작 기록과 대조한다. 시작 인계를 알 수 없으면 비교를 건너뛰지 않고 거절한다
    let startHash = o.startHash;
    if (startHash !== undefined && !HASH.test(startHash)) { log(`--인계해시 꼴이 아니다(sha256 64자): ${startHash}`); return { code: 2 }; }
    if (startHash === undefined && 인계해시) {
      startHash = startHashOf(repo, job, date, round, o.token);
      if (startHash === null) {
        const refused = { 작업: job, 날짜: date, 거절: 'START_HANDOFF_UNVERIFIED', 지금인계해시: 인계해시 };
        log(o.json ? JSON.stringify(refused) : '완료 표시 거절 · 시작 인계를 확인할 수 없다(--인계해시 또는 --실행토큰을 준다)');
        return { code: 3, result: refused };
      }
    }
    if (startHash !== undefined) {
      if ((인계해시 || '').toLowerCase() !== startHash.toLowerCase()) {
        const refused = { 작업: job, 날짜: date, 거절: 'HANDOFF_CHANGED_SINCE_START', 시작인계해시: startHash, 지금인계해시: 인계해시, ...(o.startHash === undefined ? { 대조: 'L0 판정 기록' } : {}) };
        log(o.json ? JSON.stringify(refused) : '완료 표시 거절 · 시작 뒤 인계가 바뀌었다(새 인계는 다음 회차가 맡는다)');
        return { code: 3, result: refused };
      }
    }
    const result = { 작업: job, 날짜: date, ...(job === 'synk-beginner-collect' ? { 회차: round } : {}), ...(인계해시 ? { 인계해시 } : {}), 완료표시: marker.replace(/\\/g, '/'), 드라이런: !!o.dryRun };
    if (!o.dryRun) {
      writeAtomic(marker, JSON.stringify({ 작업: job, 날짜: date, ...(result.회차 ? { 회차: round } : {}), ...(인계해시 ? { 인계해시 } : {}), 때: new Date(nowMs).toISOString() }) + '\n');
    }
    log(o.json ? JSON.stringify(result) : `완료 표시 · ${result.완료표시}`);
    return { code: 0, result };
  }

  // GA49 — 원천이 있는 작업은 판정 시점의 인계 해시를 함께 남긴다(뒤의 --완료표시가 --인계해시 없이도 대조한다)
  const 시작인계해시 = sourceFilesOf(job, repo, date, round).length ? sourceHash(job, repo, date, round) : null;
  const result = { ...decide({ job, repo, date, round, ...(contestRunner ? { contestRunner } : {}) }), ...(시작인계해시 ? { 시작인계해시 } : {}), 드라이런: !!o.dryRun };
  if (!o.dryRun) {
    if (MARKABLE_JOBS.includes(job) && !result.완결) {
      result.실행토큰 = o.token || `${nowMs}-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
      const start = `${startPrefix(repo, job, date, round)}${result.실행토큰}.json`;
      fs.mkdirSync(path.dirname(start), { recursive: true });
      // 'wx' — 같은 토큰의 재판정은 처음 적은 시작 해시를 덮지 않는다
      try { fs.writeFileSync(start, JSON.stringify({ 작업: job, 날짜: date, date, 시작인계해시, 때: new Date(nowMs).toISOString() }) + '\n', { flag: 'wx' }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
    }
    writeAtomic(l0RecordPath(repo, job, date, round), JSON.stringify({ ...result, 때: new Date(nowMs).toISOString() }, null, 1) + '\n');
  }
  if (o.json) log(JSON.stringify(result));
  else log(`${result.판정} · ${job} ${date}${result.회차 ? ` ${result.회차}` : ''} · ${result.까닭}`);
  return { code: result.완결 ? 0 : 4, result };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = run(process.argv.slice(2)).code; } catch (e) { console.error(e.stack || e.message); process.exitCode = 1; }
}
