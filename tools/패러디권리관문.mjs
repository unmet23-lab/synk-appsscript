#!/usr/bin/env node
// 패러디·숏폼 콘텐츠 5중 권리 자동 점검기.
// 사용: node tools/패러디권리관문.mjs --메타 <파일.json> [--자막 <파일.srt> …] [--추가차단 <파일.json> …]
//        [--유사도상한 <0 초과 0.35 이하>] [--기준일 <YYYY-MM-DD>] [--거둔말 <파일.json>] [--json]
// --자막 · --추가차단은 여러 번 줄 수 있다. 자막은 파일마다 따로 묶어 각 파일 안에서만 큐를 이어 검사하고(자막파일N:전체),
// 추가 차단어는 모두 합친다. 나머지 값 옵션을 두 번 주면 멈춘다.
// 빈 자막 파일(0바이트, 대사 큐가 하나도 없거나 보이지 않는 문자만 있는 SRT)과 기호만 있는 추가 차단어는 인자 오류(1)로 멈춘다.
// 자막 파일은 BOM으로 UTF-16LE · UTF-16BE · UTF-8을 가려 읽고, 널 문자가 남으면 깨진 파일로 멈춘다.
// SubRip(쉼표 밀리초)과 WebVTT(WEBVTT 머리말 · 점 밀리초)를 가려 형식에 맞는 태그만 걷는다(<v 진행자></v>만 있는 WebVTT는 빈 자막).
// 자막 파일이 하나면 위반 칸은 「자막파일:N」 · 「자막파일:전체」, 둘 이상이면 「자막파일1:N」처럼 번호를 붙인다.
// --거둔말을 주지 않으면 tools/lib/거둔말.json을 쓴다. 거둔말 파일이 null이거나 { 말: [...] }가 아니면 멈춘다.
// 종료 코드: 0 = 5층 모두 통과, 2 = 위반 있음, 1 = 인자·파일 오류.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { evaluateRights, parseSrt, decodeTextBuffer, compileBannedPhrases, normalizeForRights, hasVisibleText, DEFAULT_SIMILARITY_THRESHOLD, isValidSimilarityThreshold } from './lib/패러디권리규칙.mjs';
import { parseRightsDate } from './lib/권리날짜.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const GEODUN_PATH = path.join(HERE, 'lib', '거둔말.json');

const USAGE = '사용법: node tools/패러디권리관문.mjs --메타 <파일.json> [--자막 <파일.srt> …] [--추가차단 <파일.json> …] [--유사도상한 <0 초과 0.35 이하>] [--기준일 <YYYY-MM-DD>] [--거둔말 <파일.json>] [--json]';

class ArgError extends Error {}

export function parseArgs(argv) {
  const o = { json: false, srt: [], extra: [] };
  // 여러 번 줄 수 있는 옵션(배열로 쌓음)과 한 번만 받는 옵션.
  const multi = new Set(['srt', 'extra']);
  const seen = new Set();
  // null 프로토타입 표: constructor·toString·__proto__ 같은 키가 옵션으로 오인되지 않는다.
  const takes = Object.assign(Object.create(null), { '--메타': 'meta', '--자막': 'srt', '--추가차단': 'extra', '--유사도상한': 'threshold', '--기준일': 'date', '--거둔말': 'geodun' });
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') { o.json = true; continue; }
    if (a === '-h' || a === '--help') { o.help = true; continue; }
    if (!Object.hasOwn(takes, a)) throw new ArgError(`알 수 없는 인자: ${a}`);
    const key = takes[a];
    const val = argv[++i];
    if (val === undefined || val.startsWith('--')) throw new ArgError(`${a} 값이 없습니다`);
    if (val.trim() === '') throw new ArgError(`${a} 값이 비었습니다`);
    if (multi.has(key)) { o[key].push(val); continue; }
    if (seen.has(key)) throw new ArgError(`${a}는 한 번만 줄 수 있습니다`);
    seen.add(key);
    o[key] = val;
  }
  if (o.help) return o;
  if (!o.meta) throw new ArgError('--메타가 필요합니다');
  if (o.threshold !== undefined) {
    const n = Number(o.threshold);
    // 더 엄격하게 낮추는 것(0 < 상한 <= 0.35)만 받는다. 0.35보다 올려 완화하면 인자 오류로 멈춘다.
    if (o.threshold.trim() === '' || !isValidSimilarityThreshold(n)) throw new ArgError(`--유사도상한은 0보다 크고 ${DEFAULT_SIMILARITY_THRESHOLD} 이하인 숫자여야 합니다(올려서 완화할 수 없습니다)`);
    o.threshold = n;
  } else o.threshold = DEFAULT_SIMILARITY_THRESHOLD;
  if (o.date !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(o.date)) throw new ArgError('--기준일은 YYYY-MM-DD 꼴이어야 합니다');
    // 한국 날짜 하루의 끝(23:59:59.999 KST)까지를 기준 시각으로. 달력에 없는 날(2026-11-31)은 막는다.
    const d = parseRightsDate(o.date, { dateOnly: 'end', allowTime: false });
    if (!d) throw new ArgError('--기준일이 없는 날짜입니다');
    o.now = d;
  } else o.now = new Date();
  return o;
}

