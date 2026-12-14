#!/usr/bin/env node
// SHIFT 출강 운영 툴킷 CLI. 사용법: node tools/shift-ops/cli.mjs --help
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildProposalData, renderProposalHtml } from './lib/proposal.mjs';
import { analyzeIntake, renderIntakeChecklistMd, renderIntakeChecklistHtml, describeMatched } from './lib/intake.mjs';
import { buildImpactReport, renderImpactReportHtml, renderPublicReviewPackMd, renderReportCheckMd } from './lib/report.mjs';
import { buildLifecycleEmails } from './lib/lifecycle.mjs';
import { parseCsv, renderPdfFromHtml } from './lib/html-pdf.mjs';
import { syncGas } from './lib/gas.mjs';
import { solioBrief } from './lib/solio.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
// 라이브 공개 파일과 남의 담당 폴더에는 쓰지 않는다.
const PROTECTED = [path.join(REPO, 'experiences', 'shift-lectures'), path.join(REPO, 'docs', '마케팅', '온라인마케팅지도', 'engagement', 'company')];

class UsageError extends Error {}

const HELP = `SYNK SHIFT 출강 운영 툴킷

사용법: node tools/shift-ops/cli.mjs <명령> [옵션]

명령
  solio     솔리오 도입 상담용 비교표. 선택하면 일회성 구축비와 월 이용료를 구분한 내부 검토표
            [--plan free|personal|business|team|enterprise] [--setup starter|marketing|company]
            [--date YYYY-MM-DD] [--out <폴더>]  날짜는 설치일, 생략하면 일정은 상대 일자로 표시
  proposal  맞춤 제안서 + 강사 증거 카드 + 표준 견적서 (HTML, --pdf면 PDF도)
            --lecture <talk|report|automation|maker|video|promo|literacy|pilot> --org <기관> --out <폴더>
            [--audience company|public|school|shop] [--duration 2h|4h|day] [--people N] [--date YYYY-MM-DD]
            [--tier standard|pilot|public_scale] [--rate 원/시간] [--contact 담당자] [--note 메모] [--issued YYYY-MM-DD] [--pdf]
            [--session 회차] [--force]
  intake    사전 환경 점검 응답 정리 (Google Forms CSV 또는 JSON)
            --lecture <id> --org <기관> --in <응답.csv|.json> --out <폴더> [--people N] [--date YYYY-MM-DD] [--audience ..]
            [--session 회차] [--force]
            (응답에 기관 · 과정 · 강의일 칸이 있으면 --org · --lecture · --date(· --session)와 같은 행만 집계)
  report    3문항 후기 집계 + D+14 현업 적용도 보고서 + 공개 가능 후기 묶음
            --lecture <id> --org <기관> --reviews <후기.csv|.json> --out <폴더>
            [--followups <적용도.csv|.json>] [--attendees N] [--date YYYY-MM-DD] [--audience ..] [--pdf] [--session 회차]
            [--contact 담당자(자유 입력 속 같은 이름을 가림)] [--force]
            (고객사 보고서와 함께 운영자만 보는 D14보고서_*.확인.md를 만든다: 칸 매칭, 집계 경고, 실리는 자유 입력 원문)
  emails    D-7, D-1, D+1, D+14 안내 메일 4통 (JSON + TXT)
            --lecture <id> --org <기관> --date YYYY-MM-DD --out <폴더>
            [--contact 담당자] [--people N] [--audience ..] [--duration ..]
            [--intake-url https://..] [--review-url https://..] [--followup-url https://..]
            [--sender-name 이름] [--sender-email 주소] [--session 회차] [--force]
  demo      가상 예시(한빛물류)로 위 산출물을 한 번에 만든다: --out <폴더> [--pdf] [--force]
  gas       ShiftOps.gs의 강의 자료 칸을 data.mjs와 맞춘다: --check | --write

파일 이름에는 과정 id와 강의일이 붙어 같은 기관의 다른 회차를 덮어쓰지 않습니다(예: 제안서_<기관>_talk_2027-02-17.html).
같은 날 같은 과정을 두 번 하면 --session 오전 / --session 오후처럼 회차를 붙이면 파일 이름에 _오전이 더 붙습니다.
이미 같은 이름의 파일이 있으면 아무 파일도 쓰지 않고 멈춥니다. 일부러 덮어쓸 때만 --force를 붙이세요.
모든 산출물은 공개 저장소 밖(예: .tmp/ 또는 개인 폴더)에 두세요. 실제 고객과 수강생 자료를 커밋하지 않습니다.`;

