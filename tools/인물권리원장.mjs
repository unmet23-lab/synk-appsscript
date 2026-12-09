#!/usr/bin/env node
// 아티스트 IP 권리 원장 도구.
//   node tools/인물권리원장.mjs 검증 [--원장 <경로>] [--카탈로그 <경로>] [--로스터 <경로>] [--음성자산 <JSON>] [--엄격] [--기준일 <YYYY-MM-DD>] [--json]
//   node tools/인물권리원장.mjs 동기화확인 [--원장 <경로>] [--카탈로그 <경로>] [--로스터 <경로>] [--json]
//   node tools/인물권리원장.mjs 요약 [--원장 <경로>] [--json]
//   node tools/인물권리원장.mjs 모델조회 <ID> [--원장 <경로>] [--json]
// --음성자산 <JSON>: { "모델ID": "출시 음성 자산" } 표. 엄격 검증은 장면별 연기 보이스의 cleared 목소리 감사 측정 컷(assetRef)이
//   이 표의 출시 음성 자산과 정확히 같아야 통과한다(표가 없거나 모델이 빠지면 차단).
// 종료 코드: 0 = 통과, 2 = 원장 오류(차단), 1 = 인자·파일 오류.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { validateLedger, checkRosterSync, summarize, findEntry, entriesOf } from './lib/인물권리원장규칙.mjs';
import { parseRightsDate } from './lib/권리날짜.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CAST = path.join(ROOT, 'docs', '마케팅', 'PULSE_AI모델_캐스팅_20260930');
export const DEFAULT_LEDGER = path.join(CAST, 'ip-rights-ledger.json');
export const CATALOG_PATH = path.join(CAST, 'catalog.json');
export const ROSTER_PATH = path.join(CAST, 'roster-v2.json');

const USAGE = [
  '사용법:',
  '  node tools/인물권리원장.mjs 검증 [--원장 <경로>] [--카탈로그 <경로>] [--로스터 <경로>] [--음성자산 <JSON>] [--엄격] [--기준일 <YYYY-MM-DD>] [--json]',
  '  node tools/인물권리원장.mjs 동기화확인 [--원장 <경로>] [--카탈로그 <경로>] [--로스터 <경로>] [--json]',
  '  node tools/인물권리원장.mjs 요약 [--원장 <경로>] [--json]',
  '  node tools/인물권리원장.mjs 모델조회 <ID> [--원장 <경로>] [--json]',
].join('\n');

class ArgError extends Error {}
const COMMANDS = ['검증', '동기화확인', '요약', '모델조회'];
// 프로토타입 키(constructor·toString·__proto__)가 명령이나 옵션으로 오인되지 않게 null 프로토타입 표로 본다.
const COMMAND_SET = Object.assign(Object.create(null), Object.fromEntries(COMMANDS.map((c) => [c, true])));
const VALUE_OPTS = Object.assign(Object.create(null), { '--원장': ['*'], '--기준일': ['검증'], '--음성자산': ['검증'], '--카탈로그': ['검증', '동기화확인'], '--로스터': ['검증', '동기화확인'] });
const FLAG_OPTS = Object.assign(Object.create(null), { '--json': ['*'], '--엄격': ['검증'] });
const optFor = (table, a, cmd) => Object.hasOwn(table, a) && (table[a].includes('*') || table[a].includes(cmd));

