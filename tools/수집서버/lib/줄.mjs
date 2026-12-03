// 줄 하나(gpt · grok · docs)를 한 번 깨워 때가 된 일 가운데 가장 이른 것 하나를 돈다(설계 6-3).
// systemd 타이머가 2분마다 깨우고, 같은 줄은 systemd가 한 번에 하나만 돌린다. 상태는 state/lane-<줄>.json 하나다.
//  - 때가 된 일: 지금 또는 그 앞의 가장 늦은 회차가 마지막으로 돈 회차보다 새것이다. 12시간 넘게 늦으면 「건너뜀」.
//  - 실패하면 같은 회차를 30분 뒤 한 번 더 부른다. 다른 모델이나 유료 API로 넘어가지 않는다.
//  - 로그인 풀림 · 결제 오류는 줄을 멈추고 사람이 --다시켜기로 켠다. 몫 바닥은 풀리는 시각에 저절로 다시 돈다.
//  - gpt 줄은 선별 판정 묶음을 먼저 돈다(짧다). 다만 때가 된 수집이 20분 넘게 기다렸으면 수집이 먼저다.
//  - docs 줄은 회차가 아니라 10분마다 문서를 읽고, 설정의 쉬는 때(기본 04:55~06:00)에는 읽지 않는다.
//    문서 글이 25만 자를 넘으면 받은 지 오래된 블록을 문서 앞에서 지워 크기를 묶는다(문서정리).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  코드자리, 기본뿌리, 설정읽기, 줄들, 원자쓰기, 너그럽게읽기, 표시하기, 무작위, sha256, 폴더, 살아있나,
  iso, 서울날, 서울때, 회차표, 서울에서, 분, 시간, 하루,
} from './바탕.mjs';
import { 목록읽기, 최근회차, 회차들 } from './목록.mjs';
import { 모두가리기 } from './가리기.mjs';
import { 답검사 } from './카드검사.mjs';
import * as gpt from './부르기gpt.mjs';
import * as grok from './부르기grok.mjs';
import * as 문서 from './문서읽기.mjs';
import * as 판정 from './판정.mjs';

export const 원문꼴 = 'synk-collect-raw/v1';
const 늦음한도 = 12 * 시간;
const 다시때 = 30 * 분;
const 문서간격 = 10 * 분;
const 문서예산 = 7 * 분;
const 문서정리기준 = 250_000; // 문서 글자 수가 이것을 넘을 때만 오래된 블록을 지운다(documents.get 8MB 한도 전에 크기를 묶는다)
const 문서정리때 = 2 * 시간; // 받은 지 이만큼 지난 블록부터 지운다
const 판정먼저한도 = 20 * 분;
const 기본쉬는때 = [['04:55', '06:00']];
const 멈춤코드 = new Set(['LOGIN_EXPIRED', 'BILLING', 'QUOTA']);
const 카드스키마파일 = path.join(코드자리, '카드스키마.json');

export const 줄상태파일 = (뿌리, 줄) => path.join(뿌리, 'state', `lane-${줄}.json`);

export function 새상태(줄) {
  return {
    lane: 줄, state: 'idle', job: null, since: null, stopReason: null, resumeAt: null, pid: null, slot: null, paused: null, startedAt: null,
    runs: {}, history: [], alerts: [],
    quota: { weeklyUsedPct: null, at: null, billedUsd: null, accounts: {} },
    judge: { answered: [], failedAt: null, history: [] },
    docs: { lastReadAt: null, received: {} },
  };
}

export function 상태읽기(뿌리, 줄) {
  const 기본 = 새상태(줄);
  const s = 너그럽게읽기(줄상태파일(뿌리, 줄), null);
  if (!s || s.lane !== 줄) return 기본;
  return { ...기본, ...s, quota: { ...기본.quota, ...s.quota }, judge: { ...기본.judge, ...s.judge }, docs: { ...기본.docs, ...s.docs } };
}
const 상태쓰기 = (뿌리, 줄, s) => { 폴더(path.join(뿌리, 'state')); 원자쓰기(줄상태파일(뿌리, 줄), s, { 표: 줄 }); };

/** 회차 기록(줄마다 50개) — 상태 문서가 오늘 · 어제 회차를 여기서 읽는다. */
function 기록(s, e) {
  const 앞 = s.runs[e.job];
  const attempts = 앞 && 앞.lastSlot === e.slot && e.result !== 'skipped' ? (앞.attempts || 1) + 1 : 1;
  s.runs[e.job] = { lastSlot: e.slot, startedAt: e.startedAt ?? null, finishedAt: e.finishedAt ?? null, result: e.result, code: e.code ?? null, attempts };
  s.history.push(e);
  if (s.history.length > 50) s.history.splice(0, s.history.length - 50);
}

