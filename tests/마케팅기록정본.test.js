'use strict';
// 마케팅 자동 기록 전용 경로(손글씨이름_후보.json · 채널성과.md · 편별 게시/게시결과.json · 편별 게시/작업실.json)의 정본 검사.
// records-check.yml이 가벼운 기록 전용 push에서 실행해 깨진 JSON · 빈 객체 · 누락·변조·중복된 요약 표 · 릴스 영수증 주소 불일치 · 의무 위반(영수증 삭제·바꿔치기, 예약 누락·스텁 덮어쓰기)이 master에 들어오지 않게 막는다(2026-12-09).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { 푸시필터, 걸리나 } = require('../tools/원격ci.js');
const 채널성과 = require('../tools/채널성과.js');
const { instagramUrl } = require('../tools/lib/sns-dm.js');

const ROOT = path.resolve(__dirname, '..');
const MARKETING_RECORDS_PATTERNS = [
  'docs/마케팅/기획장부/손글씨이름_후보.json',
  'docs/마케팅/채널성과.md',
  'docs/마케팅/*/게시/게시결과.json',
  'docs/마케팅/*/게시/작업실.json',
];
// 기록 전용으로 함께 records-check만 타는 경로(2026-12-09) — 오디오청취 · 화면글검사 자동 기록과 SHIFT 기획 문서.
const EXTRA_RECORDS_PATTERNS = [
  'docs/마케팅/*/게시/오디오청취.json',
  'docs/마케팅/*/게시/화면글검사.json',
  'docs/SHIFT/*.md',
  'docs/SHIFT/AI바우처_등록준비_20261204/*.md',
];

const isPlainObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isNonEmptyStr = (v) => typeof v === 'string' && v.trim().length > 0;
const AUDIO_VERDICTS = new Set(['통과', '불합격', '확인']);
const HEX64 = /^[0-9a-f]{64}$/;
const HEX40 = /^[0-9a-f]{40}$/;
const HEX16 = /^[0-9a-f]{16}$/;
const HEX12 = /^[0-9a-f]{12}$/;
// tools/lib/화면글관문.js의 남길못잼과 같다 — 다시 재도 같은 못잼만 기록에 남는다.
const PERSISTENT_UNMEASURED_RE = /^(Remotion 원본\(remotion\/src\/index\.\*\)이 없다|영상 길이 [\d.]+초와 같은 composition이 없다|원본을 다시 그린 그림이 영상과 안 맞는다|원본에서 화면 글을 하나도 못 읽었다)/;
// 화면글관문.js가 [글, 시작, 머묾]으로 구조 분해하는 줄(시간표 원소 · 끝글)
const isTimedText = (x) => Array.isArray(x)
  && x.length >= 3
  && typeof x[0] === 'string'
  && typeof x[1] === 'number' && Number.isFinite(x[1]) && x[1] >= 0
  && typeof x[2] === 'number' && Number.isFinite(x[2]) && x[2] >= 0;
// 오디오청취관문.js가 남기는 문제구간 원소 — 시각 · 종류는 반드시, 설명은 있으면 글
const isAudioIssue = (x) => isPlainObj(x)
  && isNonEmptyStr(x.시각)
  && isNonEmptyStr(x.종류)
  && (x.설명 === undefined || typeof x.설명 === 'string');
// 화면글관문.js가 남기는 자막튐 원소 — 초 · 앞y · y가 모두 유한한 숫자
const isSubtitleJump = (x) => isPlainObj(x)
  && typeof x.초 === 'number' && Number.isFinite(x.초)
  && typeof x.앞y === 'number' && Number.isFinite(x.앞y)
  && typeof x.y === 'number' && Number.isFinite(x.y);

// 오디오청취.json — 소비 코드 tools/lib/오디오청취관문.js:157(캐시읽기)처럼 UTF-8 BOM을 벗긴 뒤 읽는다(GA4).
function checkAudioListenJson(filePath, label = filePath) {
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
  } catch (e) {
    return [`${label}: JSON 파싱 실패 — ${e.message}`];
  }
  if (!isPlainObj(parsed)) return [`${label}: 루트가 JSON 객체가 아니다`];
  const problems = [];
  if (parsed.schemaVersion !== undefined && !(Number.isInteger(parsed.schemaVersion) && parsed.schemaVersion > 0)) {
    problems.push(`${label}: schemaVersion이 양의 정수가 아니다`);
  }
  if (!isPlainObj(parsed.파일)) {
    problems.push(`${label}: 파일이 객체가 아니다`);
    return problems;
  }
  for (const [k, v] of Object.entries(parsed.파일)) {
    const at = `${label}: 파일[${k}]`;
    if (!isPlainObj(v)) { problems.push(`${at}이 객체가 아니다`); continue; }
    if (!AUDIO_VERDICTS.has(v.판정)) problems.push(`${at}.판정이 통과 · 불합격 · 확인 가운데 하나가 아니다`);
    if (!(typeof v.sha256 === 'string' && HEX64.test(v.sha256))) problems.push(`${at}.sha256이 64자리 hex가 아니다`);
    if (!isNonEmptyStr(v.model)) problems.push(`${at}.model이 비어 있다`);
    if (!(Number.isInteger(v.schemaVersion) && v.schemaVersion > 0)) problems.push(`${at}.schemaVersion이 양의 정수가 아니다`);
    // 기준 없이 들은 판은 빈 글, 기준이 있으면 SHA-256(오디오청취관문.js 기준지문)
    if (!(v.기준지문 === '' || (typeof v.기준지문 === 'string' && HEX64.test(v.기준지문)))) problems.push(`${at}.기준지문이 빈 글이나 64자리 hex가 아니다`);
    if (v.문제구간 !== undefined) {
      if (!Array.isArray(v.문제구간)) problems.push(`${at}.문제구간이 배열이 아니다`);
      else if (!v.문제구간.every(isAudioIssue)) problems.push(`${at}.문제구간에 시각 · 종류를 갖춘 객체가 아닌 원소가 있다`);
    }
  }
  return problems;
}

// 화면글검사.json — 소비 코드 tools/lib/화면글관문.js:82(cached)처럼 BOM을 벗기지 않고 읽는다.
// 캐시 열쇠 칸(바이트 · 해시 · 도구 · 원본 · 조건)이 다 있어야 하고, 못잼은 기록에 남기는 네 가지만 받는다.
// 못잼이 아닌 결과는 걸림이 반드시 배열이고, 시간표 · 자막튐 · 끝글은 소비 코드가 풀어 읽는 꼴이어야 한다.
function checkScreenTextJson(filePath, label = filePath) {
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (e) {
    return [`${label}: JSON 파싱 실패 — ${e.message}`];
  }
  if (!isPlainObj(parsed)) return [`${label}: 루트가 JSON 객체가 아니다`];
  const problems = [];
  for (const [k, row] of Object.entries(parsed)) {
    const at = `${label}: [${k}]`;
    if (!isPlainObj(row)) { problems.push(`${at}이 객체가 아니다`); continue; }
    if (!(Number.isInteger(row.바이트) && row.바이트 >= 0)) problems.push(`${at}.바이트가 0 이상의 정수가 아니다`);
    if (!(typeof row.해시 === 'string' && HEX40.test(row.해시))) problems.push(`${at}.해시가 40자리 hex가 아니다`);
    if (!(typeof row.도구 === 'string' && HEX12.test(row.도구))) problems.push(`${at}.도구가 12자리 hex가 아니다`);
    if (!(row.원본 === null || (typeof row.원본 === 'string' && HEX16.test(row.원본)))) problems.push(`${at}.원본이 null이나 16자리 hex가 아니다`);
    if (!(typeof row.조건 === 'string' && HEX12.test(row.조건))) problems.push(`${at}.조건이 12자리 hex가 아니다`);
    if (!isPlainObj(row.결과)) { problems.push(`${at}.결과가 객체가 아니다`); continue; }
    const r = row.결과;
    if (r.못잼) {
      if (!(typeof r.못잼 === 'string' && PERSISTENT_UNMEASURED_RE.test(r.못잼))) problems.push(`${at}.결과.못잼이 기록에 남길 수 있는 까닭이 아니다`);
      continue;
    }
    if (!Array.isArray(r.걸림)) problems.push(`${at}.결과.걸림이 배열이 아니다`);
    else if (!r.걸림.every(isPlainObj)) problems.push(`${at}.결과.걸림에 객체가 아닌 원소가 있다`);
    if (r.시간표 !== undefined) {
      if (!Array.isArray(r.시간표)) problems.push(`${at}.결과.시간표가 배열이 아니다`);
      else if (!r.시간표.every(isTimedText)) problems.push(`${at}.결과.시간표에 [글, 시작, 머묾]이 아닌 원소가 있다`);
    }
    if (r.자막튐 !== undefined) {
      if (!Array.isArray(r.자막튐)) problems.push(`${at}.결과.자막튐이 배열이 아니다`);
      else if (!r.자막튐.every(isSubtitleJump)) problems.push(`${at}.결과.자막튐에 초 · 앞y · y가 숫자인 객체가 아닌 원소가 있다`);
    }
    if (r.끝글 !== undefined && r.끝글 !== null && !isTimedText(r.끝글)) problems.push(`${at}.결과.끝글이 [글, 시작, 머묾]이 아니다`);
  }
  return problems;
}

function checkHandwritingLedger(filePath) {
  const problems = [];
  if (!fs.existsSync(filePath)) return [`파일이 없다: ${filePath}`];
  let data;
  try {
    data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (e) {
    return [`JSON 파싱 실패(${path.basename(filePath)}): ${e.message}`];
  }
  if (!isPlainObj(data)) return [`루트가 JSON 객체가 아니다: ${filePath}`];
  if (!isNonEmptyStr(data.schema)) problems.push('schema 문자열이 없다');
  if (!Array.isArray(data.후보)) problems.push('후보 배열이 없다');
  if (data.반영이력 !== undefined && !Array.isArray(data.반영이력)) {
    problems.push('반영이력이 배열이 아니다');
  }
  return problems;
}

function splitTableCells(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) return null;
  return trimmed.slice(1, -1).split('|').map((c) => c.trim());
}

function parseTableFromLines(sectionLines, expectedHeader, expectedSep, expectedCols, label, problems) {
  const headerIdx = sectionLines.findIndex((l) => l.trim() === expectedHeader);
  if (headerIdx < 0) return { found: false, rows: [] };
  if ((sectionLines[headerIdx + 1] || '').trim() !== expectedSep) {
    problems.push(`${label} 구분선이 어긋났다`);
    return { found: true, rows: [] };
  }
  const rows = [];
  for (let i = headerIdx + 2; i < sectionLines.length; i++) {
    const t = sectionLines[i].trim();
    if (!t) break;
    const cells = splitTableCells(t);
    if (!cells || cells.length !== expectedCols) {
      problems.push(`${label} 표 행의 열 수가 ${expectedCols}이 아니다: ${t.slice(0, 80)}`);
      continue;
    }
    if (!cells.every(isNonEmptyStr)) {
      problems.push(`${label} 표 행에 빈 칸이 있다: ${t.slice(0, 80)}`);
      continue;
    }
    rows.push(cells);
  }
  return { found: true, rows };
}