const FLAGS = new Set(['pdf', 'help', 'check', 'write', 'force']);
export function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  const opts = {};
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (!a.startsWith('--')) throw new UsageError(`알 수 없는 인자입니다: ${a}`);
    const key = a.slice(2);
    if (cmd === 'solio' && Object.hasOwn(opts, key)) throw new UsageError(`--${key} 옵션은 한 번만 지정하세요.`);
    // 명령이 정해졌으면 받는 옵션인지 먼저 본다(뒤에 값이 없는 오타도 「쓸 수 없는 옵션」으로 알린다).
    if (ALLOWED_OPTS[cmd] && key !== 'help' && !ALLOWED_OPTS[cmd].includes(key)) checkOpts(cmd, { [key]: true });
    if (FLAGS.has(key)) { opts[key] = true; continue; }
    const v = rest[i + 1];
    if (v == null || v.startsWith('--')) throw new UsageError(`--${key} 뒤에 값이 필요합니다.`);
    opts[key] = v;
    i++;
  }
  return { cmd, opts };
}

// 명령마다 받는 옵션. 오타나 다른 명령의 옵션은 조용히 무시하지 않고 거절한다.
export const ALLOWED_OPTS = Object.freeze({
  solio: ['plan', 'setup', 'date', 'out'],
  proposal: ['lecture', 'org', 'out', 'audience', 'duration', 'people', 'date', 'tier', 'rate', 'contact', 'note', 'issued', 'pdf', 'session', 'force'],
  intake: ['lecture', 'org', 'in', 'out', 'people', 'date', 'audience', 'session', 'force'],
  report: ['lecture', 'org', 'reviews', 'out', 'followups', 'attendees', 'date', 'audience', 'pdf', 'session', 'contact', 'force'],
  emails: ['lecture', 'org', 'date', 'out', 'contact', 'people', 'audience', 'duration', 'intake-url', 'review-url', 'followup-url', 'sender-name', 'sender-email', 'session', 'force'],
  demo: ['out', 'pdf', 'force'],
  gas: ['check', 'write'],
});

function checkOpts(cmd, opts) {
  const allowed = new Set([...(ALLOWED_OPTS[cmd] || []), 'help']);
  const bad = Object.keys(opts).filter((k) => !allowed.has(k));
  if (bad.length) throw new UsageError(`${cmd} 명령에서 쓸 수 없는 옵션입니다: ${bad.map((k) => `--${k}`).join(', ')} (쓸 수 있는 옵션: ${ALLOWED_OPTS[cmd].map((k) => `--${k}`).join(' ')})`);
}

const need = (opts, ...keys) => {
  for (const k of keys) if (opts[k] == null || opts[k] === '') throw new UsageError(`--${k} 값을 넣어 주세요.`);
};

/** 가장 깊은 기존 상위 폴더를 실제 경로(심볼릭 링크 · 정션을 푼 경로)로 바꾸고 남은 하위 경로를 잇는다. */
export function realTarget(p) {
  let cur = path.resolve(p);
  const rest = [];
  while (!fs.existsSync(cur)) {
    const parent = path.dirname(cur);
    if (parent === cur) break;
    rest.unshift(path.basename(cur));
    cur = parent;
  }
  let real = cur;
  try { real = fs.realpathSync.native(cur); } catch { /* 읽을 수 없는 경로는 그대로 비교한다 */ }
  return path.join(real, ...rest);
}

const cmpKey = (p) => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));
/** 상대 경로가 기준 폴더 밖으로 나가는지. 경로 요소 단위로 본다(「..내보내기」 같은 폴더 이름은 밖이 아니다). */
export const isEscaping = (rel) => rel === '..' || rel.startsWith(`..${path.sep}`) || rel.startsWith('../') || path.isAbsolute(rel);
export const inside = (child, parent) => {
  const rel = path.relative(cmpKey(parent), cmpKey(child));
  return rel === '' || !isEscaping(rel);
};