function 알림(s, code, detail, now) {
  const 같은 = s.alerts.find((a) => a.code === code && a.detail === detail);
  if (같은 && now - Date.parse(같은.at) < 6 * 시간) return;
  s.alerts.push({ code, at: iso(now), detail: String(detail).slice(0, 200) });
  if (s.alerts.length > 10) s.alerts.splice(0, s.alerts.length - 10);
}

function 멈추기(s, code, now, { resumeAt = null } = {}) {
  s.state = 'stopped'; s.stopReason = code; s.resumeAt = resumeAt ? iso(resumeAt) : null; s.since = iso(now);
  s.job = null; s.slot = null; s.pid = null; s.paused = null;
}
function 쉬기(s, now) { s.state = 'idle'; s.job = null; s.slot = null; s.pid = null; s.since = iso(now); }

/** 요청문: 요청문/<일>.md에 카드 규칙을 붙이고 자리 글을 채운다. */
export function 요청문만들기(job, slot) {
  let text = fs.readFileSync(path.join(코드자리, job.prompt), 'utf8');
  if (job.who !== 'gemini') text += '\n\n' + fs.readFileSync(path.join(코드자리, '요청문', '_카드규칙.md'), 'utf8');
  return text
    .replaceAll('{{칸}}', job.section)
    .replaceAll('{{오늘}}', 서울날(slot))
    .replaceAll('{{회차}}', `${서울날(slot)} ${서울때(slot)}`)
    .replaceAll('{{기간시작}}', `${서울날(slot - 3 * 하루)} ${서울때(slot)}`)
    .replaceAll('{{기간끝}}', `${서울날(slot)} ${서울때(slot)}`);
}

export const gpt계정들 = (설정) => {
  const list = Array.isArray(설정?.gpt?.accounts) ? 설정.gpt.accounts.filter((a) => typeof a === 'string' && /^[a-z0-9-]{2,24}$/.test(a)) : [];
  return list.length ? [...new Set(list)] : ['bake1'];
};

/** 때가 된 일 하나(건너뛸 것은 적고 넘어간다). 처음 보는 일은 지난 회차를 소급하지 않고 다음 정규 회차부터 돈다. */
function 때된일(ctx, s, now) {
  const 후보 = [];
  for (const job of ctx.목록) {
    const latest = 최근회차(job, now);
    if (latest == null) continue;
    const run = s.runs[job.id];
    if (!run) { s.runs[job.id] = { lastSlot: iso(latest), startedAt: null, finishedAt: null, result: null, code: null, attempts: 0, baseline: true }; continue; }
    const last = Date.parse(run.lastSlot);
    if (latest > last) {
      // 그 사이에 돌지 못한 회차는 건너뜀으로 적는다(이틀 안만).
      for (const t of 회차들(job, Math.max(last + 1, now - 2 * 하루), latest - 1)) 기록(s, { job: job.id, slot: iso(t), startedAt: null, finishedAt: null, result: 'skipped', code: 'SUPERSEDED' });
      후보.push({ job, slot: latest });
    } else if (latest === last && run.result === 'failed') {
      const 멈췄던 = 멈춤코드.has(run.code);
      const 다시됨 = (run.attempts || 1) < 2 && now >= Date.parse(run.finishedAt || run.lastSlot) + 다시때;
      if (멈췄던 || 다시됨) 후보.push({ job, slot: latest });
    }
  }
  후보.sort((a, b) => a.slot - b.slot);
  for (const c of 후보) {
    if (now - c.slot > 늦음한도) { 기록(s, { job: c.job.id, slot: iso(c.slot), startedAt: null, finishedAt: null, result: 'skipped', code: 'LATE_12H' }); continue; }
    return c;
  }
  return null;
}

