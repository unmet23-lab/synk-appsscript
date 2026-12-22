#!/usr/bin/env node
'use strict';
/**
 * SYNK Windows 예약의 결과 이력과 연속 실패 점검(2026-12-12).
 *
 * 작업 스케줄러는 마지막 한 번의 결과(LastTaskResult)만 남기고, 이 PC는 작업 기록(TaskScheduler Operational 로그)이 꺼져 있다. 그래서 회차마다
 * 실패하는 예약을 아침 점검이 보지 못했다(12-08 ~ 12-12 서버 자동화 받기 · 운영 사본 갱신 · 예약큐 · 코텍스 원장드레인이 매 회차 실패).
 * 「SYNK 예약 결과 기록」 예약(tools/예약결과설치.ps1, 30분마다)이 SYNK 예약의 마지막 실행 시각과 결과를 이력에 덧붙이고(같은 실행은 한 번),
 * 아침 점검은 그 이력에 지금 결과를 (파일에 쓰지 않고) 더해 48시간 안에 연달아 실패한 예약만 알린다. 한 번 실패하고 다음 회차가 된 예약은 알리지 않는다.
 * 이력은 기록 명령만 잠금 안에서 쓴다(아침 점검과 겹쳐 한쪽 기록이 사라지지 않게 — 12-12 GPT GA6).
 *
 *   node tools/예약결과.js 기록     지금 결과를 이력에 덧붙인다(예약이 부른다 — SYNK 예약을 하나도 못 읽거나 이력이 깨졌으면 종료 1, 잠금을 못 잡으면 75)
 *   node tools/예약결과.js 점검     연속 실패를 보인다(보기만, 이력을 쓰지 않는다)
 *
 * 이력: %LOCALAPPDATA%\synk\예약결과\이력.json  { 판: 1, 갱신, 작업: { <키>: { 이름, 실행: [{ 때, 결과 }], 상태, 본때 } } }
 *   키는 예약 이름(뿌리 폴더) 또는 폴더 경로까지 붙인 이름이다. 예약의 실행 줄(인자)은 이력에 남기지 않는다(12-12 GPT GA8 — 인자에 든 값을 옮겨 적지 않는다).
 *   깨진 이력은 「이력.json.깨짐-<ms>」로 옮겨 두고 새로 쌓되 그 회차는 종료 1로 끝내고, 아침 점검이 이틀 동안 알린다(12-12 GPT GA8).
 * 알림 줄에는 기록의 글을 옮기지 않고, 그 예약 실행 기록(<공용 .git>/synk-숨김실행/<이름>.log 또는 예약큐 실행 기록)에서 고른 실패 갈래(자격 없음 ·
 * 잠금 · 시간 초과 같은 정해진 말)와 기록 파일 이름만 붙인다 — 자유 형식 출력에는 주소 · 번호 · 값이 섞인다(12-12 GPT GA9 · GA5).
 * 시험: node --test tests/예약결과.test.js
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 판 = 1;
const 실행보관 = 20;
const 작업보관일 = 30;
const 기록예약이름 = 'SYNK 예약 결과 기록';

/**
 * 작업 스케줄러 결과 나누기: 0은 성공, 아래 중간 결과(준비 · 도는 중 · 사용 안 함 · 아직 안 돎 · 더 돌 일 없음 · 대기)는 실행의 끝이 아니라 연속을 끊지도
 * 잇지도 않는다(12-12 카본 A2 — 실패하던 예약이 아침 점검 때 마침 도는 중이면 알림이 통째로 빠졌다). 나머지는 실패다.
 */
const 중간결과 = new Set([0x41300, 0x41301, 0x41302, 0x41303, 0x41304, 0x41325]);
const 실패인가 = (code) => Number.isFinite(code) && (code >>> 0) !== 0 && !중간결과.has(code >>> 0);
const 끝난결과인가 = (code) => Number.isFinite(code) && !중간결과.has(code >>> 0);

function 결과글(code) {
  const n = code >>> 0;
  if (n === 124) return '종료 124(시간 초과)';
  if (n === 0x41306) return '0x41306(중간에 끊김)';
  if (n === 0x800710e0) return '0x800710E0(실행 거부)';
  return n < 0x10000 ? `종료 ${n}` : `0x${n.toString(16).toUpperCase()}`;
}

