// 영업 비공개 원장(설계 docs/설계_자동화_3대파이프라인_20261206.md 5.1 · 5.2, CA9 · CA12).
//   보관 자리: ~/Documents/SYNK-보관함/영업/ (SYNK_SALES_DIR 또는 dir로 바꿀 수 있다. 작업본 · 공용 작업본 안은 거절)
//     프로필.json  강사 이름 · 연락처 · 보내는이메일 · 파일럿결과한줄
//     연락처.json  대상 id별 { to, domains, contactName, confirmed, sourceUrl, orgDisplay, customNote, followupDays, … }
//     원장.json    대상 id별 { status, drafts, firstSentAt, lastSentAt, sentMessageIds, repliedAt, replyMessageIds, replyCount, lastCheckedAt }
//     원장.lock.sqlite  OS 커널 잠금(tools/lib/OS잠금.js)
//   폴더는 0700, 파일은 0600으로 만들고, 쓰기는 같은 폴더 임시 파일 → 이름 바꾸기(원자)로 한다.
// 공개 docs/영업_명단.md에는 정형 열(처음 연락 · 보낸 것 · 마지막 연락 · 상태 · 다음 할 일 · 날짜)만 쓴다(영업명단표갱신).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { REPO, 명단표위치, 명단열쇠, 기관정규화 } from './파서.mjs';

const require = createRequire(import.meta.url);
const { OS잠금 } = require('../../lib/OS잠금.js');
const { 공용작업본 } = require('../../lib/공용작업본.js');
const { addressOK } = require('../../../desktop/src/office-auto-reply-mail-send.cjs');

export const 상태값 = Object.freeze(['찾음', '초안 준비', '임시보관함', '연락함', '답 옴', '만남', '제안함', '계약', '멈춤', '거절']);
// 공개 명단 「상태」 열에 쓸 수 있는 값(GA5 화이트리스트)
export const 공개상태값 = Object.freeze(['찾음', '초안 준비', '임시보관함', '연락함', '답 옴', '보류', '제외']);

// 누구나 쓰는 무료 · 포털 메일 도메인(CA1) — 이 도메인은 연락처 domains에 자동으로 넣지 않고, 발송 · 회신 대조도 정확한 주소로만 한다
export const 공용메일도메인 = Object.freeze(['naver.com', 'gmail.com', 'googlemail.com', 'daum.net', 'hanmail.net', 'kakao.com', 'nate.com', 'outlook.com', 'hotmail.com', 'live.com', 'icloud.com', 'me.com', 'yahoo.com', 'yahoo.co.kr', 'proton.me', 'protonmail.com', 'korea.kr']);
const 공용표 = new Set(공용메일도메인);
export const 공용도메인인가 = (d) => {
  const x = String(d ?? '').trim().toLowerCase().replace(/^@/, '').replace(/\.$/, '');
  return 공용표.has(x) || [...공용표].some((p) => x.endsWith(`.${p}`));
};
const 주소도메인 = (a) => String(a ?? '').split('@').pop().trim().toLowerCase();
export const 단계들 = Object.freeze(['initial', 'followup1', 'followup2']);
export const 파일이름 = Object.freeze({ 프로필: '프로필.json', 연락처: '연락처.json', 원장: '원장.json', 잠금: '원장.lock.sqlite' });

const 오류 = (code, message, 더 = {}) => Object.assign(new Error(`${code}: ${message}`), { code, ...더 });

export function 기본보관폴더(env = process.env) {
  if (env.SYNK_SALES_DIR && String(env.SYNK_SALES_DIR).trim()) return path.resolve(String(env.SYNK_SALES_DIR).trim());
  return path.join(os.homedir(), 'Documents', 'SYNK-보관함', '영업');
}

const 풀기 = (p) => { const q = path.resolve(p); return process.platform === 'win32' ? q.toLowerCase() : q; };
function 실경로(p) {
  let 머리 = path.resolve(p); const 꼬리 = [];
  for (;;) {
    try { return path.join(fs.realpathSync.native(머리), ...꼬리); } catch { /* 없으면 위로 */ }
    const 위 = path.dirname(머리);
    if (위 === 머리) return path.resolve(p);
    꼬리.unshift(path.basename(머리)); 머리 = 위;
  }
}
const 안쪽 = (뿌리, 대상) => { const r = path.relative(풀기(뿌리), 풀기(대상)); return !(r === '..' || r.startsWith(`..${path.sep}`) || path.isAbsolute(r)); };

/** 보관 폴더가 저장소(작업본 · 공용 작업본 · 그 밖의 git 작업본) 밖인지 → 절대 경로. 안이면 SALES_DIR_IN_REPO */
export function 보관폴더확인(dir, { repo = REPO } = {}) {
  const 대상 = path.resolve(dir || 기본보관폴더());
  const 뿌리들 = [repo, 공용작업본(repo)].flatMap((r) => [path.resolve(r), 실경로(r)]);
  const 후보 = [대상, 실경로(대상)];
  if (후보.some((x) => 뿌리들.some((r) => 안쪽(r, x)))) throw 오류('SALES_DIR_IN_REPO', `영업 보관 폴더가 저장소 안이다(${대상}) — 공개 저장소에 연락처가 생기지 않게 저장소 밖 폴더를 쓴다`);
  // 다른 git 작업본 안도 거절한다(상위 어디에든 .git이 있으면)
  for (let p = 실경로(대상); ; p = path.dirname(p)) {
    if (fs.existsSync(path.join(p, '.git'))) throw 오류('SALES_DIR_IN_REPO', `영업 보관 폴더가 git 작업본(${p}) 안이다`);
    if (path.dirname(p) === p) break;
  }
  return 대상;
}

/** 이 폴더가 기본 운영 보관함(SYNK_SALES_DIR 또는 ~/Documents/SYNK-보관함/영업)인지(GC5 구버전 버튼 호환 판정) */
export const 기본보관함인가 = (dir, env = process.env) => 풀기(path.resolve(dir || '')) === 풀기(기본보관폴더(env));

export const 경로들 = (dir) => Object.fromEntries(Object.entries(파일이름).map(([k, v]) => [k, path.join(dir, v)]));

// ── 비공개 폴더 보호(GA3 링크 · GA4 ACL) ───────────────────────────────────────