/** 받은 편지함에 회차 답을 쓴다(가린 뒤). 임시 → 이름 바꾸기가 「완성」 표시다. */
function 원문쓰기(ctx, { job, slot, who, model, startedAt, finishedAt, prompt, status, code, text, cards, usage }) {
  const { 값, 수 } = 모두가리기({ text: text ?? null, cards: cards ?? [] });
  const body = {
    schema: 원문꼴, job: job.id, section: job.section, who, model, slot: iso(slot), startedAt, finishedAt,
    promptSha: prompt ? sha256(prompt) : null, status, code: code ?? null, text: 값.text, cards: 값.cards, redacted: 수, usage: usage ?? null,
  };
  const dir = 폴더(path.join(ctx.뿌리, 'inbox', ctx.줄));
  원자쓰기(path.join(dir, `${job.id}-${회차표(slot)}-${무작위(4)}.json`), body, { 표: ctx.줄 });
  return body;
}

/** 답(카드스키마 꼴)을 검사해 원문 글 · 카드 · 결과로 */
function 답풀기(답, job) {
  const r = 답검사(답, job.section);
  if (!r.됨) return { status: 'failed', code: 'BAD_OUTPUT', text: null, cards: [] };
  const 열지못함 = r.unavailable.length ? '\n\n열지 못한 곳:\n' + r.unavailable.map((x) => '- ' + x).join('\n') : '';
  return { status: r.cards.length ? 'ok' : 'empty', code: null, text: (r.report || '') + 열지못함 || null, cards: r.cards };
}

function 몫적기(s, 고름, now) {
  for (const b of 고름.본 || []) {
    if (!b.몫) continue;
    const 앞 = s.quota.accounts[b.이름] || {};
    s.quota.accounts[b.이름] = { ...앞, weeklyUsedPct: b.몫.weeklyUsedPct, sessionUsedPct: b.몫.sessionUsedPct,
      weeklyResetsAt: b.몫.weeklyResetsAt ? iso(b.몫.weeklyResetsAt) : null, at: iso(now) };
  }
  const 고른 = 고름.몫 || (고름.본 || []).map((b) => b.몫).find(Boolean);
  if (고른) { s.quota.weeklyUsedPct = 고른.weeklyUsedPct; s.quota.at = iso(now); }
}

/* ── gpt 줄 ───────────────────────────────────────────────── */

async function 계정찾기(ctx, s, 문턱값) {
  const 고름 = await gpt.계정고르기({ 계정들: gpt계정들(ctx.설정), 문턱값, 홈: ctx.홈, bin: ctx.옵션.codexBin, 지금: ctx.지금(), 막힌계정: s.quota.accounts, 몫읽기함수: ctx.옵션.몫읽기 });
  몫적기(s, 고름, ctx.지금());
  return 고름;
}

/** GPT를 부르되 몫 바닥 · 로그인 풀림이면 그 계정을 막고 다음 계정으로 한 번씩 넘어간다. */
async function GPT돌리기(ctx, s, { 고름, 프롬프트, 스키마, 판정: 판정임 = false, 시간ms, 문턱값 }) {
  let 계정 = 고름.계정, 자리 = 고름.자리, 결과 = null;
  const 쓴계정 = [];
  for (let i = 0; i < 8 && 계정; i += 1) {
    쓴계정.push(계정);
    결과 = await gpt.GPT부르기({ bin: ctx.옵션.codexBin, 홈: ctx.홈, codexHome: 자리, 프롬프트, 스키마, 판정: 판정임, 시간ms, 지금: ctx.지금 });
    const now = ctx.지금();
    if (결과.code === 'QUOTA') {
      s.quota.accounts[계정] = { ...s.quota.accounts[계정], until: 결과.풀림 && 결과.풀림 > now ? 결과.풀림 : now + 6 * 시간, at: iso(now) };
    } else if (결과.code === 'LOGIN_EXPIRED') {
      s.quota.accounts[계정] = { ...s.quota.accounts[계정], login: false, at: iso(now) };
      알림(s, 'LOGIN_EXPIRED', `GPT ${계정} 계정 로그인이 풀렸다`, now);
    } else break;
    const 다음 = await 계정찾기(ctx, s, 문턱값);
    if (!다음.계정 || 쓴계정.includes(다음.계정)) { 결과.남은계정 = 다음; break; }
    계정 = 다음.계정; 자리 = 다음.자리;
  }
  return { 결과, 계정 };
}

/** 모든 계정이 막혔을 때 줄을 어떻게 둘지. */
function 계정없음(s, 고름, now) {
  if (!고름.로그인수) { 멈추기(s, 'LOGIN_EXPIRED', now); 알림(s, 'LOGIN_EXPIRED', '로그인된 GPT 계정이 없다', now); return 'LOGIN_EXPIRED'; }
  const 풀림 = 고름.풀림 && 고름.풀림 > now ? 고름.풀림 : now + 6 * 시간;
  멈추기(s, 'QUOTA', now, { resumeAt: 풀림 });
  알림(s, 'QUOTA', `GPT 계정 몫이 모두 문턱을 넘어 ${iso(풀림)}까지 수집을 쉰다`, now);
  return 'QUOTA';
}

