#!/usr/bin/env node
'use strict';
/* 판본 할 일(2026-11-13 유호님 「작게 지금 넘기기」 — LAB 하루 두 편 · 39계정의 나라 판본 제작을 매일 예약 작업 `synk-daily-lab-versions`로).
 * 돌림표의 미리 보기에서 「판본이 없어 비는 이야기 칸」을 찾아, 그 칸을 채울 (원본 편, 판본 키)를 가장 이른 빈 칸부터 줄 세운다.
 * 읽기만 한다 — 준비.json · 원장 · 판을 쓰지 않는다. 절차는 docs/마케팅/기획장부/제작절차.md 「LAB 하루 두 편」 3.
 *
 *   node tools/판본할일.js [--일수 5] [--상한 6] [--json]
 *       돌림표(`node tools/돌림표.js --일수 N --json`)를 불러 셈한다.
 *   시험용: --표 <돌림표 --json 결과 파일>(돌림표를 부르지 않는다) · --원장 <sns-계정.json> · --폴더 <편 폴더들이 있는 곳, 기본 docs/마케팅> · --지금 <ISO>
 *
 * 줄 세우는 법:
 *   ① 계정마다 빈 이야기 칸을 이른 차례로 보며 까닭을 가른다 — 「판본」(그 계정 판본 키의 판본이 아직 못 듦) · 「첫판」(첫 판 확인 전 — 14시 회차가
 *      공개를 확인하면 열린다) · 「원본」(그 계정이 이야기 원본을 다 받음 — 판본으로는 못 푼다, 새 원본이 있어야 한다). 까닭은 돌림표 칸의 whyCode
 *      (tools/lib/돌림.js WHY_CODES)로 가르고, 코드가 없는 옛 출력만 까닭 글로 가른다(11-15 Fable 5.2 판본 회차 검수 지적 6).
 *      가장 이른 칸이 씨앗 대기 · 연재 · 같은 언어 묶음 · 겹침이어도 그 계정을 버리지 않고 뒤 칸을 본다 — 「판본」 · 「첫판」 칸이 있으면 그 칸으로
 *      줄에 넣고, 없으면 「기다림」으로 보고에 보인다(지적 5: 가장 이른 칸만 보면 뒤 칸이 판본이 없어 비어도 말없이 빠졌다). 그런 칸만 있어도
 *      안 받은 이야기 원본 가운데 그 키 판본이 못 든 것이 있으면 「판본」 줄로 넣는다 — 돌림은 들 수 있는 원본이 하나라도 있으면 「판본」 까닭을
 *      내지 않기 때문이다(11-15 Opus 5.5 대체 검수 P2-1).
 *   ② 「판본」 계정을 빈 칸이 이른 차례로, 그 뒤에 「첫판」 계정을 이른 차례로 둔다(첫 판 확인 전 계정은 확인 뒤에야 받으니 뒤).
 *   ③ 계정의 후보 = 돌림에 오른 이야기 원본(형식 이야기 · 쓸날이 날짜 · 멈춤 · 예비 아님) 가운데 그 키 판본이 아직 못 드는 것. 그 줄의 계정이
 *      모두 이미 받은 원본(돌림표 received)은 뺀다 — 받은 원본의 판본이 뒤에 낡아도 그 계정의 빈 칸은 못 채운다(지적 4, 돌림.js의 unseen 거름과 같다).
 *      이미 구워 검수만 남은 판본(「뜻 검수 전」 …)을 글부터 써야 하는 판본(「판본 없음」)보다 앞에 둔다 — 덜 들고 칸을 먼저 채운다.
 *      판본은 들었는데 그 줄 계정의 플랫폼 원고가 없는 것(돌림표 versions의 platforms — 12-03 NP · UZ 유튜브)도 못 드는 판본이다 —
 *      「원고가 없는 플랫폼: …」 상태로 「확인부터」에 선다.
 *   ④ 같은 키를 기다리는 계정은 한 줄로 묶고(가장 앞선 계정의 갈래 · 빈 칸), 한 키가 상한을 다 쓰지 않게 키 차례로 하나씩 돌아가며 고른다.
 *   ⑤ 새 원본이 필요한 계정(11-23): 안 받은 이야기 원본 가운데 그 키 판본이 「고칠 것」에서 멈추지 않은 것이 세 편 아래인 나라 계정 —
 *      「돌 원본이 없는 계정」과 함께 밤 판본 회차가 새 원본을 옮기는 신호다(제작 절차 「새 원본 올리기」).
 *   ⑥ 인사 카드(12-03): 줄의 키가 인사 나라(tools/인사카드자동.js GREETING_KEYS — AU · CA · NZ · US · MX · PY · VN · NP · UZ · BR, 뒤 넷은 12-03 확장)이고 그 편이 인사 기능이 있는 편인데
 *      remotion/public/greet/<키>.jpg · .wav · pop.wav 가운데 하나라도 없으면 「인사카드없음: true」 · 「빠진인사파일」을 달고, 「다음」 앞에
 *      인사카드자동.js 제작 명령(pop.wav만 빠졌으면 정본 pop.wav 복사 안내)을 붙인다(인사 칸을 채운 판본이 그림 · 소리 없이 렌더되지 않게 — 상한 안의 줄만 본다).
 * 씨앗 계정(rotationSeed)의 빈 칸은 줄 편(영어 · 몽골 · 두 채널)이 채우는 칸이라 세지 않는다.
 * 종료 코드: 0 = 셈함(할 일이 없어도 0) · 2 = 사용법 · 실행 오류.  시험: node --test tests/판본할일.test.js
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));

const { WHY_CODES } = require('./lib/돌림.js');
const 인사카드 = require('./인사카드자동.js');
const 코드갈래 = { [WHY_CODES.VERSION]: '판본', [WHY_CODES.TRIAL]: '첫판', [WHY_CODES.EXHAUSTED]: '원본' };

/** 빈 칸의 갈래 — 칸(whyCode가 있으면 그것)이나 까닭 글을 받는다 */
function 갈래(칸) {
  if (칸 && typeof 칸 === 'object') {
    if (칸.whyCode) return 코드갈래[칸.whyCode] || '그밖';
    return 갈래(칸.why);
  }
  // 코드가 없는 옛 돌림표 출력만 — 글 낱말로 가른다
  const w = String(칸 || '');
  if (w.includes('판본이 아직 못 듦')) return '판본';
  if (w.includes('첫 판 확인 전')) return '첫판';
  if (w.includes('원본을 다 올림')) return '원본';
  return '그밖';
}

