#!/usr/bin/env node
'use strict';
// SYNK 오리지널 5종(ORIG5_*) 시즌 운영 도구: 점검 · 게시 · 재생목록 · 고정댓글 · 성과등록 · 반응요약 · 잠금해제.
// 바깥에 쓰는 명령은 --실행이 있을 때만 움직인다(없으면 할 일만 보여 준다). 반응요약은 --저장 --실행이 함께 있을 때만 파일을 쓴다.
// 게시는 브라우저를 열기 전에 「확인필요」 행으로 채널을 먼저 잡아 둔다. 누른 뒤 결과를 못 읽은 게시도 「확인필요」로 남겨 다시 올리지 않는다. 사람이 채널을 보고 그 행을 고친다.
// 브라우저 작업이 끝난 뒤 게시결과.json 잠금을 못 잡으면 영수증을 「게시결과.미반영-<id>.json」 저널로 남기고, 다음에 잠금을 잡은 실행이 합친다.
// 잠금은 OS가 관리하는 SQLite 파일 잠금이라 실행이 죽으면 저절로 풀리고, 잠금 파일을 지우는 코드는 없다.
// 멈춘 실행의 고정댓글 진행 표시와 남은 저널은 「잠금해제 <편> --실행」이 잠금 안에서 푼다(살아 있는 주인은 --강제가 있어야 푼다).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.resolve(__dirname, '..');
const 마케팅 = 'docs/마케팅';
const 결과표식 = '@@ORIG5@@';
const 채널표 = {
  'yt-en': { 계정: 'pulse-youtube', 이름: '유튜브', 프로필: 'Profile 7', 핸들: '@synkpulse', 채널ID: 'UCvCOJtdC-JgotRgAsbdNFBg' },
  'yt-kr': { 계정: 'lab-nz-youtube', 이름: '유튜브', 프로필: 'Profile 7', 핸들: '@synkoriginals', 채널ID: 'UCN0hYfLSOCuaIc_f0QW2Iww' },
  ig: { 계정: 'pulse-instagram', 이름: '인스타그램', 프로필: 'Profile 21', 핸들: '@synkpulse' },
  x: { 계정: 'pulse-x', 이름: 'X', 프로필: 'Profile 7', 핸들: '@synk_pulse' },
  tt: { 계정: 'pulse-tiktok', 이름: '틱톡', 프로필: 'Profile 25', 핸들: '@synkpulse' },
};
const 채널키들 = Object.keys(채널표);
const 유튜브키 = { en: 'yt-en', kr: 'yt-kr' };
const 메타필드 = ['재생목록', '댓글', '고정댓글', '고정댓글상태'];
/** 고정댓글 실행이 브라우저를 열기 전에 잡는 칸. 행이 바뀌어도 메타처럼 따라가고, null로 지운다. 댓글진행토큰은 옛 모양이다. */
const 댓글선점필드 = ['시도댓글', '댓글진행', '댓글진행토큰'];
/** 사람이 보고 판단해야 하는 표시. 행이 합쳐지거나 바뀌어도 잃지 않는다. */
const 표시필드 = ['충돌댓글', '중복의심'];
const 보존필드 = [...메타필드, ...댓글선점필드, ...표시필드];
const 명령들 = ['점검', '게시', '재생목록', '고정댓글', '성과등록', '반응요약', '잠금해제'];
const 채널명령들 = ['게시', '재생목록', '고정댓글', '성과등록'];
const 중복의심글 = '같은 채널에 서로 다른 게시 영수증이 있어(중복의심) 어느 쪽인지 고르지 않습니다. 채널을 보고 게시결과.json에서 한 행만 남긴 뒤 중복의심 표시를 지워 주세요';

// ───────── 인자 · 공통 ─────────
function 인자읽기(argv) {
  const 값옵션 = { '--채널': '채널', '--시즌': '시즌', '--승인': '승인', '--영상': '영상', '--영상kr': '영상kr' };
  const 켬옵션 = { '--실행': '실행', '--전체': '전체', '--저장': '저장', '--json': 'json', '--강제': '강제' };
  const a = { 명령: null, 대상: null, 채널: null, 시즌: '1', 승인: null, 영상: null, 영상kr: null, 실행: false, 전체: false, 저장: false, json: false, 강제: false };
  for (let i = 0; i < argv.length; i += 1) {
    const t = argv[i];
    if (값옵션[t]) {
      const v = argv[i += 1];
      if (!v || v.startsWith('--')) throw new Error(`${t} 뒤에 값이 필요합니다.`);
      a[값옵션[t]] = v;
    } else if (켬옵션[t]) a[켬옵션[t]] = true;
    else if (t.startsWith('--')) throw new Error(`모르는 옵션입니다: ${t}`);
    else if (!a.명령) a.명령 = t;
    else if (!a.대상) a.대상 = t;
    else throw new Error(`남는 인자입니다: ${t}`);
  }
  if (!명령들.includes(a.명령)) throw new Error(`명령은 ${명령들.join(', ')} 가운데 하나입니다.`);
  if (a.대상 && a.전체) throw new Error('편 폴더와 --전체는 함께 쓸 수 없습니다.');
  if (a.채널 && !채널명령들.includes(a.명령)) throw new Error(`${a.명령}에서는 --채널을 쓸 수 없습니다.`);
  if (a.명령 === '반응요약' && a.대상 && a.저장) throw new Error('개별 편 반응요약에서는 --저장을 사용할 수 없습니다.');
  if (a.강제 && a.명령 !== '잠금해제') throw new Error('--강제는 잠금해제 명령에서만 쓸 수 있습니다.');
  if (a.명령 === '잠금해제' && (!a.대상 || a.전체)) throw new Error('잠금해제는 편 폴더를 하나 적어 주세요.');
  // 받은 글을 오류에 되풀이하지 않는다. 되풀이하면 그 경로가 화면과 기록에 그대로 남는다
  if (a.승인 && 로컬경로포함(a.승인)) throw new Error('--승인에는 로컬 PC 경로를 넣을 수 없습니다.');
  return a;
}

/** 쉼표로 적은 채널 키를 읽는다. 비었거나 all이면 다섯 채널 전부이고 명시는 false다. */
function 채널고르기(값) {
  if (!값) return { 채널들: 채널키들, 명시: false };
  const 적힌 = [...new Set(String(값).split(',').map((s) => s.trim()).filter(Boolean))], 모름 = 적힌.filter((k) => k !== 'all' && !채널키들.includes(k));
  if (모름.length || !적힌.length) throw new Error(`모르는 채널입니다: ${모름.join(', ') || 값}`);
  return 적힌.includes('all') ? { 채널들: 채널키들, 명시: false } : { 채널들: 적힌, 명시: true };
}

function 정규계정(row) {
  if (row?.실계정) return row.실계정;
  if (String(row?.주소 || '').includes('x.com/synk_pulse/')) return 'pulse-x';
  return row?.계정;
}

function 한국시각(now) {
  const d = new Date(typeof now === 'function' ? now() : now ?? Date.now());
  return new Date(d.getTime() + 9 * 3600000).toISOString().slice(0, 19) + '+09:00';
}

/**
 * 막는 패턴. 「원본:D:\…」처럼 앞에 쌍점이 붙은 드라이브와 괄호가 든 폴더(D:\(미공개)\…)도 잡고,
 * http:// 처럼 앞에 글자가 붙은 것은 웹 주소로 둔다.
 */
const 경로글자 = String.raw`[^\s\r\n]`, 줄끝 = String.raw`[^\r\n]*`; // 시작점 뒤 첫 글자는 공백만 아니면 된다(D:\'26년 고객 같은 따옴표 폴더도 잡는다). 가릴 때는 줄 끝까지 덮는다
/** [시작점, 깃발, 뒤에 경로 글자가 있어야 하는가] */
const 경로머리들 = [
  [String.raw`(?<![A-Za-z0-9_/])[A-Za-z]:(?:\\+|\/)`, 'g', true], // 윈도 드라이브(C:\, C:/, C:\\)
  [String.raw`(?<![:\\/])\\\\[^\s\\/"'${'`'}<>「」]+\\`, 'g', true], // 윈도 공유 폴더와 확장 경로(\\?\, 한글 서버 이름 포함)
  [String.raw`(?<![A-Za-z0-9_/])\/(?:Users|home|mnt\/[a-z]|[a-z]\/Users)\/`, 'gi', true], // 맥 · 리눅스 홈, WSL, Git Bash
  [String.raw`file:\/\/`, 'gi', true],
  [String.raw`%(?:USERPROFILE|HOMEPATH|APPDATA|LOCALAPPDATA|TEMP|TMP)%`, 'gi', false],
  [String.raw`(?<![A-Za-z0-9_])~[\\/]`, 'g', true],
];
const 로컬경로들 = 경로머리들.map(([머리, 깃발, 꼬리]) => new RegExp(머리 + (꼬리 ? `${경로글자}+` : ''), 깃발));
/** 가리는 패턴. 막는 패턴의 시작점에서 같은 줄 끝까지 모두 덮는다. 공백 · 괄호 · 따옴표가 든 폴더 이름도 남지 않는다. */
const 가릴경로들 = 경로머리들.map(([머리, 깃발, 꼬리]) => new RegExp(머리 + (꼬리 ? 경로글자 : '') + 줄끝, 깃발));
const 로컬경로포함 = (s) => 로컬경로들.some((re) => String(s ?? '').search(re) >= 0);
function 경로가리기(s) {
  let 글 = 가릴경로들.reduce((t, re) => t.replace(re, '[경로생략]'), String(s ?? ''));
  for (let k = 0; k < 5 && 로컬경로포함(글); k += 1) 글 = 로컬경로들.reduce((t, re) => t.replace(re, '[경로생략]'), 글); // 놓친 조각은 막는 패턴으로 한 번 더 덮는다
  return 글;
}

function json읽기(file, 없으면) {
  if (!fs.existsSync(file)) return 없으면;
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\ufeff/, '')); } catch (e) { throw new Error(`JSON을 읽지 못했습니다(${path.basename(file)}): ${e.message}`); }
}

// ───────── 문구 · 출력 검사 ─────────
const 도구명 = ['happy\\s*wan', 'see\\s*dance', 'kling', 'run\\s*way', 'sora', 'veo', 'mid\\s*journey', 'type\\s*cast', 'suno', 'eleven\\s*labs', 'fal\\s*\\.\\s*ai', 'dreamina', 'ffmpeg', 'rife']
  .map((s) => new RegExp(`(?<![a-z])${s}`, 'i')); // 앞 글자가 붙은 낱말(sparkling 등)은 도구명이 아니다
const AI고지 = /crafted with ai|ai-generated|made with ai|ai 기술로 제작/i;

function 금지어검사(text) {
  const s = String(text ?? ''), errors = [];
  for (const re of 도구명) { const m = re.exec(s); if (m) errors.push(`AI 도구명: ${m[0]}`); }
  if (로컬경로포함(s)) errors.push('로컬 PC 경로');
  if (s.includes('·')) errors.push('가운뎃점');
  if (s.includes('—')) errors.push('줄표');
  return { ok: errors.length === 0, errors };
}

/** platforms로 감싼 꾸러미와 평탄한 꾸러미를 같은 모양으로 읽는다. */
const 플랫폼꾸러미 = (pkg) => (pkg && typeof pkg === 'object' ? (pkg.platforms || pkg) : null);
const 엑스글 = (p) => (p?.xThread?.posts || []).map((x) => (typeof x === 'string' ? x : x?.text ?? ''));

function 문구검사(pkg, krPkg) {
  const errors = [];
  const 보기 = (이름, p, 전부) => {
    if (!p || typeof p !== 'object') { errors.push(`${이름}: 게시 문구 꾸러미가 없음`); return; }
    const yt = p.youtubeShorts || {}, 칸 = [['유튜브 제목', yt.title], ['유튜브 설명', yt.description]];
    if (전부 || p.instagramReels) 칸.push(['인스타그램 캡션', p.instagramReels?.caption]);
    if (전부 || p.tiktok) 칸.push(['틱톡 캡션', p.tiktok?.caption]);
    const 글들 = 엑스글(p);
    if (전부 && !글들.length) errors.push(`${이름} X 타래: 비어 있음`);
    글들.forEach((t, i) => 칸.push([`X ${i + 1}번 글`, t]));
    for (const [칸이름, 글] of 칸) {
      if (typeof 글 !== 'string' || !글.trim()) errors.push(`${이름} ${칸이름}: 비어 있음`);
      else for (const e of 금지어검사(글).errors) errors.push(`${이름} ${칸이름}: ${e}`);
    }
    if ([...String(yt.title || '')].length > 100) errors.push(`${이름} 유튜브 제목: 100자를 넘음`);
    if (!칸.some(([, 글]) => AI고지.test(글 || ''))) errors.push(`${이름}: AI 제작 고지가 없음`);
  };
  보기('영문판', 플랫폼꾸러미(pkg), true);
  if (krPkg) 보기('한국어판', 플랫폼꾸러미(krPkg), false);
  return { ok: errors.length === 0, errors };
}

// ───────── 시즌 · 편 · 게시결과 ─────────
function 시즌설정읽기(root = ROOT, 시즌 = '1') {
  const 설정 = json읽기(path.join(root, 마케팅, '오리지널5종_시즌설정.json'), null);
  if (!설정) throw new Error('오리지널5종_시즌설정.json이 없습니다.');
  if (!Object.hasOwn(설정.seasons || {}, 시즌)) throw new Error(`시즌 ${시즌} 설정이 없습니다.`);
  return { 시즌, workspaceOrigin: 설정.workspaceOrigin, workspaceChannels: 설정.workspaceChannels || {}, workspaceUnlinkedChannels: 설정.workspaceUnlinkedChannels || {}, ...설정.seasons[시즌] };
}

/**
 * 게시결과를 읽는다. 파일이 없을 때만 빈 목록으로 시작하고, 모양이 깨진 파일은 덮지 않게 멈춘다.
 * 잠금 밖에서 읽을 때는 아직 반영하지 못한 저널(게시결과.미반영-*.json)을 메모리에서만 겹쳐 보여 준다(파일은 바꾸지 않는다).
 * 잠금 안에서는 저널을 먼저 파일에 반영하므로 저널포함=false로 원본만 읽는다.
 */
function 결과읽기(file, 저널포함 = true) {
  const doc = json읽기(file, { 판: [] });
  if (!Array.isArray(doc?.판)) throw new Error('게시결과.json의 판이 배열이 아닙니다.');
  if (!저널포함) return doc;
  return 저널읽기(file).reduce((d, j) => { try { return 저널적용(d, j); } catch { return d; } }, doc);
}

/** 시즌 설정 순서의 편 목록. 설정에 없는 ORIG5 폴더는 뒤에 「시즌밖」으로 붙는다. */
function 에피소드목록(root, 시즌설정, 대상 = null) {
  const base = path.join(root, 마케팅), 적힌 = 시즌설정.episodes || [];
  const 폴더들 = fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name.startsWith('ORIG5_')).map((d) => d.name).sort();
  const 목록 = [...적힌, ...폴더들.filter((f) => !적힌.some((e) => e.folder === f)).map((folder) => ({ code: null, folder, leads: [], 시즌밖: true }))];
  const 찾을 = 대상 && path.basename(String(대상).replace(/[\\/]+$/, '').replace(/\\/g, '/'));
  const 고른 = 찾을 ? 목록.filter((e) => e.folder === 찾을 || e.code === 찾을) : 목록;
  if (찾을 && !고른.length) throw new Error(`편 폴더를 찾지 못했습니다: ${찾을}`);
  return 고른.map((e) => {
    const dir = path.join(base, e.folder), 결과파일 = path.join(dir, '게시', '게시결과.json');
    if (!fs.existsSync(dir)) throw new Error(`편 폴더가 없습니다: ${e.folder}`);
    const 틀 = { ...e, dir, 결과파일 };
    try {
      return { ...틀, 결과: 결과읽기(결과파일), pkg: json읽기(path.join(dir, '게시', 'synkpulse_en_package.json'), null), krPkg: json읽기(path.join(dir, '게시', 'synkoriginals_kr_package.json'), null) };
    } catch (err) {
      if (!e.시즌밖 || 찾을) throw new Error(`${err.message} (${e.folder})`);
      return { ...틀, 결과: { 판: [] }, pkg: null, krPkg: null, 읽기오류: err.message }; // 다른 시즌의 깨진 파일이 이번 시즌 일을 막지 않는다
    }
  });
}
/** 집계와 등록에 넣을 편. 시즌 밖 폴더는 콕 집어도 넣지 않는다(실행하기가 먼저 막는다). */
const 이번편들 = (편들) => 편들.filter((e) => !e.시즌밖);

const 게시행들 = (doc, 계정) => (doc?.판 || []).filter((r) => r.상태 === '게시됨' && (!계정 || 정규계정(r) === 계정));
/** 같은 편이 한 채널에 두 번 올라간 경우(EP06) 재생목록에 든 판, 없으면 가장 늦게 올린 판을 대표로 본다. */
function 대표행(doc, 계정) {
  const rows = 게시행들(doc, 계정);
  return rows.find((r) => r.재생목록) || rows.sort((a, b) => Date.parse(b.시각) - Date.parse(a.시각))[0] || null;
}

const 막힌행 = (doc, 계정) => (doc?.판 || []).find((r) => r.상태 === '확인필요' && 정규계정(r) === 계정);
/** 게시됨이거나 결과 확인을 기다리는(확인필요) 채널은 뺀다. 중복 게시를 막는 자리다. */
function 미게시채널찾기(doc, 채널들 = 채널키들) {
  return 채널들.filter((k) => !게시행들(doc, 채널표[k].계정).length && !막힌행(doc, 채널표[k].계정));
}

/** 게시물ID는 글자 그대로 비교한다(숫자로 바꾸거나 대소문자를 바꾸지 않는다). */
const 같은ID = (a, b) => a != null && b != null && String(a) === String(b);
const 같은글 = (r, 계정, id) => 정규계정(r) === 계정 && 같은ID(r.게시물ID, id);

/**
 * 갱신 하나는 다섯 가지 가운데 하나다: 선점 취소(취소토큰), 선점 행 교체(진행토큰+상태), 새 게시 행(상태), 메타 갱신(상태 없음), 고정댓글 결과(댓글결과).
 * 게시물ID가 맞는 행이 없다고 같은 채널의 다른 행으로 넘어가지 않는다. 게시물ID가 든 영수증은 어떤 경우에도 지우지 않는다.
 * 보고를 주면 사람이 봐야 할 일(중복의심 · 충돌댓글)을 보고.주의에 담는다.
 */