async function gpt수집(ctx, s, { job, slot }) {
  const 문턱값 = job.section === 'benchmark' ? gpt.문턱.benchmark : gpt.문턱.수집;
  const 고름 = await 계정찾기(ctx, s, 문턱값);
  let now = ctx.지금();
  if (!고름.계정) {
    if (job.section === 'benchmark' && 고름.로그인수) {
      기록(s, { job: job.id, slot: iso(slot), startedAt: null, finishedAt: iso(now), result: 'skipped', code: 'QUOTA_LOW' });
      상태쓰기(ctx.뿌리, ctx.줄, s);
      return { 한일: 'skipped', job: job.id, code: 'QUOTA_LOW' };
    }
    const code = 계정없음(s, 고름, now);
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return { 한일: 'stopped', code };
  }
  const 시작 = now;
  s.state = 'running'; s.job = job.id; s.slot = iso(slot); s.since = iso(시작); s.pid = process.pid;
  상태쓰기(ctx.뿌리, ctx.줄, s);
  const prompt = 요청문만들기(job, slot);
  const 앞몫 = 고름.몫;
  const { 결과, 계정 } = await GPT돌리기(ctx, s, { 고름, 프롬프트: prompt, 스키마: 카드스키마파일, 시간ms: ctx.옵션.시간ms ?? job.timeoutMin * 분, 문턱값 });
  now = ctx.지금();
  const 뒤몫 = 결과.됨 ? await (ctx.옵션.몫읽기 || gpt.몫읽기)({ bin: ctx.옵션.codexBin, 홈: ctx.홈, codexHome: gpt.계정자리(ctx.홈, 계정) }) : null;
  if (뒤몫) { s.quota.weeklyUsedPct = 뒤몫.weeklyUsedPct; s.quota.at = iso(now); s.quota.accounts[계정] = { ...s.quota.accounts[계정], weeklyUsedPct: 뒤몫.weeklyUsedPct, sessionUsedPct: 뒤몫.sessionUsedPct, at: iso(now) }; }
  const 풀린 = 결과.됨 ? 답풀기(결과.답, job) : { status: 'failed', code: 결과.code, text: null, cards: [] };
  const usage = { tokens: 결과.usage ?? null, account: 계정, quotaBefore: 앞몫?.weeklyUsedPct ?? null, quotaAfter: 뒤몫?.weeklyUsedPct ?? null, ms: 결과.걸린ms ?? null };
  원문쓰기(ctx, { job, slot, who: 'gpt', model: gpt.GPT모델, startedAt: iso(시작), finishedAt: iso(now), prompt, status: 풀린.status, code: 풀린.code, text: 풀린.text, cards: 풀린.cards, usage });
  기록(s, { job: job.id, slot: iso(slot), startedAt: iso(시작), finishedAt: iso(now), result: 풀린.status, code: 풀린.code, cards: 풀린.cards.length, account: 계정, quotaBefore: usage.quotaBefore, quotaAfter: usage.quotaAfter });
  if (결과.code === 'QUOTA' || 결과.code === 'LOGIN_EXPIRED') {
    // 벤치마킹 문턱(85%)으로 계정을 못 찾았어도 일반 수집 문턱(95%) 아래 계정이 있으면 줄을 멈추지 않는다(다른 일은 그 계정으로 돈다).
    const 수집계정 = 문턱값 !== gpt.문턱.수집 ? await 계정찾기(ctx, s, gpt.문턱.수집) : null;
    if (수집계정?.계정) 쉬기(s, now);
    else 계정없음(s, 수집계정 || 결과.남은계정 || await 계정찾기(ctx, s, 문턱값), now);
  } else 쉬기(s, now);
  상태쓰기(ctx.뿌리, ctx.줄, s);
  표시하기(ctx.뿌리, now);
  return { 한일: 'ran', job: job.id, result: 풀린.status, code: 풀린.code };
}

/** 다음 판정 묶음(이미 답한 것과 실패 뒤 30분 안은 뺀다). */
function 다음묶음(ctx, s, now) {
  if (s.judge.failedAt && now - Date.parse(s.judge.failedAt) < 다시때) return null;
  const 기다림 = 판정.기다리는묶음(ctx.뿌리);
  s.judge.answered = s.judge.answered.filter((id) => 기다림.includes(id)).slice(-200);
  return 기다림.find((id) => !s.judge.answered.includes(id)) || null;
}