function checkChannelSummary(filePath, { ledgerFile = null, accountsFile = null } = {}) {
  const problems = [];
  if (!fs.existsSync(filePath)) return [`파일이 없다: ${filePath}`];
  if (ledgerFile !== null && !fs.existsSync(ledgerFile)) {
    problems.push(`원장 파일이 없다: ${ledgerFile}`);
  }
  if (accountsFile !== null && !fs.existsSync(accountsFile)) {
    problems.push(`계정 목록 파일이 없다: ${accountsFile}`);
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  if (!raw.trim()) return [...problems, '채널성과.md가 비어 있다'];
  const lines = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

  const requiredHeadings = [
    '# 채널 성과',
    '## 계정별 최근 값',
    '## 상담 신청 — 어디서 알게 됐나',
    '## 재는 법',
    '## 아직 못 재는 것',
  ];
  const indices = requiredHeadings.map((h) => lines.findIndex((l) => l.trim() === h));
  if (indices[0] !== 0) problems.push(`첫 줄이 「# 채널 성과」가 아니다: ${lines[0]}`);
  for (let i = 1; i < requiredHeadings.length; i++) {
    if (indices[i] < 0) problems.push(`필수 절이 없다: ${requiredHeadings[i]}`);
    else if (indices[i - 1] >= 0 && indices[i] <= indices[i - 1]) problems.push(`절 순서가 어긋났다: ${requiredHeadings[i]}`);
  }
  if (indices.some((idx) => idx < 0) || indices[0] !== 0) return problems;

  // ## 재는 법 · ## 아직 못 재는 것 본문 비어 있음 차단(A3)
  if (!lines.slice(indices[3] + 1, indices[4]).some((l) => l.trim().length > 0)) {
    problems.push('「## 재는 법」 본문이 비어 있다');
  }
  if (!lines.slice(indices[4] + 1).some((l) => l.trim().length > 0)) {
    problems.push('「## 아직 못 재는 것」 본문이 비어 있다');
  }

  // ## 계정별 최근 값 — 8열 표 머리 · 구분선 · 연속 8열 비공백 데이터 행 검증
  const accLines = lines.slice(indices[1] + 1, indices[2]);
  const expectedAccHeader = '| 브랜드 | 계정 | 팔로워 | 7일 이상 전보다 | 게시물 | 조회 | 잰 날 | 재는 법 · 키 |';
  const expectedAccSep = '|---|---|---|---|---|---|---|---|';
  const accTable = parseTableFromLines(accLines, expectedAccHeader, expectedAccSep, 8, '「## 계정별 최근 값」', problems);
  if (!accTable.found) {
    problems.push('「## 계정별 최근 값」 8열 머리줄이 없다');
  } else if (accTable.rows.length === 0) {
    problems.push('「## 계정별 최근 값」 표에 계정 행이 0개다');
  }

  // ## 상담 신청 — 어디서 알게 됐나 표 구조 엄격 검증(A3 · GA5)
  const consultLines = lines.slice(indices[2] + 1, indices[3]);
  const expectedConsultCols = 채널성과.CONSULT_COLUMNS.length + 2;
  const expectedConsultHeader = `| 기간 | ${채널성과.CONSULT_COLUMNS.join(' | ')} | 합 |`;
  const expectedConsultSep = `|---|${채널성과.CONSULT_COLUMNS.map(() => '---|').join('')}---|`;
  const hasAnyConsultHeader = consultLines.some((l) => l.trim().startsWith('| 기간 |'));
  const consultTable = parseTableFromLines(consultLines, expectedConsultHeader, expectedConsultSep, expectedConsultCols, '「## 상담 신청」', problems);
  if (hasAnyConsultHeader && !consultTable.found) {
    problems.push('「## 상담 신청」 표 머리줄 열 구성이 정본과 다르다');
  }

  // GA5: 계정 키 · 상담 기간 중복 행을 먼저 거부한다(Map 덮어쓰기 우회 차단).
  const actualAccByKey = new Map();
  for (const cells of accTable.rows) {
    const m = cells[7].match(/`([^`]+)`/);
    if (!m) {
      problems.push(`계정별 최근 값 행에 계정 키(\`key\`)가 없다: ${cells[7]}`);
      continue;
    }
    if (actualAccByKey.has(m[1])) {
      problems.push(`계정별 최근 값 표에 중복된 계정 키가 있다: ${m[1]}`);
      continue;
    }
    actualAccByKey.set(m[1], cells);
  }
  const actConsultByPeriod = new Map();
  for (const cells of consultTable.rows) {
    if (actConsultByPeriod.has(cells[0])) {
      problems.push(`상담 신청 표에 중복된 기간 행이 있다: ${cells[0]}`);
      continue;
    }
    actConsultByPeriod.set(cells[0], cells);
  }

  // 원장(채널성과.jsonl)과 대조: 기대 요약(summarize)을 만들어 전 계정의 수치·미측정 표기·가짜 계정 여부와 상담 기간·항목·합을 1:1 비교(GA5 · GA6 · CA3 · Fable 설계 검토 P2)
  // CA5: summarize의 today는 3째 줄 「마지막으로 만든 날」만 채우며 표의 팔로워·7일 변화(latest.date 기준)·조회·잰 날은 today와 무관하다.
  if (ledgerFile !== null && fs.existsSync(ledgerFile) && (accountsFile === null || fs.existsSync(accountsFile))) {
    const ledger = 채널성과.readLedger(ledgerFile);
    const accounts = accountsFile !== null
      ? 채널성과.loadAccounts(accountsFile)
      : [...new Set(ledger.filter((e) => e.kind === 'account' && isNonEmptyStr(e.account)).map((e) => e.account))]
        .map((key) => ({ key, brand: '', platform: '', handle: '' }));

    const expectedMd = 채널성과.summarize({ accounts, ledger });
    const expLines = expectedMd.replace(/\r\n/g, '\n').split('\n');
    const expAccStart = expLines.indexOf(expectedAccHeader);
    const expAllAccByKey = new Map();
    const expMeasuredAccByKey = new Map();
    for (let i = expAccStart + 2; i < expLines.length; i++) {
      const cells = splitTableCells(expLines[i]);
      if (!cells) break;
      const m = cells[7].match(/`([^`]+)`/);
      if (!m) continue;
      expAllAccByKey.set(m[1], cells);
      if (cells[2] !== '아직 안 잼') expMeasuredAccByKey.set(m[1], cells);
    }

    for (const key of expMeasuredAccByKey.keys()) {
      if (!actualAccByKey.has(key)) {
        problems.push(`원장에 있는 측정 계정이 요약 표에서 빠졌다: ${key}`);
      }
    }
    for (const [key, actCells] of actualAccByKey.entries()) {
      const expCells = expAllAccByKey.get(key);
      if (!expCells) {
        problems.push(`원장·계정 목록에 없는 계정 키가 요약 표에 있다: ${key}`);
        continue;
      }
      const actMetrics = actCells.slice(2, 7);
      const expMetrics = expCells.slice(2, 7);
      if (actMetrics.some((v, idx) => v !== expMetrics[idx])) {
        problems.push(`계정별 최근 값 수치가 원장과 다르다(${key}): 실제=[${actMetrics.join(' | ')}] 기대=[${expMetrics.join(' | ')}]`);
      }
    }

    const expConsultStart = expLines.indexOf(expectedConsultHeader);
    const expConsultByPeriod = new Map();
    if (expConsultStart >= 0) {
      for (let i = expConsultStart + 2; i < expLines.length; i++) {
        const cells = splitTableCells(expLines[i]);
        if (!cells) break;
        expConsultByPeriod.set(cells[0], cells);
      }
    }

    if (expConsultByPeriod.size > 0) {
      if (!consultTable.found) {
        problems.push('원장에 상담 기록이 있는데 상담 신청 표가 없다');
      } else {
        for (const [period, expCells] of expConsultByPeriod.entries()) {
          const actCells = actConsultByPeriod.get(period);
          if (!actCells) {
            problems.push(`원장의 상담 기간이 요약 표에서 빠졌다: ${period}`);
            continue;
          }
          if (actCells.some((v, idx) => v !== expCells[idx])) {
            problems.push(`상담 신청 표 값이 원장과 다르다(${period}): 실제=[${actCells.join(' | ')}] 기대=[${expCells.join(' | ')}]`);
          }
        }
        for (const period of actConsultByPeriod.keys()) {
          if (!expConsultByPeriod.has(period)) {
            problems.push(`원장에 없는 상담 기간 행이 요약 표에 있다: ${period}`);
          }
        }
      }
    } else if (!consultLines.some((l) => l.trim() === '아직 적은 기간이 없다.' || l.trim() === expectedConsultHeader)) {
      problems.push('「## 상담 신청 — 어디서 알게 됐나」 본문이 비어 있다');
    }
  }
  return problems;
}

function extractIgShortcode(url) {
  if (!isNonEmptyStr(url)) return null;
  const m = String(url).trim().match(/instagram\.com\/(?:reels?|p)\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
}

function extractYtVideoId(url) {
  if (!isNonEmptyStr(url)) return null;
  const m = String(url).trim().match(/(?:youtube\.com\/(?:watch\?[^\s]*v=|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

function validatePublishResultDoc(label, parsed, { episode = null } = {}) {
  const problems = [];
  if (!isPlainObj(parsed)) return [`${label}: 루트가 JSON 객체가 아니다`];
  const hasPan = parsed.판 !== undefined;
  const hasExtra = parsed.추가게시 !== undefined;
  const isLegacyChannel = isNonEmptyStr(parsed._설명) && isPlainObj(parsed.채널) && Object.keys(parsed.채널).length > 0;
  if (!hasPan && !hasExtra && !isLegacyChannel) {
    return [`${label}: 빈 객체이거나 필수 칸(판 · 추가게시 또는 구형 채널)이 없다`];
  }
  if (isLegacyChannel) {
    // GA7: 구형 채널 기록의 각 채널 항목이 null이나 빈 객체로 덮이지 않았는지 확인한다.
    for (const [chKey, chVal] of Object.entries(parsed.채널)) {
      if (!isPlainObj(chVal) || !isNonEmptyStr(chVal.곳) || !isNonEmptyStr(chVal.예약)) {
        problems.push(`${label} 채널.${chKey}: 곳 · 예약 문자열이 있는 객체가 아니다`);
      }
    }
  }
  if (hasPan && !Array.isArray(parsed.판)) {
    problems.push(`${label}: 판 칸이 배열이 아니다`);
  }
  if (hasExtra && !Array.isArray(parsed.추가게시)) {
    problems.push(`${label}: 추가게시 칸이 배열이 아니다`);
  }
  const rows = [
    ...(Array.isArray(parsed.판) ? parsed.판.map((r, i) => [`판[${i}]`, r]) : []),
    ...(Array.isArray(parsed.추가게시) ? parsed.추가게시.map((r, i) => [`추가게시[${i}]`, r]) : []),
  ];
  if ((hasPan || hasExtra) && !isLegacyChannel && rows.length === 0) {
    problems.push(`${label}: 판 · 추가게시 행이 0개다`);
  }
  for (const [slot, row] of rows) {
    if (!isPlainObj(row)) {
      problems.push(`${label} ${slot}: 행이 JSON 객체가 아니다`);
      continue;
    }
    if (!isNonEmptyStr(row.계정)) problems.push(`${label} ${slot}: 계정 문자열이 없다`);
    if (!isNonEmptyStr(row.상태) && !isNonEmptyStr(row.풀림)) {
      problems.push(`${label} ${slot}: 상태 또는 풀림 문자열이 없다`);
    }
    if (episode && isNonEmptyStr(row.편ID) && row.편ID !== episode) {
      problems.push(`${label} ${slot}: 편ID(${row.편ID})가 폴더 이름(${episode})과 다르다`);
    }
    if (isNonEmptyStr(row.주소) && isNonEmptyStr(row.게시물ID)) {
      const idTrim = row.게시물ID.trim();
      const leadId = idTrim.split(/\s+/)[0];
      const igCode = extractIgShortcode(row.주소);
      if (igCode && !/^\d+$/.test(idTrim) && leadId !== igCode) {
        problems.push(`${label} ${slot}: Instagram 주소 코드(${igCode})와 게시물ID(${row.게시물ID})가 다르다`);
      }
      const ytId = extractYtVideoId(row.주소);
      if (ytId && leadId !== ytId) {
        problems.push(`${label} ${slot}: YouTube 주소 ID(${ytId})와 게시물ID(${row.게시물ID})가 다르다`);
      }
    }
  }
  return problems;
}

function validateStudioBookingDoc(label, parsed) {
  const problems = [];
  if (!isPlainObj(parsed)) return [`${label}: 루트가 JSON 객체가 아니다`];
  const isFail = isPlainObj(parsed.실패) && isNonEmptyStr(parsed.실패.이유)
    && !isNonEmptyStr(parsed.postId) && (!Array.isArray(parsed.판) || parsed.판.length === 0);
  if (isFail) return problems;
  if (!isNonEmptyStr(parsed.작업실)) problems.push(`${label}: 작업실 문자열이 없다`);
  if (!isNonEmptyStr(parsed.postId)) problems.push(`${label}: postId 문자열이 없다`);
  if (!Array.isArray(parsed.판) || parsed.판.length === 0) {
    problems.push(`${label}: 판 배열이 비었거나 배열이 아니다`);
  } else {
    for (const [i, row] of parsed.판.entries()) {
      if (!isPlainObj(row) || !isNonEmptyStr(row.계정)) {
        problems.push(`${label} 판[${i}]: 계정 문자열이 있는 객체가 아니다`);
      }
    }
  }
  return problems;
}

function checkMarketingPublishJsons(marketingDir, { root = null } = {}) {
  const problems = [];
  let pubCount = 0;
  let studioCount = 0;
  if (!fs.existsSync(marketingDir)) return { pubCount, studioCount, problems: [`폴더가 없다: ${marketingDir}`] };
  const repoBase = root || path.resolve(marketingDir, '..', '..');
  const igCodeOwner = new Map();

  for (const ent of fs.readdirSync(marketingDir, { withFileTypes: true })) {
    if (!ent.isDirectory()) continue;
    const pubDir = path.join(marketingDir, ent.name, '게시');
    let parsedPub = null;
    for (const filename of ['게시결과.json', '작업실.json']) {
      const target = path.join(pubDir, filename);
      if (!fs.existsSync(target)) continue;
      let parsed;
      try {
        parsed = JSON.parse(fs.readFileSync(target, 'utf8'));
      } catch (e) {
        problems.push(`${ent.name}/게시/${filename}: JSON 파싱 실패 — ${e.message}`);
        continue;
      }
      const label = `${ent.name}/게시/${filename}`;
      if (filename === '게시결과.json') {
        pubCount += 1;
        problems.push(...validatePublishResultDoc(label, parsed, { episode: ent.name }));
        if (isPlainObj(parsed)) {
          parsedPub = parsed;
          const rows = [...(Array.isArray(parsed.판) ? parsed.판 : []), ...(Array.isArray(parsed.추가게시) ? parsed.추가게시 : [])];
          for (const r of rows) {
            const code = isPlainObj(r) ? extractIgShortcode(r.주소) : null;
            if (!code) continue;
            const prevOwner = igCodeOwner.get(code);
            if (prevOwner && prevOwner !== ent.name) {
              problems.push(`${label}: Instagram 주소 코드(${code})가 다른 편(${prevOwner})과 중복된다`);
            } else {
              igCodeOwner.set(code, ent.name);
            }
          }
        }
      } else {
        studioCount += 1;
        problems.push(...validateStudioBookingDoc(label, parsed));
      }
    }

    const prepFile = path.join(pubDir, '준비.json');
    if (parsedPub && fs.existsSync(prepFile)) {
      let prep = null;
      try { prep = JSON.parse(fs.readFileSync(prepFile, 'utf8')); } catch { /* 준비.json 자체 검사는 별도 시험 */ }
      if (isPlainObj(prep) && Array.isArray(prep.판)) {
        const allRows = [...(Array.isArray(parsedPub.판) ? parsedPub.판 : []), ...(Array.isArray(parsedPub.추가게시) ? parsedPub.추가게시 : [])];
        for (const slot of prep.판) {
          if (!isPlainObj(slot) || !isNonEmptyStr(slot.계정) || !isNonEmptyStr(slot.원고) || !slot.원고.endsWith('.json')) continue;
          const draftFile = path.resolve(repoBase, slot.원고);
          if (!fs.existsSync(draftFile)) continue;
          let draft = null;
          try { draft = JSON.parse(fs.readFileSync(draftFile, 'utf8')); } catch { continue; }
          if (!isPlainObj(draft) || !draft.dm) continue;
          const published = allRows.filter((r) => isPlainObj(r) && r.계정 === slot.계정 && r.상태 === '게시됨');
          if (published.length === 0) continue;
          const label = `${ent.name}/게시/게시결과.json`;
          if (published.length > 1) {
            problems.push(`${label}: 릴스 DM 계정(${slot.계정})의 게시됨 영수증이 ${published.length}개다`);
            continue;
          }
          const row = published[0];
          if (row.플랫폼 !== 'instagram') {
            problems.push(`${label}: 릴스 DM 계정(${slot.계정})의 플랫폼이 instagram이 아니다(${row.플랫폼 || '없음'})`);
          }
          if (row.편ID !== ent.name) {
            problems.push(`${label}: 릴스 DM 계정(${slot.계정})의 편ID(${row.편ID || '없음'})가 ${ent.name}과 다르다`);
          }
          if (!isNonEmptyStr(row.게시물ID) || !isNonEmptyStr(row.주소) || instagramUrl(row.주소) !== `https://www.instagram.com/p/${row.게시물ID}/`) {
            problems.push(`${label}: 릴스 DM 계정(${slot.계정})의 주소(${row.주소 || '없음'})와 게시물ID(${row.게시물ID || '없음'})가 일치하지 않는다`);
          }
        }
      }
    }
  }
  return { pubCount, studioCount, problems };
}

