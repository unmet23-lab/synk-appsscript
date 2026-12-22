#!/usr/bin/env node
'use strict';
/* 게시 성과 판정 — 등록된 모든 게시물을 24시간·72시간·7일에 판정한다(2026-10-21, AI 없음).
 *
 * 편마다 새로 만들던 일회용 판정 예약(앱 예약, 크롬으로 화면 읽기)을 대신한다. 숫자는 회사 서버가 이미 받는 것만 쓴다:
 *   24·72시간 = 게시 성과 등록의 체크포인트(작업실 「게시 주소로 추가」·자동 등록), 7일 = 서버가 하루 한 번 모으는 게시물 숫자.
 * 판정 규칙은 lib/게시성과판정.js(제작 방식 v2 §6 · 서버 publication-learning과 같은 「계정 안 상위 25%」), 평소 대비 배수도 거기서 같은 나이 값끼리 잰다(10-31).
 * 화면에서만 읽히는 칸은 「화면 필요」로 모아 두고, 주 1회(금요일) 읽은 값을 --적기로 넣으면 72시간·7일 판정에 더한다.
 * 준비.json에 "시험" 칸이 있는 편은 요약의 「2주 시험」 표에도 든다(lib/게시성과시험.js — 평소의 2배·3초 유지 30%·3편 단위, 시청자수요조사 6-9).
 *
 *   node tools/게시성과.js                     미리 보기 — 서버를 읽고 판정해 바뀔 것만 보인다(아무것도 쓰지 않는다)
 *   node tools/게시성과.js --실행              편 폴더(게시/성과.json · 기획.md 끝 묶음)·장부·요약에 쓰고, 공용 작업본이면 그 경로만 origin에 올린다
 *   node tools/게시성과.js --적기 <게시 주소> 본비율=62.3 평균시청=11 … [--실행]
 *                                             화면에서 읽은 값을 장부에 적는다(이름: 본비율 3초유지율 평균시청 평균조회율 완주율 공유 저장 도달 조회 팔로우 구독증가 맞춤도구)
 *   node tools/게시성과.js --적기목록 <파일> [--실행]  한 줄에 「<게시 주소> 칸=값 …」 — 여러 칸을 한 번에 적고 한 번만 올린다(한 줄이라도 틀리면 아무것도 안 씀)
 *   node tools/게시성과.js --화면목록 [--json]  주 1회 읽을 칸 목록(요약의 「화면 필요」와 같다)
 *   node tools/게시성과.js --요약              장부만으로 요약을 다시 만든다(서버를 읽지 않는다)
 *   node tools/게시성과.js --고유예측 [--장부 경로] [--전체형식] [--json]  로컬 규칙으로만 형식별 예상 반응을 본다
 *   node tools/게시성과.js --원장보상백필 [--장부 경로] [--기존키파일 JSON] [--스풀 경로] [--드라이런] [--json]
 *   node tools/게시성과.js --특징보강백필 [--장부 경로] [--실행] [--드라이런] [--json]
 *     기본은 미리 보기입니다. --실행으로 전송하며 --드라이런을 함께 주면 미리 보기만 합니다.
 *   node tools/게시성과.js --참여비교 [--폴더 경로] [--언어 mn|all] [--json]  정본 장부로 참여형 4채널 성과를 비교한다. 지정한 편 폴더에 게시성과.jsonl이 있으면 그 장부만 쓴다.
 *   node tools/게시성과.js --연결목록 <json> [--실행]  주소·편·계정·구분·근거·이유를 확인해 기존 장부/게시결과에 잇는다(게시 안 함)
 *     게시결과에 다른 번호만 적힌 판(페북 페이지 게시물 번호)에 그 게시물의 주소를 이을 때는 「같은게시물」에 그 줄의 게시물ID를 글자 그대로 적는다
 *     — 그 번호 줄 하나에만 적고(없거나 여럿이면 멈춘다) 그 번호는 「처음게시물ID」로 남는다
 *   (늘) 주소 없이 건 판의 게시물은 계정 · 게시글지문 · 서버 글 = 판 글이 맞으면 스스로 잇는다(캡션 연결 — lib/게시성과캡션.js, 장부 「게시연결」 how 캡션)
 *   공통: --json · --캐시 <서버 읽기 JSON>(시험·다시 보기) · --저장소 <폴더>(기본: 이 도구가 든 저장소) · --쇼츠안읽음
 *   node tools/게시성과.js --지문분석 [--시점 72h] [--최소표본 30] [--json]  장부와 편 폴더 미디어 지문(게시/미디어지문.json)을 이어 상위 · 하위 25%의 지문 차이를 본다(가설용, 읽기만)
 *   --안올림(또는 SYNK_POST_PERF_NO_PUSH=1): --실행이라도 장부·요약·편 성과.json만 쓰고 git push(장부올리기)는 하지 않는다(서버 자동화)
 *   --안따라감: --실행 앞의 따라가기(공용 작업본)·운영 사본 갱신을 건너뛴다(서버 자동화 받기 — 바탕은 받기가 맞춘다, 12-12)
 *   잠금(output/게시성과/잠금)을 다른 살아 있는 실행이 쥐고 있으면 건너뛰고 종료 75로 끝난다(12-12 — 전에는 0이었다)
 *
 * 장부 = docs/_ops/게시성과.jsonl (한 줄 = 판정 하나 또는 화면 읽기 하나 · 바뀐 판정만 덧붙인다 · 고치지 않는다)
 * 요약 = docs/마케팅/게시성과.md (07시 제작·월요일 스캔·금요일 판정이 읽는다 · 이 도구가 다시 만든다)
 * 정기 실행: Windows 작업 스케줄러 「SYNK 게시 성과 판정」이 3시간마다 --실행(tools/게시성과예약/install-task.ps1).
 * 텔레그램 · 샤오훙수 · 스레드 · RUTUBE · 더우인 · 링크드인 · VK · 네이버 블로그(11-19)는 서버 게시 성과 등록이 없어, 계정 통계 수집이 서버에 넣은 하루 숫자로 24·72시간·7일을 잰다(lib/게시성과판정.js 머리 주석).
 * 읽기만 한다: 회사 서버는 읽기 전용 조회, 플랫폼은 유튜브 공개 목록(쇼츠 탭)만. 게시·댓글·설정 변경 없음.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { sha256Hex } = require('./lib/cortex-common.cjs');
const 판정 = require('./lib/게시성과판정.js');
const 편 = require('./lib/게시성과편.js');
const 배수 = require('./lib/평소배수.js');
const 시험 = require('./lib/게시성과시험.js');
const 연결 = require('./lib/게시성과연결.js');
const 캡션 = require('./lib/게시성과캡션.js');
const 관문 = require('./lib/관문대조.js');
const 나라 = require('./lib/게시성과나라.js');
const 성과지문 = require('./lib/성과지문연결.js');
const { summarizeInteractive, renderInteractiveComparison } = require('./lib/참여형성과비교.js');

const REPO_DEFAULT = path.resolve(__dirname, '..');
const 게시장부 = require('./서버자동화/lib/게시장부.cjs');
const LEDGER = 'docs/_ops/게시성과.jsonl';
const SUMMARY = 'docs/마케팅/게시성과.md';
const 실사학습파일 = 'docs/마케팅/제작양식/PULSE_실사학습.json';
const RECENT_DAYS = 14;
const SCREEN_NAMES = Object.freeze({
  본비율: 'stayedToWatchPct', '3초유지율': 'earlyRetention3sPct', 평균시청: 'averageWatchSeconds', 평균조회율: 'averageViewPct',
  완주율: 'completionRatePct', 공유: 'shares', 저장: 'saves', 도달: 'reach', 조회: 'views', 팔로우: 'follows',
  구독증가: 'subscribersGained', 구독취소: 'subscribersLost', 맞춤도구: 'toolVisits', 좋아요: 'likes', 댓글: 'comments',
});
const ROLE_METRIC = Object.freeze({
  유입: { label: '공유÷도달', of: m => ratio(m.shares, m.reach ?? m.views) },
  육성: { label: '댓글÷조회', of: m => ratio(m.comments, m.views) },
  권위: { label: '저장÷조회', of: m => ratio(m.saves, m.views) },
  전환: { label: '맞춤 도구 유입÷조회', of: m => ratio(m.toolVisits, m.views) },
});
const POINT_LABEL = Object.fromEntries(판정.POINTS.map(p => [p.key, p.label]));

function ratio(a, b) {
  return typeof a === 'number' && typeof b === 'number' && b > 0 ? (a / b) * 1000 : null;
}

// ── 시각·글 ────────────────────────────────────────────────────────────────

const kst = (t, withTime = true) => {
  const d = new Date(typeof t === 'number' ? t : Date.parse(t));
  if (Number.isNaN(d.getTime())) return '—';
  const s = new Date(d.getTime() + 9 * 3600_000).toISOString();
  return withTime ? `${s.slice(5, 10)} ${s.slice(11, 16)}` : s.slice(0, 10);
};
const cell = text => String(text ?? '—').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const 수 = v => (v === null || v === undefined ? '—' : Number(v).toLocaleString('ko-KR'));
const 배글 = v => (v === null || v === undefined ? '—' : `${v >= 10 ? Math.round(v) : (Math.round(v * 10) / 10).toFixed(1)}배`);
const 채널이름 = (platform, channel) => `${판정.PLATFORM_LABEL[platform] || platform} ${channel?.handle ? '@' + String(channel.handle).replace(/^@/, '') : channel?.name || ''}`.trim();

// ── 장부 ──────────────────────────────────────────────────────────────────

function readLedgerFile(file) {
  const state = 게시장부.snapshot(file);
  const text = state.text;
  const ledger = text.split(/\r?\n/).filter(l => l.trim()).map((l, i) => {
    try { return JSON.parse(l); } catch { throw new Error(`장부 ${i + 1}번째 줄이 JSON이 아니다`); }
  });
  return { ledger, eol: eolOf(text), state };
}

function readLedger(file) {
  return readLedgerFile(file).ledger;
}

/*
 * 줄끝 — 공용 작업본은 core.autocrlf=true라 꺼낸 파일이 CRLF다. LF로 만든 글과 그대로 견주면 내용이 같아도 「바뀜」이 되어
 * 줄끝만 다른 파일을 다시 쓰고 미커밋으로 남긴다(10-22 12:34 회차, 올리기는 「올릴 것 없음」). 견줄 때는 줄끝을 맞추고,
 * 쓸 때·덧붙일 때는 그 파일이 쓰던 줄끝을 따른다.
 */
const eolOf = text => (/\r\n/.test(text || '') ? '\r\n' : '\n');
const withEol = (text, eol) => text.replace(/\r?\n/g, eol);

// 판정 실행은 게시성과 잠금 안에서 읽은 줄끝을 재사용한다.
function appendLines(file, lines, eol, before = 게시장부.snapshot(file)) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const old = before.text;
  eol ??= eolOf(old);
  const added = lines.map(l => JSON.stringify(l));
  게시장부.dataOnly(added);
  const next = old + (old && !old.endsWith('\n') ? eol : '') + added.join(eol) + eol;
  let body = next;
  if (process.env.SYNK_POST_PERF_SCRATCH === '1' && process.env.SYNK_POST_PERF_NO_PUSH === '1') {
    // 서버 리포 잠금 아래에서만 쓰고 회차 끝에 되돌리는 작업용 사본.
    게시장부.replace(file, next, before);
  } else body = 게시장부.write(file, next, before);
  // 장부에는 모든 판정을 남긴다. 한 번에 쓰는 같은 보상만 합치고 다음 호출의 재전송은 허용한다.
  const seen = new Set();
  for (const line of lines) 성과보상포집(line, {}, seen);
  return body;
}

/** 72시간 · 7일 판정 줄 → 0..1 기본 점수(판정 이름과 평소 대비 배수를 섞는다) */
function 성과점수(line) {
  const byVerdict = ['상위 25%', '잘됨'].includes(line.verdict) ? 1.0 : line.verdict === '보통' ? 0.5 : 0.1;
  const m = Number(line.multiple?.value);
  // 배수 0도 실제 관측값이다 — 결측(null · 비수)만 판정 이름으로 대신한다. 배수가 커지면 점수도 줄지 않는다
  const hasMultiple = line.multiple?.value != null && Number.isFinite(m) && m >= 0;
  const score = hasMultiple ? (byVerdict + Math.min(1, m / 2)) / 2 : byVerdict;
  return Math.max(0, Math.min(1, score));
}

/** 고유 엔진 학습 스풀(2026-12-12 트랙 4) — 새 72h 판정 줄을 지연 보상으로 남긴다. 실패해도 장부 기록에는 영향이 없다(Fail-Open).
 *  c19 DDL은 AD_WATCH_72H만 받으므로 7d 줄은 격리를 만들지 않게 건너뛴다. rawOutcomeValue는 평소 대비 배수 한 단위만 쓰고, 배수가 없으면 남기지 않는다 */
function 보상배수(line) {
  if (line?.kind !== '판정' || line.point !== '72h' || typeof line.post !== 'string' || !line.post.trim()) return null;
  const m = line.multiple?.value;
  if (typeof m !== 'number' && !(typeof m === 'string' && m.trim())) return null;
  const raw = Number(m);
  return Number.isFinite(raw) && raw >= 0 ? raw : null;
}

