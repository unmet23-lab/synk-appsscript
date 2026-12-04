#!/usr/bin/env node
'use strict';
/**
 * 오리진 반응 판정(docs/오리진/설계_RSI_v2.md 5단계). 반영한 화면의 실측을 읽어 확장 · 수정 · 폐기를 가린다. AI를 부르지 않고 장을 고치지 않는다.
 *
 *   node tools/오리진반응판정.js [--일수 14] [--모두] [--id <id>] [--판 <폴더>] [--요약 <파일>] [--하루 <파일>] [--장부 <파일>] [--급증 <파일>]
 *                                [--행동목록 <파일>] [--걸주소 <파일>] [--장부미갱신] [--초안] [--json]
 *   기본은 「반영됨」인 장 가운데 고객 화면이거나 측정 경로가 있는 장을 본다. --모두는 반영됨인 장 전부, --id는 그 장 하나다.
 *
 * 방문 계측(tools/사이트방문/)은 읽기만 한다. 요약의 화면별 행동은 최근 7일뿐이라, 돌 때마다 어제까지의 확정 일자를
 * <공용 작업본>/.tmp/오리진/반응장부.jsonl(git 밖)에 쌓는다(--장부미갱신이면 쓰지 않는다).
 * --판 · --요약 · --하루 · --급증 가운데 하나라도 주고 --장부를 주지 않으면 운영 장부에 쓰지 않는다.
 * 병합: (쪽, 날)의 칸마다 확정된 값을 먼저, 같으면 원천 집계 시각이 늦은 값을 쓰고, 값이 없는 칸(null)이 있는 값을 덮지 못한다.
 * 방문과 핵심 행동이 모두 확정된 날만 잰 날로 세고, 나머지는 결측일이다. 관찰 창은 시작일부터 관찰일수(기본 14일)로 고정하고 --일수로만 늘린다(14일보다 줄이지 못한다).
 * 활성 유입 주소의 켜진 날수는 지금걸주소.json의 git 이력에서 오늘과 끊김 없이 이어지는 날만 센다. 이력이 없으면 0일이고, 그러면 폐기를 내지 않는다.
 * 확장선은 max(20%, 목표 전환율), 폐기 하한은 5%로 고정이다. 목표의 「초과」는 그 값보다 커야 이룬 것이고, 「또는」이 든 목표는 사람이 본다.
 * 장부가 다른 입력과 같은 파일이거나, 있는 파일이 반응 장부 꼴이 아니면 쓰지 않고 멈춘다.
 * 판정 차례: 측정전 → 수동확인필요 → 관찰중 → 유입연결필요 → 표본부족대기 → 확장 → (전환율 하한 미달이 확인되면) 폐기 → 수정.
 *   전환율이 하한보다 낮고 방문이 60 이상이면 핵심행동이 5보다 적은 것이 보통이라, 「핵심행동 5 미만」만으로는 폐기를 수정으로 바꾸지 않는다.
 * 끝 코드: 0 됨 · 1 장부를 다른 쪽이 잠갔다 · 2 쓰임 틀림이나 오류.
 * 시험: node --test tests/오리진반응판정.test.js
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { 공용작업본 } = require('./lib/공용작업본.js');
const RSI = require('./lib/오리진RSI.js');
const 판 = require('./오리진판.js');
const 요약도구 = require('./사이트방문/요약.js');

const 저장소 = path.resolve(__dirname, '..');
const { 한국날, 날ms } = RSI;
const 하루ms = 86400000;
const 기준 = Object.freeze({ 관찰일수: 14, 최소방문: 20, 폐기최소방문: 60, 확장전환율: 0.2, 수정하한전환율: 0.05, 최소핵심행동: 5, 결측한도: 0.3, 폐기주소일수: 7 });
const 닫기금지 = new Set(['수동확인필요', '측정전', '관찰중', '표본부족대기']);

const 정수나없음 = (v) => (Number.isInteger(v) && v >= 0 ? v : null);
// 글이 아닌 값(숫자 0 같은 것)은 Date.parse가 엉뚱한 날로 읽으므로 시각으로 보지 않는다.
const 때값 = (v) => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : -Infinity; };

/* ── 일별 병합과 장부 ──────────────────────────────────────── */

const 필드들 = ['방문', '핵심행동', '한도초과', '첫집계날'];
const 메타인가 = (m) => Boolean(m) && typeof m.확정 === 'boolean' && Number.isFinite(m.시각ms);
/** 그 칸의 원천 { 확정, 시각ms }. 칸마다 적은 것이 없는 옛 장부 줄은 줄의 값을 쓴다. */
const 원천 = (r, 칸) => (메타인가(r.원천?.[칸]) ? { 확정: r.원천[칸].확정, 시각ms: r.원천[칸].시각ms } : { 확정: r.확정 === true, 시각ms: 때값(r.집계때) });
/** a가 b를 이기는가: 확정 먼저, 그다음 늦은 집계, 그래도 같으면 큰 값(입력 차례와 상관없이 늘 같은 답이 나오게). */
const 이김 = (a, b) => (a.확정 !== b.확정 ? a.확정 : a.시각ms !== b.시각ms ? a.시각ms > b.시각ms : a.값 > b.값);
/** 판정에 세는 날: 방문과 핵심 행동이 모두 확정된 값으로 있다. */
const 유효일 = (r) => r.확정 === true && r.방문 !== null && r.핵심행동 !== null;