/** 심볼릭 링크 · 정션이면 PRIVATE_PATH_LINK(없으면 통과) */
export function 링크막기(p) {
  let st;
  try { st = fs.lstatSync(p); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
  if (st.isSymbolicLink()) throw 오류('PRIVATE_PATH_LINK', `비공개 보관 경로가 심볼릭 링크 · 정션이다(${p}) — 링크를 따라 다른 곳에 쓰지 않는다`);
}

// ── Windows ACL 화이트리스트(GB1 · CB3 · CA1) ──────────────────────────────────
//   허용 주체는 지금 사용자(SID · DOMAIN\USER), NT AUTHORITY\SYSTEM(S-1-5-18), BUILTIN\Administrators(S-1-5-32-544) 셋뿐이다.
//   그 밖의 어떤 주체(다른 일반 사용자 한 명, CREATOR OWNER, Users, Everyone …)든 허용 ACE가 하나라도 있으면 비허용으로 잡는다.
//   icacls는 cwd를 대상 폴더로 두고 「.」을 넘긴다 — 출력 첫 줄 머리가 언제나 「.」이라 한국어 Windows(CP949)에서 한글 경로가 깨져도 머리 떼기가 틀리지 않는다.
export const 시스템SID = 'S-1-5-18';
export const 관리자SID = 'S-1-5-32-544';
const 시스템이름들 = Object.freeze(['nt authority\\system', 'system']);
const 관리자이름들 = Object.freeze(['builtin\\administrators', 'administrators']);

/** icacls . 출력 → [{ principal, perms }] (첫 줄 앞의 「.」 머리만 뗀다) */
export function ACL해석(text) {
  const out = [];
  let 첫 = true;
  for (const 원줄 of String(text ?? '').split(/\r?\n/)) {
    let 줄 = 원줄.trim();
    if (!줄) continue;
    if (첫) { 첫 = false; if (줄.startsWith('. ')) 줄 = 줄.slice(2).trim(); else if (줄 === '.') continue; }
    if (/^Successfully processed|^Failed processing|파일을 처리했습니다|처리하지 못했습니다/i.test(줄)) continue;
    const i = 줄.lastIndexOf(':(');
    if (i <= 0) continue;
    out.push({ principal: 줄.slice(0, i).trim(), perms: 줄.slice(i + 1).trim() });
  }
  return out;
}

const 주체풀기 = (p) => String(p ?? '').trim().replace(/^\*/, '').toLowerCase();
/** 허용 주체인지 — me: { sid, name } */
export function 허용주체인가(principal, me = {}) {
  const p = 주체풀기(principal);
  if (!p) return false;
  const 나 = [me.sid, me.name].filter(Boolean).map(주체풀기);
  return 나.includes(p) || p === 시스템SID.toLowerCase() || 시스템이름들.includes(p) || p === 관리자SID.toLowerCase() || 관리자이름들.includes(p);
}

/** 화이트리스트 밖 주체의 허용 ACE → ['주체:(권한)'] (DENY는 읽기를 막을 뿐이라 뺀다) */
export const 비허용ACE찾기 = (text, me = {}) => ACL해석(text)
  .filter((a) => !/\(DENY\)/i.test(a.perms) && !허용주체인가(a.principal, me)).map((a) => `${a.principal}:${a.perms}`);

// 이름만 주면 libuv가 cwd(icacls는 보관 폴더)부터, 그다음 PATH 차례로 찾는다. Git Bash · git 훅은 PATH 앞에 Git의 GNU whoami가 있어
// SID를 못 읽고 멈췄고(12-16), 열린 보관 폴더에 놓인 icacls.exe가 대신 돌 수도 있다. 그래서 Windows에서는 System32 실행 파일을 절대 경로로 부른다
/** whoami · icacls 이름 → Windows는 %SystemRoot%\System32\<이름>.exe 절대 경로, 그 밖은 이름 그대로 */
export const 시스템명령 = (이름, { platform = process.platform, env = process.env } = {}) =>
  (platform === 'win32' ? path.win32.join(env.SystemRoot || env.windir || 'C:\\Windows', 'System32', `${이름}.exe`) : 이름);

/** 비공개 권한 검사의 기본 실행(셸 없음). spawn · platform · env는 시험에서 주입한다 */
export const 기본실행 = (cmd, args, opt = {}, { spawn = spawnSync, platform = process.platform, env = process.env } = {}) =>
  spawn(시스템명령(cmd, { platform, env }), args, { encoding: 'utf8', windowsHide: true, timeout: 30_000, ...opt });

/** 실행 실패의 까닭 한 줄(오류 코드, 또는 종료 코드와 stderr 첫 줄) */
function 실패까닭(r) {
  if (!r) return '결과 없음';
  if (r.error) return r.error.code || r.error.message;
  const 첫줄 = String(r.stderr || '').trim().split(/\r?\n/)[0].slice(0, 80);
  return r.status === 0 ? '출력에 SID 없음' : `종료 ${r.status}${첫줄 ? `: ${첫줄}` : ''}`;
}

/** 지금 Windows 사용자 → { sid, name } (whoami /user /fo csv /nh) */
function 윈도우나(run) {
  const w = run('whoami', ['/user', '/fo', 'csv', '/nh']);
  const 칸 = [...String(w?.stdout || '').matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  const sid = [...String(w?.stdout || '').matchAll(/S-1-[0-9-]+/g)].at(-1)?.[0];
  if (!w || w.status !== 0 || !sid) throw 오류('PRIVATE_DIR_INSECURE_ACL', `현재 사용자 SID를 읽지 못해 비공개 폴더 권한을 확인하지 못했다(whoami ${실패까닭(w)})`);
  return { sid, name: 칸.find((x) => x && !/^S-1-/.test(x)) || '' };
}

function 윈도우ACL검사(run, dir, me) {
  const r = run('icacls', ['.'], { cwd: dir });
  if (!r || r.status !== 0) throw 오류('PRIVATE_DIR_INSECURE_ACL', `icacls로 비공개 폴더 권한을 확인하지 못했다(${dir}, ${실패까닭(r)}) — 확인되지 않은 폴더에는 쓰지 않는다`);
  return 비허용ACE찾기(r.stdout, me);
}

/** icacls /remove:g 인자 — SID 꼴(S-1-… · *S-1-…)은 「*SID」로, 이름은 그대로 */
export const SID주체인자 = (p) => { const x = String(p ?? '').trim(); return /^\*?S-1-[0-9-]+$/i.test(x) ? `*${x.replace(/^\*/, '').toUpperCase()}` : x; };

function 윈도우조임(run, dir, me, 남은) {
  run('icacls', ['.', '/inheritance:r', '/grant:r', `*${me.sid}:(OI)(CI)F`, '/grant:r', `*${시스템SID}:(OI)(CI)F`, '/grant:r', `*${관리자SID}:(OI)(CI)F`], { cwd: dir });
  // 상속을 끊어도 남는 명시 ACE(다른 사용자 · CREATOR OWNER · Users …)는 주체마다 지운다
  // CB3: 고아 SID(S-1-…)는 이름으로 풀 수 없어 icacls가 「*SID」 꼴로만 지운다. 이름 주체는 그대로 넘긴다
  //   (한국어 Windows CP949에서도 SID 꼴은 ASCII라 깨지지 않는다)
  const 주체들 = [...new Set((남은 || []).map((x) => x.slice(0, x.lastIndexOf(':('))))];
  for (const p of 주체들) run('icacls', ['.', '/remove:g', SID주체인자(p)], { cwd: dir });
}

function posix검사(dir) {
  const m = fs.statSync(dir).mode & 0o777;
  return m & 0o077 ? [`mode ${m.toString(8).padStart(3, '0')}`] : [];
}

/**
 * 비공개 폴더가 나 · SYSTEM · Administrators 말고는 읽히지 않는지 확인하고, 아니면 좁힌 뒤 다시 확인한다(GB1).
 *   Windows: icacls .(cwd=dir)로 화이트리스트 밖 허용 ACE를 찾고 → 상속 끊고 셋만 grant:r + 남은 주체 remove:g → 재검사.
 *   POSIX: 그룹 · 다른 사용자 비트가 있으면 0700으로.
 *   재검사에도 남으면 PRIVATE_DIR_INSECURE_ACL로 던진다(쓰지 않는다). platform · run · checkAcl · tighten은 시험에서 주입한다(권한검사설정으로도).
 */
export function 비공개권한검사및조임(dir, 옵션 = {}) {
  const { platform = 권한설정.platform ?? process.platform, run = 권한설정.run ?? 기본실행, checkAcl = 권한설정.checkAcl, tighten = 권한설정.tighten, onCheck = 권한설정.onCheck } = 옵션;
  if (onCheck) onCheck(dir, platform);
  let 나 = null;
  const 내정보 = () => (나 ||= 윈도우나(run));
  const 검사 = checkAcl || (platform === 'win32' ? (d) => 윈도우ACL검사(run, d, 내정보()) : posix검사);
  const 처음 = 검사(dir);
  if (!처음.length) return { ok: true, tightened: false };
  const 조임 = tighten || (platform === 'win32' ? (d) => 윈도우조임(run, d, 내정보(), 처음) : (d) => fs.chmodSync(d, 0o700));
  조임(dir);
  const 남음 = 검사(dir);
  if (남음.length) throw 오류('PRIVATE_DIR_INSECURE_ACL', `비공개 폴더(${dir})가 나 · SYSTEM · Administrators 밖의 주체에게 열려 있고 좁히지 못했다: ${남음.join(', ')}`);
  return { ok: true, tightened: true, before: 처음 };
}

// 시험 · 진단용 기본 옵션(CA1: 초기화 · 연락처저장 · 꾸러미만들기가 같은 검사를 거치는지 보이게 한다)
const 권한설정 = {};
/** 시험용: 비공개 권한 검사의 기본 옵션(platform · run · checkAcl · tighten · onCheck)을 바꾼다. 빈 객체면 되돌린다 */
export function 권한검사설정(v = {}) {
  for (const k of Object.keys(권한설정)) delete 권한설정[k];
  Object.assign(권한설정, v || {});
  권한확인함.clear();
}

const 권한확인함 = new Set();
/** 시험용: 프로세스 안 권한 확인 기억을 비운다 */
export const 권한확인기억비우기 = () => 권한확인함.clear();

function 폴더만들기(dir) {
  링크막기(dir);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  링크막기(dir);
  const 열쇠 = 풀기(dir);
  if (!권한확인함.has(열쇠)) { 비공개권한검사및조임(dir); 권한확인함.add(열쇠); }
}

const 조각꼴 = /^[A-Za-z0-9가-힣_][A-Za-z0-9가-힣._-]{0,79}$/;
/**
 * 비공개 뿌리 아래 하위 폴더를 한 칸씩 만든다(GA3). 칸마다 링크 · 정션이면 막고, 다 만든 뒤 실경로가 뿌리 실경로 안이며 저장소 밖인지 확인한다.
 */
export function 안전하위폴더(뿌리, ...조각들) {
  for (const c of 조각들) if (!조각꼴.test(String(c)) || c === '.' || c === '..') throw 오류('PRIVATE_PATH_INVALID', `폴더 이름 꼴이 틀리다: ${c}`);
  폴더만들기(뿌리);
  let p = path.resolve(뿌리);
  for (const c of 조각들) {
    p = path.join(p, c);
    링크막기(p);
    try { fs.mkdirSync(p, { mode: 0o700 }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
    링크막기(p);
    if (!fs.statSync(p).isDirectory()) throw 오류('PRIVATE_PATH_INVALID', `폴더가 아니다: ${p}`);
  }
  const 실뿌리 = fs.realpathSync.native(뿌리), 실 = fs.realpathSync.native(p);
  if (!안쪽(실뿌리, 실)) throw 오류('PRIVATE_PATH_ESCAPE', `비공개 폴더 실경로가 보관 폴더 밖이다(${실})`);
  보관폴더확인(실);
  return p;
}

/** 같은 폴더 임시 파일(0600)에 쓰고 이름을 바꾼다(폴더 · 파일 자리 모두 링크면 거절) */
// 시험용 쓰기 훅(GB3): 파일 쓰기 직전에 불러 던지면 그 쓰기가 실패한 것처럼 된다(EBUSY · 정전 흉내)
let 쓰기훅 = null;
/** 시험용: 원자쓰기 직전 훅을 건다(null이면 푼다) */
export function 쓰기훅설정(fn = null) { 쓰기훅 = typeof fn === 'function' ? fn : null; }

export function 원자쓰기(파일, 글) {
  폴더만들기(path.dirname(파일));
  링크막기(파일);
  if (쓰기훅) 쓰기훅(파일);
  const 임시 = `${파일}.${process.pid}.${crypto.randomBytes(3).toString('hex')}.tmp`;
  fs.writeFileSync(임시, 글, { mode: 0o600, flag: 'wx' });
  try { fs.renameSync(임시, 파일); } catch (e) { try { fs.rmSync(임시, { force: true }); } catch { /* 무시 */ } throw e; }
  try { fs.chmodSync(파일, 0o600); } catch { /* 무시 */ }
}
export const JSON쓰기 = (파일, v) => 원자쓰기(파일, `${JSON.stringify(v, null, 2)}\n`);

export const 빈프로필 = () => ({ schema: 'synk-sales-profile/v1', 강사이름: '', 직함: 'SYNK SHIFT 강사, SYNK 대표', 강사연락처: '', 보내는이메일: '', 파일럿결과한줄: '' });
export const 빈연락처 = () => ({ schema: 'synk-sales-contacts/v1', contacts: {} });
export const 새보관함id = () => crypto.randomBytes(16).toString('hex');
export const 보관함id꼴 = /^[0-9a-f]{32}$/;
// GC5: 원장.json에만 두는 비공개 보관함 id(공개 저장소 · 텔레그램 글에 내지 않는다). 승인 요청 meta.vaultId와 맞을 때만 클레임한다
export const 빈원장 = () => ({ schema: 'synk-sales-ledger/v1', vaultId: 새보관함id(), entries: {}, archivedEntries: [] });

/** 없을 때만 초기 템플릿을 만든다(기존 파일은 절대 덮지 않는다) → { dir, created, existing } */
export function 초기화({ dir, repo = REPO } = {}) {
  const d = 보관폴더확인(dir || 기본보관폴더(), { repo });
  폴더만들기(d);
  const p = 경로들(d);
  // GA5: 보관함id와 같은 원장 잠금 안에서 만든다(동시에 vaultId를 두 번 정하지 않는다)
  return 잠금안({ dir: d }, (_d, 잠금) => {
    const created = [], existing = [];
    for (const [이름, 값] of [['프로필', 빈프로필()], ['연락처', 빈연락처()], ['원장', 빈원장()]]) {
      try {
        잠금.지키기();
        fs.writeFileSync(p[이름], `${JSON.stringify(값, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
        created.push(파일이름[이름]);
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        existing.push(파일이름[이름]);
      }
    }
    return { dir: d, created, existing };
  });
}

function JSON읽기(파일, 기본) {
  let t;
  try { t = fs.readFileSync(파일, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return 기본(); throw e; }
  try { return JSON.parse(t.replace(/^﻿/, '')); } catch { throw 오류('SALES_FILE_BROKEN', `${path.basename(파일)}이 깨져 있다`); }
}

export function 프로필읽기({ dir } = {}) {
  const v = JSON읽기(경로들(보관폴더확인(dir || 기본보관폴더())).프로필, 빈프로필);
  return { ...빈프로필(), ...(v && typeof v === 'object' ? v : {}) };
}
export function 연락처읽기({ dir } = {}) {
  const v = JSON읽기(경로들(보관폴더확인(dir || 기본보관폴더())).연락처, 빈연락처);
  if (!v || typeof v.contacts !== 'object' || Array.isArray(v.contacts)) throw 오류('SALES_FILE_BROKEN', '연락처.json의 꼴이 틀리다');
  return v;
}
export function 원장읽기({ dir } = {}) {
  const v = JSON읽기(경로들(보관폴더확인(dir || 기본보관폴더())).원장, 빈원장);
  if (!v || typeof v.entries !== 'object' || Array.isArray(v.entries)) throw 오류('SALES_FILE_BROKEN', '원장.json의 꼴이 틀리다');
  return v;
}

/** 원장 파일 원문 읽기 → 객체 · 없으면 null(ENOENT만). 권한 · EBUSY는 그대로 던지고, 깨졌으면 SALES_FILE_BROKEN */
function 원장원문읽기(파일) {
  let t;
  try { t = fs.readFileSync(파일, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  let v;
  try { v = JSON.parse(t.replace(/^\uFEFF/, '')); } catch { throw 오류('SALES_FILE_BROKEN', `${path.basename(파일)}이 깨져 있다`); }
  if (!v || typeof v.entries !== 'object' || Array.isArray(v.entries)) throw 오류('SALES_FILE_BROKEN', '원장.json의 꼴이 틀리다');
  return v;
}

/**
 * 비공개 보관함 id(GC5 · GB13 · CB2) — 결정적으로 하나만 정한다.
 *   ① 원장 파일이 있고 vaultId가 맞으면 그대로.
 *   ② 원장 파일이 있는데 vaultId가 없는 옛 원장이면 잠금 안에서 다시 읽어 entries 등 모든 값을 그대로 둔 채 vaultId만 한 번 채운다.
 *   ③ 원장 파일이 정말 없을 때(ENOENT)만 잠금 안에서 다시 확인하고 빈 원장에 vaultId를 넣어 만든다.
 *   읽기 권한 오류 · EBUSY · 깨진 JSON은 빈 원장으로 덮지 않고 그대로 던진다.
 */
export function 보관함id({ dir } = {}) {
  const d = 보관폴더확인(dir || 기본보관폴더());
  const 파일 = 경로들(d).원장;
  const 처음 = 원장원문읽기(파일);
  if (처음 && 보관함id꼴.test(String(처음.vaultId || ''))) return 처음.vaultId;
  return 잠금안({ dir: d }, (_d, 잠금) => {
    let v = 원장원문읽기(파일);
    // GA5: 잠금 밖에서 읽은 뒤 원장이 생겼으면(초기화 등 다른 작업) 메모리 난수를 내지 않고 디스크 원장을 다시 읽는다
    if (!v && fs.existsSync(파일)) v = 원장원문읽기(파일);
    if (v && 보관함id꼴.test(String(v.vaultId || ''))) return v.vaultId;
    if (!v) v = 빈원장();
    else v.vaultId = 새보관함id();
    잠금.지키기();
    JSON쓰기(파일, v);
    return v.vaultId;
  });
}

/** 원장 한 줄의 기본 꼴 */
export const 빈항목 = () => ({
  status: '찾음', drafts: {}, localDrafts: {}, firstSentAt: null, lastSentAt: null, sentMessageIds: [], sentThreadIds: [], sentAccounts: [], sentStages: {}, manualSent: [],
  repliedAt: null, replyMessageIds: [], replyLog: [], notifiedReplyIds: [], notifyingReplyIds: [], replyCount: 0, lastCheckedAt: null,
});
//   drafts[stage]      Gmail 임시보관함 적재 기록(draftId · status ready | uploading | uncertain …) — 로컬 꾸러미가 덮지 않는다(GB4 · CB1)
//   localDrafts[stage] 로컬 .eml 꾸러미 기록(꾸러미 --실행)
//   sentStages[stage]  실제로 보낸 단계(GC7) { at, messageId }
//   manualSent         운영자가 직접 등록한 발송 이력 [{ stage, subject, messageId, threadId, registeredAt }](GB6)
//   orgEpoch           기관 세대 번호(GB1 · GB2 · GB3) — --기관바꿈으로 원장 항목을 새로 열 때마다 1씩 오른다. 연락처.json에도 같은 값을 둔다
//   orgChangedAt       기관을 바꾼 시각(ISO)
export const 세대 = (e) => (Number.isInteger(e?.orgEpoch) && e.orgEpoch >= 1 ? e.orgEpoch : 1);
// GA1: 세대(orgEpoch)가 없던 구버전 원장 항목을 처음 다듬을 때 한 번 각인한다 — 그 항목만 기관 · 세대 없는 옛 연락처를 이어 쓸 수 있다
const 구버전항목인가 = (e) => Boolean(e && typeof e === 'object' && Object.keys(e).length && !(Number.isInteger(e.orgEpoch) && e.orgEpoch >= 1));
export const 항목다듬기 = (e) => ({
  ...빈항목(), ...(e || {}), orgEpoch: 세대(e), ...(구버전항목인가(e) ? { legacyMigrated: true } : {}), drafts: { ...(e?.drafts || {}) }, localDrafts: { ...(e?.localDrafts || {}) }, sentMessageIds: [...(e?.sentMessageIds || [])],
  sentThreadIds: [...(e?.sentThreadIds || [])], sentAccounts: [...(e?.sentAccounts || [])], sentStages: { ...(e?.sentStages || {}) }, manualSent: [...(e?.manualSent || [])],
  replyMessageIds: [...(e?.replyMessageIds || [])], replyLog: [...(e?.replyLog || [])], notifiedReplyIds: [...(e?.notifiedReplyIds || [])],
  notifyingReplyIds: [...(e?.notifyingReplyIds || [])],
});

/**
 * 단계 상태 단일 파생(GB10 · GC7) — sentStages · manualSent · sentMessageIds · skippedStages를 한 곳에서 해석한다.
 *   sentStagesSet: 실제로 보낸 것으로 확인된 단계(sentStages. 옛 원장은 보낸 기록이 있으면 첫 메일만)
 *   hasSent(stage): 그 단계를 이미 보냈거나 운영자가 보냈다고 등록했는지(초안 중복 방지용)
 *   sentItemLabel: 공개 명단 「보낸 것」 — sentStagesSet에 있는 단계만 조합한다(없는 1차를 지어내지 않는다)
 */
export function 단계상태요약(e) {
  const sentStagesSet = new Set(Object.keys(e?.sentStages || {}).filter((k) => 단계들.includes(k) && e.sentStages[k]));
  // GA3: 단계가 하나도 기록되지 않은 구버전 원장(sentStages 비어 있음)만 보낸 기록(sentMessageIds)을 첫 제안으로 본다.
  //   단계가 하나라도 명시돼 있으면 단계 미확정 추가 발송(첫 메일 수정본 · 일반 발송)을 initial로 억지 귀속하지 않는다
  const 단계메시지 = new Set(Object.values(e?.sentStages || {}).map((v) => v?.messageId).filter(Boolean));
  if (!단계메시지.size && (e?.sentMessageIds || []).length) sentStagesSet.add('initial');
  const 등록단계 = new Set((e?.manualSent || []).map((m) => m?.stage).filter((s) => 단계들.includes(s)));
  const hasSent = (stage) => sentStagesSet.has(stage) || 등록단계.has(stage) || Boolean(e?.sentStages?.[stage]?.messageId)
    || (stage === 'initial' && (e?.sentMessageIds || []).length > 0);
  const 첫 = sentStagesSet.has('initial'), 일 = sentStagesSet.has('followup1'), 이 = sentStagesSet.has('followup2');
  const 팔로업말 = 일 && 이 ? '1~2차 팔로업' : 일 ? '1차 팔로업' : 이 ? '2차 팔로업' : '';
  const sentItemLabel = [첫 ? '첫 제안' : '', 팔로업말].filter(Boolean).join(' · ');
  return { sentStagesSet, hasSent, sentItemLabel, skippedStages: [...(e?.skippedStages || [])] };
}

/** 실제로 보낸 단계 집합(GC7) — 단계상태요약(e).sentStagesSet */
export const 보낸단계들 = (e) => 단계상태요약(e).sentStagesSet;

/**
 * 원장 항목과 세대가 맞는 연락처만 돌려준다(GB1 · GB3 이중 안전) → 연락처 또는 null.
 *   원장 항목이 있으면: 기관이 명시적으로 다르거나, 연락처 orgEpoch가 원장과 다르거나,
 *   연락처에 orgEpoch가 없으면서 원장이 기관 교체를 겪었으면(2세대 이상 · orgChangedAt) 옛 기관 연락처로 보고 null.
 *   보상 롤백이 실패하거나 정전으로 원장만 새 세대가 되어도 옛 주소가 새 기관 초안 · 발송 대조에 쓰이지 않는다.
 */
export function 유효연락처(contact, entry) {
  if (!contact || typeof contact !== 'object') return null;
  // 12-14 첫 연락: 문의 양식(form) · 못 찾음(none) 연락처와 받는 주소가 없는 연락처는 옛 경로(초안 · 대조 · 팔로업)에서 연락처가 없는 것과 같다
  if (!연락처메일인가(contact)) return null;
  return 세대맞는연락처(contact, entry);
}

/** 연락처가 지금 원장의 같은 기관 · 같은 세대의 것인가 → contact | null(채널은 따지지 않는다. 연락처 저장이 채널을 바꿀 때 앞 칸을 이을지 가른다, 12-14 카본 CB1) */
export function 세대맞는연락처(contact, entry) {
  if (!contact || typeof contact !== 'object') return null;
  if (!entry || typeof entry !== 'object') return contact;
  const 원장세대 = 세대(entry);
  if (entry.org && contact.org && 기관정규화(entry.org) !== 기관정규화(contact.org)) return null;
  if (contact.orgEpoch != null) return contact.orgEpoch === 원장세대 ? contact : null;
  // GA2 · CA3: 세대가 없는 옛 연락처는 원장이 기관 교체를 겪었을 때(2세대 이상 · orgChangedAt) 무효다.
  if (원장세대 !== 1 || entry.orgChangedAt) return null;
  // GA1: 기관 · 세대가 모두 빈 옛 연락처는 구버전 원장(세대 없음 · 마이그레이션 각인)이거나 원장에 기관명이 없을 때만 이어 쓴다.
  //   새 1세대 원장이 특정 기관(orgName · org · 등록 발송의 기관)을 갖고 있으면 그 기관 것이라는 증거가 없어 null로 본다
  //   (A의 옛 연락처가 새로 등록한 B의 팔로업 수신 주소로 쓰이지 않게)
  if (!String(contact.org || '').trim()) {
    const 구버전 = !(Number.isInteger(entry.orgEpoch) && entry.orgEpoch >= 1) || entry.legacyMigrated === true;
    const 기관명 = entry.orgName || entry.org || (entry.manualSent || []).find((m) => m?.org)?.org || '';
    if (!구버전 && String(기관명).trim()) return null;
  }
  return contact;
}

/** 원장 항목의 기관 · 세대가 기대값과 같은지(GC3 · GC4) — 기대 org가 있고 지금 org가 있으면 정규화해서 비교한다 */
export function 같은세대인가(entry, { org, orgEpoch } = {}) {
  if (orgEpoch != null && 세대(entry) !== Number(orgEpoch)) return false;
  if (org && entry?.org && 기관정규화(org) !== 기관정규화(entry.org)) return false;
  return true;
}

/** OS 잠금 안에서 fn을 돌린다. 잠금을 못 잡으면 SALES_LOCK_BUSY */
export function 잠금안({ dir, 기다림ms = 15_000 } = {}, fn) {
  const d = 보관폴더확인(dir || 기본보관폴더());
  폴더만들기(d);
  const 잠금 = OS잠금(경로들(d).잠금, { 기다림ms });
  if (잠금.busy) throw 오류('SALES_LOCK_BUSY', '다른 영업 작업이 원장을 쓰는 중이다');
  try { return fn(d, 잠금); } finally { 잠금.풀기(); }
}

/** 잠금 안에서 최신 원장을 읽고 fn(원장)으로 고친 뒤 원자 저장한다 → fn의 반환값 */
export function 원장갱신({ dir, 기다림ms } = {}, fn) {
  return 잠금안({ dir, 기다림ms }, (d, 잠금) => {
    const 원장 = 원장읽기({ dir: d });
    if (!보관함id꼴.test(String(원장.vaultId || ''))) 원장.vaultId = 새보관함id();
    const r = fn(원장);
    잠금.지키기();
    JSON쓰기(경로들(d).원장, 원장);
    return r;
  });
}

const 안전글 = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);
// 연락처 채널(12-14 첫 연락): mail(받는 주소 있음) · form(문의 양식 주소) · none(못 찾음). 채널 칸이 없는 옛 연락처는 mail이다
export const 연락처채널들 = Object.freeze(['mail', 'form', 'none']);
export const 연락처채널 = (c) => (c && typeof c === 'object' && 연락처채널들.includes(c.channel) ? c.channel : 'mail');
export const 연락처메일인가 = (c) => 연락처채널(c) === 'mail' && addressOK(c?.to);
const 확인일꼴 = /^\d{4}-\d{2}-\d{2}$/;
const 언어꼴 = /^[a-z]{2}$/;
function https주소(v, 이름) {
  let u;
  try { u = new URL(String(v)); } catch { throw 오류('INVALID_SOURCE_URL', `${이름}이 주소가 아니다`); }
  if (u.protocol !== 'https:' || !u.hostname || u.username || u.password) throw 오류('INVALID_SOURCE_URL', `${이름}은 https:// 공식 누리집 주소여야 한다`);
  return u.href;
}
const 도메인꼴 = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
export const 연락처id꼴 = /^(?:SHIFT-[AB]\d{1,2}|LIST-[0-9a-f]{8})$/;
const 도메인다듬기 = (x) => String(x ?? '').trim().toLowerCase().replace(/^@/, '');

/**
 * 연락처 한 곳을 저장한다(잠금 안 원자 쓰기) → 저장한 값.
 *   부분 갱신(GA2 · CA2): undefined가 아닌 필드만 바꾸고 나머지(customSubject · customBody · customNote · orgDisplay · contactName ·
 *   followupDays · sourceUrl · confirmed · org …)는 그대로 둔다. to가 바뀌면 이번에 confirmed: true를 주지 않은 한 confirmed를 false로 돌린다.
 *   도메인(GB9): 직접 지정(--도메인)은 manualDomains, 받는 주소에서 자동 추론은 autoDomains에 따로 둔다. 주소만 바꾸면 autoDomains만 바뀐다.
 *   domains는 두 배열의 합(옛 꼴 호환). 공용 메일 도메인(gmail.com · naver.com …)은 어느 쪽에도 넣지 않는다(CA1).
 *   org(GB8): 저장된 연락처 · 원장의 기관과 다른 기관이면 ORG_MISMATCH. allowOrgChange(--기관바꿈)면 같은 잠금 안에서
 *   새 기관 연락처를 처음부터 만들고, 이전 기관의 원장 항목은 원장.archivedEntries에 보존한 뒤 새 기관 원장 항목(org: 새 기관)을 연다.
 */
export function 연락처저장({ dir, id, to, domains, contactName, confirmed, sourceUrl, orgDisplay, customNote, followupDays, customSubject, customBody, org, allowOrgChange, rebindOrg = false,
  channel, formUrl, noneReason, sourceNote, checkedOn, window: 창구, lang, personal, now = Date.now() } = {}) {
  const 바꿈허용 = Boolean(allowOrgChange ?? rebindOrg);
  if (typeof id !== 'string' || !연락처id꼴.test(id)) throw 오류('INVALID_ID', `대상 id 꼴이 틀리다: ${id}`);
  if (to !== undefined && !addressOK(to)) throw 오류('INVALID_TO', '받는 주소가 RFC 5322 주소가 아니다');
  if (channel !== undefined && !연락처채널들.includes(channel)) throw 오류('INVALID_CHANNEL', `채널은 ${연락처채널들.join(' · ')} 중 하나다`);
  if (channel !== undefined && channel !== 'mail' && to !== undefined) throw 오류('INVALID_CHANNEL', '양식 · 못 찾음 연락처에는 받는 주소를 함께 주지 않는다');
  if (channel === 'form' && !formUrl) throw 오류('INVALID_FORM_URL', '양식 연락처에는 문의 양식 주소가 있어야 한다');
  if (channel === 'none' && !String(noneReason ?? '').trim()) throw 오류('INVALID_NONE_REASON', '못 찾음 연락처에는 까닭이 있어야 한다');
  const 양식주소 = formUrl ? https주소(formUrl, '문의 양식 주소') : undefined;
  if (checkedOn !== undefined) {
    // 확인일은 실제 있는 날짜이고 오늘(한국 날짜)이나 그 앞이다(12-14 GPT GB15)
    const s = String(checkedOn);
    const 진짜 = 확인일꼴.test(s) && Number.isFinite(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
    if (!진짜) throw 오류('INVALID_CHECKED_ON', '확인일은 실제 있는 날짜(YYYY-MM-DD)다');
    if (s > new Date(Number(now) + 9 * 3_600_000).toISOString().slice(0, 10)) throw 오류('INVALID_CHECKED_ON', '확인일은 오늘(한국 날짜)이나 그 앞이어야 한다');
  }
  if (lang !== undefined && !언어꼴.test(String(lang))) throw 오류('INVALID_LANG', '언어는 두 글자 소문자 코드다(ko, mn …)');
  if (sourceUrl != null && sourceUrl !== '') https주소(sourceUrl, 'sourceUrl');
  if (followupDays != null && !(Number.isInteger(followupDays) && followupDays >= 1 && followupDays <= 60)) throw 오류('INVALID_FOLLOWUP_DAYS', 'followupDays는 1~60 사이 정수다');
  let 준도메인;
  if (domains !== undefined) {
    준도메인 = [...new Set((Array.isArray(domains) ? domains : []).map(도메인다듬기).filter(Boolean))];
    if (준도메인.some((x) => !도메인꼴.test(x))) throw 오류('INVALID_DOMAIN', '도메인 꼴이 틀리다');
    const 공용 = 준도메인.filter(공용도메인인가);
    if (공용.length) throw 오류('PUBLIC_DOMAIN_NOT_ALLOWED', `누구나 쓰는 메일 도메인은 기관 도메인으로 넣지 않는다(정확한 주소로만 맞춘다): ${공용.join(', ')}`);
  }
  const 새기관 = org !== undefined && String(org).trim() ? String(org).trim() : null;
  return 잠금안({ dir }, (d, 잠금) => {
    const v = 연락처읽기({ dir: d });
    const 원장 = 원장읽기({ dir: d });
    let 앞 = v.contacts[id] && typeof v.contacts[id] === 'object' ? v.contacts[id] : null;
    const 원래앞 = 앞;
    const 원장앞 = 원장.entries[id] && typeof 원장.entries[id] === 'object' ? 원장.entries[id] : null;
    const 원장세대 = 세대(원장앞);
    const 명시다름 = (a) => Boolean(a && 새기관 && 기관정규화(a) !== 기관정규화(새기관));
    let 원장바뀜 = false, 세대값 = 원장세대;
    if (!바꿈허용) {
      if (명시다름(앞?.org) || 명시다름(원장앞?.org)) {
        const 연 = 명시다름(앞?.org);
        throw 오류('ORG_MISMATCH', `${id}에 저장된 ${연 ? '연락처' : '원장'}은 다른 기관(${연 ? 앞.org : 원장앞.org})의 것이다 — 명단이 바뀌었으면 확인한 뒤 --기관바꿈으로 새로 등록한다`);
      }
      // 세대가 맞지 않는 옛 기관 연락처(롤백 실패 · 정전으로 남은 것)는 이어 쓰지 않고 처음부터 만든다(양식 · 못 찾음 연락처도 같은 기관 · 세대면 잇는다)
      if (앞 && !세대맞는연락처(앞, 원장앞)) 앞 = null;
    } else if (새기관) {
      // GB2: 원장이 이미 새 기관이면 원장다름 = false — 새 기관의 발송 이력을 지우지 않는다
      const 원장다름 = Boolean(원장앞 && (!원장앞.org || 기관정규화(원장앞.org) !== 기관정규화(새기관)));
      // GB1: 옛 연락처는 같은 기관 · 같은 세대임이 증명될 때만 보존한다(기관이 비어 있던 옛 연락처도 초기화)
      const 보존 = Boolean(앞 && 앞.org && 기관정규화(앞.org) === 기관정규화(새기관) && !원장다름 && (앞.orgEpoch == null || 앞.orgEpoch === 원장세대));
      if (!보존) 앞 = null;
      if (!원장앞 && 원래앞 && !보존) {
        // GA1: 연락처만 있고 원장 항목이 없어도 기관을 바꾸면 원장 항목을 열어 세대를 올린다(그사이 옛 기관 꾸러미가 새 기관 원장에 쓰이지 않게)
        세대값 = (Number.isInteger(원래앞.orgEpoch) && 원래앞.orgEpoch >= 1 ? 원래앞.orgEpoch : 1) + 1;
        원장.entries[id] = { ...빈항목(), org: 새기관, orgEpoch: 세대값, orgChangedAt: new Date().toISOString() };
        원장바뀜 = true;
      } else if (원장다름) {
        // 이전 기관의 이력은 지우지 않고 보존한다(발송 · 회신 기록, 초안 기록 모두)
        if (!Array.isArray(원장.archivedEntries)) 원장.archivedEntries = [];
        const 지금 = new Date().toISOString();
        원장.archivedEntries.push({ id, org: 원장앞.org || null, orgEpoch: 원장세대, archivedAt: 지금, entry: 원장앞 });
        세대값 = 원장세대 + 1;
        원장.entries[id] = { ...빈항목(), org: 새기관, orgEpoch: 세대값, orgChangedAt: 지금 };
        원장바뀜 = true;
      } else if (원장앞 && !(Number.isInteger(원장앞.orgEpoch) && 원장앞.orgEpoch >= 1)) {
        원장.entries[id] = { ...원장앞, orgEpoch: 원장세대, legacyMigrated: true };
        원장바뀜 = true;
      }
    } else if (앞 && !세대맞는연락처(앞, 원장앞)) {
      // CA1: --기관바꿈인데 기관을 주지 않은 호출도 세대가 맞지 않는 옛 연락처는 이어 쓰지 않는다
      앞 = null;
    }
    // 원장(새 세대)을 먼저 쓰고 연락처(같은 세대)를 쓴다. 연락처 쓰기가 실패하면 원장 이전 바이트 복원을 시도한다(GB3, 12-14 GPT GB8: 두 채널 모두 같은 절차)
    const 함께쓰기 = () => {
      잠금.지키기();
      const 원장파일 = 경로들(d).원장;
      let 원장이전 = null;
      if (원장바뀜) {
        try { 원장이전 = fs.readFileSync(원장파일); } catch (e) { if (e.code !== 'ENOENT') throw e; }
        if (!보관함id꼴.test(String(원장.vaultId || ''))) 원장.vaultId = 새보관함id();
        JSON쓰기(원장파일, 원장);
      }
      try { JSON쓰기(경로들(d).연락처, v); } catch (e) {
        if (원장바뀜) {
          try { if (원장이전) 원자쓰기(원장파일, 원장이전); else fs.rmSync(원장파일, { force: true }); } catch { /* 세대 불일치가 막는다 */ }
        }
        throw e;
      }
    };
    // 채널: 준 값, 아니면 받는 주소를 줬으면 mail, 아니면 앞 연락처의 채널(유효하지 않은 앞 연락처는 이미 null)
    const 새채널 = channel !== undefined ? channel : (to !== undefined ? 'mail' : (앞 ? 연락처채널(앞) : 'mail'));
    if (새채널 !== 'mail') {
      // 양식 · 못 찾음에 쓰지 않는 칸은 저장하지 않고 거절한다(12-14 GPT GB7)
      const 안맞는칸 = Object.entries({ contactName, confirmed, domains, followupDays, customSubject, customBody, personal }).filter(([, x]) => x !== undefined).map(([k]) => k);
      if (안맞는칸.length) throw 오류('INVALID_OPTION_FOR_CHANNEL', `양식 · 못 찾음 연락처에는 ${안맞는칸.join(', ')} 칸을 두지 않는다`);
      // 양식 · 못 찾음: 받는 주소와 도메인을 남기지 않는다(옛 경로가 to만 보고 쓰는 일이 없게). 확인 기록 칸만 둔다
      // 확인 기록(출처 · 확인일 · 양식 주소 · 까닭)은 같은 채널의 앞 연락처에서만 잇는다. 기관이 바뀐 옛 연락처(원래앞)는 쓰지 않는다(12-14 카본 CB1)
      const 옛 = 앞 && 연락처채널(앞) === 새채널 ? 앞 : null;
      // 표시 이름과 메모는 채널이 바뀌어도 같은 기관 · 같은 세대의 앞 연락처에서 이어 오고, 이번에 준 값이 이긴다(12-14 GPT GB7)
      const 값 = {
        channel: 새채널, confirmed: false, contactName: '', sourceUrl: '',
        orgDisplay: orgDisplay !== undefined ? 안전글(orgDisplay, 80) : (앞?.orgDisplay || ''),
        customNote: customNote !== undefined ? 안전글(customNote, 300) : (앞?.customNote || ''),
        ...(새채널 === 'form' ? { formUrl: 양식주소 ?? 옛?.formUrl } : { noneReason: 안전글(noneReason ?? 옛?.noneReason, 200) }),
      };
      if (새채널 === 'form' && !값.formUrl) throw 오류('INVALID_FORM_URL', '양식 연락처에는 문의 양식 주소가 있어야 한다');
      if (새채널 === 'none' && !값.noneReason) throw 오류('INVALID_NONE_REASON', '못 찾음 연락처에는 까닭이 있어야 한다');
      값.sourceUrl = sourceUrl !== undefined ? (sourceUrl ? String(sourceUrl) : '') : (옛?.sourceUrl || '');
      값.sourceNote = 안전글(sourceNote !== undefined ? sourceNote : 옛?.sourceNote, 200);
      if (!값.sourceNote) delete 값.sourceNote;
      값.checkedOn = checkedOn !== undefined ? String(checkedOn) : (옛?.checkedOn || '');
      // 창구와 언어는 채널이 바뀌어도 같은 기관 · 세대의 앞 연락처에서 잇는다
      값.window = 안전글(창구 !== undefined ? 창구 : 앞?.window, 60);
      if (lang !== undefined) 값.lang = String(lang); else if (앞?.lang) 값.lang = 앞.lang;
      if (새기관) 값.org = 새기관; else if (앞?.org) 값.org = 앞.org;
      // 못 찾은 곳도 출처와 확인일을 남긴다(완료 조건 1, 12-14 GPT GB16)
      if (!값.checkedOn) throw 오류('INVALID_CHECKED_ON', '양식 · 못 찾음 연락처에는 확인일(--확인일)이 있어야 한다');
      if (!값.sourceUrl && !값.sourceNote && !(새채널 === 'form' && 값.formUrl)) throw 오류('INVALID_SOURCE', '양식 · 못 찾음 연락처에는 출처(--출처나 --출처메모)가 있어야 한다');
      값.orgEpoch = 세대값;
      값.updatedAt = new Date().toISOString();
      v.contacts[id] = 값;
      함께쓰기();
      return 값;
    }
    const 새to = to !== undefined ? String(to).trim() : 앞?.to;
    if (!addressOK(새to)) throw 오류('INVALID_TO', '받는 주소(--주소)가 없다');
    const to바뀜 = Boolean(앞?.to) && String(앞.to).toLowerCase() !== 새to.toLowerCase();
    const 앞자동 = Array.isArray(앞?.autoDomains) ? 앞.autoDomains.map(도메인다듬기) : (앞?.to ? [주소도메인(앞.to)] : []);
    // 옛 꼴(manualDomains 없음): domains에서 자동 추론분을 뺀 나머지가 직접 지정이다
    const 앞직접 = Array.isArray(앞?.manualDomains) ? 앞.manualDomains.map(도메인다듬기) : (Array.isArray(앞?.domains) ? 앞.domains.map(도메인다듬기).filter((x) => !앞자동.includes(x)) : []);
    const 새자동 = to !== undefined || !Array.isArray(앞?.autoDomains)
      ? (공용도메인인가(주소도메인(새to)) ? [] : [주소도메인(새to)])
      : 앞자동;
    const 새직접 = (준도메인 ?? 앞직접).filter((x) => !공용도메인인가(x));
    const 도메인 = [...new Set([...새직접, ...새자동])].filter((x) => !공용도메인인가(x));
    if (도메인.some((x) => !도메인꼴.test(x))) throw 오류('INVALID_DOMAIN', '도메인 꼴이 틀리다');
    const 값 = {
      contactName: '', confirmed: false, sourceUrl: '', orgDisplay: '', customNote: '',
      ...(앞 || {}), to: 새to, domains: 도메인, manualDomains: 새직접, autoDomains: 새자동,
    };
    // 확인 기록(확인일 · 출처 · 출처 메모)은 같은 받는 주소의 메일 연락처에서만 잇는다. 양식 · 못 찾음에서 메일로 바뀌거나 받는 주소가 바뀌면
    // 옛 기록을 새 주소의 확인으로 쓰지 않고 이번에 준 값만 남긴다. 확인일을 다시 적기 전에는 보내기 자격(CONTACT_UNCHECKED)에 걸린다(12-15 카본 끝판 B)
    if (!앞 || 연락처채널(앞) !== 'mail' || to바뀜) { 값.sourceUrl = ''; delete 값.checkedOn; delete 값.sourceNote; }
    if (confirmed !== undefined) 값.confirmed = confirmed === true;
    else if (to바뀜) 값.confirmed = false;
    if (contactName !== undefined) 값.contactName = 안전글(contactName, 60);
    if (sourceUrl !== undefined) 값.sourceUrl = sourceUrl ? String(sourceUrl) : '';
    if (orgDisplay !== undefined) 값.orgDisplay = 안전글(orgDisplay, 80);
    if (customNote !== undefined) 값.customNote = 안전글(customNote, 300);
    if (followupDays !== undefined) { if (followupDays === null) delete 값.followupDays; else 값.followupDays = followupDays; }
    if (customSubject !== undefined) { if (customSubject) 값.customSubject = String(customSubject); else delete 값.customSubject; }
    if (customBody !== undefined) { if (customBody) 값.customBody = String(customBody); else delete 값.customBody; }
    if (새기관) 값.org = 새기관;
    // 12-14 첫 연락: 채널과 확인 기록 칸(양식 · 못 찾음에서 메일로 바뀌면 그 칸은 지운다). 메일 연락처도 출처 메모(요람 · 전화로 확인 따위)를 둔다(12-15 카본 끝판 B)
    값.channel = 'mail';
    delete 값.formUrl; delete 값.noneReason;
    if (sourceNote !== undefined) { const 메모 = 안전글(sourceNote, 200); if (메모) 값.sourceNote = 메모; else delete 값.sourceNote; }
    if (checkedOn !== undefined) 값.checkedOn = String(checkedOn);
    if (창구 !== undefined) 값.window = 안전글(창구, 60);
    if (lang !== undefined) 값.lang = String(lang);
    if (personal !== undefined) { if (personal === true) 값.personal = true; else delete 값.personal; }
    else if (to바뀜) delete 값.personal;
    값.orgEpoch = 세대값;
    값.updatedAt = new Date().toISOString();
    v.contacts[id] = 값;
    // GB3: 복원마저 실패해도 원장 · 연락처 세대가 달라 유효연락처가 옛 연락처를 null로 본다(이중 안전)
    함께쓰기();
    return 값;
  });
}

/** 파싱한 대상과 비공개 연락처 · 원장의 기관이 같은지(GB2 · CB6) → null 또는 { code: 'ORG_MISMATCH', message } */
export function 기관맞춤검사(target, contact, entry) {
  const 지금 = 기관정규화(target?.org);
  for (const [이름, 저장] of [['연락처', contact?.org], ['원장', entry?.org]]) {
    if (저장 && 기관정규화(저장) !== 지금) return { code: 'ORG_MISMATCH', message: `${target?.id}의 비공개 ${이름}은 ${저장} 것인데 지금 명단의 기관은 ${target?.org}다 — 확인 전에는 만들지 않는다` };
  }
  return null;
}

// ── 초안 상태와 임시보관함 적재 예약(GA1 · GA6) ───────────────────────────────

export const 적재예약만료ms = 5 * 60_000;

/** 원장 항목의 발송 · 회신 지문(GA12 · GA13) — 적재 예약 뒤 추가 발송 · 회신이 기록됐는지 견주는 값 */
export const 발송회신지문 = (x) => ({
  sentCount: (x?.sentMessageIds || []).length, lastSentAt: x?.lastSentAt || null,
  replyCount: Math.max(Number(x?.replyCount) || 0, (x?.replyMessageIds || []).length), repliedAt: x?.repliedAt || null,
});

/** 단계 초안 기록 → 'none' | 'local'(로컬 .eml만) | 'ready'(Gmail 초안 있음) | 'uploading'(5분 안 적재 중) | 'uncertain'(결과 모름 · 끊긴 적재) */
export function 초안상태(rec, now = Date.now()) {
  if (!rec || typeof rec !== 'object') return 'none';
  // GB3: 진행 중 · 불확실을 draftId보다 먼저 본다(--강제 재적재 중인 레코드가 이전 draftId 때문에 ready로 보이지 않게)
  if (rec.status === 'uploading') return now - (Date.parse(rec.startedAt || '') || 0) < 적재예약만료ms ? 'uploading' : 'uncertain';
  if (rec.status === 'uncertain' || rec.uncertain === true) return 'uncertain';
  if (rec.draftId) return 'ready';
  return 'local';
}

/** 이 단계 초안을 (다시) 만들거나 올리면 안 되는 까닭 → null 또는 { code, message } */
export function 초안막음(entry, stage, { now = Date.now(), force = false } = {}) {
  const st = 초안상태(entry?.drafts?.[stage], now);
  if (st === 'uploading') return { code: 'DRAFT_UPLOAD_IN_PROGRESS', message: `${stage} 초안을 다른 작업이 임시보관함에 넣는 중이다(5분 안) — 끝난 뒤 확인한다` };
  if (force) return null;
  if (st === 'ready') return { code: 'ALREADY_PREPARED_OR_SENT', message: `${stage} 초안이 이미 Gmail 임시보관함에 있다(--강제 없이는 다시 만들지 않는다)` };
  if (st === 'uncertain') return { code: 'DRAFT_NEEDS_RECONCILIATION', message: `${stage} 초안 적재 결과가 불확실하다 — 임시보관함을 확인한 뒤 --강제로만 다시 넣는다` };
  // GB10: 모든 단계 — 이미 보냈거나(sentStages · 운영자 등록 · 첫 메일은 보낸 기록) 뒤 단계를 이미 보냈으면 그 단계 초안은 막는다
  const 요약 = 단계상태요약(entry);
  if (요약.hasSent(stage)) return { code: 'ALREADY_PREPARED_OR_SENT', message: `${stage === 'initial' ? '첫 메일' : stage}을 이미 보냈다(--강제 없이는 다시 만들지 않는다)` };
  const 뒤 = 단계들.slice(단계들.indexOf(stage) + 1).find((s) => 요약.sentStagesSet.has(s) || 요약.hasSent(s));
  if (뒤) return { code: 'ALREADY_PREPARED_OR_SENT', message: `뒤 단계(${뒤})를 이미 보내 ${stage}는 다시 만들지 않는다` };
  return null;
}

/**
 * 잠금 안에서 적재를 예약한다(drafts[stage] = uploading) → { uploadToken, prev, vaultId }. 막히면 code가 붙은 오류.
 *   예약 레코드에는 draftId를 두지 않는다(GB3) — --강제 재적재면 이전 draftId는 prevDraftId(되돌림 · 대조용)에만 남는다.
 *   검증(x, w): 같은 잠금 안에서 최신 원장 항목을 다시 확인한다(GC2 — 승인 뒤 회신 · 추가 발송이 생겼으면 던져서 예약하지 않는다).
 */
export function 적재예약({ dir, id, stage, org, orgEpoch, force = false, now = Date.now(), 검증 } = {}) {
  return 원장갱신({ dir }, (w) => {
    const x = 항목다듬기(w.entries[id]);
    if (x.org && org && 기관정규화(x.org) !== 기관정규화(org)) throw 오류('ORG_MISMATCH', `${id} 원장은 ${x.org} 것인데 지금 기관은 ${org}다`);
    if (orgEpoch != null && 세대(x) !== Number(orgEpoch)) throw 오류('ORG_CHANGED', `${id}의 기관이 바뀌었다(세대 ${orgEpoch} → ${세대(x)})`);
    if (검증) 검증(x, w);
    const 막음 = 초안막음(x, stage, { now, force });
    if (막음) throw 오류(막음.code, 막음.message);
    const prev = x.drafts[stage] ? JSON.parse(JSON.stringify(x.drafts[stage])) : null;
    const uploadToken = crypto.randomUUID();
    // GB4: --강제 재적재여도 이전 초안 정보(draftId · 제목 · 준비 시각)를 모두 남긴다 — Gmail에 남은 옛 초안을 사람이 보내도 발송 판정이 놓치지 않게
    const prevDrafts = 이전초안들(prev);
    x.drafts[stage] = {
      status: 'uploading', uploadToken, startedAt: new Date(now).toISOString(),
      prevDraftId: prev?.draftId || prev?.prevDraftId || null, prevSubject: prev?.subject || prev?.prevSubject || null,
      prevPreparedAt: prev?.preparedAt || prev?.prevPreparedAt || null, ...(prevDrafts.length ? { prevDrafts } : {}),
    };
    if (org && !x.org) x.org = org;
    w.entries[id] = x;
    // GA12 · GA13: 예약 때의 발송 · 회신 지문 — Gmail을 부르기 바로 전에 최신 원장과 다시 견준다
    const snapshot = 발송회신지문(x);
    return { uploadToken, prev, prevDrafts, vaultId: w.vaultId, orgEpoch: 세대(x), snapshot };
  });
}

/** 이전 초안 기록 → [{ draftId, subject, preparedAt }] (prev의 prevDrafts + prev 자신, 중복 없이) */
export function 이전초안들(prev) {
  const out = [...(Array.isArray(prev?.prevDrafts) ? prev.prevDrafts : [])].filter((x) => x && (x.draftId || x.subject));
  const 자신 = prev && (prev.draftId || prev.subject) && prev.status !== 'uploading' ? { draftId: prev.draftId || null, subject: prev.subject || null, preparedAt: prev.preparedAt || prev.createdAt || null } : null;
  if (자신) out.push(자신);
  // GA4: 개수 상한 없이 같은 (draftId, subject)만 한 번 남긴다(발송 확정 전 --강제 재적재가 여러 번이어도 첫 초안 대조 기록을 잃지 않는다)
  const 본 = new Set();
  return out.filter((x) => { const k = JSON.stringify([x.draftId || null, x.subject || null]); if (본.has(k)) return false; 본.add(k); return true; });
}

/** 예약을 마감한다 — 예약 토큰이 같을 때만(세대를 주면 세대도). 되돌림이면 prev로(없으면 지움), 아니면 기록으로. 갱신(x)로 항목을 더 고칠 수 있다 */
export function 적재마감({ dir, id, stage, uploadToken, 기록 = null, 되돌림 = false, prev = null, 갱신, orgEpoch, 멈춤검사 } = {}) {
  return 원장갱신({ dir }, (w) => {
    const x = 항목다듬기(w.entries[id]);
    if (x.drafts[stage]?.uploadToken !== uploadToken) return { ok: false, code: 'UPLOAD_TOKEN_MISMATCH' };
    if (!되돌림 && orgEpoch != null && 세대(x) !== Number(orgEpoch)) return { ok: false, code: 'ORG_CHANGED' };
    // GB6: 적재 뒤 마감 잠금 안에서 그사이 답 옴 · 보류 · 종료가 기록됐으면 draftId를 적지 않고 상태도 덮지 않는다(예약만 이전으로 되돌린다)
    const 멈춤 = !되돌림 && typeof 멈춤검사 === 'function' ? 멈춤검사(x) : null;
    if (멈춤) {
      if (prev) x.drafts[stage] = prev; else delete x.drafts[stage];
      w.entries[id] = x;
      return { ok: false, code: 멈춤 };
    }
    if (되돌림) { if (prev) x.drafts[stage] = prev; else delete x.drafts[stage]; }
    else x.drafts[stage] = 기록;
    if (갱신) 갱신(x);
    w.entries[id] = x;
    return { ok: true };
  });
}

// ── 공개 명단 직렬화(CA9 · CA12) ─────────────────────────────────────────────

export const 이메일꼴 = /[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
export const 전화꼴 = /(?<!\d)(?:\+?82[-.\s]?)?0?1[016789][-.\s]?\d{3,4}[-.\s]?\d{4}(?!\d)|(?<!\d)0\d{1,2}[-.\s)]\d{3,4}[-.\s]\d{4}(?!\d)/g;
const 실명꼴 = /[가-힣]{2,4}\s*(?:님|씨|선생님?|교수님?|과장님?|팀장님?|대리님?|주임님?|차장님?|부장님?|실장님?|센터장님?)(?![가-힣])/;
const 열이름 = Object.freeze({ firstContact: 3, sentItem: 4, lastContact: 5, status: 6, nextAction: 7 });

/** 글 속 개인정보 꼴 → [{ kind, match }] */
export function 개인정보찾기(text) {
  const s = String(text ?? '');
  return [
    ...[...s.matchAll(이메일꼴)].map((m) => ({ kind: 'email', match: m[0] })),
    ...[...s.matchAll(전화꼴)].map((m) => ({ kind: 'phone', match: m[0] })),
  ];
}

// GA5: 공개 명단 정형 열은 자유 글을 받지 않고 이 화이트리스트만 받는다
const 날짜꼴 = /^\d{4}-\d{2}-\d{2}$/;
export const 공개보낸것값 = Object.freeze(['', '-', '첫 제안', '첫 제안 · 1차 팔로업', '첫 제안 · 2차 팔로업', '첫 제안 · 1~2차 팔로업', '1차 팔로업', '2차 팔로업', '1~2차 팔로업', '제안서', '출강 제안']);
export const 공개다음할일값 = Object.freeze(['', '-', '임시보관함 검토 후 발송', '답장 확인', '보류', '종료']);
const 다음할일날꼴 = /^\d{4}-\d{2}-\d{2} (?:1차 팔로업|2차 팔로업|팔로업 확인)$/;
const 열허용 = Object.freeze({
  firstContact: (v) => v === '' || v === '-' || 날짜꼴.test(v),
  lastContact: (v) => v === '' || v === '-' || 날짜꼴.test(v),
  status: (v) => 공개상태값.includes(v),
  sentItem: (v) => 공개보낸것값.includes(v),
  nextAction: (v) => 공개다음할일값.includes(v) || 다음할일날꼴.test(v),
});

function 칸값검사(열, 값, 지금값) {
  if (typeof 값 !== 'string') throw 오류('PUBLIC_LIST_INVALID', `${열} 값은 글이어야 한다`);
  if (값.length > 120 || /[|\r\n\u0000-\u001f\u007f`<>]/.test(값)) throw 오류('PUBLIC_LIST_INVALID', `${열} 값에 표를 깨는 글자가 있거나 너무 길다`);
  if (/@/.test(값) || 개인정보찾기(값).length) throw 오류('PUBLIC_LIST_PII', `${열} 값에 이메일 · 전화번호 꼴이 있다`);
  if (/https?:\/\/|www\./i.test(값)) throw 오류('PUBLIC_LIST_PII', `${열} 값에 주소(URL)가 있다`);
  if (실명꼴.test(값)) throw 오류('PUBLIC_LIST_PII', `${열} 값에 사람 이름으로 보이는 말이 있다`);
  if (값 === 지금값) return; // 바뀌지 않는 값(이미 공개된 칸)은 그대로 둔다
  if (!열허용[열](값)) {
    if (열 === 'status') throw 오류('PUBLIC_LIST_INVALID', `상태는 ${공개상태값.join(' · ')} 중 하나다`);
    throw 오류('PUBLIC_LIST_PII', `${열} 값은 정해진 꼴만 쓴다(자유 글 금지): ${값.slice(0, 20)}`);
  }
}

/** 원문을 줄과 줄 구분자로 나눈다(\r\n · \n · \r를 줄마다 그대로 지킨다) → [[내용, 구분자]] */
function 줄과끝나누기(원문) {
  const out = [];
  const re = /\r\n|\n|\r/g;
  let 앞 = 0, m;
  while ((m = re.exec(원문))) { out.push([원문.slice(앞, m.index), m[0]]); 앞 = re.lastIndex; }
  out.push([원문.slice(앞), '']);
  return out;
}

// GC9: 공개 문서에 남아도 되는 주소는 SYNK 공식 공개 주소(@synk.im)뿐이다
const 공식주소꼴 = /@synk\.im$/i;
/** 공개 명단 문서의 개인정보 꼴(SYNK 공식 공개 주소 제외) */
export const 공개문서개인정보찾기 = (text) => 개인정보찾기(text).filter((x) => !(x.kind === 'email' && 공식주소꼴.test(x.match)));

/**
 * 영업 명단 표에서 (brand, org) 행만 정형 다섯 열을 고친다 → { text, changed, skippedConflicts }.
 * updatesByOrgKey: { 'LAB|신한대학교': { firstContact, sentItem, lastContact, status, nextAction, expectedRow? } } 또는 Map.
 *   expectedRow(GC8): 갱신을 계산할 때 본 그 행의 원문 열 값. 지금 행이 그 값과 하나라도 다르면(담당자가 「제외」로 바꿈 등) 덮지 않고 skippedConflicts에 남긴다.
 * 값은 화이트리스트만(GA5). 이메일 · 전화 · URL · 실명 꼴, 없는 행, 표 밖 변경은 던진다.
 * 바뀌는 칸이 없으면 원문을 바이트 그대로, 바뀌면 고친 줄 말고는 줄 구분자까지 그대로 돌려준다(GA9).
 * 바뀐 결과는 명단 표 전체 개인정보 0건 · 문서 전체 개인정보(@synk.im 제외) 0건일 때만 돌려준다(GC9).
 */
export function 영업명단표갱신상세(mdText, updatesByOrgKey) {
  const 원문 = String(mdText ?? '');
  const { 행, 시작, 끝, 열수 } = 명단표위치(원문);
  const 조각 = 줄과끝나누기(원문);
  if (조각.length !== 행.length) throw 오류('PUBLIC_LIST_INVALID', '줄 나누기가 맞지 않는다');
  const 고침 = updatesByOrgKey instanceof Map ? updatesByOrgKey : new Map(Object.entries(updatesByOrgKey || {}));
  const 쓴열쇠 = new Set();
  const skippedConflicts = [];
  let 바뀜 = false;
  for (let i = 시작; i < 끝; i++) {
    const c = 행[i].trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((x) => x.trim());
    if (c.length !== 열수) throw 오류('PUBLIC_LIST_INVALID', `${i + 1}째 줄 칸 수가 틀리다`);
    const 열쇠 = 명단열쇠(c[0], c[1]);
    const u = 고침.get(열쇠);
    if (!u) continue;
    if (쓴열쇠.has(열쇠)) throw 오류('PUBLIC_LIST_INVALID', `같은 (브랜드, 상대)가 두 줄이다: ${열쇠}`);
    쓴열쇠.add(열쇠);
    const { expectedRow, ...값들 } = u;
    // 이미 바라는 값이면(앞 회차에 올렸음) 충돌이 아니라 할 일 없음이다
    if (Object.entries(값들).every(([k, v]) => v === undefined || (k in 열이름 && c[열이름[k]] === v))) continue;
    if (expectedRow && typeof expectedRow === 'object') {
      const 다른 = Object.entries(expectedRow).filter(([k, v]) => k in 열이름 && v !== undefined && String(v ?? '').trim() !== c[열이름[k]]);
      if (다른.length) { skippedConflicts.push({ key: 열쇠, columns: 다른.map(([k]) => k) }); continue; }
    }
    let 줄바뀜 = false;
    for (const [k, v] of Object.entries(값들)) {
      if (!(k in 열이름)) throw 오류('PUBLIC_LIST_INVALID', `고칠 수 없는 열이다: ${k}`);
      if (v === undefined) continue;
      칸값검사(k, v, c[열이름[k]]);
      if (c[열이름[k]] !== v) { c[열이름[k]] = v; 줄바뀜 = true; }
    }
    if (줄바뀜) { 조각[i][0] = `| ${c.join(' | ')} |`; 바뀜 = true; }
  }
  const 없는 = [...고침.keys()].filter((k) => !쓴열쇠.has(k));
  if (없는.length) throw 오류('UNKNOWN_ROW', `영업 명단에 없는 행이다: ${없는.join(', ')}`);
  if (!바뀜) return { text: 원문, changed: false, skippedConflicts };
  // BOM은 첫 줄 내용에 붙어 있으니 그대로 남는다
  const 결과 = 조각.map(([내용, 끝말]) => 내용 + 끝말).join('');
  // 다시 검사: 행 수 · 표 밖 본문 보존, 표 안 개인정보 0건, 문서 전체 개인정보(@synk.im 제외) 0건
  const 뒤 = 명단표위치(결과);
  if (뒤.행.length !== 행.length || 뒤.끝 - 뒤.시작 !== 끝 - 시작) throw 오류('PUBLIC_LIST_INVALID', '행 수가 바뀌었다');
  for (let i = 0; i < 행.length; i++) if ((i < 시작 || i >= 끝) && 뒤.행[i] !== 행[i]) throw 오류('PUBLIC_LIST_INVALID', '표 밖 본문이 바뀌었다');
  if (개인정보찾기(뒤.행.slice(뒤.머리줄, 뒤.끝).join('\n')).length) throw 오류('PUBLIC_LIST_PII', '명단 표에 이메일 · 전화번호 꼴이 있다');
  if (공개문서개인정보찾기(결과).length) throw 오류('PUBLIC_LIST_PII', '공개 명단 문서에 SYNK 공식 주소 밖의 이메일 · 전화번호 꼴이 있다 — 지운 뒤에만 올린다');
  return { text: 결과, changed: true, skippedConflicts };
}

/** 영업명단표갱신상세의 글만(예전 꼴) */
export const 영업명단표갱신 = (mdText, updatesByOrgKey) => 영업명단표갱신상세(mdText, updatesByOrgKey).text;

/**
 * 운영자가 직접 보낸 영업 메일을 원장에 등록한다(GB6 ③ manualSent) → 등록한 항목.
 *   초안 없이 Gmail에서 바로 보낸 영업 메일은 이 등록이 있어야만 발송으로 인정된다(제목에 기관 이름이 있다는 것만으로는 인정하지 않는다).
 *   subject · messageId · threadId 중 하나는 있어야 한다. stage는 initial · followup1 · followup2.
 */
export function 발송등록({ dir, id, org, stage = 'initial', subject, messageId, threadId, now = Date.now() } = {}) {
  if (typeof id !== 'string' || !연락처id꼴.test(id)) throw 오류('INVALID_ID', `대상 id 꼴이 틀리다: ${id}`);
  if (!단계들.includes(stage)) throw 오류('INVALID_STAGE', `stage는 ${단계들.join(' · ')} 중 하나다`);
  const 제목 = subject == null ? '' : 안전글(subject, 200);
  const 아이디꼴 = /^[A-Za-z0-9_-]{1,64}$/;
  if (messageId != null && messageId !== '' && !아이디꼴.test(String(messageId))) throw 오류('INVALID_MESSAGE_ID', 'messageId 꼴이 틀리다');
  if (threadId != null && threadId !== '' && !아이디꼴.test(String(threadId))) throw 오류('INVALID_THREAD_ID', 'threadId 꼴이 틀리다');
  if (!제목 && !messageId && !threadId) throw 오류('MANUAL_SENT_EMPTY', '제목 · messageId · threadId 중 하나는 있어야 한다');
  return 원장갱신({ dir }, (w) => {
    const x = 항목다듬기(w.entries[id]);
    if (x.org && org && 기관정규화(x.org) !== 기관정규화(org)) throw 오류('ORG_MISMATCH', `${id} 원장은 ${x.org} 것인데 지금 기관은 ${org}다`);
    const 항목 = { stage, subject: 제목, messageId: messageId || null, threadId: threadId || null, registeredAt: new Date(now).toISOString() };
    x.manualSent.push(항목);
    if (org && !x.org) x.org = org;
    w.entries[id] = x;
    return 항목;
  });
}