function 게시결과병합(existingDoc, updates, 보고 = {}) {
  if (existingDoc != null && !Array.isArray(existingDoc.판)) throw new Error('게시결과.json의 판이 배열이 아닙니다.');
  const doc = structuredClone(existingDoc ?? { 판: [] });
  보고.주의 ||= [];
  /** u가 준 메타를 덮는다. 댓글 선점 필드와 고정댓글상태는 null이면 지운다. 고정됨은 내리지 않는다. */
  const 메타넣기 = (row, u) => {
    for (const k of 보존필드) {
      if (u[k] === undefined || (k === '고정댓글상태' && row[k] === '고정됨' && u[k] !== '고정됨')) continue;
      if (u[k] !== null) row[k] = structuredClone(u[k]);
      else if (k === '고정댓글상태' || 댓글선점필드.includes(k)) delete row[k];
    }
  };
  /** 옛 행의 메타를 빈 칸에만 옮긴다. 고정됨과 중복의심은 언제나 살리고 충돌댓글은 이어 붙인다. */
  const 메타채우기 = (row, 옛) => {
    for (const k of 보존필드) {
      if (옛?.[k] == null) continue;
      if (k === '충돌댓글') row[k] = [...(row[k] || []), ...structuredClone(옛[k])];
      else if (row[k] === undefined || (k === '고정댓글상태' && 옛[k] === '고정됨') || (k === '중복의심' && 옛[k] === true)) row[k] = structuredClone(옛[k]);
    }
  };
  /** 도구가 확인한 최종 필드로 바꾸되, 사람이 옛 행들에 붙인 메타는 그대로 가져간다. */
  const 승격 = (옛행들, 최종, u) => {
    const 새 = { ...최종 };
    for (const k of 보존필드) delete 새[k];
    for (const 옛 of 옛행들) 메타채우기(새, 옛);
    메타넣기(새, u);
    if (최종.중복의심 === true) 새.중복의심 = true;
    return 새;
  };
  /** 토큰 없는 게시 행을 (계정, 게시물ID) 자리에 넣거나 합친다. */
  const 행넣기 = (최종, u, 중복의심) => {
    const 계정 = 정규계정(u), 같은자리 = u.게시물ID != null ? doc.판.findIndex((r) => 같은글(r, 계정, u.게시물ID)) : -1;
    if (같은자리 < 0) { doc.판.push(중복의심 ? { ...최종, 중복의심: true } : 최종); return; }
    const 있던 = doc.판[같은자리];
    if (있던.상태 !== '게시됨' && u.상태 === '게시됨') doc.판[같은자리] = 승격([있던], 최종, u);
    else 메타넣기(있던, u);
    if (중복의심) doc.판[같은자리].중복의심 = true;
  };
  /** 기준 행과 같은 (계정, 게시물ID)인 다른 행들을 기준 행 하나로 모은다. 모든 행의 메타(고정됨 우선)를 살리고 진행토큰은 뗀다. */
  const 같은글모으기 = (기준) => {
    if (!기준 || 기준.게시물ID == null) return;
    const 계정 = 정규계정(기준), 남 = doc.판.filter((r) => r !== 기준 && 같은글(r, 계정, 기준.게시물ID));
    for (const r of 남) 메타채우기(기준, r);
    delete 기준.진행토큰;
    if (남.length) doc.판 = doc.판.filter((r) => !남.includes(r));
  };
  /** 계정의 게시됨 행 가운데 게시물ID가 서로 다른 것이 둘 이상이면(ID 없는 행은 각자 다른 글로 본다) 그 행 모두에 중복의심을 붙인다. */
  const 다른글표시 = (계정, 본ID) => {
    const 행들 = doc.판.filter((r) => r.상태 === '게시됨' && 정규계정(r) === 계정);
    const 키들 = new Set(행들.map((r, i) => (r.게시물ID != null ? `id:${r.게시물ID}` : `없음:${i}`)));
    if (키들.size < 2) return;
    const 새로 = 행들.filter((r) => r.중복의심 !== true);
    for (const r of 행들) r.중복의심 = true;
    if (!새로.length) return;
    const 따로 = 본ID != null ? 행들.filter((r) => !같은ID(r.게시물ID, 본ID)) : 행들;
    보고.주의.push(본ID != null
      ? `${계정} 중복의심: 따로 적힌 ${따로.map((r) => r.게시물ID ?? '(ID 없음)').join(', ')}와 브라우저가 본 ${본ID}가 다름`
      : `${계정} 중복의심: 같은 채널에 서로 다른 게시 영수증 ${행들.map((r) => r.게시물ID ?? '(ID 없음)').join(', ')}`);
  };
  for (const u of [updates].flat().filter(Boolean)) {
    if (u.댓글결과) { 댓글결과적용(doc, u.댓글결과, 보고); continue; }
    if (u.취소토큰) { // 사람이 게시물ID를 적어 둔 행은 영수증이므로 토큰만 뗀다
      doc.판 = doc.판.filter((r) => !(r.진행토큰 === u.취소토큰 && r.상태 === '확인필요' && r.게시물ID == null));
      for (const r of doc.판) if (r.진행토큰 === u.취소토큰) delete r.진행토큰;
      continue;
    }
    if (u.상태) {
      if (!u.계정) throw new Error('새 게시 행에 계정이 없습니다.');
      const { 진행토큰, ...최종 } = structuredClone(u), 계정 = 정규계정(u);
      const 자리 = 진행토큰 ? doc.판.findIndex((r) => r.진행토큰 === 진행토큰) : -1; // 잠금 안의 최신 판에서 다시 찾는다
      if (자리 < 0) {
        if (진행토큰 && u.상태 === '확인필요' && u.게시물ID == null) doc.판.push({ ...최종, 진행토큰 });
        else 행넣기(최종, u, false);
        continue;
      }
      const 선점행 = doc.판[자리];
      if (선점행.상태 === '게시됨') { // 브라우저가 도는 사이 사람이 이 행을 확정했다. 그 행은 지키고 토큰만 뗀다
        delete 선점행.진행토큰;
        if (u.게시물ID != null && !같은ID(선점행.게시물ID, u.게시물ID)) {
          // 사람이 적은 A와 브라우저가 본 B가 다르다(B가 확인필요여도 영수증이다). 어느 쪽도 지우지 않고 둘 다 중복의심으로 남긴다
          선점행.중복의심 = true;
          행넣기(최종, u, true);
          같은글모으기(선점행);
          보고.주의.push(`${계정} 중복의심: 사람이 적은 ${선점행.게시물ID ?? '(ID 없음)'}와 브라우저가 본 ${u.게시물ID}가 다름`);
        } else {
          if (u.상태 === '게시됨') 메타넣기(선점행, u); // 같은 글이면 사람이 단 메타를 지킨 채 도구 메타만 더한다
          같은글모으기(선점행); // 확인필요(ID 같음 · 없음)여도 사람이 따로 적은 같은 글 행은 하나로 모은다. ID 없는 확인필요는 게시됨을 내리지 않는다
        }
      } else if (선점행.게시물ID != null && !같은ID(선점행.게시물ID, u.게시물ID)) {
        // 사람이 미확정 행에 다른 ID를 적었다. 그 행은 그대로 두고, 브라우저가 본 글은 따로 남긴다
        delete 선점행.진행토큰;
        if (u.게시물ID != null) {
          선점행.중복의심 = true;
          행넣기(최종, u, true);
          보고.주의.push(`${계정} 중복의심: 사람이 적은 ${선점행.게시물ID}와 브라우저가 본 ${u.게시물ID}가 다름`);
        }
      } else {
        const 중복자리 = u.게시물ID != null ? doc.판.findIndex((r, idx) => idx !== 자리 && 같은글(r, 계정, u.게시물ID)) : -1;
        if (중복자리 >= 0) { // 그사이 사람이 같은 글을 따로 적었다. 그 행 하나로 모으고 미확정 선점 행은 지운다
          const 중복 = doc.판[중복자리];
          if (중복.상태 !== '게시됨' && u.상태 === '게시됨') doc.판[중복자리] = 승격([중복, 선점행], 최종, u);
          else { 메타채우기(중복, 선점행); 메타넣기(중복, u); delete 중복.진행토큰; }
          doc.판.splice(자리, 1);
        } else doc.판[자리] = 승격([선점행], 최종, u);
        if (u.게시물ID != null) 같은글모으기(doc.판.find((r) => 같은글(r, 계정, u.게시물ID)));
      }
      // 공통 끝: 이 채널에 서로 다른 게시물ID의 게시됨 행이 둘 이상이면 어느 쪽도 고르지 않고 모두 중복의심으로 남긴다
      if (선점행.상태 === '게시됨' || u.상태 === '게시됨') 다른글표시(계정, u.게시물ID);
      continue;
    }
    const 대상계정 = 정규계정(u);
    if (!대상계정) throw new Error('메타 갱신에는 계정 정보가 필요합니다.');
    const row = u.게시물ID != null ? doc.판.find((r) => 같은글(r, 대상계정, u.게시물ID)) : 대표행(doc, 대상계정);
    if (!row) throw new Error('붙일 게시 행을 찾지 못했습니다.');
    메타넣기(row, u);
  }
  return doc;
}

/**
 * 고정댓글 브라우저 결과를 최신 판에 반영한다(잠금 안에서, 또는 저널을 합칠 때 부른다).
 * 이 실행이 댓글진행을 쥔 주인일 때만 상태를 바꾼다. 이미 고정됐거나 주인이 바뀌었으면 기존 상태 · 댓글 · 고정댓글을 건드리지 않고,
 * 이번 실행이 화면에서 다른 댓글을 쓰거나 봤으면 그 사실을 충돌댓글로 남긴다.
 * 「댓글」은 화면에서 실제로 본 댓글만 적는다. 썼는지 모르면 댓글확인필요와 시도댓글을 남겨 다음 실행이 또 쓰지 않고 그 글로 찾아보게 한다.
 */
function 댓글결과적용(doc, c, 보고 = {}) {
  보고.주의 ||= [];
  const row = doc.판.find((r) => 같은글(r, c.계정, c.게시물ID));
  if (!row) throw new Error('고정댓글 결과를 붙일 게시 행을 찾지 못했습니다.');
  const r = c.r || {}, 내소유 = Boolean(c.토큰) && row.댓글진행?.token === c.토큰, 글 = { 시각: c.시각, 내용: c.내용 };
  if (row.고정댓글상태 === '고정됨' || !내소유) {
    if (내소유) delete row.댓글진행;
    const 본것 = r.댓글있음 === true || r.누름 === true;
    const 같음 = [row.댓글?.내용, row.고정댓글?.내용].some((x) => x != null && 캡션정규화(x) === 캡션정규화(c.내용));
    if (본것 && !같음) {
      row.충돌댓글 = [...(row.충돌댓글 || []), { 시각: c.시각, 내용: c.내용, 상태: r.고정댓글상태 || (r.댓글있음 ? '관측됨' : '불확실') }];
      보고.주의.push(`${c.계정} ${c.게시물ID}: 이번 실행이 쓴 댓글이 기록된 댓글과 달라 충돌댓글로 남김`);
    }
    return;
  }
  delete row.댓글진행; delete row.댓글진행토큰;
  const 본댓글 = r.댓글있음 === true && !c.이미씀;
  const 되돌리기 = () => {
    if (row.고정댓글상태 !== '댓글진행중') return;
    if (c.지금상태 === '댓글진행중' || c.지금상태 === '댓글확인필요') row.고정댓글상태 = '댓글확인필요'; // 앞 실행이 끝을 못 남긴 행은 다시 찾아보게 둔다
    else if (c.지금상태) row.고정댓글상태 = c.지금상태;
    else delete row.고정댓글상태;
  };
  if (r.ok && r.고정댓글상태 === '고정됨') {
    if (본댓글) row.댓글 = 글;
    row.고정댓글 = 글; row.고정댓글상태 = '고정됨';
    delete row.시도댓글;
  } else if (r.ok && r.고정댓글상태 === '고급기능인증대기') {
    if (본댓글) row.댓글 = 글;
    row.고정댓글상태 = '고급기능인증대기';
    delete row.시도댓글;
  } else if (!r.ok && 본댓글) {
    row.댓글 = 글;
    delete row.시도댓글;
    되돌리기();
  } else if (!r.ok && r.불확실 && !c.이미씀) {
    row.고정댓글상태 = '댓글확인필요';
    row.시도댓글 ||= 글;
  } else {
    되돌리기(); // 누르기 전에 멈췄다. 확인을 기다리던 글이 아니었다면 시도댓글도 거둔다
    if (c.지금상태 !== '댓글확인필요' && c.지금상태 !== '댓글진행중') delete row.시도댓글;
  }
}

const 경로든값 = (v) => (typeof v === 'string' ? 로컬경로포함(v) : Boolean(v) && typeof v === 'object' && Object.entries(v).some(([k, x]) => 로컬경로포함(k) || 경로든값(x)));
const 경로가린값 = (v) => (typeof v === 'string' ? 경로가리기(v) : Array.isArray(v) ? v.map(경로가린값)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [경로가리기(k), 경로가린값(x)])) : v);
const 멈춰있기 = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/**
 * 같은 폴더의 고유한 임시 파일에 쓰고 바꿔 넣는다. 윈도 백신 · 색인이 잠깐 쥐어 생기는 EPERM · EBUSY는 짧게 다시 해 본다.
 * 새파일만이면 이미 있는 파일을 덮지 않는다(저널용).
 */