export function outDir(raw, protectedDirs = PROTECTED) {
  if (!raw) throw new UsageError('--out <폴더>를 넣어 주세요.');
  if (raw.includes('\0')) throw new UsageError('--out 경로에 쓸 수 없는 글자가 있습니다.');
  const dir = path.resolve(raw);
  const real = realTarget(dir);
  for (const p of protectedDirs) {
    const targets = new Set([path.resolve(p), realTarget(p)]);
    for (const t of targets) {
      if (inside(dir, t) || inside(real, t)) throw new UsageError(`보호된 폴더에는 쓰지 않습니다: ${p}`);
    }
  }
  if (fs.existsSync(real) && !fs.statSync(real).isDirectory()) throw new UsageError(`--out은 폴더여야 합니다: ${dir}`);
  return real;
}

/** 회차 꼬리표: _<과정 id>[_<강의일>][_<회차>]. */
export const sessionSuffix = (lectureId, date, session) => `_${lectureId}${date ? `_${date}` : ''}${session ? `_${safeName(session)}` : ''}`;

/** 파일 이름으로 쓸 수 있게 다듬는다(경로 구분자, 점 두 개, 제어 문자 제거). */
export function safeName(s) {
  const t = String(s ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\.{2,}/g, '_').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 60);
  return t || '이름없음';
}

const overwriteMessage = (file) => `이미 같은 이름의 파일이 있습니다: ${file} (다른 회차면 --date 또는 --session을 붙이고, 덮어쓰려면 --force를 넣으세요.)`;

/** 명령이 쓸 파일을 쓰기 전에 모두 본다. --force가 없고 하나라도 이미 있으면 아무것도 쓰지 않고 멈춘다. */
export function ensureWritable(dir, fileNames, { force = false } = {}) {
  if (force) return;
  for (const name of fileNames) {
    const file = path.resolve(dir, name);
    if (fs.existsSync(file)) throw new UsageError(overwriteMessage(file));
  }
}

/** 되돌리기 목록에 넣을 기록: 경로와 만든 직후의 장치 · inode · 수정 시각(나중에 같은 파일인지 확인한다). */
export function createdEntry(file) {
  const st = fs.statSync(file);
  return { path: file, dev: st.dev, ino: st.ino, mtimeMs: st.mtimeMs };
}

/**
 * 파일 하나를 쓴다. --force가 없으면 OS 수준 배타 생성(flag 'wx')으로, 검사와 쓰기 사이에 다른 실행이 만든 파일도
 * 덮어쓰지 않고, 쓰다가 실패하면 반쯤 쓴 파일을 바로 지운다. --force면 임시 파일에 쓴 뒤 바꿔 넣는다.
 * 새로 만든 파일은 created에 { path, dev, ino, mtimeMs }로 적어 실패 때 되돌린다.
 */