/**
 * 요약(summary.json) · 하루.jsonl 줄들 · 반응장부 줄들 → [{ 쪽, 날, 방문, 핵심행동, 한도초과, 첫집계날, 확정, 집계때, 원천 }](쪽 · 날 순).
 * 칸마다 따로 겨룬다(원천: { 칸: { 확정, 시각ms } }). 값이 없는 칸(null)은 겨루지 않아, 다른 칸의 확정이나 시각을 빌려 가지 못한다.
 * 그래서 입력 차례를 바꾸거나 결과를 다시 넣어도 같은 답이 나온다. 확정은 원천이 집계된 날보다 앞선 날이고, 줄의 확정은 있는 방문 · 핵심행동이 모두 확정일 때다.
 */
function 일별병합({ 요약 = null, 하루줄들 = [], 기존장부줄들 = [] } = {}) {
  const 맵 = new Map();
  const 더 = (칸들) => {
    const { 쪽, 날 } = 칸들;
    if (typeof 쪽 !== 'string' || !쪽.startsWith('/') || 날ms(날) === null || typeof 칸들.집계때 !== 'string' || !Number.isFinite(때값(칸들.집계때))) return;
    const k = `${쪽}\n${날}`;
    const 줄 = 맵.get(k) || { 쪽, 날, 시각ms: -Infinity, 칸: {} };
    맵.set(k, 줄);
    줄.시각ms = Math.max(줄.시각ms, 때값(칸들.집계때));
    for (const c of 필드들) {
      const 값 = c === '첫집계날' ? (날ms(칸들[c]) === null ? null : 칸들[c]) : 정수나없음(칸들[c]);
      if (값 === null) continue;
      const 새 = { 값, ...원천(칸들, c) };
      if (!줄.칸[c] || 이김(새, 줄.칸[c])) 줄.칸[c] = 새;
    }
  };
  for (const r of 기존장부줄들) if (r && typeof r === 'object') 더(r);
  const 새것 = (쪽, x, 집계때, 첫집계날) => 더({ 쪽, 날: x.날, 방문: x.방문, 핵심행동: x.핵심행동, 한도초과: x.한도초과, 첫집계날, 확정: x.날 < 한국날(때값(집계때)), 집계때 });
  for (const r of 하루줄들) {
    if (!r || typeof r !== 'object' || !Array.isArray(r.화면별행동) || !Number.isFinite(때값(r.집계때))) continue;
    for (const x of r.화면별행동) if (x) 새것(x.쪽, x, r.집계때, null);
  }
  const 행동 = 요약?.행동;
  if (행동?.상태 === '됨' && Array.isArray(행동.화면별) && Number.isFinite(때값(행동.받은때))) {
    for (const 화면 of 행동.화면별) for (const x of Array.isArray(화면?.날마다) ? 화면.날마다 : []) if (x) 새것(화면.쪽, x, 행동.받은때, 화면.첫집계날);
  }
  return [...맵.values()].map(({ 쪽, 날, 시각ms, 칸 }) => {
    const 잰칸 = [칸.방문, 칸.핵심행동].filter(Boolean);
    return {
      쪽, 날, ...Object.fromEntries(필드들.map((c) => [c, 칸[c]?.값 ?? null])), 확정: 잰칸.length > 0 && 잰칸.every((x) => x.확정), 집계때: new Date(시각ms).toISOString(),
      원천: Object.fromEntries(필드들.filter((c) => 칸[c]).map((c) => [c, { 확정: 칸[c].확정, 시각ms: 칸[c].시각ms }])),
    };
  }).sort((a, b) => (a.쪽 < b.쪽 ? -1 : a.쪽 > b.쪽 ? 1 : a.날 < b.날 ? -1 : 1));
}

/** jsonl → { 줄들, 깨짐 }. 파일이 없으면 빈 줄들. */
function 줄읽기(file) {
  const 글 = RSI.읽기(file);
  const 줄들 = [];
  let 깨짐 = 0;
  for (const l of String(글 ?? '').replace(/^﻿/, '').split(/\r?\n/)) {
    if (!l.trim()) continue;
    try { 줄들.push(JSON.parse(l)); } catch { 깨짐 += 1; }
  }
  return { 줄들, 깨짐 };
}