function 원자적JSON저장(file, value, { 새파일만 = false } = {}) {
  const text = JSON.stringify(value, null, 2) + '\n';
  if (경로든값(JSON.parse(text))) throw new Error('저장할 내용에 로컬 PC 경로가 있어 멈췄습니다.');
  const tmp = `${file}.tmp.${process.pid}.${crypto.randomUUID()}`;
  try {
    fs.writeFileSync(tmp, text, { encoding: 'utf8', flag: 'wx' });
    if (새파일만 && fs.existsSync(file)) throw new Error('같은 이름의 파일이 이미 있습니다.');
    for (let k = 0; ; k += 1) {
      try { fs.renameSync(tmp, file); break; } catch (e) {
        if (k >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
        멈춰있기(20);
      }
    }
  } finally { fs.rmSync(tmp, { force: true }); }
}

// ───────── 게시결과 잠금 · 미반영 저널 ─────────
/**
 * 결과 파일 경로만으로 정하는 SQLite 잠금 DB. TEMP와 상관없이 모든 프로세스가 같은 파일을 본다.
 * 저장소 안이면 <루트>/.tmp/orig5-locks/(git에 올라가지 않는다), 아니면 결과 파일 옆 .orig5-locks/에 둔다. 이 파일은 지우지 않는다.
 */
function 잠금경로(file) {
  let 정규 = path.resolve(file);
  try { // 부모 폴더가 있으면 실제 경로(대소문자 · 연결 풀림)로 맞춘다. 파일 자체는 아직 없을 수 있다
    const dir = path.dirname(정규);
    if (fs.existsSync(dir)) 정규 = path.join((fs.realpathSync.native ?? fs.realpathSync)(dir), path.basename(정규));
  } catch { /* 실제 경로를 못 읽으면 resolve 값을 쓴다 */ }
  const 윈도 = process.platform === 'win32', 키 = 윈도 ? 정규.toLowerCase() : 정규;
  const 이름 = crypto.createHash('sha256').update(키).digest('hex').slice(0, 24) + '.sqlite';
  const 마디 = 키.split(path.sep); // 윈도에서는 소문자로 맞춘 경로로 루트를 정해 docs · DOCS가 같은 잠금 DB를 본다
  let 자리 = -1;
  for (let i = 마디.length - 2; i >= 0; i -= 1) if (마디[i].toLowerCase() === 'docs' && 마디[i + 1] === '마케팅') { 자리 = i; break; }
  if (자리 >= 0) {
    let 루트 = 마디.slice(0, 자리).join(path.sep);
    if (!루트 || /^[A-Za-z]:$/.test(루트)) 루트 += path.sep; // 「D:」만 남으면 드라이브 기준 상대 경로가 되므로 루트로 맞춘다
    return path.join(루트, '.tmp', 'orig5-locks', 이름);
  }
  return path.join(path.dirname(키), '.orig5-locks', 이름);
}
/** 옛 판이 쓰던 결과 파일 옆 .lock. 남아 있으면 옛 판이 아직 돌 수 있으므로 쓰지 않는다(지우지도 않는다). */
const 옛잠금경로 = (file) => `${path.resolve(file)}.lock`;
const 옛잠금오류 = () => Object.assign(new Error('이전 판의 잠금 파일(게시결과.json.lock)이 남아 있어 안전을 위해 중단했습니다. 실행 중인 이전 판이 없으면 수동 확인 후 제거하세요.'), { code: 'ORIG5_OLD_LOCK' });
const 기본잠금대기 = 15000;
const 대기글 = (ms) => (ms >= 1000 ? `${Math.round(ms / 1000)}초` : `${ms}ms`);
const 잠김오류인가 = (e) => /database is locked|SQLITE_BUSY/i.test(String(e?.message || ''));

/**
 * 잠금은 1ms짜리 로컬 JSON 읽기 · 합치기 · 바꿔 넣기만 감싼다. fn은 동기 함수여야 하고, 안에서 같은 파일을 다시 잠그면 안 된다.
 * SQLite의 BEGIN IMMEDIATE가 OS 파일 잠금(LockFileEx · fcntl)을 잡으므로, 주인이 죽거나 강제 종료되면 OS가 바로 푼다.
 * 그래서 남의 잠금을 지우는 코드가 아예 없다. 기다리다 못 잡으면 멈춘다.
 */
function 파일잠금실행(file, fn, { 대기ms = 기본잠금대기 } = {}) {
  const dbPath = 잠금경로(file);
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  let db, 잡음 = false;
  try {
    db = new DatabaseSync(dbPath, { timeout: 대기ms });
    db.exec(`PRAGMA busy_timeout = ${Math.max(0, Math.floor(대기ms))};`);
    db.exec('PRAGMA journal_mode = DELETE;');
    db.exec('BEGIN IMMEDIATE;');
    잡음 = true;
    try {
      if (fs.existsSync(옛잠금경로(file))) throw 옛잠금오류(); // 옛 판은 이 SQLite 잠금을 모른다
      const res = fn();
      db.exec('COMMIT;');
      return res;
    } catch (e) {
      try { db.exec('ROLLBACK;'); } catch { /* 이미 끝났다 */ }
      throw e;
    }
  } catch (e) {
    if (!잡음 && 잠김오류인가(e)) {
      const 오류 = new Error(`다른 실행이 게시결과 잠금을 잡고 있어 ${대기글(대기ms)} 기다리다 멈췄습니다.`);
      오류.code = 'ORIG5_LOCKED';
      throw 오류;
    }
    throw e;
  } finally {
    try { db?.close(); } catch { /* 닫혔다 */ }
  }
}
/** 잠금을 지금 누가 쥐고 있는지 기다리지 않고 본다. 잠금 파일이 아직 없으면 만들지 않는다(미리 보기는 아무것도 바꾸지 않는다). */
function 잠금잡혔나(file) {
  const dbPath = 잠금경로(file);
  if (!fs.existsSync(dbPath)) return false;
  let db;
  try {
    db = new DatabaseSync(dbPath, { timeout: 0 });
    db.exec('BEGIN IMMEDIATE;');
    db.exec('ROLLBACK;');
    return false;
  } catch (e) { return 잠김오류인가(e) ? true : null; } finally { try { db?.close(); } catch { /* 닫혔다 */ } }
}

/** 결과 파일과 같은 폴더의 미반영 저널 파일들. */
function 저널목록(file) {
  const dir = path.dirname(path.resolve(file)), 머리 = `${path.basename(file, '.json')}.미반영-`;
  let 이름들 = [];
  try { 이름들 = fs.readdirSync(dir); } catch { return []; }
  return 이름들.filter((n) => n.startsWith(머리) && n.endsWith('.json')).sort().map((n) => path.join(dir, n));
}
/** 읽을 수 있는 저널만 저장한 차례대로. 깨진 저널은 지우지 않고 남겨 사람이 본다. */
function 저널읽기(file) {
  return 저널목록(file).flatMap((f) => {
    try { const v = JSON.parse(fs.readFileSync(f, 'utf8')); return v?.id && Array.isArray(v.updates) ? [{ ...v, 파일: f }] : []; } catch { return []; }
  }).sort((a, b) => (Number(a.저장시각) || 0) - (Number(b.저장시각) || 0) || a.파일.localeCompare(b.파일));
}
/** 같은 저널을 두 번 합치지 않게 반영한 저널 id를 판 옆에 적어 둔다. */
function 저널적용(doc, j, 보고) {
  if ((doc.반영저널 || []).includes(j.id)) return doc;
  const 새 = 게시결과병합(doc, j.updates, 보고);
  새.반영저널 = [...(새.반영저널 || []), j.id].slice(-50);
  return 새;
}
/** 잠금을 못 잡아 적지 못한 영수증을 버리지 않고 결과 파일 옆 고유 이름의 저널로 남긴다. */
function 미반영저널저장(file, updates) {
  const id = crypto.randomUUID(), 저널 = path.join(path.dirname(path.resolve(file)), `${path.basename(file, '.json')}.미반영-${id}.json`);
  원자적JSON저장(저널, { schema: 'synk-orig5-pending/v1', id, 저장시각: Date.now(), updates: [updates].flat().filter(Boolean) }, { 새파일만: true });
  return 저널;
}
/** 잠금 안에서만 부른다. 남은 저널을 차례로 결과 파일에 합치고, 합친 저널만 지운다. 합칠 수 없는 저널은 남긴다. */
function 저널반영(file) {
  const 저널들 = 저널읽기(file);
  if (!저널들.length) return [];
  let doc = 결과읽기(file, false);
  const 반영 = [];
  for (const j of 저널들) { try { doc = 저널적용(doc, j); 반영.push(j.파일); } catch { /* 사람이 본다 */ } }
  if (반영.length) {
    원자적JSON저장(file, doc);
    for (const f of 반영) fs.rmSync(f, { force: true, maxRetries: 5, retryDelay: 20 });
  }
  return 반영;
}
/** 결과 파일 잠금. 잡은 직후 남은 저널부터 합친다. */
const 결과잠금실행 = (ep, fn) => 파일잠금실행(ep.결과파일, () => { 저널반영(ep.결과파일); return fn(); }, { 대기ms: ep.잠금대기ms ?? 기본잠금대기 });

/** 잠금 안에서만 부른다. */
const 합쳐저장 = (ep, 최신, updates, 보고) => { const doc = 게시결과병합(최신, updates, 보고); 원자적JSON저장(ep.결과파일, doc); ep.결과 = doc; };
/**
 * 브라우저가 도는 몇 분 사이 다른 세션이 고쳤을 수 있어 잠근 채 다시 읽어 합친다.
 * 바깥 작업이 끝난 뒤의 영수증이므로 잠금을 못 잡거나 파일이 깨져 실패해도 버리지 않고 미반영 저널로 남긴다(ok: false, 저널보존: true).
 */
function 결과기록(ep, updates) {
  const 보고 = { 주의: [] };
  if (경로든값(updates)) { // 영수증을 버리지도, 경로를 남기지도 않는다. 경로만 가려 적는다
    updates = 경로가린값(updates);
    보고.주의.push('영수증에 든 로컬 PC 경로를 가려 적음');
  }
  try {
    결과잠금실행(ep, () => 합쳐저장(ep, 결과읽기(ep.결과파일, false), updates, 보고));
    return { ok: true, 주의: 보고.주의 };
  } catch (e) {
    let 저널;
    try { 저널 = 미반영저널저장(ep.결과파일, updates); } catch (e2) { throw new Error(`게시결과를 적지 못했고 미반영 저널도 남기지 못했습니다: ${경로가리기(e.message)} / ${경로가리기(e2.message)}`); }
    try { ep.결과 = 결과읽기(ep.결과파일); } catch { /* 깨진 파일은 그대로 둔다 */ }
    return { ok: false, 저널보존: true, 저널: path.basename(저널), 오류: `게시결과에 바로 적지 못해 ${path.basename(저널)}에 보존함(다음 실행이 합침): ${경로가리기(e.message)}`, 주의: 보고.주의 };
  }
}
/** 브라우저를 열기 전에 채널을 잡는다. 다른 실행이 이미 올렸거나 잡았으면 그 상태를 돌려준다. */
const 게시선점 = (ep, 채널, row) => 결과잠금실행(ep, () => {
  const 최신 = 결과읽기(ep.결과파일, false);
  ep.결과 = 최신;
  if (!미게시채널찾기(최신, [채널]).length) return { 막힘: 게시행들(최신, 채널표[채널].계정).length ? '게시됨' : '확인필요' };
  const 토큰 = crypto.randomUUID();
  합쳐저장(ep, 최신, { ...row, 진행토큰: 토큰 });
  return { 토큰 };
});

// ───────── 실행 주인 확인 ─────────
const 부팅시각 = () => Date.now() - os.uptime() * 1000;
/** 이 프로세스가 만들어진 시각(밀리초). */
const 현재PID생성시각 = () => Math.round(Date.now() - process.uptime() * 1000);

/** 다른 pid의 생성 시각(밀리초)을 2초 안에 묻는다. 모르면 null이다(그러면 살아 있다고 본다). */
function 기본pid생성시각조회(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return null;
  try {
    if (process.platform === 'win32') {
      const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${pid}).StartTime.ToUniversalTime().ToString('o')`], { encoding: 'utf8', timeout: 2000, windowsHide: true });
      const t = Date.parse(String(r.stdout || '').trim());
      return Number.isFinite(t) ? t : null;
    }
    const r = spawnSync('ps', ['-o', 'etimes=', '-p', String(pid)], { encoding: 'utf8', timeout: 2000 }), 글 = String(r.stdout || '').trim();
    return 글 && Number.isFinite(Number(글)) ? Date.now() - Number(글) * 1000 : null;
  } catch { return null; }
}

/**
 * 잠금이나 댓글진행의 주인이 살아 있는지: '사망' · '살아있음' · '불명'.
 * 부팅 전에 시작한 주인, 없는 pid, 같은 번호를 물려받은 다른 프로세스는 사망으로 본다. 확인할 수 없으면 살아 있다고 본다(운영자가 잠금해제로 푼다).
 */
function pid상태확인(진행, deps = {}) {
  // 옛 모양은 createdAt에 적었다. null · 문자열 · 0은 시각을 모르는 것이다(Number(null)이 0이 되어 부팅 전으로 오판하지 않게 숫자만 쓴다)
  const 값 = 진행?.startedAt ?? 진행?.createdAt ?? null;
  const 시작 = typeof 값 === 'number' && Number.isFinite(값) && 값 > 0 ? 값 : null;
  if (시작 !== null && 시작 < 부팅시각() - 2000) return '사망';
  const pid = 진행?.pid;
  if (!Number.isInteger(pid) || pid <= 0) return '불명';
  if (pid === process.pid) return 시작 !== null && 시작 < 현재PID생성시각() - 2000 ? '사망' : '살아있음';
  try { process.kill(pid, 0); } catch (e) { if (e.code === 'ESRCH') return '사망'; }
  if (시작 === null) return '살아있음'; // 시작 시각을 모르면 번호 물려받음을 가릴 수 없으니 살아 있다고 본다
  let 조회 = null;
  try { 조회 = (deps.pid생성시각조회 || 기본pid생성시각조회)(pid); } catch { /* 모르면 살아 있다고 본다 */ }
  if (Number.isFinite(조회) && 조회 > 시작 + 5000) return '사망'; // 주인이 시작한 뒤에 생긴 프로세스가 같은 번호를 쓴다
  return '살아있음';
}

// 2026-12-10 ego Profile 7 라이브 DOM 실측. YouTube Studio 대시보드와 쇼츠 · 일반 영상 댓글 화면에서 실제로 확인한 고르개만 둔다.
// 브라우저 함수가 이 표를 직접 참조하므로 ego스크립트생성이 같은 값을 스크립트 머리에 상수로 실어 보낸다. p.evaluate 안으로는 인자로 넘긴다.
const 유튜브선택자 = Object.freeze({
  스튜디오대시보드: 'ytcd-channel-dashboard',
  스튜디오카드: 'ytcd-card-column',
  스튜디오서랍: 'ytcp-navigation-drawer',
  스튜디오오류: 'ytcp-error-page, ytcp-permission-denied, .permission-error',
  // 쇼츠 댓글 패널은 릴스 밖(ytd-shorts > #shorts-panel-container > #anchored-panel)에 전역으로 하나 있다
  쇼츠패널: 'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-comments-section"]',
  패널닫기: '#visibility-button button',
  패널펼침: 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED',
  // 현행 쇼츠 화면(reel-action-bar-view-model)의 댓글 단추. 비활성 릴스 안이나 화면 밖의 단추는 다른 영상의 것이다
  쇼츠열기: 'reel-action-bar-view-model button[aria-label*="댓글"], reel-action-bar-view-model button[aria-label*="comment" i], #comments-button button',
  비활성릴스: 'ytd-reel-video-renderer:not([is-active])',
  일반댓글: 'ytd-comments',
  초기화표식: 'ytd-engagement-panel-title-header-renderer, ytd-comments-header-renderer, #simplebox-placeholder',
  // 댓글 수가 적힌 머리. 스레드가 0개일 때 「아직 안 불러옴」과 「정말 0개」를 가른다
  댓글수: 'ytd-comments-header-renderer #count, ytd-engagement-panel-title-header-renderer #contextual-info',
  댓글머리: 'ytd-comments-header-renderer, ytd-engagement-panel-title-header-renderer',
  목록칸: '#contents, ytd-item-section-renderer',
  스레드: 'ytd-comment-thread-renderer',
  연속항목: 'ytd-continuation-item-renderer',
  답글: 'ytd-comment-replies-renderer',
  스피너: 'tp-yt-paper-spinner[active]',
  퍼머링크: 'a[href]',
  작성자: '#author-text',
  본문: '#content-text',
  고정표시: 'ytd-pinned-comment-badge-renderer, #pinned-comment-badge',
});

// ───────── ego 브라우저 안에서 도는 함수(toString으로 실어 보낸다) ─────────
/* eslint-disable no-undef */
async function 가기(p, url, 쉼 = 5000) {
  try { await p.goto(url, { timeout: 50000 }); } catch (e) { if (!/navigation committed/.test(e.message)) throw e; }
  await p.waitForTimeout(쉼);
}
/** 보이는 요소 가운데 글이 맞는 것을 눌러 준다. 없으면 false. */
async function 글누르기(p, 뿌리, 글, 쉼 = 1500) {
  const ok = await p.evaluate(({ 뿌리, 글 }) => {
    document.querySelectorAll('[data-synk5]').forEach((e) => e.removeAttribute('data-synk5'));
    const re = new RegExp(글, 'i'), 안 = [...document.querySelectorAll(뿌리)].filter((e) => e.getClientRects().length);
    const b = 안.flatMap((r) => [...r.querySelectorAll('button, [role=button], [role=menuitem], ytd-menu-service-item-renderer, ytcp-button, div[tabindex], a, span')])
      .find((x) => x.getClientRects().length && re.test((x.innerText || '').trim()));
    if (!b) return false;
    b.scrollIntoView({ block: 'center' }); b.setAttribute('data-synk5', 't'); return true;
  }, { 뿌리, 글 });
  if (ok) { await p.click('[data-synk5="t"]', { timeout: 8000 }); await p.waitForTimeout(쉼); }
  return ok;
}
async function 누르기(p, sel, 쉼 = 1000) {
  const ok = await p.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; e.scrollIntoView({ block: 'center' }); e.click(); return true; }, sel);
  if (!ok) throw new Error('단추 없음: ' + sel);
  await p.waitForTimeout(쉼);
}
async function 글넣기(p, sel, 글) {
  await p.click(sel, { timeout: 15000 });
  await p.keyboard.press('ControlOrMeta+a'); await p.keyboard.press('Backspace');
  const 줄 = 글.split('\n');
  for (let i = 0; i < 줄.length; i += 1) {
    if (줄[i]) await p.keyboard.insertText(줄[i]);
    if (i < 줄.length - 1) await p.keyboard.press('Enter');
    await p.waitForTimeout(120);
  }
  await p.waitForTimeout(1000);
  const 본 = await p.evaluate((s) => document.querySelector(s)?.innerText || '', sel), 맞춤 = (s) => s.replace(/[\s\u200b\ufeff]+/g, '');
  if (맞춤(본) !== 맞춤(글)) throw new Error('넣은 글이 원고와 다름');
}
async function 기다리기(p, fn, arg, 횟수, 이름) {
  for (let k = 0; k < 횟수; k += 1) { const v = await p.evaluate(fn, arg); if (v) return v; await p.waitForTimeout(2000); }
  throw new Error('기다리다 멈춤: ' + 이름);
}
/** 캡션 비교용 정규화: NFC, 줄바꿈 통일, 줄바꿈 없는 공백은 공백으로, 폭 없는 글자와 이모지 변형 선택자는 지우고, 공백은 하나로. */
function 캡션정규화(s) {
  return String(s || '').normalize('NFC').replace(/\r\n?/g, '\n').replace(/[ ​﻿️]/g, (c) => (c === ' ' ? ' ' : '')).replace(/\s+/g, ' ').trim();
}
/**
 * 전용 캡션 요소에서 읽은 전체 캡션이 목표 캡션과 정규화 뒤 정확히 같을 때만 참이다.
 * 화면 전체 글에서 부분으로 찾지 않는다(「#EP06 #teaser」는 「#EP06」 캡션이 아니다).
 */
function 캡션맞음(후보캡션, 목표캡션) {
  const a = 캡션정규화(후보캡션), b = 캡션정규화(목표캡션);
  return Boolean(b) && a === b;
}
/**
 * X 본문 비교용 정규화. 원고와 화면 양쪽에 똑같이 쓴다. 웹 주소는 프로토콜을 떼고 호스트만 소문자로, 경로 끝 /만 지운다.
 * 프로토콜도 경로도 없는 낱말(README.md)은 주소로 보지 않고 그대로 둔다. 뒤에 붙은 문장부호는 주소에 넣지 않는다.
 */
function X본문정리(s) {
  return 캡션정규화(String(s || '').replace(/(?<![@/\w.])(https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(\/[^\s"'`<>「」.,!?;:)]*)?/gi,
    (m, 프로토콜, 호스트, 경로) => (!프로토콜 && 경로 === undefined ? m : 호스트.toLowerCase() + (경로 || '').replace(/\/+$/, ''))));
}
/**
 * 브랜드 채널을 바꾼다. 합성 click()은 전환이 빠질 때가 있어 표시를 달고 실제로 누른 뒤, 유튜브 계정 화면에 닿았는지 본다(로그인 화면으로 튕긴 것은 전환이 아니다).
 * 채널ID를 주면 Studio 루트를 먼저 열어 세션을 맞춘다. 곧바로 하위 주소로 가면 이전 채널 세션이 남아 권한 오류가 난다.
 * 본문 글을 정규식으로 훑지 않는다(영상 제목이 「Access Denied」여도 정상 화면이고, 권한 오류 문구는 언어와 표현이 바뀐다).
 * 대신 화면이 그려 낸 것을 양성 증거로 본다. 네 가지가 모두 참일 때만 전환된 것이다.
 * ① 주소가 정확히 studio.youtube.com/channel/<id>(루트로 들어갔으니 대시보드 경로만 허용) ② 채널 대시보드(ytcd-channel-dashboard)가 보임
 * ③ 대시보드 카드 열(ytcd-card-column)이 하나 이상 보이고, 그 안에 면적이 있고 글이 비지 않은 카드 자식(ytcd-card-column > *)이 하나 이상 있음
 * ④ 왼쪽 탐색 서랍(ytcp-navigation-drawer)에 그 채널 하위 주소 링크가 하나 이상 있음.
 * 오류 화면 요소가 보이면 실패다. 권한 오류나 빈 로딩 화면에는 대시보드 카드가 그려지지 않는다(빈 카드 열 틀만 있는 것도 통과시키지 않는다).
 */
