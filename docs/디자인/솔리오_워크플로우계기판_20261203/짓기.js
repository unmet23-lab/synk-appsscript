#!/usr/bin/env node
'use strict';
/**
 * 솔리오 워크플로우 계기판 시안(2026-12-03) 짓기.
 *   node docs/디자인/솔리오_워크플로우계기판_20261203/짓기.js [--자료 <스냅숏.json>] [--지금 <지금판.jpg>] [--참고 <참고.json>] [--출력 <시안.html>]
 * - 자료가 없으면 tools/workflow-board/scanner.js로 이 PC를 새로 읽는다(30초 안팎).
 * - 원고.html의 /*글꼴*\/ · /*자료*\/ · /*지금그림*\/ · /*참고*\/ 자리를 채운다.
 * - 참고 그림(남의 화면)은 공개 저장소에 넣지 않는다. --참고는 저장소 밖 보관함의 목록을 받아 산출물에만 심는다.
 *   저장소의 시안.html은 --참고 없이 지어 참고를 글로만 보인다.
 */
const fs = require('node:fs');
const path = require('node:path');
const HERE = __dirname;
const ROOT = path.resolve(HERE, '../../..');
const 브랜드폰트 = require(path.join(ROOT, 'tools/lib/브랜드폰트.js'));

const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };

/* ── 주기 글 풀기 ── 계기판이 화면에 보이는 주기 글을 시간줄이 셀 수 있는 꼴로 */
const DOW = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const KDOW = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 };
const pad = n => String(n).padStart(2, '0');
function expand(f, lo, hi) {
  const out = new Set();
  for (const part of f.split(',')) {
    let m;
    if (part === '*') for (let i = lo; i <= hi; i++) out.add(i);
    else if ((m = /^\*\/(\d+)$/.exec(part))) for (let i = lo; i <= hi; i += +m[1]) out.add(i);
    else if ((m = /^(\d+)-(\d+)(?:\/(\d+))?$/.exec(part))) for (let i = +m[1]; i <= +m[2]; i += +(m[3] || 1)) out.add(i);
    else if (/^\d+$/.test(part)) out.add(+part);
    else return null;
  }
  return [...out].sort((a, b) => a - b);
}
function parseSchedule(raw, name) {
  const s = String(raw || '').replace(/\*\*/g, '').trim();
  /* Windows 예약은 주기 글이 「Windows 예약 주기」뿐이고 이름 앞 【매일 22:10, 09:10】에 실제 주기가 있다 */
  if (/Windows 예약 주기/.test(s)) {
    const b = /^\s*[【[]([^】\]]+)[】\]]/.exec(String(name || ''));
    const r = b ? parseSchedule(b[1]) : null;
    return r && r.kind !== 'event' ? r : { kind: 'unknown' };
  }
  let m;
  if (/꺼 둠/.test(s)) return { kind: 'off' };
  if ((m = /^([\d*/,-]+)\s+([\d*/,-]+)\s+([\d*/,-]+)\s+([\d*/,-]+)\s+([\d*/,-]+)(\s|$)/.exec(s))) {
    const mins = expand(m[1], 0, 59), hours = expand(m[2], 0, 23);
    if (!mins || !hours || m[3] !== '*' || m[4] !== '*') return { kind: 'unknown' };
    const dow = m[5] === '*' ? null : (expand(m[5], 0, 7) || []).map(d => d % 7);
    return { kind: 'times', mins: hours.flatMap(h => mins.map(x => h * 60 + x)), dow };
  }
  if ((m = /^(?:(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+)?\*-\*-\*\s+(\d{1,2}):(\d{2})/.exec(s))) return { kind: 'times', mins: [+m[2] * 60 + +m[3]], dow: m[1] ? [DOW[m[1]]] : null };
  if ((m = /FREQ=MINUTELY;INTERVAL=(\d+)/.exec(s))) return { kind: 'every', min: +m[1] };
  if ((m = /FREQ=HOURLY;INTERVAL=(\d+)/.exec(s))) return { kind: 'every', min: +m[1] * 60 };
  if ((m = /^every\s+(\d+)m\b/.exec(s))) return { kind: 'every', min: +m[1] };
  if ((m = /^(\d{4}-\d{2}-\d{2})\s+(\d{1,2}):(\d{2})/.exec(s))) return { kind: 'once', at: `${m[1]} ${pad(m[2])}:${m[3]}` };
  if ((m = /^(?:매주\s*)?([월화수목금토일])(?:요일)?\s+(\d{1,2}):(\d{2})/.exec(s))) return { kind: 'times', mins: [+m[2] * 60 + +m[3]], dow: [KDOW[m[1]]] };
  if ((m = /(\d+)일마다/.exec(s))) return { kind: 'every', min: +m[1] * 1440 };
  if (/이틀에 한 번/.test(s)) return { kind: 'every', min: 2880 };
  if (/^매일/.test(s)) { const t = [...s.replace(/\(.*$/, '').matchAll(/(\d{1,2}):(\d{2})/g)].map(x => +x[1] * 60 + +x[2]); if (t.length) return { kind: 'times', mins: t, dow: null }; }
  if ((m = /^(\d+)분(마다|\()/.exec(s))) return { kind: 'every', min: +m[1] };
  if ((m = /^(\d+)시간(마다|\(|$)/.exec(s))) return { kind: 'every', min: +m[1] * 60 };
  return { kind: 'event' };
}

/* ── 자료 ── 화면이 쓰는 칸만 남긴다 */
function loadSnapshot() {
  const given = opt('--자료');
  if (given) return JSON.parse(fs.readFileSync(given, 'utf8'));
  const { scanAll } = require(path.join(ROOT, 'tools/workflow-board/scanner.js'));
  return scanAll({ repoRoot: ROOT }).snapshot;
}
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined && o[k] !== null && o[k] !== '').map(k => [k, o[k]]));
function trim(s) {
  return {
    scannedAtKst: s.scannedAtKst, scanDurationMs: s.scanDurationMs,
    summary: s.summary,
    rsi: s.rsi && { connected: s.rsi.connected, snapshotDate: s.rsi.snapshotDate, metrics: s.rsi.metrics && pick(s.rsi.metrics, ['bloatedDocs', 'staleOldCount', 'expiredClauses', 'firstPassRate', 'tasteHitRate', 'collectionIssues', 'repeatedReviews', 'autoFixCandidates', 'redesignCandidates']) },
    stages: s.stages.map(x => pick(x, ['id', 'order', 'name', 'shortName', 'role', 'count', 'activeCount'])),
    actors: s.actors.map(x => pick(x, ['id', 'name', 'subtitle', 'roleSummary', 'count', 'activeCount'])),
    workflows: s.workflows.map(w => ({ ...pick(w, ['id', 'name', 'actor', 'actorLabel', 'stage', 'stageLabel', 'status', 'statusLabel', 'schedule', 'model', 'lastRun', 'lastResult', 'codePath', 'shortRole', 'description', 'whyNeeded', 'founderTip']), sp: parseSchedule(w.schedule, w.name) })),
    githubAssets: s.githubAssets.map(a => pick(a, ['id', 'kind', 'kindLabel', 'name', 'category', 'shortRole', 'beginnerTip', 'sizeBytes', 'sizeLabel', 'usageLabel', 'usedInWorkflow', 'updatedAt', 'sourceUrl', 'localPathDisplay', 'canOpenFolder', 'licenseNote'])),
    huggingfaceAssets: s.huggingfaceAssets.map(a => pick(a, ['id', 'kind', 'kindLabel', 'name', 'task', 'shortRole', 'beginnerTip', 'sizeBytes', 'sizeLabel', 'usageLabel', 'usedInWorkflow', 'updatedAt', 'sourceUrl', 'localPathDisplay', 'canOpenFolder'])),
    hfTaskBreakdown: s.hfTaskBreakdown,
  };
}

/* ── 글꼴 ── SUIT는 지문을 무는 통로로, Inter Tight는 앱이 싣는 woff2 그대로 */
function fonts() {
  const inter = [['InterTight-Regular.woff2', 400], ['InterTight-SemiBold.woff2', 600], ['InterTight.woff2', 700]]
    .map(([f, w]) => `@font-face{font-family:'Inter Tight';font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${fs.readFileSync(path.join(ROOT, 'desktop/assets/launcher', f)).toString('base64')}) format('woff2')}`);
  return [브랜드폰트.면(), ...inter].join('\n');
}
const dataUri = file => `data:${/\.png$/i.test(file) ? 'image/png' : 'image/jpeg'};base64,${fs.readFileSync(file).toString('base64')}`;
function refs() {
  const f = opt('--참고'); if (!f) return 'null';
  const list = JSON.parse(fs.readFileSync(f, 'utf8'));
  const base = path.dirname(f);
  return JSON.stringify(Object.fromEntries(Object.entries(list).map(([k, arr]) => [k, arr.map(r => ({ name: r.name, took: r.took, img: dataUri(path.resolve(base, r.file)) }))])));
}

const snap = trim(loadSnapshot());
const json = JSON.stringify(snap).replace(/</g, '\\u003c');
const nowImg = opt('--지금') ? dataUri(opt('--지금')) : '';
let html = fs.readFileSync(path.join(HERE, '원고.html'), 'utf8');
html = html.replace('/*글꼴*/', () => fonts())
  .replace('/*자료*/', () => json)
  .replace("'/*지금그림*/'", () => JSON.stringify(nowImg))
  .replace('/*참고*/', () => refs().replace(/</g, '\\u003c'));
const out = opt('--출력') || path.join(HERE, '시안.html');
fs.writeFileSync(out, html);
const kinds = snap.workflows.reduce((m, w) => (m[w.sp.kind] = (m[w.sp.kind] || 0) + 1, m), {});
console.log(`${out}\n  ${(html.length / 1024).toFixed(0)} KB · 예약 ${snap.workflows.length}개 · 주기 ${JSON.stringify(kinds)}`);