async function gpt판정(ctx, s, batchId) {
  let batch;
  try { batch = 판정.묶음읽기(ctx.뿌리, batchId); } catch {
    s.judge.answered.push(batchId);
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return { 한일: 'judge-bad-batch', batchId };
  }
  const 고름 = await 계정찾기(ctx, s, gpt.문턱.판정);
  let now = ctx.지금();
  if (!고름.계정) {
    s.judge.failedAt = iso(now);
    if (!고름.로그인수 && s.state !== 'stopped') 계정없음(s, 고름, now);
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return { 한일: 'judge-wait', batchId };
  }
  const 쉬던 = s.state === 'stopped' ? { stopReason: s.stopReason, resumeAt: s.resumeAt, since: s.since } : null;
  const 시작 = now;
  s.paused = 쉬던; s.state = 'running'; s.job = 'judge'; s.slot = null; s.since = iso(시작); s.pid = process.pid;
  상태쓰기(ctx.뿌리, ctx.줄, s);
  const { 결과, 계정 } = await GPT돌리기(ctx, s, { 고름, 프롬프트: 판정.판정프롬프트(batch), 스키마: 판정.판정스키마파일, 판정: true, 시간ms: ctx.옵션.판정시간ms ?? 20 * 분, 문턱값: gpt.문턱.판정 });
  now = ctx.지금();
  const results = 결과.됨 ? 판정.판정답맞추기(결과.답, batch) : [];
  const status = 결과.됨 ? 'ok' : 'failed';
  const code = 결과.됨 ? null : 결과.code;
  const body = { schema: 판정.답꼴, batchId, section: batch.section, status, code, model: gpt.GPT모델, account: 계정, finishedAt: iso(now), results };
  원자쓰기(path.join(폴더(path.join(ctx.뿌리, 'inbox', ctx.줄)), `judge-${batchId}-${무작위(4)}.json`), body, { 표: ctx.줄 });
  if (결과.됨) { s.judge.answered.push(batchId); s.judge.failedAt = null; } else s.judge.failedAt = iso(now);
  s.judge.history.push({ batchId, at: iso(now), result: status, code, account: 계정, cards: batch.cards.length, judged: results.length });
  if (s.judge.history.length > 20) s.judge.history.splice(0, s.judge.history.length - 20);
  if (쉬던) { s.state = 'stopped'; s.stopReason = 쉬던.stopReason; s.resumeAt = 쉬던.resumeAt; s.since = 쉬던.since; s.job = null; s.pid = null; s.paused = null; }
  else if (code === 'LOGIN_EXPIRED' && !(결과.남은계정?.로그인수)) 계정없음(s, 결과.남은계정 || { 로그인수: 0 }, now);
  else 쉬기(s, now);
  상태쓰기(ctx.뿌리, ctx.줄, s);
  표시하기(ctx.뿌리, now);
  return { 한일: 'judged', batchId, result: status, code, judged: results.length };
}

async function gpt줄(ctx, s) {
  const now = ctx.지금();
  const 일 = 때된일(ctx, s, now);
  const 묶음 = 다음묶음(ctx, s, now);
  if (s.state === 'stopped') {
    if (s.stopReason === 'QUOTA' && 묶음) return gpt판정(ctx, s, 묶음);
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return { 한일: 'stopped', code: s.stopReason };
  }
  if (묶음 && !(일 && now - 일.slot > 판정먼저한도)) return gpt판정(ctx, s, 묶음);
  if (일) return gpt수집(ctx, s, 일);
  상태쓰기(ctx.뿌리, ctx.줄, s);
  return { 한일: 'none' };
}

/* ── grok 줄 ──────────────────────────────────────────────── */