function 이력파일() {
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(base, 'synk', '예약결과', '이력.json');
}

// 작업 스케줄러 COM으로 SYNK 예약만 읽는다(Get-ScheduledTask보다 빠르다 — workflow-board 스캐너와 같은 방식).
// 뿌리 폴더를 못 읽으면 던진다(빈 목록으로 성공하지 않는다 — 12-12 GPT GA17). 하위 폴더 · 예약 하나의 오류는 그것만 뺀다.
const 조회글 = [
  "$ErrorActionPreference = 'Stop'",
  '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
  '$svc = New-Object -ComObject Schedule.Service',
  '$svc.Connect()',
  "$stateNames = @{ 1 = 'Disabled'; 2 = 'Queued'; 3 = 'Ready'; 4 = 'Running' }",
  '$out = New-Object System.Collections.Generic.List[object]',
  '$folders = New-Object System.Collections.Generic.Queue[object]',
  "$folders.Enqueue($svc.GetFolder('\\'))",
  'while ($folders.Count -gt 0) {',
  '  $folder = $folders.Dequeue()',
  "  try { $tasks = @($folder.GetTasks(1)) } catch { if ($folder.Path -eq '\\') { throw }; $tasks = @() }",
  '  foreach ($t in $tasks) {',
  "    if ($t.Name -notmatch '^SYNK') { continue }",
  '    try {',
  "      $state = if (-not $t.Enabled) { 'Disabled' } else { $stateNames[[int]$t.State] }",
  '      $lr = $t.LastRunTime',
  "      $lastRun = if ($lr -and $lr.Year -gt 2000) { [DateTime]::SpecifyKind([datetime]$lr, [DateTimeKind]::Local).ToString('o') } else { '' }",
  '      $code = [uint32][BitConverter]::ToUInt32([BitConverter]::GetBytes([int]$t.LastTaskResult), 0)',
  "      $acts = foreach ($a in @($t.Definition.Actions)) { if ($a.Type -eq 0) { ($a.Path + ' ' + $a.Arguments).Trim() } }",
  "      $out.Add([PSCustomObject]@{ name = $t.Name; path = [string]$t.Path; state = [string]$state; lastRun = $lastRun; lastResult = $code; action = (@($acts) -join '; ') })",
  '    } catch { }',
  '  }',
  '  try { $subs = @($folder.GetFolders(0)) } catch { $subs = @() }',
  "  foreach ($sub in $subs) { if ($sub.Path -ne '\\Microsoft') { $folders.Enqueue($sub) } }",
  '}',
  "if ($out.Count -eq 0) { '[]' } else { ConvertTo-Json -InputObject @($out.ToArray()) -Depth 3 -Compress }",
].join('\n');

/** → [{ name, path, state, lastRun, lastResult, action }] (못 읽으면 던진다) */
function 작업읽기({ 띄우기 = spawnSync } = {}) {
  if (process.platform !== 'win32') return [];
  const r = 띄우기('powershell', ['-NoProfile', '-NonInteractive', '-Command', 조회글], { encoding: 'utf8', windowsHide: true, timeout: 60_000, maxBuffer: 4 * 1024 * 1024 });
  if (r.error || r.status !== 0) throw new Error(`예약 목록을 읽지 못했다(${r.error ? r.error.code || r.error.message : `종료 ${r.status}`})`);
  const v = JSON.parse(String(r.stdout || '').trim() || '[]');
  return (Array.isArray(v) ? v : [v]).filter((x) => x && typeof x.name === 'string');
}

/** 이력의 키 — 뿌리 폴더 예약은 이름, 하위 폴더 예약은 폴더 경로까지(다른 폴더의 같은 이름을 섞지 않는다 — 12-12 GPT GA15) */
function 작업키(t) {
  const p = String(t.path || '');
  return p && p !== `\\${t.name}` ? p.replace(/^\\/, '') : t.name;
}

const 빈이력 = () => ({ 판, 갱신: null, 작업: {} });