// PostgreSQL round(numeric,5)는 전송된 십진 문자열 기준이다. (0.100005).toFixed(5)는 0.10000으로 내려간다.
const 보상소수 = new Intl.NumberFormat('en-US', { useGrouping: false, minimumFractionDigits: 5, maximumFractionDigits: 5 });
function 보상정보(line) {
  const raw = 보상배수(line);
  if (raw === null) return null;
  const base = 성과점수(line);
  // 신규 포집, 서버 병합, 두 백필이 같은 RPC 상한과 반올림을 쓴다.
  const seed = `post_perf:${line.post}:${line.point}:${보상소수.format(String(Math.min(1_000_000, raw)))}:${보상소수.format(String(base))}`;
  return { raw, base, seed };
}

function 성과보상포집(line, opts = {}, seen) {
  try {
    const info = 보상정보(line);
    if (!info) return null;
    const { raw, base, seed } = info;
    if (seen?.has(seed)) return null;
    seen?.add(seed);
    return require('./lib/고유학습포집.js').captureDelayedReward({
      source: 'post_perf', businessUnit: 'MARKETING', rewardHorizon: 'AD_WATCH_72H',
      postKey: line.post, rawOutcomeValue: raw, baseUnhintedScore: base, penaltyScore: 0,
      meta: { platform: line.platform, format: line.format, category: line.category,
        brand: line.brand, account: line.account, lang: line.lang, role: line.role },
      seed,
      ...(opts.spoolDir ? { spoolDir: opts.spoolDir } : {}),
    });
  } catch { return null; }
}

const featureRpc = 'system_backfill_post_perf_closed_features';
const cohortKeys = ['brand', 'lang', 'role'];

// DB 쪽에 설치할 RPC 정의다. CLI는 이 DDL을 실행하지 않고 설치된 함수만 호출한다.
// 동시 변경도 덮지 않도록 누락 판정과 병합을 같은 UPDATE에서 한다.
function postFeatureBackfillRpcSql() {
  const { sovereignFeatureTokens } = require('./lib/판단모델연결.js');
  // 구형 판단 모듈에 brand와 role이 없을 때도 참조 SQL은 정해진 코드만 허용한다.
  const tokens = {
    brand: ['lab', 'path', 'pulse', 'shift', 'synkbrief', 'yuhobuilds', 'other'],
    role: ['reach', 'nurture', 'authority', 'conversion', 'none', 'other'],
    ...sovereignFeatureTokens,
  };
  const missing = key => `nullif(btrim(t.state_snapshot->>'${key}'), '') is null`;
  const valid = key => `s.${key} in ('${tokens[key].join("','")}')`;
  const fill = key => `(${missing(key)} and ${valid(key)})`;
  return `create or replace function engine.${featureRpc}(p_rows jsonb)
returns bigint language sql security definer set search_path = pg_catalog, pg_temp as $body$
  with changed as (
    update engine.synk_decision_traces t
       set state_snapshot = t.state_snapshot || jsonb_strip_nulls(jsonb_build_object(
         ${cohortKeys.map(k => `'${k}', case when ${fill(k)} then s.${k} end`).join(',\n         ')}))
      from jsonb_to_recordset(p_rows) as s(trace_id uuid, brand text, lang text, role text)
     where jsonb_array_length(p_rows) between 1 and 100 and t.trace_id = s.trace_id
       and t.actor_scope = 'SYSTEM_INTERNAL' and t.synk_user_id is null
       and t.execution_layer = 'L0_CODE' and t.model_provider_id = 'internal-post-perf'
       and t.task_signature = 'marketing.post_perf.ad_watch_72h'
       and t.sovereign_model_id is null and t.frontier_assimilation_id is null
       and jsonb_typeof(t.state_snapshot) = 'object'
       and (${cohortKeys.map(fill).join('\n         or ')})
    returning 1
  ) select count(*) from changed
$body$;
revoke all on function engine.${featureRpc}(jsonb) from public, anon, authenticated, service_role, tier4_anon_ingestor, tier4_user_backend, tier4_system_worker, tier4_origin_autonomy;
grant execute on function engine.${featureRpc}(jsonb) to tier4_system_worker;`;
}

// 서버는 해당 내부 72시간 trace의 누락 키만 한 트랜잭션에서 채운다. 다른 쓰기 경로로 재시도하지 않는다.
async function sendClosedFeatures(p_rows, { env, fetchImpl }) {
  const { loadSupabaseConfig, assertSupabaseUrl, resolveAllowedSupabaseRefs } = await import('./원장드레인.mjs');
  const config = loadSupabaseConfig(env);
  if (!config?.url || typeof config.key !== 'string' || !config.key || /\s/.test(config.key)) throw Error('TIER4_CONFIG_INVALID');
  const origin = assertSupabaseUrl(config.url, { allowedRefs: resolveAllowedSupabaseRefs(env) });
  try {
    const response = await fetchImpl(`${origin}/functions/v1/tier4-drain/${featureRpc}`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { 'Content-Type': 'application/json', apikey: config.key, Authorization: 'Bearer ' + config.key },
      body: JSON.stringify({ p_rows }),
    });
    if (!response.ok) throw Error();
    const body = await response.json();
    const result = body?.result ?? body?.data;
    if (body?.ok !== true || body.error || (body.rpc && body.rpc !== featureRpc) ||
        !Number.isSafeInteger(result) || result < 0 || result > p_rows.length) throw Error();
    return result;
  } catch { throw Error('TIER4_FEATURE_BACKFILL_FAILED'); }
}

