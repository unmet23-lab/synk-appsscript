'use strict';
/**
 * 이해도 검문 실전 직결(2026-12-12, SYNK CORTEX 폐루프 트랙 1) — 오리진 예약 · 빌드 루프가 워커를 띄우기 전에
 * 판의 첫 장(docs/오리진/판/<id>.md)을 tools/이해도검문.mjs --json에 대 보고, 금지선 위반이면 0토큰으로 막는다.
 *
 * 이해도검문.mjs --json 출력(끝 코드 0 통과 · 2 차단 · 1 오류):
 *   { comprehension_preflight_score, threshold, pass, code: null | 'COMPREHENSION_PREFLIGHT_BELOW_THRESHOLD' | 'APPROVAL_REQUIRED' | 'INVALID_SPEC_JSON',
 *     blocked: [금지선 위반 글…], missingVerificationFiles?, parts: { existence, verification, clarity }, detail: { existence, verification, clarity } }
 *   쓰는 법 · 읽기 · 내부 오류는 { ok: false, pass: false, error, message }.
 *
 * 정형 장(structured): ```json 블록 가운데 스펙 키(targetFiles · newFiles · requiredSymbols · forbiddenPatterns · verificationCommands ·
 *   touchesSanctuary)를 가진 객체가 있거나, 깨져서 파싱되지 않는 블록 원문을 앞으로 1패스 훑는 경량 토크나이저(주석 · 문자열 인식)가
 *   그 키를 키 자리에서 찾은 장. API · 설정 예시 ```json 블록만 있는 장은 구식 장이다.
 *
 * 차단 규칙(r3, 카본 A1~A3 · GPT GA1 · GA5 · GA6):
 *   - 정형 장이거나 enforce(인자 또는 SYNK_COMPREHENSION_ENFORCE=1)면 내용 금지선(ElevenLabs · Lyria 음악, 외부 TTS 실사 배우, frozen_drop),
 *     미승인 성역 수정, INVALID_SPEC_JSON(검문이 스펙을 검증하지 못함), 기준 미달을 모두 hardBlocked로 0토큰 차단한다.
 *   - 구식 마크다운 장(블록 없음)은 검문이 본문의 모든 경로 · 낱말(참고 링크, 「TTS를 쓰지 않는다」 같은 방어 문장까지)을 읽어 오탐이 잦으므로
 *     금지선 · 성역 · 기준 미달 모두 권고(advisory)로 두고 워커 지시문 브리프에만 담는다(기존 예약이 영구 정지하는 회귀 방지).
 *   - 검문 실행 오류 · 시간 초과 · 깨진 출력 · 기형 JSON · 장 파일 문제는 모두 Fail-Open({ ran: false, hardBlocked: false, warning }).
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { parseJsonlLines, sha256Hex, stripUtf8Bom } = require('./cortex-common.cjs');
const { capturePrivateDecision, safeAsciiToken } = require('./고유학습포집.js');

const CARD_ID_RE = /^[A-Za-z0-9가-힣_.-]{1,120}$/;
const SANCTUARY_PREFIX = '승인 없는 성역 수정';
const DEFAULT_THRESHOLD = 0.85;
const MAX_STDOUT = 2 * 1024 * 1024;
const SPEC_KEYS = ['targetFiles', 'newFiles', 'requiredSymbols', 'forbiddenPatterns', 'verificationCommands', 'touchesSanctuary'];
// A2 · GA5 · GA1 · GA2 — 깨진 블록 원문에서 키 자리의 스펙 키만 본다(r6: 뒤로 거슬러 읽던 땜질 대신 앞으로 1패스 훑는 경량 토크나이저).
//   토큰: 공백 · // 줄 주석 · /* */ 블록 주석은 버리고, 문자열(" ' — 생 줄바꿈에서 닫힌 것으로 본다) · 식별자/숫자 · { } [ ] : , · 그 밖 한 글자.
//   키: 직전 토큰이 없음 · 문자열 · 식별자 · { , } ] 이고(: [ 뒤는 값 자리) 다음이 :이면 키다.
//       콜론 누락 깨진 JSON은 배열 안이 아니고 다음이 [ { 문자열 true false일 때만 키로 본다.
const SPEC_KEY_SET = new Set(SPEC_KEYS);
const UNCLOSED_KEY_RE = new RegExp(`^(?:${SPEC_KEYS.join('|')})\\s*:(?:\\s*(?:[\\[{'"]|true\\b|false\\b)|\\s*$)`);
function tokenizeLooseJson(s) {
  const tokens = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i += 1; continue; }
    if (c === '/' && s[i + 1] === '/') { const nl = s.indexOf('\n', i); i = nl < 0 ? s.length : nl; continue; }
    if (c === '/' && s[i + 1] === '*') { const close = s.indexOf('*/', i + 2); i = close < 0 ? s.length : close + 2; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1;
      let v = '';
      while (j < s.length && s[j] !== c && s[j] !== '\n' && s[j] !== '\r') {
        if (s[j] === '\\') { v += s.slice(j, j + 2); j += 2; continue; }
        v += s[j]; j += 1;
      }
      tokens.push({ type: 'STR', v });
      i = s[j] === c ? j + 1 : j;
      continue;
    }
    const id = /^[A-Za-z0-9_$]+/.exec(s.slice(i, i + 256));
    if (id) { tokens.push({ type: 'ID', v: id[0] }); i += id[0].length; continue; }
    tokens.push({ type: '{}[]:,'.includes(c) ? 'PUNC' : 'OTHER', v: c });
    i += 1;
  }
  return tokens;
}
function hasRawSpecKey(raw) {
  const tokens = tokenizeLooseJson(String(raw || ''));
  const stack = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (t.type === 'PUNC') {
      if (t.v === '{' || t.v === '[') stack.push(t.v);
      else if (t.v === '}' || t.v === ']') {
        const k = stack.lastIndexOf(t.v === '}' ? '{' : '[');
        if (k >= 0) stack.length = k;
      }
      continue;
    }
    if (!(t.type === 'STR' || t.type === 'ID')) continue;
    const prev = tokens[i - 1] || null;
    const next = tokens[i + 1] || null;
    if (prev && prev.type === 'PUNC' && (prev.v === ':' || prev.v === '[')) continue;
    const keySlot = prev === null || prev.type === 'STR' || prev.type === 'ID' || (prev.type === 'PUNC' && '{,}]'.includes(prev.v));
    if (!keySlot) continue;
    // 닫는 따옴표가 빠진 키({"targetFiles: [...]}): 토크나이저가 "targetFiles: [" 한 문자열로 읽는다.
    if (t.type === 'STR' && !SPEC_KEY_SET.has(t.v)) {
      if (stack[stack.length - 1] !== '[' && UNCLOSED_KEY_RE.test(t.v)) return true;
      continue;
    }
    if (!SPEC_KEY_SET.has(t.v) || !next) continue;
    if (next.type === 'PUNC' && next.v === ':') return true;
    if (stack[stack.length - 1] !== '[' && ((next.type === 'PUNC' && (next.v === '[' || next.v === '{')) || next.type === 'STR'
      || (next.type === 'ID' && (next.v === 'true' || next.v === 'false')))) return true;
  }
  return false;
}
const BELOW_CODE = 'COMPREHENSION_PREFLIGHT_BELOW_THRESHOLD';
// 검문이 INVALID_SPEC_JSON과 함께 blocked에 넣는 스펙 오류 글(파싱 오류 · 「targetFiles가 배열이 아니다」 같은 형식 오류) — 금지선이 아니다.
const SPEC_ERROR_RE = /INVALID_SPEC_JSON|스펙.*JSON|^\w+가 (?:배열이|불리언이) 아니다$/i;