export function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === '-h' || cmd === '--help') return { help: true };
  if (!cmd) throw new ArgError('하위 명령이 없습니다');
  if (!Object.hasOwn(COMMAND_SET, cmd)) throw new ArgError(`알 수 없는 하위 명령: ${cmd}`);
  const o = { cmd, ledger: DEFAULT_LEDGER, catalog: CATALOG_PATH, roster: ROSTER_PATH, voiceAssets: null, strict: false, json: false, now: new Date() };
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === '-h' || a === '--help') return { help: true };
    if (optFor(FLAG_OPTS, a, cmd)) {
      if (a === '--json') o.json = true;
      else o.strict = true;
    } else if (optFor(VALUE_OPTS, a, cmd)) {
      const val = rest[++i];
      if (val === undefined || val.startsWith('--') || val.trim() === '') throw new ArgError(`${a} 값이 없습니다`);
      if (a === '--원장') o.ledger = path.resolve(val);
      else if (a === '--카탈로그') o.catalog = path.resolve(val);
      else if (a === '--로스터') o.roster = path.resolve(val);
      else if (a === '--음성자산') {
        if (o.voiceAssets !== null) throw new ArgError('--음성자산은 한 번만 줄 수 있습니다');
        o.voiceAssets = path.resolve(val);
      }
      else {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) throw new ArgError('--기준일은 YYYY-MM-DD 꼴이어야 합니다');
        // 한국 날짜 하루의 끝(23:59:59.999 KST)을 기준 시각으로. 달력에 없는 날(2026-11-31)은 막는다.
        const d = parseRightsDate(val, { dateOnly: 'end', allowTime: false });
        if (!d) throw new ArgError('--기준일이 없는 날짜입니다');
        o.now = d;
      }
    } else if (cmd === '모델조회' && !a.startsWith('-') && o.id === undefined) {
      // 빈 문자열·공백만 있는 ID는 「없는 ID(2)」가 아니라 인자 오류(1)다.
      if (a.trim() === '') throw new ArgError('모델조회 ID가 비었습니다');
      o.id = a;
    } else throw new ArgError(`알 수 없는 인자: ${a}`);
  }
  if (cmd === '모델조회' && o.id === undefined) throw new ArgError('모델조회에는 ID가 필요합니다');
  return o;
}

function readJson(p, label) {
  let raw;
  let buf;
  try { buf = fs.readFileSync(p); } catch (e) { throw new ArgError(`${label} 파일을 읽지 못했습니다: ${p} (${e.code || e.message})`); }
  // 엄격 UTF-8: CP949·Windows-1252 바이트가 대체 문자로 조용히 깨지지 않게 바로 멈춘다. UTF-8 BOM만 허용 후 제거.
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) buf = buf.subarray(3);
  try { raw = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { throw new ArgError(`${label} 파일이 UTF-8이 아닙니다: ${p}`); }
  try { return JSON.parse(raw); } catch (e) { throw new ArgError(`${label} JSON 형식이 깨졌습니다: ${p} (${e.message})`); }
}

const fmtIssues = (title, list) => (list.length ? [title, ...list.map((x) => `  - [${x.code}] ${x.id ?? '(원장)'} ${x.field}: ${x.message}`)] : []);

