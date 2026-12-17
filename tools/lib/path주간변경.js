'use strict';
/**
 * PATH 자료(experiences/path-app/study-data.mjs)가 지난 7일 동안 무엇을 바꿨는지 git 기록으로 센다
 * (장 261214-MARKETING-path-mn-search-pages의 「이번 주 바뀐 유학 정보」 쪽, tools/build-path-mn-pages.js가 부른다).
 *
 * - 기준 커밋: 기준 날짜(짓는 날의 7일 전) 한국 시간 23:59:59까지 자료 파일 둘(study-data.mjs, study-shape.mjs)을 마지막으로 고친
 *   첫 부모 줄기의 커밋 하나. 지은 쪽에 그 커밋과 날을 남겨 --check가 같은 판으로 다시 짓는다.
 * - 판 줄: 기준 커밋 → 그 뒤 짓는 날 23:59:59까지 자료 파일을 고친 커밋들 → 작업 트리. 판마다 고친 날(한국 날짜)을 붙여
 *   과정마다 값이 마지막으로 바뀐 날을 「고친 날」로 쓴다. 작업 트리의 고친 날은 짓는 날이다.
 * - 옛 판은 `git show <커밋>:<경로>`로 두 파일을 임시 폴더에 나란히 풀어 모듈로 읽는다. 자료 파일이 그 둘 밖의 것을 부르면
 *   견줄 수 없는 판으로 보고 멈춘다(던진다). 기록을 못 읽어도 던진다. 부르는 쪽은 아무것도 쓰지 않고 0이 아닌 코드로 끝낸다.
 * - 견주는 칸은 구조화된 값뿐이다. 확인일(checkedAt)과 환율 날짜(rateDate)만 바뀐 것은 바뀐 값으로 치지 않는다.
 *   자유 글(requiresNote · costsNote · applyNote)은 바뀌었는지만 본다(글은 옮기지 않는다).
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const DATA_FILES = Object.freeze(['study-data.mjs', 'study-shape.mjs']);
const WINDOW_DAYS = 7;
/** 견주는 구조화된 칸(쪽에 보이는 차례) */
const FIELDS = Object.freeze(['tuition', 'dorm', 'living', 'oneTimeCosts', 'semestersPerYear', 'topik', 'education', 'gradePct', 'visa', 'applyOpens', 'applyRounds', 'accreditation']);
const NOTES = Object.freeze(['requiresNote', 'costsNote', 'applyNote']);
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const isDay = (v) => {
  if (typeof v !== 'string' || !DAY_RE.test(v)) return false;
  const ms = Date.parse(v + 'T00:00:00Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === v;
};
/** 한국 날짜(YYYY-MM-DD) */
const kstDay = (ms) => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
function addDays(day, n) {
  if (!isDay(day)) throw new Error(`날짜 꼴이 아닙니다: ${day}`);
  return new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
}
/** 그 한국 날짜의 마지막 순간(git --before에 준다) */
const endOfKstDay = (day) => `${day}T23:59:59+09:00`;

function git(root, args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
}

function dataPaths(dataRel) {
  return DATA_FILES.map((f) => `${dataRel.replace(/\\/g, '/').replace(/\/$/, '')}/${f}`);
}

/** 기준 날짜까지 자료 파일을 마지막으로 고친 첫 부모 줄기의 커밋. 없거나 못 읽으면 던진다 */
function baseCommit({ root, dataRel, baseDate, head = 'HEAD' }) {
  let out;
  try {
    out = git(root, ['rev-list', '-1', '--first-parent', `--before=${endOfKstDay(baseDate)}`, head, '--', ...dataPaths(dataRel)]).trim();
  } catch (e) {
    throw new Error(`7일 전 판을 git에서 찾지 못했습니다(${baseDate}): ${String(e.stderr || e.message).trim().split('\n')[0]}`);
  }
  if (!/^[0-9a-f]{40}$/.test(out)) throw new Error(`7일 전 판을 git에서 찾지 못했습니다(${baseDate}): 그날까지 자료 파일을 고친 커밋이 없습니다.`);
  // 기준은 커밋 시각으로 고른다. 옛 시각을 지닌 커밋이 줄기에 늦게 올라와 기준이 되면, 그 앞의 이번 주 변경이 견줌에서 빠진다.
  // 기준의 조상 가운데 기준 날 뒤 시각인 자료 커밋이 있으면 그런 경우라 멈춘다(--since는 시각이 섞인 줄기에서 일찍 멈출 수 있어 쓰지 않는다)
  const cutoff = Date.parse(endOfKstDay(baseDate));
  const late = git(root, ['log', '--first-parent', '--format=%H %cI', out, '--', ...dataPaths(dataRel)]).split('\n').filter(Boolean)
    .filter((line) => Date.parse(line.split(' ')[1]) > cutoff);
  if (late.length) throw new Error(`자료 파일 기록의 커밋 시각이 차례대로가 아닙니다: 기준 ${out.slice(0, 10)}(${baseDate}) 앞에 그 뒤 시각의 커밋 ${late[0].slice(0, 10)}이 있습니다. 이번 주 변경을 믿을 수 없어 짓지 않습니다.`);
  return out;
}

/** 기준 커밋 뒤, 짓는 날 끝까지 자료 파일을 고친 첫 부모 줄기의 커밋들(오래된 차례). [{ commit, day }] */
function laterCommits({ root, dataRel, base, until, head = 'HEAD' }) {
  let out;
  try {
    out = git(root, ['log', '--first-parent', '--reverse', '--format=%H %cI', `--before=${endOfKstDay(until)}`, `${base}..${head}`, '--', ...dataPaths(dataRel)]);
  } catch (e) {
    throw new Error(`자료 파일의 git 기록을 읽지 못했습니다: ${String(e.stderr || e.message).trim().split('\n')[0]}`);
  }
  return out.split('\n').filter(Boolean).map((line) => {
    const [commit, at] = line.split(' ');
    const ms = Date.parse(at);
    if (!/^[0-9a-f]{40}$/.test(commit) || !Number.isFinite(ms)) throw new Error(`git 기록 줄을 읽지 못했습니다: ${line}`);
    return { commit, day: kstDay(ms) };
  });
}

/** 자료 파일이 부르는 모듈 이름들(정적 import · export from · 동적 import) */
function importsOf(text) {
  const names = [];
  const re = /(?:^|[;\n])\s*(?:import|export)\s[^;'"`]*?from\s*(['"])([^'"]+)\1|(?:^|[;\n])\s*import\s*(['"])([^'"]+)\3|\bimport\s*\(\s*(['"`])([^'"`]+)\5\s*\)/g;
  let m;
  while ((m = re.exec(text))) names.push(m[2] || m[4] || m[6]);
  return names;
}