export function writeSafe(dir, name, content, { force = false, created = null } = {}) {
  const file = path.resolve(dir, name);
  const rel = path.relative(dir, file);
  if (!rel || isEscaping(rel)) throw new UsageError(`출력 폴더 밖으로 쓰려 했습니다: ${name}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let existed = false;
  if (!force) {
    let fd;
    try {
      fd = fs.openSync(file, 'wx');
    } catch (e) {
      if (e.code === 'EEXIST') throw new UsageError(overwriteMessage(file));
      throw e;
    }
    try {
      fs.writeFileSync(fd, content, 'utf8');
    } catch (e) {
      try { fs.closeSync(fd); } catch { /* 이미 닫혔으면 그만 */ }
      try { fs.unlinkSync(file); } catch { /* 이미 없으면 그만 */ }
      throw e;
    }
    fs.closeSync(fd);
  } else {
    existed = fs.existsSync(file);
    const tmp = `${file}.${process.pid}.tmp`;
    try {
      fs.writeFileSync(tmp, content, 'utf8');
      fs.renameSync(tmp, file);
    } catch (e) {
      try { fs.unlinkSync(tmp); } catch { /* 이미 없으면 그만 */ }
      throw e;
    }
  }
  // 덮어쓴 파일은 되돌리기 목록에 넣지 않는다(실패해도 지우지 않는다).
  if (!existed) created?.push(createdEntry(file));
  return file;
}

/** 지금 그 자리에 있는 파일이 우리가 만든 그 파일인지(다른 실행이 --force로 바꿔 넣었으면 false). */
function isSameFile(entry) {
  try {
    const st = fs.statSync(entry.path);
    return st.dev === entry.dev && st.ino === entry.ino && st.mtimeMs === entry.mtimeMs;
  } catch {
    return false;
  }
}

/** 이번 실행이 만든 파일만 지운다(도중에 실패했을 때). 그사이 다른 실행이 바꿔 넣은 파일은 지우지 않는다. */
export function rollback(created) {
  let n = 0;
  for (const entry of created.splice(0).reverse()) {
    if (!isSameFile(entry)) continue;
    try { fs.unlinkSync(entry.path); n++; } catch { /* 이미 없으면 그만 */ }
  }
  return n;
}

/** created 목록을 밖에서 받으면(demo) 되돌리기와 그 안내는 바깥이 맡는다. */
function withRollback(extra, log, fn) {
  const own = !extra.created;
  const created = extra.created ?? [];
  try {
    return fn(created);
  } catch (e) {
    if (own && created.length) {
      rollback(created);
      try { log('오류로 인해 이번 실행에서 만든 파일을 되돌렸습니다.'); } catch { /* 안내를 못 해도 원래 오류를 낸다 */ }
    }
    throw e;
  }
}

function readRows(file) {
  if (!file) return [];
  const abs = path.resolve(file);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw new UsageError(`입력 파일이 없습니다: ${abs}`);
  const text = fs.readFileSync(abs, 'utf8');
  if (/\.json$/i.test(abs)) {
    let data;
    try { data = JSON.parse(text.replace(/^﻿/, '')); } catch (e) { throw new UsageError(`JSON을 읽지 못했습니다(${abs}): ${e.message}`); }
    const rows = Array.isArray(data) ? data : data.responses ?? data.reviews ?? data.followups;
    if (!Array.isArray(rows)) throw new UsageError(`JSON은 배열이거나 responses/reviews/followups 배열을 담아야 합니다: ${abs}`);
    return rows;
  }
  if (/\.csv$/i.test(abs)) return parseCsv(text);
  throw new UsageError(`.csv나 .json 파일만 읽습니다: ${abs}`);
}

/** --pdf면 PDF를 굽는다. 성공 안내는 부르는 쪽이 모든 파일을 다 만든 뒤에 한다. */
function maybePdf(htmlFile, wanted, { force = false, created = null } = {}) {
  if (!wanted) return null;
  const pdf = pdfName(htmlFile);
  const existed = fs.existsSync(pdf);
  const r = renderPdfFromHtml(htmlFile, pdf, { force });
  if (!r.ok) throw (r.code === 'EEXIST' ? new UsageError(r.error) : new Error(r.error));
  if (!existed) created?.push(createdEntry(pdf));
  return pdf;
}

const wrap = (fn) => (o) => { try { return fn(o); } catch (e) { if (e instanceof UsageError) throw e; throw new UsageError(e.message); } };

const pdfName = (html) => html.replace(/\.html$/i, '.pdf');

/** 명령마다 쓸 파일 이름. 쓰기 전에 덮어쓰기 검사를 하려고 먼저 정한다. */
export function plannedFiles(cmd, { org, lectureId, date, session, pdf = false }) {
  const base = `${safeName(org)}${sessionSuffix(lectureId, date, session)}`;
  if (cmd === 'proposal') return [`제안서_${base}.html`, ...(pdf ? [`제안서_${base}.pdf`] : [])];
  if (cmd === 'intake') return ['md', 'html', 'json'].map((x) => `사전점검_${base}.${x}`);
  if (cmd === 'report') return [`D14보고서_${base}.html`, ...(pdf ? [`D14보고서_${base}.pdf`] : []), `공개후기_${base}.md`, `D14보고서_${base}.확인.md`];
  if (cmd === 'emails') return [`안내메일_${base}.json`, `안내메일_${base}.txt`];
  return [];
}

function cmdProposal(opts, log, extra = {}) {
  need(opts, 'lecture', 'org');
  const dir = outDir(opts.out);
  const data = wrap(buildProposalData)({
    lecture: opts.lecture, org: opts.org, audience: opts.audience, duration: opts.duration, people: opts.people,
    date: opts.date, tier: opts.tier, customRate: opts.rate, contact: opts.contact, note: opts.note, issuedAt: opts.issued, ...extra,
  });
  const force = !!opts.force;
  const [htmlName] = plannedFiles('proposal', { org: data.org, lectureId: data.lecture.id, date: data.date, session: opts.session });
  ensureWritable(dir, plannedFiles('proposal', { org: data.org, lectureId: data.lecture.id, date: data.date, session: opts.session, pdf: opts.pdf }), { force });
  return withRollback(extra, log, (created) => {
    const html = writeSafe(dir, htmlName, renderProposalHtml(data), { force, created });
    const pdf = maybePdf(html, opts.pdf, { force, created });
    // 모든 파일을 만든 뒤에만 경로를 알린다(알린 경로를 나중에 되돌리는 일이 없게).
    log(`제안서: ${html}`);
    if (pdf) log(`PDF: ${pdf}`);
    return { html, pdf };
  });
}

function cmdIntake(opts, log, extra = {}) {
  need(opts, 'lecture', 'org');
  const dir = outDir(opts.out);
  const responses = extra.responses ?? (need(opts, 'in'), readRows(opts.in));
  const s = wrap(analyzeIntake)({ lectureId: opts.lecture, org: opts.org, responses, date: opts.date, session: opts.session, people: opts.people, audience: opts.audience, isSample: !!extra.isSample });
  const force = !!opts.force;
  const names = plannedFiles('intake', { org: s.org, lectureId: s.lectureId, date: s.date, session: opts.session });
  ensureWritable(dir, names, { force });
  const files = withRollback(extra, log, (created) => ({
    md: writeSafe(dir, names[0], renderIntakeChecklistMd(s), { force, created }),
    html: writeSafe(dir, names[1], renderIntakeChecklistHtml(s), { force, created }),
    json: writeSafe(dir, names[2], `${JSON.stringify(s, null, 2)}\n`, { force, created }),
  }));
  log(`사전점검: ${files.md}`);
  log(`칸 매칭: ${describeMatched(s.matchedHeaders)}`);
  if (s.filteredOutCount) log(`집계에서 뺀 응답 ${s.filteredOutCount}건(전체 ${s.inputCount}건 중 ${s.total}건 집계).`);
  for (const w of s.sessionWarnings || []) log(`확인: ${w}`);
  if (s.riskFlags.length) log(`위험 신호 ${s.riskFlags.length}건: ${s.riskFlags.map((f) => f.code).join(', ')}`);
  if (s.piiWarnings.length) log(`개인정보 꼴 ${s.piiWarnings.length}건을 가렸습니다.`);
  return files;
}

function cmdReport(opts, log, extra = {}) {
  need(opts, 'lecture', 'org');
  const dir = outDir(opts.out);
  const reviews = extra.reviews ?? (need(opts, 'reviews'), readRows(opts.reviews));
  const followups = extra.followups ?? readRows(opts.followups);
  const rep = wrap(buildImpactReport)({ org: opts.org, lectureId: opts.lecture, date: opts.date, session: opts.session, contact: opts.contact, audience: opts.audience, attendees: opts.attendees, reviews, followups, isSample: !!extra.isSample });
  const force = !!opts.force;
  const planned = plannedFiles('report', { org: rep.org, lectureId: rep.lectureId, date: rep.date, session: opts.session, pdf: opts.pdf });
  const htmlName = planned.find((n) => n.endsWith('.html'));
  const mdName = planned.find((n) => n.startsWith('공개후기_'));
  const checkName = planned.find((n) => n.endsWith('.확인.md'));
  ensureWritable(dir, planned, { force });
  return withRollback(extra, log, (created) => {
    const html = writeSafe(dir, htmlName, renderImpactReportHtml(rep), { force, created });
    const md = writeSafe(dir, mdName, renderPublicReviewPackMd(rep), { force, created });
    const check = writeSafe(dir, checkName, renderReportCheckMd(rep), { force, created });
    const pdf = maybePdf(html, opts.pdf, { force, created });
    // 모든 파일을 만든 뒤에만 경로를 알린다(알린 경로를 나중에 되돌리는 일이 없게).
    if (rep.filteredOutCount) log(`집계에서 뺀 응답 ${rep.filteredOutCount}건(후기 ${rep.filteredOut.reviews} · 적용도 ${rep.filteredOut.followups}).`);
    for (const w of rep.warnings || []) log(`확인: ${w}`);
    for (const w of rep.piiWarnings || []) log(`개인정보: ${w}`);
    log(`D+14 보고서: ${html}`);
    log(`공개 가능 후기: ${md} (${rep.publicReviews.length}건)`);
    log(`발송 전 확인 파일: ${check} (칸 매칭, 집계 경고, 보고서에 실리는 자유 입력 원문을 보내기 전에 확인하세요)`);
    if (pdf) log(`PDF: ${pdf}`);
    return { html, md, check, pdf };
  });
}

function cmdEmails(opts, log, extra = {}) {
  need(opts, 'lecture', 'org', 'date');
  for (const k of ['intake-url', 'review-url', 'followup-url']) {
    if (opts[k] != null && !/^https:\/\/[^\s<>"']+$/i.test(String(opts[k]).trim())) throw new UsageError(`--${k}는 https:// 로 시작하는 주소여야 합니다: ${opts[k]}`);
  }
  const dir = outDir(opts.out);
  const out = wrap(buildLifecycleEmails)({
    org: opts.org, contact: opts.contact, lectureId: opts.lecture, date: opts.date, people: opts.people,
    audience: opts.audience, duration: opts.duration,
    formUrls: { intake: opts['intake-url'], review: opts['review-url'], followup: opts['followup-url'] },
    senderName: opts['sender-name'], senderEmail: opts['sender-email'], isSample: !!extra.isSample,
  });
  const force = !!opts.force;
  const names = plannedFiles('emails', { org: out.org, lectureId: out.lectureId, date: out.date, session: opts.session });
  ensureWritable(dir, names, { force });
  return withRollback(extra, log, (created) => {
    const json = writeSafe(dir, names[0], `${JSON.stringify(out, null, 2)}\n`, { force, created });
    const txt = writeSafe(dir, names[1], out.emails.map((m) => `===== ${m.stage} · 보낼 날 ${m.sendDate} =====\n제목: ${m.subject}\n\n${m.text}\n`).join('\n'), { force, created });
    log(`안내 메일 4통: ${txt}`);
    return { json, txt };
  });
}