async function 유튜브전환(p, 핸들, 채널ID = null) {
  await 가기(p, 'https://www.youtube.com/channel_switcher?next=%2Faccount', 4000);
  await 기다리기(p, (h) => {
    document.querySelectorAll('[data-synk5-sw]').forEach((e) => e.removeAttribute('data-synk5-sw'));
    const r = [...document.querySelectorAll('ytd-account-item-renderer')].find((e) => (e.innerText || '').split(/\s+/).includes(h));
    if (!r) return false;
    const b = r.querySelector('tp-yt-paper-icon-item') || r;
    b.setAttribute('data-synk5-sw', '1'); b.scrollIntoView({ block: 'center' }); return true;
  }, 핸들, 10, '채널 전환 ' + 핸들);
  await p.click('[data-synk5-sw="1"]', { timeout: 15000 });
  await p.waitForTimeout(5000);
  await 기다리기(p, () => { const u = new URL(location.href); return u.origin === 'https://www.youtube.com' && u.pathname.replace(/\/$/, '') === '/account'; }, null, 10, '채널 전환 뒤 계정 화면 도착 ' + 핸들);
  if (!채널ID) return;
  await 가기(p, 'https://studio.youtube.com/', 5000);
  try {
    await 기다리기(p, ({ id, 선 }) => {
      const u = new URL(location.href), 길 = '/channel/' + id;
      if (u.hostname !== 'studio.youtube.com' || u.pathname.replace(/\/$/, '') !== 길) return false;
      const 보임 = (e) => {
        if (!e || !e.getClientRects().length || typeof e.getBoundingClientRect !== 'function') return false;
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };
      if ([...document.querySelectorAll(선.스튜디오오류)].some(보임)) return false;
      if (![...document.querySelectorAll(선.스튜디오대시보드)].some(보임)) return false;
      const 카드있음 = (열) => [...(열.children || [])].some((c) => 보임(c) && String(c.innerText || c.textContent || '').replace(/\s+/g, '') !== '');
      if (![...document.querySelectorAll(선.스튜디오카드)].some((열) => 보임(열) && 카드있음(열))) return false;
      return [...document.querySelectorAll(선.스튜디오서랍)].some((nav) => [...nav.querySelectorAll('a[href]')].some((x) => {
        try { const v = new URL(x.getAttribute('href'), 'https://studio.youtube.com'); return v.hostname === 'studio.youtube.com' && v.pathname.startsWith(길 + '/'); } catch { return false; }
      }));
    }, { id: 채널ID, 선: 유튜브선택자 }, 10, 'Studio 채널 ' + 핸들);
  } catch { throw new Error('YouTube Studio 채널 전환을 확인하지 못함: ' + 핸들); }
}
async function 유튜브올리기(p, a, S) {
  await 유튜브전환(p, a.핸들, a.채널ID);
  await 가기(p, 'https://studio.youtube.com/channel/' + a.채널ID + '/videos/upload?d=ud', 6000);
  if (!(await p.evaluate((id) => location.href.includes(id) && !!document.querySelector('input[type=file]'), a.채널ID))) throw new Error('업로드 화면의 채널이 다름');
  await p.setInputFiles('input[type="file"]', [a.영상]);
  await p.waitForSelector('#title-textarea #textbox', { timeout: 90000 });
  await p.waitForTimeout(3000);
  await 글넣기(p, '#title-textarea #textbox', a.제목);
  await 글넣기(p, '#description-textarea #textbox', a.설명);
  const 고르기 = async (n) => {
    const sel = 'tp-yt-paper-radio-button[name="' + n + '"]';
    await 누르기(p, sel);
    if (!(await p.evaluate((s) => document.querySelector(s)?.getAttribute('aria-checked') === 'true', sel))) throw new Error('고르지 못함: ' + n);
  };
  await 고르기('VIDEO_MADE_FOR_KIDS_NOT_MFK');
  await 누르기(p, '#toggle-button');
  await 고르기('VIDEO_HAS_ALTERED_CONTENT_YES');
  for (let i = 0; i < 3; i += 1) await 누르기(p, '#next-button', 1800);
  await 고르기('PUBLIC');
  const id = await 기다리기(p, () => {
    const 진행 = document.querySelector('ytcp-video-upload-progress')?.innerText || '', 끝 = document.querySelector('#done-button');
    const 주소 = [...document.querySelectorAll('ytcp-uploads-dialog a[href]')].map((x) => /(?:youtu\.be\/|shorts\/|[?&]v=)([\w-]{11})/.exec(x.href)?.[1]).find(Boolean);
    return 끝 && !끝.hasAttribute('disabled') && 끝.getAttribute('aria-disabled') !== 'true' && !/업로드 중|Uploading/i.test(진행) && 주소;
  }, null, 120, '유튜브 업로드');
  S.게시물ID = id; S.주소 = 'https://www.youtube.com/shorts/' + id; S.누름 = true;
  await 누르기(p, '#done-button', 8000);
}
async function 인스타올리기(p, a, S) {
  const 프로필 = 'https://www.instagram.com/synkpulse/', 닫기 = () => 글누르기(p, '[role=dialog]', '^(Not Now|나중에 하기)$', 1000);
  const 릴스 = () => p.evaluate(() => [...document.querySelectorAll('a[href*="/reel/"]')].map((x) => /\/reel\/([\w-]+)/.exec(x.href)?.[1]).filter(Boolean));
  await 가기(p, 프로필, 7000); await 닫기();
  if (!(await p.evaluate(() => /Edit profile|프로필 편집/.test(document.body.innerText)))) throw new Error('@synkpulse 로그인이 아님');
  await 가기(p, 프로필 + 'reels/', 6000);
  const 앞 = await 릴스();
  await 가기(p, 'https://www.instagram.com/', 6000); await 닫기();
  await 누르기(p, 'a:has(svg[aria-label="New post"]), a:has(svg[aria-label="새로운 게시물"]), [role=button]:has(svg[aria-label="New post"])', 2200);
  await 글누르기(p, 'body', '^(Post|게시물)$');
  await p.waitForSelector('[role=dialog] input[type=file]', { state: 'attached', timeout: 25000 });
  await p.setInputFiles('[role="dialog"] input[type="file"]', [a.영상]);
  await 기다리기(p, () => /Crop|자르기|shared as reels|릴스로 공유/i.test([...document.querySelectorAll('[role=dialog]')].map((d) => d.innerText).join(' ')), null, 60, '인스타그램 영상 읽기');
  await 글누르기(p, '[role=dialog]', '^(OK|확인)$');
  await 누르기(p, '[role=dialog] :is(button, [role=button]):has(svg[aria-label="Select crop"], svg[aria-label="자르기 선택"])');
  if (!(await 글누르기(p, '[role=dialog]', '^(Original|원본)$'))) throw new Error('Original 비율을 고르지 못함');
  for (let i = 0; i < 2; i += 1) {
    if (i === 1 && a.커버) { // 편집 화면의 커버 칸. 칸이 없으면 영상 첫 장면을 쓴다
      S.커버 = await p.evaluate(() => { const f = [...document.querySelectorAll('[role=dialog] input[type=file]')].find((x) => /image/.test(x.accept) && !/video/.test(x.accept)); f?.setAttribute('data-synk5c', '1'); return !!f; });
      if (S.커버) { await p.setInputFiles('[data-synk5c]', [a.커버]); await p.waitForTimeout(3000); }
    }
    if (!(await 글누르기(p, '[role=dialog]', '^(Next|다음)$', 3500))) throw new Error('다음 단추 없음');
  }
  await 글넣기(p, '[role=dialog] [contenteditable][aria-label]', a.캡션);
  /** 스위치를 삼값으로 읽는다. 켬 · 꺼짐을 확실히 읽지 못한 스위치는 null이며 꺼짐으로 보지 않는다. */
  const 스위치 = (바꿈) => p.evaluate((바꿈) => {
    const 스위치들 = 'input[role=switch], input[type=checkbox], [role=switch]';
    const d = [...document.querySelectorAll('[role=dialog]')].pop();
    const 글 = (e) => String(e?.innerText ?? e?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const 속성 = (e, k) => (typeof e?.getAttribute === 'function' ? String(e.getAttribute(k) ?? '').trim() : '');
    const 아이디로 = (id) => (typeof document.getElementById === 'function' ? document.getElementById(id) : document.querySelector('[id="' + id.replace(/["\\]/g, '\\$&') + '"]'));
    /** 스위치 자신의 접근성 이름. 하나라도 나오면 그 이름만 쓰고 위로 올라가지 않는다. */
    const 스위치이름 = (s) => {
      const 이름표 = 속성(s, 'aria-label');
      if (이름표) return 이름표;
      const 연결 = 속성(s, 'aria-labelledby');
      if (연결) { const t = 연결.split(/\s+/).map((id) => 글(아이디로(id))).filter(Boolean).join(' '); if (t) return t; }
      if (s.id) { const t = 글(document.querySelector('label[for="' + String(s.id).replace(/["\\]/g, '\\$&') + '"]')); if (t) return t; }
      const 감싼 = typeof s.closest === 'function' ? s.closest('label') : null;
      if (감싼 && typeof 감싼.querySelectorAll === 'function' && 감싼.querySelectorAll(스위치들).length === 1) { const t = 글(감싼); if (t) return t; }
      return '';
    };
    /**
     * 허용 목록. 이름 전체가 이 모양일 때만 ai · fb로 본다. 그 밖의 문구(안내 · 미리 보기 · 댓글 등)는 어떤 언어든 other다.
     * Facebook 행은 「Share to Facebook」류이거나 「<이름> Facebook · <공개 범위>」 한 줄이어야 한다.
     */
    const AI이름 = /^(?:Add AI label|AI 레이블 추가|AI 라벨 추가|AI 레이블|AI 라벨)$/i;
    const FB이름 = /^(?:Share to Facebook|Facebook에 공유|Facebook|페이스북|[^\r\n]{1,40}\bFacebook\b\s*[·•\-|]\s*(?:Friends|Public|Only me|Custom|친구|전체 공개|나만 보기|사용자 지정))$/i;
    const 금지말 = /댓글|comment|미리\s*보기|preview/i;
    const 분류 = (이름) => {
      const 줄들 = String(이름 || '').split('\n').map((x) => x.replace(/[ \t\f\v\u00a0]+/g, ' ').trim()).filter(Boolean);
      if (줄들.length === 1 && AI이름.test(줄들[0])) return 'ai';
      // 첫 줄이 AI 레이블이고 둘째 줄이 그 공식 보조 설명(AI를 말하고 댓글 · 미리 보기 · Facebook을 말하지 않음)인 두 줄만 더 받는다
      if (줄들.length === 2 && AI이름.test(줄들[0]) && 줄들[1].length <= 200 && /\bAI\b/.test(줄들[1]) && !금지말.test(줄들[1]) && !/facebook|페이스북/i.test(줄들[1])) return 'ai';
      if (줄들.length === 1 && FB이름.test(줄들[0]) && !금지말.test(줄들[0])) return 'fb';
      return 'other';
    };
    /** 자기 이름이 비었을 때만 위로 두 단계까지. 그 상자에 스위치가 정확히 하나이고, 상자의 전체 글(첫 줄만 자르지 않음)이 허용 목록에 맞아야 그 이름을 쓴다. */
    const 행분류 = (s) => {
      let q = s;
      for (let k = 0; k < 2 && (q = q.parentElement); k += 1) {
        const 전체 = String(q.innerText ?? q.textContent ?? '').trim();
        if (!전체) continue;
        const 수 = typeof q.querySelectorAll === 'function' ? q.querySelectorAll(스위치들).length : 0;
        return 수 === 1 ? 분류(전체) : 'other';
      }
      return 'other';
    };
    return [...(d?.querySelectorAll(스위치들) || [])].map((s) => {
      const 자기이름 = 스위치이름(s);
      const 종류 = 자기이름 ? 분류(자기이름) : 행분류(s); // 자기 이름이 있으면 위로 올라가지 않는다
      const 읽기 = () => (s.matches('input') ? (typeof s.checked === 'boolean' ? s.checked : null)
        : s.getAttribute('aria-checked') === 'true' ? true
          : s.getAttribute('aria-checked') === 'false' ? false : null);
      if (바꿈 && ((종류 === 'ai' && 읽기() === false) || (종류 === 'fb' && 읽기() === true))) s.click(); // other는 무엇인지 모르므로 건드리지 않는다
      return { 종류, 켬: 읽기() };
    });
  }, 바꿈);
  /** AI 표시 스위치 하나가 확실히 켜져 있고 Facebook 스위치 하나가 확실히 꺼져 있을 때만 통과한다. 못 읽거나 없으면 공유하지 않는다. */
  const 스위치확인 = (본) => {
    const ai들 = 본.filter((s) => s.종류 === 'ai'), fb들 = 본.filter((s) => s.종류 === 'fb');
    if (!(ai들.length === 1 && ai들[0].켬 === true)) throw new Error('Add AI label을 켜지 못함');
    if (fb들.length !== 1) throw new Error('Facebook 공유 상태를 확인하지 못함(실수 공유 방지)');
    if (fb들[0].켬 !== false) throw new Error('Facebook 공유를 끄지 못함');
  };
  // 접힌 고급 설정과 「다른 앱에 공유」를 펼치고 창을 끝까지 내려 Facebook 스위치까지 그려지게 한다
  if (!(await 스위치(false)).some((s) => s.종류 === 'ai')) await 글누르기(p, '[role=dialog]', '^(Advanced settings|고급 설정)$');
  if (!(await 스위치(false)).some((s) => s.종류 === 'fb')) await 글누르기(p, '[role=dialog]', '^(Share to|다른 앱에 공유)$');
  await p.evaluate(() => {
    const d = [...document.querySelectorAll('[role=dialog]')].pop();
    for (const e of d ? [d, ...d.querySelectorAll('div')] : []) if (e.scrollHeight > e.clientHeight) e.scrollTop = e.scrollHeight;
  });
  await p.waitForTimeout(1000);
  await 스위치(true); await p.waitForTimeout(1500);
  스위치확인(await 스위치(false));
  스위치확인(await 스위치(false)); // 공유 단추를 누르기 바로 전에 한 번 더 읽는다
  S.facebook상태 = '꺼짐';
  S.누름 = true;
  if (!(await 글누르기(p, '[role=dialog]', '^(Share|공유하기)$'))) { S.누름 = false; throw new Error('공유 단추 없음'); }
  await 기다리기(p, () => /has been shared|공유되었습니다/i.test(document.body.innerText), null, 90, '인스타그램 공유');
  await 가기(p, 프로필 + 'reels/', 8000);
  // 올리기 전 목록에 없던 릴스만 본다. 작성자가 @synkpulse이고 전용 캡션 요소 하나의 전체 글이 원고와 같아야 한다
  const 새목록 = [...new Set(await 릴스())].filter((x) => !앞.includes(x)), 맞는 = [];
  for (const id of 새목록) {
    await 가기(p, 프로필 + 'reel/' + id + '/', 6000);
    await 글누르기(p, 'article', '^(?:…\\s*)?(more|더 보기)$', 1000); // 접힌 캡션을 펼쳐 전체를 읽는다
    const 캡션글 = await p.evaluate(() => {
      const 작성자 = [...document.querySelectorAll('article a[href="/synkpulse/"], article a[href="https://www.instagram.com/synkpulse/"]')].some((x) => x.getClientRects().length);
      const els = [...document.querySelectorAll('article h1')];
      if (!작성자 || els.length !== 1) return null;
      return els[0].innerText || '';
    });
    if (캡션글 != null && 캡션맞음(캡션글, a.캡션)) 맞는.push(id);
  }
  if (맞는.length === 1) { S.게시물ID = 맞는[0]; S.주소 = 프로필 + 'reel/' + 맞는[0] + '/'; } // 0건이나 2건 이상이면 비워 두어 확인필요로 남긴다
}
async function 엑스올리기(p, a, S) {
  const 칸 = '[data-testid="tweetTextarea_0"]', 파일 = 'input[data-testid="fileInput"]';
  const 보이는ID = () => p.evaluate(() => [...document.querySelectorAll('article[data-testid="tweet"] a[href*="/status/"]')].map((x) => /\/status\/(\d+)/.exec(x.getAttribute('href'))?.[1]).filter(Boolean));
  /**
   * 주소의 도메인과 경로까지 포함한 본문 전체가 같은 새 글만 찾는다. 원고와 화면 양쪽을 X본문정리 하나로 똑같이 맞춘다.
   * 같은 글이 화면에 두 번 보여도(고정 글) ID로 한 번만 센다. 서로 다른 후보가 둘 이상이면 고르지 않는다.
   * 부모ID가 있으면 부모 아래 후보마다 그 글 화면을 열어 바로 위 글이 부모인지 본다. 직속 답글이 하나일 때만 돌려준다.
   */
  const 글찾기 = async (글, 제외ID, 부모ID) => {
    const 목표 = X본문정리(글);
    // 다섯 번 다시 보는 동안 한 번이라도 서로 다른 후보가 둘 이상 보였으면 뒤에 하나만 남아도 고르지 않는다(예약 글이 늦게 사라지는 경우)
    // 처음 하나가 보여도 바로 고르지 않고 한 번 더 본다. [예약 글] 다음에 [예약 글, 이번 글]로 늦게 나타나는 경우를 잡는다
    const 누적후보 = new Set();
    let 발견 = false;
    const 판정 = () => {
      if (누적후보.size > 1) return null; // 모호하면 아무 글도 고르지 않는다
      if (누적후보.size !== 1) return undefined;
      if (!발견) { 발견 = true; return undefined; } // 첫 발견 뒤 최소 한 번 더 확인한다
      return [...누적후보][0];
    };
    for (let k = 0; k < 5; k += 1) {
      await 가기(p, 부모ID ? 'https://x.com/synk_pulse/status/' + 부모ID : 'https://x.com/synk_pulse', 6000);
      const 본글들 = await p.evaluate(({ 부모ID }) => {
        // X는 주소를 t.co 링크로 감싸 보여 준다. 링크는 title이나 보이는 글에서 도메인과 경로를 읽고, 말줄임(…)만 보이면 비교하지 않는다
        const 말줄임 = '\u0000말줄임\u0000';
        const 읽기 = (e) => [...(e?.childNodes || [])].map((c) => {
          if (c.nodeType === 3) return c.data;
          if (c.nodeName === 'IMG') return c.alt || '';
          if (c.nodeName === 'BR') return '\n';
          if (c.nodeName === 'A' && /^https?:/i.test(c.getAttribute('href') || '')) {
            const 전체 = c.getAttribute('title'), 보임 = String(c.textContent || '').trim();
            return 전체 || (/…$/.test(보임) ? 말줄임 : 보임);
          }
          return 읽기(c);
        }).join('');
        const 글ID = (t) => [...t.querySelectorAll('a[href*="/status/"]')].map((x) => /^\/synk_pulse\/status\/(\d+)$/.exec(x.getAttribute('href'))?.[1]).find(Boolean);
        const 글들 = [...document.querySelectorAll('article[data-testid="tweet"]')], 부모자리 = 부모ID ? 글들.findIndex((t) => 글ID(t) === 부모ID) : -1;
        if (부모ID && 부모자리 < 0) return [];
        return 글들.slice(부모자리 + 1).map((t) => ({ id: 글ID(t), 본문: 읽기(t.querySelector('[data-testid="tweetText"]')) })).filter((x) => x.id && !x.본문.includes(말줄임));
      }, { 부모ID: 부모ID || null });
      const 고유후보 = [...new Set(본글들.filter((x) => !제외ID.includes(x.id) && X본문정리(x.본문) === 목표).map((x) => x.id))];
      if (!부모ID) {
        for (const id of 고유후보) 누적후보.add(id);
        const 답 = 판정();
        if (답 !== undefined) return 답;
        continue;
      }
      const 직속 = [];
      for (const id of 고유후보) {
        await 가기(p, 'https://x.com/synk_pulse/status/' + id, 5000);
        const 맞음 = await p.evaluate(({ id, 부모ID }) => {
          const 글ID = (t) => [...t.querySelectorAll('a[href*="/status/"]')].map((x) => /^\/synk_pulse\/status\/(\d+)$/.exec(x.getAttribute('href'))?.[1]).find(Boolean);
          const 글들 = [...document.querySelectorAll('article[data-testid="tweet"]')], 자리 = 글들.findIndex((t) => 글ID(t) === id);
          return 자리 > 0 && 글ID(글들[자리 - 1]) === 부모ID;
        }, { id, 부모ID });
        if (맞음) 직속.push(id);
      }
      for (const id of 직속) 누적후보.add(id);
      const 답 = 판정(); // 모호하면 아무 글에도 이어 달지 않는다
      if (답 !== undefined) return 답;
    }
    return null; // 추가 확인을 못 했거나 끝까지 못 찾았다
  };
  /**
   * 게시 단추를 누르기 바로 전에 CreateTweet 응답을 듣기 시작해 이번 제출이 만든 글의 rest_id와 부모(in_reply_to_status_id_str)를 모은다.
   * 누르기 전에 붙이므로 그 전의 글(예약 글 등)은 섞이지 않는다. 페이지가 듣기를 지원하지 않으면 null이다(화면에서 찾는다).
   */
  const 응답듣기 = () => {
    if (typeof p.on !== 'function') return null;
    const 모음 = [], 대기 = [];
    const 듣기 = (res) => {
      let 주소 = '';
      try { 주소 = String(typeof res?.url === 'function' ? res.url() : res?.url || ''); } catch { return; }
      if (!/\/CreateTweet(?:[/?#]|$)/.test(주소)) return;
      대기.push((async () => {
        try {
          const j = await res.json(), r = j?.data?.create_tweet?.tweet_results?.result, 글 = r?.rest_id ? r : r?.tweet;
          const id = 글?.rest_id != null ? String(글.rest_id) : null;
          if (id && /^\d+$/.test(id)) 모음.push({ id, 부모: 글?.legacy?.in_reply_to_status_id_str != null ? String(글.legacy.in_reply_to_status_id_str) : null });
          else 모음.push({ id: null, 부모: null }); // 응답은 왔는데 ID를 못 읽었다
        } catch { 모음.push({ id: null, 부모: null }); }
      })());
    };
    p.on('response', 듣기);
    return {
      끝: async () => {
        await Promise.allSettled(대기);
        try { (p.off || p.removeListener)?.call(p, 'response', 듣기); } catch { /* 이미 닫혔다 */ }
        return 모음;
      },
    };
  };
  /**
   * 응답에서 이번 글 ID를 정한다. 응답이 없으면 undefined(화면에서 찾는다).
   * 응답이 있으면 화면으로 넘어가지 않는다: ID가 정확히 하나이고, 첫 글은 부모가 없고 답글은 부모가 앞 글과 같을 때만 그 ID, 아니면 null.
   */
  const 응답ID = (모음, 부모ID) => {
    if (!모음?.length) return undefined;
    if (모음.some((x) => !x.id)) return null;
    const ids = [...new Set(모음.map((x) => x.id))];
    if (ids.length !== 1) return null;
    const 그글 = 모음.find((x) => x.id === ids[0]);
    return (부모ID ? 그글.부모 === String(부모ID) : 그글.부모 == null) ? ids[0] : null;
  };
  const 올리기 = async (글, 첨부) => {
    await p.waitForSelector(칸, { timeout: 25000 });
    if (첨부) {
      await p.waitForSelector(파일, { state: 'attached', timeout: 20000 });
      await p.setInputFiles(파일, [첨부]);
      await 기다리기(p, () => { const t = document.querySelector('[data-testid="attachments"]'); return !!t && !!t.querySelector('video, img') && !/Uploading|Processing|업로드 중|처리 중/i.test(t.innerText); }, null, 90, 'X 첨부');
    }
    await 글넣기(p, 칸, 글);
    if (첨부) {
      await 누르기(p, '[data-testid="contentDisclosureButton"]', 1800);
      const ai = () => p.evaluate(() => {
        const d = [...document.querySelectorAll('[role=dialog]')].pop();
        for (const b of d?.querySelectorAll('input[type=checkbox], [role=switch], [role=checkbox]') || []) {
          let q = b, t = '';
          while (!t && (q = q.parentElement)) t = (q.innerText || '').trim();
          if (/Made with AI|AI로 제작/i.test(t) && !/Paid partnership/i.test(t)) { b.setAttribute('data-synk5ai', '1'); return b.matches('input') ? b.checked : b.getAttribute('aria-checked') === 'true'; }
        }
        return null;
      });
      if ((await ai()) === false) await 누르기(p, '[data-synk5ai]');
      if ((await ai()) !== true) throw new Error('Made with AI를 켜지 못함');
      if (!(await 글누르기(p, '[role=dialog]', '^(Done|Save|완료|저장)$'))) await 누르기(p, '[role=dialog] [data-testid="app-bar-close"]');
    }
    const 단추 = await p.evaluate(() => ['tweetButtonInline', 'tweetButton'].map((i) => '[data-testid="' + i + '"]').find((s) => { const b = document.querySelector(s); return b && !b.disabled && b.getAttribute('aria-disabled') !== 'true'; }));
    if (!단추) throw new Error('게시 단추가 꺼져 있음');
    const 들음 = 응답듣기();
    S.누름 = true;
    try { await 누르기(p, 단추, 7000); } finally { if (들음) 들음.모음 = await 들음.끝(); }
    return 들음?.모음 ?? null;
  };
  await 가기(p, 'https://x.com/home', 5000);
  if ((await p.evaluate(() => document.querySelector('a[data-testid="AppTabBar_Profile_Link"]')?.getAttribute('href'))) !== '/synk_pulse') throw new Error('@synk_pulse 로그인이 아님');
  await 가기(p, 'https://x.com/synk_pulse', 5000);
  await p.waitForSelector('article[data-testid="tweet"]', { timeout: 15000 }).catch(() => {});
  const 앞ID = await 보이는ID();
  await 가기(p, 'https://x.com/home', 5000);
  const 첫응답 = await 올리기(a.글[0], a.영상), 첫응답ID = 응답ID(첫응답, null);
  const id = 첫응답ID !== undefined ? (앞ID.includes(첫응답ID) ? null : 첫응답ID) : await 글찾기(a.글[0], 앞ID, null);
  if (!id) throw new Error('올린 첫 글을 찾지 못함');
  S.게시물ID = id; S.주소 = 'https://x.com/synk_pulse/status/' + id;
  앞ID.push(id);
  let 앞글 = id;
  for (const 글 of a.글.slice(1)) {
    await 가기(p, 'https://x.com/synk_pulse/status/' + 앞글, 5000);
    앞ID.push(...await 보이는ID());
    const 답응답 = await 올리기(글, a.커버), 답응답ID = 응답ID(답응답, 앞글);
    const 답 = 답응답ID !== undefined ? (앞ID.includes(답응답ID) ? null : 답응답ID) : await 글찾기(글, 앞ID, 앞글);
    if (!답) throw new Error('답글을 찾지 못함');
    S.답글주소 = S.답글주소 || 'https://x.com/synk_pulse/status/' + 답; 앞ID.push(답); 앞글 = 답;
  }
}
async function 틱톡올리기(p, a, S) {
  const 목록 = async () => {
    await 가기(p, 'https://www.tiktok.com/tiktokstudio/content?lang=en', 9000);
    return p.evaluate(() => {
      const 번호 = (x) => /\/video\/(\d+)/.exec(x.href)?.[1], 본 = new Map();
      for (const x of document.querySelectorAll('a[href*="/video/"]')) {
        const id = 번호(x);
        if (!id || 본.has(id)) continue;
        let q = x; // 다른 영상이 섞이기 직전까지 넓힌 칸이 이 영상의 줄이다
        while (q.parentElement && [...q.parentElement.querySelectorAll('a[href*="/video/"]')].every((y) => 번호(y) === id) && q.parentElement !== document.body) q = q.parentElement;
        본.set(id, q.innerText || '');
      }
      return [...본].map(([id, text]) => ({ id, text }));
    });
  };
  const 앞 = (await 목록()).map((item) => item.id);
  const 누구 = await p.evaluate(async () => (await (await fetch('https://www.tiktok.com/passport/web/account/info/', { credentials: 'include' })).json())?.data?.username).catch(() => null);
  if (누구 !== 'synkpulse') throw new Error('틱톡 @synkpulse 로그인이 아님');
  await 가기(p, 'https://www.tiktok.com/tiktokstudio/upload?from=upload&lang=en', 6000);
  await p.waitForSelector('input[type=file]', { state: 'attached', timeout: 40000 });
  await p.setInputFiles('input[type="file"]', [a.영상]);
  await 기다리기(p, () => /Uploaded|업로드됨|업로드 완료/.test(document.body.innerText) && !!document.querySelector('div.public-DraftEditor-content'), null, 120, '틱톡 업로드');
  await 글누르기(p, '[role=dialog], .TUXModal', '^(Cancel|취소|Got it)$');
  await 글넣기(p, 'div.public-DraftEditor-content', a.캡션);
  await 글누르기(p, 'body', '^(Show more|더 보기|자세히 보기)$');
  const ai = (켜기) => p.evaluate((켜기) => {
    const 칸 = 'input.Switch__input, input[type=checkbox]';
    const r = [...document.querySelectorAll('*')].filter((x) => x.children.length < 6 && /AI-generated content|AI 생성 콘텐츠/.test(x.innerText || '') && x.querySelector(칸)).sort((x, y) => x.innerText.length - y.innerText.length)[0];
    const i = r?.querySelector(칸);
    if (i && 켜기 && !i.checked) (i.closest('label') || i).click();
    return !!i?.checked;
  }, 켜기);
  await ai(true); await p.waitForTimeout(1500);
  await 글누르기(p, '[role=dialog], .TUXModal', '^(Turn on|켜기)$');
  if (!(await ai(false))) throw new Error('AI 생성 콘텐츠를 켜지 못함');
  const 공개칸 = (고르기) => p.evaluate((고르기) => {
    const 보임 = (e) => e.getClientRects().length > 0, 값들 = /^(Everyone|모든 사람|Public|전체 공개|Friends|친구|Only you|Only me|나만 보기)/i, 공개 = /^(Everyone|모든 사람|Public|전체 공개)$/i;
    const 글 = (e) => ((e.matches('select') ? e.selectedOptions[0]?.text : e.innerText) || '').trim().split('\n')[0].trim();
    // 시청 범위 칸 안에서만 찾는다. 바로 옆 댓글 · 듀엣 권한의 Everyone을 시청 범위로 읽지 않게 다른 설정이 섞인 상자에는 올라가지 않는다
    const 고르개 = '[role=combobox], [role=button], button, select', 다른설정 = /Allow users to|Comments?|Duet|Stitch|AI-generated|AI 생성|댓글|듀엣|이어찍기/i;
    const 안에서 = (q) => [...q.querySelectorAll(고르개)].find((e) => 보임(e) && 값들.test(글(e))) || null;
    const 전용 = document.querySelector('[data-e2e="video_visibility_select"]');
    let 칸 = null;
    if (전용 && 보임(전용)) 칸 = 안에서(전용) || (값들.test(글(전용)) ? 전용 : null);
    else {
      const 레이블 = [...document.querySelectorAll('*')].find((x) => 보임(x) && !x.children?.length && /^(Who can watch this video|Who can view this video|이 동영상을 볼 수 있는 사람)\s*:?$/i.test((x.innerText || '').trim()));
      if (!레이블) return null;
      for (let q = 레이블, 단계 = 0; 단계 < 3 && !칸 && q.parentElement; 단계 += 1) {
        q = q.parentElement;
        if (다른설정.test(q.innerText || '')) break;
        칸 = 안에서(q);
      }
    }
    if (!칸) return null;
    document.querySelectorAll('[data-synk5v]').forEach((e) => e.removeAttribute('data-synk5v'));
    칸.setAttribute('data-synk5v', '1');
    if (고르기 && 칸.matches('select')) {
      const o = [...칸.options].find((x) => 공개.test(x.text.trim()));
      if (o) { 칸.value = o.value; 칸.dispatchEvent(new Event('change', { bubbles: true })); }
    }
    return { 전체: 공개.test(글(칸)), 셀렉트: 칸.matches('select') };
  }, 고르기);
  let 범위 = await 공개칸(false);
  if (범위 && !범위.전체) {
    if (범위.셀렉트) await 공개칸(true);
    else {
      await p.click('[data-synk5v]', { timeout: 8000 }); await p.waitForTimeout(1500);
      const 있음 = await p.evaluate(() => {
        const o = [...document.querySelectorAll('[role=option], [role=menuitem], [role=menuitemradio], [role=listbox] li')].find((e) => e.getClientRects().length && /^(Everyone|모든 사람|Public|전체 공개)$/i.test((e.innerText || '').trim().split('\n')[0].trim()));
        o?.setAttribute('data-synk5o', '1'); return !!o;
      });
      if (있음) await p.click('[data-synk5o]', { timeout: 8000 });
    }
    await p.waitForTimeout(1500);
    범위 = await 공개칸(false);
  }
  if (!범위?.전체) throw new Error('틱톡 공개 범위를 전체 공개로 확인하지 못함');
  S.공개범위 = '전체 공개';
  S.누름 = true;
  await 누르기(p, '[data-e2e="post_video_button"]', 4000);
  if (await p.evaluate(() => [...document.querySelectorAll('[role=dialog], .TUXModal')].some((d) => d.getClientRects().length && /Continue to post|게시를 계속/.test(d.innerText)))) {
    await 글누르기(p, '[role=dialog], .TUXModal', '^(Cancel|취소)$'); S.누름 = false; // 영상 검사가 덜 끝남: 올리지 않고 다음 실행에 맡긴다
    throw new Error('틱톡 콘텐츠 검사가 끝나지 않음');
  }
  await p.waitForTimeout(12000);
  // Studio 목록의 한 줄 요약은 잘릴 수 있다. 올리기 전에 없던 영상만 골라, 그 영상 화면의 작성자와 전용 캡션 요소 하나의 전체 글로만 확정한다
  const 새목록 = [...new Set((await 목록()).map((x) => x.id))].filter((id) => !앞.includes(id)), 맞는 = [];
  for (const id of 새목록) {
    const 주소 = 'https://www.tiktok.com/@synkpulse/video/' + id;
    await 가기(p, 주소, 6000);
    await 글누르기(p, 'body', '^(?:…\\s*)?(more|Show more|더 보기|자세히 보기)$', 1000);
    const 캡션글 = await p.evaluate((id) => {
      let u;
      try { u = new URL(location.href); } catch { return null; }
      if (u.pathname.replace(/\/+$/, '').toLowerCase() !== ('/@synkpulse/video/' + id).toLowerCase()) return null;
      const 작성자들 = [...document.querySelectorAll('[data-e2e="browse-username"], [data-e2e="video-author-uniqueid"]')].map((e) => (e.innerText || '').trim().replace(/^@/, '').toLowerCase()).filter(Boolean);
      if (작성자들.some((x) => x !== 'synkpulse')) return null;
      const els = [...document.querySelectorAll('[data-e2e="browse-video-desc"], [data-e2e="video-desc"]')];
      if (els.length !== 1) return null;
      return els[0].innerText || '';
    }, id);
    if (캡션글 != null && 캡션맞음(캡션글, a.캡션)) 맞는.push({ id, 주소 });
  }
  if (맞는.length === 1) { S.게시물ID = 맞는[0].id; S.주소 = 맞는[0].주소; } // 모호하면 비워 두어 확인필요로 남긴다
}
async function 재생목록넣기(p, a, S) {
  if (!a.playlistId) throw new Error('시즌 설정에 playlistId가 없음');
  await 유튜브전환(p, a.핸들, a.채널ID);
  // 제목이 아니라 playlistId로 연 목록을 읽는다. 화면 아래 추천 영상은 세지 않는다
  const 목록읽기 = async () => {
    await 가기(p, 'https://www.youtube.com/playlist?list=' + a.playlistId, 6000);
    return p.evaluate(({ id, list }) => {
      let 목록맞음 = false;
      try { 목록맞음 = new URL(location.href).searchParams.get('list') === list; } catch { /* 맞지 않음 */ }
      const 있음 = [...document.querySelectorAll('a[href]')].some((x) => {
        let u;
        try { u = new URL(x.href, 'https://www.youtube.com/'); } catch { return false; }
        return (u.searchParams.get('v') === id || u.pathname === '/shorts/' + id) && (u.searchParams.get('list') === list || !!x.closest('ytd-playlist-video-list-renderer, ytd-playlist-video-renderer'));
      });
      // 보이는 목록 머리 안의 제목만 읽는다. 숨은 옛 머리, 화면 다른 곳의 #title · h1, og:title은 보지 않는다
      const 보임 = (e) => e.getClientRects().length > 0;
      const 제목들 = [...new Set([...document.querySelectorAll('ytd-playlist-header-renderer')].filter(보임)
        .flatMap((h) => [...h.querySelectorAll('#title, yt-dynamic-sizing-formatted-string, h1')].filter(보임).map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean)))];
      return { 목록맞음, 있음, 제목들 };
    }, { id: a.게시물ID, list: a.playlistId });
  };
  // Studio에서 무엇이든 고치기 전에, 연 목록이 그 ID인지, 이미 들어 있는지, 그 목록의 제목이 설정과 같은지부터 본다
  const 처음 = await 목록읽기();
  if (!처음.목록맞음) throw new Error('재생목록 화면의 list 값이 설정과 다름: ' + a.playlistId);
  if (처음.있음) { S.이미있음 = true; return; }
  if (처음.제목들.length !== 1 || 처음.제목들[0] !== a.제목) throw new Error('대상 재생목록의 실제 제목이 설정과 다름: ' + a.playlistId);
  await 가기(p, 'https://studio.youtube.com/video/' + a.게시물ID + '/edit', 6000);
  await p.waitForSelector('ytcp-video-metadata-playlists', { timeout: 40000 });
  /**
   * 대화상자의 재생목록 체크칸을 모두 삼값으로 읽고, 칸마다 playlistId를 직접 읽는다. 켬 · 꺼짐을 못 읽은 칸은 null이다.
   * ID는 체크칸 자신의 속성과 Polymer 자료, 그리고 다른 체크칸을 품지 않는 바로 위 항목 요소의 Polymer 자료에서만 읽는다.
   * 형제 · 조상의 목록 링크(a[href*="list="])는 다른 목록의 것일 수 있어 보지 않는다. 둘 이상이 섞이거나 못 찾으면 null이다.
   * 누를ID를 주면 그 ID인 칸이 정확히 하나이고 꺼져 있을 때만 누른다(제목이 아니라 ID로 누른다).
   */
  const 칸읽기 = (누를ID = null) => p.evaluate(({ 대상, 누를ID }) => {
    const 체크칸 = 'ytcp-checkbox-lit', 모양 = /^PL[A-Za-z0-9_-]{8,}$/;
    const 맞는값 = (v) => (typeof v === 'string' && (v === 대상 || 모양.test(v)) ? v : null);
    const 자료값 = (q) => [q?.playlistId, q?.data?.playlistId, q?.__data?.playlistId, q?.__data?.playlist?.playlistId, q?.__data?.item?.playlistId,
      q?.__dataHost?.item?.playlistId, q?.__dataHost?.playlist?.playlistId];
    const 아이디 = (c) => {
      const 본 = new Set(), 넣기 = (v) => { const id = 맞는값(v); if (id) 본.add(id); };
      const 속성 = (n) => (typeof c.getAttribute === 'function' ? c.getAttribute(n) : null);
      for (const v of [속성('data-playlist-id'), 속성('playlist-id'), 속성('data-id'), 속성('value'), ...자료값(c)]) 넣기(v);
      let q = c;
      for (let k = 0; k < 3 && (q = q.parentElement); k += 1) {
        if (typeof q.querySelectorAll !== 'function' || q.querySelectorAll(체크칸).length > 1) break; // 다른 체크칸까지 품은 상자는 이 칸의 항목이 아니다
        for (const v of 자료값(q)) 넣기(v);
      }
      return 본.size === 1 ? [...본][0] : null;
    };
    const 제목 = (c) => { let q = c, t = ''; while (!t && (q = q.parentElement)) t = (q.innerText || '').trim(); return t.split('\n')[0].trim(); };
    const 칸들 = [...document.querySelectorAll('ytcp-playlist-dialog ' + 체크칸)];
    const 목록 = 칸들.map((c) => {
      const 칸 = c.querySelector('[role=checkbox]') || c, v = 칸.getAttribute('aria-checked');
      return { 제목: 제목(c), playlistId: 아이디(c), 켬: v === 'true' ? true : v === 'false' ? false : null };
    });
    let 눌림 = false;
    if (누를ID) {
      const 자리 = 목록.map((x, i) => (x.playlistId === 누를ID ? i : -1)).filter((i) => i >= 0);
      if (자리.length === 1 && 목록[자리[0]].켬 === false) {
        const 칸 = 칸들[자리[0]].querySelector('[role=checkbox]') || 칸들[자리[0]];
        칸.click(); 눌림 = true;
      }
    }
    return { 목록, 눌림 };
  }, { 대상: a.playlistId, 누를ID });
  const 체크들 = async () => (await 칸읽기()).목록;
  const ID모름 = 'Studio 재생목록 항목의 playlistId를 모두 확인하지 못함';
  /** 켜진 칸을 검증된 playlistId로만 모은다. ID를 못 읽은 켜진 칸이 하나라도 있으면 비교하지 않고 멈춘다(제목으로 대신하지 않는다). */
  const 켠것들 = (목록) => {
    const 켠 = 목록.filter((x) => x.켬 === true);
    if (켠.some((x) => !x.playlistId)) throw new Error(ID모름);
    return [...new Set(켠.map((x) => x.playlistId))].sort();
  };
  const 못찾음 = 'Studio 재생목록 다이얼로그에서 대상 playlistId(' + a.playlistId + ')를 확인하지 못함';
  /** 대상 ID인 칸이 정확히 하나여야 고른다. 같은 제목인데 ID가 다르거나 못 읽은 칸이 보이면 기다리지 않고 바로 멈춘다(동명 목록에 저장하지 않는다). */
  const 대상칸 = (목록) => {
    if (목록.some((x) => x.켬 === null)) throw new Error('재생목록 체크 상태를 읽지 못함');
    const 맞는 = 목록.filter((x) => x.playlistId === a.playlistId);
    if (맞는.length > 1) throw new Error('같은 playlistId의 재생목록이 둘 이상이라 고르지 않음: ' + a.playlistId);
    if (맞는.length === 1) {
      if (맞는[0].제목 && a.제목 && 맞는[0].제목 !== a.제목) throw new Error('Studio 재생목록의 제목이 설정과 다름: ' + a.playlistId);
      return 맞는[0];
    }
    if (목록.some((x) => x.제목 === a.제목)) throw new Error(못찾음);
    return null;
  };
  const 열기 = async () => {
    await 누르기(p, 'ytcp-video-metadata-playlists ytcp-dropdown-trigger, ytcp-video-metadata-playlists [role=button], ytcp-video-metadata-playlists', 2500);
    for (let k = 0; k < 8; k += 1) {
      if (대상칸(await 체크들())) {
        await p.waitForTimeout(1500); // 목록이 덜 그려졌을 때 같은 ID가 하나로 보일 수 있어 한 번 더 본다
        const 목록 = await 체크들();
        if (대상칸(목록)) return 목록;
      }
      await p.waitForTimeout(1500);
    }
    throw new Error(못찾음);
  };
  /** 저장이 늦게 반영돼 안 보여도 다시 누르지 않는다. 사람이 확인하게 멈춘다. */
  const 실확인 = async () => {
    for (let k = 0; k < 4; k += 1) {
      const v = await 목록읽기();
      if (v.목록맞음 && v.있음) return;
      await p.waitForTimeout(4000);
    }
    throw new Error('재생목록 화면에서 이 영상을 확인하지 못함(확인필요, 다시 누르지 않음): ' + a.playlistId);
  };
  const 앞 = await 열기();
  const 대상 = 대상칸(앞);
  if (!대상?.playlistId) throw new Error(ID모름);
  if (대상.켬 === true) { await 실확인(); S.이미있음 = true; return; } // 이미 켜진 칸은 다시 누르지 않는다(누르면 빠진다)
  const 앞체크 = 켠것들(앞); // 누르기 전에 켜진 칸이 모두 ID로 확인돼야 한다
  if (앞체크.includes(a.playlistId)) throw new Error('재생목록 체크 상태가 맞지 않음');
  const { 눌림 } = await 칸읽기(a.playlistId);
  if (!눌림) throw new Error('재생목록을 고르지 못함');
  await p.waitForTimeout(800);
  const 뒤 = await 체크들();
  if (뒤.some((x) => x.켬 === null)) throw new Error('재생목록 체크 상태를 읽지 못함');
  // 켜진 목록이 playlistId로 정확히 「앞서 켜져 있던 것 + 이 목록」이어야 저장한다. 다른 칸이 같이 바뀌었으면 저장하지 않는다
  const 뒤체크 = 켠것들(뒤); // ID를 못 읽은 켜진 칸이 생겼으면 저장 전에 멈춘다
  if (뒤.filter((x) => x.켬 === true).length !== 뒤체크.length || JSON.stringify(뒤체크) !== JSON.stringify([...앞체크, a.playlistId].sort())) throw new Error('재생목록 체크가 이 목록 하나만 늘지 않아 저장하지 않음');
  if (!(await 글누르기(p, 'ytcp-playlist-dialog', '^(Done|완료)$'))) throw new Error('재생목록 완료 단추 없음');
  await 누르기(p, '#save', 3000);
  await 기다리기(p, () => { const b = document.querySelector('#save'); return !!b && (b.hasAttribute('disabled') || b.getAttribute('aria-disabled') === 'true'); }, null, 20, '재생목록 저장');
  await 실확인();
}
/**
 * 고정 댓글을 쓰고 고정한다. 세 가지 불변식을 지킨다.
 * ① 쇼츠 댓글 패널은 전역 하나다. 이미 열린 패널은 이전 영상의 것일 수 있어 재사용하지 않고 닫은 뒤(0개 확인), 화면 안의 댓글 단추 하나를 눌러 새로 연다.
 *    새로 열린 패널 하나에만 이번 실행의 난수 토큰을 달고, 이후에는 다시 고르지 않고 그 토큰 패널이 그대로 열려 있는지만 검증한다.
 * ② 댓글이 이 영상의 것인지는 스레드 안 퍼머링크(/watch?v=<게시물ID>&lc=<댓글ID>)의 v 값으로 데이터 수준에서 대조한다(쇼츠 · 일반 공통).
 * ③ 목록 끝은 꼬리 요소를 scrollIntoView({ block: 'end' })로 내린 뒤, 초기화 · 최상위 연속 항목 0 · 활성 스피너 0 · 꼬리가 보이는 자리 · 스레드 수 그대로가
 *    연속 두 번 관측될 때만 인정한다. 쇼츠와 일반 영상이 같은 알고리즘을 쓴다.
 */
async function 댓글고정하기(p, a, S) {
  const 선 = 유튜브선택자, id = a.게시물ID, 남의화면 = '댓글을 달 영상이 아닌 화면이 열림: ' + id;
  await 유튜브전환(p, a.핸들, a.채널ID);
  await 가기(p, 'https://www.youtube.com/watch?v=' + id, 6000);
  /** 지금 주소가 이 영상의 쇼츠면 '쇼츠', 일반 영상 화면이면 '일반', 아니면 null. */
  const 주소종류 = () => p.evaluate((vid) => {
    const u = new URL(location.href);
    if (u.hostname !== 'www.youtube.com') return null;
    if (u.pathname === '/shorts/' + vid) return '쇼츠';
    return u.pathname === '/watch' && u.searchParams.get('v') === vid ? '일반' : null;
  }, id);
  const 종류 = await 주소종류();
  if (!종류) throw new Error(남의화면);
  const 쇼츠 = 종류 === '쇼츠';
  let 패널토큰 = null;
  /** 절차 1회 증명: 열린 패널을 모두 닫고(0개 확인), 화면 안 단추 하나로 새로 열고, 새로 열린 패널 하나에 이번 실행의 난수 토큰을 단다. */
  const 쇼츠패널열기 = async () => {
    패널토큰 = null;
    if ((await 주소종류()) !== '쇼츠') throw new Error(남의화면);
    const 닫기 = await p.evaluate((선) => {
      document.querySelectorAll('[data-synk5-panel]').forEach((e) => e.removeAttribute('data-synk5-panel'));
      document.querySelectorAll('[data-synk5-close]').forEach((e) => e.removeAttribute('data-synk5-close'));
      const 열린 = [...document.querySelectorAll(선.쇼츠패널)].filter((e) => e.getAttribute('visibility') === 선.패널펼침);
      const 단추들 = 열린.map((e) => e.querySelector(선.패널닫기));
      if (단추들.some((b) => !b)) return -1;
      단추들.forEach((b, i) => b.setAttribute('data-synk5-close', String(i)));
      return 단추들.length;
    }, 선);
    if (닫기 < 0) throw new Error('이미 열린 쇼츠 댓글 패널을 닫지 못함');
    for (let i = 0; i < 닫기; i += 1) await p.click(`[data-synk5-close="${i}"]`, { timeout: 8000 });
    if (닫기) {
      try {
        await 기다리기(p, (선) => ![...document.querySelectorAll(선.쇼츠패널)].some((e) => e.getAttribute('visibility') === 선.패널펼침), 선, 5, '쇼츠 댓글 패널 닫힘');
      } catch { throw new Error('이미 열린 쇼츠 댓글 패널을 닫지 못함'); }
    }
    let 단추수 = 0;
    for (let k = 0; k < 10; k += 1) {
      단추수 = await p.evaluate((선) => {
        document.querySelectorAll('[data-synk5-open]').forEach((e) => e.removeAttribute('data-synk5-open'));
        const 화면안 = (e) => {
          if (!e.getClientRects().length || typeof e.getBoundingClientRect !== 'function') return false;
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.right > 0 && r.left < window.innerWidth && r.bottom > 0 && r.top < window.innerHeight;
        };
        const 단추들 = [...new Set(document.querySelectorAll(선.쇼츠열기))].filter((e) => !e.closest(선.비활성릴스) && 화면안(e));
        if (단추들.length === 1) 단추들[0].setAttribute('data-synk5-open', '1');
        return 단추들.length;
      }, 선);
      if (단추수) break;
      await p.waitForTimeout(2000);
    }
    if (!단추수) throw new Error('쇼츠 댓글 단추를 찾지 못함');
    if (단추수 > 1) throw new Error('화면 안의 쇼츠 댓글 단추가 둘 이상이라 누를 단추를 확정하지 못함');
    await p.click('[data-synk5-open="1"]', { timeout: 8000 }); // 한 번만 누른다. 다시 누르면 열리던 서랍이 닫힌다
    const 토큰 = 'synk5-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
    for (let k = 0; k < 10; k += 1) {
      await p.waitForTimeout(1500);
      const v = await p.evaluate(({ 선, 토큰, vid }) => {
        const u = new URL(location.href);
        if (u.hostname !== 'www.youtube.com' || u.pathname !== '/shorts/' + vid) return '주소';
        const 화면안 = (e) => {
          if (!e.getClientRects().length || typeof e.getBoundingClientRect !== 'function') return false;
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.right > 0 && r.left < window.innerWidth && r.bottom > 0 && r.top < window.innerHeight;
        };
        const 열린 = [...document.querySelectorAll(선.쇼츠패널)].filter((e) => e.getAttribute('visibility') === 선.패널펼침);
        if (열린.length > 1) return '모호';
        if (열린.length !== 1 || !화면안(열린[0])) return '대기';
        열린[0].setAttribute('data-synk5-panel', 토큰);
        return '열림';
      }, { 선, 토큰, vid: id });
      if (v === '주소') throw new Error(남의화면);
      if (v === '모호') throw new Error('열린 쇼츠 댓글 패널이 둘 이상이라 대상 영상을 확정하지 못함');
      if (v === '열림') { 패널토큰 = 토큰; return; }
    }
    throw new Error('쇼츠 댓글 패널을 열지 못함');
  };
  /** 토큰 패널이 그대로인지 본다. '열림' · '닫힘' · '모호' · '주소' 가운데 하나. 다시 고르지 않는다. */
  const 패널상태 = () => p.evaluate(({ 선, 토큰, vid }) => {
    const u = new URL(location.href);
    if (u.hostname !== 'www.youtube.com' || u.pathname !== '/shorts/' + vid) return '주소';
    const 열린 = [...document.querySelectorAll(선.쇼츠패널)].filter((e) => e.getAttribute('visibility') === 선.패널펼침);
    if (열린.length > 1) return '모호';
    const e = 토큰 ? document.querySelector(`[data-synk5-panel="${토큰}"]`) : null;
    if (!e || e.isConnected === false || e.getAttribute('visibility') !== 선.패널펼침 || !e.getClientRects().length) return '닫힘';
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.right > 0 && r.left < window.innerWidth && r.bottom > 0 && r.top < window.innerHeight ? '열림' : '닫힘';
  }, { 선, 토큰: 패널토큰, vid: id });
  /** 이후 검증. 쇼츠면 토큰 패널이 그대로 열려 있어야 하고, 일반 영상이면 주소가 그대로여야 한다. */
  const 쇼츠패널검증 = async () => {
    if (!쇼츠) { if ((await 주소종류()) !== '일반') throw new Error(남의화면); return; }
    const v = await 패널상태();
    if (v === '주소') throw new Error(남의화면);
    if (v === '모호') throw new Error('열린 쇼츠 댓글 패널이 둘 이상이라 대상 영상을 확정하지 못함');
    if (v !== '열림') throw new Error('쇼츠 댓글 패널이 사라짐');
  };
  /** Escape(계정 메뉴 · 고급 창 닫기)로 서랍이 닫혔을 때만 명시적으로 한 번 다시 연다. */
  const 패널되살리기 = async () => {
    if (쇼츠 && (await 패널상태()) === '닫힘') await 쇼츠패널열기();
    await 쇼츠패널검증();
  };
  if (쇼츠) await 쇼츠패널열기();
  const 뿌리고르개 = () => (쇼츠 ? `[data-synk5-panel="${패널토큰}"]` : 선.일반댓글);
  const 고급 = () => p.evaluate(() => [...document.querySelectorAll('tp-yt-paper-dialog, yt-confirm-dialog-renderer, ytcp-dialog, [role=dialog]')].some((d) => d.getClientRects().length && /고급 기능 이용하기|고급 기능|Advanced features/i.test(d.innerText || '')));
  const 고급닫기 = async () => {
    await p.keyboard.press('Escape'); await p.waitForTimeout(2000);
    if (await 고급()) await 글누르기(p, 'tp-yt-paper-dialog, yt-confirm-dialog-renderer, ytcp-dialog, [role=dialog]', '^(닫기|취소|나중에|Close|Cancel|Not now)$', 2000);
  };
  const 내댓글 = async () => {
    await 쇼츠패널검증();
    return p.evaluate(({ 글, 핸들, 뿌리고르개, 선, vid }) => {
      const 뿌리 = document.querySelector(뿌리고르개);
      if (!뿌리) return null;
      const 주소 = (u) => { try { return new URL(u).href; } catch { return u; } }, 주소들 = (s) => (String(s || '').match(/https?:\/\/\S+/g) || []).map(주소);
      const 정리 = (s) => String(s || '').replace(/https?:\/\/\S+/g, 주소).replace(/[​﻿️]+/g, '').replace(/\s+/g, ' ').trim();
      // 유튜브는 긴 주소를 줄여 보여 주고 redirect 링크로 감싼다. 링크에서 원래 주소를 되살린다
      const 원래주소 = (x) => { try { const u = new URL(x.getAttribute('href'), location.href); return u.pathname === '/redirect' && u.searchParams.get('q') || (/^https?:/i.test((x.textContent || '').trim()) ? u.href : null); } catch { return null; } };
      const 되살림 = (e) => [...(e?.childNodes || [])].map((c) => (c.nodeType === 3 ? c.data : c.nodeName === 'BR' ? '\n' : c.nodeName === 'IMG' ? c.alt || '' : (c.nodeName === 'A' && 원래주소(c)) || 되살림(c))).join('');
      const 목표 = 정리(글), 목표주소 = 주소들(글).join('\n'), h = 핸들.toLowerCase();
      const 내것 = (x) => {
        const e = x.querySelector(선.작성자), t = (e?.innerText || '').trim().toLowerCase();
        let href = (e?.getAttribute('href') || '').toLowerCase().replace(/[?#].*$/, '').replace(/\/$/, '');
        try { href = decodeURIComponent(href); } catch { /* 그대로 쓴다 */ }
        return t === h || href === '/' + h || href.endsWith('/' + h);
      };
      // 공백은 하나로만 맞추고, 주소는 목표의 주소 목록과 하나하나 같아야 한다(「ep 2」와 「ep2」는 다른 댓글)
      const 본문같음 = (e) => !!e && 주소들(되살림(e)).join('\n') === 목표주소 && (정리(e.innerText) === 목표 || 정리(되살림(e)) === 목표);
      // 최상위 댓글 머리(게시 시각 · 작성자)의 퍼머링크(/watch?v=<게시물ID>&lc=<댓글ID>)가 하나 이상 있고, 그 v가 모두 이 영상이어야 이 영상의 댓글이다.
      // 본문(#content-text)과 답글(ytd-comment-replies-renderer) 안의 링크는 남이 붙인 다른 영상 링크일 수 있어 보지 않는다
      const 영상맞음 = (x) => {
        const vs = [...x.querySelectorAll(선.퍼머링크)].filter((e) => !e.closest(선.본문) && !e.closest(선.답글)).map((e) => {
          try { const u = new URL(e.getAttribute('href'), 'https://www.youtube.com'); return u.searchParams.get('lc') ? u.searchParams.get('v') : undefined; } catch { return undefined; }
        }).filter((v) => v !== undefined);
        return vs.length > 0 && vs.every((v) => v === vid);
      };
      document.querySelectorAll('[data-synk5m]').forEach((e) => e.removeAttribute('data-synk5m'));
      const t = [...뿌리.querySelectorAll(선.스레드)].find((x) => 내것(x) && 본문같음(x.querySelector(선.본문)) && 영상맞음(x));
      if (!t) return null;
      t.setAttribute('data-synk5m', '1');
      return { 고정: [...t.querySelectorAll(선.고정표시)].some((x) => x.getClientRects().length && /고정|Pinned/i.test(x.innerText || '')) };
    }, { 글: a.내용, 핸들: a.핸들, 뿌리고르개: 뿌리고르개(), 선, vid: id });
  };
  /**
   * 댓글 목록을 한 알고리즘으로 다룬다. 할것이 '내리기'면 꼬리를 scrollIntoView({ block: 'end' })로 끌어오고(일반 영상이 아직 안 그려졌으면 댓글 칸을 화면으로),
   * '상태'면 끝 후보인지(초기화 · 최상위 연속 항목 0 · 활성 스피너 0 · 꼬리 하단이 화면과 패널 안)와 최상위 스레드 수를 돌려준다.
   * 최상위 스레드가 0개이면 머리의 댓글 수가 0(또는 숫자 없는 빈 댓글 머리)이고 목록 칸(#contents · ytd-item-section-renderer)이 붙어 있을 때만 끝 후보다.
   * 머리에 양수 댓글 수가 보이는데 스레드가 0개이면 아직 불러오는 중이므로 끝으로 보지 않는다.
   * 꼬리는 답글 밖 최상위 연속 항목의 마지막, 없으면 마지막 스레드, 없으면 초기화 표식이다. 스크롤 칸을 추측하지 않고 브라우저가 실제 조상을 내리게 둔다.
   */
  const 목록보기 = async (할것) => {
    await 쇼츠패널검증();
    return p.evaluate(({ 할것, 뿌리고르개, 쇼츠, 선 }) => {
      const 뿌리 = document.querySelector(뿌리고르개);
      if (!뿌리) return { 끝후보: false, 스레드: -1 };
      const 보임 = (e) => {
        if (!e.getClientRects().length || typeof e.getBoundingClientRect !== 'function') return false;
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };
      const 최상위 = (s) => [...뿌리.querySelectorAll(s)].filter((e) => !e.closest(선.답글));
      const 초기화 = [...뿌리.querySelectorAll(선.초기화표식)].some(보임);
      const 연속 = 최상위(선.연속항목), 스레드들 = 최상위(선.스레드);
      const 꼬리 = 연속.at(-1) || 스레드들.at(-1) || 뿌리.querySelector(선.초기화표식);
      if (할것 === '내리기') {
        if (!쇼츠 && !초기화) 뿌리.scrollIntoView({ block: 'start' });
        else if (꼬리) 꼬리.scrollIntoView({ block: 'end' });
        return null;
      }
      // 꼬리는 하단이 화면(쇼츠면 패널) 안에 닿았는지만 본다. 패널보다 키가 큰 마지막 스레드는 윗부분이 잘려 있어도 된다
      let 꼬리보임 = false;
      if (꼬리 && typeof 꼬리.getBoundingClientRect === 'function') {
        const r = 꼬리.getBoundingClientRect();
        꼬리보임 = r.width > 0 && r.height > 0 && r.bottom > 0 && r.bottom <= window.innerHeight + 8;
        if (꼬리보임 && 쇼츠) { const 판 = 뿌리.getBoundingClientRect(); 꼬리보임 = r.bottom >= 판.top && r.bottom <= 판.bottom + 8; }
      }
      // 머리의 댓글 수: 보이는 #count · #contextual-info의 첫 정수, 없으면 머리 글의 첫 정수, 머리는 있는데 숫자가 없으면 0, 머리가 없으면 null
      const 첫수 = (e) => { const m = /\d[\d,]*/.exec(String(e.innerText || e.textContent || '')); return m ? Number(m[0].replace(/,/g, '')) : null; };
      const 수들 = (s) => [...뿌리.querySelectorAll(s)].filter(보임).map(첫수).filter((n) => n !== null);
      const 머리들 = [...뿌리.querySelectorAll(선.댓글머리)].filter(보임);
      const 칸수 = 수들(선.댓글수), 머리수 = 수들(선.댓글머리);
      const 헤더수 = 칸수.length ? Math.max(...칸수) : 머리수.length ? Math.max(...머리수) : 머리들.length ? 0 : null;
      let 초기화완료 = 초기화;
      if (스레드들.length === 0) {
        const 목록칸있음 = [...뿌리.querySelectorAll(선.목록칸)].length > 0;
        // 양수 댓글 수인데 스레드가 0개면 아직 불러오는 중. 머리 없이 입력칸만 먼저 뜬 화면도 끝으로 보지 않는다
        if (!(헤더수 === 0 && 목록칸있음)) 초기화완료 = false;
      }
      const 끝후보 = 초기화완료 && 연속.length === 0 && 최상위(선.스피너).length === 0 && 꼬리보임;
      return { 끝후보, 스레드: 스레드들.length, 로딩중: !초기화완료 };
    }, { 할것, 뿌리고르개: 뿌리고르개(), 쇼츠, 선 });
  };
  const 내리기 = () => 목록보기('내리기');
  const 스크롤상태 = () => 목록보기('상태');
  /** 내 댓글을 찾는다. 못 찾았을 때 목록 끝까지 본 것(끝: true)과 탐색 한도에 걸린 것(끝: false)을 나눠 돌려준다. 끝은 연속 두 번의 관측으로만 인정한다. */
  const 댓글읽기 = async () => {
    let 안정 = 0;
    for (let k = 0; k < 8; k += 1) {
      let 내 = await 내댓글();
      if (내) return { 찾음: 내, 끝: true };
      const 앞 = await 스크롤상태();
      await 내리기(); await p.waitForTimeout(1500);
      내 = await 내댓글();
      if (내) return { 찾음: 내, 끝: true };
      const 뒤 = await 스크롤상태();
      안정 = 뒤.끝후보 && !뒤.로딩중 && 뒤.스레드 >= 0 && 뒤.스레드 === 앞.스레드 ? 안정 + 1 : 0;
      if (안정 >= 2) return { 찾음: null, 끝: true };
    }
    return { 찾음: null, 끝: false };
  };
  /** 영상 화면의 계정 메뉴를 열어 활성 계정 핸들이 목표와 정확히 같은지 본다. 메뉴는 결과와 상관없이 닫는다. */
  const 계정확인 = async () => {
    const 다름 = '영상 화면의 활성 계정이 목표 핸들과 다름: ' + a.핸들;
    await 누르기(p, '#avatar-btn', 1200);
    try {
      let 본것 = '';
      try {
        본것 = await 기다리기(p, () => {
          const e = document.querySelector('ytd-active-account-header-renderer #channel-handle');
          return (e?.innerText || e?.textContent || '').trim().toLowerCase();
        }, null, 5, '영상 화면 활성 계정');
      } catch { throw new Error(다름); }
      if (본것 !== a.핸들.toLowerCase()) throw new Error(다름);
    } finally { await p.keyboard.press('Escape'); await p.waitForTimeout(400); }
  };
  const 읽음 = await 댓글읽기();
  let 내 = 읽음.찾음;
  if (!내) {
    if (a.이미씀 || a.불확실재확인) throw new Error('앞서 쓴 댓글을 화면에서 찾지 못함(두 번 쓰지 않으려고 멈춤)');
    if (!읽음.끝) throw new Error('댓글 목록 끝까지 확인하지 못해 중복 방지를 위해 멈춤');
    await 계정확인(); // Studio 확인과 별개로, 댓글이 실제로 올라갈 www.youtube.com 화면의 활성 계정을 본다
    await 패널되살리기(); // 계정 메뉴를 닫은 Escape에 서랍이 닫혔으면 새 토큰으로 다시 연다
    const 칸 = 뿌리고르개(), 상자 = 쇼츠 ? 칸 : 칸 + ' ytd-commentbox';
    await 누르기(p, 칸 + ' #simplebox-placeholder', 1500);
    await 글넣기(p, 상자 + ' #contenteditable-root', a.내용);
    await 쇼츠패널검증(); // 올리기 직전에 같은 영상 · 같은 패널인지 다시 본다
    S.누름 = true;
    await 누르기(p, 상자 + ' #submit-button button', 5000);
    if (await 고급()) { // 댓글이 올라간 뒤 뜬 창인지, 막혀서 안 올라간 것인지 화면에서 직접 가린다
      await 고급닫기();
      await 패널되살리기();
      S.댓글있음 = Boolean((await 댓글읽기()).찾음);
      S.고정댓글상태 = '고급기능인증대기'; return;
    }
    내 = (await 댓글읽기()).찾음;
    if (!내) throw new Error('쓴 댓글을 화면에서 찾지 못함');
  }
  S.댓글있음 = true;
  if (!내.고정) {
    await 누르기(p, '[data-synk5m] #action-menu button', 1500);
    if (!(await 글누르기(p, 'ytd-menu-popup-renderer', '^(고정|Pin)$'))) throw new Error('고정 메뉴 없음');
    if (await 고급()) { await 고급닫기(); S.고정댓글상태 = '고급기능인증대기'; return; }
    await 글누르기(p, 'yt-confirm-dialog-renderer, tp-yt-paper-dialog', '^(고정|Pin)$', 4000);
    if (await 고급()) { await 고급닫기(); S.고정댓글상태 = '고급기능인증대기'; return; }
    if (!(await 내댓글())?.고정) throw new Error('고정 표시를 확인하지 못함');
  }
  S.고정댓글상태 = '고정됨';
}
async function 에고시작(a, 할일, 내보내기) {
  const S = { 누름: false };
  let 공간, p, 오류 = null;
  try {
    공간 = await taskSpace(a.공간, { profileId: a.프로필 });
    p = 공간.page('p1');
    await 할일(p, a, S);
  } catch (e) { 오류 = String(e?.message || e).slice(0, 300); } finally {
    if (p && a.원복) await 유튜브전환(p, a.원복, a.원복채널ID).catch(() => { S.원복실패 = true; });
    if (공간) await 공간.finish({ keep: [] }).catch(() => {});
  }
  내보내기({ ok: !오류, ...(오류 ? { 오류, 불확실: S.누름 } : {}), ...S });
}
/* eslint-enable no-undef */

const 일감 = { 'yt-en': 유튜브올리기, 'yt-kr': 유튜브올리기, ig: 인스타올리기, x: 엑스올리기, tt: 틱톡올리기, 재생목록: 재생목록넣기, 고정댓글: 댓글고정하기 };

/** 종류는 채널 키 다섯 또는 '재생목록' · '고정댓글'(인자.채널로 yt-en · yt-kr을 준다). ego-browser nodejs의 표준 입력으로 넘길 글을 돌려준다. */
function ego스크립트생성(종류, 인자 = {}) {
  const 할일 = 일감[종류], c = 채널표[인자.채널 || 종류];
  if (!할일 || !c) throw new Error(`모르는 작업입니다: ${종류}`);
  const a = { ...인자, 프로필: c.프로필, 핸들: c.핸들, 채널ID: c.채널ID, 원복: c.채널ID ? 채널표['yt-en'].핸들 : null, 원복채널ID: c.채널ID ? 채널표['yt-en'].채널ID : null, 공간: `orig5-${인자.게시물ID || 'post'}-${Date.now()}` };
  const 값 = JSON.stringify(a);
  return [`const 유튜브선택자 = ${JSON.stringify(유튜브선택자)};`].concat([가기, 글누르기, 누르기, 글넣기, 기다리기, 캡션정규화, 캡션맞음, X본문정리, 유튜브전환, 할일, 에고시작].map(String)).concat(
    `await 에고시작(${값}, ${할일.name}, (v) => console.log(${JSON.stringify(결과표식)} + JSON.stringify(v)));`,
    'await new Promise((r) => setTimeout(r, 100));', 'process.exit(0);', '').join('\n');
}

/**
 * 실행기 답에서 결과 줄을 읽는다. 결과 줄을 못 읽으면 눌렀는지 알 수 없으므로 불확실로 돌려준다.
 * 결과 줄이 없을 때 출력은 까닭을 나누는 데만 쓰고, 출력의 글자는 한 자도 옮기지 않는다(이메일 · 경로 · 토큰이 영수증에 남지 않게).
 */
function ego결과읽기(r) {
  if (r.error?.code === 'ENOENT') return { ok: false, 오류: 'ego-browser를 찾지 못함', 불확실: false };
  const 출력 = `${r.stdout || ''}\n${r.stderr || ''}`, 줄 = 출력.split(/\r?\n/).filter((x) => x.includes(결과표식)).pop();
  try { return JSON.parse(줄.slice(줄.indexOf(결과표식) + 결과표식.length)); } catch { /* 아래에서 까닭을 고른다 */ }
  if (r.error?.code === 'ETIMEDOUT') return { ok: false, 오류: 'ego 시간 초과', 불확실: true };
  const 까닭 = /task space is no longer assigned|claimTaskSpace/i.test(출력) ? 'ego 결과를 읽지 못함(작업 공간 종료됨)'
    : /ECONNREFUSED|ECONNRESET|socket hang up|DevTools|CDP/i.test(출력) ? 'ego 결과를 읽지 못함(브라우저 연결 끊김)'
      : /SyntaxError|ReferenceError|TypeError/i.test(출력) ? 'ego 결과를 읽지 못함(스크립트 실행 오류)'
        : /profile.{0,20}lock|SingletonLock|already in use/i.test(출력) ? 'ego 결과를 읽지 못함(프로필 잠김)'
          : Number.isInteger(r.status) && r.status !== 0 ? `ego 결과를 읽지 못함(종료 코드 ${r.status})`
            : 'ego 결과를 읽지 못함';
  return { ok: false, 오류: 까닭, 불확실: true };
}
/** 기본 실행기. */
function 기본ego실행(script) {
  require('./lib/브라우저시작.cjs').prepareEgoSync();
  return ego결과읽기(spawnSync(process.platform === 'win32' ? 'ego-browser.exe' : 'ego-browser', ['nodejs'], { input: script, encoding: 'utf8', timeout: 12 * 60000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }));
}

async function 기본oEmbed확인(주소, 핸들) {
  let 상태 = 0;
  for (let k = 0; k < 4; k += 1) {
    if (k) await new Promise((r) => setTimeout(r, 5000));
    try {
      const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(주소)}`, { signal: AbortSignal.timeout(20000) });
      상태 = r.status;
      if (r.ok) { const j = await r.json(); return { ok: String(j.author_url || '').toLowerCase().endsWith(`/${핸들}`), status: r.status, author_url: j.author_url }; }
    } catch { /* 잠깐 끊긴 것은 다시 묻는다 */ }
  }
  return { ok: false, status: 상태 };
}

// ───────── 대상 찾기 ─────────
function 언어들(채널) {
  const v = 채널 || 'all';
  if (!['en', 'kr', 'all'].includes(v)) throw new Error('--채널은 en, kr, all 가운데 하나입니다.');
  return v === 'all' ? ['en', 'kr'] : [v];
}
/** 한 편의 한 계정에 중복의심 행이 하나라도 있으면 그 (편, 계정)은 어느 영수증인지 고르지 않는다. */
const 중복의심있음 = (doc, 계정) => (doc?.판 || []).some((r) => r.중복의심 === true && 정규계정(r) === 계정);
/** 재생목록 · 고정댓글에서 중복의심으로 멈출 (편, 채널) 목록. */
const 중복의심차단 = (편들, 채널) => 언어들(채널).flatMap((언어) => 편들.filter((e) => !e.시즌밖 && 중복의심있음(e.결과, 채널표[유튜브키[언어]].계정))
  .map((ep) => ({ code: ep.code, folder: ep.folder, 채널: 유튜브키[언어], 계정: 채널표[유튜브키[언어]].계정, 오류: 중복의심글 })));
const 유튜브대상 = (편들, 채널, 고름) => 언어들(채널).flatMap((언어) => 편들.filter((e) => !e.시즌밖).flatMap((ep) => {
  if (중복의심있음(ep.결과, 채널표[유튜브키[언어]].계정)) return []; // 중복의심차단이 따로 드러낸다
  const row = 대표행(ep.결과, 채널표[유튜브키[언어]].계정);
  return row && 고름(row) ? [{ code: ep.code, folder: ep.folder, 언어, 채널: 유튜브키[언어], 계정: 채널표[유튜브키[언어]].계정, 게시물ID: row.게시물ID, 주소: row.주소, row }] : [];
}));
const 벗기기 = ({ row, ...t }) => t;

/** 재생목록 주소의 list 값만 정확히 읽는다. PLabc1234 안의 PLabc123처럼 부분으로 맞는 것을 같은 목록으로 보지 않는다. */
const 목록ID읽기 = (u) => { try { return new URL(String(u || '')).searchParams.get('list'); } catch { return null; } };
function 재생목록대상찾기(편들, 시즌설정, 채널 = 'all') {
  const 채널시즌 = { 'pulse-youtube': 시즌설정.en, 'lab-nz-youtube': 시즌설정.kr };
  return 유튜브대상(편들, 채널, (r) => 목록ID읽기(r.재생목록) !== 채널시즌[정규계정(r)].playlistId)
    .map((t) => ({ ...벗기기(t), 제목: 시즌설정[t.언어].playlistTitle, playlistId: 시즌설정[t.언어].playlistId, 재생목록: 시즌설정[t.언어].playlistUrl }));
}
/** 행에서 고정댓글 실행의 값을 읽는다. 앞서 쓰다 확인 못 한 시도댓글이 있으면 시즌 설정이 바뀌었어도 그 글로 먼저 찾는다. */
const 댓글대상값 = (row, 기본글) => ({
  내용: row.댓글?.내용 || row.시도댓글?.내용 || 기본글,
  이미씀: Boolean(row.댓글),
  불확실재확인: row.고정댓글상태 === '댓글확인필요' || row.고정댓글상태 === '댓글진행중',
  지금상태: row.고정댓글상태 || null,
});
function 고정댓글대상찾기(편들, 시즌설정, 채널 = 'all') {
  return 유튜브대상(편들, 채널, (r) => r.고정댓글상태 !== '고정됨').map((t) => ({ ...벗기기(t), ...댓글대상값(t.row, 시즌설정[t.언어].pinnedComment) }));
}
/**
 * 인스타그램 릴스 주소에서 ID를 읽는다. instagram.com의 /synkpulse/reel/<ID>/ · /reel/<ID>/ · /reels/<ID>/만 받는다.
 * 다른 계정 주소, 공유 주소(/share/reel/…), 오디오 주소(/reels/audio/…)는 null이다.
 */
function 인스타릴스ID추출(url) {
  let u;
  try { u = new URL(String(url || '')); } catch { return null; }
  if (!['instagram.com', 'www.instagram.com'].includes(u.hostname)) return null;
  return /^\/(?:synkpulse\/)?reels?\/([A-Za-z0-9_-]+)\/?$/.exec(u.pathname)?.[1] || null;
}
/** 게시된 행을 작업실에 넣을 「대상」과 넣지 못하는 「누락」으로 나눈다. 조용히 빠지는 행은 없다. */
function 성과등록계획(편들, 시즌설정, 채널 = null) {
  const { 채널들, 명시 } = 채널고르기(채널), 고른계정 = 채널들.map((k) => 채널표[k].계정), 연결 = 시즌설정.workspaceChannels || {}, 미연동 = 시즌설정.workspaceUnlinkedChannels || {};
  const 대상 = [], 누락 = [];
  for (const ep of 이번편들(편들)) for (const r of 게시행들(ep.결과)) {
    const 계정 = 정규계정(r), channelId = 연결[계정];
    if (명시 && !고른계정.includes(계정)) continue;
    const 줄 = { code: ep.code, folder: ep.folder, 계정, 게시물ID: r.게시물ID };
    if (중복의심있음(ep.결과, 계정)) { 누락.push({ ...줄, 사유: 중복의심글, 예상미연동: false }); continue; }
    if (!channelId) { 누락.push({ ...줄, 사유: 미연동[계정] || '작업실 채널이 시즌 설정에 없음', 예상미연동: Boolean(미연동[계정]) }); continue; }
    if (!r.주소 || !Number.isFinite(Date.parse(r.시각))) { 누락.push({ ...줄, 사유: '게시 행에 주소나 시각이 없음', 예상미연동: false }); continue; }
    let url = r.주소;
    if (계정 === 'pulse-instagram') { // 주소에서 릴스 ID를 엄격히 읽고, 게시물ID가 있으면 그것과 같아야 한다. 어느 릴스인지 모르면 넣지 않는다
      const 인스타ID = 인스타릴스ID추출(r.주소);
      if (!인스타ID || (r.게시물ID != null && String(r.게시물ID) !== 인스타ID)) { 누락.push({ ...줄, 사유: '인스타그램 릴스 ID를 확정할 수 없음', 예상미연동: false }); continue; }
      url = `https://www.instagram.com/reel/${인스타ID}/`;
    }
    const 형식 = 계정 === 'pulse-instagram' ? 'instagram-reels' : 계정.endsWith('-youtube') ? 'youtube-shorts' : null;
    대상.push({ ...줄, 입력: { channelId, url, publishedAt: new Date(r.시각).toISOString(), title: ep.pkg?.title_en || ep.folder, ...(형식 ? { publicationFormat: 형식 } : {}) } });
  }
  const 미연동선택 = 명시 ? 채널들.filter((k) => !연결[채널표[k].계정]) : [];
  return { 대상, 누락, 미연동선택 };
}
const 성과등록대상찾기 = (편들, 시즌설정, 채널 = null) => 성과등록계획(편들, 시즌설정, 채널).대상;

// ───────── 반응 집계 ─────────
function 성과읽기(root) {
  const file = path.join(root, 'docs', '_ops', '게시성과.jsonl');
  if (!fs.existsSync(file)) return [];
  return require('./서버자동화/lib/게시장부.cjs').text(file).split(/\r?\n/).flatMap((l) => { try { const v = JSON.parse(l); return v && typeof v === 'object' ? [v] : []; } catch { return []; } });
}
const 지표 = { 조회수: 'views', 좋아요: 'likes', 댓글: 'comments' };

/**
 * 게시물의 지표마다 가장 늦게 관측한 숫자를 쓴다. 나중 관측에 빠진 지표는 앞서 본 값을 그대로 둔다.
 * 관측이 없는 것은 0이 아니라 「측정 전」이다. 「조회수측정」처럼 지표별로 실제 관측한 게시물 수를 함께 센다.
 */
function 반응집계(편들, 성과행들) {
  const 최신 = new Map();
  for (const r of 성과행들) {
    const 잰지표 = Object.values(지표).filter((en) => Number.isFinite(r?.metrics?.[en]));
    if (!잰지표.length) continue;
    const at = Date.parse(r.observedAt || r.at) || 0, id = /(?:[?&]v=|\/shorts\/|youtu\.be\/|\/reels?\/|\/p\/|\/video\/|\/status\/)([\w-]+)/.exec(String(r.url || ''))?.[1];
    for (const key of new Set([String(r.post || '').split(':').pop(), id].filter(Boolean))) {
      if (!최신.has(key)) 최신.set(key, {});
      const cur = 최신.get(key);
      for (const en of 잰지표) if (!cur[en] || at >= cur[en].at) cur[en] = { value: r.metrics[en], at };
    }
  }
  const 빈 = () => ({ 조회수: 0, 좋아요: 0, 댓글: 0, 측정: 0, 조회수측정: 0, 좋아요측정: 0, 댓글측정: 0, 게시물: 0 });
  const 더하기 = (합, m) => { 합.게시물 += 1; if (m) { 합.측정 += 1; for (const [k, en] of Object.entries(지표)) if (m[en]) { 합[k] += m[en].value; 합[`${k}측정`] += 1; } } };
  const 합계 = 빈(), 채널별 = Object.fromEntries(채널키들.map((k) => [채널표[k].계정, 빈()]));
  const 편별 = 이번편들(편들).map((ep) => {
    const 편 = { code: ep.code, folder: ep.folder, 주연: ep.leads || [], ...빈(), 채널별: {} };
    for (const r of 게시행들(ep.결과)) {
      const m = 최신.get(String(r.게시물ID)), 계정 = 정규계정(r);
      for (const 합 of [합계, 편, 채널별[계정] ||= 빈(), 편.채널별[계정] ||= 빈()]) 더하기(합, m);
    }
    return 편;
  });
  // 조회수를 잰 편이 못 잰 편보다 앞선다. 못 잰 지표는 0이 아니라 null로 담는다
  const 순위 = 편별.filter((e) => e.측정).sort((a, b) => (b.조회수측정 > 0) - (a.조회수측정 > 0) || b.조회수 - a.조회수 || b.좋아요 - a.좋아요 || b.댓글 - a.댓글)
    .map((e, i) => ({
      순위: i + 1, code: e.code, folder: e.folder,
      조회수: e.조회수측정 ? e.조회수 : null, 좋아요: e.좋아요측정 ? e.좋아요 : null, 댓글: e.댓글측정 ? e.댓글 : null,
      조회수측정: e.조회수측정, 좋아요측정: e.좋아요측정, 댓글측정: e.댓글측정,
    }));
  const 캐릭터별 = [...new Set(편별.flatMap((e) => e.주연))].map((이름) => {
    const 편 = 편별.filter((e) => e.주연.includes(이름)), 잰 = 편.filter((e) => e.측정);
    const 평균 = (k) => { const 본 = 편.filter((e) => e[`${k}측정`]); return 본.length ? Math.round((본.reduce((s, e) => s + e[k], 0) / 본.length) * 10) / 10 : null; };
    return { 이름, 편수: 편.length, 측정편수: 잰.length, 평균조회수: 평균('조회수'), 평균좋아요: 평균('좋아요'), 평균댓글: 평균('댓글') };
  });
  return { 합계, 편별, 채널별, 순위, 캐릭터별 };
}

// ───────── 명령 ─────────
function 점검(편들) {
  const 편 = 이번편들(편들).map((ep) => {
    const 문구 = 문구검사(ep.pkg, ep.krPkg), 미게시 = 미게시채널찾기(ep.결과);
    if (!ep.krPkg && 미게시.includes('yt-kr')) 문구.경고 = ['한국어판 유튜브를 아직 안 올렸는데 게시/synkoriginals_kr_package.json이 없음'];
    return {
      code: ep.code, folder: ep.folder, 문구, 미게시,
      채널: Object.fromEntries(채널키들.map((k) => {
        const { 계정, 채널ID } = 채널표[k], r = 대표행(ep.결과, 계정), 상태 = r ? '게시됨' : 막힌행(ep.결과, 계정) ? '확인필요' : '미게시';
        return [k, { 계정, 상태, 게시물ID: r?.게시물ID || null, 주소: r?.주소 || null, ...(채널ID ? { 재생목록: r?.재생목록 || null, 댓글: Boolean(r?.댓글), 고정댓글상태: r?.고정댓글상태 || null } : {}) }];
      })),
    };
  });
  // 다른 시즌 폴더는 참고로만 보여 주고 이번 시즌의 합격 여부에 넣지 않는다
  const 시즌밖 = 편들.filter((e) => e.시즌밖).map((ep) => ({ folder: ep.folder, 미게시: ep.읽기오류 ? null : 미게시채널찾기(ep.결과), ...(ep.읽기오류 ? { 읽기오류: ep.읽기오류 } : {}) }));
  const 문구오류 = 편.filter((e) => !e.문구.ok).length;
  return { ok: !문구오류, 편수: 편.length, 문구오류, 게시완료편: 편.filter((e) => !e.미게시.length && Object.values(e.채널).every((c) => c.상태 === '게시됨')).length, 편, 시즌밖 };
}

/** 채널마다 올릴 글과 파일을 모은다. 영상은 --영상 · --영상kr, 문구 꾸러미의 videoSpec.file, 편 폴더 영상/ 순서로 찾는다. */
function 게시재료(ep, 채널, a, root) {
  const kr = 채널 === 'yt-kr', p = 플랫폼꾸러미(ep.pkg), kp = 플랫폼꾸러미(ep.krPkg), 부족 = [];
  const 영상폴더 = path.join(ep.dir, '영상'), 후보 = fs.existsSync(영상폴더) ? fs.readdirSync(영상폴더).filter((f) => (kr ? /_최종\.mp4$/ : /_EN_synkpulse\.mp4$/).test(f)) : [];
  const 적힌 = (kr ? ep.krPkg : ep.pkg)?.videoSpec?.file, 준 = kr ? a.영상kr : a.영상;
  const 영상 = 준 ? path.resolve(준) : 적힌 ? path.resolve(root, 적힌) : 후보.length === 1 ? path.join(영상폴더, 후보[0]) : null;
  if (!영상 || !fs.existsSync(영상)) 부족.push(`${kr ? '한국어' : '영문'} 자막판 영상이 없음(${kr ? '--영상kr' : '--영상'}로 줄 수 있음)`);
  if (kr && !kp?.youtubeShorts) 부족.push('게시/synkoriginals_kr_package.json이 없음');
  const 커버 = path.join(ep.dir, '게시', 'cover_en_9x16.png'), 글 = 엑스글(p);
  if (채널 === 'x' && 글.length !== 2) 부족.push('X 타래가 2글이 아님');
  if (채널 === 'x' && !fs.existsSync(커버)) 부족.push('X 답글에 붙일 cover_en_9x16.png가 없음');
  const yt = kr ? kp?.youtubeShorts : p.youtubeShorts;
  const 재료 = 채널.startsWith('yt') ? { 제목: yt?.title, 설명: yt?.description } : 채널 === 'x' ? { 글, 커버 } : 채널 === 'ig' ? { 캡션: p.instagramReels.caption, 커버: fs.existsSync(커버) ? 커버 : null } : { 캡션: p.tiktok.caption };
  return { 채널, 부족, 재료: { 영상, ...재료 } };
}
/** 영수증의 「방법」. 브라우저가 확인해 온 값만 확인된 것으로 적는다. */
function 게시방법(채널, r) {
  if (채널 === 'ig') return `원본 비율, Add AI label 켬, Facebook 공유 ${r.facebook상태 || '확인 못 함'}`;
  if (채널 === 'x') return '2글 타래, 두 글 모두 Made with AI 켬';
  if (채널 === 'tt') return `AI 생성 콘텐츠 켬, 공개 범위 ${r.공개범위 || '확인 못 함'}`;
  return '아동용 아님, 변경되거나 합성된 콘텐츠 예, 전체 공개';
}

/** 브라우저 쪽 파일 넣기가 한글 경로에서 실패할 수 있어, 그런 파일만 영문 이름의 임시 폴더로 옮겨 넘긴다. */
function 영문경로준비(ep, 채널, 재료) {
  const 새 = { ...재료 }, 앞이름 = `${String(ep.code || 'ep').replace(/[^\w-]/g, '') || 'ep'}_${채널}`;
  let 폴더 = null;
  const 치우기 = () => { if (폴더) fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); };
  try {
    for (const [칸, 이름, 기본] of [['영상', 'video', '.mp4'], ['커버', 'cover', '.png']]) {
      if (!재료[칸] || !/[^\x20-\x7E]/.test(재료[칸])) continue;
      폴더 ||= fs.mkdtempSync(path.join(os.tmpdir(), `orig5-stage-${process.pid}-${Date.now()}-`));
      const 끝 = path.extname(재료[칸]);
      새[칸] = path.join(폴더, `${앞이름}_${이름}${/^\.[a-z0-9]+$/i.test(끝) ? 끝 : 기본}`);
      fs.copyFileSync(재료[칸], 새[칸]);
    }
  } catch (e) { 치우기(); throw e; }
  return { 재료: 새, 치우기 };
}

/** 실행기가 던지거나 답이 없으면 눌렀는지 알 수 없으므로 불확실로 본다. */
async function ego부르기(d, script, 정보) {
  try { return (await d.ego실행(script, 정보)) || { ok: false, 오류: 'ego 결과 없음', 불확실: true }; } catch (e) { return { ok: false, 오류: String(e?.message || e), 불확실: true }; }
}

async function 게시(ep, a, d) {
  if (a.승인 && 로컬경로포함(a.승인)) throw new Error('--승인에는 로컬 PC 경로를 넣을 수 없습니다.');
  const 문구 = 문구검사(ep.pkg, ep.krPkg);
  if (!문구.ok) return { ok: false, folder: ep.folder, 문구, 게시: [] };
  const 고른 = 채널고르기(a.채널).채널들;
  if (ep.시즌밖) throw new Error('시즌 설정에 없는 편은 올리지 않습니다.');
  // 이미 중복의심이 붙은 채널은 어느 영수증이 맞는지 사람이 고를 때까지 올리지도 건너뛴 것으로 세지도 않는다
  const 중복의심 = 고른.filter((k) => 중복의심있음(ep.결과, 채널표[k].계정)), 볼채널 = 고른.filter((k) => !중복의심.includes(k));
  const 올릴 = 미게시채널찾기(ep.결과, 볼채널), 준비 = 올릴.map((k) => 게시재료(ep, k, a, d.root));
  const 확인필요 = 볼채널.filter((k) => !올릴.includes(k) && !게시행들(ep.결과, 채널표[k].계정).length);
  const 부족 = 준비.filter((x) => x.부족.length).map(({ 채널, 부족 }) => ({ 채널, 부족 }));
  const 답 = { ok: !확인필요.length && !부족.length && !중복의심.length, folder: ep.folder, 문구, 건너뜀: 볼채널.filter((k) => !올릴.includes(k) && !확인필요.includes(k)), 확인필요, 중복의심, 올릴채널: 올릴, 부족, 게시: [] };
  if (중복의심.length) 답.오류 = 중복의심글;
  if (!a.실행 || 부족.length || 중복의심.length) return 답; // 일부만 올라간 편을 만들지 않게 재료가 다 있고 중복의심이 없을 때만 시작한다
  for (const { 채널, 재료 } of 준비) {
    const c = 채널표[채널], 자리 = `ego-browser ${c.프로필}(${c.핸들})`, 공통 = { 승인: a.승인 || '근거 미기재(--승인 없이 실행)', 편ID: ep.folder }, 주의 = [];
    let 임시;
    try { 임시 = 영문경로준비(ep, 채널, 재료); } catch (e) { 답.ok = false; 답.게시.push({ 채널, 상태: '실패', 오류: 경로가리기(e.message) }); continue; }
    let 선점, r;
    try {
      const script = ego스크립트생성(채널, 임시.재료);
      try {
        선점 = 게시선점(ep, 채널, { 계정: c.계정, 상태: '확인필요', 시각: 한국시각(d.now), 방법: 자리, 확인: '게시 진행 중(완료 전 중단 시 채널에서 공개 여부 확인 필요)', ...공통 });
      } catch (e) { 선점 = { 오류: 경로가리기(e.message) }; } // 브라우저를 열기 전이라 아무것도 올라가지 않았다
      if (!선점.막힘 && !선점.오류) r = await ego부르기(d, script, { 작업: '게시', 채널 });
    } finally {
      try { 임시.치우기(); } catch { 주의.push('임시 영상 폴더를 지우지 못함'); } // 여기서 던지면 이미 올라간 게시의 기록이 빠진다
    }
    if (선점.오류) { 답.ok = false; 답.게시.push({ 채널, 상태: '실패', 오류: 선점.오류 }); continue; }
    if (선점.막힘) {
      if (선점.막힘 === '확인필요') { 답.ok = false; 답.확인필요.push(채널); } else 답.건너뜀.push(채널);
      continue;
    }
    if (r.원복실패) 주의.push('@synkpulse 채널로 되돌리지 못함');
    const 덧 = 주의.length ? { 주의: 주의.join(', ') } : {};
    if (!r.ok && !r.불확실) {
      const 기록 = 결과기록(ep, { 취소토큰: 선점.토큰 });
      답.ok = false; 답.게시.push({ 채널, 상태: '실패', 오류: 경로가리기(r.오류), ...덧, ...(기록.저널보존 ? { 저널보존: true, 경고: [기록.오류] } : {}) });
      continue;
    }
    let 됨 = Boolean(r.ok && r.주소 && r.게시물ID), 확인 = 됨 ? '게시 뒤 공개 프로필에서 주소 확인' : `게시 단추를 누른 뒤 결과 확인 못 함: ${경로가리기(r.오류 || '주소 없음')}`;
    if (됨 && c.채널ID) {
      let o = null;
      try { o = await d.oEmbed확인(r.주소, c.핸들); } catch { /* 확인 실패로 남긴다 */ }
      됨 = Boolean(o?.ok);
      확인 = 됨 ? `비로그인 YouTube oEmbed 확인(${c.핸들})` : `비로그인 YouTube oEmbed 확인 실패(HTTP ${o?.status ?? '없음'})`;
    }
    const row = { 계정: c.계정, 상태: 됨 ? '게시됨' : '확인필요', 시각: 한국시각(d.now), ...(r.주소 ? { 주소: r.주소 } : {}), ...(r.게시물ID != null ? { 게시물ID: String(r.게시물ID) } : {}), ...(r.답글주소 ? { 답글주소: r.답글주소 } : {}),
      방법: `${자리} ${게시방법(채널, r)}`, 확인, ...공통 };
    const 기록 = 결과기록(ep, { ...row, 진행토큰: 선점.토큰 }), 경고 = [...기록.주의];
    if (기록.저널보존) 경고.push(기록.오류);
    const 중복 = 중복의심있음(ep.결과, c.계정);
    if (중복 && !경고.some((x) => x.includes('중복의심'))) 경고.push(중복의심글);
    답.ok &&= 됨 && 기록.ok && !중복;
    답.게시.push({ 채널, 상태: row.상태, 주소: row.주소 || null, 확인, ...덧, ...(기록.저널보존 ? { 저널보존: true } : {}), ...(중복 ? { 중복의심: true } : {}), ...(경고.length ? { 경고 } : {}) });
  }
  return 답;
}

/** 재생목록은 「대상마다 ego 한 번, 되면 바로 기록」이다. 고정댓글은 선점 잠금이 따로 있어 고정댓글()이 직접 돈다. 중복의심으로 막힌 편은 열지 않고 실패로 드러낸다. */
async function 대상마다(종류, 편들, 대상들, a, d, 행만들기, 차단 = []) {
  const 답 = { ok: !차단.length, 대상수: 대상들.length, 대상: 대상들, ...(차단.length ? { 차단 } : {}), 결과: [] };
  if (!a.실행) return 답;
  for (const t of 대상들) {
    const { 채널, 게시물ID, 제목, playlistId } = t, ep = 편들.find((e) => e.folder === t.folder);
    let 최신 = null;
    try { 최신 = 결과읽기(ep.결과파일); } catch { /* 아래에서 막는다 */ }
    if (!최신 || 중복의심있음(최신, t.계정)) { // 미리 고른 뒤 그사이 생긴 중복의심도 브라우저 전에 막는다
      답.ok = false;
      답.결과.push({ code: t.code, 채널, 게시물ID, ok: false, 오류: 최신 ? 중복의심글 : '게시결과를 다시 읽지 못해 열지 않음' });
      continue;
    }
    const r = await ego부르기(d, ego스크립트생성(종류, { 채널, 게시물ID, 제목, playlistId }), { 작업: 종류, 채널 });
    const 메타 = 행만들기(t, r);
    const 기록 = 메타 ? 결과기록(ep, { 계정: t.계정, 게시물ID, ...메타 }) : { ok: true, 주의: [] };
    const ok = Boolean(r.ok) && 기록.ok, 주의 = [...(r.원복실패 ? ['@synkpulse 채널로 되돌리지 못함'] : []), ...기록.주의, ...(기록.저널보존 ? [기록.오류] : [])];
    답.ok &&= ok;
    답.결과.push({ code: t.code, 채널, 게시물ID, ok, ...(r.오류 ? { 오류: 경로가리기(r.오류) } : {}), ...(기록.저널보존 ? { 저널보존: true } : {}), ...(주의.length ? { 주의: 주의.join(', ') } : {}) });
  }
  return 답;
}

/** 문구가 하나라도 걸리면 브라우저를 열지 않는다. 고급 기능 인증을 기다리는 댓글은 아직 끝난 것이 아니다. */
async function 고정댓글(편들, 설정, a, d) {
  const 대상 = 고정댓글대상찾기(편들, 설정, a.채널), 차단 = 중복의심차단(편들, a.채널), 막힘 = 차단.length ? { 차단 } : {};
  const 문구오류 = 대상.flatMap((t) => {
    const errors = String(t.내용 ?? '').trim() ? 금지어검사(t.내용).errors : ['비어 있음'];
    return errors.length ? [{ code: t.code, folder: t.folder, 채널: t.채널, errors }] : [];
  });
  if (문구오류.length) return { ok: false, 대상수: 대상.length, 대상, 문구오류, ...막힘, 결과: [] };
  const 답 = { ok: !차단.length, 대상수: 대상.length, 대상, ...막힘, 결과: [] };
  if (!a.실행) return 답;
  for (const 처음 of 대상) {
    const ep = 편들.find((e) => e.folder === 처음.folder), 토큰 = crypto.randomUUID(), 줄 = { code: 처음.code, 채널: 처음.채널, 게시물ID: 처음.게시물ID };
    let 선점;
    try { 선점 = 댓글선점(ep, 처음, 토큰, d); } catch (e) { 선점 = { 오류: 경로가리기(e.message) }; }
    if (선점.이미고정) { 답.결과.push({ ...줄, ok: true, 고정댓글상태: '고정됨' }); continue; }
    if (선점.오류) { 답.ok = false; 답.결과.push({ ...줄, ok: false, 오류: 선점.오류 }); continue; }
    const t = 선점.대상, { 채널, 게시물ID, 내용, 이미씀, 불확실재확인 } = t;
    const r = await ego부르기(d, ego스크립트생성('고정댓글', { 채널, 게시물ID, 내용, 이미씀, 불확실재확인 }), { 작업: '고정댓글', 채널 });
    const 기록 = 결과기록(ep, { 댓글결과: {
      계정: t.계정, 게시물ID: t.게시물ID, 토큰, 내용: t.내용, 이미씀: t.이미씀, 지금상태: t.지금상태, 시각: 한국시각(d.now),
      r: { ok: Boolean(r.ok), 불확실: Boolean(r.불확실), 댓글있음: r.댓글있음 === true, 누름: r.누름 === true, ...(r.고정댓글상태 ? { 고정댓글상태: r.고정댓글상태 } : {}) },
    } });
    const 상태 = 기록.저널보존 ? null : 댓글행찾기(ep.결과, t)?.고정댓글상태 ?? null, ok = Boolean(r.ok) && 상태 === '고정됨' && 기록.ok;
    const 주의 = [...(r.원복실패 ? ['@synkpulse 채널로 되돌리지 못함'] : []), ...기록.주의, ...(기록.저널보존 ? [기록.오류] : [])];
    답.ok &&= ok;
    답.결과.push({ ...줄, ok, ...(상태 ? { 고정댓글상태: 상태 } : {}), ...(r.오류 ? { 오류: 경로가리기(r.오류) } : {}), ...(기록.저널보존 ? { 저널보존: true } : {}), ...(주의.length ? { 주의: 주의.join(', ') } : {}) });
  }
  return 답;
}

const 댓글행찾기 = (doc, t) => doc.판.find((r) => 같은글(r, t.계정, t.게시물ID));

/**
 * 브라우저를 열기 전에 잠근 채 최신 행을 다시 읽어 이 영상의 고정댓글을 잡는다(비교 후 교체).
 * 이미 고정됐으면 건너뛴다. 다른 실행이 잡고 있으면 그 주인이 살아 있는 동안 열지 않는다.
 * 주인이 죽었으면 그 자리를 넘겨받되, 제출 전인지 뒤인지 모르므로 새로 쓰지 않고 그 글을 화면에서 찾아 고정까지만 하는 재확인으로 시작한다.
 */
function 댓글선점(ep, 처음, 토큰, d = {}) {
  return 결과잠금실행(ep, () => {
    const 최신 = 결과읽기(ep.결과파일, false), row = 댓글행찾기(최신, 처음);
    ep.결과 = 최신;
    if (중복의심있음(최신, 처음.계정)) return { 오류: '같은 채널에 중복의심 영수증이 있어 고정댓글을 중단합니다' }; // 잠금 안의 최신 판(저널 반영 뒤)에서 다시 본다
    if (!row) return { 오류: '고정댓글을 붙일 게시 행을 찾지 못했습니다' };
    if (row.고정댓글상태 === '고정됨') return { 이미고정: true };
    const 새진행 = { token: 토큰, pid: process.pid, startedAt: Date.now(), pid생성시각: 현재PID생성시각(), 단계: '선점' };
    const 진행 = row.댓글진행 || (row.댓글진행토큰 ? { token: row.댓글진행토큰 } : null); // 댓글진행토큰은 옛 모양이라 주인을 모른다
    let t = { ...처음, ...댓글대상값(row, 처음.내용) };
    if (진행) {
      if (pid상태확인(진행, d) !== '사망') return { 오류: '다른 실행이 이 영상의 고정댓글을 처리 중입니다(중단된 작업이면 잠금해제 명령을 사용하세요)' };
      t = { ...t, 내용: row.댓글?.내용 || row.시도댓글?.내용 || 처음.내용, 불확실재확인: true, 지금상태: '댓글확인필요' };
      row.댓글진행 = { ...새진행, 단계: '재확인' };
      delete row.댓글진행토큰;
    } else row.댓글진행 = 새진행;
    if (!row.댓글 && !row.시도댓글) row.시도댓글 = { 시각: 한국시각(d.now), 내용: t.내용 };
    row.고정댓글상태 = '댓글진행중';
    원자적JSON저장(ep.결과파일, 최신);
    return { 대상: t };
  });
}

/**
 * 운영자가 멈춘 실행의 흔적을 푼다. --실행이 없으면 보여 주기만 한다.
 * 게시결과 잠금 자체는 OS가 관리하므로(주인이 죽으면 저절로 풀림) 지우지 않는다. 지금 누가 쥐고 있는지만 알려 준다.
 * --실행은 그 OS 잠금 안에서만 남은 미반영 저널을 합치고 댓글진행을 푼다. 댓글진행은 주인이 죽었을 때만 풀고, 살아 있는 주인은 --강제가 있어야 푼다.
 * 풀 때 시도댓글은 남기고 상태를 댓글확인필요로 바꿔 다음 실행이 새로 쓰지 않고 그 글부터 찾게 한다. 고정됨은 내리지 않는다.
 * 옛 버전이 남긴 「게시결과.json.lock」 파일은 이제 아무것도 막지 않는다. 있으면 안내만 하고 지우지 않는다.
 */
function 잠금해제(ep, a, d) {
  const file = ep.결과파일, 옛잠금 = 옛잠금경로(file);
  const 주인글 = (진행) => (진행 ? { pid: 진행.pid ?? null, startedAt: 진행.startedAt ?? 진행.createdAt ?? null } : null);
  const 진행보기 = (doc) => doc.판.filter((r) => r.댓글진행 || r.댓글진행토큰).map((r) => ({
    계정: 정규계정(r), 게시물ID: r.게시물ID ?? null, 주인: 주인글(r.댓글진행), 상태: pid상태확인(주인글(r.댓글진행) || {}, d), 고정댓글상태: r.고정댓글상태 || null,
  }));
  const 잡힘 = 잠금잡혔나(file);
  const 답 = {
    ok: true, folder: ep.folder,
    잠금: { 방식: 'OS 파일 잠금(실행이 끝나거나 죽으면 저절로 풀림)', 상태: 잡힘 === true ? '사용중' : 잡힘 === false ? '비어있음' : '불명' },
    ...(fs.existsSync(옛잠금) ? { 옛잠금: { 파일: path.basename(옛잠금), 안내: '옛 버전이 남긴 잠금 파일입니다. 남아 있는 동안 게시결과 쓰기를 모두 멈춥니다. 옛 버전 실행이 없으면 확인 후 지워 주세요(이 명령은 지우지 않음)' } } : {}),
    댓글진행: 진행보기(ep.결과), 미반영저널: 저널목록(file).map((f) => path.basename(f)), 해제: [], 남김: [],
  };
  if (답.옛잠금) { // 자동으로 지우지 않고, 남아 있는 동안은 미리 보기도 실행도 멈춘다
    답.ok = false;
    답.오류 = 옛잠금오류().message;
    return 답;
  }
  if (!a.실행 || (!답.댓글진행.length && !답.미반영저널.length)) return 답;
  try {
    파일잠금실행(file, () => {
      const 합친 = 저널반영(file);
      if (합친.length) 답.해제.push(`미반영 저널 ${합친.length}건 반영`);
      const 최신 = 결과읽기(file, false);
      let 바뀜 = false;
      for (const r of 최신.판) {
        if (!r.댓글진행 && !r.댓글진행토큰) continue;
        const 줄 = { 계정: 정규계정(r), 게시물ID: r.게시물ID ?? null, 상태: pid상태확인(주인글(r.댓글진행) || {}, d) };
        if (!a.강제 && 줄.상태 !== '사망') { 답.남김.push(줄); continue; }
        delete r.댓글진행; delete r.댓글진행토큰;
        if (r.고정댓글상태 !== '고정됨') r.고정댓글상태 = '댓글확인필요'; // 썼는지 모르니 다음 실행은 새로 쓰지 않고 시도댓글로 찾는다
        답.해제.push(`고정댓글 진행 ${줄.계정} ${줄.게시물ID}`);
        바뀜 = true;
      }
      if (바뀜) 원자적JSON저장(file, 최신);
      ep.결과 = 최신;
    }, { 대기ms: ep.잠금대기ms ?? 기본잠금대기 });
  } catch (e) {
    답.ok = false; 답.오류 = 경로가리기(e.message);
    return 답;
  }
  답.미반영저널 = 저널목록(file).map((f) => path.basename(f));
  if (답.남김.length) { 답.ok = false; 답.오류 = '살아 있는 실행이 고정댓글을 처리 중이라 그 표시는 남겼습니다(멈춘 작업이 확실하면 --강제를 붙이세요)'; }
  return 답;
}

async function 기본작업실(설정) {
  const { Workspace, readCredential } = require('./작업실예약.js');
  const 자격 = readCredential();
  if (!자격) throw new Error('작업실 자동화 자격이 없습니다. node tools/작업실예약.js 자격으로 먼저 넣어 주세요.');
  const ws = new Workspace(설정.workspaceOrigin);
  await ws.login(자격);
  return ws;
}

async function 성과등록(편들, 설정, a, d) {
  const { 대상, 누락, 미연동선택 } = 성과등록계획(편들, 설정, a.채널);
  const 답 = { ok: 누락.every((x) => x.예상미연동) && !미연동선택.length, 대상수: 대상.length, 대상, 누락수: 누락.length, 누락, ...(미연동선택.length ? { 미연동선택 } : {}), 결과: [] };
  if (!a.실행 || !대상.length) return 답;
  const ws = d.workspaceClient || await 기본작업실(설정);
  for (const t of 대상) {
    const 줄 = { code: t.code, 계정: t.계정, 게시물ID: t.게시물ID };
    try { const r = await ws.post('/api/post-performance', t.입력); 답.결과.push({ ...줄, ok: true, 이미있음: Boolean(r?.existing) }); } catch (e) { 답.ok = false; 답.결과.push({ ...줄, ok: false, 오류: 경로가리기(e.message) }); }
  }
  return 답;
}

async function 실행하기(argv, deps = {}) {
  const a = 인자읽기(argv), d = { root: ROOT, ego실행: 기본ego실행, oEmbed확인: 기본oEmbed확인, now: () => new Date(), pid생성시각조회: 기본pid생성시각조회, 잠금대기ms: 기본잠금대기, ...deps };
  const 설정 = 시즌설정읽기(d.root, a.시즌);
  if (a.명령 === '게시' && !a.대상) throw new Error('게시할 편 폴더를 하나 적어 주세요.');
  const 편들 = 에피소드목록(d.root, 설정, a.대상);
  if (a.대상 && 편들[0]?.시즌밖) throw new Error(`선택한 편은 시즌 ${a.시즌} 설정에 없습니다: ${편들[0].folder}`);
  for (const ep of 편들) {
    ep.잠금대기ms = d.잠금대기ms;
    // 바깥에 쓰는 실행은 남은 미반영 저널부터 결과 파일에 합친다. 잠금을 못 잡으면 겹쳐 읽은 값으로 계속한다(겹쳐 읽기만으로도 다시 올리지 않는다)
    if (a.실행 && ['게시', '재생목록', '고정댓글'].includes(a.명령) && !ep.시즌밖 && 저널목록(ep.결과파일).length) {
      try { 결과잠금실행(ep, () => { ep.결과 = 결과읽기(ep.결과파일, false); }); } catch { /* 위 설명 */ }
    }
  }
  let 답;
  if (a.명령 === '점검') 답 = 점검(편들);
  else if (a.명령 === '게시') 답 = await 게시(편들[0], a, d);
  else if (a.명령 === '잠금해제') 답 = 잠금해제(편들[0], a, d);
  else if (a.명령 === '재생목록') 답 = await 대상마다('재생목록', 편들, 재생목록대상찾기(편들, 설정, a.채널), a, d, (t, r) => (r.ok ? { 재생목록: t.재생목록 } : null), 중복의심차단(편들, a.채널));
  else if (a.명령 === '고정댓글') 답 = await 고정댓글(편들, 설정, a, d);
  else if (a.명령 === '성과등록') 답 = await 성과등록(편들, 설정, a, d);
  else {
    답 = { ok: true, 시각: 한국시각(d.now), ...반응집계(편들, 성과읽기(d.root)) };
    if (a.저장) {
      const 이름 = `오리지널5종_시즌${a.시즌}_성과.json`, { ok, ...자료 } = 답;
      if (a.실행) 원자적JSON저장(path.join(d.root, 마케팅, 이름), { schema: 'synk-orig5-season-reaction/v1', 시즌: a.시즌, ...자료 });
      답[a.실행 ? '저장' : '저장예정'] = `${마케팅}/${이름}`;
    }
  }
  return { 명령: a.명령, 시즌: a.시즌, 실행: a.실행, ...답, exitCode: 답.ok ? 0 : 1 };
}

function 사람글(v) {
  const 줄 = [`${v.명령} 시즌 ${v.시즌}: ${v.ok ? '이상 없음' : '확인할 것 있음'}${(채널명령들.includes(v.명령) || v.명령 === '잠금해제' || v.저장예정) && !v.실행 ? ' (미리 보기, --실행을 붙이면 진행)' : ''}`];
  if (v.명령 === '점검') {
    for (const e of v.편) 줄.push(`${e.code || '시즌 밖'} ${e.folder}: ${채널키들.map((k) => `${k} ${e.채널[k].상태}`).join(', ')}${e.문구.ok ? '' : `\n  문구 오류: ${e.문구.errors.join(' / ')}`}${e.문구.경고 ? `\n  경고: ${e.문구.경고.join(' / ')}` : ''}`);
    if (v.시즌밖.length) 줄.push(`이번 시즌에 넣지 않은 폴더(참고): ${v.시즌밖.map((e) => e.folder + (e.읽기오류 ? '(읽기 오류)' : '')).join(', ')}`);
  }
  else if (v.명령 === '반응요약') {
    const 값 = (본, 수) => (본 ? 수 : '측정 전');
    줄.push(`조회 ${값(v.합계.조회수측정, v.합계.조회수)}, 좋아요 ${값(v.합계.좋아요측정, v.합계.좋아요)}, 댓글 ${값(v.합계.댓글측정, v.합계.댓글)} (게시물 ${v.합계.게시물}개 가운데 ${v.합계.측정}개 측정)`);
    for (const r of v.순위) 줄.push(`${r.순위}위 ${r.code || r.folder}: 조회 ${값(r.조회수측정, r.조회수)}`);
    if (v.저장 || v.저장예정) 줄.push(`${v.저장 ? '저장함' : '저장 예정'}: ${v.저장 || v.저장예정}`);
  } else 줄.push(JSON.stringify(v, null, 2));
  return 줄.join('\n');
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  실행하기(argv).then((v) => {
    console.log(argv.includes('--json') ? JSON.stringify(v, null, 2) : 사람글(v));
    process.exitCode = v.exitCode;
  }).catch((e) => {
    const 오류 = 경로가리기(e.message);
    if (argv.includes('--json')) console.log(JSON.stringify({ ok: false, 오류, exitCode: 1 }, null, 2)); else console.error(오류);
    process.exitCode = 1;
  });
}

module.exports = {
  채널표, 인자읽기, 정규계정, 로컬경로포함, 경로가리기, 금지어검사, 문구검사, 시즌설정읽기, 에피소드목록, 미게시채널찾기, 대표행, 게시결과병합, 결과읽기, 원자적JSON저장,
  잠금경로, 파일잠금실행, 잠금잡혔나, 결과기록, 미반영저널저장, 저널목록, pid상태확인, 현재PID생성시각, 인스타릴스ID추출,
  유튜브선택자, ego스크립트생성, ego결과읽기, 재생목록대상찾기, 고정댓글대상찾기, 성과등록계획, 성과등록대상찾기, 성과읽기, 반응집계, 점검, 캡션정규화, 캡션맞음, X본문정리, 실행하기, 사람글,
};