/** 한 커밋의 자료 두 파일을 임시 폴더에 풀어 모듈로 읽는다 */
async function loadCommit({ root, dataRel, commit, tmp }) {
  const dir = fs.mkdtempSync(path.join(tmp, 'v-'));
  const [dataPath, shapePath] = dataPaths(dataRel);
  let data, shape;
  try {
    data = git(root, ['show', `${commit}:${dataPath}`]);
    shape = git(root, ['show', `${commit}:${shapePath}`]);
  } catch (e) {
    throw new Error(`${commit.slice(0, 10)}의 자료 파일을 git에서 읽지 못했습니다: ${String(e.stderr || e.message).trim().split('\n')[0]}`);
  }
  const bad = [...importsOf(data).filter((n) => n !== './study-shape.mjs'), ...importsOf(shape)];
  if (bad.length) throw new Error(`${commit.slice(0, 10)}의 자료 파일이 두 파일 밖의 것을 불러 견줄 수 없습니다: ${bad.join(', ')}`);
  fs.writeFileSync(path.join(dir, 'study-data.mjs'), data);
  fs.writeFileSync(path.join(dir, 'study-shape.mjs'), shape);
  return import(pathToFileURL(path.join(dir, 'study-data.mjs')).href);
}

const sortKind = (list) => [...list].sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0));
const nullish = (v) => (v === undefined ? null : v);