/* ── 가상 예시 ────────────────────────────────────────────────────── */

export const DEMO = Object.freeze({
  org: '한빛물류(가상 예시)', lecture: 'talk', date: '2027-02-17', issued: '2027-01-20', people: '24',
  intake: [
    { 타임스탬프: '2027-02-10 09:01', 기기: '노트북', 'AI 계정': '있음', 'AI 경험': '가끔 써 봤어요', '보안 제한': '', '가장 귀찮은 반복 업무': '배차 변경 안내 메일 쓰기', '실습 기대': '메일 답장 빨리 쓰기' },
    { 타임스탬프: '2027-02-10 09:05', 기기: '휴대폰만', 'AI 계정': '없음', 'AI 경험': '처음이에요', '보안 제한': '사내망에서 일부 AI 사이트 차단', '가장 귀찮은 반복 업무': '주간 회의록 정리', '실습 기대': '' },
    { 타임스탬프: '2027-02-10 09:12', 기기: '노트북', 'AI 계정': '있음', 'AI 경험': '업무에 자주 활용해요', '보안 제한': '', '가장 귀찮은 반복 업무': '배차 변경 안내 메일 쓰기', '실습 기대': '요청문 다듬기' },
    { 타임스탬프: '2027-02-10 09:20', 기기: '노트북', 'AI 계정': '없음', 'AI 경험': '처음이에요', '보안 제한': '', '가장 귀찮은 반복 업무': '거래처 문의 답장 (연락은 demo@example.com 으로)', '실습 기대': '' },
    { 타임스탬프: '2027-02-10 09:31', 기기: '휴대폰만', 'AI 계정': '있음', 'AI 경험': '업무에 자주 활용해요', '보안 제한': '', '가장 귀찮은 반복 업무': '입고 현황 표 요약', '실습 기대': '' },
    { 타임스탬프: '2027-02-10 09:44', 기기: '노트북', 'AI 계정': '있음', 'AI 경험': '가끔 써 봤어요', '보안 제한': '', '가장 귀찮은 반복 업무': '주간 회의록 정리', '실습 기대': '', '현장 환경': '교육장 와이파이 약함' },
  ],
  reviews: [
    { beforeWorry: 'AI가 회사 자료를 가져갈까 걱정', outputMade: '배차 변경 안내 메일 초안과 요청문', helpfulAction: '넣으면 안 되는 자료를 먼저 정한 것', consent: 'anonymous', role: '물류운영팀 실무자' },
    { beforeWorry: '처음이라 못 따라갈까 봐', outputMade: '회의록 세 줄 요약', helpfulAction: '두 번 고쳐 보는 연습', consent: 'named', displayName: '가상 수강생 A', role: '총무팀' },
    { beforeWorry: '시간 낭비일까 봐', outputMade: '거래처 답장 틀', helpfulAction: '틀린 답 찾기', consent: 'private', displayName: '공개 안 됨 확인용' },
    { beforeWorry: '', outputMade: '입고 현황 요약 요청문', helpfulAction: 'AI 셋 비교', consent: 'named', displayName: '' },
  ],
  followups: [
    { taskName: '배차 변경 안내 메일', beforeMinutes: 20, afterMinutes: 8, weeklyUses: 5, stillUsing: true, blocker: '' },
    { taskName: '주간 회의록 정리', beforeMinutes: 40, afterMinutes: 25, weeklyUses: 1, stillUsing: true, blocker: '사내망에서 AI 접속이 막힘' },
    { taskName: '입고 현황 요약', beforeMinutes: 15, afterMinutes: 18, weeklyUses: 2, stillUsing: false, blocker: '표를 붙이면 칸이 깨짐' },
  ],
});