/** 반응 장부 줄의 꼴인가(방문 일지 같은 다른 파일을 덮지 않고, 집계때가 없어 병합에서 버려질 줄을 조용히 지우지 않게). */
const 장부줄인가 = (r) => Boolean(r) && typeof r === 'object' && !Array.isArray(r) && typeof r.쪽 === 'string' && r.쪽.startsWith('/') && 날ms(r.날) !== null
  && typeof r.집계때 === 'string' && Number.isFinite(Date.parse(r.집계때)) && (Object.hasOwn(r, '방문') || Object.hasOwn(r, '핵심행동')) && !Object.hasOwn(r, '화면별행동');

/**
 * 확정된 칸이 있는 지난날만 장부에 원자적으로 쓴다 → 쓴 줄 수. 잠근 뒤 장부를 다시 읽어 합친다.
 * 깨진 줄이 있는 장부는 덮지 않고 멈춘다(쌓인 날이 사라지지 않게).
 */
function 반응장부갱신(장부파일, 병합결과, { 지금ms = Date.now(), 기다림ms = 5000 } = {}) {
  const 오늘 = 한국날(지금ms);
  return RSI.잠그고(장부파일, 기다림ms, () => {
    const { 줄들, 깨짐 } = 줄읽기(장부파일);
    if (깨짐) throw new RSI.RSI오류(`반응 장부에 깨진 줄이 ${깨짐}개 있어 덮지 않았다: ${path.basename(장부파일)}`);
    if (!줄들.every(장부줄인가)) throw new RSI.RSI오류(`반응 장부가 아닌 파일이라 덮지 않았다: ${path.basename(장부파일)}`);
    const 확정 = 일별병합({ 기존장부줄들: [...줄들, ...병합결과] }).filter((r) => r.날 < 오늘 && [r.원천.방문, r.원천.핵심행동].some((m) => m?.확정));
    const 새글 = 확정.map((r) => `${JSON.stringify(r)}\n`).join('');
    if (새글 !== (RSI.읽기(장부파일) ?? '')) RSI.원자쓰기(장부파일, 새글);
    return 확정.length;
  });
}

/* ── 목표 ──────────────────────────────────────────────────── */

const 방향 = '(?:을|를|은|는)?(?:\\s*(이상|초과|달성|도달|넘게|넘기|넘김|넘음|넘는다|넘어야 한다))?';
// 하나만 이뤄도 되는 목표는 기계로 대 보지 않는다.
const 논리합식 = /또는|혹은|거나|\bor\b|\|\|/i;
const 절식 = {
  방문: new RegExp(`^(?:순\\s*)?방문(?:자|객)?\\s*수?\\s*(\\d[\\d,]*)\\s*(?:회|명)?${방향}$`),
  전환율: new RegExp(`^(?:전환율|완료율|복사율|행동률)\\s*(\\d+(?:\\.\\d+)?)\\s*(?:%|퍼센트)${방향}$`),
  핵심행동: new RegExp(`^(?:핵심\\s*행동|완료|복사|행동)\\s*수?\\s*(\\d[\\d,]*)\\s*(?:건|회|번)?${방향}$`),
};
/**
 * 재는 값 줄들의 「- 14일 목표:」 → { 있음, 판독가능, 방문, 전환율(0~1), 핵심행동, 연산: { 칸: '>=' 또는 '>' }, 원문 }.
 * 쉼표 · 세미콜론 · 「및」 등으로 나눈 모든 절이 방문 · 전환율 · 핵심 행동으로 읽힐 때만 판독가능이다(못 읽은 절을 이룬 것으로 치지 않게).
 */
function 목표풀기(재는값줄들) {
  const 값들 = RSI.열쇠값((재는값줄들 || []).map((l) => String(l).trim()), '(?:14일 )?목표');
  const r = { 있음: 값들.length > 0, 판독가능: true, 방문: null, 전환율: null, 핵심행동: null, 연산: {}, 원문: 값들.length ? 값들.join(' / ') : null };
  if (!값들.length) return r;
  if (값들.some((v) => 논리합식.test(v))) return { ...r, 판독가능: false };
  // 1,200 같은 자릿수 쉼표에서는 나누지 않는다.
  const 절들 = 값들.flatMap((v) => v.split(/[;；、]|[,，](?!(?<=\d,)\d{3}(?!\d))|\s(?:및|그리고)\s|\s[/·+&]\s/)).map((x) => x.trim().replace(/[.。]$/, '').replace(/^14일\s*(?:안에|동안|내에|내)\s*/, '').trim());
  for (const 절 of 절들) {
    const 열쇠 = Object.keys(절식).find((k) => 절식[k].test(절));
    const m = 열쇠 && 절식[열쇠].exec(절);
    const 수 = m ? Number(m[1].replace(/,/g, '')) : NaN;
    if (!열쇠 || !Number.isFinite(수) || (열쇠 === '전환율' && 수 > 100)) { r.판독가능 = false; continue; }
    // 33.3%는 333/1000으로 한 번만 나눈다: 같은 비율이면 실측(행동 ÷ 방문)과 같은 수가 되어 오차를 두지 않고 견준다.
    const 소수 = m[1].split('.')[1]?.length || 0;
    const 값 = 열쇠 === '전환율' ? Number(m[1].replace('.', '')) / 10 ** (소수 + 2) : 수, 연산 = /^(?:초과|넘)/.test(m[2] || '') ? '>' : '>=';
    // 같은 지표를 두 번 적었으면 더 엄한 쪽이다.
    if (r[열쇠] === null || 값 > r[열쇠] || (값 === r[열쇠] && 연산 === '>')) { r[열쇠] = 값; r.연산[열쇠] = 연산; }
  }
  return r;
}