/** 자료 모듈에서 견줄 값만 뽑는다(실제 과정만) */
function snapshot(mod) {
  const programs = {};
  for (const p of mod.PROGRAMS || []) {
    if (!p || p.example !== false) continue;
    const q = p.requires || {};
    programs[p.id] = {
      values: {
        tuition: nullish(p.costs?.tuition), dorm: nullish(p.costs?.dorm), living: nullish(p.costs?.living),
        oneTimeCosts: sortKind((p.oneTimeCosts || []).map((x) => ({ kind: x.kind, won: x.won }))),
        semestersPerYear: nullish(p.semestersPerYear),
        topik: nullish(q.topik), education: nullish(q.education), gradePct: nullish(q.gradePct),
        visa: nullish(p.visa), applyOpens: nullish(p.applyOpens),
        applyRounds: p.applyRounds ? p.applyRounds.map((r) => [...r]) : null,
        accreditation: p.accreditation ? { status: p.accreditation.status, round: p.accreditation.round } : null,
      },
      notes: Object.fromEntries(NOTES.map((k) => [k, p[k] ? { ko: p[k].ko, en: p[k].en } : null])),
    };
  }
  return { programs, rate: typeof mod.MNT_RATE?.perWon === 'number' ? mod.MNT_RATE.perWon : null };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * 판 줄([{ day, snap }], 오래된 차례, 첫째가 기준)에서 기준과 마지막 판의 차이를 센다.
 * 과정마다 바뀐 칸(전과 후)과 안내 글이 바뀌었는지, 그 과정의 값이나 글이 마지막으로 바뀐 날을 돌려준다.
 */
function compareVersions(versions) {
  if (!Array.isArray(versions) || versions.length < 1) throw new Error('견줄 판이 없습니다.');
  const first = versions[0].snap, last = versions[versions.length - 1].snap;
  const programs = [];
  for (const id of Object.keys(last.programs)) {
    const a = first.programs[id], b = last.programs[id];
    if (!a) continue; // 이번 주에 새로 실린 과정은 쪽과 목록을 사람이 더할 때 함께 본다
    const fields = FIELDS.filter((k) => !same(a.values[k], b.values[k])).map((k) => ({ key: k, before: a.values[k], after: b.values[k] }));
    const notesChanged = NOTES.some((k) => !same(a.notes[k], b.notes[k]));
    if (!fields.length && !notesChanged) continue;
    let changedOn = null;
    for (let i = 1; i < versions.length; i++) {
      const x = versions[i - 1].snap.programs[id], y = versions[i].snap.programs[id];
      if (!x || !y) continue;
      const moved = fields.some((f) => !same(x.values[f.key], y.values[f.key])) || (notesChanged && NOTES.some((k) => !same(x.notes[k], y.notes[k])));
      if (moved) changedOn = versions[i].day;
    }
    programs.push({ id, fields, notesChanged, noteOnly: !fields.length, changedOn });
  }
  let rate = null;
  if (first.rate !== last.rate) {
    let changedOn = null;
    for (let i = 1; i < versions.length; i++) if (versions[i - 1].snap.rate !== versions[i].snap.rate) changedOn = versions[i].day;
    rate = { before: first.rate, after: last.rate, changedOn };
  }
  return { programs, rate };
}

/**
 * 짓는 날 기준 지난 7일의 변경. now는 작업 트리의 자료 모듈이다. base를 주면 그 커밋을 기준으로 쓴다(--check).
 * head는 판 줄의 끝 커밋이다(기본 HEAD, 시험이 옛 커밋 사이를 견줄 때 바꾼다).
 * @returns {{ base, baseDate, from, to, programs, rate }}
 */
async function weekChanges({ root, dataRel, buildDate, now, base = null, head = 'HEAD' }) {
  const baseDate = addDays(buildDate, -WINDOW_DAYS);
  const commit = base || baseCommit({ root, dataRel, baseDate, head });
  if (base) {
    try { git(root, ['cat-file', '-e', `${base}^{commit}`]); } catch { throw new Error(`쪽에 남은 기준 커밋 ${base.slice(0, 10)}을(를) git에서 읽지 못했습니다.`); }
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'path-mn-week-'));
  try {
    const versions = [{ day: baseDate, snap: snapshot(await loadCommit({ root, dataRel, commit, tmp })) }];
    for (const c of laterCommits({ root, dataRel, base: commit, until: buildDate, head })) {
      versions.push({ day: c.day, snap: snapshot(await loadCommit({ root, dataRel, commit: c.commit, tmp })) });
    }
    versions.push({ day: buildDate, snap: snapshot(now) });
    return { base: commit, baseDate, from: addDays(baseDate, 1), to: buildDate, ...compareVersions(versions) };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

module.exports = { DATA_FILES, WINDOW_DAYS, FIELDS, NOTES, isDay, kstDay, addDays, importsOf, snapshot, compareVersions, baseCommit, laterCommits, weekChanges };