/** 판본이 그 플랫폼 계정에 드는지 — 든 판본(ready)이고, 원고가 있는 플랫폼 목록(platforms — 돌림표 --json)을 알면 그 플랫폼이 거기 있어야 한다.
 *  12-03: 페이스북 · 인스타 원고만 있는 NP · UZ 판본이 「든다」로만 보여, 새로 연 lab-np-youtube · lab-uz-youtube가 못 받는 편을 할 일에서 놓쳤다.
 *  platforms를 모르는 옛 출력 · 플랫폼을 모르는 계정은 ready만 본다(tools/lib/돌림.js versionReadyFor와 같은 셈). */
function 판본준비됨(v, platform) {
  return Boolean(v && v.ready && (!Array.isArray(v.platforms) || !platform || v.platforms.includes(platform)));
}

/** 한국 시각 「MM-DD HH:mm」 — 보고에 적는 꼴 */
function 한국시각(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '?';
  const d = new Date(ms + 9 * 3600 * 1000);
  const two = (n) => String(n).padStart(2, '0');
  return `${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
}

/** 편 폴더들의 준비.json에서 「돌림」 머리(형식 · 쓸날 · 멈춤 · 예비)만 읽는다. 못 읽은 편은 빠진다 */
function 원본읽기(root, pieces) {
  const out = new Map();
  for (const piece of pieces) {
    try {
      const r = readJson(path.join(root, piece, '게시', '준비.json')).돌림;
      if (r) out.set(piece, { 형식: r.형식, 쓸날: r.쓸날, 멈춤: Boolean(r.멈춤), 예비: Boolean(r.예비) });
    } catch { /* 못 읽은 편은 후보에서 빠진다 — 돌림표가 그 편을 어떻게 셌는지는 돌림표 출력이 보인다 */ }
  }
  return out;
}

/** ⑥ 인사 카드 — 인사 나라 키이고 인사 기능이 있는 편인데 렌더에 드는 파일(그림 · 목소리 · pop.wav)이 하나라도 없으면 표시하고 「다음」 앞에
 *  할 일을 붙인다 — 그림 · 목소리가 없으면 인사카드자동.js 제작 명령, pop.wav만 없으면 정본 복사(다시 굽지 않는다 — 12-03 교차 검수 GB9) */
function 인사카드붙이기(항목, 폴더, 인사점검) {
  if (!인사카드.GREETING_KEYS.includes(항목.키)) return 항목;
  const dir = path.join(폴더, 항목.편);
  if (!인사카드.supportsGreeting(dir)) return 항목;
  const g = 인사점검(dir, 항목.키);
  if (g.runtimeReady) return 항목;
  const 빠진 = Array.isArray(g.missingFiles) ? g.missingFiles : [];
  const 소리만 = 빠진.length > 0 && 빠진.every((f) => f === 'pop.wav');
  const 할것 = 소리만 ? `${인사카드.pop복사안내(dir)}(그림 · 목소리는 있다 — 다시 굽지 않는다)` : 인사카드.제작명령(dir, 항목.키);
  return { ...항목, 인사카드없음: true, 빠진인사파일: 빠진, 다음: `인사 카드 없음 → ${할것} 뒤 ${항목.다음}` };
}

/**
 * @param {{ 표: object, 원장: object, 원본들: Map<string, object>, 상한?: number, 폴더?: string, 인사점검?: Function }} 입력
 *   폴더 = 편 폴더들이 있는 곳(기본 docs/마케팅 — 인사 카드 점검에 쓴다) · 인사점검 = 시험용(기본 tools/인사카드자동.js inspectGreeting)
 * @returns {{ 줄: object[], 남은: number, 원본없음: object[], 첫판전: string[], 키없음: string[], 기다림: object[] }}
 */
function 할일({ 표, 원장, 원본들, 상한 = 6, 폴더 = path.join(REPO, 'docs', '마케팅'), 인사점검 = 인사카드.inspectGreeting }) {
  const accounts = (원장 && 원장.accounts) || {};
  const versions = (표 && 표.versions) || {};
  const story = Object.keys(versions)
    .filter((p) => { const o = 원본들.get(p); return o && o.형식 === '이야기' && !o.멈춤 && !o.예비 && DAY.test(String(o.쓸날 || '')); })
    .sort((a, b) => String(원본들.get(a).쓸날).localeCompare(String(원본들.get(b).쓸날)) || a.localeCompare(b));

  const received = (표 && 표.received) || {};
  // ① 계정마다 빈 이야기 칸을 이른 차례로
  const 빈칸들 = new Map();
  for (const c of (표 && 표.cells) || []) {
    if (c.format !== '이야기' || c.taken || c.original) continue;
    if (!빈칸들.has(c.account)) 빈칸들.set(c.account, []);
    빈칸들.get(c.account).push(c);
  }

  const waiting = [];
  const 원본없음 = [];
  const 키없음 = [];
  const 기다림 = [];
  for (const [account, cells] of 빈칸들) {
    const row = accounts[account] || {};
    if (row.rotationSeed) continue; // 씨앗 칸은 줄 편이 채운다
    cells.sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
    const key = String(row.rotationVersion || row.countryCode || '').toUpperCase();
    let cell = cells.find((c) => ['판본', '첫판'].includes(갈래(c)));
    let 이갈래 = cell ? 갈래(cell) : null;
    // 돌림은 들 수 있는 안 받은 원본이 하나라도 있으면 「판본」 까닭을 내지 않는다 — 그 원본이 씨앗 대기 · 겹침 · 모자람으로 막혀 칸이 비어도,
    // 판본이 못 든 다른 안 받은 원본이 있으면 그 판본을 만들어 칸을 채울 수 있다(11-15 Opus 5.5 대체 검수 P2-1). 받은 원본(received)을 아는
    // 출력에서만 이렇게 본다(옛 출력은 받은 원본을 몰라 모든 원본이 안 받은 것으로 보인다).
    if (!cell && key && 표 && 표.received && !cells.some((c) => 갈래(c) === '원본')) {
      const 못든 = story.some((p) => !(received[account] || []).includes(p) && !판본준비됨(versions[p][key], row.platform));
      if (못든) { cell = cells[0]; 이갈래 = '판본'; }
    }
    if (!cell) {
      const 다 = cells.find((c) => 갈래(c) === '원본');
      if (다) 원본없음.push({ 계정: account, 빈칸: 다.time, 한국: 한국시각(다.time) });
      else 기다림.push({ 계정: account, 빈칸: cells[0].time, 한국: 한국시각(cells[0].time), 까닭: cells[0].why || cells[0].whyCode || '?' });
      continue;
    }
    if (!key) { 키없음.push(account); continue; }
    waiting.push({ 계정: account, 키: key, 갈래: 이갈래, 빈칸: cell.time, 언어: row.language || null });
  }
  // ② 「판본」 계정 먼저, 그 안에서는 빈 칸이 이른 차례
  waiting.sort((a, b) => (a.갈래 === b.갈래 ? 0 : a.갈래 === '판본' ? -1 : 1) || Date.parse(a.빈칸) - Date.parse(b.빈칸) || a.계정.localeCompare(b.계정));
  원본없음.sort((a, b) => Date.parse(a.빈칸) - Date.parse(b.빈칸) || a.계정.localeCompare(b.계정));
  기다림.sort((a, b) => Date.parse(a.빈칸) - Date.parse(b.빈칸) || a.계정.localeCompare(b.계정));

  // 같은 키를 기다리는 계정은 한 줄로 묶는다(가장 앞선 계정의 갈래 · 빈 칸) — 한 키가 한 바퀴에 두 번 고르지 않는다
  const lanes = [];
  for (const w of waiting) {
    const lane = lanes.find((l) => l.키 === w.키);
    if (lane) lane.계정들.push(w.계정);
    else lanes.push({ 키: w.키, 계정들: [w.계정], 갈래: w.갈래, 빈칸: w.빈칸, 언어: w.언어 });
  }
  // ③ 그 키 판본이 아직 못 드는 이야기 원본 가운데 그 줄 계정이 모두 받은 것은 빼고 — 검수만 남은 것을 앞에.
  //    「못 드는」은 계정마다 — 판본은 들었어도 그 계정 플랫폼의 원고가 없으면 못 든다(12-03 NP · UZ 유튜브). 그런 판본은 「원고가 없는 플랫폼」으로
  //    보이고 있는 판본이라 「확인부터」에 선다(node tools/판본글잇기.js 확인이 같은 말로 빠진 원고를 보인다).
  for (const lane of lanes) {
    const 기다리는 = (p) => lane.계정들.filter((a) => !(received[a] || []).includes(p) && !판본준비됨(versions[p][lane.키], (accounts[a] || {}).platform));
    lane.후보 = story
      .filter((p) => 기다리는(p).length)
      .map((p) => {
        const v = versions[p][lane.키];
        if (v && v.ready) {
          const 빠진플랫폼 = [...new Set(기다리는(p).map((a) => (accounts[a] || {}).platform).filter(Boolean))].sort();
          return { 편: p, 상태: `원고가 없는 플랫폼: ${빠진플랫폼.join(' · ')}`, 있는판본: true };
        }
        return { 편: p, 상태: v ? (v.why || '검수 전') : '판본 없음', 있는판본: Boolean(v) };
      })
      .sort((a, b) => Number(b.있는판본) - Number(a.있는판본));
  }

  // ④ 키 차례로 하나씩 돌아가며
  const order = [];
  const deepest = lanes.reduce((n, l) => Math.max(n, l.후보.length), 0);
  for (let round = 0; round < deepest; round += 1) {
    for (const lane of lanes) {
      const c = lane.후보[round];
      if (!c) continue;
      order.push({
        편: c.편, 키: lane.키, 언어: lane.언어, 계정들: lane.계정들.slice(), 갈래: lane.갈래, 빈칸: lane.빈칸, 한국: 한국시각(lane.빈칸), 상태: c.상태,
        다음: c.있는판본 ? '확인부터 — node tools/판본글잇기.js 확인 <편 폴더> <키>가 보이는 빠진 걸음' : '글부터 — 채우기 → 뽑기 → 글자검사 전 → 현지어대조 → 판본렌더 → 돌림 → 글자검사 판본 → 뜻검사',
      });
    }
  }
  const cap = Math.max(0, Number(상한) || 0);
  return {
    줄: order.slice(0, cap).map((r) => 인사카드붙이기(r, 폴더, 인사점검)),
    남은: Math.max(0, order.length - cap),
    원본없음,
    재고모자람: 재고셈({ 표, 원장, story }),
    첫판전: waiting.filter((w) => w.갈래 === '첫판').map((w) => w.계정),
    키없음,
    기다림,
  };
}

// 새 원본이 필요한 계정(11-23 — 「돌 원본이 없는 계정」만 보면 늦다): 나라 계정마다 안 받은 이야기 원본 가운데 그 키 판본이 「고칠 것」에서
// 멈추지 않은 것(통과 · 검수 전 · 판본 없음)을 재고로 센다. 재고가 사흘 치(하루 한 편 — 3편) 아래면 밤 판본 회차가 새 원본을 옮길 차례다.
// 11-23에 계정 대부분이 원본 12편 가운데 7~9편을 받았고, 남은 다섯 편 가운데 수고하세요 · 와요한낱말이 열 곳 넘게 「고칠 것」에서 멈췄는데
// 계정마다 「안 받은 원본」이 남아 있어 「돌 원본이 없는 계정」은 대만 하나였다 — 새 원본이 들어오지 않았다.
const 재고문턱 = 3;
function 재고셈({ 표, 원장, story }) {
  const accounts = (원장 && 원장.accounts) || {};
  const versions = (표 && 표.versions) || {};
  const received = (표 && 표.received) || null;
  if (!received) return [];
  const out = [];
  for (const [account, got] of Object.entries(received)) {
    const row = accounts[account] || {};
    if (row.rotationSeed || row.dailyBlocked) continue;
    const key = String(row.rotationVersion || row.countryCode || '').toUpperCase();
    if (!key) continue;
    const unseen = story.filter((p) => !(got || []).includes(p));
    const 멈춤 = unseen.filter((p) => /고칠 것/.test(String(versions[p]?.[key]?.why || '')));
    const 재고 = unseen.length - 멈춤.length;
    if (재고 < 재고문턱) out.push({ 계정: account, 키: key, 재고, 멈춤 });
  }
  return out.sort((a, b) => a.재고 - b.재고 || a.계정.localeCompare(b.계정));
}

function 돌림표부르기({ 일수, 폴더, 지금 }) {
  const args = [path.join(__dirname, '돌림표.js'), '--일수', String(일수), '--json'];
  if (폴더) args.push('--폴더', 폴더);
  if (지금) args.push('--지금', 지금);
  const r = spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`돌림표가 종료 ${r.status}로 끝났다 — ${String(r.stderr || r.stdout || '').trim().split('\n').slice(-3).join(' / ')}`);
  const lines = String(r.stdout).split(/\r?\n/);
  const at = lines.findIndex((l) => l === '{');
  if (at < 0) throw new Error('돌림표 --json 출력에서 JSON을 못 찾았다');
  return JSON.parse(lines.slice(at).join('\n'));
}

function main(argv) {
  const value = (name) => { const i = argv.indexOf(name); return i > -1 ? argv[i + 1] : null; };
  const 일수 = Number(value('--일수') || 5);
  const 상한 = Number(value('--상한') || 6);
  if (!Number.isInteger(일수) || 일수 < 1 || !Number.isInteger(상한) || 상한 < 1) {
    console.error('쓰는 법: node tools/판본할일.js [--일수 5] [--상한 6] [--json]');
    return 2;
  }
  const root = value('--폴더') ? path.resolve(value('--폴더')) : path.join(REPO, 'docs', '마케팅');
  let 표;
  let 원장;
  try {
    표 = value('--표') ? readJson(value('--표')) : 돌림표부르기({ 일수, 폴더: value('--폴더'), 지금: value('--지금') });
    원장 = readJson(value('--원장') || path.join(REPO, 'docs', '마케팅', 'sns-계정.json'));
  } catch (e) {
    console.error(`판본 할 일을 셈하지 못했다 — ${e.message}`);
    return 2;
  }
  const out = 할일({ 표, 원장, 원본들: 원본읽기(root, Object.keys(표.versions || {})), 상한, 폴더: root });
  if (argv.includes('--json')) { console.log(JSON.stringify({ from: 표.from, days: 표.days, 상한, ...out }, null, 2)); return 0; }

  console.log(`LAB 판본 할 일 · ${표.from || '?'}부터 ${표.days || 일수}일 · 상한 ${상한}`);
  if (!out.줄.length) console.log('만들 판본 없음 — 판본이 없어 비는 이야기 칸이 없다');
  out.줄.forEach((r, i) => {
    console.log(`${i + 1}. ${r.편}  ${r.키}${r.언어 ? `(${r.언어})` : ''}  ${r.계정들.join(' · ')}  빈 칸 ${r.한국}(한국)${r.갈래 === '첫판' ? ' · 첫 판 확인 뒤' : ''}  ${r.상태}${r.인사카드없음 ? `  [인사카드없음] 빠진 ${r.빠진인사파일.join(' · ')}` : ''}\n   → ${r.다음}`);
  });
  const 인사없음 = out.줄.filter((r) => r.인사카드없음).length;
  if (인사없음) console.log(`[인사카드없음] ${인사없음}줄 — 인사 그림 · 목소리 · pop.wav가 빠진 판본이다. 판본 글보다 먼저 줄마다 → 안내대로 채운다(그림 · 목소리는 node tools/인사카드자동.js — --실행 없이 치면 미리보기, pop.wav만 빠졌으면 정본 복사)`);
  if (out.남은) console.log(`상한 밖에 남은 줄 ${out.남은}`);
  if (out.첫판전.length) console.log(`첫 판 확인 전 계정 ${out.첫판전.length}(14시 회차가 공개를 확인하면 열린다): ${out.첫판전.join(' · ')}`);
  if (out.원본없음.length) console.log(`돌 원본이 없는 계정 ${out.원본없음.length}(판본으로는 못 푼다 — 판본 틀이 든 새 원본이 있어야 한다): ${out.원본없음.map((r) => `${r.계정} ${r.한국}`).join(' · ')}`);
  if (out.재고모자람.length) console.log(`새 원본이 필요한 계정 ${out.재고모자람.length}(쓸 수 있는 안 받은 이야기 원본이 ${재고문턱}편 아래 — 「고칠 것」에서 멈춘 판본은 세지 않는다. 밤 회차가 새 원본을 옮길 차례): ${out.재고모자람.map((r) => `${r.계정} ${r.재고}편${r.멈춤.length ? `(멈춤 ${r.멈춤.map((p) => p.replace(/^LAB_|_mn_\d+$|_\d{8}$/g, '')).join(' · ')})` : ''}`).join(' · ')}`);
  if (out.기다림.length) console.log(`판본과 상관없이 기다리는 계정 ${out.기다림.length}(안 받은 원본의 그 키 판본은 다 있는데 씨앗 대기 · 연재 · 같은 언어 묶음 · 겹침 · 원본 모자람 · 쓸날 전 · 원본 없음으로 빈다 — 판본을 만들어도 칸이 안 찬다): ${out.기다림.map((r) => `${r.계정} ${r.한국} ${r.까닭}`).join(' · ')}`);
  if (out.키없음.length) console.log(`판본 키가 없는 계정 ${out.키없음.length}(원장 rotationVersion · countryCode): ${out.키없음.join(' · ')}`);
  return 0;
}

module.exports = { 할일, 갈래, 한국시각, 원본읽기 };
if (require.main === module) process.exit(main(process.argv.slice(2)));