function cmdDemo(opts, log) {
  const dir = outDir(opts.out);
  const base = { lecture: DEMO.lecture, org: DEMO.org, date: DEMO.date, out: dir, pdf: opts.pdf, force: opts.force };
  // 네 산출물을 만들기 전에 한꺼번에 본다(중간까지 쓰고 멈추지 않게).
  const all = ['proposal', 'intake', 'report', 'emails'].flatMap((c) => plannedFiles(c, { org: DEMO.org, lectureId: DEMO.lecture, date: DEMO.date, pdf: opts.pdf }));
  ensureWritable(dir, all, { force: !!opts.force });
  // 네 산출물 가운데 하나라도 실패하면 이번 실행이 만든 파일을 모두 되돌린다.
  return withRollback({}, log, (created) => ({
    proposal: cmdProposal({ ...base, people: DEMO.people, issued: DEMO.issued, contact: '교육 담당자(가상)', note: '물류 현장 사무직 위주, 사내망 AI 차단 여부 확인 필요' }, log, { isSample: true, created }),
    intake: cmdIntake({ ...base, people: DEMO.people }, log, { responses: DEMO.intake, isSample: true, created }),
    report: cmdReport({ ...base, attendees: DEMO.people }, log, { reviews: DEMO.reviews, followups: DEMO.followups, isSample: true, created }),
    emails: cmdEmails({ ...base, people: DEMO.people, contact: '김가상', 'intake-url': 'https://forms.gle/example-intake', 'review-url': 'https://forms.gle/example-review', 'followup-url': 'https://forms.gle/example-followup' }, log, { isSample: true, created }),
  }));
}

