#!/usr/bin/env node
'use strict';
/**
 * 예외적기 — 관문이 띄운 줄에 「일부러 둔 자리」 까닭을 한 명령으로 적는다(2026-12-04, 매일 SNS 검수 경량화 ③).
 * 읽기는 tools/lib/예외판단.js 하나가 맡는다. 이 도구는 적는 쪽이다.
 *
 *   node tools/예외적기.js <편 폴더> --목록 [--json] [--검사 <검사.json>]
 *     마지막 올리기 전 검사(.tmp/올리기전검사/<편>/검사.json)에서 까닭을 적을 수 있는 줄마다 <분야>:<열쇠>, 지금 상태(적힘 · 없음 —
 *     지금 준비.json 기준이라 적은 바로 뒤에도 「적힘」으로 보인다), 적힐 준비.json 칸을 보인다.
 *     분야: 최종본 · 화면글 · 음악꺼짐 · 바탕소리 · 오디오청취 · 목소리속도 · 한구성.
 *   node tools/예외적기.js <편 폴더> --항목 <분야[:열쇠]> --까닭 "<까닭>" [--통합] [--영상묶음] [--판 <지문>]
 *     기본은 지금까지의 정본 칸(「최종본판단」 {"같은판@5.5": "…"} · 「음악꺼짐판단」: "…" · 「한구성판단」 {까닭, 구간})에 컷 · 항목별로 적는다.
 *     --통합이면 「판단」.<분야>에 적고, --영상묶음을 같이 주면 지금 영상 지문을 {까닭, 판}으로 묶어 다시 렌더하면 저절로 만료되게 한다.
 *     --판은 --영상묶음과만 쓴다(빈 지문은 거절). --통합으로 쓸 값이 이미 있는 정본 칸에 가려지면 거절한다(정본 칸이 늘 먼저 읽힌다).
 *     까닭은 빈칸을 뺀 다섯 글자 이상, 같은 글자 되풀이 · 까닭 전체가 와일드카드(* · all · 전체)인 것은 거절한다(끝 코드 2).
 *     열쇠에는 * 가 하나라도 들면(컷* 등) 거절한다 — 컷별 칸을 한꺼번에 덮지 않는다.
 *     준비.json은 「준비.json.lock」 잠금 안에서 읽고 → 고치고 → 임시 파일에 쓴 뒤 바꿔 넣는다(동시에 써도 유실 없음 · 쓰다 멈춰도 깨지지 않음).
 *     줄끝(CRLF)과 UTF-8 BOM은 원래 파일을 따른다.
 * 끝 코드: 0 성공 · 2 사용법 오류 · 거절.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const 예외 = require('./lib/예외판단.js');
const { FIX, LOOK } = require('./lib/게시글규칙.js');

const 표분야 = new Set(['최종본', '화면글']);
const 와일드열쇠 = /^(?:\*|all|전체)$|\*/i;
const 와일드까닭 = /^(?:\*|all|전체)$/i;
const 제것 = (o, k) => Boolean(o) && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);

function 인자(argv) {
  const o = { dir: null, 목록: false, json: false, 항목: null, 까닭: null, 통합: false, 영상묶음: false, 판: null, 검사: null };
  // 값을 받는 옵션 — 바로 뒤가 없거나 다른 옵션(--…)이면 거절한다(「--까닭 --영상묶음」이 --영상묶음을 까닭으로 먹지 않게)
  const 값 = (i, 이름) => {
    const v = argv[i];
    if (v === undefined || String(v).startsWith('--')) throw new Error(`${이름} 뒤에 값이 없다`);
    return v;
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--목록') o.목록 = true;
    else if (a === '--json') o.json = true;
    else if (a === '--통합') o.통합 = true;
    else if (a === '--영상묶음') o.영상묶음 = true;
    else if (a === '--항목') o.항목 = 값(++i, a);
    else if (a === '--까닭') o.까닭 = 값(++i, a);
    else if (a === '--판') o.판 = 값(++i, a);
    else if (a === '--검사') o.검사 = 값(++i, a);
    else if (a.startsWith('--')) throw new Error(`모르는 인자: ${a}`);
    else if (!o.dir) o.dir = a;
    else throw new Error(`편 폴더는 하나만: ${a}`);
  }
  if (!o.dir || (!o.목록 && !o.항목)) throw new Error('사용: node tools/예외적기.js <편 폴더> --목록 [--json] | --항목 <분야[:열쇠]> --까닭 "<까닭>" [--통합] [--영상묶음 [--판 <지문>]]');
  if (o.판 !== null) {
    if (!String(o.판).trim()) throw new Error('--판 지문이 비었다 — 지문을 주거나 --판 없이 --영상묶음만 준다(지금 영상 지문을 잰다)');
    if (!o.영상묶음) throw new Error('--판은 --영상묶음과 함께 쓴다(--통합 --영상묶음 --판 <지문>)');
    o.판 = String(o.판).trim();
  }
  return o;
}