async function grok줄(ctx, s) {
  const 일 = 때된일(ctx, s, ctx.지금());
  if (s.state === 'stopped' || !일) {
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return s.state === 'stopped' ? { 한일: 'stopped', code: s.stopReason } : { 한일: 'none' };
  }
  const { job, slot } = 일;
  const 시작 = ctx.지금();
  s.state = 'running'; s.job = job.id; s.slot = iso(slot); s.since = iso(시작); s.pid = process.pid;
  상태쓰기(ctx.뿌리, ctx.줄, s);
  const prompt = 요청문만들기(job, slot);
  const 결과 = await grok.그록부르기({ bin: ctx.옵션.grokBin, 홈: ctx.홈, 프롬프트: prompt, 스키마: JSON.parse(fs.readFileSync(카드스키마파일, 'utf8')),
    시간ms: ctx.옵션.시간ms ?? job.timeoutMin * 분, 턴: Number(ctx.설정?.grok?.maxTurns) || grok.그록턴, 지금: ctx.지금 });
  const now = ctx.지금();
  // total_cost_usd는 셈값이다 — 쌓아 적기만 하고 멈춤 근거로 쓰지 않는다.
  if (결과.비용USD != null) { s.quota.billedUsd = Math.round(((s.quota.billedUsd || 0) + 결과.비용USD) * 1e4) / 1e4; s.quota.at = iso(now); }
  const 풀린 = 결과.됨 ? 답풀기(결과.답, job) : { status: 'failed', code: 결과.code, text: null, cards: [] };
  const usage = { tokens: 결과.usage ?? null, costUsd: 결과.비용USD ?? null, turns: 결과.턴수 ?? null, ms: 결과.걸린ms ?? null };
  원문쓰기(ctx, { job, slot, who: 'grok', model: 'grok-cli', startedAt: iso(시작), finishedAt: iso(now), prompt, status: 풀린.status, code: 풀린.code, text: 풀린.text, cards: 풀린.cards, usage });
  기록(s, { job: job.id, slot: iso(slot), startedAt: iso(시작), finishedAt: iso(now), result: 풀린.status, code: 풀린.code, cards: 풀린.cards.length, costUsd: 결과.비용USD ?? null });
  if (결과.code === 'BILLING' || 결과.code === 'LOGIN_EXPIRED') { 멈추기(s, 결과.code, now); 알림(s, 결과.code, `그록 ${결과.code === 'BILLING' ? '결제 · 크레딧 오류' : '로그인 풀림'}로 줄을 멈췄다`, now); }
  else if (결과.code === 'QUOTA') { 멈추기(s, 'QUOTA', now, { resumeAt: now + 6 * 시간 }); 알림(s, 'QUOTA', '그록 사용량 한도로 6시간 쉰다', now); }
  else 쉬기(s, now);
  상태쓰기(ctx.뿌리, ctx.줄, s);
  표시하기(ctx.뿌리, now);
  return { 한일: 'ran', job: job.id, result: 풀린.status, code: 풀린.code };
}

/* ── docs 줄 ──────────────────────────────────────────────── */

/** 지금이 쉬는 때 안인가(한국 시각 [시작, 끝), 자정을 넘는 칸도 받는다). */
export function 쉬는때인가(now, windows = 기본쉬는때) {
  const 때 = 서울때(now);
  return (Array.isArray(windows) ? windows : []).some((w) => {
    if (!Array.isArray(w) || w.length !== 2 || !w.every((x) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(x))) return false;
    const [a, b] = w;
    return a <= b ? 때 >= a && 때 < b : 때 >= a || 때 < b;
  });
}

/** 설정의 docs({<일 id>: <문서 id>, pauseWindows})를 문서별로 묶는다. */
function 문서목록(ctx) {
  const docs = ctx.설정?.docs && typeof ctx.설정.docs === 'object' ? ctx.설정.docs : {};
  const 묶음 = new Map();
  for (const job of ctx.목록) {
    const id = docs[job.id];
    if (typeof id !== 'string' || !id) continue;
    if (!묶음.has(id)) 묶음.set(id, []);
    묶음.get(id).push(job);
  }
  return [...묶음].map(([문서id, jobs]) => ({ 문서id, jobs }));
}

/** 블록의 회차 id(<일>@<날>T<때>)를 그 일의 회차 시각으로. 예약 시각이 아니면 지금 앞의 가장 늦은 회차로 친다. */
function 블록회차(job, 풀림, now) {
  const t = 서울에서(풀림.날, 풀림.때);
  if (job.schedule.times.includes(풀림.때) && t <= now + 시간) return t;
  return 최근회차(job, now) ?? t;
}

const 블록열쇠 = (블록) => `${블록.회차id}:${sha256(블록.몸).slice(0, 16)}`;