export function run(argv, { stdout = process.stdout, stderr = process.stderr } = {}) {
  let o;
  try {
    o = parseArgs(argv);
    if (o.help) { stdout.write(USAGE + '\n'); return 0; }
    const ledger = readJson(o.ledger, '원장');
    const out = (obj, text) => stdout.write(o.json ? JSON.stringify(obj, null, 2) + '\n' : text.join('\n') + '\n');

    if (o.cmd === '검증') {
      let releaseVoiceAssets = null;
      if (o.voiceAssets) {
        releaseVoiceAssets = readJson(o.voiceAssets, '음성자산');
        if (releaseVoiceAssets === null || typeof releaseVoiceAssets !== 'object' || Array.isArray(releaseVoiceAssets)) {
          throw new ArgError(`음성자산 JSON은 { "모델ID": "출시 음성 자산" } 객체여야 합니다: ${o.voiceAssets}`);
        }
      }
      const v = validateLedger(ledger, { strict: o.strict, now: o.now, releaseVoiceAssets });
      const s = checkRosterSync(ledger, readJson(o.catalog, 'catalog'), readJson(o.roster, 'roster-v2'));
      const errors = [...v.errors, ...s.errors];
      const ok = errors.length === 0;
      const pendingNote = `실존 인물 유사도 미실측: 얼굴 ${v.pending.face}건, 목소리 ${v.pending.voice}건 · 기반 모델 라이선스 미대조 ${v.pending.license}건 · 목소리 이용권 미대조 ${v.pending.voiceLicense}건 (항목 ${v.pending.entries.length}개)`;
      out(
        { ok, mode: o.strict ? 'strict' : 'normal', ledger: o.ledger, catalog: o.catalog, roster: o.roster, releaseVoiceAssets: o.voiceAssets, now: o.now.toISOString(), errors, warningCount: v.warnings.length, warnings: v.warnings, pending: v.pending },
        [
          `인물 권리 원장 검증 (${o.strict ? '엄격' : '일반'} 모드)`,
          ...fmtIssues('오류', errors),
          o.strict ? '' : `경고: ${pendingNote}`,
          ok ? '판정: 통과' : `판정: 차단 (오류 ${errors.length}건)`,
        ].filter((l) => l !== ''),
      );
      return ok ? 0 : 2;
    }
    if (o.cmd === '동기화확인') {
      const s = checkRosterSync(ledger, readJson(o.catalog, 'catalog'), readJson(o.roster, 'roster-v2'));
      out({ ok: s.ok, ledger: o.ledger, catalog: o.catalog, roster: o.roster, errors: s.errors },
        ['로스터 동기화 확인', ...fmtIssues('오류', s.errors), s.ok ? '판정: catalog.json · roster-v2.json과 일치' : `판정: 어긋남 (${s.errors.length}건)`]);
      return s.ok ? 0 : 2;
    }
    if (o.cmd === '요약') {
      // entries 배열이 없는 JSON(빈 객체 · 배열 · 숫자)은 「총 0개」로 통과시키지 않고 파일 형식 오류(1)로 멈춘다.
      if (entriesOf(ledger) === null) throw new ArgError(`원장 형식이 틀립니다(entries 배열이 없습니다): ${o.ledger}`);
      const s = summarize(ledger);
      const kv = (obj) => Object.entries(obj).map(([k, n]) => `${k} ${n}`).join(', ');
      out(s, [
        `인물 권리 원장 요약 (총 ${s.total}개)`,
        `  상태: ${kv(s.byStatus)}`,
        `  분류: ${kv(s.byCategory)}`,
        `  출처: ${kv(s.byOrigin)}`,
        `  얼굴 유사도 감사: ${kv(s.faceAudit)}`,
        `  목소리 유사도 감사: ${kv(s.voiceAudit)}`,
        ...Object.entries(s.groups).map(([g, m]) => `  ${g}: ${m.join(', ')}`),
        `  본인 동의 실존 모델: ${s.realPersonConsent.join(', ') || '없음'}`,
      ]);
      return 0;
    }
    // 모델조회
    const e = findEntry(ledger, o.id);
    if (!e) {
      if (o.json) stdout.write(JSON.stringify({ ok: false, id: o.id, error: 'NOT_FOUND' }) + '\n');
      else stderr.write(`[인물권리원장] ${o.id}는 원장에 없습니다\n`);
      return 2;
    }
    out(e, [
      `${e.id} ${e.nameKo}${e.nameEn ? ` (${e.nameEn})` : ''}`,
      `  분류 ${e.category}${e.group ? ` · 그룹 ${e.group}` : ''} · 상태 ${e.status}${e.retiredReason ? ` (${e.retiredReason})` : ''}`,
      `  소유 ${e.assetOwnership} · 출처 ${e.originType}${e.realPersonConsent ? ` · 동의 ${e.realPersonConsent.subject}` : ''}`,
      `  얼굴 유사도 ${e.faceSimilarityAudit?.status} · 목소리 유사도 ${e.voiceSimilarityAudit?.status}`,
      `  LoRA 상용 ${e.loraRights?.commercialAllowed} · 목소리 상용 ${e.voiceRights?.commercialAllowed}${e.voiceRights?.expiresAt ? ` (만료 ${e.voiceRights.expiresAt})` : ''}`,
    ]);
    return 0;
  } catch (err) {
    if (err instanceof ArgError) { stderr.write(`[인물권리원장] ${err.message}\n${USAGE}\n`); return 1; }
    throw err;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = run(process.argv.slice(2));
}