// 까닭 검사 → 거절 까닭(괜찮으면 ''). 까닭 전체가 와일드카드일 때만 거절한다 — 「3*3 격자라 일부러 같은 구도」 같은 * 는 받는다
function 까닭거절(까닭) {
  const 원 = String(까닭 ?? '').trim();
  if (와일드까닭.test(원)) return '와일드카드(* · all · 전체)는 까닭으로 받지 않는다';
  const 맨 = 원.replace(/\s+/g, '');
  if ([...맨].length < 5) return '까닭은 빈칸을 뺀 다섯 글자 이상 쓴다 — 왜 일부러 그렇게 뒀는지 한 줄';
  if (new Set([...맨]).size < 3) return '같은 글자를 되풀이한 까닭은 받지 않는다';
  if (([...맨].filter((c) => /[\p{L}\p{N}]/u.test(c))).length < 3) return '글자 없는 까닭은 받지 않는다';
  return '';
}

// 「분야[:열쇠]」 → { 분야, 열쇠 } 또는 던짐
function 항목풀기(항목) {
  const m = /^([^:]+)(?::(.+))?$/.exec(String(항목 || '').trim());
  if (!m) throw new Error(`항목 꼴: <분야[:열쇠]> — ${항목}`);
  const 분야 = m[1].trim().replace(/판단$/, '');
  const 열쇠 = (m[2] || '').trim();
  if (!Object.prototype.hasOwnProperty.call(예외.분야표, 분야)) throw new Error(`분야는 ${Object.keys(예외.분야표).join(' · ')} 가운데 하나다: ${m[1]}`);
  const 칸 = 예외.분야표[분야];
  if (열쇠 && 와일드열쇠.test(열쇠)) throw new Error(`와일드카드 열쇠(${열쇠})로 컷별 칸을 한꺼번에 덮지 않는다 — 줄마다 열쇠를 적는다(--목록)`);
  if (칸.꼴 === '표' && !열쇠) throw new Error(`${분야}은 열쇠가 있어야 한다(예: ${분야 === '최종본' ? '최종본:같은판@5.5' : '화면글:머묾@9.5'}) — --목록으로 본다`);
  if (칸.꼴 === '글' && 열쇠) throw new Error(`${분야}은 편 하나에 까닭 하나다 — 열쇠 없이 --항목 ${분야}`);
  let 구간 = null;
  if (칸.꼴 === '구간') {
    const r = /^(\d+(?:\.\d+)?)~(\d+(?:\.\d+)?)$/.exec(열쇠);
    if (!r || !(Number(r[1]) < Number(r[2]))) throw new Error('한구성은 구간 열쇠가 있어야 한다(예: 한구성:56~61) — --목록으로 본다');
    구간 = [Number(r[1]), Number(r[2])];
  }
  return { 분야, 열쇠, 구간, 칸 };
}