/**
 * 문서 크기 정리: 문서 글이 문서정리기준을 넘으면, 끝난 블록 가운데 받은 지 2시간이 넘었거나 사흘이 넘어 어차피 받지 않는 것 중
 * 가장 뒤(새것)의 END 줄 끝까지를 문서 맨 앞부터 한 번에 지운다. 그 뒤 글과 쓰는 중인 블록은 그대로 둔다. 지운 글은 따로 남기지 않는다.
 * 실패하면 알림 코드만 남기고 줄은 멈추지 않는다(다음 바퀴에 다시 읽고 다시 잰다).
 */
async function 문서정리(ctx, s, { 문서id, jobs, doc, 블록들, 오래전, gws }) {
  const now = ctx.지금();
  let 자를 = null;
  for (const 블록 of 블록들) {
    const 풀림 = 문서.회차id풀기(블록.회차id);
    const 받은 = Date.parse(s.docs.received[블록열쇠(블록)] || '');
    if ((Number.isFinite(받은) && now - 받은 > 문서정리때) || (풀림 && 풀림.날 < 오래전)) 자를 = 블록;
  }
  if (!자를) return;
  const 이름 = jobs.map((j) => j.id).join(', ');
  const 범위 = 문서.지울범위(doc, 자를.끝자리);
  if (!범위 || typeof doc.revisionId !== 'string' || !doc.revisionId) { 알림(s, 'DOC_TRIM_SHAPE', `${이름} 문서에서 오래된 블록을 지울 자리를 찾지 못했다`, now); return; }
  const r = await 문서.문서앞지우기({ 문서id, revisionId: doc.revisionId, 범위, bin: gws, 홈: ctx.홈, 시간ms: ctx.옵션.문서시간ms });
  if (!r.됨) 알림(s, r.code, `${이름} 문서의 오래된 블록을 지우지 못했다(다음 바퀴에 다시 한다)`, ctx.지금());
}

async function docs줄(ctx, s) {
  const now = ctx.지금();
  const windows = Array.isArray(ctx.설정?.docs?.pauseWindows) ? ctx.설정.docs.pauseWindows : 기본쉬는때;
  if (쉬는때인가(now, windows)) return { 한일: 'paused' };
  if (s.state === 'stopped') return { 한일: 'stopped', code: s.stopReason };
  const 문서들 = 문서목록(ctx);
  if (!문서들.length) return { 한일: 'no-docs' };
  if (s.docs.lastReadAt && now - Date.parse(s.docs.lastReadAt) < 문서간격) return { 한일: 'wait' };
  if (!s.startedAt) s.startedAt = iso(now);
  s.state = 'running'; s.job = null; s.slot = null; s.since = iso(now); s.pid = process.pid;
  상태쓰기(ctx.뿌리, ctx.줄, s);
  const 받음 = [];
  const 오래전 = 서울날(now - 3 * 하루);
  const gws = ctx.설정?.gws?.bin || ctx.옵션.gwsBin;
  for (const { 문서id, jobs } of 문서들) {
    if (ctx.지금() - now > 문서예산) break;
    const r = await 문서.문서가져오기({ 문서id, bin: gws, 홈: ctx.홈, 시간ms: ctx.옵션.문서시간ms });
    if (r.code === 'LOGIN_EXPIRED') { 알림(s, r.code, 'gws 로그인이 풀려 문서를 읽지 못했다(다시 로그인하면 저절로 다시 읽는다)', ctx.지금()); break; } // 문서들이 한 로그인을 함께 쓴다
    if (!r.됨) { 알림(s, r.code, `${jobs.map((j) => j.id).join(', ')} 문서를 읽지 못했다`, ctx.지금()); continue; }
    const 글 = 문서.문서글(r.문서);
    const 블록들 = 문서.블록찾기(글);
    for (const 블록 of 블록들) {
      const 풀림 = 문서.회차id풀기(블록.회차id);
      const job = 풀림 && jobs.find((j) => j.id === 풀림.일);
      if (!job || 풀림.날 < 오래전) continue;
      const key = 블록열쇠(블록);
      if (s.docs.received[key]) continue;
      const slot = 블록회차(job, 풀림, ctx.지금());
      const 받은때 = ctx.지금();
      const 풀린 = 블록.JSON ? 답풀기(블록.JSON, job) : { status: 'failed', code: 'BAD_OUTPUT', text: null, cards: [] };
      원문쓰기(ctx, { job, slot, who: 'gemini', model: 'gemini-app-task', startedAt: null, finishedAt: iso(받은때), prompt: null,
        status: 풀린.status, code: 풀린.code, text: 풀린.text, cards: 풀린.cards, usage: { document: 문서id, block: 블록.회차id } });
      s.docs.received[key] = iso(받은때);
      기록(s, { job: job.id, slot: iso(slot), startedAt: null, finishedAt: iso(받은때), result: 풀린.status, code: 풀린.code, cards: 풀린.cards.length });
      받음.push(key);
    }
    if (글.length > 문서정리기준) await 문서정리(ctx, s, { 문서id, jobs, doc: r.문서, 블록들, 오래전, gws });
  }
  // 받은 표는 60일만 둔다(그보다 오래된 블록은 위의 사흘 규칙으로 다시 받지 않는다).
  for (const [k, at] of Object.entries(s.docs.received)) if (now - Date.parse(at) > 60 * 하루) delete s.docs.received[k];
  const 끝 = ctx.지금();
  s.docs.lastReadAt = iso(끝);
  쉬기(s, 끝);
  상태쓰기(ctx.뿌리, ctx.줄, s);
  if (받음.length) 표시하기(ctx.뿌리, 끝);
  return { 한일: 'read', 받음: 받음.length };
}