async function backfillPostFeatures({ ledgerPath = path.join(REPO_DEFAULT, LEDGER), dryRun = true,
  env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const { deterministicUuid, postCohort } = require('./lib/고유학습포집.js');
  const rows = new Map();
  const summary = { ok: true, dryRun, total72h: 0, targets: 0, sent: 0, distribution: { brand: {}, lang: {}, role: {} } };
  // 한 게시물도 점수가 바뀌면 별개 trace다. 같은 시드의 재기록은 키별로 한 번만 센다.
  for (const line of readLedger(ledgerPath)) {
    const info = 보상정보(line);
    if (!info) continue;
    summary.total72h++;
    const trace_id = deterministicUuid('trace:' + info.seed);
    const features = postCohort(line);
    if (!Object.keys(features).length) continue;
    const row = rows.get(trace_id) ?? { trace_id };
    for (const [key, value] of Object.entries(features)) {
      if (row[key] === undefined || ['other', 'unknown', 'none'].includes(row[key])) row[key] = value;
    }
    rows.set(trace_id, row);
  }
  const targets = [...rows.values()];
  summary.targets = targets.length;
  for (const row of targets) {
    for (const [key, counts] of Object.entries(summary.distribution)) {
      if (row[key]) counts[row[key]] = (counts[row[key]] ?? 0) + 1;
    }
  }
  if (dryRun === false) {
    summary.updated = 0;
    for (let i = 0; i < targets.length; i += 100) {
      const batch = targets.slice(i, i + 100);
      summary.updated += await sendClosedFeatures(batch, { env, fetchImpl });
      summary.sent += batch.length;
    }
  }
  return summary;
}

// 받기와 백필이 같은 판정을 고른다. 시각이 없으면 유효한 시각보다 앞에 두고, 동률은 뒤 줄을 쓴다.
function 최신보상판정(rows) {
  const latest = new Map();
  for (const row of rows) {
    let line = row;
    if (typeof row === 'string') {
      try { line = JSON.parse(row); } catch { continue; }
    }
    if (보상배수(line) === null) continue;
    const time = Date.parse(line.at ?? line.recordedAt ?? line.checkedAt);
    const at = Number.isFinite(time) ? time : -Infinity;
    const prev = latest.get(line.post);
    if (!prev || at >= prev.at) latest.set(line.post, { at, line, text: row });
  }
  return latest;
}

async function existingRewardKeys({ existingPostKeys, existingKeysFile, reader }) {
  let keys = existingPostKeys;
  if (keys === undefined && existingKeysFile) {
    keys = JSON.parse(fs.readFileSync(existingKeysFile, 'utf8').replace(/^\uFEFF/, ''));
  }
  if (keys === undefined) {
    // 한 행에 모아 조회 행수 상한으로 키 목록이 잘리지 않게 한다. 실패를 빈 목록으로 바꾸지 않는다.
    try {
      const db = reader ?? (await import('./lib/tier4-read.mjs')).tier4Reader();
      const rows = await db.query(`select coalesce(jsonb_agg(distinct state_snapshot->>'postKey'), '[]'::jsonb) as post_keys
        from engine.synk_decision_traces
        where task_signature = 'marketing.post_perf.ad_watch_72h' and state_snapshot->>'postKey' is not null`);
      if (!Array.isArray(rows) || rows.length !== 1) throw Error();
      keys = rows[0].post_keys;
    } catch { throw Error('TIER4_POST_KEYS_UNAVAILABLE'); }
  }
  if (!Array.isArray(keys) && !(keys instanceof Set)) throw Error('INVALID_POST_KEYS');
  const result = new Set();
  for (const key of keys) {
    if (typeof key !== 'string' || !key.trim()) throw Error('INVALID_POST_KEYS');
    const trimmed = key.trim();
    result.add(/^[a-f0-9]{64}$/i.test(trimmed) ? trimmed.toLowerCase() : sha256Hex(trimmed));
  }
  return result;
}

const captureReasons = new Set(['CAPTURE_FAILED', 'MISSING_SEED', 'SPOOL_WRITE_FAILED', 'SPOOL_BUSY',
  'SPOOL_CAPACITY_EXCEEDED', 'SPOOL_LINE_TOO_LARGE', 'SPOOL_UNSAFE_PATH', 'INVALID_SPOOL_PAYLOAD',
  'UNDER_14_CUE_DROPPED', 'switch_off', 'test_context']);

async function backfillRewardSpool({ ledgerPath = path.join(REPO_DEFAULT, LEDGER), existingPostKeys, existingKeysFile,
  spoolDir, dryRun = false, reader } = {}) {
  const { postRewardFeatures, flushLearningCaptures } = require('./lib/고유학습포집.js');
  const latest = 최신보상판정(readLedger(ledgerPath));
  const keys = await existingRewardKeys({ existingPostKeys, existingKeysFile, reader });
  const dir = spoolDir || process.env.SYNK_LEARNING_SPOOL_DIR || process.env.SYNK_TIER4_SPOOL_DIR ||
    (!process.env.NODE_TEST_CONTEXT && path.join(require('node:os').homedir(), 'SYNK_보안', '원장스풀'));
  if (dir) {
    const { pendingPostRewards } = await import('./원장드레인.mjs');
    for (const r of pendingPostRewards(dir)) if (r.rewardHorizon === 'AD_WATCH_72H' && r.postKey) keys.add(r.postKey);
  }
  const result = { ok: true, dryRun, total72h: latest.size, skippedExisting: 0, spooled: 0, failed: 0, failedReasons: {}, formats: {} };
  const seen = new Set();
  try {
    for (const { line } of latest.values()) {
      if (keys.has(sha256Hex(line.post))) { result.skippedExisting++; continue; }
      if (!dryRun) {
        let written;
        try { written = await 성과보상포집(line, { spoolDir }, seen); } catch { /* 거부된 약속도 한 건만 실패한다. */ }
        if (!written?.ok || written.skipped) {
          const reason = captureReasons.has(written?.reason) ? written.reason : 'CAPTURE_FAILED';
          result.ok = false;
          result.failed++;
          result.failedReasons[reason] = (result.failedReasons[reason] ?? 0) + 1;
          continue;
        }
        result.spooled++;
      }
      const { format = 'unknown' } = postRewardFeatures(line, line.post);
      result.formats[format] = (result.formats[format] ?? 0) + 1;
    }
  } finally { await flushLearningCaptures(); }
  return result;
}

/** 요약을 쓴다 — 줄끝만 다르면 쓰지 않는다. 바뀌었으면 true */
function writeSummary(file, text) {
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (before !== null && withEol(before, '\n') === withEol(text, '\n')) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', withEol(text, before === null ? '\n' : eolOf(before)), 'utf8');
  fs.renameSync(file + '.tmp', file);
  return true;
}

/** 화면 읽기 — post → {metrics(칸마다 가장 늦은 값), ageHours, at} */
function screensOf(ledger) {
  const out = new Map();
  for (const line of ledger.filter(l => l.kind === '화면').sort((a, b) => String(a.at).localeCompare(String(b.at)))) {
    const prev = out.get(line.post) || { metrics: {}, ageHours: null, at: null };
    out.set(line.post, { metrics: { ...prev.metrics, ...line.metrics }, ageHours: line.ageHours ?? prev.ageHours, at: line.at });
  }
  return out;
}

/** 판정 줄마다 가장 늦은 것 — `${post}|${point}` → 줄 */
function latestJudgments(ledger) {
  const out = new Map();
  for (const line of ledger) if (line.kind === '판정') out.set(`${line.post}|${line.point}`, line);
  return out;
}

/** 바뀌었는지 볼 서명(시각 칸과 덧붙인 지문 칸 빼고) — 판정이 그대로인데 게시/미디어지문.json이 나중에 생겨도 같은 줄을 또 쌓지 않는다(12-07 교차 검수 P1) */
function signature(line) {
  const { at, fileHash, fingerprint, ...rest } = line;
  return JSON.stringify(rest);
}

// ── 판정 → 장부 줄 ─────────────────────────────────────────────────────────

function ledgerLine(item, j, meta, at) {
  const r = item.record;
  const standing = {};
  for (const f of j.facts) if (f.comparison.standing) standing[f.metric] = { label: f.comparison.standing.label, n: f.comparison.standing.sampleCount };
  const metrics = {};
  for (const f of j.facts) metrics[f.metric] = f.value;
  // 기존 판정이 비교에서 뺀 서버 값(측정 창 밖 관측·출처 없음 등) — 2주 시험이 같은 값만 쓰게 남긴다. 없으면 칸을 두지 않는다(옛 줄 모양 그대로)
  const invalidMetrics = j.facts.filter(f => !f.screen && f.comparison.status === 'unavailable').map(f => f.metric);
  return {
    at, kind: '판정', post: r.postKey, point: j.point, url: r.url, channel: 채널이름(r.platform, item.channel), platform: r.platform, format: r.format,
    account: meta.account, brand: meta.brand, folder: meta.folder, role: meta.role, hook: meta.hook, hookSlot: meta.hookSlot,
    publishedAt: r.publishedAt, observedAt: j.observedAt === null ? null : new Date(j.observedAt).toISOString(), daily: j.daily,
    metrics, screenMetrics: j.facts.filter(f => f.screen).map(f => f.metric), ...(invalidMetrics.length ? { invalidMetrics } : {}), standing,
    multiple: j.multiple ? { value: j.multiple.value, median: j.multiple.median === null ? null : Math.round(j.multiple.median * 10) / 10, n: j.multiple.n,
      ...(j.multiple.basis ? { basis: j.multiple.basis } : {}) } : null,
    verdict: j.verdict.label, next: j.verdict.next, reason: j.verdict.reason, line: 판정.judgmentLine(j),
    screenNeeded: item.screenNeeded,
    // 편 폴더에 게시/미디어지문.json이 있을 때만 최종 영상 해시와 작은 지문을 덧붙인다(12-07 Track D) — 없으면 칸이 없어 옛 줄 서명 그대로
    // 게시 시각을 넘겨, 게시 뒤 새로 봉인된 영상의 해시 · 지문이 이 게시물의 판정 줄에 붙지 않게 한다(12-07 3차 P1)
    ...지문칸(meta, r.publishedAt),
  };
}

function 지문칸(meta, 게시시각 = null) {
  if (!meta || !meta.dir) return {};
  try {
    if (!fs.existsSync(path.join(meta.dir, '게시', '미디어지문.json'))) return {};
    const x = 성과지문.편지문읽기(meta.dir, { 계정: meta.account, 게시시각 });
    return x && x.지문 ? { fileHash: x.sha256, fingerprint: x.지문 } : {};
  } catch { return {}; }
}

// --지문분석: 장부 판정 줄 + 편 폴더 지문 → 상위 · 하위 25% 지문 차이(읽기만)
function 지문분석(repo, { 시점 = '72h', 최소표본 = undefined } = {}) {
  const ledger = readLedger(path.join(repo, LEDGER));
  const 마케팅 = path.join(repo, 'docs', '마케팅');
  const memo = new Map();
  const 지문읽기 = (r) => {
    if (!r.folder) return null;
    const key = `${r.folder}|${r.account || ''}|${r.fileHash || ''}|${r.publishedAt || ''}`;
    // fileHash가 있으면 그 해시만, 없으면 게시 시각 뒤에 봉인된(교체된) 영상은 과거 성과에 붙이지 않는다(12-07 R2 P1)
    if (!memo.has(key)) memo.set(key, 성과지문.편지문읽기(path.join(마케팅, r.folder), { 계정: r.account, fileHash: r.fileHash || null, 게시시각: r.publishedAt || null }));
    return memo.get(key);
  };
  return 성과지문.지문성과비교(ledger, { 시점, ...(Number.isFinite(최소표본) ? { 최소표본 } : {}), 지문읽기 });
}

/** 등록 게시물 → 편 폴더·계정·브랜드·역할·훅 */
function metaOf(item, index, accounts) {
  const r = item.record;
  const found = index.resolve(r.postKey);
  // 편을 못 찾아도 계정은 채널로 안다 — 원장 핸들이 「facebook.com/synkworld」 꼴이어도 맞추고, 핸들 없는 페북은 apiPageId로(11-18 — 페북 @synkworld 판정 줄이 계정 없이 쌓였다)
  const owners = accounts.filter(a => 연결.channelMatches(a, item.channel));
  const account = found?.account || (owners.length === 1 ? owners[0].key : null);
  const brandFromAccount = account ? (/^lab-/.test(account) ? 'LAB' : /^synkbrief-/.test(account) ? 'synkbrief' : /^yuhobuilds-/.test(account) ? 'yuhobuilds' : /^shift-/.test(account) ? 'SHIFT' : null) : null;
  if (!found || !found.info) return { folder: null, ambiguous: found?.ambiguous || null, account, brand: brandFromAccount, role: null, hook: null, hookSlot: null };
  const hook = 편.hookFor(found.info, { account, platform: r.platform });
  return { folder: found.info.folder, dir: found.info.dir, account, brand: found.info.brand || brandFromAccount, role: found.info.role || null, hook: hook.label, hookSlot: hook.slot,
    removed: 편.removedPost(found.info, r.postKey) };
}

// 계정 원장 그대로(계정 키 → 값) — LAB 계정 · 나라 · 칸별 절이 나라 · 시간대 · 칸 · 숫자 읽기 길을 읽는다(11-10)
function loadLedgerAccounts(repo) {
  try { return JSON.parse(fs.readFileSync(path.join(repo, 'docs', '마케팅', 'sns-계정.json'), 'utf8').replace(/^\uFEFF/, '')).accounts || {}; } catch { return {}; }
}

function loadAccounts(repo) {
  try {
    const { accounts } = JSON.parse(fs.readFileSync(path.join(repo, 'docs', '마케팅', 'sns-계정.json'), 'utf8'));
    return Object.entries(accounts || {}).map(([key, a]) => ({ key, platform: a.platform, handle: a.handle || '', ...(a.apiPageId ? { apiPageId: String(a.apiPageId) } : {}),
      ...(a.publicUrl ? { url: String(a.publicUrl) } : {}), ...(a.expectedChannelId ? { expectedChannelId: String(a.expectedChannelId) } : {}) }));
  } catch { return []; }
}

// ── 유튜브 쇼츠 탭(형식 다시 가르기) ────────────────────────────────────────

async function shortsLists(data, { skip = false, token = null } = {}) {
  const out = new Map();
  if (skip) return out;
  const channelIds = new Set(data.entries.filter(e => data.channels.find(c => c.id === e.channelId)?.platform === 'youtube').map(e => e.channelId));
  if (!channelIds.size) return out;
  let bearer = token;
  try {
    if (!bearer) {
      const publisher = require('./lib/sns-publisher.js');
      const credential = publisher.readCredential('lab-youtube', { allowLegacy: true });
      if (!credential) return out;
      bearer = (await publisher.googleAccessToken(credential)).accessToken;
    }
  } catch { return out; }
  for (const id of channelIds) {
    const channel = data.channels.find(c => c.id === id);
    const target = channel.externalId && /^UC[\w-]{22}$/.test(channel.externalId) ? { kind: 'channel', id: channel.externalId }
      : channel.handle ? { kind: 'handle', handle: String(channel.handle).replace(/^@/, '') } : null;
    if (!target) continue;
    try {
      const tab = await 배수.youtubeShortsTab({ target, token: bearer, count: 50 });
      if (tab.how !== 'shorts-playlist') continue;
      const times = tab.items.map(i => Date.parse(i.publishedAt)).filter(Number.isFinite);
      out.set(id, { ids: new Set(tab.items.map(i => i.id)), coversAt: tab.items.length >= 50 ? Math.min(...times) : 0 });
    } catch { /* 못 읽으면 서버 형식 그대로 */ }
  }
  return out;
}

// ── git: 남의 미커밋 건드리지 않기 ─────────────────────────────────────────

function git(repo, args) {
  return spawnSync('git', args, { cwd: repo, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
}

/** 그 파일의 미커밋 변경이 이 도구 몫(기획.md 끝 묶음·성과.json 자동판정 칸)뿐인가. 미커밋이 없으면 true */
function onlyMine(repo, rel, kind) {
  const st = git(repo, ['status', '--porcelain', '--', rel]);
  if (st.status !== 0) return false;
  if (!st.stdout.trim()) return true;
  const head = git(repo, ['show', `HEAD:${rel}`]);
  const work = fs.existsSync(path.join(repo, rel)) ? fs.readFileSync(path.join(repo, rel), 'utf8') : null;
  if (work === null) return false;
  if (kind === 'json') {
    const strip = text => { try { const d = JSON.parse(String(text).replace(/^﻿/, '')); delete d.자동판정; return JSON.stringify(d); } catch { return null; } };
    if (head.status !== 0) return strip(work) === '{}';
    return strip(work) !== null && strip(work) === strip(head.stdout);
  }
  if (head.status !== 0) return false;
  const strip = text => {
    const s = text.indexOf(편.BLOCK_START), e = text.indexOf(편.BLOCK_END);
    return (s >= 0 && e > s ? text.slice(0, s) + text.slice(e + 편.BLOCK_END.length) : text).replace(/\s+$/, '');
  };
  return strip(work.replace(/\r\n/g, '\n')) === strip(head.stdout.replace(/\r\n/g, '\n'));
}

// ── 편 폴더에 쓸 것 ────────────────────────────────────────────────────────

function folderPayload(items) {
  const 판 = items.map(({ item, meta, lines }) => {
    const r = item.record;
    const 시점 = {};
    for (const line of lines) {
      시점[POINT_LABEL[line.point]] = {
        관측: line.observedAt, 지표: line.metrics, 평소대비: line.multiple ? { 배수: line.multiple.value, 중앙값: line.multiple.median, 편수: line.multiple.n,
          ...(line.multiple.basis === 판정.SAME_AGE ? { 기준: '앞선 편 같은 나이' } : {}) } : null,
        위치: Object.fromEntries(Object.entries(line.standing).map(([m, s]) => [판정.METRICS[m]?.label || m, `${({ top25: '상위 25%', bottom25: '하위 25%', middle: '보통' })[s.label]} · ${s.n}편`])),
        판정: line.verdict, 다음: line.next, 까닭: line.reason,
      };
    }
    return {
      계정: meta.account, 채널: 채널이름(r.platform, item.channel), 주소: r.url, 형식: r.format, 게시: r.publishedAt,
      훅: meta.hook, 역할: meta.role, 시점, 화면필요: item.screenNeeded.map(m => 판정.METRICS[m]?.label || m),
      ...(r.screen ? { 화면: { 읽은때: r.screen.at, 지표: r.screen.metrics } } : {}),
    };
  });
  return { 설명: 'tools/게시성과.js가 회사 서버 기록으로 다시 쓴다(AI 없음). 판정 규칙과 칸 뜻은 docs/마케팅/게시성과.md', 판 };
}

function planLines(items) {
  const out = ['## 숫자 판정 (자동)', '', '회사 서버가 받은 24시간·72시간·7일 숫자로 `tools/게시성과.js`가 판정한다(v2 §6, 「상위 25%」는 같은 계정·형식 이전 4편부터 네 숫자로만). 전체 표는 [게시 성과](../게시성과.md).', ''];
  for (const { item, meta, lines } of items) {
    const name = `${채널이름(item.record.platform, item.channel)}${meta.hook ? ` · 훅 ${meta.hookSlot ? meta.hookSlot + ' ' : ''}${meta.hook}` : ''}`;
    for (const line of lines) out.push(`- ${name} ${POINT_LABEL[line.point]}(${kst(line.observedAt)}): ${line.line}`);
    if (item.screenNeeded.length) out.push(`- ${name} 화면 필요(금요일에 모아 읽음): ${item.screenNeeded.map(m => 판정.METRICS[m]?.label || m).join(' · ')}`);
  }
  return out;
}

// ── 2주 시험(시청자수요조사 6-9 — 판정은 lib/게시성과시험.js) ─────────────────

const 퍼센트 = v => 판정.valueText('stayedToWatchPct', v);
const 폴더글 = folder => (folder ? `[${folder}](${encodeURI(folder)}/)` : '편 폴더 못 찾음');
/** 배수의 기준 이름 — 같은 나이 · 그 시각 최근 12편(10-31에 이미 굳어 옛 정의로 남은 판정 줄) */
const 평소글 = m => (m.basis === 판정.SAME_AGE ? `앞선 ${m.n}편 같은 나이 중앙값` : `최근 ${m.n}편 중앙값`);

/** 곳 하나의 셈 — 「인스타 2/3(아직 1)」 = 그 곳을 준비.json에 잡은 편 3 가운데 기준을 넘은 편 2 */
function 시험셈글(d) {
  const more = [d.아직 ? `아직 ${d.아직}` : null, d.부족 ? `자료 부족 ${d.부족}` : null].filter(Boolean);
  return `${d.이름} ${d.넘음}/${d.n}${more.length ? `(${more.join(' · ')})` : ''}`;
}

function 시험판정글(v) {
  if (v.값 === '계속' || v.값 === '멈춤') return `**${v.값}**`;
  if (v.값 === '엇갈림') return '엇갈림(판단 안 함)';
  return `${v.값}${v.까닭 ? `(${v.까닭})` : ''}`;
}

/** 「07시 제작이 먼저 볼 것」의 한 줄 */
function 시험먼저(t) {
  const head = '- **2주 시험 갈래**(시청자수요조사 6-9 — 멈춘 갈래는 그 표의 「떨어지면」 칸대로)';
  if (!t.갈래들.length) {
    return `${head}: ${t.판정없는편.length ? `시험 편 ${t.판정없는편.length}개에 셀 판이 없다(아래 「2주 시험」)` : '「시험」 칸이 붙은 편이 아직 없다'}`;
  }
  const of = 값 => t.갈래들.filter(g => g.판정.값 === 값).map(g => `${g.계정.shown} ${g.갈래}(${g.dims.map(d => `${d.이름} ${d.넘음}/${d.n}`).join(' · ')})`);
  const rest = {};
  for (const g of t.갈래들) if (g.판정.값 !== '계속' && g.판정.값 !== '멈춤') rest[g.판정.값] = (rest[g.판정.값] || 0) + 1;
  const restN = Object.values(rest).reduce((a, b) => a + b, 0);
  return `${head}: 계속 — ${of('계속').join(' · ') || '없음'} / 멈춤 — ${of('멈춤').join(' · ') || '없음'}`
    + (restN ? ` / 그 밖 ${restN}갈래(${Object.entries(rest).map(([k, n]) => `${k} ${n}`).join(' · ')})` : '');
}

/** 「2주 시험」 절 — 갈래 표 + 편 표 */
function 시험절(t) {
  const 기준 = 시험.기준;
  const 창 = Object.entries(기준.창).map(([이름, w]) => `「${이름}」 ${w.시작.slice(5)} ~ ${w.끝.slice(5)}`).join(' · ');
  const 여러시험 = new Set(t.판들.map(x => x.시험.이름)).size > 1;
  const 편칸 = g => `${g.게시편수}${g.편수 > g.게시편수 ? `(+예정 ${g.편수 - g.게시편수})` : ''}${g.표만수 ? ` · 앞 ${g.센편수}편만 셈` : ''}`;
  const 갈래줄 = t.갈래들.map(g => `| ${cell(g.시험)} | ${cell(`${g.계정.shown}(${g.platforms.map(p => 판정.PLATFORM_LABEL[p] || p).join('·')})`)} | ${cell(g.갈래)} | ${편칸(g)} | ${cell(g.dims.map(시험셈글).join(' · '))} | ${g.방향} | ${cell(시험판정글(g.판정))} | ${cell(g.목표 || '—')} |`);
  const 편줄 = t.판들.map(x => {
    const v = x.조회.값;
    const 조회 = v === null ? (x.빈판 || x.판정 === '아직' ? '—' : '못 받음')
      : x.조회.상태 === '씀' ? `${수(v)}회 · ${x.multiple ? `${배글(x.multiple.value)}(${평소글(x.multiple)} ${수(Math.round(x.multiple.median))})` : '평소 대비 못 잼'}`
        : x.조회.상태 === '화면' ? `${수(v)}회(화면) · 평소 대비 못 잼` : `${수(v)}회 · 안 씀`;
    let 삼초 = '—';
    if (x.platform === 'instagram' && !x.빈판) {
      const 표 = x.삼초 ? [x.삼초.추정 ? '추정' : null, x.삼초.때 === '72시간' ? '72시간 값' : x.삼초.때 === '화면' ? '화면' : null].filter(Boolean) : [];
      삼초 = x.삼초 ? `${퍼센트(x.삼초.value)}${표.length ? `(${표.join(' · ')})` : ''}` : x.판정 === '아직' ? '—' : '없음';
    }
    let 본 = '—';
    if (x.platform === 'youtube') {
      const b = x.본비율;
      const 값글 = b.value === null ? null : `${퍼센트(b.value)}(화면)`;
      const 뒤 = { 첫편: '첫 편이라 판정에서 뺌', '72시간 전': '72시간 전이라 아직', '72시간 뒤 다시 읽기': '72시간 전에 읽은 값 — 다시 읽기', '견줄 지난 편 없음': '견줄 지난 편 없음' };
      if (b.상태 === '첫 편') 본 = [값글, 뒤.첫편].filter(Boolean).join(' · ');
      else if (b.상태 === '화면 필요') 본 = '화면 필요';
      else if (b.상태 === '위' || b.상태 === '아래') 본 = `${값글} · 지난 ${b.n}편 중앙 ${퍼센트(b.median)}보다 ${b.상태}`;
      else if (뒤[b.상태] && 값글) 본 = `${값글} · ${뒤[b.상태]}`;
    }
    const 안셈 = x.창밖 ? ' · 창 밖이라 갈래에 안 셈' : x.따로 ? ' · 준비.json 판에 없어 갈래에 안 셈' : x.표만 ? ' · 넷째 편부터라 갈래에 안 셈' : '';
    const 판 = `${x.판정 === '기준 넘음' || x.판정 === '못 넘음' ? `**${x.판정}**` : x.판정}${x.까닭 ? `(${x.까닭})` : ''}${안셈}`;
    const 게시 = x.publishedAt ? `${kst(x.publishedAt)}${x.예정 ? ' 예정' : ''}` : '—';
    return `| ${게시} | ${폴더글(x.folder)} | ${cell(x.channel)} | ${cell(여러시험 ? `${x.시험.이름} · ${x.시험.갈래}` : x.시험.갈래)} | ${cell(조회)} | ${cell(삼초)} | ${cell(본)} | ${cell(판)} |`;
  });
  return [
    '## 2주 시험',
    '',
    `편 폴더 \`게시/준비.json\`에 \`"시험": {"이름": "2주 시험 10-26", "갈래": "A 장치형"}\`이 붙은 편만 본다(${창}, [시청자수요조사](시청자수요조사_20261022.md) 6-5·6-9). 위의 「상위·하위 25%」(이전 4편부터)와 따로, 첫 편부터 닿는 기준으로 빨리 판단한다. **기준 숫자는 가설이다 — 첫 주 숫자로 다시 정한다.**`,
    '',
    `- **판:** 그 편 준비.json 「판」의 계정 가운데 서버가 받는 유튜브·인스타·틱톡·페북이다 — 장부에 아직 줄이 없는 판도 「올리기 전」·「판정 줄 기다림」으로 들고, 그 판의 때(게시 → 예정 시각 → 같은 편 첫 게시 → 슬롯) 뒤 72시간 창이 닫혀도 안 오면 자료 부족이다. 준비.json에 없는 판은 표에만 보이고, sns-계정.json에 없는 계정 키는 「계정 키 확인」으로 적고 그 편이 든 갈래를 정하지 않는다.`,
    `- **판정:** 72시간 조회가 평소(판정 줄의 「평소 대비」 — 같은 계정·형식에서 앞서 올린 최근 12편의 72시간 조회 중앙값, 앞선 편이 ${판정.MULTIPLE_MIN}편 미만이면 못 잼)의 ${기준.배수}배 이상이면 기준 넘음. 기존 판정이 비교에 쓴 값만 쓴다(측정 창 밖에서 관측한 값은 「안 씀」). 인스타 판은 3초 유지율(24시간, 못 쓰면 72시간 값)도 ${기준.삼초유지}% 이상이어야 한다(「추정」은 서버가 어림한 값이라 평균 시청과 함께 본다). 유튜브 본 비율은 게시 72시간 뒤에 화면에서 읽은 값(\`--적기 <주소> 본비율=…\`)을 지난 편들 중앙값과 견준다 — 장부에 앞선 편이 없는 채널 첫 편은 견줄 수 없어 판정에서 뺀다.`,
    `- **갈래(같은 시험·계정·갈래):** 실제로 올린 편을 게시 순으로 앞 ${기준.편수}편만 센다(예정 편은 기다림일 뿐이고, 넷째 편부터는 표에만). 올린 편이 ${기준.편수}편이 안 되면 아직이다. 곳마다 그 곳을 고른 편 가운데 ${기준.넘을편수}편이 넘으면 「계속」, 남은 판이 다 넘어도 못 미치면 「멈춤」(재진 판이 ${기준.넘을편수}편은 있어야 한다 — 창이 닫혀 값이 끝내 없는 판은 기다리지 않는다). 두 플랫폼에 올린 계정은 두 곳이, 유튜브 하나인 계정은 조회와 본 비율이 같은 방향일 때만 판정하고 다르면 「엇갈림」이다(6-5). 계정은 채널 핸들(페북 교차 게시는 따로)이고, 목표(우리 최고 편)는 보이기만 한다.`,
    '',
    '| 시험 | 계정 | 갈래 | 편 | 기준 넘은 편 | 방향 | 판정 | 목표(우리 최고 편) |',
    '|---|---|---|---|---|---|---|---|',
    ...(갈래줄.length ? 갈래줄 : ['| 아직 없음 | — | — | — | — | — | — | — |']),
    '',
    '| 게시(KST) | 편 | 판 | 갈래 | 72시간 조회 · 평소 대비 | 3초 유지(인스타) | 본 비율(유튜브) | 판정 |',
    '|---|---|---|---|---|---|---|---|',
    ...(편줄.length ? 편줄 : ['| — | — | — | — | — | — | — | 아직 없음 |']),
    '',
    ...(t.판정없는편.length ? [`- 셀 판을 못 찾은 시험 편(준비.json 「판」이 서버가 받는 계정으로 이어지지 않고 판정 줄도 없다 — 판 계정 키와 sns-계정.json을 본다): ${t.판정없는편.map(x => `${폴더글(x.folder)}(${x.시험.갈래})`).join(' · ')}`, ''] : []),
    ...(t.칸오류.length ? [`- 「시험」 칸을 읽지 못한 편: ${t.칸오류.map(x => `${폴더글(x.folder)} — ${x.오류}`).join(' · ')}`, ''] : []),
    ...(t.키확인.length ? [`- 계정 키 확인(준비.json 「판」의 계정 키를 sns-계정.json에서 못 찾아 어느 판인지 모른다 — 그 편이 든 갈래는 정하지 않는다): ${t.키확인.map(x => `${폴더글(x.folder)} ${x.key}(${x.까닭})`).join(' · ')}`, ''] : []),
    ...(Object.keys(t.안셈).length ? [`- 2주 시험에 세지 않는 판(서버 체크포인트가 없는 플랫폼): ${Object.entries(t.안셈).map(([pl, n]) => `${안셈이름[pl] || pl} ${n}`).join(' · ')}`, ''] : []),
  ];
}

/** 서버가 게시 성과를 받지 않는 플랫폼의 이름(sns-계정.json platform → 보일 이름) — 없으면 그 값 그대로 */
const 안셈이름 = Object.freeze({ 'naver-blog': '네이버 블로그', tistory: '티스토리', 'naver-clip': '네이버 클립', xiaohongshu: '샤오훙수', threads: '스레드', x: 'X', linkedin: '링크드인', telegram: '텔레그램', douyin: '더우인', vk: 'VK' });

/** 미리 보기 한 줄 — 「시험 편 N · 판 N · 갈래 N(계속 1 · 아직 2)」 */
function 시험요약글(t) {
  const by = {};
  for (const g of t.갈래들) by[g.판정.값] = (by[g.판정.값] || 0) + 1;
  const 편수 = new Set([...t.판들.map(x => x.folder), ...t.판정없는편.map(x => x.folder)]).size;
  return `시험 편 ${편수} · 판 ${t.판들.length} · 갈래 ${t.갈래들.length}${t.갈래들.length ? `(${Object.entries(by).map(([k, n]) => `${k} ${n}`).join(' · ')})` : ''}`
    + (t.칸오류.length ? ` · 시험 칸 오류 ${t.칸오류.length}` : '') + (t.키확인.length ? ` · 계정 키 확인 ${t.키확인.length}` : '');
}

// ── 요약 ──────────────────────────────────────────────────────────────────

function contentJudgments(ledger, index, connections) {
  const usableLedger = ledger.filter(l => !connections.has(l.post) || connections.get(l.post).group === '콘텐츠');
  const latest = [...latestJudgments(usableLedger).values()].map(l => {
    const found = index?.resolve?.(l.post);
    return found?.info ? { ...l, folder: found.info.folder, account: found.account || l.account, brand: found.info.brand || l.brand } : l;
  });
  return { usableLedger, latest };
}

async function 선택예측(ledger) {
  try { return await require('./lib/게시성과고유진단.js').요약고유예측(ledger); }
  catch { return null; }
}

function summarize({ ledger, now, unregistered = [], unmapped = [], index = null, accounts = [], labAccounts = {}, sovereignForecast = null }) {
  const connections = 연결.latest(ledger);
  const excluded = [...connections.values()].filter(l => l.group !== '콘텐츠');
  const { usableLedger, latest } = contentJudgments(ledger, index, connections);
  const recentCut = now - RECENT_DAYS * 86_400_000;
  const byPost = new Map();
  for (const l of latest) {
    if (!byPost.has(l.post)) byPost.set(l.post, []);
    byPost.get(l.post).push(l);
  }
  const order = { '24h': 0, '72h': 1, '7d': 2 };
  const main = [...byPost.values()].map(list => list.sort((a, b) => order[b.point] - order[a.point])[0]);
  const recent = main.filter(l => Date.parse(l.publishedAt) >= recentCut).sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
  const wins = recent.filter(l => l.verdict === '상위 25%');
  const losses = recent.filter(l => l.verdict === '하위 25%');
  const hot = recent.filter(l => l.multiple && l.multiple.value !== null && l.multiple.value >= 3);

  const at = (l, p) => latest.find(x => x.post === l.post && x.point === p);
  const tableBy = (keyOf) => {
    const groups = new Map();
    for (const l of main) {
      const key = keyOf(l);
      if (!key) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(l);
    }
    return [...groups.entries()].map(([key, list]) => {
      const m72 = list.map(l => at(l, '72h')?.multiple?.value).filter(v => typeof v === 'number');
      const m7 = list.map(l => at(l, '7d')?.multiple?.value).filter(v => typeof v === 'number');
      const verdicts = { '상위 25%': 0, 보통: 0, '하위 25%': 0, 기타: 0 };
      for (const l of list) verdicts[['상위 25%', '보통', '하위 25%'].includes(l.verdict) ? l.verdict : '기타'] += 1;
      return { key, list, n: list.length, m72: 배수.median(m72), m72n: m72.length, m7: 배수.median(m7), m7n: m7.length, verdicts,
        brands: [...new Set(list.map(l => l.brand).filter(Boolean))] };
    }).sort((a, b) => (b.m72 ?? -1) - (a.m72 ?? -1) || b.n - a.n);
  };
  const hooks = tableBy(l => l.hook);
  const roles = tableBy(l => l.role);
  const noHook = main.filter(l => !l.hook).length;
  const noRole = main.filter(l => !l.role).length;
  const verdictText = v => `${v['상위 25%']}·${v.보통}·${v['하위 25%']}·${v.기타}`;
  const nameOf = l => (l.folder ? `[${l.folder}](${encodeURI(l.folder)}/)` : '편 폴더 못 찾음');
  const screenRows = main.filter(l => l.folder && l.screenNeeded && l.screenNeeded.length && Date.parse(l.publishedAt) >= recentCut)
    .sort((a, b) => String(a.publishedAt).localeCompare(String(b.publishedAt)));
  const lastAt = ledger.map(l => l.at).filter(Boolean).sort().pop();
  const test = 시험.시험판정({ ledger: usableLedger, screens: screensOf(usableLedger), index, accounts, now });
  // 관문과 실제 반응(11-08) — 재기만 하는 표라 읽다 막혀도 요약 전체를 멈추지 않는다
  let 관문절 = [];
  try { 관문절 = 관문.요약절(관문.표({ judgments: latest, index, now })); } catch { 관문절 = []; }
  let 새방향 = [];
  try { 새방향 = 관문.새방향절(관문.새방향표({ judgments: latest })); } catch { 새방향 = []; }
  // LAB 칸별 표의 편 형식(11-11 Fable 5.2 P2-12) — 판정 줄의 편(색인 → 줄에 적힌 폴더)의 준비.json 「돌림」.형식, 편을 못 찾으면 null
  const 편형식 = index ? (l) => {
    const info = index.resolve?.(l.post)?.info || (l.folder ? index.folders?.get(l.folder) : null);
    return info ? 나라.형식Of(info.prep, info.folder || path.basename(String(info.dir || ''))) : null; // 12-07 v2 확인 검수 GB7: 폴더 이름도 넘긴다
  } : null;

  const lines = [
    '# 게시 성과 판정',
    '',
    `> \`node tools/게시성과.js\`가 장부(\`docs/_ops/게시성과.jsonl\`)에서 다시 만드는 요약이다. 손으로 고치지 않는다. 판정이 마지막으로 바뀐 때: ${lastAt ? kst(lastAt) + ' KST' : '—'}.`,
    '> 숫자는 회사 서버가 받은 값이다(24·72시간 = 게시 성과 체크포인트, 7일 = 하루 한 번 모은 게시물 숫자 가운데 게시 168시간에 가장 가까운 값). 빈칸은 못 받았다는 뜻이지 0이 아니다.',
    '> 판정 규칙(v2 §6): 「상위·하위 25%」는 같은 계정·형식 이전 4편부터, 네 숫자(초반 유지·평균 시청과 완주·보내기와 저장·맞춤 도구 유입)로만 가른다. 조회는 보이기만 한다. 「평소 대비」 = 이 편 조회 ÷ 같은 계정·형식에서 이 편 앞에 올린 최근 12편이 같은 나이(같은 시점 판정)에 낸 조회의 중앙값(이 편 뺌, 앞선 편 4편부터 — 10-31부터). 10-31에 이미 굳어 있던 판정 줄(「최근 N편 중앙값」)만 그 시각 최근 12편이 그때까지 받은 조회와 견준 옛 정의로 남았다 — 나이가 다른 편이 섞인 값이라 같은 나이 배수와 견주지 않는다.',
    '',
    '## 07시 제작이 먼저 볼 것',
    '',
    시험먼저(test),
    `- **이긴 편(최근 ${RECENT_DAYS}일 상위 25%)** → 같은 형식으로 세 편 더 · 다른 씨앗·국가 계정에 현지어판 · 맞춤 프로그램 편 설정: ${wins.length ? wins.map(l => `${nameOf(l)} ${l.channel} ${POINT_LABEL[l.point]}${l.hook ? `(훅 ${l.hook})` : ''}`).join(' · ') : '없음'}`,
    `- **하위 25%** → 훅을 바꾼 판을 다른 씨앗 계정에서 시험하거나 접기(같은 계정 재게시·본문 고치기 없음): ${losses.length ? losses.map(l => `${nameOf(l)} ${l.channel}${l.hook ? `(훅 ${l.hook})` : ''}`).join(' · ') : '없음'}`,
    `- **평소 대비 3배 넘은 편**(판정과 별개로 소재·훅을 다시 볼 편): ${hot.length ? hot.map(l => `${nameOf(l)} ${l.channel} ${POINT_LABEL[l.point]} ${배글(l.multiple.value)}`).join(' · ') : '없음'}`,
    `- **훅 이름표:** ${hooks.filter(h => h.m72n >= 2).length ? hooks.filter(h => h.m72n >= 2).map(h => `${h.key} ${배글(h.m72)}(${h.m72n}판)`).join(' · ') : '72시간 배수가 둘 이상 쌓인 이름표가 아직 없다'} — 판이 적은 이름표는 우연일 수 있다. 이름표·역할 없는 판 ${noHook}·${noRole}(10-21 전 편은 첫 줄에 이름표가 없다).`,
    '',
    ...시험절(test),
    ...관문절,
    ...새방향,
    ...나라.절({ ledger: usableLedger, accounts: labAccounts, now, 편형식 }),
    '## 훅 이름표별',
    '',
    '| 이름표 | 판 | 72시간 배수 중앙값 | 7일 배수 중앙값 | 상위·보통·하위·그 밖 | 브랜드 |',
    '|---|---|---|---|---|---|',
    ...(hooks.length ? hooks.map(h => `| ${cell(h.key)} | ${h.n} | ${배글(h.m72)}${h.m72n ? ` (${h.m72n})` : ''} | ${배글(h.m7)}${h.m7n ? ` (${h.m7n})` : ''} | ${verdictText(h.verdicts)} | ${cell(h.brands.join('·') || '—')} |`)
      : ['| 아직 없음 | — | — | — | — | — |']),
    '',
    '배수는 판마다 그 시점 값의 중앙값이다(괄호는 값이 있는 판 수 — 10-31에 이미 굳은 판정은 옛 정의 배수). 「그 밖」은 자료 부족·엇갈림. 이름표는 기획.md 첫 줄 「훅: A <이름표> · B <이름표>」(A는 인스타·페북·틱톡, B는 유튜브 — 준비.json 판마다 "훅"을 적으면 그것)에서 읽는다.',
    '',
    '## 역할별',
    '',
    '| 역할 | 판 | 72시간 배수 중앙값 | 역할 지표(72시간, ‰) | 상위·보통·하위·그 밖 |',
    '|---|---|---|---|---|',
    ...(roles.length ? roles.map(r => {
      const def = ROLE_METRIC[r.key];
      const vals = def ? r.list.map(l => def.of(at(l, '72h')?.metrics || {})).filter(v => typeof v === 'number') : [];
      const mid = 배수.median(vals);
      return `| ${cell(r.key)} | ${r.n} | ${배글(r.m72)}${r.m72n ? ` (${r.m72n})` : ''} | ${def ? `${def.label} ${mid === null ? '—' : Math.round(mid * 10) / 10}${vals.length ? ` (${vals.length})` : ''}` : '—'} | ${verdictText(r.verdicts)} |`;
    }) : ['| 아직 없음 | — | — | — | — |']),
    '',
    '역할 지표는 v2 §6 「한 주 역할」의 확인 숫자다 — 유입 = 공유÷도달(도달이 없으면 ÷조회), 육성 = 댓글÷조회, 권위 = 저장÷조회, 전환 = 맞춤 도구 유입÷조회(조회 천 회당). 역할은 준비.json "역할" → 기획.md 첫 줄 「역할 <유입|육성|권위|전환>」.',
    '',
    `## 최근 판정 (${RECENT_DAYS}일)`,
    '',
    '| 게시(KST) | 편 | 계정 | 시점 | 훅 · 역할 | 판정 줄 |',
    '|---|---|---|---|---|---|',
    ...(recent.length ? recent.map(l => `| ${kst(l.publishedAt)} | ${nameOf(l)} | ${cell(l.channel)} | ${POINT_LABEL[l.point]} | ${cell([l.hook, l.role].filter(Boolean).join(' · ') || '—')} | ${cell(l.line)} |`)
      : ['| — | — | — | — | — | 아직 없음 |']),
    '',
    '## 화면 필요 (금요일에 모아 읽는다)',
    '',
    '서버가 못 받는 칸이다 — 유튜브 본 비율(API 없음), 인스타 팔로우(API 없음), 통계 권한이 없는 계정의 조회·도달·공유·저장, 분석 권한이 없는 유튜브 채널의 평균 시청·평균 조회율·공유·구독(게시 6일째까지는 서버를 기다린다). 읽은 값은 `node tools/게시성과.js --적기 <게시 주소> 본비율=62.3 평균시청=11 --실행`으로 넣는다.',
    '',
    '| 게시(KST) | 편 | 계정 | 주소 | 읽을 칸 |',
    '|---|---|---|---|---|',
    ...(screenRows.length ? screenRows.map(l => `| ${kst(l.publishedAt)} | ${nameOf(l)} | ${cell(l.channel)} | ${cell(l.url)} | ${cell(l.screenNeeded.map(m => 판정.METRICS[m]?.label || m).join(' · '))} |`)
      : ['| — | — | — | — | 없음 |']),
    '',
    '## 서버에 등록되지 않은 게시',
    '',
    '편 폴더 게시결과.json에 「게시됨」으로 적혔는데 서버 게시 성과에 없는 주소다. 이 편은 판정이 쌓이지 않으니 작업실 「게시 주소로 추가」로 등록한다(24시간 창은 게시 + 30시간에 닫힌다). 「주소 없음」 줄은 서버가 재는 계정(인스타 · 페북 · 유튜브 · 틱톡) 판이 게시물 주소 없이 「게시됨」인 것이다 — 그 판의 공개 주소를 게시결과.json 「주소」에 적으면 다음 회차에 위 등록 줄로 바뀐다(14시 게시 작업 1단계 「어제 슬롯 판 공개 확인」). 게시물ID만 적힌 판(페북 페이지 게시물 번호 등)은 그 번호가 서버 등록 주소의 번호와 다르면 스스로 잇지 않는다 — 같은 게시물임을 확인한 뒤 --연결목록 요청의 「같은게시물」에 그 줄의 게시물ID를 글자 그대로 적어 잇는다(적혀 있던 번호는 「처음게시물ID」로 남는다). 주소만 손으로 적으면 번호가 어긋난 채 남는다.',
    '',
    ...(unregistered.length ? unregistered.map(u => (u.주소없음
      ? `- ${kst(u.at)} ${u.folder} · ${u.account} · 주소 없음${u.url ? `(게시물 주소가 아님: ${u.url})` : ''}`
      : `- ${kst(u.at)} ${u.folder} · ${u.account || '계정 모름'} · ${u.url}`)) : ['- 없음']),
    '',
    ...(unmapped.length ? ['## 편 폴더를 못 찾은 등록', '', '서버 등록은 있는데 어느 편인지 못 찾았다. 주소 없이 건 판은 계정 · 게시글지문 · 서버 글과 판 글이 맞으면 판정이 스스로 잇는다(캡션 연결, lib/게시성과캡션.js) — 여기 남은 것은 그 셋이 맞지 않은 것이다. 계정·원고·공개 주소를 대조한 뒤 --연결목록으로 기록한다. 시각만 비슷한 게시물은 잇지 않는다.', '',
      ...unmapped.map(u => `- ${kst(u.publishedAt)} ${u.channel} · ${u.url}${u.ambiguous ? ` (여러 폴더: ${u.ambiguous.join(', ')})` : ''}`), ''] : []),
    ...(excluded.length ? ['## 콘텐츠 비교에서 따로 둔 게시', '', '운영 시험·작품·공개 확인 대기는 일반 콘텐츠의 비교 표본과 기획 판정에서 뺀다. 원래 관측 숫자는 장부에 보존하고, 공개·삭제 상태를 바꾸지 않는다.', '',
      ...excluded.map(l => `- ${cell(l.group)} · ${l.folder || '운영 시험'} · ${l.account} · ${l.url} — ${cell(l.reason)}`), ''] : []),
  ];
  const comparison = renderInteractiveComparison(summarizeInteractive({ judgments: latest, index }));
  if (comparison) lines.push(comparison, '');
  if (sovereignForecast?.items?.length) lines.push(require('./lib/게시성과고유진단.js').고유예측마크다운(sovereignForecast), '');
  return lines.join('\n');
}

// 서버가 숫자를 받는 플랫폼의 계정(인스타 · 페북 · 유튜브 · 틱톡). 이 계정 판이 주소 없이 「게시됨」이면 서버 등록도 미등록 경고도
// 안 돼 판정이 조용히 빠진다(11-08 평가 — LAB 몽골 「와요」 인스타 · 페북처럼 Business Suite로 건 판이 「게시확인」 글만 남겼다).
const TRACKED_ACCOUNT = /instagram|facebook|youtube|tiktok/;

/** 게시결과.json에 「게시됨」인데 서버 등록에 없는 주소(최근 14일) — 서버가 재는 계정 판이 게시물 주소 없이 「게시됨」이면 주소없음으로 함께.
 * 장부의 콘텐츠 연결(사람 --연결목록 · 캡션 연결)이 그 편 · 계정에 게시결과에 안 적힌 게시물을 이어 두었으면, 그 수만큼만 주소없음 줄을 덜 띄운다
 * (판정은 쌓이고 있다). 이미 주소가 적힌 게시물의 연결은 세지 않는다 — 원 게시만 이어져 있을 때 주소 없는 재게시 경고까지 지우지 않게(GPT 검수 GA9) */
function unregisteredOf(index, registeredKeys, now, connections = new Map()) {
  const out = [];
  const covered = new Map();
  for (const l of connections.values()) {
    if (l.group !== '콘텐츠' || !l.folder) continue;
    const info = index.folders.get(l.folder);
    if (info && 연결.resultRows(info.result).some(r => r && 판정.postIdOf(r.주소)?.key === l.post)) continue;
    covered.set(`${l.folder}|${l.account}`, (covered.get(`${l.folder}|${l.account}`) || 0) + 1);
  }
  for (const info of index.folders.values()) {
    // 삭제 행은 원래 게시 시각을 그대로 쓸 수 있어 이력 순서와 같은 계정의 게시물 번호로 판별한다.
    const history = 연결.resultRows(info.result);
    const removed = new Map();
    for (const [i, row] of history.entries()) {
      if (!row?.계정 || !['지움', '삭제됨'].includes(row.상태)) continue;
      const key = 판정.postIdOf(row.주소)?.key;
      if (key) removed.set(row.계정 + '|' + key, i);
    }
    for (const [i, p] of history.entries()) {
      if (!p || p.상태 !== '게시됨') continue;
      const at = Date.parse(p.시각);
      if (!Number.isFinite(at) || at < now - RECENT_DAYS * 86_400_000 || at > now) continue;
      const id = 판정.postIdOf(p.주소);
      if (!id) {
        const key = `${info.folder}|${p.계정}`;
        if (covered.get(key) > 0) { covered.set(key, covered.get(key) - 1); continue; }
        if (typeof p.계정 === 'string' && TRACKED_ACCOUNT.test(p.계정)) out.push({ folder: info.folder, account: p.계정, url: p.주소 || null, at, 주소없음: true });
        continue;
      }
      // 텔레그램 · 샤오훙수 · 스레드 · RUTUBE는 「게시 주소로 추가」로 등록하는 플랫폼이 아니다 — 서버 하루 숫자가 들어오면 판정한다(11-19)
      if (removed.get(p.계정 + '|' + id.key) > i) continue;
      if (registeredKeys.has(id.key) || !판정.API_PLATFORMS.has(id.platform)) continue;
      out.push({ folder: info.folder, account: p.계정 || null, url: p.주소, at });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

// ── 실행 ──────────────────────────────────────────────────────────────────

function 인자(argv) {
  const o = { 실행: false, json: false, 캐시: null, 저장소: null, 적기: null, 값들: [], 화면목록: false, 요약: false, 쇼츠안읽음: false, 나이: null, 안올림: process.env.SYNK_POST_PERF_NO_PUSH === '1' };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--실행') o.실행 = true;
    else if (a === '--고유예측') o.고유예측 = true;
    else if (a === '--전체형식') o.전체형식 = true;
    else if (a === '--원장보상백필') o.원장보상백필 = true;
    else if (a === '--특징보강백필') o.특징보강백필 = true;
    else if (a === '--드라이런') o.드라이런 = true;
    else if (['--장부', '--기존키파일', '--스풀'].includes(a)) {
      const file = argv[++i];
      if (!file || file.startsWith('--')) throw Error(a + '에 경로를 지정합니다.');
      o[a.slice(2)] = path.resolve(file);
    }
    else if (a === '--json') o.json = true;
    else if (a === '--캐시') o.캐시 = argv[++i];
    else if (a === '--저장소') o.저장소 = argv[++i];
    else if (a === '--연결목록') o.연결목록 = argv[++i];
    else if (a === '--적기') o.적기 = argv[++i];
    else if (a === '--적기목록') o.적기목록 = argv[++i];
    else if (a === '--화면목록') o.화면목록 = true;
    else if (a === '--요약') o.요약 = true;
    else if (a === '--참여비교') o.참여비교 = true;
    else if (a === '--폴더') {
      o.폴더 = argv[++i];
      if (!o.폴더 || o.폴더.startsWith('--')) throw new Error('--폴더에 경로를 지정합니다.');
    }
    else if (a === '--언어') {
      o.언어 = argv[++i];
      if (!['mn', 'all'].includes(o.언어)) throw new Error('--언어는 mn 또는 all을 지정합니다.');
    }
    else if (a === '--쇼츠안읽음') o.쇼츠안읽음 = true;
    else if (a === '--안올림') o.안올림 = true;
    else if (a === '--안따라감') o.안따라감 = true;
    else if (a === '--나이') o.나이 = Number(argv[++i]);
    else if (a === '--지문분석') o.지문분석 = true;
    else if (a === '--시점') o.시점 = argv[++i];
    else if (a === '--최소표본') o.최소표본 = Number(argv[++i]);
    else if (/^[^=\s-][^=\s]*=/.test(a)) o.값들.push(a);
    else if (a === '-h' || a === '--help') o.도움 = true;
    else throw new Error(`모르는 인자: ${a}`);
  }
  if (o.폴더 && !o.참여비교) throw new Error('--폴더는 --참여비교와 함께 사용합니다.');
  if (o.전체형식 && !o.고유예측) throw Error('--전체형식은 --고유예측과 함께 사용합니다.');
  if ([o.고유예측, o.원장보상백필, o.특징보강백필].filter(Boolean).length > 1) throw Error('--고유예측과 --원장보상백필, --특징보강백필은 따로 실행합니다.');
  if (o.특징보강백필 && (o.값들.length || argv.some(a => a.startsWith('--') &&
      !['--특징보강백필', '--장부', '--실행', '--드라이런', '--json', '--help'].includes(a)))) {
    throw Error('--특징보강백필에는 --장부, --실행, --드라이런, --json만 함께 지정합니다.');
  }
  if (!o.원장보상백필 && ((!o.특징보강백필 && (o.드라이런 || (o.장부 && !o.고유예측))) || o.기존키파일 || o.스풀)) throw Error('--원장보상백필을 함께 지정합니다.');
  return o;
}

/** --적기목록 파일을 읽는다. 빈 줄과 「#」 줄은 건너뛴다. → [{ 줄번호, 주소, 값들 }] */
function 적기목록읽기(file) {
  const text = fs.readFileSync(path.resolve(file), 'utf8').replace(/^﻿/, '');
  const out = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const s = raw.trim();
    if (!s || s.startsWith('#')) return;
    const [주소, ...값들] = s.split(/\s+/);
    if (!값들.length) throw new Error(`--적기목록 ${i + 1}번째 줄: 주소 뒤에 「칸=값」이 없다`);
    out.push({ 줄번호: i + 1, 주소, 값들 });
  });
  return out;
}

function 화면값(pairs) {
  const metrics = {};
  for (const pair of pairs) {
    const m = /^([^=]+)=([\d.,]+)%?$/.exec(pair);
    if (!m) throw new Error(`「${pair}」를 읽지 못했다. 「이름=숫자」 꼴로 적는다`);
    const key = SCREEN_NAMES[m[1]] || (판정.METRICS[m[1]] ? m[1] : null);
    if (!key) throw new Error(`「${m[1]}」는 칸 이름이 아니다. 쓸 수 있는 것: ${Object.keys(SCREEN_NAMES).join(' ')}`);
    const value = Number(m[2].replace(/,/g, ''));
    if (!판정.validValue(value, key)) throw new Error(`「${pair}」 값이 칸에 맞지 않는다`);
    metrics[key] = value;
  }
  if (!Object.keys(metrics).length) throw new Error('적을 값이 없다');
  return metrics;
}

async function 서버읽기(o) {
  if (o.캐시) return require('./lib/게시성과읽기.cjs').다듬기(JSON.parse(fs.readFileSync(o.캐시, 'utf8')));
  // 하루 숫자는 45일(굳히기 10일 + 7일 점 + 비교할 옛 편의 여유), 게시물은 채널마다 최신 80편(하루 여러 편 올리는 채널도 12편 기준이 남게)
  return require('./lib/게시성과읽기.cjs').읽기({ days: 45, perChannel: 80 });
}

/** 판정은 관측 10일 뒤에 굳힌다 — 서버가 옛 하루 숫자를 지우면(유튜브 공개 통계 연결은 30일) 비교 표본이 줄어 이미 낸 판정이 흔들리지 않게. */
const FREEZE_MS = 10 * 86_400_000;

async function run(o, { now = Date.now(), shorts = null, data = null, 실사학습 = null } = {}) {
  const repo = path.resolve(o.저장소 || REPO_DEFAULT);
  const ledgerFile = path.join(repo, LEDGER);
  const summaryFile = path.join(repo, SUMMARY);
  const { ledger, eol, state } = readLedgerFile(ledgerFile);
  const addedScreens = [];
  const report = { 결과: '미리 보기', 새판정: [], 편쓰기: [], 건너뜀: [], 올리기: null };

  if (o.요약) {
    const sovereignForecast = await 선택예측(ledger);
    const text = summarize({ ledger, now, sovereignForecast, index: 편.buildIndex(path.join(repo, 'docs', '마케팅'), 연결.latest(ledger)), accounts: loadAccounts(repo), labAccounts: loadLedgerAccounts(repo) });
    if (o.실행) writeSummary(summaryFile, text + '\n');
    // 12-07 v2 확인 검수 CA6 — --요약 --실행(서버자동화 받기가 PC에서 부른다)도 PULSE 실사 학습을 비차단으로 다시 만든다.
    // 올리기는 하지 않는다 — 바뀐 파일은 받기 남은일이 도구 몫(마지막 쓰기 해시)을 확인해 함께 올리거나 다음 --실행이 올린다.
    if (o.실행 && process.env.SYNK_POST_PERF_NO_PUSH !== '1') {
      const 쓴 = new Set();
      실사학습갱신(repo, 쓴, report, { 실사학습, now, 올림: false });
      if (쓴.size) report.쓴파일 = [...쓴];
    }
    report.결과 = o.실행 ? '요약 다시 만듦' : '미리 보기';
    report.요약 = text;
    return report;
  }

  const source = data || await 서버읽기(o);
  const accounts = loadAccounts(repo);
  const requests = o.연결목록 ? JSON.parse(fs.readFileSync(path.resolve(o.연결목록), 'utf8').replace(/^\uFEFF/, '')) : [];
  const linkPlans = 연결.prepare(repo, requests, source, accounts, ledger, now);
  const linkLines = linkPlans.filter(p => p.changed).map(p => p.line);
  report.연결 = linkPlans.map(p => ({ post: p.line.post, 편: p.line.folder, 계정: p.line.account, 구분: p.line.group, 변경: p.changed }));
  // 미리 보기에도 같은 연결을 적용하되 파일·장부는 --실행에서만 쓴다.
  const connections = 연결.latest([...ledger, ...linkLines]);
  // 편 색인은 연결 Map을 그대로 들고 있다 — 아래 캡션 연결을 Map에 더하면 색인도 그것으로 찾는다
  const index = 편.buildIndex(path.join(repo, 'docs', '마케팅'), connections);
  // 캡션 연결(11-18) — 주소 없이 걸린 판의 게시물을 계정 · 게시글지문 · 같은 글로 잇는다(lib/게시성과캡션.js). 장부에만 쓰고 게시결과.json은 고치지 않는다
  let autoLines = [];
  try {
    const { requests, skipped } = 캡션.요청들({ repo, server: source, accounts, index, connections });
    const { plans, failed } = 캡션.준비(repo, requests, source, accounts, [...ledger, ...linkLines], now);
    autoLines = plans.filter(p => p.changed).map(p => p.line);
    for (const line of autoLines) connections.set(line.post, line);
    report.캡션연결 = autoLines.map(l => ({ post: l.post, 편: l.folder, 계정: l.account, ...(l.how && l.how !== '캡션' ? { 방법: l.how } : {}) }));
    report.캡션못이음 = [...failed, ...skipped.filter(s => s.account)];
  } catch (e) { report.캡션연결오류 = e.message; }
  const server = 연결.filterServer(source, connections);
  const shortsByChannel = shorts || await shortsLists(server, { skip: o.쇼츠안읽음 });
  let screens = screensOf(ledger);

  const 화면줄만들기 = (주소, 값들) => {
    const id = 판정.postIdOf(주소);
    if (!id) throw new Error('게시 주소를 읽지 못했다(유튜브·인스타·페북·틱톡)');
    // 비교 제외와 원본 관측 기록은 별개다. 작품·운영시험도 읽은 화면 값은 남길 수 있다.
    const entry = source.entries.find(e => 판정.postIdOf(e.url)?.key === id.key);
    if (!entry) throw new Error('서버에 등록되지 않은 게시물이다 — 작업실 「게시 주소로 추가」로 먼저 등록한다');
    const ageHours = Number.isFinite(o.나이) ? o.나이 : Math.round((now - Date.parse(entry.publishedAt)) / 3_600_000);
    return { at: new Date(now).toISOString(), kind: '화면', post: id.key, url: entry.url, ageHours, metrics: 화면값(값들) };
  };
  if (o.적기 && o.적기목록) throw new Error('--적기와 --적기목록은 함께 쓰지 않는다');
  if (o.적기) {
    const line = 화면줄만들기(o.적기, o.값들);
    report.화면줄 = line;
    addedScreens.push(line);
    // 미리 보기에서도 이 값이 들어간 판정을 보인다(장부 파일에는 --실행일 때만 쓴다)
    ledger.push(line);
    screens = screensOf(ledger);
  }
  if (o.적기목록) {
    // 한 줄 = 「<게시 주소> 칸=값 …」. 한 줄이라도 틀리면 아무것도 쓰지 않는다(11-24 — 한 번에 올려 회차마다 수십 번 하던 커밋을 한 번으로).
    const lines = [];
    const seen = new Set();
    적기목록읽기(o.적기목록).forEach(({ 줄번호, 주소, 값들 }) => {
      let line;
      try { line = 화면줄만들기(주소, 값들); } catch (e) { throw new Error(`--적기목록 ${줄번호}번째 줄: ${e.message}`); }
      if (seen.has(line.post)) throw new Error(`--적기목록 ${줄번호}번째 줄: 같은 게시물이 앞 줄에 있다(${line.post})`);
      seen.add(line.post);
      lines.push(line);
    });
    if (!lines.length) throw new Error('--적기목록에 적을 줄이 없다');
    report.화면줄들 = lines;
    for (const line of lines) addedScreens.push(line);
    ledger.push(...lines);
    screens = screensOf(ledger);
  }

  const judged = 판정.judgeAll(server, { now, shortsByChannel, screens });
  const latest = latestJudgments(ledger);
  const at = new Date(now).toISOString();
  const byFolder = new Map();
  const unmapped = [];
  const newLines = [];
  const screenList = [];
  for (const item of judged) {
    const meta = metaOf(item, index, accounts);
    const lines = [];
    for (const j of Object.values(item.judgments)) {
      const line = ledgerLine(item, j, meta, at);
      const prev = latest.get(`${line.post}|${line.point}`);
      const observed = Date.parse(prev?.observedAt || prev?.at || '');
      if (prev && Number.isFinite(observed) && observed < now - FREEZE_MS) { lines.push(prev); continue; }
      if (!prev || signature(prev) !== signature(line)) newLines.push(line);
      lines.push(line);
    }
    if (meta.folder) {
      if (!byFolder.has(meta.folder)) byFolder.set(meta.folder, { dir: meta.dir, items: [] });
      byFolder.get(meta.folder).items.push({ item, meta, lines });
      // 주 1회 읽기 — 편 폴더가 있는 최근 14일 편만(시험 게시·남의 주소는 읽지 않는다). 게시결과에 「숨김 · 삭제」로 적힌 게시물은 화면이 없어 뺀다(11-17)
      if (item.screenNeeded.length && !meta.removed && Date.parse(item.record.publishedAt) >= now - RECENT_DAYS * 86_400_000) {
        screenList.push({ 편: meta.folder, 주소: item.record.url, 채널: 채널이름(item.record.platform, item.channel), 게시: item.record.publishedAt,
          칸: item.screenNeeded.map(m => 판정.METRICS[m]?.label || m), 적기이름: item.screenNeeded.map(m => Object.keys(SCREEN_NAMES).find(k => SCREEN_NAMES[k] === m) || m) });
      }
    } else unmapped.push({ publishedAt: item.record.publishedAt, channel: 채널이름(item.record.platform, item.channel), url: item.record.url, ambiguous: meta.ambiguous });
  }
  report.새판정 = newLines.map(l => `${l.channel} ${POINT_LABEL[l.point]} ${l.folder || '(편 폴더 없음)'}: ${l.verdict}${l.multiple?.value != null ? ` · ${배글(l.multiple.value)}` : ''}`);
  report.화면목록 = screenList.sort((a, b) => String(a.게시).localeCompare(String(b.게시)));
  const registeredKeys = new Set([...source.entries, ...source.posts].map(p => 판정.postIdOf(p.url)?.key).filter(Boolean));
  const unregistered = unregisteredOf(index, registeredKeys, now, connections);
  report.미등록 = unregistered.map(u => `${u.folder} ${u.주소없음 ? `${u.account} 주소 없음${u.url ? `(${u.url})` : ''}` : u.url}`);
  // 2주 시험 — 이번 판정 줄까지 들어간 장부로(미리 보기도 쓸 때와 같은 표)
  const ledgerAfter = [...ledger, ...linkLines, ...autoLines, ...newLines];
  report.미연결 = unmapped;
  report.별도분류 = [...connections.values()].filter(l => l.group !== '콘텐츠').length;
  const studyLedger = ledgerAfter.filter(l => !connections.has(l.post) || connections.get(l.post).group === '콘텐츠');
  report.시험 = 시험요약글(시험.시험판정({ ledger: studyLedger, screens: screensOf(studyLedger), index, accounts, now }));
  // 미리 보기도 게시결과 쓰기를 메모리로 한 번 돌려, --실행에서 멈출 연결(같은게시물 번호 줄이 없음 · 번호가 다름)을 지금 보인다(설계 검토 8 P2-4)
  report.게시결과 = 연결.planResults(repo, linkPlans).map(p => path.relative(repo, p.file).replace(/\\/g, '/'));
  if (!o.실행) return report;

  // 쓰기 — 장부(바뀐 판정만) → 편 폴더 → 요약 → 올리기
  const written = new Set();
  for (const rel of 연결.writeResults(repo, linkPlans)) written.add(rel);
  // 화면·연결·판정을 같은 순서로 한 번에 기록한다. 교체가 실패해도 일부 행만 남지 않는다.
  const additions = [...addedScreens, ...linkLines, ...autoLines, ...newLines];
  if (additions.length) {
    const body = appendLines(ledgerFile, additions, eol, state);
    for (const line of linkLines) ledger.push(line);
    for (const line of autoLines) ledger.push(line);
    for (const line of newLines) ledger.push(line);
    for (const rel of 게시장부.paths(repo, body)) written.add(rel);
  }
  for (const [folder, { dir, items }] of byFolder) {
    const order = { '24h': 0, '72h': 1, '7d': 2 };
    for (const x of items) x.lines.sort((a, b) => order[a.point] - order[b.point]);
    items.sort((a, b) => String(a.item.record.platform).localeCompare(String(b.item.record.platform)));
    if (!items.some(x => x.lines.length)) continue;
    const relJson = path.relative(repo, path.join(dir, '게시', '성과.json')).replace(/\\/g, '/');
    const relPlan = path.relative(repo, path.join(dir, '기획.md')).replace(/\\/g, '/');
    if (onlyMine(repo, relJson, 'json')) {
      const r = 편.writeResultJson(dir, folderPayload(items));
      if (r.changed) { written.add(relJson); report.편쓰기.push(relJson); } else if (r.skipped) report.건너뜀.push(`${relJson}: ${r.skipped}`);
    } else report.건너뜀.push(`${relJson}: 남의 미커밋이 있어 다음에 쓴다`);
    if (onlyMine(repo, relPlan, 'md')) {
      const r = 편.writePlanBlock(dir, planLines(items));
      if (r.changed) { written.add(relPlan); report.편쓰기.push(relPlan); } else if (r.skipped) report.건너뜀.push(`${relPlan}: ${r.skipped}`);
    } else report.건너뜀.push(`${relPlan}: 남의 미커밋이 있어 다음에 쓴다`);
  }
  const sovereignForecast = await 선택예측(ledger);
  if (writeSummary(summaryFile, summarize({ ledger, now, sovereignForecast, unregistered, unmapped, index, accounts, labAccounts: loadLedgerAccounts(repo) }) + '\n')) written.add(SUMMARY);
  실사학습갱신(repo, written, report, { 실사학습, now, 올림: !o.안올림 });
  report.결과 = written.size ? '씀' : '바뀐 것 없음';
  report.쓴파일 = [...written];
  if (written.size && (o.안올림 || process.env.SYNK_POST_PERF_NO_PUSH === '1')) report.올리기 = '올리지 않음(--안올림): 로컬에만 씀';
  else if (written.size) {
    const { 장부올리기, 장부올리기글 } = require('./lib/장부올리기.js');
    const r = await 장부올리기([...written], `chore(게시 성과): 판정 ${newLines.length}줄${autoLines.length ? ` · 캡션 연결 ${autoLines.length}건` : ''}${o.적기 ? ' · 화면 값 적음' : ''}${report.화면줄들 ? ` · 화면 값 ${report.화면줄들.length}칸 적음` : ''} — ${[...new Set(newLines.map(l => l.folder).filter(Boolean))].slice(0, 4).join(', ') || '요약'}`, { 저장소: repo });
    report.올리기 = 장부올리기글(r, '게시 성과') || r.결과;
  }
  return report;
}

/** PULSE 실사 학습 자동 갱신(12-07 2차 교차 검수 GA6 · GC13 · CC1 · CC4) — 성과 장부를 쓴 뒤 tools/실사학습환류.js 모으기 · 쓰기로
 *  docs/마케팅/제작양식/PULSE_실사학습.json을 다시 만든다. 내용이 실제로 바뀐 때만 올릴 파일에 넣어 장부올리기가 함께 올린다.
 *  남의 미커밋이 있으면 건드리지 않고, 실패해도 게시성과.js를 멈추지 않는다(report.건너뜀에 남긴다).
 *
 *  12-07 v2 확인 검수 GC5 · GC16 · CA3 · CA6 · CC7:
 *  - 소유 확인(onlyMine)까지 통째로 try 안 — 무엇이 던져도 성과 장부 저장 · 올리기를 막지 않는다(GC16).
 *  - SYNK_POST_PERF_NO_PUSH=1(서버 자동화)이면 돌지 않는다(GC5).
 *  - 도구가 마지막으로 쓴 공개 JSON의 SHA-256을 git 밖 .tmp/실사학습_마지막쓰기.json에 적는다(tools/lib/실사학습상태.js).
 *    --안올림 뒤 다음 회차는 HEAD와 다른 파일이 「도구가 쓴 그대로」면 남의 미커밋으로 보지 않고 이어서 쓰고,
 *    올리는 회차(올림)면 바이트가 그대로여도 HEAD와 다른 그 파일을 올릴 파일에 넣는다(CA3).
 *  - 새 판의 자료있는편수 · 스캔편수가 지금 파일보다 적거나 앞 판의 공개 편이 빠지면(원본 기록이 비어 이 PC · 서버에만 있던 편이 빠짐)
 *    덮어쓰지 않는다(CC7 · 12-07 v3 GE1 — 실사학습환류.js 줄어듦검사, 소유 확인과 함께 출력 잠금 안에서).
 *  opts.올림: 이번 회차가 장부올리기까지 하는가(--안올림 · --요약이면 false) */
function 실사학습갱신(repo, written, report, { 실사학습 = null, now = Date.now(), 올림 = true } = {}) {
  try {
    if (process.env.SYNK_POST_PERF_NO_PUSH === '1') { report.실사학습 = '건너뜀(SYNK_POST_PERF_NO_PUSH)'; return; }
    const 상태 = require('./lib/실사학습상태.js');
    const 출력 = path.join(repo, 실사학습파일);
    const 환류 = 실사학습 || require('./실사학습환류.js');
    // 12-07 Fable 5.2 설계 검토: 수집 시작(모으기) → 편수 감소 방어 → 원자 교체(쓰기) 전체를 출력 OS 잠금 안에서 돌린다(CLI와 동일)
    const 잠그고 = typeof 환류.잠그고 === 'function' ? 환류.잠그고 : ((_, fn) => fn());
    // 불완전 수집 방어는 CLI 수집과 같은 함수(12-07 v3 확인 검수 GE1 · GD3) — 주입한 환류에 없으면 실제 환류의 것을 쓴다
    const 줄어듦검사 = typeof 환류.줄어듦검사 === 'function' ? 환류.줄어듦검사 : require('./실사학습환류.js').줄어듦검사;
    const 묶음 = 잠그고(출력, () => {
      // 소유 확인도 잠금 안에서 — 잠금을 기다리는 사이 사람이 고친 파일을 덮어쓰지 않는다(12-07 v3 확인 검수 GD2)
      if (!onlyMine(repo, 실사학습파일, 'json') && !상태.도구가쓴그대로인가(repo, 실사학습파일)) return { 남의: true };
      const 결과 = 환류.모으기({
        폴더: path.join(repo, 'docs', '마케팅'), 성과파일: path.join(repo, LEDGER),
        사례파일: path.join(repo, 'docs', '마케팅', '제작양식', '만족사례_장부.md'), 흠파일: path.join(repo, 'docs', '마케팅', '제작양식', '흠갈래.json'),
      });
      const 줄어듦 = 줄어듦검사(결과, 출력);
      if (줄어듦) return { 줄어듦 };
      // 마지막쓰기기록(쓴 글의 SHA-256) · 마지막수집기록은 환류.쓰기가 잠금 안에서 적는다 — 풀린 뒤 디스크를 다시 읽어 덮어쓰지 않는다(GC7 · GD1)
      return { 판: 환류.쓰기(결과, 출력, new Date(now), { 뿌리: repo }) };
    });
    if (묶음.남의) {
      report.건너뜀.push(`${실사학습파일}: 남의 미커밋이 있어 다음에 쓴다`);
      return;
    }
    if (묶음.줄어듦) {
      const { 앞편수, 새편수, 까닭 } = 묶음.줄어듦;
      report.실사학습 = '건너뜀(자료 줄어듦)';
      report.건너뜀.push(Number.isFinite(앞편수) && Number.isFinite(새편수) && 새편수 < 앞편수
        ? `${실사학습파일}: 자료있는편수가 ${앞편수} → ${새편수}로 줄어 덮어쓰지 않는다(이 저장소에 없는 편 기록 보호 — ${까닭.join(' · ')})`
        : `${실사학습파일}: 수집이 불완전해 보여 덮어쓰지 않는다(${까닭.join(' · ')})`);
      return;
    }
    const 판 = 묶음.판;
    if (판 && 판.바뀜 === true) { written.add(실사학습파일); report.실사학습 = '갱신'; return; }
    report.실사학습 = '바뀐 것 없음';
    // 앞 회차(--안올림 · --요약)가 쓰고 못 올린 도구 몫이 남았으면 이번에 올린다
    if (올림 && 상태.도구가쓴그대로인가(repo, 실사학습파일)) {
      const st = git(repo, ['status', '--porcelain', '--', 실사학습파일]);
      if (st.status === 0 && st.stdout.trim()) { written.add(실사학습파일); report.실사학습 = '바뀐 것 없음(앞서 쓴 판 올림)'; }
    }
  } catch (e) {
    report.실사학습 = '실패';
    report.건너뜀.push(`${실사학습파일}: 실사 학습 자동 갱신 실패 — ${String(e && e.message || e).split('\n')[0]}`);
  }
}

/** 공용 작업본이면 먼저 origin을 따라간다(실패해도 이어서 한다). 잠금으로 두 번 겹쳐 돌지 않는다. */
async function main(argv) {
  const o = 인자(argv);
  if (o.도움) { console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(2, 25).join('\n')); return; }
  const repo = path.resolve(o.저장소 || REPO_DEFAULT);
  if (o.고유예측) {
    const { 요약고유예측, 고유예측마크다운 } = require('./lib/게시성과고유진단.js');
    const summary = await 요약고유예측(readLedger(o.장부 || path.join(repo, LEDGER)), { 전체형식: o.전체형식 });
    console.log(o.json ? JSON.stringify({ ok: true, horizon: '72h', ...summary }) :
      고유예측마크다운(summary) || `활성 SYNK-Taste-1 규칙 없음 (확인 ${summary.checked}개 형식)`);
    return;
  }
  if (o.특징보강백필) {
    const result = await backfillPostFeatures({ ledgerPath: o.장부 || path.join(repo, LEDGER), dryRun: !o.실행 || !!o.드라이런 });
    console.log(o.json ? JSON.stringify(result) :
      `${result.dryRun ? '[드라이런] ' : ''}특징 보강 대상 ${result.targets}건, 전송 ${result.sent}건\n${JSON.stringify(result.distribution)}`);
    return;
  }
  if (o.원장보상백필) {
    const result = await backfillRewardSpool({ ledgerPath: o.장부 || path.join(repo, LEDGER),
      existingKeysFile: o.기존키파일, spoolDir: o.스풀, dryRun: !!o.드라이런 });
    console.log(o.json ? JSON.stringify(result) : `${result.dryRun ? '[드라이런] ' : ''}72시간 판정 ${result.total72h}건, 기존 ${result.skippedExisting}건, 스풀 기록 ${result.spooled}건, 실패 ${result.failed}건`);
    if (!result.ok) process.exitCode = 1;
    return;
  }
  if (o.참여비교) {
    const root = o.폴더 ? path.resolve(o.폴더) : path.join(repo, 'docs', '마케팅');
    const local = o.폴더 && path.join(root, '게시성과.jsonl');
    const ledger = readLedger(local && fs.existsSync(local) ? local : path.join(repo, LEDGER));
    const connections = 연결.latest(ledger);
    const index = 편.buildIndex(root, connections);
    const { latest } = contentJudgments(ledger, index, connections);
    const summary = summarizeInteractive({ judgments: latest, index, language: o.언어 });
    console.log(o.json ? JSON.stringify(summary, null, 2) : renderInteractiveComparison(summary));
    return;
  }
  if (o.지문분석) {
    const r = 지문분석(repo, { 시점: o.시점 || '72h', 최소표본: o.최소표본 });
    if (o.json) { const { 마크다운: _md, ...rest } = r; console.log(JSON.stringify(rest, null, 2)); } else console.log(r.마크다운);
    return;
  }
  const lockDir = path.join(repo, 'output', '게시성과');
  const lock = path.join(lockDir, '잠금');
  let 잠금 = null;
  if (o.실행) {
    // 잠금은 OS가 쥐고 OS가 푼다(lib/게시성과잠금.js — Windows 배타 열기 · 리눅스 flock, 12-13). 쥔 실행이 죽으면 저절로 풀려 치울 것이 없다.
    // 못 잡으면 이번 회차는 건너뛰되 종료 75로 알린다 — 12-12 전에는 0으로 끝나 서버자동화 받기가 요약을 「다시 만듦」으로 잘못 적었다.
    // 잠금이 걸리지 않거나 EPERM 같은 오류면 던져 0도 75도 아닌 실패로 끝난다.
    // 서버자동화 받기가 부르면 받기가 넘긴 잠금 손잡이(fd 3 · SYNK_POST_PERF_LOCK=3)를 이어 쓴다(받기가 바탕 맞추기부터 쥐고 있다가 푼다, 12-12 GPT GA6).
    const 잠금모듈 = require('./lib/게시성과잠금.js');
    const 물려받음 = process.env[잠금모듈.물려받음환경] || null;
    delete process.env[잠금모듈.물려받음환경];
    잠금 = 잠금모듈.잡기(lock, { 물려받음 });
    if (!잠금) { console.error('다른 판정 실행이 돌고 있다(잠금) — 이번은 건너뛴다(종료 75)'); process.exitCode = 75; return; }
  }
  try {
    // --안따라감: 부른 쪽(서버자동화 받기)이 생성물 바탕을 이미 맞췄고 시간 한도가 있어 따라가기를 건너뛴다(12-12 — 따라가기까지 180초 한도를 넘겼다)
    if (o.실행 && !o.캐시 && !o.안따라감) {
      const { 공용작업본인가 } = require('./lib/장부올리기.js');
      if (공용작업본인가(repo)) {
        try { await require('./바로올리기.js').따라가기({ 저장소: repo, 실행: true }); } catch { /* 따라가지 못해도 지금 판으로 판정한다 */ }
      } else {
        // 예약 작업이 도는 운영 사본은 갱신(잠금 안 — 다른 도구가 기록을 쓰는 중이면 미룬다)으로 최신에 맞춘다
        const 운영 = require('./운영사본.js');
        if (운영.운영사본인가(repo)) { try { await 운영.갱신({ 저장소: repo, 실행: true, 부른곳: '게시성과' }); } catch { /* 지금 판으로 판정한다 */ } }
      }
    }
    const report = await run(o);
    if (o.화면목록) {
      if (o.json) console.log(JSON.stringify(report.화면목록, null, 2));
      else {
        for (const x of report.화면목록) console.log(`${kst(x.게시)} ${x.편} · ${x.채널} ${x.주소} — ${x.칸.join(' · ')}\n    적기: node tools/게시성과.js --적기 ${x.주소} ${x.적기이름.map(n => `${n}=…`).join(' ')} --실행`);
        if (!report.화면목록.length) console.log('화면에서 읽을 칸이 없다');
      }
      return;
    }
    if (o.json) { console.log(JSON.stringify(report, null, 2)); return; }
    if (report.요약 && o.요약) { console.log(o.실행 ? `요약을 다시 만들었다: ${SUMMARY}` : report.요약); return; }
    console.log(`게시 성과 판정 · ${report.결과}`);
    if (report.화면줄) console.log(`  화면 값${o.실행 ? ' 적음' : '(미리 보기)'}: ${report.화면줄.post} ${JSON.stringify(report.화면줄.metrics)} · 게시 ${report.화면줄.ageHours}시간 뒤`);
    for (const l of report.화면줄들 || []) console.log(`  화면 값${o.실행 ? ' 적음' : '(미리 보기)'}: ${l.post} ${JSON.stringify(l.metrics)} · 게시 ${l.ageHours}시간 뒤`);
    for (const l of report.새판정) console.log(`  + ${l}`);
    if (report.시험) console.log(`  2주 시험: ${report.시험}`);
    for (const f of report.편쓰기) console.log(`  쓴 곳: ${f}`);
    for (const s of report.건너뜀) console.log(`  건너뜀: ${s}`);
    for (const u of report.미등록 || []) console.log(`  ! 서버 미등록: ${u}`);
    for (const u of report.미연결 || []) console.log(`  ! 편 연결 필요: ${u.channel} ${u.url} (계정·원고 확인 뒤 --연결목록)`);
    if (report.연결?.length) console.log(`  편 연결 ${report.연결.length}건${o.실행 ? ' 확인·기록' : ' 미리 보기'}`);
    if (report.캡션연결?.length) console.log(`  캡션 · 게시물ID로 이음 ${report.캡션연결.length}건${o.실행 ? '' : '(미리 보기)'}: ${report.캡션연결.map(c => `${c.편} ${c.계정}${c.방법 ? `(${c.방법})` : ''}`).join(' · ')}`);
    if (report.캡션연결오류) console.log(`  ! 캡션 연결을 건너뜀: ${report.캡션연결오류}`);
    if (report.올리기) console.log(`  ${report.올리기}`);
    if (!o.실행 && report.새판정.length) console.log('  (미리 보기 — --실행을 붙이면 쓴다)');
    const logFile = path.join(lockDir, '마지막실행.json');
    if (o.실행) fs.writeFileSync(logFile, JSON.stringify({ at: new Date().toISOString(), ...report }, null, 2), 'utf8');
  } finally {
    if (process.env.SYNK_TIER4_SPOOL_DIR) {
      try { await require('./lib/고유학습포집.js').flushLearningCaptures(); } catch { /* 성과 판정은 독립적이다. */ }
    }
    // 내가 잡은 잠금만 치운다
    if (잠금) 잠금.풀기();
  }
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  main(argv).catch(error => {
    console.error(`❌ ${error.message}`);
    // 정기 실행(--실행)의 실패만 남긴다 — 미리 보기·인자 오타는 마지막 실행 기록을 덮지 않는다
    if (argv.includes('--실행')) try {
      const at = argv.indexOf('--저장소');
      const dir = path.join(path.resolve(at > -1 && argv[at + 1] ? argv[at + 1] : REPO_DEFAULT), 'output', '게시성과');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, '마지막실행.json'), JSON.stringify({ at: new Date().toISOString(), 결과: '실패', 이유: error.message }, null, 2), 'utf8');
    } catch {}
    process.exitCode = 1;
  });
}

module.exports = { appendLines, 성과점수, 성과보상포집, 최신보상판정, backfillRewardSpool, backfillPostFeatures, postFeatureBackfillRpcSql,
  인자, 화면값, run, 실사학습갱신, 실사학습파일, 지문분석, 지문칸, summarize, readLedger, screensOf, latestJudgments, signature, ledgerLine, metaOf, onlyMine, unregisteredOf, LEDGER, SUMMARY };