// 검사 줄 하나 → 적을 수 있는 항목들 [{ 분야, 열쇠 }]
const 힌트 = /「(최종본|화면글|음악꺼짐|바탕소리|오디오청취|목소리속도|한구성)판단」\s*(\{[^}]*\})?/g;
const 수 = '(\\d+(?:\\.\\d+)?)';
function 줄항목(f) {
  const msg = String((f && f.message) || '');
  const code = String((f && f.code) || '');
  const out = [];
  for (const m of msg.matchAll(힌트)) {
    const 분야 = m[1];
    if (분야 === '한구성') {
      // {"까닭": …, "구간": [[56, 61]]} — 열쇠 이름(까닭 · 구간)이 아니라 구간 숫자 쌍을 뽑고, 없으면 글 앞 「56~61초 한 구성」
      let 찾음 = false;
      for (const r of String(m[2] || '').matchAll(new RegExp(`\\[\\s*${수}\\s*,\\s*${수}\\s*\\]`, 'g'))) {
        if (Number(r[1]) < Number(r[2])) { out.push({ 분야, 열쇠: `${r[1]}~${r[2]}` }); 찾음 = true; }
      }
      const 앞 = new RegExp(`^${수}~${수}초 한 구성`).exec(msg);
      if (!찾음 && 앞) out.push({ 분야, 열쇠: `${앞[1]}~${앞[2]}` });
      continue;
    }
    const 열쇠들 = m[2] ? [...m[2].matchAll(/"([^"]+)"\s*:/g)].map((x) => x[1]) : [];
    if (열쇠들.length) 열쇠들.forEach((k) => out.push({ 분야, 열쇠: k }));
    else if (!표분야.has(분야)) out.push({ 분야, 열쇠: '' });
  }
  if (!out.length) {
    let x = null;
    const fc = /^final-cut-(.+)$/.exec(code);
    const st = /^screen-text-(.+)$/.exec(code);
    const 한 = new RegExp(`^${수}~${수}초 한 구성`).exec(msg);
    if (fc && !/^(?:failed|unmeasured)$/.test(fc[1])) x = { 분야: '최종본', 열쇠: fc[1] };
    else if (st && !/^(?:failed|unmeasured|cache)$/.test(st[1])) x = { 분야: '화면글', 열쇠: st[1] };
    else if (code === 'music-layer-drop') x = { 분야: '음악꺼짐', 열쇠: '' };
    else if (code === 'bed-noise') x = { 분야: '바탕소리', 열쇠: '' };
    else if (code === 'audio-audit') x = { 분야: '오디오청취', 열쇠: '' };
    else if (code === 'voice-slowdown') x = { 분야: '목소리속도', 열쇠: '' };
    else if (한 && (code === 'one-composition' || /한구성판단/.test(msg))) x = { 분야: '한구성', 열쇠: `${한[1]}~${한[2]}` };
    if (x) out.push(x);
  }
  const seen = new Set();
  return out.filter((x) => { const k = `${x.분야}:${x.열쇠}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

const 글 = (v) => (typeof v === 'string' && v.trim() ? v.trim() : '');

// 지금 준비.json(통합 칸을 펼친 값)에 이 항목의 까닭이 있나
function 적혔나(펼친, { 분야, 열쇠 }) {
  const 칸 = 예외.분야표[분야];
  const v = 펼친 && typeof 펼친 === 'object' ? 펼친[칸.키] : undefined;
  if (칸.꼴 === '글') return Boolean(글(v));
  if (칸.꼴 === '표') return Boolean(v) && typeof v === 'object' && !Array.isArray(v) && 제것(v, 열쇠) && Boolean(글(v[열쇠]));
  // 구간 — 까닭이 있고 열쇠 구간이 적힌 구간 안(앞뒤 0.25초 여유)
  const r = /^(\d+(?:\.\d+)?)~(\d+(?:\.\d+)?)$/.exec(열쇠);
  if (!r || !v || typeof v !== 'object' || !글(v.까닭) || !Array.isArray(v.구간)) return false;
  const [a, b] = [Number(r[1]), Number(r[2])];
  return v.구간.some((z) => Array.isArray(z) && Number(z[0]) - 0.25 <= a && b <= Number(z[1]) + 0.25);
}

// 검사 기록의 줄 → 목록. 상태(적힘 · 없음)는 과거 검사 글이 아니라 지금 준비.json으로 센다
function 목록만들기(검사, prep = {}, 지문 = undefined) {
  const 펼친 = 예외.펼침(prep && typeof prep === 'object' ? prep : {}, 지문);
  const 줄들 = [];
  for (const f of [].concat((검사 && 검사.항목) || [])) {
    if (!f || (f.level !== FIX && f.level !== LOOK)) continue;
    for (const x of 줄항목(f)) {
      const 칸 = 예외.분야표[x.분야];
      줄들.push({ 항목: x.열쇠 ? `${x.분야}:${x.열쇠}` : x.분야, 등급: f.level, 상태: 적혔나(펼친, x) ? '적힘' : '없음', 칸: 칸.키, 통합칸: `판단.${x.분야}`, 규칙: f.code, 자리: f.where, 글: String(f.message || '').slice(0, 160) });
    }
  }
  return 줄들;
}

function json읽기(file) { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); }

// 임시 파일에 쓴 뒤 바꿔 넣는다 — 줄끝(CRLF)과 UTF-8 BOM은 원래 파일을 따른다
function 원자쓰기(file, data) {
  let 옛 = '';
  try { 옛 = fs.readFileSync(file, 'utf8'); } catch { /* 새 파일 */ }
  let 새글 = `${JSON.stringify(data, null, 2)}\n`;
  if (옛.includes('\r\n')) 새글 = 새글.replace(/\n/g, '\r\n');
  if (옛.startsWith('﻿')) 새글 = `﻿${새글}`;
  const tmp = `${file}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, 새글);
  try { fs.renameSync(tmp, file); } catch (e) { try { fs.rmSync(tmp, { force: true }); } catch { /* 남은 임시 파일 */ } throw e; }
}

// 준비.json.lock 배타 잠금(tools/codex계정.js 장부잠금과 같은 꼴) — 읽기 → 고치기 → 쓰기를 통째로 감싼다.
// 남의 잠금은 임의로 지우지 않는다(묵은 잠금을 같이 지우다 새 잠금을 덮는 경합을 막는다). 못 잡으면 던진다.
const 잠깐쉬기 = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function 잠금안에(file, fn, { 기다림ms = Number(process.env.SYNK_예외잠금ms) || 5000 } = {}) {
  const 잠금 = `${file}.lock`;
  const 표 = `${process.pid}-${crypto.randomUUID()}`;
  const 끝때 = Date.now() + 기다림ms;
  for (;;) {
    try {
      const fd = fs.openSync(잠금, 'wx');
      try { fs.writeSync(fd, 표); } finally { fs.closeSync(fd); }
      break;
    } catch (e) {
      if (!['EEXIST', 'EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
    }
    if (Date.now() >= 끝때) {
      let 주인 = '모름';
      try { 주인 = fs.readFileSync(잠금, 'utf8').trim().slice(0, 80) || '비어 있음'; } catch { /* 그사이 풀림 */ }
      throw new Error(`준비.json 잠금(${path.basename(잠금)})을 ${기다림ms / 1000}초 안에 잡지 못했다 — 주인 ${주인}(다른 쓰기가 없으면 ${path.basename(잠금)}을 지운다)`);
    }
    잠깐쉬기(10 + Math.floor(Math.random() * 30));
  }
  try { return fn(); } finally {
    for (let i = 0; i < 8; i += 1) {
      try {
        if (fs.readFileSync(잠금, 'utf8') !== 표) break;
        fs.rmSync(잠금, { force: true, maxRetries: 5, retryDelay: 20 });
        break;
      } catch (e) {
        if (e.code === 'ENOENT') break;
        잠깐쉬기(20 + i * 15);
      }
    }
  }
}

const 객체인가 = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

// 준비.json 객체에 까닭을 넣은 새 객체(거절이면 던짐)
function 적기(prep, { 분야, 열쇠, 구간, 칸 }, 까닭, { 통합 = false, 판 = null } = {}) {
  const out = { ...prep };
  const 값 = 판 ? { 까닭, 판 } : 까닭;
  let 자리;
  let 이름;
  if (통합) {
    if (out.판단 !== undefined && !객체인가(out.판단)) throw new Error('준비.json 「판단」이 객체가 아니다 — 손으로 본다');
    // 정본 칸이 늘 먼저 읽힌다 — 이미 있는 정본 값에 가려질 통합 값은 적지 않는다
    const 정본 = out[칸.키];
    // 표 분야도 정본 키가 객체가 아니면("" · null · 목록) 예외판단.판단값이 통합 표를 무시하므로 가려진다
    const 정본있음 = 제것(out, 칸.키) && 정본 !== undefined;
    const 가림 = 칸.꼴 === '표'
      ? 정본있음 && (!객체인가(정본) || 제것(정본, 열쇠))
      : 정본있음;
    if (가림) throw new Error(`기존 「${칸.키}」${칸.꼴 === '표' ? ` ${열쇠}` : ''}가 우선이라 통합 칸이 가려진다 — --통합 없이 정본 칸을 고치거나 기존 키를 먼저 비운다`);
    out.판단 = { ...(out.판단 || {}) };
    자리 = out.판단;
    이름 = 분야;
  } else {
    자리 = out;
    이름 = 칸.키;
  }
  const 지금 = 제것(자리, 이름) ? 자리[이름] : undefined;
  if (칸.꼴 === '글') {
    자리[이름] = 값;
  } else if (칸.꼴 === '표') {
    if (지금 !== undefined && !객체인가(지금)) throw new Error(`「${통합 ? `판단.${이름}` : 이름}」이 {열쇠: 까닭} 꼴이 아니다 — 덮지 않는다. 손으로 본다`);
    자리[이름] = { ...(지금 || {}), [열쇠]: 값 };
  } else {
    if (지금 !== undefined && !객체인가(지금)) throw new Error(`「${통합 ? `판단.${이름}` : 이름}」이 {까닭, 구간} 꼴이 아니다 — 덮지 않는다. 손으로 본다`);
    // 옛 값의 판(영상 지문)과 새 판이 다르면(한쪽만 있어도) 합치지 않고 새 구간 · 새 까닭으로 바꾼다 —
    // 만료된 옛 구간이 새 지문으로 되살아나거나, 새 구간에 옛 만료 지문이 붙지 않게
    const 옛판 = 지금 && typeof 지금.판 === 'string' && 지금.판.trim() ? 지금.판.trim() : null;
    if (지금 !== undefined && 옛판 !== (판 || null)) {
      자리[이름] = { 까닭, 구간: [구간], ...(판 ? { 판 } : {}) };
    } else {
      const 옛구간 = 지금 && Array.isArray(지금.구간) ? 지금.구간 : [];
      const 옛까닭 = 지금 && typeof 지금.까닭 === 'string' ? 지금.까닭.trim() : '';
      const 새구간 = 옛구간.some((r) => Array.isArray(r) && r[0] === 구간[0] && r[1] === 구간[1]) ? 옛구간 : [...옛구간, 구간];
      const 합까닭 = 옛까닭 && 옛까닭 !== 까닭 ? `${옛까닭} · ${까닭}` : 까닭;
      자리[이름] = { ...(지금 || {}), 까닭: 합까닭, 구간: 새구간, ...(판 ? { 판 } : {}) };
    }
  }
  return out;
}

function 검사파일(dir, 준 = null) {
  if (준) return path.resolve(준);
  const 묶음 = require('./lib/게시묶음.js');
  const b = 묶음.load(dir);
  return path.join(b.repo, '.tmp', '올리기전검사', b.name, '검사.json');
}

// 지문은 한 번만 잰다(목록 줄마다 영상 해시를 다시 재지 않게) — 실패도 기억해 같은 오류를 다시 던진다
function 한번만(fn) {
  let 잰 = null;
  return () => {
    if (!잰) {
      try { 잰 = { 값: fn() }; } catch (e) { 잰 = { 오류: e }; }
    }
    if (잰.오류) throw 잰.오류;
    return 잰.값;
  };
}
const 영상지문잰것 = (dir) => 한번만(() => require('./올리기전검사.js').영상판지문(dir));

function main(argv, { 찍기 = console.log, 오류 = console.error, 지문 = undefined } = {}) {
  let o;
  try { o = 인자(argv); } catch (e) { 오류(e.message); return 2; }
  const dir = path.resolve(o.dir);
  const 준비 = path.join(dir, '게시', '준비.json');
  if (!fs.existsSync(준비)) { 오류(`게시/준비.json이 없다: ${dir}`); return 2; }
  if (o.목록) {
    let 검사;
    let file;
    try { file = 검사파일(dir, o.검사); 검사 = json읽기(file); } catch (e) { 오류(`올리기 전 검사 기록을 못 읽었다(${String(e.message).slice(0, 160)}) — node tools/올리기전검사.js <편 폴더>를 먼저 돌린다`); return 2; }
    let prep;
    try { prep = json읽기(준비); } catch (e) { 오류(`준비.json을 못 읽었다: ${e.message}`); return 2; }
    const 지문한번 = 지문 === undefined ? 영상지문잰것(dir) : (typeof 지문 === 'function' ? 한번만(지문) : 지문);
    const 줄들 = 목록만들기(검사, prep, 지문한번);
    if (o.json) { 찍기(JSON.stringify({ 검사: file, 시각: 검사.시각 || null, 항목: 줄들 }, null, 2)); return 0; }
    찍기(`까닭을 적을 수 있는 줄 ${줄들.length} · ${검사.시각 || ''}`);
    for (const x of 줄들) 찍기(`  [${x.등급}] ${x.항목} — ${x.상태} → 준비.json 「${x.칸}」(통합: 「${x.통합칸}」) · ${x.자리} · ${x.글.slice(0, 80)}`);
    if (줄들.length) 찍기('적기: node tools/예외적기.js <편 폴더> --항목 <위 항목> --까닭 "<왜 일부러 그렇게 뒀는지>"');
    return 0;
  }
  let 항목;
  try { 항목 = 항목풀기(o.항목); } catch (e) { 오류(e.message); return 2; }
  const 거절 = 까닭거절(o.까닭);
  if (거절) { 오류(`거절: ${거절}`); return 2; }
  if (o.영상묶음 && !o.통합) { 오류('--영상묶음은 --통합과 함께 쓴다(정본 칸은 글 까닭만 읽는다)'); return 2; }
  let 판 = null;
  if (o.영상묶음) {
    try { 판 = o.판 || 영상지문잰것(dir)(); } catch (e) { 오류(`영상 지문을 못 쟀다(${String(e.message).slice(0, 160)})`); return 2; }
    if (!판) { 오류('영상 지문을 못 쟀다 — 판에 영상이 없다'); return 2; }
  }
  const 까닭 = String(o.까닭).trim();
  let 실패 = '';
  try {
    잠금안에(준비, () => {
      let prep;
      try { prep = json읽기(준비); } catch (e) { 실패 = `준비.json을 못 읽었다: ${e.message}`; return; }
      if (!객체인가(prep)) { 실패 = '준비.json이 객체가 아니다'; return; }
      let 새;
      try { 새 = 적기(prep, 항목, 까닭, { 통합: o.통합, 판 }); } catch (e) { 실패 = e.message; return; }
      원자쓰기(준비, 새);
    });
  } catch (e) { 오류(e.message); return 2; }
  if (실패) { 오류(실패); return 2; }
  const 자리 = o.통합 ? `판단.${항목.분야}` : 항목.칸.키;
  찍기(`적음: 준비.json 「${자리}」${항목.열쇠 ? ` ${항목.열쇠}` : ''} — ${까닭}${판 ? ` (영상 지문 ${판} — 다시 렌더하면 만료)` : ''}`);
  return 0;
}

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error(e.stack || e.message); process.exitCode = 2; }
}

module.exports = { main, 인자, 까닭거절, 항목풀기, 줄항목, 목록만들기, 적기, 원자쓰기, 잠금안에, 적혔나 };