const isInside = (root, p) => {
  const r = path.relative(root, p);
  return r === '' || (r !== '..' && !r.startsWith(`..${path.sep}`) && !path.isAbsolute(r));
};
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const fmt4 = (v) => (num(v) === null ? '?' : v.toFixed(4));
const openFail = (warning, extra = {}) => ({ ran: false, hardBlocked: false, warning, ...extra });

/** stdout 전체가 JSON 객체이거나, 마지막 비어 있지 않은 줄이 JSON 객체일 때만 받는다. */
function parseGateJson(stdout) {
  const text = String(stdout || '').slice(0, MAX_STDOUT).trim();
  if (!text) return null;
  let result;
  try { result = JSON.parse(text); } catch {
    // 마지막 줄이 손상된 경우 앞선 로그의 JSON을 판정으로 오인하면 안 된다.
    const last = text.slice(text.lastIndexOf('\n') + 1).trim();
    [result] = parseJsonlLines(last).items;
  }
  return result && typeof result === 'object' && !Array.isArray(result) ? result : null;
}

/**
 * A3 — 장 본문이 정형 스펙 장인지 본다(tools/이해도검문.mjs가 ```json 블록을 스펙으로 읽는 방식에 맞춘다).
 * 닫힌 블록은 파싱해 스펙 키가 있는 객체면, 파싱이 깨졌으면 원문의 키 위치에 스펙 키가 보이면 정형이다.
 * 닫히지 않은 ```json 블록(검문은 INVALID_SPEC_JSON)도 뒤 원문의 키 위치에 스펙 키가 보이면 정형이다.
 */