function readGitBlobJson(root, rev, rel) {
  const show = spawnSync('git', ['-c', 'core.quotepath=false', 'show', `${rev}:${rel}`], {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true,
  });
  if (show.status !== 0) return { ok: false, kind: 'git', error: `git show ${rev}:${rel} 실패(${show.status})` };
  try {
    return { ok: true, doc: JSON.parse(show.stdout) };
  } catch (e) {
    // GA5: 중간 실패 커밋의 깨진 JSON은 git 오류가 아닌 json 오류로 구분해 복구 뒤 영구 교착을 막는다.
    return { ok: false, kind: 'json', error: `이력 JSON 파싱 실패(${rev}:${rel}): ${e.message}` };
  }
}

function diffPairEntries(root, revA, revB) {
  const r = spawnSync('git', ['-c', 'core.quotepath=false', 'diff', '--no-renames', '--name-status', '-z', revA, revB], {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.status !== 0) {
    return { ok: false, error: `git diff ${revA}..${revB} 실패(${r.status}): ${String(r.stderr || '').trim()}` };
  }
  const parts = String(r.stdout || '').split('\0');
  const entries = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const status = (parts[i] || '').trim();
    const rel = parts[i + 1];
    if (status && rel) entries.push({ status, rel });
  }
  return { ok: true, entries };
}

function combinedMergeEntries(root, sha) {
  const r = spawnSync('git', ['-c', 'core.quotepath=false', 'diff-tree', '--no-commit-id', '--no-renames', '-r', '-c', '--name-status', '-z', sha], {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.status !== 0) {
    return { ok: false, error: `git diff-tree -c ${sha} 실패(${r.status}): ${String(r.stderr || '').trim()}` };
  }
  const parts = String(r.stdout || '').split('\0');
  const entries = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const status = (parts[i] || '').trim();
    const rel = parts[i + 1];
    if (status && rel) entries.push({ status, rel });
  }
  return { ok: true, entries };
}

function parseCommitChanges(root, base, head) {
  // GA3 · GA4 · 카본 A1: --first-parent 없이 양쪽 부모 커밋을 모두 순회하고,
  // 병합 커밋은 첫 부모 대비 변경(parents[0] → sha, 곁가지 병합 충돌을 삭제로 푼 경우 첫 부모의 새 예약·영수증 포착)과
  // 결합 변경(-c, 병합 시점 직접 삭제·변조 포착)을 함께 수집한다.
  const res = spawnSync('git', [
    '-c', 'core.quotepath=false', 'log', '--no-renames', '--reverse', '-m',
    '--name-status', '-z', '--format=%x1e%H%x1f%P', `${base}..${head}`,
  ], {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.status !== 0) {
    return { ok: false, error: `git log 변경 이력 조회 실패(${res.status}): ${String(res.stderr || '').trim()}` };
  }
  const commits = [];
  const seenMergeShas = new Set();
  for (const blk of String(res.stdout || '').split('\x1e')) {
    if (!blk) continue;
    const parts = blk.split('\0');
    const header = (parts[0] || '').trim();
    const [shaRaw, parentsRaw = ''] = header.split('\x1f');
    const sha = (shaRaw || '').trim();
    if (!/^[0-9a-f]{40}$/.test(sha)) continue;
    const parents = parentsRaw.trim().split(/\s+/).filter((p) => /^[0-9a-f]{40}$/.test(p));

    if (parents.length > 1) {
      if (seenMergeShas.has(sha)) continue;
      seenMergeShas.add(sha);
      const firstParentDiff = diffPairEntries(root, parents[0], sha);
      if (!firstParentDiff.ok) return { ok: false, error: firstParentDiff.error };
      commits.push({ sha, parents: [parents[0]], combined: false, entries: firstParentDiff.entries });
      const comb = combinedMergeEntries(root, sha);
      if (!comb.ok) return { ok: false, error: comb.error };
      commits.push({ sha, parents, combined: true, entries: comb.entries });
      continue;
    }

    const entries = [];
    for (let i = 1; i + 1 < parts.length; i += 2) {
      const status = (parts[i] || '').trim();
      const rel = parts[i + 1];
      if (status && rel) entries.push({ status, rel });
    }
    commits.push({ sha, parents, combined: false, entries });
  }
  return { ok: true, commits };
}

function collectPubRows(doc) {
  if (!isPlainObj(doc)) return [];
  return [...(Array.isArray(doc.판) ? doc.판 : []), ...(Array.isArray(doc.추가게시) ? doc.추가게시 : [])];
}

function publishedObligationKey(row) {
  const id = isNonEmptyStr(row.게시물ID) ? row.게시물ID.trim() : '';
  const url = isNonEmptyStr(row.주소) ? row.주소.trim() : '';
  return `${row.계정}\0${id || url}`;
}

function matchesPublishedObligation(row, ob) {
  if (!isPlainObj(row) || row.상태 !== '게시됨' || row.계정 !== ob.account) return false;
  if (ob.postId) return isNonEmptyStr(row.게시물ID) && row.게시물ID.trim() === ob.postId;
  if (ob.url) return isNonEmptyStr(row.주소) && row.주소.trim() === ob.url;
  return true;
}

function checkDeletedMarketingRecords({ root = ROOT, base, head, prevTips = [] }) {
  if (!base || !head) return [];
  const log = parseCommitChanges(root, base, head);
  if (!log.ok) return [log.error];

  const CORE_LEDGERS = new Set([
    'docs/마케팅/기획장부/손글씨이름_후보.json',
    'docs/마케팅/채널성과.md',
    'docs/_ops/채널성과.jsonl',
  ]);

  const touchedCore = new Set();
  const pubSnapshots = new Map(); // rel -> Set<rev>
  const studioSnapshots = new Map(); // rel -> Set<rev>

  const addRev = (map, rel, rev) => {
    if (!rev) return;
    let set = map.get(rel);
    if (!set) { set = new Set(); map.set(rel, set); }
    set.add(rev);
  };

  for (const { sha, parents, combined, entries } of log.commits) {
    for (const { status, rel } of entries) {
      const hasAddOrMod = /[AM]/.test(status);
      const isDel = combined ? /^D+$/.test(status) : status === 'D';
      if (CORE_LEDGERS.has(rel) && isDel) touchedCore.add(rel);

      const m = rel.match(/^docs\/마케팅\/([^/]+)\/게시\/(게시결과|작업실)\.json$/);
      if (!m) continue;
      const targetMap = m[2] === '게시결과' ? pubSnapshots : studioSnapshots;
      if (combined) {
        for (let k = 0; k < parents.length; k++) {
          if (status[k] === 'D' || status[k] === 'M') addRev(targetMap, rel, parents[k]);
        }
        if (hasAddOrMod) addRev(targetMap, rel, sha);
      } else {
        if ((status === 'D' || status === 'M') && parents[0]) addRev(targetMap, rel, parents[0]);
        if (status === 'A' || status === 'M') addRev(targetMap, rel, sha);
      }
    }
  }

  // 카본 A1 · GA3: base와 head의 직접 순 차이(diffPairEntries)도 항상 대조해 병합 해결로 누락된 경로가 절대 빠지지 않게 한다.
  const directDiff = diffPairEntries(root, base, head);
  if (!directDiff.ok) return [directDiff.error];
  for (const { status, rel } of directDiff.entries) {
    if (CORE_LEDGERS.has(rel) && status === 'D') touchedCore.add(rel);
    const m = rel.match(/^docs\/마케팅\/([^/]+)\/게시\/(게시결과|작업실)\.json$/);
    if (!m) continue;
    const targetMap = m[2] === '게시결과' ? pubSnapshots : studioSnapshots;
    if (status === 'D' || status === 'M') addRev(targetMap, rel, base);
  }

  // GA3: 강제 push/rebase로 밀려난 이전 tip(prevTips)과 현재 HEAD를 대조해, 새 이력에서 사라진 영수증·예약도 의무 합집합에 포함한다.
  const normalizedPrevTips = (Array.isArray(prevTips) ? prevTips : String(prevTips || '').split(','))
    .map((s) => String(s || '').trim())
    .filter((s) => /^[0-9a-f]{40}$/.test(s) && s !== head);
  for (const tip of normalizedPrevTips) {
    const pair = diffPairEntries(root, tip, head);
    if (!pair.ok) return [pair.error];
    for (const { status, rel } of pair.entries) {
      if (CORE_LEDGERS.has(rel) && status === 'D') touchedCore.add(rel);
      const m = rel.match(/^docs\/마케팅\/([^/]+)\/게시\/(게시결과|작업실)\.json$/);
      if (!m) continue;
      const targetMap = m[2] === '게시결과' ? pubSnapshots : studioSnapshots;
      if (status === 'D' || status === 'M') addRev(targetMap, rel, tip);
    }
  }

  const problems = [];

  // 1) 핵심 마케팅 장부 단독 삭제 금지
  for (const rel of touchedCore) {
    if (!fs.existsSync(path.join(root, rel))) {
      problems.push(`핵심 마케팅 장부 단독 삭제 금지: ${rel}`);
    }
  }

  // 2) 영수증 의무 합집합 검사(게시결과.json)
  for (const [rel, revs] of pubSnapshots.entries()) {
    const m = rel.match(/^docs\/마케팅\/([^/]+)\/게시\/게시결과\.json$/);
    if (!m) continue;
    const epDir = path.join(root, 'docs', '마케팅', m[1]);
    const epAlive = fs.existsSync(path.join(epDir, '기획.md')) || fs.existsSync(path.join(epDir, '게시', '준비.json'));
    if (!epAlive) continue;

    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) {
      problems.push(`살아 있는 편의 게시결과.json 단독 삭제 금지: ${rel}`);
      continue;
    }

    let curDoc;
    try {
      curDoc = JSON.parse(fs.readFileSync(abs, 'utf8'));
    } catch {
      continue; // 깨진 HEAD JSON은 checkMarketingPublishJsons 정본 검사가 잡는다.
    }
    const curRows = collectPubRows(curDoc);

    const obligations = new Map();
    let gitFailed = false;
    for (const rev of revs) {
      const snap = readGitBlobJson(root, rev, rel);
      if (!snap.ok) {
        if (snap.kind === 'git') {
          problems.push(`이력 게시결과.json 확인 실패(${rel}): ${snap.error}`);
          gitFailed = true;
          break;
        }
        // GA5: 중간 실패 커밋의 깨진 JSON 스냅샷은 건너뛰어 복구 뒤 교착을 막는다(기준 커밋과 다른 유효 스냅샷 의무는 그대로 유지).
        continue;
      }
      for (const r of collectPubRows(snap.doc)) {
        if (!isPlainObj(r) || r.상태 !== '게시됨' || !isNonEmptyStr(r.계정)) continue;
        const key = publishedObligationKey(r);
        if (!obligations.has(key)) {
          obligations.set(key, {
            account: r.계정,
            postId: isNonEmptyStr(r.게시물ID) ? r.게시물ID.trim() : '',
            url: isNonEmptyStr(r.주소) ? r.주소.trim() : '',
          });
        }
      }
    }
    if (gitFailed) continue;

    for (const ob of obligations.values()) {
      const stillPresent = curRows.some((r) => matchesPublishedObligation(r, ob));
      if (!stillPresent) {
        const idTag = ob.postId || ob.url || '식별자 없음';
        problems.push(`이미 게시된 영수증 행 삭제·변조 금지(${rel}): 계정 ${ob.account}(${idTag})의 게시됨 행이 유지되지 않았다`);
      }
    }
  }

  // 3) 예약 의무 합집합 검사(작업실.json)
  for (const [rel, revs] of studioSnapshots.entries()) {
    const m = rel.match(/^docs\/마케팅\/([^/]+)\/게시\/작업실\.json$/);
    if (!m) continue;
    const ep = m[1];
    const epDir = path.join(root, 'docs', '마케팅', ep);
    const epAlive = fs.existsSync(path.join(epDir, '기획.md')) || fs.existsSync(path.join(epDir, '게시', '준비.json'));
    if (!epAlive) continue;

    const pubDir = path.join(epDir, '게시');
    const siblings = fs.existsSync(pubDir) ? fs.readdirSync(pubDir) : [];

    const absStudio = path.join(root, rel);
    let headStudio = null;
    if (fs.existsSync(absStudio)) {
      try { headStudio = JSON.parse(fs.readFileSync(absStudio, 'utf8')); } catch { headStudio = null; }
    }
    let pubRows = [];
    const pubFile = path.join(pubDir, '게시결과.json');
    if (fs.existsSync(pubFile)) {
      try { pubRows = collectPubRows(JSON.parse(fs.readFileSync(pubFile, 'utf8'))); } catch { pubRows = []; }
    }
    const cancelDocs = [];
    for (const n of siblings) {
      if (!/^작업실_취소_.*\.json$/.test(n)) continue;
      try {
        const cDoc = JSON.parse(fs.readFileSync(path.join(pubDir, n), 'utf8'));
        if (isPlainObj(cDoc)) cancelDocs.push(cDoc);
      } catch { /* 깨진 취소 파일은 근거로 쓰지 않는다 */ }
    }

    // GA6 · GA7 · GA8 · GA14: tools/작업실예약.js는 예약을 거둘 때 항상 postId와 판이 담긴 작업실_취소_*.json을 함께 남긴다.
    // postId가 없는 작업실_자동등록중지.json은 자동 재등록 방지 표식일 뿐 예약 삭제 근거로 쓰지 않아, 과거 중지 파일 변조·선후 우회를 원천 차단한다.
    const bookingObligations = new Map(); // key -> { postId, account, job }
    let sawValidSnapshot = false;
    let sawOnlyPureFailStub = true;
    let sawIncompleteActive = false;
    let gitFailed = false;
    for (const rev of revs) {
      const snap = readGitBlobJson(root, rev, rel);
      if (!snap.ok) {
        if (snap.kind === 'git') {
          problems.push(`이력 작업실.json 확인 실패(${rel}): ${snap.error}`);
          gitFailed = true;
          break;
        }
        continue;
      }
      if (!isPlainObj(snap.doc)) continue;
      sawValidSnapshot = true;
      const doc = snap.doc;
      const isPureFail = isPlainObj(doc.실패) && isNonEmptyStr(doc.실패.이유)
        && !isNonEmptyStr(doc.postId) && (!Array.isArray(doc.판) || doc.판.length === 0);
      if (isPureFail) continue;
      sawOnlyPureFailStub = false;
      const bookedRows = Array.isArray(doc.판) ? doc.판.filter((b) => isPlainObj(b) && isNonEmptyStr(b.계정)) : [];
      if (!isNonEmptyStr(doc.postId) || bookedRows.length === 0) {
        sawIncompleteActive = true;
        continue;
      }
      for (const b of bookedRows) {
        const job = isNonEmptyStr(b.작업) ? b.작업.trim() : '';
        const key = `${doc.postId}\0${b.계정}\0${job}`;
        if (!bookingObligations.has(key)) {
          bookingObligations.set(key, { postId: doc.postId, account: b.계정, job });
        }
      }
    }
    if (gitFailed) continue;

    if (!sawValidSnapshot) {
      if (!fs.existsSync(absStudio)) {
        problems.push(`근거 없는 작업실.json 단독 삭제 금지(유효 이력 없음): ${rel}`);
      }
      continue;
    }

    if (sawOnlyPureFailStub) {
      if (!fs.existsSync(absStudio)) {
        const hasAnyCancel = cancelDocs.length > 0;
        const hasAnyResult = pubRows.some((r) => isPlainObj(r) && (r.상태 === '게시됨' || isNonEmptyStr(r.풀림)));
        if (!hasAnyCancel && !hasAnyResult) {
          problems.push(`근거 없는 작업실.json 단독 삭제 금지: ${rel}`);
        }
      }
      continue;
    }

    if (sawIncompleteActive && bookingObligations.size === 0 && !fs.existsSync(absStudio)) {
      problems.push(`근거 없는 작업실.json 단독 삭제 금지(예약 정보 불완전): ${rel}`);
      continue;
    }

    const headStudioRows = isPlainObj(headStudio) && Array.isArray(headStudio.판) ? headStudio.판 : [];
    const missing = [];
    for (const ob of bookingObligations.values()) {
      const inHeadStudio = isPlainObj(headStudio)
        && headStudio.postId === ob.postId
        && headStudioRows.some((r) => isPlainObj(r) && r.계정 === ob.account && (!ob.job || !isNonEmptyStr(r.작업) || r.작업.trim() === ob.job));
      const inCancelDoc = cancelDocs.some((cDoc) => (
        cDoc.postId === ob.postId
        && Array.isArray(cDoc.판)
        && cDoc.판.some((cr) => isPlainObj(cr) && cr.계정 === ob.account && (!ob.job || !isNonEmptyStr(cr.작업) || cr.작업.trim() === ob.job))
      ));
      const inBoundReceipt = pubRows.some((r) => {
        if (!isPlainObj(r) || r.계정 !== ob.account) return false;
        if (!(r.상태 === '게시됨' || r.상태 === '취소됨' || isNonEmptyStr(r.풀림))) return false;
        const hasPostId = isNonEmptyStr(r.원고ID);
        const hasJob = isNonEmptyStr(r.작업);
        if (hasPostId && r.원고ID.trim() !== ob.postId) return false;
        if (ob.job && hasJob && r.작업.trim() !== ob.job) return false;
        const postMatch = hasPostId && r.원고ID.trim() === ob.postId;
        const jobMatch = Boolean(ob.job) && hasJob && r.작업.trim() === ob.job;
        return postMatch || jobMatch;
      });
      if (!inHeadStudio && !inCancelDoc && !inBoundReceipt) {
        missing.push(`${ob.account}(${ob.postId})`);
      }
    }
    if (missing.length > 0) {
      problems.push(`근거 없는 작업실.json 삭제·예약 누락 금지(${rel}): 미완료 예약 ${missing.join(', ')}`);
    }
  }

  return problems;
}