function readJson(p, label) {
  let buf;
  try { buf = fs.readFileSync(p); } catch (e) { throw new ArgError(`${label} 파일을 읽지 못했습니다: ${p} (${e.code || e.message})`); }
  // 엄격 UTF-8: CP949·Windows-1252 바이트가 대체 문자로 조용히 깨지지 않게 바로 멈춘다. UTF-8 BOM만 허용 후 제거.
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) buf = buf.subarray(3);
  let raw;
  try { raw = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { throw new ArgError(`${label} 파일이 UTF-8이 아닙니다: ${p}`); }
  try { return JSON.parse(raw); } catch (e) { throw new ArgError(`${label} JSON 형식이 깨졌습니다: ${p} (${e.message})`); }
}

export function run(argv, { stdout = process.stdout, stderr = process.stderr } = {}) {
  let o;
  try {
    o = parseArgs(argv);
    if (o.help) { stdout.write(USAGE + '\n'); return 0; }
    const meta = readJson(o.meta, '메타');
    if (meta === null || typeof meta !== 'object' || Array.isArray(meta)) throw new ArgError('메타 JSON은 객체여야 합니다');
    const srtGroups = [];
    for (const file of o.srt) {
      let buf;
      try { buf = fs.readFileSync(file); } catch (e) { throw new ArgError(`자막 파일을 읽지 못했습니다: ${file} (${e.code || e.message})`); }
      if (buf.length === 0) throw new ArgError(`자막 파일이 비었습니다(0바이트): ${file}`);
      let raw;
      try { raw = decodeTextBuffer(buf); } catch (e) { throw new ArgError(`자막 파일을 글로 풀지 못했습니다: ${file} (${e.message})`); }
      // 보이지 않는 문자(U+200B 등)만 있는 큐는 대사로 치지 않는다.
      const cues = parseSrt(raw).filter((c) => hasVisibleText(c) && normalizeForRights(c).lower.trim() !== '');
      // 순번·타임코드만 있고 대사가 하나도 없으면 검사할 글이 없는 것이므로 통과시키지 않는다.
      if (!cues.length) throw new ArgError(`자막 파일에 대사가 하나도 없습니다: ${file}`);
      srtGroups.push(cues);
    }
    const extraTerms = [];
    for (const file of o.extra) {
      const ex = readJson(file, '추가차단');
      const terms = Array.isArray(ex) ? ex : ex?.terms;
      if (!Array.isArray(terms)) throw new ArgError(`추가차단 JSON은 배열(또는 { terms: [...] })이어야 합니다: ${file}`);
      for (const t of terms) {
        const term = typeof t === 'string' ? t : t !== null && typeof t === 'object' ? t.term : undefined;
        if (typeof term !== 'string' || !term.trim()) throw new ArgError(`추가차단 항목은 비어 있지 않은 문자열이나 { term } 이어야 합니다: ${file}`);
        // 기호만 있는 차단어(「...」「---」「!?」)는 판정할 글자가 없어 막는다.
        if (!normalizeForRights(term).compact) throw new ArgError(`추가차단 항목 「${term}」은 기호만 있어 판정할 글자가 없습니다: ${file}`);
      }
      extraTerms.push(...terms);
    }
    const geodunPath = o.geodun ?? GEODUN_PATH;
    const banned = readJson(geodunPath, '거둔말');
    try { compileBannedPhrases(banned); } catch (e) { throw new ArgError(`거둔말 파일 형식이 틀립니다: ${geodunPath} (${e.message})`); }
    // --자막이 없으면 srtGroups를 넘기지 않는다(넘긴 srtGroups는 빈 묶음일 수 없다).
    const srtOpt = srtGroups.length ? { srtGroups } : {};
    const r = evaluateRights(meta, { ...srtOpt, extraTerms, banned, threshold: o.threshold, now: o.now });
    if (o.json) stdout.write(JSON.stringify({ ...r, meta: o.meta, srt: o.srt.length ? o.srt : null, extra: o.extra.length ? o.extra : null }, null, 2) + '\n');
    else stdout.write(formatReport(r));
    return r.passed ? 0 : 2;
  } catch (e) {
    if (e instanceof ArgError || e instanceof TypeError || e instanceof RangeError || e instanceof SyntaxError) {
      stderr.write(`[패러디권리관문] ${e.message}\n${USAGE}\n`);
      return 1;
    }
    throw e;
  }
}

function formatReport(r) {
  const lines = ['패러디 권리 5중 점검', ''];
  for (const l of r.layers) lines.push(`  ${l.no}층 ${l.id.padEnd(8)} ${l.passed ? '통과' : `실패(${l.violations})`}  ${l.title}`);
  if (r.violations.length) {
    lines.push('', '위반 상세');
    for (const x of r.violations) lines.push(`  - [${x.layer}] ${x.field}${x.match != null ? ` 「${typeof x.match === 'string' ? x.match : JSON.stringify(x.match)}」` : ''}: ${x.reason}`);
  }
  if (r.warnings.length) {
    lines.push('', '경고');
    for (const w of r.warnings) lines.push(`  - [${w.layer}] ${w.field}: ${w.reason}`);
  }
  lines.push('', r.passed ? '판정: 통과' : `판정: 차단 (위반 ${r.violations.length}건)`, '');
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = run(process.argv.slice(2));
}