/**
 * 이력 읽기. 파일이 없으면 빈 이력, 그 밖의 읽기 오류(잠김 · 권한)는 던진다 — 일시 오류로 빈 이력을 받아 쌓인 기록을 덮지 않게(12-12 GPT GA7).
 * 내용이 깨졌으면 깨짐옮김일 때 그 파일을 「이력.json.깨짐-<ms>」로 옮겨 두고 빈 이력에 옮긴 자리(깨짐)를 달아 돌려준다(기록이 실패로 알린다).
 * 깨짐옮김이 아니면(점검) 깨진 이력은 CORRUPT로 던진다 — 빈 이력으로 보고 조용히 넘기지 않는다(12-12 GPT GA8 · 카본 A2).
 */
function 이력읽기(파일, { 깨짐옮김 = false } = {}) {
  let 글;
  try { 글 = fs.readFileSync(파일, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return 빈이력(); throw e; }
  let v = null;
  try { v = JSON.parse(글.replace(/^﻿/, '')); } catch { v = null; }
  if (v && typeof v === 'object' && v.작업 && typeof v.작업 === 'object') return v;
  if (!깨짐옮김) throw Object.assign(new Error('이력 파일이 깨졌다'), { code: 'CORRUPT' });
  const 옮김 = `${파일}.깨짐-${Date.now()}`;
  fs.renameSync(파일, 옮김);
  return { ...빈이력(), 깨짐: 옮김 };
}

/** 최근시간 안에 옮겨 둔 깨진 이력들(「이력.json.깨짐-<ms>」) → [ms] */
function 깨진이력들(파일, { 지금 = new Date(), 최근시간 = 48 } = {}) {
  let 이름들 = [];
  try { 이름들 = fs.readdirSync(path.dirname(파일)); } catch { return []; }
  const 앞 = `${path.basename(파일)}.깨짐-`;
  return 이름들.filter((n) => n.startsWith(앞)).map((n) => Number(n.slice(앞.length)))
    .filter((ms) => Number.isFinite(ms) && ms >= 지금.getTime() - 최근시간 * 3_600_000).sort((a, b) => a - b);
}

function 이력쓰기(파일, 이력) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.${process.pid}.tmp`;
  fs.writeFileSync(임시, `${JSON.stringify(이력, null, 2)}\n`, 'utf8');
  fs.renameSync(임시, 파일);
}

/**
 * 순수: 이력에 이번에 읽은 작업들을 덧붙인 새 이력. 같은 실행(마지막 실행 시각)은 한 번만 적고, 결과가 그새 끝났으면(도는 중 → 끝) 고친다.
 * 끝난 결과는 같은 실행의 중간 결과로 되돌리지 않는다 — 늦게 읽은 「도는 중」이 먼저 적힌 실패를 지우지 않게(12-12 GPT GA2).
 * 이름만으로 적힌 옛 키는 지금 그 이름의 예약이 하나뿐일 때 그 예약의 키로 옮긴다(12-12 GPT GA4).
 */
function 덧붙이기(이력, 작업들, 지금 = new Date()) {
  const 지금ms = 지금.getTime();
  const 작업 = {};
  for (const [키, v] of Object.entries(이력.작업 || {})) {
    if (!v || !(Date.parse(v.본때) > 지금ms - 작업보관일 * 86_400_000)) continue;
    작업[키] = { 이름: v.이름 || 키, 실행: (v.실행 || []).map(({ 때, 결과 }) => ({ 때, 결과 })), 상태: v.상태 ?? null, 본때: v.본때 };
  }
  const 지금키 = new Set(작업들.map(작업키));
  for (const 옛키 of Object.keys(작업)) {
    if (지금키.has(옛키)) continue;
    const 같은이름 = 작업들.filter((t) => t.name === 옛키);
    if (같은이름.length !== 1) continue;
    const 새키 = 작업키(같은이름[0]);
    const 합침 = [...(작업[새키]?.실행 || [])];
    for (const x of 작업[옛키].실행) if (!합침.some((y) => Date.parse(y.때) === Date.parse(x.때))) 합침.push(x);
    작업[새키] = { ...(작업[새키] || 작업[옛키]), 이름: 새키, 실행: 합침.sort((a, b) => Date.parse(a.때) - Date.parse(b.때)) };
    delete 작업[옛키];
  }
  for (const t of 작업들) {
    const 키 = 작업키(t);
    const 실행 = (작업[키] || { 실행: [] }).실행;
    const 결과 = Number(t.lastResult) >>> 0;
    if (t.lastRun && Number.isFinite(Date.parse(t.lastRun))) {
      const 같은 = 실행.findIndex((x) => Date.parse(x.때) === Date.parse(t.lastRun));
      if (같은 === -1) 실행.push({ 때: t.lastRun, 결과 });
      else if (끝난결과인가(결과) || !끝난결과인가(실행[같은].결과)) 실행[같은].결과 = 결과;
      실행.sort((a, b) => Date.parse(a.때) - Date.parse(b.때));
    }
    작업[키] = { 이름: 키, 실행: 실행.slice(-실행보관), 상태: t.state || null, 본때: 지금.toISOString() };
  }
  return { 판, 갱신: 지금.toISOString(), 작업 };
}

/**
 * 순수: 최근시간(기본 48시간) 안에서 마지막 끝난 실행까지 연달아 실패한 예약(사용 안 함은 뺀다). 도는 중 · 대기 같은 중간 결과는 건너뛰고,
 * 창 밖의 옛 실패는 세지 않는다(12-12 GPT GA13). 최소: 연속 실패 수(기본 2). 키들: 볼 예약 키(Set, 없으면 이력 전체).
 * → [{ 키, 이름, 연속, 처음, 마지막, 결과, 보관넘침 }]
 */
function 연속실패(이력, { 지금 = new Date(), 최소 = 2, 최근시간 = 48, 키들 = null } = {}) {
  const 바닥 = 지금.getTime() - 최근시간 * 3_600_000;
  const 나옴 = [];
  for (const [키, v] of Object.entries(이력.작업 || {})) {
    // 키들(지금 읽은 예약의 키)이 있으면 그 예약만 본다 — 지워졌거나 키가 바뀐 옛 기록으로 알리지 않는다(12-12 GPT GA4)
    if (!v || v.상태 === 'Disabled' || (키들 && !키들.has(키))) continue;
    const 모두 = v.실행 || [];
    const 실행 = 모두.filter((x) => 끝난결과인가(x.결과));
    const 끝 = 실행.at(-1);
    if (!끝 || !실패인가(끝.결과) || !(Date.parse(끝.때) >= 바닥)) continue;
    let n = 0;
    for (let i = 실행.length - 1; i >= 0 && 실패인가(실행[i].결과) && Date.parse(실행[i].때) >= 바닥; i--) n++;
    if (n < 최소) continue;
    나옴.push({ 키, 이름: v.이름 || 키, 연속: n, 처음: 실행[실행.length - n].때, 마지막: 끝.때, 결과: 끝.결과, 보관넘침: n === 실행.length && 모두.length >= 실행보관 });
  }
  return 나옴.sort((a, b) => b.연속 - a.연속 || a.이름.localeCompare(b.이름));
}

/** 동작 줄의 스크립트 경로들(.js · .cjs · .mjs · .py, 순서대로, / 로 바꿈). 숨김실행.py 실행기는 뺀다. */
function 스크립트들(동작) {
  const 글 = String(동작 || '').replace(/\\/g, '/');
  const 나옴 = [];
  for (const m of 글.matchAll(/"([^"]+\.(?:c?js|mjs|py))"|([^\s";]+\.(?:c?js|mjs|py))(?=\s|;|$)/gi)) {
    const p = m[1] || m[2];
    if (!/(^|\/)숨김실행\.py$/i.test(p)) 나옴.push(p);
  }
  return 나옴;
}

/** 숨김실행이 쓰는 기록 이름(tools/hidden-run/src/main.rs log_name과 같다 — tools 바로 아래면 이름, 폴더 안이면 폴더-이름) */
function 숨김기록이름(동작) {
  const p = 스크립트들(동작)[0];
  if (!p) return null;
  const 조각 = p.split('/').filter(Boolean);
  const 이름 = 조각.at(-1).replace(/\.[^.]+$/, '');
  const 폴더 = 조각.length > 1 ? 조각.at(-2) : '';
  return !폴더 || 폴더 === 'tools' ? 이름 : `${폴더}-${이름}`;
}

/** 그 예약의 실행 기록 파일 — 예약큐(run-hidden.py)는 제 기록(output/예약큐/예약실행.log), 나머지는 숨김실행 기록 */
function 기록자리(동작, 기록폴더) {
  const p = 스크립트들(동작)[0];
  if (!p) return null;
  if (/(^|\/)예약큐예약\/run-hidden\.py$/i.test(p)) return { 파일: path.join(path.dirname(path.dirname(path.dirname(p))), 'output', '예약큐', '예약실행.log'), 꼴: '예약큐' };
  return 기록폴더 ? { 파일: path.join(기록폴더, `${숨김기록이름(동작)}.log`), 꼴: '숨김실행' } : null;
}

/**
 * 실패 갈래 — 실행 기록의 글은 알림에 옮기지 않고, 이 표의 정해진 말만 고른다(12-12 GPT GA9 · GA5: 자유 형식 출력과 JSON에는 주소 · 번호 · 값이
 * 섞이고, 「[21:23:44] 전송 실패」 같은 머리말 줄을 JSON으로 잘못 걸러 엉뚱한 줄을 까닭으로 붙였다). 위에서부터 처음 맞는 하나.
 */
const 갈래표 = [
  [/no_credentials|자격이 없|NO_CREDENTIAL/i, '자격 없음'],
  [/LOCKED|EBUSY|잠금|잠김|기록 쓰는 중/i, '잠금 · 바쁨'],
  [/ETIMEDOUT|시간 초과|timed out|한도에서 끊/i, '시간 초과'],
  [/origin 위에 얹지 못|origin에 올리지 못|non-fast-forward|failed to push/i, 'origin에 올리지 못함'],
  [/(?<!\d)(?:401|403)(?!\d)|unauthori[sz]ed|forbidden|인증/i, '인증'],
  [/(?<!\d)429(?!\d)|quota|rate.?limit|한도/i, '사용 한도'],
  [/EPERM|EACCES|access is denied|권한/i, '권한'],
  [/ECONNREFUSED|ECONNRESET|ENOTFOUND|EAI_AGAIN|fetch failed|네트워크/i, '네트워크'],
  [/MODULE_NOT_FOUND|ENOENT|cannot find module|찾지 못했/i, '파일 없음'],
  [/(?<![\w])(SyntaxError|TypeError|ReferenceError|RangeError)(?![\w])/, (m) => `코드 오류(${m[1]})`],
  [/빠졌습니다|빠졌다|없습니다/, '빠진 설정'],
];
function 갈래(글) {
  const 본문 = String(글 || '');
  if (!본문.trim()) return '';
  for (const [틀, 이름] of 갈래표) { const m = 틀.exec(본문); if (m) return typeof 이름 === 'function' ? 이름(m) : 이름; }
  return '';
}

/** 예약큐 실행 기록의 실패 갈래: 「[실행 오류] …」 줄과 그 앞 단계 글에서 고른다 */
function 예약큐까닭(글) {
  const 줄 = String(글 || '').replace(/\r/g, '').split('\n');
  if (!줄.some((x) => x.startsWith('[실행 오류] '))) return '';
  return 갈래(줄.join('\n')) || '실행 오류';
}

/** 숨김실행 기록의 실패 갈래: stderr에서 먼저, 없으면 출력의 끝 스무 줄에서 고른다 */
function 기록까닭(글) {
  const 본문 = String(글 || '').replace(/\r/g, '');
  const [출력, 나머지 = ''] = 본문.split('\n--- stderr ---\n');
  const 오류 = 나머지.split(/\n--- 종료 [^\n]*---/)[0];
  return 갈래(오류) || 갈래(출력.split('\n').slice(-20).join('\n'));
}

function 숨김기록폴더(뿌리 = path.resolve(__dirname, '..')) {
  const r = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: 뿌리, encoding: 'utf8', windowsHide: true, timeout: 20_000 });
  return r.status === 0 ? path.join(String(r.stdout).trim(), 'synk-숨김실행') : null;
}

const 짧은때 = (iso) => {
  const d = new Date(Date.parse(iso) + 9 * 3_600_000);
  return `${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};

/** 글에 그 낱말이 앞뒤가 끊긴 채 들어 있나(synk-daily가 synk-daily-threads 안에서 맞지 않게 — 12-12 GPT GA16) */
function 낱말있나(글, 말) {
  const 틀 = 말.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\w-])${틀}(?![\\w-])`).test(글);
}

/**
 * 알림 줄들 — 연속 실패 예약과, 자격이 없어 건너뛰는 사이 보낼 것이 쌓이는 예약(원장드레인 no_credentials).
 * 실패들의 동작(실행 줄)은 이번에 읽은 작업들에서 키로 찾는다(이력에는 없다). 지금: 쌓임 줄을 최근 48시간 안에 돈 예약으로 좁힌다.
 */
function 문제글(실패들, { 기록폴더 = null, 읽기 = (f) => fs.readFileSync(f, 'utf8'), 작업들 = [], 지금 = new Date() } = {}) {
  const 동작들 = new Map(작업들.map((t) => [작업키(t), t.action || '']));
  const 동작 = (x) => x.동작 ?? 동작들.get(x.키 ?? x.이름) ?? '';
  // 여러 예약이 한 기록을 나눠 쓰면(클로드예약 실행기 하나에 예약 여럿) 그 기록이 이 예약의 회차를 적었을 때만(인자가 기록에 낱말로 있을 때) 까닭으로 쓴다
  const 나눔 = new Map();
  for (const t of [...작업들.map((x) => x.action), ...실패들.map(동작)]) {
    const 자리 = 기록자리(t, 기록폴더);
    if (자리) 나눔.set(자리.파일, new Set([...(나눔.get(자리.파일) || []), t]));
  }
  const 구별말 = (줄) => {
    const p = 스크립트들(줄)[0];
    const 뒤 = p ? String(줄).replace(/\\/g, '/').split(p).slice(1).join(p) : '';
    return 뒤.split(/[\s";]+/).filter((x) => x.length >= 4 && !x.startsWith('-'));
  };
  const 기록 = (줄) => {
    const 자리 = 기록자리(줄, 기록폴더);
    if (!자리) return { 글: '', 꼴: null, 이름: null };
    let 글;
    try { 글 = 읽기(자리.파일); } catch { return { 글: '', 꼴: null, 이름: null }; }
    if ((나눔.get(자리.파일) || new Set()).size > 1 && !구별말(줄).some((x) => 낱말있나(글, x))) return { 글: '', 꼴: null, 이름: null };
    return { 글, 꼴: 자리.꼴, 이름: path.basename(자리.파일) };
  };
  const 줄들 = 실패들.map((x) => {
    const r = 기록(동작(x));
    const 까닭 = r.꼴 === '예약큐' ? 예약큐까닭(r.글) : 기록까닭(r.글);
    const 덧 = [까닭, r.이름 ? `기록 ${r.이름}` : ''].filter(Boolean).join(', ');
    return `${x.이름}: ${x.보관넘침 ? `${x.연속}회 넘게` : `${x.연속}회`} 연속 실패(${결과글(x.결과)}, ${짧은때(x.처음)}부터)${덧 ? ` — ${덧}` : ''}`;
  });
  // 쌓임 줄은 켜져 있고 최근 48시간 안에 돈 예약만 본다 — 꺼 둔 예약의 옛 기록으로 매일 알리지 않는다(12-12 GPT GA14 · 카본 A3)
  const 바닥 = 지금.getTime() - 48 * 3_600_000;
  for (const t of 작업들) {
    if (t.state === 'Disabled' || !(Date.parse(t.lastRun) >= 바닥)) continue;
    const { 글 } = 기록(t.action);
    const m = /"reason"\s*:\s*"no_credentials"[^}]*"pending"\s*:\s*(\d+)/.exec(글);
    if (m && Number(m[1]) > 0) 줄들.push(`${작업키(t)}: 자격이 없어 건너뛰는 사이 보낼 조각 ${m[1]}개가 쌓였다`);
  }
  return 줄들;
}

/**
 * 돌 때마다 검은 창이 맨 앞에 뜨는 예약 — 콘솔 프로그램을 바로 건 것(11-15에 고친 일이 새로 만든 예약 여섯에서 12-22에 되풀이됐다).
 * 창 없는 실행기(synk-hidden-run.exe) · pythonw · wscript로 건 예약은 뜨지 않는다. 꺼 둔 예약은 보지 않는다.
 */
function 창뜨는예약(작업들) {
  return 작업들.filter((t) => {
    const 글 = String(t.action || '');
    const 실행 = (/^"?(.+?\.exe)(?=["\s]|$)/i.exec(글) || /^"?([^"\s]+)/.exec(글) || [])[1] || '';
    return t.state !== 'Disabled' && /^(?:powershell|pwsh|cmd|node|python|py)(?:\.exe)?$/i.test(path.win32.basename(실행));
  });
}

/**
 * 아침 점검이 부른다: 이력에 지금 결과를 더해(파일에는 쓰지 않는다) 알림 줄을 돌려준다(없으면 []).
 * 이력이나 예약 목록을 못 읽으면 그 사실도 한 줄로 알리고 남은 것으로 본다. 「SYNK 예약 결과 기록」이 없거나, 마지막 회차에 실패했거나,
 * PC가 세 시간 넘게 켜져 있었는데 이력이 세 시간 넘게 그대로면 알린다(그 예약이 멈추면 연속 실패가 쌓이지 않는다 — 12-12 GPT GA17).
 * 옵션: 지금 · 상태파일(이력 파일) · 조회(() => 작업들) · 기록폴더 · 가동초(PC가 켜진 뒤 초 — 꺼져 있던 밤 뒤 아침의 빈 이력을 멈춤으로 보지 않게)
 */
function 점검({ 지금 = new Date(), 상태파일 = null, 조회 = null, 기록폴더, 가동초 = os.uptime() } = {}) {
  const 파일 = 상태파일 || 이력파일();
  const 덧 = [];
  let 이력;
  let 이력못읽음 = false;
  try { 이력 = 이력읽기(파일); } catch (e) {
    이력 = 빈이력();
    이력못읽음 = true;
    덧.push(e.code === 'CORRUPT' ? 'SYNK 예약 결과 이력이 깨졌다 — 다음 기록 회차가 옮겨 두고 새로 쌓는다(지금 결과만 봤다)'
      : `SYNK 예약 결과 이력을 읽지 못했다(${e.code || e.message}) — 지금 결과만 봤다`);
  }
  const 깨짐 = 깨진이력들(파일, { 지금 });
  if (깨짐.length) 덧.push(`SYNK 예약 결과 이력이 깨져 ${깨짐.length}번 옮겨 두고 새로 쌓았다(마지막 ${짧은때(new Date(깨짐.at(-1)).toISOString())}) — 그 앞 연속 실패는 빠졌을 수 있다`);
  const 옛갱신 = Date.parse(이력.갱신);
  let 작업들 = [];
  try {
    작업들 = (조회 || 작업읽기)();
    이력 = 덧붙이기(이력, 작업들, 지금);
  } catch (e) { 덧.push(`SYNK 예약 목록을 읽지 못했다(${String(e.message || e).slice(0, 80)}) — 쌓인 이력만 봤다`); }
  const 창 = 창뜨는예약(작업들);
  if (창.length) 덧.push(`돌 때마다 검은 창이 뜨는 예약 ${창.length}개: ${창.map((t) => t.name).join(', ')} — tools/lib/숨김실행찾기.ps1로 창 없이 다시 건다`);
  const 기록예약 = 작업들.find((t) => t.name === 기록예약이름);
  if (작업들.length && !기록예약) 덧.push(`「${기록예약이름}」 예약이 없어 연달아 실패한 예약을 다 보지 못한다 — tools/예약결과설치.ps1 -Apply로 건다`);
  else if (기록예약 && 기록예약.state === 'Disabled') 덧.push(`「${기록예약이름}」 예약이 꺼져 있어 연속 실패가 쌓이지 않는다(카본 A2)`);
  else if (기록예약) {
    const 결과 = Number(기록예약.lastResult) >>> 0;
    const 멈춘시간 = (지금.getTime() - 옛갱신) / 3_600_000;
    if (실패인가(결과)) 덧.push(`「${기록예약이름}」이 마지막 회차에 실패했다(${결과글(결과)}) — 이력이 쌓이지 않는다`);
    else if (가동초 > 3 * 3600 && !Number.isFinite(옛갱신) && !이력못읽음) 덧.push(`「${기록예약이름}」이 이력을 아직 한 번도 적지 않았다 — 연속 실패가 쌓이지 않는다(카본 A2)`);
    else if (멈춘시간 > 3 && 가동초 > 3 * 3600) 덧.push(`「${기록예약이름}」이 ${Math.floor(멈춘시간)}시간 넘게 이력을 적지 않았다 — 연속 실패가 쌓이지 않는다`);
  }
  const 키들 = 작업들.length ? new Set(작업들.map(작업키)) : null;
  const 줄 = 문제글(연속실패(이력, { 지금, 키들 }), { 기록폴더: 기록폴더 === undefined ? 숨김기록폴더() : 기록폴더, 작업들, 지금 });
  return [...줄, ...덧];
}

/**
 * 예약이 부른다: 잠금을 먼저 잡고 그 안에서 예약을 읽고 이력에 덧붙여 쓴다 — 잠금 밖에서 읽은 「도는 중」이 다른 기록이 먼저 적은 실패를
 * 덮지 않게(12-12 GPT GA2). 잠금을 못 잡으면 LOCKED(종료 75), SYNK 예약을 하나도 못 읽으면 종료 1로 끝난다(GPT GA3).
 * 깨진 이력을 옮겨 두고 새로 쌓았으면 깨짐(옮긴 자리)을 돌려준다(종료 1 — GPT GA8).
 */
function 기록({ 지금 = new Date(), 상태파일 = null, 조회 = null } = {}) {
  const 파일 = 상태파일 || 이력파일();
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 잠금 = require('./lib/게시성과잠금.js').잡기(`${파일}.잠금`, { 누가: '예약결과' });
  if (!잠금) throw Object.assign(new Error('다른 기록이 이력을 쓰는 중이라 이번 회차를 적지 못했다'), { code: 'LOCKED' });
  try {
    const 작업들 = (조회 || 작업읽기)();
    if (!작업들.length) throw new Error('SYNK 예약을 하나도 읽지 못했다');
    const 옛 = 이력읽기(파일, { 깨짐옮김: true });
    이력쓰기(파일, 덧붙이기(옛, 작업들, 지금));
    return { 파일, 작업수: 작업들.length, ...(옛.깨짐 ? { 깨짐: 옛.깨짐 } : {}) };
  } finally { 잠금.풀기(); }
}

if (require.main === module) {
  const 명령 = process.argv[2];
  try {
    if (명령 === '기록') {
      const r = 기록();
      console.log(`예약 ${r.작업수}개의 결과를 적었다: ${r.파일}`);
      if (r.깨짐) { console.error(`이력이 깨져 ${r.깨짐}로 옮겨 두고 새로 쌓았다 — 그 앞 연속 실패는 빠졌을 수 있다`); process.exitCode = 1; }
    } else if (명령 === '점검') {
      const 줄 = 점검();
      console.log(줄.length ? 줄.join('\n') : '연달아 실패한 SYNK 예약이 없다');
    } else {
      console.error('쓰는 법: node tools/예약결과.js 기록 | 점검');
      process.exitCode = 2;
    }
  } catch (e) {
    console.error(`예약 결과를 적지 못했다 — ${e.message}`);
    process.exitCode = e.code === 'LOCKED' ? 75 : 1;
  }
}

module.exports = { 실패인가, 결과글, 이력파일, 작업읽기, 작업키, 이력읽기, 깨진이력들, 덧붙이기, 연속실패, 스크립트들, 숨김기록이름, 기록자리, 갈래, 기록까닭, 예약큐까닭, 문제글, 창뜨는예약, 점검, 기록, 기록예약이름 };