test('① 실제 docs/마케팅/기획장부/손글씨이름_후보.json과 docs/마케팅/채널성과.md가 원장과 일치하는 정본이다', () => {
  const ledgerFile = path.join(ROOT, 'docs', '마케팅', '기획장부', '손글씨이름_후보.json');
  const summaryFile = path.join(ROOT, 'docs', '마케팅', '채널성과.md');
  const channelLedger = path.join(ROOT, 'docs', '_ops', '채널성과.jsonl');
  const accountsFile = path.join(ROOT, 'docs', '마케팅', 'sns-계정.json');
  assert.deepEqual(checkHandwritingLedger(ledgerFile), []);
  assert.deepEqual(checkChannelSummary(summaryFile, { ledgerFile: channelLedger, accountsFile }), []);
});

test('② 실제 docs/마케팅/*/게시/게시결과.json과 작업실.json이 모두 필수 스키마와 릴스 DM 연결을 갖춘 정본이다', () => {
  const r = checkMarketingPublishJsons(path.join(ROOT, 'docs', '마케팅'), { root: ROOT });
  assert.ok(r.pubCount > 0, '게시결과.json이 하나 이상 있어야 한다');
  assert.deepEqual(r.problems, []);

  // 오디오청취.json · 화면글검사.json — 저장소의 모든 파일이 소비 코드가 읽는 모양을 갖췄다(records-check만 타므로 여기서 막는다).
  const marketingDir = path.join(ROOT, 'docs', '마케팅');
  for (const [filename, check] of [['오디오청취.json', checkAudioListenJson], ['화면글검사.json', checkScreenTextJson]]) {
    const problems = [];
    let count = 0;
    for (const ent of fs.readdirSync(marketingDir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const target = path.join(marketingDir, ent.name, '게시', filename);
      if (!fs.existsSync(target)) continue;
      count += 1;
      problems.push(...check(target, `${ent.name}/게시/${filename}`));
    }
    assert.ok(count > 0, `${filename}이 하나 이상 있어야 한다`);
    assert.deepEqual(problems, [], filename);
  }
});

test('③ 깨진 JSON · 복구 교착 없음 · 병합 곁가지 · 강제 push · 식별자 충돌 · 구 중지 기록 · 의무 합집합 우회가 모두 정확히 판정된다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-mkt-records-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const badLedger = path.join(dir, '손글씨이름_후보.json');
  fs.writeFileSync(badLedger, '{broken', 'utf8');
  assert.ok(checkHandwritingLedger(badLedger).some((p) => /JSON 파싱 실패/.test(p)));
  fs.writeFileSync(badLedger, JSON.stringify({ schema: 'v1', 후보: 'not-array', 반영이력: {} }), 'utf8');
  const ledgerErrs = checkHandwritingLedger(badLedger);
  assert.ok(ledgerErrs.some((p) => /후보 배열/.test(p)));
  assert.ok(ledgerErrs.some((p) => /반영이력이 배열이 아니다/.test(p)));

  // 오디오청취.json · 화면글검사.json 합성 검증 — 나쁜 예는 정상 예시에서 한 칸만 바꿔, 그 칸의 문제 하나만 나오는지 본다
  const audioFile = path.join(dir, '오디오청취.json');
  const okAudio = {
    도구: 'tools/lib/오디오청취관문.js',
    schemaVersion: 5,
    파일: { 'a.mp4': { 판정: '통과', sha256: 'a'.repeat(64), model: 'gemini-4-neon-medium', schemaVersion: 5, 기준지문: 'b'.repeat(64), 문제구간: [] } },
  };
  // 값이 undefined면 JSON에서 칸이 빠진다(누락)
  const audioWith = (칸) => ({ ...okAudio, 파일: { 'a.mp4': { ...okAudio.파일['a.mp4'], ...칸 } } });
  fs.writeFileSync(audioFile, '\uFEFF' + JSON.stringify(okAudio), 'utf8');
  assert.deepEqual(checkAudioListenJson(audioFile, 'bom'), [], 'BOM이 붙은 정상 오디오청취.json은 통과');
  for (const ok of [audioWith({ 판정: '불합격', 문제구간: [{ 시각: '0:05', 종류: '기계음 왜곡' }] }), audioWith({ 판정: '확인', 기준지문: '', 문제구간: undefined })]) {
    fs.writeFileSync(audioFile, JSON.stringify(ok), 'utf8');
    assert.deepEqual(checkAudioListenJson(audioFile, 'ok'), [], JSON.stringify(ok));
  }
  for (const [bad, re] of [
    [{ schemaVersion: 1, 파일: [] }, /파일이 객체가 아니다/],
    [{ schemaVersion: 1, 파일: null }, /파일이 객체가 아니다/],
    [audioWith({ 판정: '' }), /\.판정이/],
    [audioWith({ 판정: '통가' }), /\.판정이/],
    [audioWith({ sha256: undefined }), /\.sha256이/],
    [audioWith({ sha256: 'A'.repeat(64) }), /\.sha256이/],
    [audioWith({ model: undefined }), /\.model이/],
    [audioWith({ schemaVersion: undefined }), /\]\.schemaVersion이/],
    [audioWith({ 기준지문: undefined }), /\.기준지문이/],
    [audioWith({ 기준지문: 'b'.repeat(63) }), /\.기준지문이/],
    [audioWith({ 문제구간: '0:05' }), /문제구간이 배열이 아니다/],
    [audioWith({ 문제구간: [null] }), /문제구간에 시각 · 종류를 갖춘 객체가 아닌/],
    [audioWith({ 문제구간: [{ 시각: '0:05' }] }), /문제구간에/],
    [audioWith({ 문제구간: [{ 종류: '기계음 왜곡' }] }), /문제구간에/],
    [{ schemaVersion: 1, 파일: { 'a.mp4': '통과' } }, /객체가 아니다/],
    [{ schemaVersion: 0, 파일: {} }, /schemaVersion/],
    [{ schemaVersion: -1, 파일: {} }, /schemaVersion/],
  ]) {
    fs.writeFileSync(audioFile, JSON.stringify(bad), 'utf8');
    const 문제 = checkAudioListenJson(audioFile, 'bad');
    assert.equal(문제.length, 1, `${JSON.stringify(bad)} → ${문제.join(' / ')}`);
    assert.match(문제[0], re);
  }

  const screenFile = path.join(dir, '화면글검사.json');
  const okScreenRow = { 바이트: 1024, 해시: 'a'.repeat(40), 도구: '0123456789ab', 원본: '0123456789abcdef', 조건: '0123456789ab' };
  const writeScreen = (결과, 행 = {}, 앞 = '') => fs.writeFileSync(screenFile, 앞 + JSON.stringify({ 'a.mp4': { ...okScreenRow, 결과, ...행 } }), 'utf8');
  const okResult = { 걸림: [{ 항목: '머묾' }], 시간표: [['안녕', 0.2, 2.0]], 자막튐: [{ 초: 1.5, 앞y: 1200, y: 1400 }], 끝글: ['끝', 8.0, 2.0] };
  for (const [결과, 행] of [
    [okResult],
    [okResult, { 원본: null }],
    [{ 걸림: [], 시간표: [], 끝글: null }],
    [{ 못잼: 'Remotion 원본(remotion/src/index.*)이 없다' }, { 원본: null }],
  ]) {
    writeScreen(결과, 행);
    assert.deepEqual(checkScreenTextJson(screenFile, 's'), [], JSON.stringify([결과, 행]));
  }
  for (const [결과, 행, re] of [
    [null, {}, /결과가 객체가 아니다/],
    [{ 걸림: null }, {}, /걸림이 배열이 아니다/],
    [{ 걸림: [null] }, {}, /걸림에 객체가 아닌/],
    [{ ...okResult, 시간표: 'x' }, {}, /시간표가 배열이 아니다/],
    [{ ...okResult, 시간표: [null] }, {}, /시간표에/],
    [{ ...okResult, 자막튐: 'x' }, {}, /자막튐이 배열이 아니다/],
    [{ ...okResult, 자막튐: [null] }, {}, /자막튐에/],
    [{ ...okResult, 끝글: ['only'] }, {}, /끝글이/],
    [{ 못잼: '렌더 시간 초과' }, {}, /못잼이/],
    [{ 못잼: true }, {}, /못잼이/],
    [okResult, { 해시: undefined }, /\.해시가/],
    [okResult, { 해시: 'x' }, /\.해시가/],
    [okResult, { 바이트: -1 }, /\.바이트가/],
    [okResult, { 도구: '' }, /\.도구가/],
    [okResult, { 조건: undefined }, /\.조건이/],
    [okResult, { 원본: 123 }, /\.원본이/],
    [{ ...okResult, 시간표: [['안녕', '0.2', 2.0]] }, {}, /시간표에/],
    [{ ...okResult, 끝글: ['끝', '8초', 2] }, {}, /끝글이/],
    [{ ...okResult, 자막튐: [{ 초: '1.5', 앞y: 1200, y: 1400 }] }, {}, /자막튐에/],
    [okResult, { 도구: 'x' }, /\.도구가/],
    [okResult, { 조건: 'x' }, /\.조건이/],
    [okResult, { 원본: 'x' }, /\.원본이/],
  ]) {
    writeScreen(결과, 행);
    const 문제 = checkScreenTextJson(screenFile, 's');
    assert.equal(문제.length, 1, `${JSON.stringify([결과, 행])} → ${문제.join(' / ')}`);
    assert.match(문제[0], re);
  }
  // 소비 코드(화면글관문.js cached)가 BOM을 벗기지 않으니 BOM이 붙은 기록은 못 읽는 기록이다
  writeScreen(okResult, {}, '\uFEFF');
  assert.ok(checkScreenTextJson(screenFile, 's').some((p) => /JSON 파싱 실패/.test(p)), 'BOM이 붙은 화면글검사.json 차단');

  // 채널성과.md 전수 검증
  const sampleLedger = path.join(dir, '채널성과.jsonl');
  fs.writeFileSync(sampleLedger, [
    JSON.stringify({ kind: 'account', account: 'lab-youtube', date: '2026-12-09', followers: 10, posts: 3, views: 500 }),
    JSON.stringify({ kind: 'consult', period: '2026-11-01~2026-11-30', counts: { 페이스북: 2 } }),
  ].join('\n') + '\n', 'utf8');
  const sampleAccountsFile = path.join(dir, 'sns-계정.json');
  fs.writeFileSync(sampleAccountsFile, JSON.stringify({
    accounts: {
      'lab-youtube': { brand: 'LAB', platform: 'youtube', handle: '@lab' },
      'lab-unmeasured': { brand: 'LAB', platform: 'instagram', handle: '@lab_ig' },
    },
  }), 'utf8');
  const validSummary = 채널성과.summarize({
    accounts: 채널성과.loadAccounts(sampleAccountsFile),
    ledger: 채널성과.readLedger(sampleLedger),
    today: '2026-12-09',
  });
  const summaryPath = path.join(dir, '채널성과.md');
  fs.writeFileSync(summaryPath, validSummary, 'utf8');
  assert.deepEqual(checkChannelSummary(summaryPath, { ledgerFile: sampleLedger, accountsFile: sampleAccountsFile }), []);
  assert.ok(checkChannelSummary(summaryPath, { ledgerFile: path.join(dir, 'missing.jsonl') }).some((p) => /원장 파일이 없다/.test(p)));

  fs.writeFileSync(summaryPath, validSummary.replace('| 10 | — | 3 | 500 | 2026-12-09 |', '|  | — | 3 | 500 |  |'), 'utf8');
  assert.ok(checkChannelSummary(summaryPath, { ledgerFile: sampleLedger, accountsFile: sampleAccountsFile }).some((p) => /빈 칸|수치가 원장과 다르다/.test(p)));
  fs.writeFileSync(summaryPath, validSummary.replace('| 10 | — | 3 | 500 | 2026-12-09 |', '| 999 | — | 3 | 500 | 2026-12-09 |'), 'utf8');
  assert.ok(checkChannelSummary(summaryPath, { ledgerFile: sampleLedger, accountsFile: sampleAccountsFile }).some((p) => /수치가 원장과 다르다/.test(p)));

  const fakeAccRow = '| LAB | YouTube @fake | 777 | — | 1 | 1 | 2026-12-09 | 자동 · `ghost-key` |';
  fs.writeFileSync(summaryPath, validSummary.replace('|---|---|---|---|---|---|---|---|', '|---|---|---|---|---|---|---|---|\n' + fakeAccRow), 'utf8');
  assert.ok(checkChannelSummary(summaryPath, { ledgerFile: sampleLedger, accountsFile: sampleAccountsFile }).some((p) => /목록에 없는 계정 키.*ghost-key/.test(p)));

  fs.writeFileSync(summaryPath, validSummary.replace('| 아직 안 잼 | — | — | — | — |', '| 500 | — | 1 | 1 | 2026-12-09 |'), 'utf8');
  assert.ok(checkChannelSummary(summaryPath, { ledgerFile: sampleLedger, accountsFile: sampleAccountsFile }).some((p) => /수치가 원장과 다르다\(lab-unmeasured\)/.test(p)));

  const dupAccRow = '| LAB | YouTube @lab | 999 | — | 3 | 500 | 2026-12-09 | 자동 · `lab-youtube` |';
  fs.writeFileSync(summaryPath, validSummary.replace('|---|---|---|---|---|---|---|---|', '|---|---|---|---|---|---|---|---|\n' + dupAccRow), 'utf8');
  assert.ok(checkChannelSummary(summaryPath, { ledgerFile: sampleLedger, accountsFile: sampleAccountsFile }).some((p) => /중복된 계정 키.*lab-youtube/.test(p)));

  const consultRowMatch = validSummary.match(/^\| 2026-11-01~2026-11-30 \|.*$/m);
  assert.ok(consultRowMatch);
  const dupConsultRow = consultRowMatch[0].replace('| 2 이상 |', '| 99 이상 |');
  fs.writeFileSync(summaryPath, validSummary.replace(consultRowMatch[0], dupConsultRow + '\n' + consultRowMatch[0]), 'utf8');
  assert.ok(checkChannelSummary(summaryPath, { ledgerFile: sampleLedger, accountsFile: sampleAccountsFile }).some((p) => /중복된 기간 행.*2026-11-01~2026-11-30/.test(p)));
  fs.writeFileSync(summaryPath, validSummary.replace(consultRowMatch[0], '| 2026-11-01~2026-11-30 |'), 'utf8');
  assert.ok(checkChannelSummary(summaryPath, { ledgerFile: sampleLedger, accountsFile: sampleAccountsFile }).some((p) => /열 수가 13이 아니다/.test(p)));
  fs.writeFileSync(summaryPath, validSummary.replace('| 2 이상 |', '| 99 이상 |'), 'utf8');
  assert.ok(checkChannelSummary(summaryPath, { ledgerFile: sampleLedger, accountsFile: sampleAccountsFile }).some((p) => /상담 신청 표 값이 원장과 다르다/.test(p)));
  fs.writeFileSync(summaryPath, validSummary.replace(/## 아직 못 재는 것[\s\S]*$/, '## 아직 못 재는 것\n'), 'utf8');
  assert.ok(checkChannelSummary(summaryPath, { ledgerFile: sampleLedger, accountsFile: sampleAccountsFile }).some((p) => /아직 못 재는 것.*본문이 비어 있다/.test(p)));

  // 게시결과 · 작업실 정본 및 DM 원고 연결 검증
  const mktRoot = path.join(dir, 'repo_pub');
  const mkt = path.join(mktRoot, 'docs', '마케팅');
  const put = (ep, relUnderEp, content) => {
    const file = path.join(mkt, ep, relUnderEp);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content, 'utf8');
  };
  put('ep_null_json', '게시/게시결과.json', 'null');
  put('ep_broken_json', '게시/게시결과.json', '{"판": [}');
  put('ep_broken_json', '게시/작업실.json', '[]');
  put('ep_empty_obj', '게시/게시결과.json', '{}');
  put('ep_empty_obj', '게시/작업실.json', '{}');
  put('ep_legacy_null', '게시/게시결과.json', JSON.stringify({ _설명: '게시 결과', 채널: { youtube: null } }));
  put('ep_bad_rows', '게시/게시결과.json', JSON.stringify({ 판: [null, { 계정: 'ig' }] }));
  put('ep_bad_rows', '게시/작업실.json', JSON.stringify({ 작업실: 'https://w', postId: 'p1', 판: [{}] }));
  put('ep_dm_mismatch', '게시/준비.json', JSON.stringify({ 판: [{ 계정: 'yuhobuilds-instagram', 원고: 'docs/마케팅/ep_dm_mismatch/게시/01-ig/원고.json' }] }));
  put('ep_dm_mismatch', '게시/01-ig/원고.json', JSON.stringify({ dm: { keyword: 'PDF' } }));
  put('ep_dm_mismatch', '게시/게시결과.json', JSON.stringify({
    판: [{ 계정: 'yuhobuilds-instagram', 상태: '게시됨', 편ID: 'ep_dm_mismatch', 플랫폼: 'instagram', 게시물ID: 'DgNDlDdPz79', 주소: 'https://www.instagram.com/reel/DgPoYb0zGay/' }],
  }));
  put('ep_dm_wrong_plat', '게시/준비.json', JSON.stringify({ 판: [{ 계정: 'yuhobuilds-instagram', 원고: 'docs/마케팅/ep_dm_wrong_plat/게시/01-ig/원고.json' }] }));
  put('ep_dm_wrong_plat', '게시/01-ig/원고.json', JSON.stringify({ dm: { keyword: 'PDF' } }));
  put('ep_dm_wrong_plat', '게시/게시결과.json', JSON.stringify({
    판: [{ 계정: 'yuhobuilds-instagram', 상태: '게시됨', 편ID: 'ep_dm_wrong_plat', 플랫폼: 'youtube', 게시물ID: 'DmPlat123', 주소: 'https://www.instagram.com/reel/DmPlat123/' }],
  }));
  put('ep_dup_a', '게시/게시결과.json', JSON.stringify({
    판: [{ 계정: 'yuhobuilds-instagram', 상태: '게시됨', 편ID: 'ep_dup_a', 플랫폼: 'instagram', 게시물ID: 'SameReel123', 주소: 'https://www.instagram.com/reel/SameReel123/' }],
  }));
  put('ep_dup_b', '게시/게시결과.json', JSON.stringify({
    판: [{ 계정: 'yuhobuilds-instagram', 상태: '게시됨', 편ID: 'ep_dup_b', 플랫폼: 'instagram', 게시물ID: 'SameReel123', 주소: 'https://www.instagram.com/reel/SameReel123/' }],
  }));
  put('ep_valid', '게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'ig', 상태: '게시됨', 편ID: 'ep_valid' }] }));
  put('ep_valid', '게시/작업실.json', JSON.stringify({ 실패: { 이유: '확인 실패' } }));
  const checked = checkMarketingPublishJsons(mkt, { root: mktRoot });
  assert.ok(checked.problems.some((p) => /ep_null_json\/게시\/게시결과\.json: 루트가 JSON 객체가 아니다/.test(p)));
  assert.ok(checked.problems.some((p) => /ep_broken_json\/게시\/게시결과\.json: JSON 파싱 실패/.test(p)));
  assert.ok(checked.problems.some((p) => /ep_broken_json\/게시\/작업실\.json: 루트가 JSON 객체가 아니다/.test(p)));
  assert.ok(checked.problems.some((p) => /ep_empty_obj\/게시\/게시결과\.json: 빈 객체/.test(p)));
  assert.ok(checked.problems.some((p) => /ep_empty_obj\/게시\/작업실\.json: postId/.test(p)));
  assert.ok(checked.problems.some((p) => /ep_legacy_null\/게시\/게시결과\.json 채널\.youtube/.test(p)));
  assert.ok(checked.problems.some((p) => /ep_bad_rows\/게시\/게시결과\.json 판\[0\]: 행이 JSON 객체가 아니다/.test(p)));
  assert.ok(checked.problems.some((p) => /ep_bad_rows\/게시\/게시결과\.json 판\[1\]: 상태 또는 풀림/.test(p)));
  assert.ok(checked.problems.some((p) => /ep_bad_rows\/게시\/작업실\.json 판\[0\]: 계정/.test(p)));
  assert.ok(checked.problems.some((p) => /ep_dm_mismatch\/게시\/게시결과\.json.*DgPoYb0zGay.*DgNDlDdPz79/.test(p)));
  assert.ok(checked.problems.some((p) => /ep_dm_wrong_plat\/게시\/게시결과\.json: 릴스 DM 계정\(yuhobuilds-instagram\)의 플랫폼이 instagram이 아니다/.test(p)));
  assert.ok(checked.problems.some((p) => /ep_dup_b\/게시\/게시결과\.json.*SameReel123.*중복/.test(p)));
  assert.equal(checked.problems.some((p) => /ep_valid/.test(p)), false);

  // 의무 합집합 전수 검증(선형 A→B→C + GA5 깨진 JSON 복구 + GA6 구 중지 파일 + GA7 식별자 충돌 + GA4 병합 두 번째 부모 + GA3 강제 push prevTips)
  const gitRepo = path.join(dir, 'repo');
  fs.mkdirSync(gitRepo, { recursive: true });
  const writeRepo = (rel, content) => {
    const abs = path.join(gitRepo, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  };
  const git = (...args) => {
    const r = spawnSync('git', args, { cwd: gitRepo, encoding: 'utf8', windowsHide: true });
    assert.equal(r.status, 0, `git ${args.join(' ')} failed: ${r.stderr}`);
    return r.stdout.trim();
  };
  git('init');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');

  // Commit A (base)
  writeRepo('docs/_ops/채널성과.jsonl', JSON.stringify({ kind: 'account', account: 'lab-youtube', date: '2026-12-09', followers: 1 }) + '\n');
  writeRepo('docs/마케팅/ep_move_a/기획.md', '# a\n');
  writeRepo('docs/마케팅/ep_move_a/게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'ig', 상태: '게시됨', 편ID: 'ep_move_a', 주소: 'https://www.instagram.com/reel/AAA111/', 게시물ID: 'AAA111' }] }));
  writeRepo('docs/마케팅/ep_move_b/기획.md', '# b\n');
  writeRepo('docs/마케팅/ep_mid_add_del/기획.md', '# mid\n');
  writeRepo('docs/마케팅/ep_mid_studio/기획.md', '# mid studio\n');
  writeRepo('docs/마케팅/ep_mid_studio/게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'yt', 상태: '게시됨', 원고ID: 'post-mid' }] }));
  writeRepo('docs/마케팅/ep_mid_studio/게시/작업실.json', JSON.stringify({ 작업실: 'https://w', postId: 'post-mid', 판: [{ 계정: 'yt' }] }));
  writeRepo('docs/마케팅/ep_old_receipt/기획.md', '# old receipt\n');
  writeRepo('docs/마케팅/ep_old_receipt/게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'ig', 상태: '게시됨' }] }));
  writeRepo('docs/마케팅/ep_old_receipt/게시/작업실.json', JSON.stringify({ 작업실: 'https://w', postId: 'post-new', 판: [{ 계정: 'ig' }] }));
  writeRepo('docs/마케팅/ep_partial_cancel/기획.md', '# partial cancel\n');
  writeRepo('docs/마케팅/ep_partial_cancel/게시/작업실_취소_20261209.json', JSON.stringify({ postId: 'post-pc', 판: [{ 계정: 'yt' }] }));
  writeRepo('docs/마케팅/ep_partial_cancel/게시/작업실.json', JSON.stringify({ 작업실: 'https://w', postId: 'post-pc', 판: [{ 계정: 'yt' }, { 계정: 'ig' }] }));
  writeRepo('docs/마케팅/ep_hybrid_fail/기획.md', '# hybrid fail\n');
  writeRepo('docs/마케팅/ep_hybrid_fail/게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'yt', 상태: '게시됨' }] }));
  writeRepo('docs/마케팅/ep_hybrid_fail/게시/작업실.json', JSON.stringify({ 작업실: 'https://w', postId: 'post-hyb', 판: [{ 계정: 'ig' }], 실패: { 이유: '부분 실패' } }));
  writeRepo('docs/마케팅/ep_dm_drop_row/기획.md', '# dm drop row\n');
  writeRepo('docs/마케팅/ep_dm_drop_row/게시/게시결과.json', JSON.stringify({
    판: [
      { 계정: 'yuhobuilds-instagram', 상태: '게시됨', 편ID: 'ep_dm_drop_row', 플랫폼: 'instagram', 게시물ID: 'DropReel1', 주소: 'https://www.instagram.com/reel/DropReel1/' },
      { 계정: 'yuhobuilds-youtube', 상태: '게시됨', 편ID: 'ep_dm_drop_row', 플랫폼: 'youtube', 게시물ID: 'DropYt12345', 주소: 'https://www.youtube.com/watch?v=DropYt12345' },
    ],
  }));
  writeRepo('docs/마케팅/ep_del_recreate/기획.md', '# del recreate\n');
  writeRepo('docs/마케팅/ep_del_recreate/게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'ig', 상태: '게시됨', 게시물ID: 'Rec111', 주소: 'https://www.instagram.com/reel/Rec111/' }] }));
  writeRepo('docs/마케팅/ep_swap_cancel/기획.md', '# swap cancel\n');
  writeRepo('docs/마케팅/ep_swap_cancel/게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'ig', 상태: '게시됨', 게시물ID: 'Swp111', 주소: 'https://www.instagram.com/reel/Swp111/' }] }));
  writeRepo('docs/마케팅/ep_swap_id/기획.md', '# swap id\n');
  writeRepo('docs/마케팅/ep_swap_id/게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'ig', 상태: '게시됨', 게시물ID: 'Orig222', 주소: 'https://www.instagram.com/reel/Orig222/' }] }));
  writeRepo('docs/마케팅/ep_drop_second_pub/기획.md', '# drop second\n');
  writeRepo('docs/마케팅/ep_drop_second_pub/게시/게시결과.json', JSON.stringify({
    판: [{ 계정: 'ig', 상태: '게시됨', 게시물ID: 'First333', 주소: 'https://www.instagram.com/reel/First333/' }],
    추가게시: [{ 계정: 'ig', 상태: '게시됨', 게시물ID: 'Second444', 주소: 'https://www.instagram.com/reel/Second444/' }],
  }));
  writeRepo('docs/마케팅/ep_stub_overwrite/기획.md', '# stub overwrite\n');
  writeRepo('docs/마케팅/ep_stub_overwrite/게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'ig', 상태: '게시됨' }] }));
  writeRepo('docs/마케팅/ep_stub_overwrite/게시/작업실.json', JSON.stringify({ 작업실: 'https://w', postId: 'post-stub', 판: [{ 계정: 'ig' }] }));
  writeRepo('docs/마케팅/ep_strip_account/기획.md', '# strip account\n');
  writeRepo('docs/마케팅/ep_strip_account/게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'yt', 상태: '게시됨', 원고ID: 'post-strip' }] }));
  writeRepo('docs/마케팅/ep_strip_account/게시/작업실.json', JSON.stringify({ 작업실: 'https://w', postId: 'post-strip', 판: [{ 계정: 'yt' }, { 계정: 'ig' }] }));
  // GA7 · GA13: 원고ID 충돌(작업 일치) · 작업 충돌(원고ID 일치)
  writeRepo('docs/마케팅/ep_conflict_post/기획.md', '# conflict post\n');
  writeRepo('docs/마케팅/ep_conflict_post/게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'ig', 상태: '게시됨', 원고ID: 'post-OLD', 작업: 'job-SAME' }] }));
  writeRepo('docs/마케팅/ep_conflict_post/게시/작업실.json', JSON.stringify({ 작업실: 'https://w', postId: 'post-NEW', 판: [{ 계정: 'ig', 작업: 'job-SAME' }] }));
  writeRepo('docs/마케팅/ep_conflict_job/기획.md', '# conflict job\n');
  writeRepo('docs/마케팅/ep_conflict_job/게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'ig', 상태: '게시됨', 원고ID: 'post-SAME', 작업: 'job-OLD' }] }));
  writeRepo('docs/마케팅/ep_conflict_job/게시/작업실.json', JSON.stringify({ 작업실: 'https://w', postId: 'post-SAME', 판: [{ 계정: 'ig', 작업: 'job-NEW' }] }));
  // GA5: 중간 커밋에서 깨진 JSON으로 망가졌다가 복원되는 정상 복구 사례
  const recoverPubJson = JSON.stringify({ 판: [{ 계정: 'ig', 상태: '게시됨', 게시물ID: 'Keep555', 주소: 'https://www.instagram.com/reel/Keep555/' }] });
  const recoverStudioJson = JSON.stringify({ 작업실: 'https://w', postId: 'post-rec', 판: [{ 계정: 'ig' }] });
  writeRepo('docs/마케팅/ep_recover_ok/기획.md', '# recover ok\n');
  writeRepo('docs/마케팅/ep_recover_ok/게시/게시결과.json', recoverPubJson);
  writeRepo('docs/마케팅/ep_recover_ok/게시/작업실.json', recoverStudioJson);
  // GA6: 과거 중지 파일 수정/되돌리기 뒤 새 예약 생성 → 삭제 우회 차단
  writeRepo('docs/마케팅/ep_stale_stop/기획.md', '# stale stop\n');
  writeRepo('docs/마케팅/ep_stale_stop/게시/작업실_자동등록중지.json', JSON.stringify({ 중지: true, 시각: '2026-11-01T00:00:00Z' }));
  // 정상 허용 4갈래: 전체 게시 완료(ep_done), 전 계정 취소 파일(ep_cancel_ok), 혼합 근거 yt게시+ig취소(ep_mixed_ok), 순수 실패 스텁+영수증(ep_failstub_ok)
  // GA6 · GA8: 작업실_자동등록중지.json 단독(취소 파일 없음)은 활성 예약이든 실패 스텁이든 삭제 근거가 되지 않는다.
  writeRepo('docs/마케팅/ep_done/기획.md', '# done\n');
  writeRepo('docs/마케팅/ep_done/게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'yt', 상태: '게시됨', 원고ID: 'post-done' }, { 계정: 'ig', 상태: '게시됨', 원고ID: 'post-done' }] }));
  writeRepo('docs/마케팅/ep_done/게시/작업실.json', JSON.stringify({ 작업실: 'https://w', postId: 'post-done', 판: [{ 계정: 'yt' }, { 계정: 'ig' }] }));
  writeRepo('docs/마케팅/ep_cancel_ok/기획.md', '# cancel ok\n');
  writeRepo('docs/마케팅/ep_cancel_ok/게시/작업실.json', JSON.stringify({ 작업실: 'https://w', postId: 'post-cok', 판: [{ 계정: 'yt', 작업: 'j1' }, { 계정: 'ig', 작업: 'j2' }] }));
  writeRepo('docs/마케팅/ep_mixed_ok/기획.md', '# mixed ok\n');
  writeRepo('docs/마케팅/ep_mixed_ok/게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'yt', 상태: '게시됨', 원고ID: 'post-mix' }] }));
  writeRepo('docs/마케팅/ep_mixed_ok/게시/작업실.json', JSON.stringify({ 작업실: 'https://w', postId: 'post-mix', 판: [{ 계정: 'yt' }, { 계정: 'ig' }] }));
  writeRepo('docs/마케팅/ep_stop_only_blocked/기획.md', '# stop only blocked\n');
  writeRepo('docs/마케팅/ep_stop_only_blocked/게시/작업실.json', JSON.stringify({ 작업실: 'https://w', postId: 'post-sob', 판: [{ 계정: 'yt' }] }));
  writeRepo('docs/마케팅/ep_failstub_stop_blocked/기획.md', '# failstub stop blocked\n');
  writeRepo('docs/마케팅/ep_failstub_stop_blocked/게시/작업실_자동등록중지.json', JSON.stringify({ 중지: true, 시각: '2026-11-01T00:00:00Z' }));
  writeRepo('docs/마케팅/ep_failstub_stop_blocked/게시/작업실.json', JSON.stringify({ 실패: { 이유: '새 실패 기록' } }));
  writeRepo('docs/마케팅/ep_failstub_ok/기획.md', '# failstub ok\n');
  writeRepo('docs/마케팅/ep_failstub_ok/게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'yt', 상태: '게시됨' }] }));
  writeRepo('docs/마케팅/ep_failstub_ok/게시/작업실.json', JSON.stringify({ 실패: { 이유: '초기 등록 실패' } }));
  git('add', '.');
  git('commit', '-m', 'A: init');
  const shaA = git('rev-parse', 'HEAD');

  // Commit B: 중간 커밋 (깨진 JSON 주입 + 구 중지 파일 수정 + 스텁 덮어쓰기 + 계정 빼기)
  writeRepo('docs/마케팅/ep_mid_add_del/게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'ig', 상태: '게시됨' }] }));
  writeRepo('docs/마케팅/ep_mid_studio/게시/작업실.json', JSON.stringify({ 작업실: 'https://w', postId: 'post-mid', 판: [{ 계정: 'yt' }, { 계정: 'ig' }] }));
  fs.rmSync(path.join(gitRepo, 'docs/마케팅/ep_del_recreate/게시/게시결과.json'));
  writeRepo('docs/마케팅/ep_stub_overwrite/게시/작업실.json', JSON.stringify({ 실패: { 이유: '가짜 실패 스텁 덮어쓰기' } }));
  writeRepo('docs/마케팅/ep_strip_account/게시/작업실.json', JSON.stringify({ 작업실: 'https://w', postId: 'post-strip', 판: [{ 계정: 'yt' }] }));
  writeRepo('docs/마케팅/ep_recover_ok/게시/게시결과.json', '{broken json');
  writeRepo('docs/마케팅/ep_recover_ok/게시/작업실.json', '{broken json');
  writeRepo('docs/마케팅/ep_stale_stop/게시/작업실_자동등록중지.json', JSON.stringify({ 중지: true, 시각: '2026-11-02T00:00:00Z' }));
  git('add', '-A');
  git('commit', '-m', 'B: mid changes');
  const shaB = git('rev-parse', 'HEAD');

  // Fable P1-3 분할 push 검증
  const midErrs = checkDeletedMarketingRecords({ root: gitRepo, base: shaA, head: shaB });
  assert.ok(midErrs.some((p) => /ep_stub_overwrite.*ig\(post-stub\)/.test(p)));
  assert.ok(midErrs.some((p) => /ep_strip_account.*ig\(post-strip\)/.test(p)));

  // Commit B2 (GA6): 구 중지 파일 되돌린 뒤 새 예약(post-stale) 추가
  writeRepo('docs/마케팅/ep_stale_stop/게시/작업실_자동등록중지.json', JSON.stringify({ 중지: true, 시각: '2026-11-01T00:00:00Z' }));
  git('add', '-A');
  git('commit', '-m', 'B2: revert stale stop');
  writeRepo('docs/마케팅/ep_stale_stop/게시/작업실.json', JSON.stringify({ 작업실: 'https://w', postId: 'post-stale', 판: [{ 계정: 'ig' }] }));
  git('add', '-A');
  git('commit', '-m', 'B3: new booking after stale stop');

  // Commit C (최종 HEAD)
  fs.rmSync(path.join(gitRepo, 'docs/_ops/채널성과.jsonl'));
  fs.mkdirSync(path.join(gitRepo, 'docs/마케팅/ep_move_b/게시'), { recursive: true });
  fs.renameSync(
    path.join(gitRepo, 'docs/마케팅/ep_move_a/게시/게시결과.json'),
    path.join(gitRepo, 'docs/마케팅/ep_move_b/게시/게시결과.json'),
  );
  fs.rmSync(path.join(gitRepo, 'docs/마케팅/ep_mid_add_del/게시/게시결과.json'));
  fs.rmSync(path.join(gitRepo, 'docs/마케팅/ep_mid_studio/게시/작업실.json'));
  fs.rmSync(path.join(gitRepo, 'docs/마케팅/ep_old_receipt/게시/작업실.json'));
  fs.rmSync(path.join(gitRepo, 'docs/마케팅/ep_partial_cancel/게시/작업실.json'));
  fs.rmSync(path.join(gitRepo, 'docs/마케팅/ep_hybrid_fail/게시/작업실.json'));
  fs.rmSync(path.join(gitRepo, 'docs/마케팅/ep_conflict_post/게시/작업실.json'));
  fs.rmSync(path.join(gitRepo, 'docs/마케팅/ep_conflict_job/게시/작업실.json'));
  fs.rmSync(path.join(gitRepo, 'docs/마케팅/ep_stale_stop/게시/작업실.json'));
  writeRepo('docs/마케팅/ep_dm_drop_row/게시/게시결과.json', JSON.stringify({
    판: [{ 계정: 'yuhobuilds-youtube', 상태: '게시됨', 편ID: 'ep_dm_drop_row', 플랫폼: 'youtube', 게시물ID: 'DropYt12345', 주소: 'https://www.youtube.com/watch?v=DropYt12345' }],
  }));
  writeRepo('docs/마케팅/ep_del_recreate/게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'ig', 상태: '예약됨' }] }));
  writeRepo('docs/마케팅/ep_swap_cancel/게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'ig', 상태: '취소됨' }] }));
  writeRepo('docs/마케팅/ep_swap_id/게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'ig', 상태: '게시됨', 게시물ID: 'Fake999', 주소: 'https://www.instagram.com/reel/Fake999/' }] }));
  writeRepo('docs/마케팅/ep_drop_second_pub/게시/게시결과.json', JSON.stringify({
    판: [{ 계정: 'ig', 상태: '게시됨', 게시물ID: 'First333', 주소: 'https://www.instagram.com/reel/First333/' }],
  }));
  fs.rmSync(path.join(gitRepo, 'docs/마케팅/ep_stub_overwrite/게시/작업실.json'));
  fs.rmSync(path.join(gitRepo, 'docs/마케팅/ep_strip_account/게시/작업실.json'));
  // GA5: 깨진 JSON 원상 복구
  writeRepo('docs/마케팅/ep_recover_ok/게시/게시결과.json', recoverPubJson);
  writeRepo('docs/마케팅/ep_recover_ok/게시/작업실.json', recoverStudioJson);
  // 정상 허용 4갈래 + GA6/GA8 중지 파일 단독 차단 2건
  fs.rmSync(path.join(gitRepo, 'docs/마케팅/ep_done/게시/작업실.json'));
  writeRepo('docs/마케팅/ep_cancel_ok/게시/작업실_취소_2026-12-09.json', JSON.stringify({ postId: 'post-cok', 판: [{ 계정: 'yt', 작업: 'j1' }, { 계정: 'ig', 작업: 'j2' }] }));
  fs.rmSync(path.join(gitRepo, 'docs/마케팅/ep_cancel_ok/게시/작업실.json'));
  writeRepo('docs/마케팅/ep_mixed_ok/게시/작업실_취소_2026-12-09.json', JSON.stringify({ postId: 'post-mix', 판: [{ 계정: 'ig' }] }));
  fs.rmSync(path.join(gitRepo, 'docs/마케팅/ep_mixed_ok/게시/작업실.json'));
  writeRepo('docs/마케팅/ep_stop_only_blocked/게시/작업실_자동등록중지.json', JSON.stringify({ 중지: true, 시각: '2026-12-09T10:00:00Z' }));
  fs.rmSync(path.join(gitRepo, 'docs/마케팅/ep_stop_only_blocked/게시/작업실.json'));
  fs.rmSync(path.join(gitRepo, 'docs/마케팅/ep_failstub_stop_blocked/게시/작업실.json'));
  fs.rmSync(path.join(gitRepo, 'docs/마케팅/ep_failstub_ok/게시/작업실.json'));
  git('add', '-A');
  git('commit', '-m', 'C: deletions and edits');
  const shaC = git('rev-parse', 'HEAD');

  const delErrs = checkDeletedMarketingRecords({ root: gitRepo, base: shaA, head: shaC });
  assert.ok(delErrs.some((p) => /단독 삭제 금지.*채널성과\.jsonl/.test(p)));
  assert.ok(delErrs.some((p) => /단독 삭제 금지.*ep_move_a\/게시\/게시결과\.json/.test(p)));
  assert.ok(delErrs.some((p) => /단독 삭제 금지.*ep_mid_add_del\/게시\/게시결과\.json/.test(p)));
  assert.ok(delErrs.some((p) => /ep_mid_studio\/게시\/작업실\.json.*ig\(post-mid\)/.test(p)));
  assert.ok(delErrs.some((p) => /ep_old_receipt\/게시\/작업실\.json.*ig\(post-new\)/.test(p)));
  assert.ok(delErrs.some((p) => /ep_partial_cancel\/게시\/작업실\.json.*ig\(post-pc\)/.test(p)));
  assert.ok(delErrs.some((p) => /ep_hybrid_fail\/게시\/작업실\.json.*ig\(post-hyb\)/.test(p)));
  assert.ok(delErrs.some((p) => /ep_conflict_post\/게시\/작업실\.json.*ig\(post-NEW\)/.test(p)), 'GA7: 원고ID 충돌 차단');
  assert.ok(delErrs.some((p) => /ep_conflict_job\/게시\/작업실\.json.*ig\(post-SAME\)/.test(p)), 'GA7: 작업 충돌 차단');
  assert.ok(delErrs.some((p) => /ep_stale_stop\/게시\/작업실\.json.*ig\(post-stale\)/.test(p)), 'GA6: 과거 중지 파일 복원으로 새 예약 삭제 우회 차단');
  assert.ok(delErrs.some((p) => /ep_stop_only_blocked\/게시\/작업실\.json.*yt\(post-sob\)/.test(p)), 'GA6: 취소 파일 없이 중지 파일 단독 삭제 차단');
  assert.ok(delErrs.some((p) => /단독 삭제 금지.*ep_failstub_stop_blocked\/게시\/작업실\.json/.test(p)), 'GA8: 구 중지 파일만 있는 실패 스텁 단독 삭제 차단');
  assert.ok(delErrs.some((p) => /이미 게시된 영수증 행 삭제·변조 금지.*ep_dm_drop_row.*yuhobuilds-instagram/.test(p)));
  assert.ok(delErrs.some((p) => /이미 게시된 영수증 행 삭제·변조 금지.*ep_del_recreate.*Rec111/.test(p)));
  assert.ok(delErrs.some((p) => /이미 게시된 영수증 행 삭제·변조 금지.*ep_swap_cancel.*Swp111/.test(p)));
  assert.ok(delErrs.some((p) => /이미 게시된 영수증 행 삭제·변조 금지.*ep_swap_id.*Orig222/.test(p)));
  assert.ok(delErrs.some((p) => /이미 게시된 영수증 행 삭제·변조 금지.*ep_drop_second_pub.*Second444/.test(p)));
  assert.ok(delErrs.some((p) => /ep_stub_overwrite\/게시\/작업실\.json.*ig\(post-stub\)/.test(p)));
  assert.ok(delErrs.some((p) => /ep_strip_account\/게시\/작업실\.json.*ig\(post-strip\)/.test(p)));

  // GA5 + 정상 허용 5갈래: 깨진 JSON 원상 복구(ep_recover_ok) 포함 모두 통과 확인
  for (const okEp of ['ep_done', 'ep_cancel_ok', 'ep_mixed_ok', 'ep_failstub_ok', 'ep_recover_ok']) {
    assert.equal(delErrs.some((p) => p.includes(okEp)), false, `${okEp} 정상 종료·복구는 허용해야 한다`);
  }

  // GA4 · GA10 · GA11 + GA3: 병합 두 번째 부모 이력(곁가지 추가→삭제)과 강제 push(prevTips) 우회 차단 검증
  const mergeRepo = path.join(dir, 'merge_repo');
  fs.mkdirSync(mergeRepo, { recursive: true });
  const writeM = (rel, content) => {
    const abs = path.join(mergeRepo, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  };
  const gitM = (...args) => {
    const r = spawnSync('git', args, { cwd: mergeRepo, encoding: 'utf8', windowsHide: true });
    assert.equal(r.status, 0, `gitM ${args.join(' ')} failed: ${r.stderr}`);
    return r.stdout.trim();
  };
  gitM('init');
  gitM('config', 'user.email', 'test@example.com');
  gitM('config', 'user.name', 'Test');
  writeM('docs/마케팅/ep_side_pub/기획.md', '# side pub\n');
  writeM('docs/마케팅/ep_side_studio/기획.md', '# side studio\n');
  writeM('docs/마케팅/ep_side_studio/게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'yt', 상태: '게시됨', 원고ID: 'post-side' }] }));
  writeM('docs/마케팅/ep_side_studio/게시/작업실.json', JSON.stringify({ 작업실: 'https://w', postId: 'post-side', 판: [{ 계정: 'yt' }] }));
  writeM('docs/마케팅/ep_force_drop/기획.md', '# force drop\n');
  gitM('add', '.');
  gitM('commit', '-m', 'base');
  const mBase = gitM('rev-parse', 'HEAD');
  const defaultBr = gitM('rev-parse', '--abbrev-ref', 'HEAD');

  // 두 번째 부모 곁가지: 영수증 추가→삭제, 작업실에 ig 추가→삭제
  gitM('checkout', '-b', 'side');
  writeM('docs/마케팅/ep_side_pub/게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'ig', 상태: '게시됨', 게시물ID: 'Side777' }] }));
  writeM('docs/마케팅/ep_side_studio/게시/작업실.json', JSON.stringify({ 작업실: 'https://w', postId: 'post-side', 판: [{ 계정: 'yt' }, { 계정: 'ig' }] }));
  gitM('add', '-A');
  gitM('commit', '-m', 'side B: add receipt and ig');
  fs.rmSync(path.join(mergeRepo, 'docs/마케팅/ep_side_pub/게시/게시결과.json'));
  fs.rmSync(path.join(mergeRepo, 'docs/마케팅/ep_side_studio/게시/작업실.json'));
  gitM('add', '-A');
  gitM('commit', '-m', 'side C: delete both');

  // 강제 push 이전 tip G(영수증이 있었음)
  gitM('checkout', '-b', 'old-tip', mBase);
  writeM('docs/마케팅/ep_force_drop/게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'ig', 상태: '게시됨', 게시물ID: 'Force888' }] }));
  gitM('add', '-A');
  gitM('commit', '-m', 'old tip G with receipt');
  const shaG = gitM('rev-parse', 'HEAD');

  // 첫 부모 브랜치에 다른 기록 커밋 후 side를 두 번째 부모로 병합
  gitM('checkout', defaultBr);
  writeM('docs/_ops/트랙.md', '# track\n');
  gitM('add', '-A');
  gitM('commit', '-m', 'first parent commit');
  gitM('merge', '--no-ff', 'side', '-m', 'merge side as second parent');
  const mHead = gitM('rev-parse', 'HEAD');

  const mergeErrs = checkDeletedMarketingRecords({ root: mergeRepo, base: mBase, head: mHead, prevTips: [shaG] });
  assert.ok(mergeErrs.some((p) => /단독 삭제 금지.*ep_side_pub\/게시\/게시결과\.json/.test(p)), 'GA4·GA10: 병합 두 번째 부모의 영수증 추가→삭제 차단');
  assert.ok(mergeErrs.some((p) => /ep_side_studio\/게시\/작업실\.json.*ig\(post-side\)/.test(p)), 'GA4·GA11: 병합 두 번째 부모의 ig 예약 누락 차단');
  assert.ok(mergeErrs.some((p) => /단독 삭제 금지.*ep_force_drop\/게시\/게시결과\.json/.test(p)), 'GA3: 강제 push 이전 tip G에만 있던 영수증 누락 차단');

  // GA3 · 카본 A1 회귀: 첫 부모에서 ig 예약을 추가하고, 곁가지에서 yt만 있던 작업실을 삭제한 뒤 병합 충돌을 삭제(두 번째 부모)로 풀면 -c는 침묵하지만 첫 부모 diff가 ig 누락을 차단해야 한다!
  const conflictRepo = path.join(dir, 'merge_conflict_repo');
  fs.mkdirSync(conflictRepo, { recursive: true });
  const writeC = (rel, content) => {
    const abs = path.join(conflictRepo, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  };
  const gitC = (...args) => {
    const r = spawnSync('git', args, { cwd: conflictRepo, encoding: 'utf8', windowsHide: true });
    assert.equal(r.status, 0, `gitC ${args.join(' ')} failed: ${r.stderr}`);
    return r.stdout.trim();
  };
  gitC('init');
  gitC('config', 'user.email', 'test@example.com');
  gitC('config', 'user.name', 'Test');
  writeC('docs/마케팅/ep_merge_del/기획.md', '# merge del\n');
  writeC('docs/마케팅/ep_merge_del/게시/게시결과.json', JSON.stringify({ 판: [{ 계정: 'yt', 상태: '게시됨', 원고ID: 'post-mdel' }] }));
  writeC('docs/마케팅/ep_merge_del/게시/작업실.json', JSON.stringify({ 작업실: 'https://w', postId: 'post-mdel', 판: [{ 계정: 'yt' }] }));
  gitC('add', '.');
  gitC('commit', '-m', 'M0: yt only');
  const m0 = gitC('rev-parse', 'HEAD');
  const mainBr = gitC('rev-parse', '--abbrev-ref', 'HEAD');

  gitC('checkout', '-b', 'del-branch');
  fs.rmSync(path.join(conflictRepo, 'docs/마케팅/ep_merge_del/게시/작업실.json'));
  gitC('add', '-A');
  gitC('commit', '-m', 'M-side: delete yt-only studio');

  gitC('checkout', mainBr);
  writeC('docs/마케팅/ep_merge_del/게시/작업실.json', JSON.stringify({ 작업실: 'https://w', postId: 'post-mdel', 판: [{ 계정: 'yt' }, { 계정: 'ig' }] }));
  gitC('add', '-A');
  gitC('commit', '-m', 'M-first: add ig booking');
  const mFirst = gitC('rev-parse', 'HEAD');

  // 병합 충돌을 두 번째 부모(삭제)로 해결
  spawnSync('git', ['merge', '--no-ff', '--no-commit', 'del-branch'], { cwd: conflictRepo, encoding: 'utf8', windowsHide: true });
  gitC('rm', '-f', 'docs/마케팅/ep_merge_del/게시/작업실.json');
  gitC('commit', '-m', 'M-merge: resolve conflict by deleting');
  const mMerged = gitC('rev-parse', 'HEAD');

  const conflictErrs = checkDeletedMarketingRecords({ root: conflictRepo, base: mFirst, head: mMerged });
  assert.ok(conflictErrs.some((p) => /ep_merge_del\/게시\/작업실\.json.*ig\(post-mdel\)/.test(p)), 'GA3·카본 A1: 병합 충돌을 삭제로 푼 경우 첫 부모의 ig 예약 누락 차단');

  // 정상 종료로 작업실.json이 0건이 된 저장소 통과 확인(GA9 · CA4)
  const afterDone = checkMarketingPublishJsons(path.join(gitRepo, 'docs/마케팅'), { root: gitRepo });
  assert.equal(afterDone.studioCount, 1); // ep_recover_ok만 남음
  assert.equal(afterDone.problems.some((p) => /ep_done|ep_recover_ok/.test(p)), false);
});

test('③-b CI push 범위(RECORDS_CHECK_BASE..RECORDS_CHECK_HEAD)에서 살아 있는 마케팅 기록의 근거 없는 단독 삭제·게시 행 삭제가 없다', () => {
  const base = process.env.RECORDS_CHECK_BASE || '';
  const head = process.env.RECORDS_CHECK_HEAD || '';
  const prevTips = (process.env.RECORDS_CHECK_PREV_TIPS || '').split(',').filter(Boolean);
  if (!base || !head) {
    if (process.env.GITHUB_WORKFLOW === 'records-check') {
      assert.fail('records-check 워크플로에서 RECORDS_CHECK_BASE 또는 RECORDS_CHECK_HEAD가 비어 있다');
    }
    return;
  }
  assert.deepEqual(checkDeletedMarketingRecords({ root: ROOT, base, head, prevTips }), []);
});

test('④ 마케팅 자동 기록 네 경로와 오디오청취 · 화면글검사 · SHIFT 문서 네 경로는 syntax-check · wide-tests · conditional-qa를 건너뛰고 records-check만 돌며, records-check가 삭제 검사와 정본 시험을 실제로 연결한다', () => {
  const syntaxYaml = fs.readFileSync(path.join(ROOT, '.github/workflows/syntax-check.yml'), 'utf8').replace(/\r\n/g, '\n');
  const recordsYaml = fs.readFileSync(path.join(ROOT, '.github/workflows/records-check.yml'), 'utf8').replace(/\r\n/g, '\n');
  const wideYaml = fs.readFileSync(path.join(ROOT, '.github/workflows/wide-tests.yml'), 'utf8').replace(/\r\n/g, '\n');
  const condYaml = fs.readFileSync(path.join(ROOT, '.github/workflows/conditional-qa.yml'), 'utf8').replace(/\r\n/g, '\n');

  // GA1 · GA2 · GA3 · GA11 · A1 · CA1 · CA2 · CA4 검증
  assert.match(recordsYaml, /actions:\s*read/);
  assert.match(recordsYaml, /fetch-depth:\s*0/);
  assert.equal(/persist-credentials:\s*false/.test(recordsYaml), false, 'CA4: 삭제 전 blob lazy-fetch를 위해 체크아웃 자격을 유지해야 한다');
  assert.equal(/gh api\s+-G\b/.test(recordsYaml), false, 'GA1: gh api는 -G 플래그를 지원하지 않는다(--method GET 사용)');
  assert.match(recordsYaml, /gh api --method GET "repos\/\$\{GITHUB_REPOSITORY\}\/actions\/workflows\/records-check\.yml\/runs" -f branch="\$GITHUB_REF_NAME" -f event=push -f status=success/);
  assert.match(recordsYaml, /gh api --method GET "repos\/\$\{GITHUB_REPOSITORY\}\/actions\/workflows\/records-check\.yml\/runs" -f branch="\$STORAGE_DEFAULT" -f event=push -f status=success/);
  assert.match(recordsYaml, /GITHUB_RUN_NUMBER/);
  assert.match(recordsYaml, /fetch_commit_strict/);
  assert.match(recordsYaml, /git rev-list --max-parents=0 "\$GITHUB_SHA"/);
  assert.match(recordsYaml, /RECORDS_CHECK_PREV_TIPS=/);
  const baseExportIdx = recordsYaml.indexOf('RECORDS_CHECK_BASE=');
  const headExportIdx = recordsYaml.indexOf('RECORDS_CHECK_HEAD=');
  const testStepIdx = recordsYaml.indexOf('run: node --test');
  assert.ok(baseExportIdx > 0 && headExportIdx > 0 && testStepIdx > 0, 'RECORDS_CHECK_BASE/HEAD 내보내기와 node --test 단계가 있어야 한다');
  assert.ok(baseExportIdx < testStepIdx && headExportIdx < testStepIdx, 'RECORDS_CHECK_BASE/HEAD는 시험 단계 앞에서 내보내야 한다');
  assert.match(recordsYaml.slice(testStepIdx), /tests\/마케팅기록정본\.test\.js/);

  const syntaxFilter = 푸시필터(syntaxYaml);
  const recordsFilter = 푸시필터(recordsYaml);
  const wideFilter = 푸시필터(wideYaml);
  const condFilter = 푸시필터(condYaml);

  for (const pat of [...MARKETING_RECORDS_PATTERNS, ...EXTRA_RECORDS_PATTERNS]) {
    assert.ok(syntaxFilter.패턴.includes(pat), `syntax-check paths-ignore에 있어야 한다: ${pat}`);
    assert.ok(recordsFilter.패턴.includes(pat), `records-check paths에 있어야 한다: ${pat}`);
    assert.ok(condFilter.패턴.includes(pat), `conditional-qa paths-ignore에 있어야 한다: ${pat}`);
  }
  // wide-tests는 기획장부를 docs/마케팅/기획장부/**로 묶어 건너뛰므로 새 네 경로만 글자 그대로 있는지 본다.
  for (const pat of EXTRA_RECORDS_PATTERNS) assert.ok(wideFilter.패턴.includes(pat), `wide-tests paths-ignore에 있어야 한다: ${pat}`);

  const samples = [
    'docs/마케팅/기획장부/손글씨이름_후보.json',
    'docs/마케팅/채널성과.md',
    'docs/마케팅/LAB_sample_20261209/게시/게시결과.json',
    'docs/마케팅/yuhobuilds_sample_20261209/게시/작업실.json',
    'docs/마케팅/LAB_sample_20261209/게시/오디오청취.json',
    'docs/마케팅/yuhobuilds_sample_20261209/게시/화면글검사.json',
    'docs/SHIFT/VR직업체험_설계_v1.md',
    'docs/SHIFT/AI바우처_등록준비_20261204/01_솔루션_정의서.md',
  ];
  for (const s of samples) {
    assert.equal(걸리나(syntaxFilter, [s]), false, `syntax-check 건너뜀: ${s}`);
    assert.equal(걸리나(recordsFilter, [s]), true, `records-check 실행: ${s}`);
    assert.equal(걸리나(wideFilter, [s]), false, `wide-tests 건너뜀: ${s}`);
    assert.equal(걸리나(condFilter, [s]), false, `conditional-qa 건너뜀: ${s}`);
  }
  assert.equal(걸리나(syntaxFilter, samples), false, '묶음도 syntax-check 건너뜀');
  assert.equal(걸리나(recordsFilter, samples), true, '묶음은 records-check 실행');
  assert.equal(걸리나(wideFilter, samples), false, '묶음도 wide-tests 건너뜀');
  assert.equal(걸리나(condFilter, samples), false, '묶음도 conditional-qa 건너뜀');

  const mustRunAllThree = [
    'docs/마케팅/sns-계정.json',
    'docs/마케팅/LAB_sample_20261209/기획.md',
    'docs/마케팅/LAB_sample_20261209/게시/준비.json',
    'docs/마케팅/LAB_sample_20261209/게시/01-item/원고.json',
    'docs/마케팅/a/b/게시/게시결과.json',
    'docs/SHIFT/SYNK_SHIFT_소개서.html',
    'docs/SHIFT/출강홍보_실행꾸러미_20261206/출강영업_30곳_목록_및_메일초안.md',
    // GA2: 신규5종 폴더는 기록 전용이 아니므로 세 검사를 모두 탄다.
    'docs/SHIFT/신규5종_20261209/WaveA_정밀계약_20261209.md',
  ];
  for (const s of mustRunAllThree) {
    assert.equal(걸리나(syntaxFilter, [s]), true, `syntax-check 반드시 실행: ${s}`);
    assert.equal(걸리나(wideFilter, [s]), true, `wide-tests 반드시 실행: ${s}`);
    assert.equal(걸리나(condFilter, [s]), true, `conditional-qa 반드시 실행: ${s}`);
  }
  assert.equal(걸리나(recordsFilter, ['docs/SHIFT/신규5종_20261209/WaveA_정밀계약_20261209.md']), false, 'GA2: 신규5종 문서는 records-check 대상이 아니다');
  for (const s of ['docs/마케팅/기획장부/판본렌더.mjs', 'docs/마케팅/기획장부/판본지도.json']) {
    assert.equal(걸리나(syntaxFilter, [s]), true, `syntax-check 반드시 실행: ${s}`);
    assert.equal(걸리나(condFilter, [s]), true, `conditional-qa 반드시 실행: ${s}`);
  }
  assert.equal(걸리나(syntaxFilter, ['docs/마케팅/기획장부/제작절차.md']), true, 'syntax-check: 제작절차.md 실행');
  for (const [name, flt] of [['syntax-check', syntaxFilter], ['wide-tests', wideFilter], ['conditional-qa', condFilter]]) {
    assert.equal(걸리나(flt, [...samples, 'tools/손글씨이름수집.js']), true, `코드가 섞이면 ${name} 실행`);
  }
});