/* ── 경로와 유입 주소 ──────────────────────────────────────── */

const 경로식 = /^\/(?:[A-Za-z0-9_%~-]+\/)+$/;
/** 전체 주소나 경로 → pathname(끝 / 붙임). synk.im이 아니면 null. */
function 경로정규화(v) {
  try {
    const u = new URL(String(v || ''), 'https://synk.im');
    if (!/^https?:$/.test(u.protocol) || u.hostname.replace(/^www\./, '') !== 'synk.im') return null;
    const p = u.pathname.replace(/index\.html$/, '');
    return p.endsWith('/') ? p : `${p}/`;
  } catch { return null; }
}

/** 장의 측정 경로: 「- 측정 경로:」 → 「--경로 /…/」 → synk.im/…/ . 뒤의 둘은 고객 화면인 옛 장만 본다(내부 도구 장이 화면 주소를 말하기만 해도 겹치지 않게). */
function 장경로(장) {
  const 적힌 = RSI.측정경로(장);
  if (적힌) return 적힌;
  if (!RSI.고객화면장(장)) return null;
  const 글 = [장.머리.결과 || '', ...['재는 값', '만들 것', '한 문장'].flatMap((n) => RSI.내용줄(장, n))].join('\n');
  const 후보 = [/--경로\s+(\/(?:[A-Za-z0-9_%~-]+\/)+)/.exec(글)?.[1], /synk\.im(\/(?:[A-Za-z0-9_%~-]+\/)+)/.exec(글)?.[1]].find(Boolean);
  return 후보 && 경로식.test(후보) ? 후보 : null;
}

/** 그 경로로 손님을 보내는 주소가 오늘 켜져 있는가. expiresOn은 한국 날짜이고 그날까지 산다. 꼴이 틀린 만료일은 꺼진 것으로 본다. */
function 주소켜짐(설정, 쪽, 오늘) {
  return Array.isArray(설정?.links) && 설정.links.some((r) => r && r.active === true && 경로정규화(r.url) === 쪽
    && (r.expiresOn === null || r.expiresOn === undefined || (날ms(r.expiresOn) !== null && r.expiresOn >= 오늘)));
}

/** 그 설정에서 그 경로의 주소가 켜져 있는 마지막 날(기한이 없으면 '9999-12-31'). 켜진 주소가 없으면 null. */
function 켜진끝날(설정, 쪽) {
  const 끝들 = (Array.isArray(설정?.links) ? 설정.links : []).filter((r) => r && r.active === true && 경로정규화(r.url) === 쪽)
    .map((r) => (r.expiresOn === null || r.expiresOn === undefined ? '9999-12-31' : 날ms(r.expiresOn) === null ? null : r.expiresOn)).filter(Boolean);
  return 끝들.length ? 끝들.sort().at(-1) : null;
}

/**
 * 오늘과 끊김 없이 이어지는 켜진 날수(git 이력). 커밋마다 [커밋한 날, min(다음 커밋 전날, 만료일)]을 켜진 동안으로 보고,
 * 중간에 꺼지거나 만료된 날이 있으면 그 뒤부터만 센다. 이력을 못 읽으면 0.
 */
function 주소켜진날수(파일, 쪽, 지금ms) {
  const cwd = path.dirname(파일), 이름 = path.basename(파일), 오늘 = 한국날(지금ms);
  const git = (...a) => { const r = spawnSync('git', ['-c', 'core.quotepath=false', ...a], { cwd, encoding: 'utf8', windowsHide: true, timeout: 30000 }); return !r.error && r.status === 0 ? r.stdout : null; };
  const 커밋들 = (git('log', '--format=%H %ct', '-n', '200', '--', 이름) || '').split('\n').filter(Boolean)
    .map((줄) => { const [sha, ct] = 줄.split(' '); return { sha, ms: Number(ct) * 1000 }; }).filter((x) => x.ms <= 지금ms).sort((a, b) => b.ms - a.ms);
  let 다음커밋날 = null, 이어질날 = 오늘, 시작 = null;
  for (const { sha, ms } of 커밋들) {
    const 날 = 한국날(ms);
    if (날 === 다음커밋날) continue; // 같은 날의 앞 커밋은 그날의 마지막 커밋에 덮였다
    let 설정 = null;
    try { 설정 = JSON.parse((git('show', `${sha}:./${이름}`) || '').replace(/^﻿/, '')); } catch { /* 깨진 판은 꺼진 것으로 본다 */ }
    const 만료 = 켜진끝날(설정, 쪽);
    const 구간끝 = 만료 === null ? null : [다음커밋날 ? 날더하기(다음커밋날, -1) : 오늘, 만료].sort()[0];
    if (구간끝 === null || 구간끝 < 이어질날) break;
    시작 = 날;
    이어질날 = 날더하기(날, -1);
    다음커밋날 = 날;
  }
  return 시작 === null ? 0 : 날차(오늘, 시작);
}