function cmdGas(opts, log) {
  if (!opts.check && !opts.write) throw new UsageError('gas 명령에는 --check 또는 --write를 붙여 주세요.');
  const r = syncGas({ write: !!opts.write });
  if (opts.check && !r.inSync) throw new UsageError('ShiftOps.gs 강의 자료 칸이 data.mjs와 다릅니다. `node tools/shift-ops/cli.mjs gas --write`로 맞춰 주세요.');
  log(r.written ? 'ShiftOps.gs 강의 자료 칸을 data.mjs에 맞춰 고쳤습니다.' : 'ShiftOps.gs 강의 자료 칸이 data.mjs와 같습니다.');
  return r;
}

function cmdSolio(opts, log) {
  const brief = wrap(solioBrief)(opts);
  if (opts.out === undefined) {
    log(brief.markdown);
    return brief;
  }
  const dir = outDir(opts.out);
  if (fs.existsSync(path.join(dir, brief.name))) {
    throw new UsageError('같은 상담표가 있습니다. 다른 폴더를 지정하세요.');
  }
  const file = writeSafe(dir, brief.name, brief.markdown);
  log(`솔리오 내부 검토표 저장 위치 ${file}`);
  return { ...brief, file };
}

export function main(argv = process.argv.slice(2), log = console.log) {
  const { cmd, opts } = parseArgs(argv);
  if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help' || opts.help) { log(HELP); return null; }
  const table = { solio: cmdSolio, proposal: cmdProposal, intake: cmdIntake, report: cmdReport, emails: cmdEmails, demo: cmdDemo, gas: cmdGas };
  const fn = table[cmd];
  if (!fn) throw new UsageError(`알 수 없는 명령입니다: ${cmd} (--help로 쓸 수 있는 명령을 보세요)`);
  checkOpts(cmd, opts);
  return fn(opts, log);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (e) {
    console.error(`오류: ${e.message}`);
    process.exitCode = 1;
  }
}