/* ── 입구 ─────────────────────────────────────────────────── */

/** 앞 회차가 도중에 끊겼으면(전원 · 시간 한도) 실패로 적고 상태를 되돌린다. */
function 끊긴것마무리(s, now) {
  if (s.job && s.job !== 'judge' && s.slot) 기록(s, { job: s.job, slot: s.slot, startedAt: s.since, finishedAt: iso(now), result: 'failed', code: 'INTERRUPTED' });
  if (s.paused) { const p = s.paused; s.state = 'stopped'; s.stopReason = p.stopReason; s.resumeAt = p.resumeAt; s.since = p.since; s.job = null; s.slot = null; s.pid = null; s.paused = null; }
  else 쉬기(s, now);
}

/**
 * 줄을 한 번 깨운다 → { 한일, … }. 옵션은 시험이 갈아 끼우는 자리다(뿌리 · 설정 · 목록 · 지금 · 홈 · codexBin · grokBin · gwsBin · 몫읽기 · 시간ms).
 * 운영에서는 환경(SYNK_COLLECT_ROOT · SYNK_COLLECT_CONFIG · CODEX_BIN · GROK_BIN)과 설정 파일만 쓴다.
 */
export async function 줄돌리기(줄, 옵션 = {}) {
  if (!줄들.includes(줄)) throw Error('줄 이름은 gpt · grok · docs 가운데 하나다');
  const 뿌리 = 옵션.뿌리 || 기본뿌리();
  const ctx = {
    줄, 뿌리, 옵션, 지금: 옵션.지금 || Date.now, 설정: 옵션.설정 ?? 설정읽기(), 홈: 옵션.홈 || os.homedir(),
    목록: (옵션.목록 || 목록읽기()).filter((j) => j.lane === 줄),
  };
  const s = 상태읽기(뿌리, 줄);
  const now = ctx.지금();
  let 바뀜 = false;
  if (s.state === 'running') {
    if (s.pid && s.pid !== process.pid && 살아있나(s.pid)) return { 한일: 'busy' };
    끊긴것마무리(s, now); 바뀜 = true;
  }
  if (!s.startedAt) { s.startedAt = iso(now); 바뀜 = true; }
  // 다시 켜기는 상태만 되돌리고 끝낸다 — 다음 타이머(2분 안)가 줄 사용자의 단위 안에서 돈다.
  if (옵션.다시켜기) {
    쉬기(s, now); s.stopReason = null; s.resumeAt = null; s.paused = null;
    for (const a of Object.values(s.quota.accounts)) { delete a.until; delete a.login; }
    s.judge.failedAt = null;
    알림(s, 'RESUMED', '사람이 줄을 다시 켰다', now);
    상태쓰기(뿌리, 줄, s);
    return { 한일: 'resumed' };
  }
  if (s.state === 'stopped' && s.stopReason === 'QUOTA' && s.resumeAt && Date.parse(s.resumeAt) <= now) { 쉬기(s, now); s.stopReason = null; s.resumeAt = null; 바뀜 = true; }
  if (s.state !== 'stopped' && (s.stopReason || s.resumeAt)) { s.stopReason = null; s.resumeAt = null; 바뀜 = true; }
  if (바뀜) 상태쓰기(뿌리, 줄, s);
  if (줄 === 'docs') return docs줄(ctx, s);
  if (줄 === 'gpt') return gpt줄(ctx, s);
  return grok줄(ctx, s);
}