/* ── 판정 ──────────────────────────────────────────────────── */

const 날더하기 = (날, n) => new Date(날ms(날) + n * 하루ms).toISOString().slice(0, 10);
const 날차 = (뒤, 앞) => Math.round((날ms(뒤) - 날ms(앞)) / 하루ms);
/** 목표 하나를 이뤘나(초과는 같은 값이면 아니다). 오차를 두지 않고 그대로 견준다. */
const 이룸 = (값, 목표, 연산) => 목표 === null || (연산 === '>' ? 값 > 목표 : 값 >= 목표);
const 퍼센트 = (v) => `${Math.round(v * 1000) / 10}%`;

/** 관찰일수(기본 14일). 14일보다 짧으면 멈춘다. */
function 관찰일수확인(n) {
  if (n === undefined || n === null) return 기준.관찰일수;
  if (!Number.isInteger(n) || n < 기준.관찰일수) throw new RSI.RSI오류(`관찰일수(--일수)는 ${기준.관찰일수} 이상 정수다: ${n}`);
  return n;
}

/**
 * 장 하나의 반응 판정.
 * 문맥: { 일별: 일별병합 결과, 지금ms, 행동목록, 걸주소(설정), 급증: 켜짐 여부, 같은경로장: (경로) → 반영됨 장 id들, 켜진날수: (경로) → 일수, 관찰일수 }
 */