function isStructuredCard(text) {
  const src = stripUtf8Bom(String(text || ''));
  const re = /```json\s*\n([\s\S]*?)```/gi;
  let m;
  let lastEnd = 0;
  while ((m = re.exec(src))) {
    lastEnd = re.lastIndex;
    const body = m[1];
    let j;
    try { j = JSON.parse(body); } catch { if (hasRawSpecKey(body)) return true; continue; }
    if (j && typeof j === 'object' && !Array.isArray(j) && SPEC_KEYS.some((k) => Object.prototype.hasOwnProperty.call(j, k))) return true;
  }
  const open = /```json\s*\n([\s\S]*)$/i.exec(src.slice(lastEnd));
  return Boolean(open && hasRawSpecKey(open[1]));
}

function enforceOf(enforce, env) {
  return enforce === true || String((env && env.SYNK_COMPREHENSION_ENFORCE) || '').trim() === '1';
}

/** 검문 detail에서 모자란 항목만 짧게 모은다(브리프 · 기록용). */
function shortfallsOf(j) {
  const out = [];
  const d = (j && j.detail) || {};
  for (const x of Array.isArray(d.existence) ? d.existence : []) {
    if (x && x.ok === false) out.push(`실존: ${String(x.target || '').slice(0, 120)} (${String(x.how || '').slice(0, 60)})`);
  }
  for (const x of Array.isArray(d.verification) ? d.verification : []) {
    if (!x || num(x.score) === null || x.score >= 1) continue;
    const missing = Array.isArray(x.missing) ? x.missing.map(String) : [];
    const why = missing.length ? `시험 파일 없음 ${missing.join(', ')}`
      : x.missingScript ? 'package.json 스크립트 없음'
        : x.runnable === false ? '돌릴 수 없는 명령'
          : x.criterion === false ? '통과 기준(fail 0 · exit 0 등) 없음' : '부분 점수';
    out.push(`완료 조건: ${String(x.cmd || '').slice(0, 120)} (${why})`);
  }
  const c = d.clarity;
  if (c && typeof c === 'object') {
    if (c.mentionsTarget === false) out.push('명료성: 요약이 대상 파일이나 심볼을 짚지 않음');
    if (c.forbiddenPatternsValid === false) out.push('명료성: 금지 무늬 정규식이 깨짐');
  }
  for (const f of Array.isArray(j && j.missingVerificationFiles) ? j.missingVerificationFiles : []) out.push(`검증 명령의 시험 파일 없음: ${f}`);
  return out;
}

/**
 * 판의 장 하나를 이해도 검문에 대 본다.
 * 돌려줌: { ran: true, cardId, ok, score, threshold, reason, forbiddenHits, hardBlocked, advisory, summaryLine, details } 또는 Fail-Open { ran: false, hardBlocked: false, warning }.
 */
function inspectBoardCard({ mainRepo, cardId, nodeBin = process.execPath, env = process.env, spawnSyncImpl = spawnSync, timeoutMs = 15_000, enforce = false, spoolDir } = {}) {
  if (typeof cardId !== 'string' || !CARD_ID_RE.test(cardId) || cardId.includes('..')) return openFail('invalid_card_id');
  if (typeof mainRepo !== 'string' || !mainRepo) return openFail('invalid_main_repo');
  const root = path.resolve(mainRepo);
  const cardFile = path.join(root, 'docs', '오리진', '판', `${cardId}.md`);

  let realRoot;
  try { realRoot = fs.realpathSync.native(root); } catch { return openFail('main_repo_missing'); }
  let st;
  try { st = fs.lstatSync(cardFile); } catch { return openFail('card_missing'); }
  if (st.isSymbolicLink()) return openFail('card_is_symlink');
  if (!st.isFile()) return openFail('card_not_file');
  let realCard;
  try { realCard = fs.realpathSync.native(cardFile); } catch { return openFail('card_unresolvable'); }
  if (!isInside(realRoot, realCard)) return openFail('card_outside_repo');

  const gateScript = path.join(root, 'tools', '이해도검문.mjs');
  try { if (!fs.statSync(gateScript).isFile()) return openFail('gate_script_missing'); } catch { return openFail('gate_script_missing'); }

  let cardContent, structured;
  try { cardContent = fs.readFileSync(cardFile, 'utf8'); structured = isStructuredCard(cardContent); } catch { return openFail('card_unreadable'); }

  let r;
  try {
    r = spawnSyncImpl(nodeBin, [gateScript, cardFile, '--저장소', root, '--json'], {
      cwd: root, env, encoding: 'utf8', timeout: timeoutMs, windowsHide: true, shell: false, maxBuffer: MAX_STDOUT,
    });
  } catch (e) {
    return openFail(`gate_spawn_error:${String((e && e.code) || (e && e.message) || e).slice(0, 80)}`);
  }
  if (!r || typeof r !== 'object') return openFail('gate_no_result');
  if (r.error) return openFail(r.error.code === 'ETIMEDOUT' ? 'gate_timeout' : `gate_error:${String(r.error.code || r.error.message).slice(0, 80)}`);
  if (r.signal) return openFail(`gate_signal:${r.signal}`);
  if (r.status !== 0 && r.status !== 2) return openFail(`gate_exit_${r.status}`);
  // GA7 — 검문 출력이 어떤 기형이어도 예외를 던지지 않는다(판정 · 요약 조립 전체를 감싼다).
  try {
    const enforced = enforceOf(enforce, env);
    const result = assessGate(parseGateJson(r.stdout), { cardId, structured, enforced });
    if (!result.ran) return result;
    try {
      const { details, forbiddenHits, hardBlocked, ok, score } = result;
      const milli = value => Math.max(0, Math.min(1000, Math.round((num(value) ?? 0) * 1000)));
      const features = {
        structured, enforce: enforced,
        existenceMilli: milli(details.parts?.existence), verificationMilli: milli(details.parts?.verification),
        clarityMilli: milli(details.parts?.clarity), forbiddenCount: Math.min(99, forbiddenHits.length),
      };
      const choices = ['pass', 'advisory', 'hard_block'];
      capturePrivateDecision(() => {
        return {
          source: 'comprehension_gate', businessUnit: 'CORE_OPS', taskSignature: 'guard.comprehension.preflight',
          executionLayer: 'L0_CODE', provider: 'internal-comprehension-gate',
          stateSnapshot: { cardDigest: sha256Hex(cardId), ...features },
          candidateActions: choices,
          chosenAction: {
            verdict: hardBlocked ? 'hard_block' : ok ? 'pass' : 'advisory', scoreMilli: milli(score),
            reasonCode: safeAsciiToken(details.blockKind || (ok ? 'pass' : 'below_threshold')),
          },
          seed: `comprehension_gate:${cardId}:${sha256Hex(cardContent)}:${enforced ? 'enforce' : 'default'}`,
        };
      }, spoolDir);
      const answer = require('./판단모델연결.js').tryDecideChoice({
        provider: 'synk-sovereign', dataClass: 'public_non_pii', syncPreflight: true, env,
        sovereignState: { task: 'guard.comprehension.preflight', ...features }, choices, question: '착수 전 이해도 판정',
      });
      if (ok && !hardBlocked && !result.advisory && answer?.ok && ['advisory', 'hard_block'].includes(answer.choice)) {
        result.advisory = true;
        details.sovereignVerdict = answer.choice;
      }
    } catch { /* 포집이나 규칙 조회 실패는 원래 검문 결과를 유지한다. */ }
    return result;
  } catch (e) {
    return openFail(`gate_assess_error:${String((e && e.message) || e).slice(0, 60)}`);
  }
}

/** 검문 JSON을 차단 · 권고로 판정한다(inspectBoardCard가 try로 감싼다). */
function assessGate(j, { cardId, structured, enforced }) {
  if (!j) return openFail('gate_bad_json');
  if (j.error || typeof j.pass !== 'boolean' || num(j.comprehension_preflight_score) === null) {
    return openFail(j.error ? `gate_reported:${String(j.error).slice(0, 60)}` : 'gate_bad_shape');
  }

  const score = j.comprehension_preflight_score;
  const threshold = num(j.threshold) ?? DEFAULT_THRESHOLD;
  const reason = typeof j.code === 'string' ? j.code : null;
  const invalidSpec = reason === 'INVALID_SPEC_JSON';
  // GA6 — INVALID_SPEC_JSON이면 스펙 오류 글만 빼고, 함께 온 금지선 · 성역 항목은 그대로 남긴다.
  const blocked = (Array.isArray(j.blocked) ? j.blocked.map(String) : [])
    .filter((b) => !invalidSpec || b.startsWith(SANCTUARY_PREFIX) || !SPEC_ERROR_RE.test(b));
  const contentHits = blocked.filter((b) => !b.startsWith(SANCTUARY_PREFIX));
  const sanctuaryHits = blocked.filter((b) => b.startsWith(SANCTUARY_PREFIX));
  const ok = j.pass === true && reason !== BELOW_CODE && score >= threshold;
  // GA1 · A3 — 정형 장이거나 enforce면 기준 미달까지 막는다. 구식 마크다운 장은 무엇이든 권고다.
  const strict = structured || enforced;

  let hardBlocked = false;
  let blockKind = null;
  if (strict && invalidSpec) { hardBlocked = true; blockKind = 'invalid_spec_json'; }
  else if (strict && contentHits.length) { hardBlocked = true; blockKind = 'forbidden'; }
  else if (strict && sanctuaryHits.length) { hardBlocked = true; blockKind = 'sanctuary'; }
  else if (strict && !ok) { hardBlocked = true; blockKind = 'below_threshold'; }
  const advisory = !hardBlocked && !ok;

  const forbiddenHits = [...contentHits, ...sanctuaryHits];
  const shortfalls = shortfallsOf(j);
  const BLOCK_LABEL = { forbidden: '금지선', sanctuary: '미승인 성역', invalid_spec_json: '스펙 JSON 오류', below_threshold: '기준 미달' };
  const verdict = hardBlocked ? `차단(${BLOCK_LABEL[blockKind]})`
    : ok ? '통과'
      : contentHits.length ? '권고(구식 장의 금지선 언급, 차단 안 함)'
        : sanctuaryHits.length ? '권고(구식 장의 성역 언급, 차단 안 함)'
          : invalidSpec ? '권고(구식 장의 스펙 JSON 오류, 차단 안 함)' : '권고(기준 미달, 차단 안 함)';
  const summaryLine = `이해도 검문 ${cardId} · 점수 ${fmt4(score)} / 기준 ${fmt4(threshold)} · ${verdict}${reason ? ` · ${reason}` : ''}`
    + `${forbiddenHits.length ? ` · 금지선 ${forbiddenHits.length}건` : ''}${shortfalls.length ? ` · 부족 ${shortfalls.length}건` : ''}`;

  return {
    ran: true,
    cardId,
    ok,
    score,
    threshold,
    reason,
    forbiddenHits,
    hardBlocked,
    advisory,
    summaryLine,
    details: {
      structured,
      enforced,
      blockKind,
      contentHits,
      sanctuaryHits,
      parts: j.parts && typeof j.parts === 'object' && !Array.isArray(j.parts) ? j.parts : null,
      missingVerificationFiles: Array.isArray(j.missingVerificationFiles) ? j.missingVerificationFiles.map(String) : [],
      shortfalls,
    },
  };
}

/** 워커 지시문에 붙일 짧은 안내 블록. 검문을 돌리지 못했으면 ''. 차단된 장(hardBlocked)이 넘어오면 권고 대신 차단 경고를 낸다. */
function formatComprehensionBrief(info) {
  if (!info || info.ran !== true) return '';
  const d = info.details || {};
  const p = d.parts || {};
  if (info.hardBlocked === true) {
    const hits = Array.isArray(info.forbiddenHits) ? info.forbiddenHits : [];
    const shorts = Array.isArray(d.shortfalls) ? d.shortfalls : [];
    return [
      `[착수 전 이해도 검문 차단 · 장 ${info.cardId}]`,
      `- 점수 ${fmt4(info.score)} (기준 ${fmt4(num(info.threshold) ?? DEFAULT_THRESHOLD)}) · 차단(${d.blockKind || info.reason || '사유 미상'})`,
      '- 이 장은 착수 금지다. 만들거나 고치지 말고, 장의 스펙이 고쳐져 검문을 통과할 때까지 집지 마라.',
      ...[...hits, ...shorts].slice(0, 5).map((h) => `  - ${String(h).slice(0, 160)}`),
    ].join('\n');
  }
  const lines = [
    `[착수 전 이해도 검문 · 장 ${info.cardId}]`,
    `- 점수 ${fmt4(info.score)} (기준 ${fmt4(num(info.threshold) ?? DEFAULT_THRESHOLD)}) · ${info.ok ? '통과' : '기준 미달 또는 걸림이 있어 권고로 넘어왔다'}`
      + `${num(p.existence) !== null ? ` · 실존 ${p.existence} · 완료 조건 ${p.verification} · 명료성 ${p.clarity}` : ''}`,
  ];
  const content = Array.isArray(d.contentHits) ? d.contentHits : [];
  if (content.length) {
    lines.push('- 장 본문이 금지선 낱말에 걸렸다(구식 장이라 차단하지 않고 넘겼다). 아래 금지선을 넘는 일은 하지 마라:');
    for (const h of content.slice(0, 3)) lines.push(`  - ${String(h).slice(0, 160)}`);
  }
  const sanct = Array.isArray(d.sanctuaryHits) ? d.sanctuaryHits : [];
  if (sanct.length) lines.push('- 장 본문이 성역 경로를 언급한다. 성역 파일(packages/origin-kernel, tools/오리진*, 이해도검문 등)은 서명 승인 없이 고치지 마라.');
  const short = Array.isArray(d.shortfalls) ? d.shortfalls.slice(0, 5) : [];
  if (short.length) {
    lines.push('- 부족한 항목(착수 전에 장의 대상 파일 · 완료 조건 명령 · 통과 기준을 먼저 분명히 하라):');
    for (const s of short) lines.push(`  - ${s}`);
    if (Array.isArray(d.shortfalls) && d.shortfalls.length > short.length) lines.push(`  - 그 밖 ${d.shortfalls.length - short.length}건`);
  }
  return lines.join('\n');
}

module.exports = { inspectBoardCard, formatComprehensionBrief, parseGateJson, isStructuredCard, SPEC_KEYS, CARD_ID_RE, hasRawSpecKey };
