#!/usr/bin/env node
'use strict';
/**
 * 시스템 건강 계기판 — SYNK 자동화의 마감(지침 군살), 완성도(슬롭 재발·수집 연결), 속도(관문·재검수·크레딧 작업)를
 * AI 호출 없이 숫자로 재고, 7일 뒤 전후 실측으로 자동 개선의 유지/되돌리기를 판정한다(2026-12-01, v2 2026-12-02).
 *
 *   node tools/시스템건강.js [--일수 14] [--최근 20] [--기준날 YYYY-MM-DD] [--저장 <경로>] [--비교 <앞스냅샷.json>] [--json]
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');

const 뿌리기본 = path.resolve(__dirname, '..');
const { 공용작업본 } = require('./lib/공용작업본.js');
const 자기관문 = require('./lib/자기개선관문.js');
const 낡은곳 = require('./낡은곳.js');
const bridge = require('./lib/cortex-native-bridge.cjs');
const { assertNoSymlinkChain } = require('./lib/cortex-common.cjs');
const 흠장부 = require('./흠장부.js');
const 고르심 = require('./고르심장부.js');
const 관문cli = require('./관문대조.js');
const 관문계산 = require('./lib/관문대조.js');

const 바깥스킬 = /^(?:last30days|remotion-[^/]+|higgsfield-[^/]+)$/;
const 고정핵심문서 = [
  'AGENTS.md',
  'DESIGN.md',
  'docs/AI_운영원칙.md',
  'docs/AI_계정과_크레딧.md',
  'docs/문서_지도.md',
  'docs/마케팅/기획장부/제작절차.md',
  'docs/마케팅/제작양식/광고영상_슬롭점검표.md',
];
const 문서상한바이트 = Object.freeze({
  'AGENTS.md': 12 * 1024,
  'docs/AI_운영원칙.md': 38 * 1024,
});
const 비만글자문턱 = 40_000;

const 정규식글 = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
let 다듬기틀 = null;   // { 집, 이름, 집식들, 이름식 } — 집이 같으면 컴파일한 식을 다시 쓴다
let 감시모듈 = undefined;   // monitor.cjs 참조(못 읽었으면 null)

/** 집(os.homedir)이 바뀔 때만 사용자명을 다시 읽고 가리기 식을 새로 만든다. 사용자명은 한 프로세스 안에서 바뀌지 않는다. */
function 다듬기준비() {
  const 집 = os.homedir();
  if (다듬기틀 && 다듬기틀.집 === 집) return 다듬기틀;
  const 앞빗금 = 집.replace(/\\/g, '/');
  const 셸 = '/' + 앞빗금.replace(/^([A-Za-z]):/, (m, d) => d.toLowerCase());
  const 집식들 = [...new Set([집, 앞빗금, 셸, 집.replace(/\//g, '\\')])]
    .filter((p) => p.length > 3)
    .sort((a, b) => b.length - a.length)
    .map((x) => new RegExp(정규식글(x), 'gi'));
  let 이름 = '';
  try { 이름 = os.userInfo().username || ''; } catch { 이름 = ''; }
  const 이름식 = 이름.length >= 3 ? new RegExp(`(?<![\\p{L}\\p{N}])${정규식글(이름)}(?![\\p{L}\\p{N}])`, 'giu') : null;
  다듬기틀 = { 집, 이름, 집식들, 이름식 };
  return 다듬기틀;
}

function 감시읽기() {
  if (감시모듈 === undefined) {
    try { 감시모듈 = require('./hermes-synk/monitor.cjs'); } catch { 감시모듈 = null; }
  }
  return 감시모듈;
}

/** 감시 가리기 규칙으로 PC 경로, 사용자명, 이메일, 토큰을 가린다. */
function 다듬기(값, n = 200) {
  let 글 = String(값 ?? '');
  const { 집식들, 이름식 } = 다듬기준비();
  // 전역(g) 식은 replace가 시작과 끝에서 lastIndex를 0으로 돌려 다시 써도 같다
  for (const 식 of 집식들) 글 = 글.replace(식, '<집>');
  if (이름식) 글 = 글.replace(이름식, '<이름>');
  글 = 글
    .replace(/\b[A-Za-z]:[\\/]+(?:(?:Users|Documents and Settings)[\\/]+)+[^\\/:"<>|\r\n]+/gi, '<집>')
    .replace(/\/(?:[A-Za-z]\/)?(?:Users|home)\/[^/\r\n]+/gi, '<집>');
  try {
    const 감시 = 감시읽기();
    if (!감시) throw new Error('감시 모듈 없음');
    return 감시.clean(감시.maskSpans(글, 감시.collectSpans(글, [감시.privateSpans])).replace(/\s+/g, ' ').trim(), n);
  } catch {
    return 글
      .replace(/sk-ant-[A-Za-z0-9_-]+/g, '[REDACTED]')
      .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g, '<메일>')
      .replace(/\s+/g, ' ').trim().slice(0, n);
  }
}

function 서울날(지금 = new Date()) {
  const t = 지금 instanceof Date ? 지금.getTime() : Date.parse(지금);
  return new Date((Number.isFinite(t) ? t : Date.now()) + 9 * 3600e3).toISOString().slice(0, 10);
}

function 안전JSON읽기(파일) {
  try { return JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; }
}

function 기본스냅샷방() {
  return process.env.SYNK_RSI_DIR
    ? path.join(process.env.SYNK_RSI_DIR, 'snapshots')
    : path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', 'rsi', 'snapshots');
}

function 핵심문서들(저장소) {
  const 목록 = [...고정핵심문서];
  const 스킬방 = path.join(저장소, '.claude', 'skills');
  try {
    for (const d of fs.readdirSync(스킬방, { withFileTypes: true })) {
      if (!d.isDirectory() || 바깥스킬.test(d.name)) continue;
      const p = path.join(스킬방, d.name, 'SKILL.md');
      if (fs.existsSync(p)) 목록.push(`.claude/skills/${d.name}/SKILL.md`);
    }
  } catch { /* 스킬 폴더 없음 */ }
  return 목록.filter((rel) => fs.existsSync(path.join(저장소, rel)));
}

function 문서재기(저장소, rel) {
  const 원문 = fs.readFileSync(path.join(저장소, rel), 'utf8').replace(/\r\n/g, '\n');
  const 바이트 = Buffer.byteLength(원문, 'utf8');
  const 글자 = 원문.length;
  const 줄 = 원문 ? 원문.split('\n').length : 0;
  const 상한 = 문서상한바이트[rel] || null;
  const 상한비율 = 상한 ? Math.round((바이트 / 상한) * 100) : null;
  const 비만 = (상한 && 바이트 >= 상한 * 0.85) || 글자 >= 비만글자문턱;
  return { 경로: rel, 바이트, 글자, 줄, 상한, 상한비율, 비만 };
}

/** doc-diet 허용 문서 목록(제작절차.md + 일반 현장노트). */
function 다이어트대상들(저장소) {
  const 대상 = [];
  if (fs.existsSync(path.join(저장소, 'docs/마케팅/기획장부/제작절차.md'))) {
    대상.push('docs/마케팅/기획장부/제작절차.md');
  }
  const 노트방 = path.join(저장소, 'docs/현장노트');
  try {
    for (const f of fs.readdirSync(노트방, { withFileTypes: true })) {
      if (!f.isFile() || !f.name.endsWith('.md') || f.name === 'README.md') continue;
      대상.push(`docs/현장노트/${f.name}`);
    }
  } catch { /* 현장노트 없음 */ }
  return 대상.sort();
}

/**
 * 허용 문서 안에서 만료 한시 규칙, 물러난 말, 깨진 내부 경로, 중복 문단, 덮어쓰기 누적 문구를 찾는다.
 * 트리(옵션): 지침측정이 한 번 읽은 git ls-files의 { 트리집합, 트리폴더집합 }. 없으면 예전처럼 여기서 git ls-files를 읽는다.
 */
function 문구군살찾기(저장소, 기준날, 트리 = null) {
  const 만료 = [];
  const 물러남 = [];
  const 누적 = [];
  const 깨진길 = [];
  const 중복 = [];
  const 누적식 = /이 줄이 먼저다|앞 규칙을 덮|예외로 둔다/;
  const 물러남표 = 자기관문.물러난표읽기(저장소);
  let 트리집합 = null;
  let 트리폴더집합 = null;
  if (트리 && 트리.트리집합 instanceof Set) {
    트리집합 = 트리.트리집합;
    트리폴더집합 = 트리.트리폴더집합 instanceof Set ? 트리.트리폴더집합 : null;
  } else {
    const 목록 = 추적파일목록(저장소);
    if (목록) 트리집합 = new Set(목록);
  }

  for (const rel of 다이어트대상들(저장소)) {
    const 글 = fs.readFileSync(path.join(저장소, rel), 'utf8');
    const 점검 = 자기관문.문서군살점검(저장소, rel, 글, 기준날, 물러남표, 트리집합, { 트리폴더집합 });
    for (const x of 점검.만료) {
      만료.push({ 경로: rel, 줄: x.줄, 내용: 다듬기(x.내용, 120), 의무어포함: x.의무어포함 });
    }
    for (const x of 점검.물러남) {
      물러남.push({ 경로: rel, 줄: x.줄, 낱말: x.낱말, 의무어포함: x.의무어포함 });
    }
    for (const x of 점검.사라진길) {
      깨진길.push({ 경로: rel, 줄: x.줄, 길: 다듬기(x.길, 100), 의무어포함: x.의무어포함 });
    }
    if (점검.중복수 > 0) 중복.push({ 경로: rel, 중복수: 점검.중복수 });

    // 군살 점검이 나눈 결과를 다시 쓴다(같은 글을 두 번 나누지 않는다)
    const { 활성줄들 } = 점검.파싱 || 자기관문.문서구획나누기(글);
    for (const { 줄번호, 원문: 줄글 } of 활성줄들) {
      if (/^\s{0,3}#{1,6}\s/.test(줄글) || /<a\s+[^>]*id=/.test(줄글)) continue;
      const 산 = 낡은곳.산문(줄글);
      if (누적식.test(산)) 누적.push({ 경로: rel, 줄: 줄번호, 내용: 다듬기(산, 120) });
    }
  }
  const 사람차례줄 = new Set();
  for (const x of [...만료, ...물러남, ...깨진길]) {
    if (x.의무어포함) 사람차례줄.add(`${x.경로}:${x.줄}`);
  }
  return { 만료, 물러남, 누적, 깨진길, 중복, 사람차례수: 사람차례줄.size };
}

function 짧은해시(글) {
  return crypto.createHash('sha256').update(String(글 ?? ''), 'utf8').digest('hex').slice(0, 16);
}

const 은16자리해시 = (v) => typeof v === 'string' && /^[0-9a-f]{16}$/.test(v);

/** 실행은 시험용 주입이다(기본 execFileSync). */
function blob해시(파일, 저장소 = null, rel = null, { 실행 = execFileSync } = {}) {
  let raw;
  try { raw = fs.readFileSync(파일); } catch { return null; }
  if (저장소 && rel && fs.existsSync(path.join(저장소, '.git'))) {
    try {
      return 실행('git', ['hash-object', '--path', rel, '--stdin'], { cwd: 저장소, input: raw, encoding: 'utf8', windowsHide: true }).trim();
    } catch { /* LF 정규화 fallback */ }
  }
  try {
    const text = raw.toString('utf8').replace(/\r\n/g, '\n');
    const buf = Buffer.from(text, 'utf8');
    return crypto.createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
  } catch { return null; }
}

/**
 * 여러 저장소 상대 경로의 blob 해시를 git hash-object --stdin-paths 한 번으로 잰다 → { rel: 해시 }.
 * 읽을 수 없는 파일은 blob해시처럼 빼고, 경로에 줄바꿈이 있거나 .git이 없거나 출력이 입력과 한 줄씩 맞지 않으면(40자 hex 아님 포함)
 * 경로마다 blob해시(단건 git hash-object, 안 되면 LF 정규화)로 돌아간다. 실행은 시험용 주입이다(기본 execFileSync, 단건에도 같이 쓴다).
 */
function blob해시일괄(저장소, rels, { 실행 = execFileSync } = {}) {
  const 결과 = {};
  const 목록 = [...new Set((rels || []).filter((rel) => typeof rel === 'string' && rel))];
  const 하나씩 = (대상) => {
    for (const rel of 대상) {
      const h = blob해시(path.join(저장소, rel), 저장소, rel, { 실행 });
      if (h) 결과[rel] = h;
    }
    return 결과;
  };
  if (!목록.length) return 결과;
  if (!fs.existsSync(path.join(저장소, '.git')) || 목록.some((rel) => /[\r\n]/.test(rel))) return 하나씩(목록);
  const 읽힘 = 목록.filter((rel) => { try { return fs.statSync(path.join(저장소, rel)).isFile(); } catch { return false; } });
  if (!읽힘.length) return 결과;
  let 줄들 = null;
  try {
    줄들 = 실행('git', ['-c', 'core.quotePath=false', 'hash-object', '--stdin-paths'], {
      cwd: 저장소, input: `${읽힘.join('\n')}\n`, encoding: 'utf8', windowsHide: true, timeout: 60000, maxBuffer: 16 << 20,
    }).split(/\r?\n/).filter(Boolean);
  } catch { 줄들 = null; }
  if (!줄들 || 줄들.length !== 읽힘.length || !줄들.every((h) => /^[0-9a-f]{40}$/.test(h))) return 하나씩(읽힘);
  읽힘.forEach((rel, i) => { 결과[rel] = 줄들[i]; });
  return 결과;
}

function 추적파일목록(저장소) {
  const native = bridge.repoInventory(저장소, { includeUntracked: false, timeoutMs: 30_000 });
  if (native) return native.tracked;
  try {
    return execFileSync('git', ['-c', 'core.quotePath=false', 'ls-files'], {
      cwd: 저장소, encoding: 'utf8', windowsHide: true, timeout: 30_000, maxBuffer: 64 << 20,
    }).split(/\r?\n/).filter(Boolean);
  } catch { return null; }
}

function 지침측정(저장소, 기준날) {
  const 문서들 = 핵심문서들(저장소).map((p) => 문서재기(저장소, p));
  const 비만문서 = 문서들.filter((d) => d.비만);
  const git있음 = fs.existsSync(path.join(저장소, '.git'));
  let 머리커밋 = null;
  let 작업본깨끗 = null;
  if (git있음) {
    try {
      머리커밋 = execFileSync('git', ['rev-parse', '--verify', 'HEAD^{commit}'], { cwd: 저장소, encoding: 'utf8', windowsHide: true, timeout: 30000 }).trim();
    } catch { 머리커밋 = null; }
    try {
      const st = execFileSync('git', ['--no-optional-locks', 'status', '--porcelain', '--untracked-files=normal'], { cwd: 저장소, encoding: 'utf8', windowsHide: true, timeout: 30000 });
      작업본깨끗 = st.trim().length === 0;
    } catch { 작업본깨끗 = null; }
  }

  let 물러난표해시 = null;
  try {
    const 표파일 = path.join(저장소, 낡은곳.표길);
    if (fs.existsSync(표파일)) 물러난표해시 = 짧은해시(fs.readFileSync(표파일, 'utf8'));
  } catch { 물러난표해시 = null; }

  let 읽히는해시 = null;
  let 트리해시 = null;
  let 대상읽힘 = null;
  // 문구군살찾기와 낡은곳.전체점검이 같은 목록과 폴더 집합을 쓴다.
  const 파일목록 = 추적파일목록(저장소);
  let 트리 = null;
  const 허용대상들 = 다이어트대상들(저장소);
  if (파일목록) {
    try {
      트리 = { 트리집합: new Set(파일목록), 트리폴더집합: 자기관문.트리폴더집합만들기(파일목록) };
      const 지도글 = fs.existsSync(path.join(저장소, 'docs', '문서_지도.md'))
        ? fs.readFileSync(path.join(저장소, 'docs', '문서_지도.md'), 'utf8')
        : '';
      const 읽는목록 = 낡은곳.읽히는문서들(파일목록, 지도글);
      const 읽는집합 = new Set(읽는목록);
      읽히는해시 = 짧은해시(읽는목록.join('\n'));
      대상읽힘 = Object.fromEntries(허용대상들.map((p) => [p, 읽는집합.has(p)]));
      트리해시 = 짧은해시([...파일목록].sort().join('\n'));
    } catch {
      읽히는해시 = null;
      트리해시 = null;
    }
  }

  const 문서해시 = blob해시일괄(저장소, 허용대상들);

  let 낡은;
  try {
    const r = 낡은곳.전체점검(저장소, 파일목록 ? { 모두: false, 파일목록, 폴더집합: 트리.트리폴더집합 } : { 모두: false });
    const 문서별 = {};
    for (const x of r.물러남) 문서별[x.경로] = (문서별[x.경로] || 0) + 1;
    for (const x of r.사라짐) 문서별[x.경로] = (문서별[x.경로] || 0) + 1;
    const 저장소물러남수 = r.물러남.filter((x) => !String(x.경로 || '').startsWith('메모/')).length;
    const 저장소사라짐수 = r.사라짐.filter((x) => !String(x.경로 || '').startsWith('메모/')).length;
    낡은 = {
      상태: '측정됨',
      읽히는수: r.읽히는,
      물러남수: r.물러남.length,
      사라짐수: r.사라짐.length,
      저장소물러남수,
      저장소사라짐수,
      계획표수: r.계획표.length,
      물러남상위: r.물러남.slice(0, 10).map((x) => ({ 경로: x.경로, 줄: x.줄, 낱말: x.낱말, 까닭: 다듬기(x.까닭, 90) })),
      사라짐상위: r.사라짐.slice(0, 10).map((x) => ({ 경로: x.경로, 줄: x.줄, 길: 다듬기(x.길, 90) })),
      문서별,
    };
  } catch (e) {
    낡은 = { 상태: '확인불가', 이유: 다듬기(e.message, 100), 읽히는수: 0, 물러남수: 0, 사라짐수: 0, 저장소물러남수: 0, 저장소사라짐수: 0, 계획표수: 0, 물러남상위: [], 사라짐상위: [], 문서별: {} };
  }
  const 군살 = 트리 ? 문구군살찾기(저장소, 기준날, 트리) : 문구군살찾기(저장소, 기준날);
  if (git있음 && 작업본깨끗 === true && 머리커밋) {
    try {
      const 머리뒤 = execFileSync('git', ['rev-parse', '--verify', 'HEAD^{commit}'], { cwd: 저장소, encoding: 'utf8', windowsHide: true, timeout: 30000 }).trim();
      const 상태뒤 = execFileSync('git', ['--no-optional-locks', 'status', '--porcelain', '--untracked-files=normal'], { cwd: 저장소, encoding: 'utf8', windowsHide: true, timeout: 30000 });
      if (머리뒤 !== 머리커밋 || 상태뒤.trim().length > 0) 작업본깨끗 = false;
    } catch { 작업본깨끗 = false; }
  }
  return {
    머리커밋,
    작업본깨끗,
    문서들,
    비만문서,
    물러난표해시,
    읽히는해시,
    대상읽힘,
    트리해시,
    문서해시,
    낡은곳: 낡은,
    만료문구: 군살.만료,
    허용물러남: 군살.물러남,
    누적문구: 군살.누적,
    허용깨진길: 군살.깨진길,
    허용중복: 군살.중복,
    사람차례수: 군살.사람차례수,
  };
}

function 흠측정(공용, 최근, { preScanned = null } = {}) {
  const 마케팅방 = path.join(공용, 'docs', '마케팅');
  if (!fs.existsSync(마케팅방)) return { 상태: '확인불가', 이유: 'docs/마케팅 없음', 길: {} };
  try {
    const 기준 = 흠장부.기준읽기(공용);
    const 편들 = 흠장부.모으기(마케팅방, 기준, { preScanned });
    const 길결과 = {};
    let 통과율합 = 0, 통과길수 = 0, 넘김합 = 0, 막기뒤합 = 0, 넘김측정길 = 0;
    const 반복차례 = [];
    const 더이른시각 = (...후보들) => {
      let 최소글 = null, 최소ms = Infinity;
      for (const s of 후보들) {
        if (!s || typeof s !== 'string') continue;
        const ms = Date.parse(s);
        if (Number.isFinite(ms) && ms < 최소ms) { 최소ms = ms; 최소글 = s; }
      }
      return 최소글;
    };
    for (const 길 of ['컷표영상', '그래픽', 'LAB']) {
      const 그길편들 = 편들.filter((p) => p.길 === 길);
      const 센 = 흠장부.길세기(그길편들, 기준, { 최근, 길 });
      const 숫자 = 센.숫자 || {};
      const 퍼센트 = /\((\d+)%\)/.exec(String(숫자.첫판통과율 || ''));
      const 통과율 = 퍼센트 ? Number(퍼센트[1]) : null;
      if (통과율 !== null) { 통과율합 += 통과율; 통과길수++; }
      const 누적숫자 = typeof 흠장부.숫자내기 === 'function' ? 흠장부.숫자내기(그길편들, 기준) : 숫자;
      const 넘김자료있음 = 누적숫자.넘김 !== '자료 없음' && Array.isArray(누적숫자.넘김건);
      const 차례 = (센.줄 || [])
        .filter((j) => j.올릴차례 && j.상태 === '올릴 차례')
        .slice(0, 5)
        .map((j) => ({ 길, 열쇠: j.열쇠, 이름: 다듬기(j.이름, 60), 편수: j.편수 }));
      반복차례.push(...차례);
      let 넘김시각목록 = null;
      if (넘김자료있음) {
        if (typeof 흠장부.숫자내기 === 'function') {
          넘김시각목록 = [];
          for (const p of 그길편들) {
            const pr = 흠장부.숫자내기([p], 기준);
            if (!Array.isArray(pr?.넘김건) || !pr.넘김건.length) continue;
            const 편시작 = 더이른시각(p.이력첫때, ...(Array.isArray(p.사건) ? p.사건.map((e) => e?.때) : []));
            for (const x of pr.넘김건) {
              넘김시각목록.push({ 때: x.때 || null, 편시작때: 더이른시각(편시작, x.때), 막은뒤: x.막은뒤 === true });
            }
          }
        } else {
          넘김시각목록 = 누적숫자.넘김건.map((x) => ({ 때: x.때 || null, 편시작때: x.때 || null, 막은뒤: x.막은뒤 === true }));
        }
      }
      const 넘김 = 넘김자료있음 ? 넘김시각목록.length : null;
      const 막기뒤 = 넘김자료있음 ? 넘김시각목록.filter((x) => x.막은뒤 === true).length : null;
      if (넘김 !== null) {
        넘김합 += 넘김;
        막기뒤합 += 막기뒤;
        넘김측정길++;
      }
      길결과[길] = {
        편수: 센.편수,
        첫판통과율: 통과율,
        넘김,
        막기뒤넘김: 막기뒤,
        넘김시각들: 넘김시각목록,
      };
    }
    return {
      상태: '측정됨',
      평균첫판통과율: 통과길수 ? Math.round(통과율합 / 통과길수) : null,
      전체넘김: 넘김측정길 ? 넘김합 : null,
      막기뒤넘김: 넘김측정길 ? 막기뒤합 : null,
      길: 길결과,
      올릴차례: 반복차례.slice(0, 8),
    };
  } catch (e) {
    return { 상태: '확인불가', 이유: 다듬기(e.message, 100), 길: {} };
  }
}

function 고르심측정(공용) {
  const 파일 = path.join(공용, 'docs', '_ops', '고르심기록.jsonl');
  if (!fs.existsSync(파일)) return { 상태: '확인불가', 이유: '고르심기록 없음' };
  try {
    const 사건들 = 고르심.읽기(파일);
    const r = 고르심.집계(사건들);
    const 전체행들 = (r.표 || []).filter((x) => x.갈래 === '전체');
    const 묶음합 = 전체행들.reduce((s, x) => s + (x.묶음 || 0), 0);
    const 맞힘합 = 전체행들.reduce((s, x) => s + (x.맞힘 || 0), 0);
    return {
      상태: '측정됨',
      전체적중률: 묶음합 > 0 ? Math.round((맞힘합 / 묶음합) * 100) : null,
      닫힌수: r.닫힌,
      기다림수: r.기다림.length,
    };
  } catch (e) {
    return { 상태: '확인불가', 이유: 다듬기(e.message, 100) };
  }
}

const 경과일재기 = (기준ms, 때ms) => Math.round(((기준ms - 때ms) / 864e5) * 10) / 10;

/**
 * 엑스 수집의 최신 실제 기록 시각(ms). tools/수집/상태.js 엑스기록과 같은 기준으로 최근 날짜 폴더 여섯 개의 기록.jsonl에서
 * 도구가 「엑스」인 줄의 가장 늦은 때를 고른다. 그 폴더의 기록.jsonl에 엑스 줄이 없으면 같은 폴더의 비어 있지 않은 엑스.json · 엑스.md 수정 시각을 본다.
 * → { 날짜수, 최신ms(없으면 null) }
 */
function 엑스최신기록(방) {
  const 날짜들 = fs.readdirSync(방).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().reverse().slice(0, 6);
  let 최신ms = null;
  const 더하기 = (t) => { if (Number.isFinite(t) && (최신ms === null || t > 최신ms)) 최신ms = t; };
  for (const d of 날짜들) {
    let 줄들 = [];
    try {
      줄들 = fs.readFileSync(path.join(방, d, '기록.jsonl'), 'utf8').split(/\r?\n/).filter(Boolean)
        .map((l) => { try { return JSON.parse(l); } catch { return null; } })
        .filter((j) => j?.도구 === '엑스');
    } catch { 줄들 = []; }
    const 유효때들 = 줄들.map((j) => Date.parse(j?.때)).filter((t) => Number.isFinite(t));
    if (유효때들.length) {
      for (const t of 유효때들) 더하기(t);
      continue;
    }
    for (const f of ['엑스.json', '엑스.md']) {
      try {
        const st = fs.statSync(path.join(방, d, f));
        if (st.isFile() && st.size > 0) 더하기(st.mtimeMs);
      } catch { /* 그 파일 없음 */ }
    }
  }
  return { 날짜수: 날짜들.length, 최신ms };
}

/** 파일 하나의 수정 시각으로 정상 · 지연 · 파일없음을 가른다(폴더가 없으면 확인불가). */
function 산출물판정(폴더, 파일, 기준ms, 간격일) {
  if (!fs.existsSync(폴더)) return { 상태: '확인불가', 경과일: null };
  let st = null;
  try { st = fs.statSync(path.join(폴더, 파일)); } catch { st = null; }
  if (!st || !st.isFile()) return { 상태: '파일없음', 경과일: null };
  const 경과일 = 경과일재기(기준ms, st.mtimeMs);
  return { 상태: 경과일 <= 간격일 + 1.5 ? '정상' : '지연', 경과일 };
}

/** 작업 스케줄러 조회 결과({ 없음, 마지막, 결과 })를 tools/수집/상태.js와 같은 문턱으로 가른다. */
function 예약조회판정(w, 기준ms, 간격일) {
  if (!w || typeof w !== 'object') return { 상태: '확인불가', 경과일: null };
  if (w.없음) return { 상태: '기록없음', 경과일: null };
  const t = Date.parse(w.마지막 || '');
  const 경과일 = Number.isFinite(t) ? 경과일재기(기준ms, t) : null;
  if (w.결과 != null && w.결과 !== 0 && w.결과 !== 267009) return { 상태: '실패', 경과일 };
  if (경과일 === null) return { 상태: '확인불가', 경과일 };
  return { 상태: 경과일 <= 간격일 + 1.5 ? '정상' : '지연', 경과일 };
}

/** 공모 산출물 자리: 서버자동화 받기 · 설치와 같이 SYNK_GRANTS_DIR이 먼저다(GC6). */
const 지원사업자리 = (보관함) => process.env.SYNK_GRANTS_DIR || path.join(보관함, '지원사업');

/**
 * Windows 예약으로 도는 수집의 마지막 결과. 느린 PowerShell은 부르지 않고 그 예약이 남기는 로컬 산출물 · 상태 파일을 먼저 본다.
 * 산출물을 아는 예약(공모지도 · 공모자격 · 서울하루)이 확인불가로 끝났거나 그 밖의 예약이면, 윈도예약조회(이름)를 받았을 때만 그 답으로 가른다.
 */
function 윈도예약판정(일, { 보관함, 운영, 기준ms, 간격일, 윈도예약조회 = null }) {
  const 지원사업방 = 지원사업자리(보관함);
  let 판 = { 상태: '확인불가', 경과일: null };
  if (일.id === '공모지도') 판 = 산출물판정(지원사업방, '공모지도.html', 기준ms, 간격일);
  else if (일.id === '공모자격') 판 = 산출물판정(지원사업방, '자격판정.json', 기준ms, 간격일);
  else if (일.id === '서울하루' && 운영) {
    const 크레딧방 = path.join(운영, 'output', '크레딧작업');
    const 파일 = path.join(크레딧방, '서울하루재확인', '마지막확인.json');
    if (fs.existsSync(파일)) {
      // 상태가 적힌 객체일 때만 파일로 판정을 정한다. 빈 객체 · 깨진 JSON · 시각이 없는 정상 상태는 확인불가로 두어
      // 윈도예약조회로 넘기거나 확인불가를 유지한다(수정 시각만으로 정상을 내지 않는다, rsi-opt GA2).
      const v = 안전JSON읽기(파일);
      if (v && typeof v === 'object' && !Array.isArray(v) && typeof v.상태 === 'string' && v.상태.trim().length > 0) {
        const t = Date.parse(v.시각 || '');
        const 경과일 = Number.isFinite(t) ? 경과일재기(기준ms, t) : null;
        if (['실패', '키없음', '한도쉼'].includes(v.상태)) 판 = { 상태: '실패', 경과일 };
        else if (경과일 !== null) 판 = { 상태: 경과일 <= 간격일 + 1.5 ? '정상' : '지연', 경과일 };
      }
    } else if (fs.existsSync(크레딧방)) {
      판 = { 상태: '기록없음', 경과일: null };
    }
  }
  if (판.상태 === '확인불가' && typeof 윈도예약조회 === 'function') {
    try { 판 = 예약조회판정(윈도예약조회(일.마지막.윈도예약), 기준ms, 간격일); } catch { 판 = { 상태: '확인불가', 경과일: null }; }
  }
  return 판;
}

function 수집측정(저장소, 공용, 보관함, 기준ms, { 운영 = null, 윈도예약조회 = null } = {}) {
  const 목록파일 = path.join(저장소, 'tools', '수집', '목록.json');
  const 설정 = 안전JSON읽기(목록파일);
  if (!설정 || !Array.isArray(설정.수집)) return { 상태: '확인불가', 이유: '수집 목록 없음', 항목: [] };

  let 기록 = [];
  const 기록파일 = path.join(공용, '.tmp', '수집', '기록.jsonl');
  if (fs.existsSync(기록파일)) {
    try {
      기록 = fs.readFileSync(기록파일, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    } catch { 기록 = []; }
  }

  // 공모 보고서는 한 번만 읽어 보고서 꼴의 일들이 함께 쓴다(못 읽으면 그 일들은 확인불가)
  let 보고서캐시 = null;
  const 보고서들 = (지원사업방) => {
    if (!보고서캐시) {
      try { 보고서캐시 = { 목록: require('./lib/grok-contests.cjs').보고서읽기(지원사업방) }; } catch (e) { 보고서캐시 = { 오류: e }; }
    }
    if (보고서캐시.오류) throw 보고서캐시.오류;
    return 보고서캐시.목록;
  };

  const 항목 = [];
  let 문제수 = 0;
  for (const 일 of 설정.수집) {
    if (일.켜짐 === false) continue;
    const 읽는곳있음 = typeof 일.읽는곳 === 'string' && 일.읽는곳.trim().length > 0;
    const 간격일 = Number(일.주기?.간격일) || 1;
    let 상태 = '확인불가';
    let 경과일 = null;

    if (일.마지막?.수집기록) {
      const r = 기록.filter((x) => x.id === 일.마지막.수집기록).pop();
      if (r && r.시작) {
        경과일 = Math.round(((기준ms - Date.parse(r.시작)) / 864e5) * 10) / 10;
        if (r.결과 !== '받음') 상태 = '실패';
        else 상태 = 경과일 <= 간격일 + 1.5 ? '정상' : '지연';
      } else if (fs.existsSync(기록파일) && fs.existsSync(보관함)) {
        상태 = '기록없음';
      }
    } else if (일.마지막?.최근파일) {
      const 방 = path.join(공용, 일.마지막.최근파일.폴더);
      if (fs.existsSync(방)) {
        try {
          const re = new RegExp(일.마지막.최근파일.꼴);
          const f = fs.readdirSync(방).filter((x) => re.test(x)).sort().pop();
          if (f) {
            const st = fs.statSync(path.join(방, f));
            경과일 = Math.round(((기준ms - st.mtimeMs) / 864e5) * 10) / 10;
            상태 = 경과일 <= 간격일 + 1.5 ? '정상' : '지연';
          } else 상태 = '파일없음';
        } catch { 상태 = '확인불가'; }
      }
    } else if (일.마지막?.엑스기록) {
      // GC25: 날짜 폴더 이름만 보면 다른 수요 수집이 만든 당일 폴더로 엑스가 멈춘 것을 놓친다. 실제 엑스 기록 시각으로 가른다.
      const 방 = path.join(공용, '.tmp', '수요스캔');
      if (fs.existsSync(방)) {
        try {
          const { 날짜수, 최신ms } = 엑스최신기록(방);
          if (최신ms !== null) {
            경과일 = 경과일재기(기준ms, 최신ms);
            상태 = 경과일 <= 4 ? '정상' : '지연';
          } else 상태 = 날짜수 ? '기록없음' : '파일없음';
        } catch { 상태 = '확인불가'; }
      }
    } else if (일.마지막?.보고서) {
      // GC26: 공모 보고서의 finder별 가장 늦게 받은 때(importedAt)
      const 지원사업방 = path.join(보관함, '지원사업');
      if (fs.existsSync(지원사업방)) {
        try {
          const 받은때들 = 보고서들(지원사업방)
            .filter((r) => (r?.finder || 'grok') === 일.마지막.보고서)
            .map((r) => Date.parse(r?.importedAt || ''))
            .filter((t) => Number.isFinite(t));
          if (받은때들.length) {
            경과일 = 경과일재기(기준ms, Math.max(...받은때들));
            상태 = 경과일 <= 간격일 + 1.5 ? '정상' : '지연';
          } else 상태 = '기록없음';
        } catch { 상태 = '확인불가'; }
      }
    } else if (일.마지막?.윈도예약) {
      // GC26: 예약이 남기는 산출물 · 상태 파일(필요하면 주입한 예약 조회)
      ({ 상태, 경과일 } = 윈도예약판정(일, { 보관함, 운영, 기준ms, 간격일, 윈도예약조회 }));
    } else if (일.마지막?.보는곳 && (일.id === '공모지도' || 일.id === '공모자격')) {
      // GB8: 자동화 노드로 옮긴 공모 지도 · 자격 확인도 PC로 받아 둔 산출물(공모지도.html · 자격판정.json)이 없거나 낡으면 문제로 센다.
      ({ 상태, 경과일 } = 산출물판정(지원사업자리(보관함), 일.id === '공모지도' ? '공모지도.html' : '자격판정.json', 기준ms, 간격일));
    }

    if (!읽는곳있음 || ['실패', '지연', '기록없음', '파일없음'].includes(상태)) 문제수++;
    항목.push({ id: 다듬기(일.id, 60), 이름: 다듬기(일.이름, 80), 상태, 경과일, 읽는곳있음 });
  }
  return { 상태: '측정됨', 켜진수: 항목.length, 문제수, 항목 };
}

function 최근검수묶음(검수방, 컷) {
  const 결과 = bridge.reviewBundles({ root: 검수방, cutoffMs: 컷 });
  if (결과) return 결과.names;

  assertNoSymlinkChain(path.parse(검수방).root, 검수방);
  const 이름들 = [];
  for (const d of fs.readdirSync(검수방, { withFileTypes: true })) {
    if (d.isSymbolicLink()) throw Error('CORTEX_REVIEW_BUNDLES_UNSAFE_PATH');
    if (!d.isDirectory()) continue;
    const mf = path.join(검수방, d.name, '묶음.json');
    // 링크를 따라가지 않고 파일 여부와 수정 시각을 한 번에 읽는다.
    let st;
    try { st = fs.lstatSync(mf, { throwIfNoEntry: false }); } catch { continue; }
    if (st?.isSymbolicLink()) throw Error('CORTEX_REVIEW_BUNDLES_UNSAFE_PATH');
    if (st?.isFile() && st.mtimeMs >= 컷) 이름들.push(d.name);
  }
  return 이름들.sort();
}

function 속도측정(공용, 운영, 일수, 기준ms, { preScanned = null } = {}) {
  let 관문결과 = { 상태: '확인불가', 못넘음3배이상: 0, 자리상위: [] };
  const 성과파일 = path.join(공용, 'docs', '_ops', '게시성과.jsonl');
  if (fs.existsSync(성과파일)) {
    try {
      const { judgments, index } = 관문cli.판정목록(공용, { preScanned });
      // GC27: --기준날로 지난 날을 잴 때 그 뒤에 나간 게시물이 섞이지 않게 기준 시각까지의 판정만, 기준 시각으로 자른다
      const 기준전판정 = (Array.isArray(judgments) ? judgments : []).filter((j) => Date.parse(j?.publishedAt) <= 기준ms);
      const rows = 관문계산.표({ judgments: 기준전판정, index, 날: 일수, now: 기준ms });
      const 놓친 = rows.filter((r) => r.결과 === '못 넘음' && typeof r.배수 === 'number' && r.배수 >= 3);
      const 자리별 = {};
      for (const r of 놓친) for (const z of (r.자리 || [])) 자리별[z] = (자리별[z] || 0) + 1;
      관문결과 = {
        상태: '측정됨',
        전체편수: rows.length,
        못넘음3배이상: 놓친.length,
        자리상위: Object.entries(자리별).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([자리, 수]) => ({ 자리, 수 })),
      };
    } catch (e) {
      관문결과 = { 상태: '확인불가', 이유: 다듬기(e.message, 100), 못넘음3배이상: 0, 자리상위: [] };
    }
  }

  let 검수반복 = { 상태: '확인불가', 사슬2회이상: 0, 목록: [] };
  const 검수방 = path.join(공용, '.tmp', '검수');
  const 장부 = path.join(공용, '.tmp', '깨보기', '장부.jsonl'); // 새 검수(tools/검수.mjs)는 닫힐 때마다 모델을 몇 번 불렀는지 한 줄 남긴다
  const 옛방 = fs.existsSync(검수방), 새장부 = fs.existsSync(장부);
  if (옛방 || 새장부) {
    try {
      const 묶음맵 = new Map(), 보일이름 = new Map(); // 새 검수의 이름은 소문자로만 적으니 대소문자를 가리지 않고 센다
      const 더하기 = (이름, n) => { const k = 이름.toLowerCase(); if (!보일이름.has(k)) 보일이름.set(k, 이름); 묶음맵.set(보일이름.get(k), (묶음맵.get(보일이름.get(k)) || 0) + n); };
      const 컷 = 기준ms - 일수 * 864e5;
      for (const 이름 of 옛방 ? 최근검수묶음(검수방, 컷) : []) {
        const 뿌리이름 = 이름.replace(/-r\d+$/i, '').replace(/-끝판$/, '');
        더하기(뿌리이름, 1);
      }
      for (const 줄 of 새장부 ? fs.readFileSync(장부, 'utf8').split('\n').filter(Boolean) : []) {
        let x; try { x = JSON.parse(줄); } catch { continue; } // 쓰다 끊긴 줄 하나 때문에 나머지를 놓치지 않는다
        if (x?.닫힘 && Date.parse(x.때) >= 컷) 더하기(x.이름, x.회차);
      }
      const 반복 = [...묶음맵.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]);
      검수반복 = {
        상태: '측정됨',
        사슬2회이상: 반복.length,
        목록: 반복.slice(0, 6).map(([이름, 회차]) => ({ 이름: 다듬기(이름, 60), 회차 })),
      };
    } catch { /* 확인불가 */ }
  }

  let 크레딧작업 = { 상태: '확인불가', 실패목록: [] };
  const 크레딧방 = path.join(운영, 'output', '크레딧작업');
  if (fs.existsSync(크레딧방)) {
    try {
      const 실패 = [];
      for (const d of fs.readdirSync(크레딧방, { withFileTypes: true })) {
        if (!d.isDirectory()) continue;
        const lf = path.join(크레딧방, d.name, '마지막확인.json');
        const v = 안전JSON읽기(lf);
        if (!v) continue;
        if (['실패', '키없음', '한도쉼'].includes(v.상태)) {
          실패.push({ 작업: d.name, 상태: v.상태, 이유: 다듬기(v.이유 || '', 80) });
        }
      }
      크레딧작업 = { 상태: '측정됨', 실패수: 실패.length, 실패목록: 실패 };
    } catch { /* 확인불가 */ }
  }

  return { 관문대조: 관문결과, 검수반복, 크레딧작업 };
}

function 후보만들기(지침, 완성도, 수집, 속도) {
  const 자동고침 = [];
  const 파일점수 = new Map();
  const 더하기 = (경로, 항목) => {
    if (항목.의무어포함) return; // B-4: 의무·상시어 포함 혼합 줄은 무인 자동 고침 후보 및 점수에서 제외
    if (!파일점수.has(경로)) 파일점수.set(경로, { 경로, 점수: 0, 만료줄: [], 낡은줄: [], 깨진길: [], 중복수: 0 });
    const g = 파일점수.get(경로);
    if (항목.종류 === '만료') { g.점수 += 3; g.만료줄.push(항목); }
    else if (항목.종류 === '깨진길') { g.점수 += 2; g.깨진길.push(항목); }
    else if (항목.종류 === '중복') { g.점수 += 2 * (항목.중복수 || 1); g.중복수 += 항목.중복수 || 0; }
    else { g.점수 += 2; g.낡은줄.push(항목); }
  };

  for (const x of 지침.만료문구 || []) 더하기(x.경로, { 종류: '만료', ...x });
  for (const x of 지침.허용깨진길 || []) 더하기(x.경로, { 종류: '깨진길', ...x });
  for (const x of 지침.허용물러남 || []) 더하기(x.경로, { 종류: '낡은곳', ...x });
  for (const x of 지침.허용중복 || []) 더하기(x.경로, { 종류: '중복', ...x });

  for (const g of [...파일점수.values()].sort((a, b) => b.점수 - a.점수).slice(0, 5)) {
    자동고침.push(g);
  }

  const 재설계 = [];
  for (const b of 지침.비만문서) {
    if (!파일점수.has(b.경로)) {
      재설계.push({ 영역: '지침', 제목: `${b.경로} 분할 및 압축`, 근거: `${b.글자.toLocaleString('en-US')}자(${b.상한비율 ? `상한 ${b.상한비율}%` : '4만 자 초과'})` });
    }
  }
  if (속도.관문대조.못넘음3배이상 >= 2) {
    const 자리글 = 속도.관문대조.자리상위.map((x) => `${x.자리}(${x.수})`).join(', ');
    재설계.push({ 영역: '관문', 제목: '성과가 큰 편을 막는 관문 완화 검토', 근거: `최근 14일 관문 못 넘음 중 3배 이상 ${속도.관문대조.못넘음3배이상}편 (${자리글})` });
  }
  if ((완성도.올릴차례 || []).length > 0) {
    const 톱 = 완성도.올릴차례[0];
    재설계.push({ 영역: '완성도', 제목: `${톱.길} 「${톱.이름}」 기계 검사 추가`, 근거: `최근 20편 중 ${톱.편수}편에서 반복 발생` });
  }
  if (수집.문제수 > 0) {
    const 첫 = 수집.항목.find((x) => !x.읽는곳있음 || ['실패', '지연', '기록없음', '파일없음'].includes(x.상태));
    if (첫) 재설계.push({ 영역: '수집', 제목: `수집 「${첫.이름}」 연결 및 복구`, 근거: `상태 ${첫.상태}${첫.읽는곳있음 ? '' : ', 읽는곳 비어 있음'}` });
  }
  if (속도.검수반복.사슬2회이상 >= 2) {
    재설계.push({ 영역: '속도', 제목: '반복 재검수 사슬 원인 점검', 근거: `최근 14일 2회차 이상 반복 검수 ${속도.검수반복.사슬2회이상}건` });
  }
  return { 자동고침, 재설계: 재설계.slice(0, 3) };
}

/** 현재 저장소·공용 작업본·운영 사본의 시스템 건강 스냅샷(v2)을 잰다. */
function 재기(옵션 = {}) {
  const 저장소 = path.resolve(옵션.저장소 || 뿌리기본);
  let 공용 = 옵션.공용 ? path.resolve(옵션.공용) : null;
  if (!공용) { try { 공용 = 공용작업본(저장소); } catch { 공용 = 저장소; } }
  let 운영 = 옵션.운영 ? path.resolve(옵션.운영) : null;
  if (!운영) {
    try { 운영 = require('./운영사본.js').찾기(저장소).운영사본 || 저장소; } catch { 운영 = 저장소; }
  }
  const 보관함 = path.resolve(옵션.보관함 || path.join(os.homedir(), 'Documents', 'SYNK-보관함'));
  const 일수 = Math.max(1, Number(옵션.일수) || 14);
  const 최근 = Math.max(1, Number(옵션.최근) || 20);
  const 기준시각 = 옵션.기준시각 ? new Date(옵션.기준시각) : (옵션.기준날 ? new Date(`${옵션.기준날}T12:00:00+09:00`) : new Date());
  const 기준날 = 옵션.기준날 || 서울날(기준시각);
  const 기준ms = 기준시각.getTime();

  const 지침 = 지침측정(저장소, 기준날);
  const 마케팅방 = path.join(공용, 'docs', '마케팅');
  const 스캔 = fs.existsSync(마케팅방) ? bridge.marketingScan({ root: 마케팅방, mode: 'both' }) : null;
  const 완성도 = 흠측정(공용, 최근, { preScanned: 스캔?.defectLedgerFolders });
  const 고르심결과 = 고르심측정(공용);
  const 수집 = 수집측정(저장소, 공용, 보관함, 기준ms, {
    운영,
    윈도예약조회: typeof 옵션.윈도예약조회 === 'function' ? 옵션.윈도예약조회 : null,
  });
  const 속도 = 속도측정(공용, 운영, 일수, 기준ms, { preScanned: 스캔?.postPerfFolders });
  const 후보 = 후보만들기(지침, 완성도, 수집, 속도);

  return {
    version: 2,
    기준날,
    시각: 기준시각.toISOString(),
    일수,
    지침,
    완성도,
    고르심: 고르심결과,
    수집,
    속도,
    후보,
  };
}

/**
 * 반영 전후(7~9일 창) 스냅샷을 비교한다(설계 관문 v2).
 * - 자동 되돌리기는 제작절차.md 수정 뒤 실제 영상 넘김 귀속(+2건 이상)만 사용한다.
 * - 현장노트 변경과 외부 변화로 인한 지표 증감은 전역 경고 및 정적·교차 검수 한계로 관리한다.
 */
function 비교하기(앞, 뒤, 고친기록 = {}) {
  const 보류 = (까닭, 전역경고 = false, 경고이유 = [], 변화 = {}) => ({ 판정: '관찰중', 까닭, 전역경고, 경고이유, 변화 });
  if (!앞 || !뒤 || 앞.version !== 2 || 뒤.version !== 2) {
    return 보류('스냅샷 판 번호가 다르거나 부족해 비교를 보류한다');
  }
  const 커밋꼴 = /^[0-9a-f]{40}$/i;
  if (앞.지침?.작업본깨끗 !== true || 뒤.지침?.작업본깨끗 !== true) {
    return 보류('측정 저장소 작업본의 깨끗함이 확인되지 않아 판정을 보류한다');
  }
  if (!커밋꼴.test(앞.지침?.머리커밋 || '') || !커밋꼴.test(뒤.지침?.머리커밋 || '')) {
    return 보류('측정 저장소 기준 커밋 SHA가 확인되지 않아 판정을 보류한다');
  }
  if (고친기록.커밋이조상아님 === true || (고친기록.커밋 && 고친기록.커밋이조상됨 !== true)) {
    return 보류('측정 저장소가 아직 반영 커밋 이전 판이다');
  }

  const 경로들 = Array.isArray(고친기록.경로들) ? 고친기록.경로들 : [];
  const 변화 = {};
  const 앞낡은 = 앞.지침?.낡은곳;
  const 뒤낡은 = 뒤.지침?.낡은곳;
  const 표바뀜 = 은16자리해시(앞.지침?.물러난표해시) && 은16자리해시(뒤.지침?.물러난표해시) && 앞.지침.물러난표해시 !== 뒤.지침.물러난표해시;
  const 범위바뀜 = 은16자리해시(앞.지침?.읽히는해시) && 은16자리해시(뒤.지침?.읽히는해시) && 앞.지침.읽히는해시 !== 뒤.지침.읽히는해시;
  const 읽기같음 = 앞낡은?.상태 === '측정됨' && 뒤낡은?.상태 === '측정됨'
    && 은16자리해시(앞.지침?.읽히는해시) && 앞.지침.읽히는해시 === 뒤.지침?.읽히는해시;

  let 전역경고 = false;
  const 경고이유 = [];
  if (앞.완성도?.평균첫판통과율 != null && 뒤.완성도?.평균첫판통과율 != null) {
    const 차 = 뒤.완성도.평균첫판통과율 - 앞.완성도.평균첫판통과율;
    변화.평균통과율차 = 차;
    if (차 <= -15) { 전역경고 = true; 경고이유.push(`평균 첫 판 통과율 ${차}%p 하락`); }
  }
  if (읽기같음 && !표바뀜
    && typeof 앞낡은.저장소물러남수 === 'number' && typeof 뒤낡은.저장소물러남수 === 'number'
    && typeof 앞낡은.저장소사라짐수 === 'number' && typeof 뒤낡은.저장소사라짐수 === 'number') {
    const 전체차 = (뒤낡은.저장소물러남수 + 뒤낡은.저장소사라짐수) - (앞낡은.저장소물러남수 + 앞낡은.저장소사라짐수);
    변화.전체낡은곳차 = 전체차;
    if (전체차 >= 5) { 전역경고 = true; 경고이유.push(`저장소 전체 낡은 곳 +${전체차}건`); }
  }

  // 측정 저장소가 아직 반영 전 판이면 보류(단 커밋 조상이 이미 증명된 경우 후속 원복은 외부 변경으로 본다 — GC5)
  let 바뀐문서 = [];
  if (경로들.length > 0 && 고친기록.후blob && 뒤.지침?.문서해시) {
    if (고친기록.커밋이조상됨 !== true) {
      const 미반영문서 = 경로들.filter((p) => (
        고친기록.바탕blob?.[p]
          && 뒤.지침.문서해시[p]
          && 뒤.지침.문서해시[p] === 고친기록.바탕blob[p]
          && 고친기록.바탕blob[p] !== 고친기록.후blob[p]
      ));
      if (미반영문서.length > 0) {
        return 보류(`측정 저장소가 아직 반영 커밋을 받지 않았다(${미반영문서.join(', ')})`, 전역경고, 경고이유, 변화);
      }
    }
    바뀐문서 = 경로들.filter((p) => 고친기록.후blob[p] && 뒤.지침.문서해시[p] !== 고친기록.후blob[p]);
    if (바뀐문서.length > 0) {
      변화.뒤에바뀐문서 = 바뀐문서;
    }
  }

  // 고친 문서 해시가 후blob 그대로인데 외부 변화로 낡은곳/깨진길이 늘면 전역 경고로만 알린다(B-1/GC24).
  const 안바뀐경로 = 경로들.filter((p) => !바뀐문서.includes(p));
  if (Array.isArray(앞.지침?.허용깨진길) && Array.isArray(뒤.지침?.허용깨진길) && 안바뀐경로.length > 0) {
    const 건수 = (목록, p) => 목록.filter((x) => x.경로 === p).length;
    const 깨짐증가 = 안바뀐경로.filter((p) => 건수(뒤.지침.허용깨진길, p) > 건수(앞.지침.허용깨진길, p));
    if (깨짐증가.length > 0) {
      전역경고 = true;
      경고이유.push(`외부 변경 등으로 허용 문서의 깨진 길 증가(${깨짐증가.join(', ')})`);
    }
  }
  if (!범위바뀜 && 앞낡은?.상태 === '측정됨' && 뒤낡은?.상태 === '측정됨' && 안바뀐경로.length > 0) {
    const 낡음증가 = 안바뀐경로.filter((p) => (뒤낡은.문서별?.[p] || 0) > (앞낡은.문서별?.[p] || 0));
    if (낡음증가.length > 0) {
      전역경고 = true;
      경고이유.push(`외부 표·문서 변화로 낡은 곳 증가(${낡음증가.join(', ')})`);
    }
  }

  if (바뀐문서.length > 0) {
    const 제작절차포함 = 경로들.includes('docs/마케팅/기획장부/제작절차.md');
    const 제작절차외부변경 = 바뀐문서.includes('docs/마케팅/기획장부/제작절차.md');
    if (!제작절차포함 || 제작절차외부변경) {
      return { 판정: '유지', 까닭: `자동 수정 뒤 다른 커밋으로 이미 변경됨(${바뀐문서.join(', ')})`, 전역경고, 경고이유, 변화 };
    }
  }

  if (경로들.includes('docs/마케팅/기획장부/제작절차.md')) {
    if (앞.완성도?.상태 !== '측정됨' || 뒤.완성도?.상태 !== '측정됨') {
      return 보류('제작절차 수정 뒤 영상 완성도 지표가 아직 측정되지 않았다', 전역경고, 경고이유, 변화);
    }
    const x앞 = 앞.완성도?.길?.컷표영상;
    const x뒤 = 뒤.완성도?.길?.컷표영상;
    if (!x앞 || x앞.넘김 == null || !x뒤 || x뒤.넘김 == null) {
      return 보류('제작절차 수정 뒤 컷표영상 넘김 자료가 부족하다', 전역경고, 경고이유, 변화);
    }
    const 반영ms = Date.parse(고친기록.반영시각 || 고친기록.끝 || 고친기록.시작 || '');
    const 시각목록 = x뒤.넘김시각들;
    if (!Number.isFinite(반영ms) || !Array.isArray(시각목록)) {
      return 보류('제작절차 수정 뒤 반영 시각 또는 건별 넘김 시각 자료가 부족하다', 전역경고, 경고이유, 변화);
    }
    const 넘김차 = x뒤.넘김 - x앞.넘김;
    const 막기차 = (x뒤.막기뒤넘김 ?? 0) - (x앞.막기뒤넘김 ?? 0);
    변화.영상넘김차 = 넘김차;
    변화.막기뒤넘김차 = 막기차;
    const 시각후보 = [Date.parse(뒤.시각 || ''), 뒤.기준날 ? Date.parse(`${뒤.기준날}T23:59:59.999+09:00`) : NaN].filter((n) => Number.isFinite(n));
    const 상한ms = 시각후보.length ? Math.min(...시각후보) : Infinity;
    const 이후 = 시각목록.filter((x) => {
      const 후보ms = [x?.편시작때, x?.때]
        .filter((s) => typeof s === 'string' && s)
        .map((s) => Date.parse(s))
        .filter((n) => Number.isFinite(n));
      if (!후보ms.length) return false;
      const 기준시 = Math.min(...후보ms);
      return 기준시 >= 반영ms && 기준시 <= 상한ms;
    });
    const 이후넘김 = 이후.length;
    const 이후막기 = 이후.filter((x) => x.막은뒤).length;
    변화.반영이후영상넘김 = 이후넘김;
    변화.반영이후막기뒤넘김 = 이후막기;
    if (이후넘김 >= 2 || 이후막기 >= 2) {
      return { 판정: '되돌리기필요', 까닭: `제작절차 정리 뒤 영상 넘김이 늘었다(넘김 +${넘김차}, 막기뒤 +${막기차})`, 전역경고, 경고이유, 변화 };
    }
    return { 판정: '유지', 까닭: '영상 넘김 악화 없이 안정적으로 유지됨', 전역경고, 경고이유, 변화 };
  }

  if (뒤낡은?.상태 !== '측정됨') {
    return 보류('낡은 곳 점검 상태가 확인불가라 판정을 보류한다', 전역경고, 경고이유, 변화);
  }
  return { 판정: '유지', 까닭: '현장노트는 7일 국소 지표가 없는 한계 범위로 전역 경고 점검 뒤 유지됨', 전역경고, 경고이유, 변화 };
}

function 마크다운(r) {
  const 줄 = [
    `# SYNK 시스템 건강 계기판 (${r.기준날})`,
    '',
    '## 1. 마감과 지침 군살',
    `- 비만 문서(${r.지침.비만문서.length}개): ${r.지침.비만문서.map((d) => `${d.경로}(${d.글자.toLocaleString('en-US')}자)`).join(', ') || '없음'}`,
    `- 낡은 곳(${r.지침.낡은곳.상태}): 물러남 ${r.지침.낡은곳.물러남수}건, 사라짐 ${r.지침.낡은곳.사라짐수}건, 계획표 ${r.지침.낡은곳.계획표수}건`,
    `- 기한 지난 날짜 한정 문구: ${r.지침.만료문구.length}건, 덮어쓰기 누적 문구: ${r.지침.누적문구.length}건, 사람 차례 군살(의무어 혼합): ${r.지침.사람차례수 ?? 0}건`,
    '',
    '## 2. 완성도와 슬롭 방지 및 수집 연결',
    `- 흠 장부(${r.완성도.상태}): 평균 첫 판 통과율 ${r.완성도.평균첫판통과율 ?? '확인불가'}%, 넘김 ${r.완성도.전체넘김 ?? '확인불가'}건(막기뒤 ${r.완성도.막기뒤넘김 ?? '확인불가'}건)`,
    `- 고르심(${r.고르심.상태}): 전체 적중률 ${r.고르심.전체적중률 ?? '확인불가'}%, 대기 ${r.고르심.기다림수 ?? '확인불가'}건`,
    `- 수집(${r.수집.상태}): 켜진 ${r.수집.켜진수 ?? 0}개 중 점검 필요 ${r.수집.문제수 ?? 0}개`,
    '',
    '## 3. 속도와 관문 가성비',
    `- 관문 대조(${r.속도.관문대조.상태}): 못 넘음 중 3배 이상 ${r.속도.관문대조.못넘음3배이상}편`,
    `- 반복 재검수(${r.속도.검수반복.상태}): 2회차 이상 사슬 ${r.속도.검수반복.사슬2회이상}건`,
    `- 크레딧 작업(${r.속도.크레딧작업.상태}): 주의 상태 ${r.속도.크레딧작업.실패수 ?? 0}건`,
    '',
    '## 4. 자동 고침 및 재설계 후보',
    `- 자동 고침 후보(${r.후보.자동고침.length}곳): ${r.후보.자동고침.map((x) => `${x.경로}(만료 ${x.만료줄.length}, 깨진길 ${x.깨진길?.length || 0}, 중복 ${x.중복수 || 0}, 낡은 ${x.낡은줄.length})`).join(', ') || '없음'}`,
    `- 재설계 제안 후보(${r.후보.재설계.length}건):`,
    ...r.후보.재설계.map((x, i) => `  ${i + 1}. [${x.영역}] ${x.제목} — ${x.근거}`),
  ];
  return 줄.join('\n');
}

function 인자(argv) {
  const o = { 명령: '재기', json: false, 일수: 14, 최근: 20 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if (a === '--일수') o.일수 = Number(argv[++i]);
    else if (a === '--최근') o.최근 = Number(argv[++i]);
    else if (a === '--기준날') o.기준날 = argv[++i];
    else if (a === '--저장소') o.저장소 = argv[++i];
    else if (a === '--공용') o.공용 = argv[++i];
    else if (a === '--운영') o.운영 = argv[++i];
    else if (a === '--보관함') o.보관함 = argv[++i];
    else if (a === '--저장') o.저장 = argv[++i];
    else if (a === '--비교') o.비교 = argv[++i];
    else if (a === '--기록') o.기록 = argv[++i];
  }
  return o;
}

if (require.main === module) {
  const o = 인자(process.argv.slice(2));
  if (o.저장 && o.비교 && path.resolve(o.저장) === path.resolve(o.비교)) {
    console.error('오류: --저장과 --비교에 같은 스냅샷 경로를 지정할 수 없습니다.');
    process.exitCode = 1;
  } else {
    const 앞 = o.비교 ? 안전JSON읽기(o.비교) : null;
    const 결과 = 재기(o);
    if (o.저장) {
      fs.mkdirSync(path.dirname(o.저장), { recursive: true });
      const 임시 = `${o.저장}.${process.pid}.tmp`;
      fs.writeFileSync(임시, JSON.stringify(결과, null, 2) + '\n');
      fs.renameSync(임시, o.저장);
    }
    if (o.비교) {
      const 고친기록 = o.기록 ? (안전JSON읽기(o.기록) || {}) : {};
      if (o.기록 && 고친기록.커밋 && 결과.지침?.머리커밋) {
        try {
          const 대상저장소 = path.resolve(o.저장소 || 뿌리기본);
          const anc = spawnSync('git', ['merge-base', '--is-ancestor', 고친기록.커밋, 결과.지침.머리커밋], { cwd: 대상저장소, windowsHide: true });
          고친기록.커밋이조상됨 = anc.status === 0;
          고친기록.커밋이조상아님 = anc.status !== 0;
        } catch {
          고친기록.커밋이조상됨 = false;
          고친기록.커밋이조상아님 = true;
        }
      }
      const 참고 = o.기록 ? null : '수정 기록(--기록 <기록.json>) 없이 호출되어 경로별·반영시각 기준 국소 대조를 생략한 일반 비교 판정입니다.';
      const 비교 = 비교하기(앞, 결과, 고친기록);
      if (o.json) console.log(JSON.stringify({ 결과, 비교, ...(참고 ? { 참고 } : {}) }, null, 2));
      else {
        const 경고줄 = 비교.전역경고 ? `\n- 전역 경고: ${(비교.경고이유 || []).join(', ') || '전역 지표 이상 감지'}` : '';
        const 참고줄 = 참고 ? `\n- 참고: ${참고}` : '';
        console.log(`${마크다운(결과)}\n\n## 비교 판정\n- ${비교.판정}: ${비교.까닭}${경고줄}${참고줄}`);
      }
    } else if (o.json) {
      console.log(JSON.stringify(결과, null, 2));
    } else {
      console.log(마크다운(결과));
    }
  }
}

module.exports = { 재기, 비교하기, 마크다운, 다듬기, 핵심문서들, 다이어트대상들, 기본스냅샷방, blob해시, blob해시일괄 };