function 카드반응판정(장, 문맥) {
  const g = { ...기준, 관찰일수: 관찰일수확인(문맥.관찰일수) };
  const 오늘 = 한국날(문맥.지금ms), 어제 = 날더하기(오늘, -1);
  const 쪽 = 장경로(장);
  const 목표 = 목표풀기(RSI.내용줄(장, '재는 값'));
  const 값 = { id: 장.id, 상태: 장.머리.상태, 부서: 장.머리.부서, 제목: 장.제목, 쪽, 목표 };
  const 낸다 = (판정, 까닭, 덧 = {}) => ({ ...값, 판정, 까닭, ...덧 });

  const 반영줄 = [...장.기록].reverse().find((e) => e.상태 === '반영됨');
  if (!반영줄) return 낸다('측정전', '반영된 기록이 없다');
  if (!쪽) return 낸다('측정전', '측정 경로를 찾지 못했다');
  if (!Object.hasOwn(문맥.행동목록 || {}, 쪽)) return 낸다('측정전', '핵심행동목록에 없는 경로라 행동을 세지 않는다');
  const 쪽줄 = 문맥.일별.filter((r) => r.쪽 === 쪽);
  // 첫집계날은 가장 나중에 집계된 줄의 값을 쓰고, 없으면 핵심행동이 처음 세어진 날이다.
  const 첫집계날 = [...쪽줄].filter((r) => r.첫집계날).sort((a, b) => 원천(b, '첫집계날').시각ms - 원천(a, '첫집계날').시각ms || (a.첫집계날 < b.첫집계날 ? -1 : 1))[0]?.첫집계날
    ?? 쪽줄.filter((r) => r.핵심행동 !== null).map((r) => r.날).sort()[0] ?? null;
  if (!첫집계날) return 낸다('측정전', '핵심 행동이 아직 한 번도 세어지지 않았다');
  const 시작일 = 반영줄.날 > 첫집계날 ? 반영줄.날 : 첫집계날;
  // 관찰 창은 [시작일, 시작일 + 관찰일수 - 1]로 고정한다. 더 보려면 --일수로 창을 밝혀 늘린다.
  const 창끝 = 날더하기(시작일, g.관찰일수 - 1);
  const 창 = 쪽줄.filter((r) => r.날 >= 시작일 && r.날 <= 창끝 && r.날 <= 어제);
  const 잰 = 창.filter(유효일);
  const 경과일 = Math.max(0, 날차(오늘, 시작일));
  const 합 = (줄들, k) => 줄들.reduce((a, r) => a + (r[k] ?? 0), 0);
  const 총방문 = 합(잰, '방문'), 총핵심행동 = 합(잰, '핵심행동'), 한도초과합 = 합(창, '한도초과');
  const 전환율 = 총방문 ? 총핵심행동 / 총방문 : 0;
  const 결측일 = Math.max(0, Math.min(경과일, g.관찰일수) - 잰.length);
  const 활성주소 = 주소켜짐(문맥.걸주소, 쪽, 오늘);
  Object.assign(값, { 시작일, 경과일, 창끝, 측정일수: 잰.length, 미확정일수: 창.length - 잰.length, 결측일, 총방문, 총핵심행동, 전환율, 한도초과합, 활성주소 });
  if (!잰.length) return 낸다('측정전', '아직 잰 날이 없다');

  const 수동 = [];
  if (문맥.급증) 수동.push('방문 급증이 풀리지 않았다');
  if (한도초과합 > 0) 수동.push(`한도를 넘은 기록 ${한도초과합}건이 있다`);
  if (!목표.판독가능) 수동.push('14일 목표가 방문, 전환율, 핵심 행동이 아니라 기계로 대 볼 수 없다');
  const 겹침 = (문맥.같은경로장 ? 문맥.같은경로장(쪽) : []).filter((id) => id !== 장.id);
  if (겹침.length) 수동.push(`같은 경로를 재는 반영됨 장이 또 있다(${겹침.join(', ')})`);
  // 창이 끝나기 전에는 남은 날을 다 재도 한도를 넘는 때에만 걸린다(어제 값이 아직 확정되지 않은 것으로 걸리지 않게).
  if (결측일 / g.관찰일수 > g.결측한도) 수동.push(`확정된 기록이 없는 날이 ${g.관찰일수}일 가운데 ${결측일}일이다`);
  if (수동.length) return 낸다('수동확인필요', 수동.join(' / '));

  if (경과일 < g.관찰일수) return 낸다('관찰중', `${시작일}부터 ${g.관찰일수}일을 잰다(잰 날 ${잰.length}일)`);
  if (총방문 < g.최소방문) {
    if (!활성주소) return 낸다('유입연결필요', `방문 ${총방문}회이고 이 화면으로 손님을 보내는 켜진 주소가 없다`);
    return 낸다('표본부족대기', `방문 ${총방문}회로 ${g.최소방문}회보다 적다. --일수 ${g.관찰일수 + 7}로 창을 늘려 다시 본다`);
  }
  const 하한 = g.수정하한전환율;
  if (전환율 < 하한 && 총방문 < g.폐기최소방문) return 낸다('표본부족대기', `전환율 ${퍼센트(전환율)}로 낮지만 방문이 ${총방문}회라 우연일 수 있다. --일수 ${g.관찰일수 + 7}로 창을 늘려 다시 본다`);
  const 확장선 = Math.max(g.확장전환율, 목표.전환율 ?? 0), 행동선 = Math.max(g.최소핵심행동, 목표.핵심행동 ?? 0);
  const 됨 = {
    전환율: 전환율 >= g.확장전환율 && 이룸(전환율, 목표.전환율, 목표.연산.전환율),
    핵심행동: 총핵심행동 >= g.최소핵심행동 && 이룸(총핵심행동, 목표.핵심행동, 목표.연산.핵심행동),
    방문: 이룸(총방문, 목표.방문, 목표.연산.방문),
  };
  const 넘어야 = (칸, 선) => (목표.연산[칸] === '>' && 목표[칸] === 선 ? ' 초과' : '');
  if (됨.전환율 && 됨.핵심행동 && 됨.방문) return 낸다('확장', `방문 ${총방문}회, 핵심 행동 ${총핵심행동}건, 전환율 ${퍼센트(전환율)}`);
  if (전환율 < 하한) {
    const 켜진날수 = 활성주소 && 문맥.켜진날수 ? 문맥.켜진날수(쪽) : 0;
    if (활성주소 && 켜진날수 >= g.폐기주소일수) return 낸다('폐기', `방문 ${총방문}회인데 전환율이 ${퍼센트(전환율)}이고 유입 주소가 ${켜진날수}일째 켜져 있다`, { 켜진날수 });
    return 낸다('수정', `전환율이 ${퍼센트(전환율)}로 낮지만 유입 주소가 ${g.폐기주소일수}일 이상 켜진 것을 확인하지 못해 닫지 않는다`, { 켜진날수 });
  }
  const 모자란 = [!됨.전환율 && `전환율 ${퍼센트(전환율)}(기준 ${퍼센트(확장선)}${넘어야('전환율', 확장선)})`, !됨.핵심행동 && `핵심 행동 ${총핵심행동}건(기준 ${행동선}건${넘어야('핵심행동', 행동선)})`,
    !됨.방문 && `방문 ${총방문}회(목표 ${목표.방문}회${넘어야('방문', 목표.방문)})`].filter(Boolean);
  return 낸다('수정', `반응은 있으나 모자란 것: ${모자란.join(', ')}`);
}

/** 판정마다의 다음 행동 제안. 지금 「반영됨」인 장에만 나오고, 닫는 명령은 폐기에만 나온다. */
function 초안(r) {
  if (r.상태 !== '반영됨') return null;
  if (닫기금지.has(r.판정)) {
    return {
      측정전: '재는 길부터 확인한다. 이 숫자로 장을 닫지 않는다.', 수동확인필요: `사람이 먼저 본다: ${r.까닭}`,
      관찰중: '더 지켜본다.', 표본부족대기: r.까닭,
    }[r.판정];
  }
  if (r.판정 === '유입연결필요') return `docs/오리진/지금걸주소.json에 https://synk.im${r.쪽} 을 걸고 기록한다: node tools/오리진판.js 적기 ${r.id} --누가 "기획" --글 "유입 주소 연결 필요: ${r.까닭}"`;
  if (r.판정 === '확장') return `같은 방법을 옮길 장을 새로 올린다: node tools/오리진판.js 새로 ${r.부서} <slug> --제목 "<옮길 것>" --누가 "기획" (근거: ${r.id}, ${r.까닭})`;
  if (r.판정 === '수정') return `고칠 것을 정해 다시 연다: node tools/오리진판.js 상태 ${r.id} 만드는중 --다시 --누가 "<역할>" --글 "<고칠 것>" (${r.까닭})`;
  if (r.판정 === '폐기') return `node tools/오리진판.js 상태 ${r.id} 닫음 --누가 "기획" --글 "${r.까닭}"`;
  return null;
}

/* ── 명령줄 ────────────────────────────────────────────────── */

const 쓰임 = '쓰임: node tools/오리진반응판정.js [--일수 14] [--모두] [--id <id>] [--판 <폴더>] [--요약 <파일>] [--하루 <파일>] [--장부 <파일>] [--급증 <파일>] [--행동목록 <파일>] [--걸주소 <파일>] [--장부미갱신] [--초안] [--json]';
function 인자읽기(argv) {
  const 켬 = ['모두', '장부미갱신', '초안', 'json'], 값칸 = ['일수', 'id', '판', '요약', '하루', '장부', '급증', '행동목록', '걸주소'];
  const o = {};
  for (let i = 0; i < argv.length; i += 1) {
    const 이름 = argv[i].startsWith('--') ? argv[i].slice(2) : '';
    if (Object.hasOwn(o, 이름) || !(켬.includes(이름) || 값칸.includes(이름))) throw new RSI.RSI오류(`모르는 인자: ${argv[i]}\n${쓰임}`);
    if (켬.includes(이름)) { o[이름] = true; continue; }
    const v = argv[i += 1];
    if (!v || v.startsWith('--')) throw new RSI.RSI오류(`--${이름}의 값이 없다\n${쓰임}`);
    o[이름] = v;
  }
  if (o.일수 !== undefined) {
    if (!/^[1-9]\d{0,2}$/.test(o.일수)) throw new RSI.RSI오류('--일수는 1 이상 정수다');
    o.일수 = 관찰일수확인(Number(o.일수));
  }
  if (o.id !== undefined && !판.id풀기(o.id)) throw new RSI.RSI오류(`id 꼴이 틀렸다: ${o.id}`);
  return o;
}

/** 파일이 있는데 JSON이 아니면 멈춘다(못 읽은 급증을 「없음」으로 보지 않게). */
function JSON파일(file) {
  const 글 = RSI.읽기(file);
  if (글 === null) return null;
  try { return JSON.parse(글.replace(/^﻿/, '')); } catch { throw new RSI.RSI오류(`JSON을 읽지 못했다: ${path.basename(file)}`); }
}

/** 같은 파일인가(대소문자 · 링크 · 하드 링크를 푼다). */
function 같은파일(a, b) {
  if (RSI.정규경로(a) === RSI.정규경로(b)) return true;
  try { const [x, y] = [fs.statSync(a, { bigint: true }), fs.statSync(b, { bigint: true })]; return x.ino !== 0n && x.ino === y.ino && x.dev === y.dev; } catch { return false; }
}

function 판정하기(o = {}) {
  const 지금ms = 판.지금ms(o);
  // 장부를 쓰기 전에 받은 값을 모두 본다.
  for (const k of ['판', '요약', '하루', '행동목록', '걸주소']) if (o[k] && !(k === '요약' && o.요약값 !== undefined) && !fs.existsSync(path.resolve(o[k]))) throw new RSI.RSI오류(`--${k}의 자리가 없다`);
  관찰일수확인(o.일수);
  // 기본값까지 자리를 모두 정한 뒤, 쓰는 장부가 읽는 파일 가운데 하나와 같으면 멈춘다.
  const 공용 = 공용작업본(저장소);
  const 방문폴더 = process.env.SYNK_SITE_VISITS_LEDGER || path.join(공용, '.tmp', '사이트방문');
  const 자리 = {
    요약: path.resolve(o.요약 || 요약도구.요약자리()), 하루: path.resolve(o.하루 || path.join(방문폴더, '하루.jsonl')), 급증: path.resolve(o.급증 || path.join(방문폴더, '급증.json')),
    행동목록: path.resolve(o.행동목록 || path.join(__dirname, '사이트방문', '핵심행동목록.json')), 걸주소: path.resolve(o.걸주소 || path.join(저장소, 'docs', '오리진', '지금걸주소.json')),
    판: path.resolve(판.판폴더({ 폴더: o.판 })),
  };
  const 장부파일 = path.resolve(o.장부 || path.join(공용, '.tmp', '오리진', '반응장부.jsonl'));
  for (const [k, f] of Object.entries(자리)) if (같은파일(f, 장부파일)) throw new RSI.RSI오류(`장부와 ${k}이 같은 파일이다(읽는 자료를 덮지 않게 멈췄다)`);
  const 장들 = 판.판읽기({ 폴더: 판.판폴더({ 폴더: o.판 }) });
  if (o.id && !장들.some((x) => x.id === o.id)) throw new RSI.RSI오류(`그런 장이 없다: ${o.id}`);
  const 운영보호 = !o.장부 && ['판', '요약', '하루', '급증'].some((k) => o[k]);
  const 요약 = o.요약값 !== undefined ? o.요약값 : 요약도구.요약읽기(자리.요약);
  const 하루 = 줄읽기(자리.하루);
  const 장부 = 줄읽기(장부파일);
  const 걸주소파일 = 자리.걸주소;
  const 걸주소 = JSON파일(걸주소파일);
  const 행동목록 = JSON파일(자리.행동목록) || {};
  const 급증 = Boolean(JSON파일(자리.급증)) || Boolean(요약?.방문?.급증);
  const 일별 = 일별병합({ 요약, 하루줄들: 하루.줄들, 기존장부줄들: 장부.줄들 });
  const 장부줄 = o.장부미갱신 || 운영보호 ? null : 반응장부갱신(장부파일, 일별, { 지금ms });

  const 반영 = 장들.filter((x) => x.머리.상태 === '반영됨');
  let 볼것 = o.모두 ? 반영 : 반영.filter((x) => RSI.고객화면장(x) || RSI.측정경로(x));
  if (o.id) 볼것 = 장들.filter((x) => x.id === o.id);
  const 경로별 = new Map();
  for (const x of 반영) { const p = 장경로(x); if (p) 경로별.set(p, [...(경로별.get(p) || []), x.id]); }
  const 문맥 = { 일별, 지금ms, 행동목록, 걸주소, 급증, 관찰일수: o.일수, 같은경로장: (p) => 경로별.get(p) || [], 켜진날수: (p) => 주소켜진날수(걸주소파일, p, 지금ms) };
  const 결과 = 볼것.map((x) => { const r = 카드반응판정(x, 문맥); return o.초안 ? { ...r, 초안: 초안(r) } : r; });
  return { 날: 한국날(지금ms), 요약읽음: Boolean(요약), 급증, 장부줄, 운영장부보호: 운영보호 && !o.장부미갱신, 깨진줄: 하루.깨짐 + 장부.깨짐, 결과 };
}

function 글로(r) {
  const 줄 = [`[반응 판정] ${r.날}, 장 ${r.결과.length}개${r.요약읽음 ? '' : ', 방문 요약을 읽지 못함'}${r.급증 ? ', 방문 급증이 풀리지 않음' : ''}`];
  if (r.운영장부보호) 줄.push('자료를 따로 받았고 --장부가 없어 운영 장부에 쓰지 않았다');
  for (const x of r.결과) {
    줄.push(`${x.판정}  ${x.id}${x.쪽 ? `  ${x.쪽}` : ''}`, `  ${x.까닭}`);
    if (x.측정일수) 줄.push(`  ${x.시작일}부터 잰 날 ${x.측정일수}일, 방문 ${x.총방문}회, 핵심 행동 ${x.총핵심행동}건, 전환율 ${퍼센트(x.전환율)}${x.미확정일수 ? `, 확정되지 않아 뺀 날 ${x.미확정일수}일` : ''}`);
    if (x.초안) 줄.push(`  제안: ${x.초안}`);
  }
  return 줄.join('\n');
}

function main(argv = process.argv.slice(2)) {
  try {
    const o = 인자읽기(argv);
    const r = 판정하기(o);
    console.log(o.json ? JSON.stringify(r, null, 2) : 글로(r));
    return 0;
  } catch (e) {
    console.error(e.코드 ? e.message : `오리진 반응 판정 실패: ${e.message}`);
    return e.코드 || 2;
  }
}

module.exports = { 기준, 유효일, 일별병합, 줄읽기, 장부줄인가, 반응장부갱신, 목표풀기, 장경로, 경로정규화, 주소켜짐, 주소켜진날수, 카드반응판정, 초안, 판정하기, 인자읽기, main };
if (require.main === module) process.exitCode = main();
