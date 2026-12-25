#!/usr/bin/env node
/**
 * 2차 GCS 암호 백업 — 구글 드라이브(API 한도 403 · 장애)와 따로 도는 두 번째 클라우드 안전망(2026-12-07).
 * 이미 이 PC에 있는 SYNK-ENC-1 암호문(tools/복원/암호.js · 암호흐름.cjs · 암호묶음.py가 만든 *.enc)만
 * unmet25 프로젝트의 비공개 버킷 synk-vault-backup-unmet25(서울)에 그대로 올린다. 평문은 한 바이트도 올리지 않는다(Zero-Knowledge).
 *
 *   node tools/복원/GCS백업.mjs --버킷준비                 비공개 버킷을 만들거나 보안 · 버전 · 수명주기 설정을 맞추고 확인한다
 *   node tools/복원/GCS백업.mjs [--원본 <폴더>]... [--접두사 pc-vault] [--최대파일MB 16384] [--미리보기] [--점검]
 *     --원본      하나라도 주면 아래 기본 원본 대신 준 폴더만 본다(기본 원본에 덧붙이지 않는다). 객체 이름표는 원본-<폴더 이름>
 *     --미리보기  무엇을 올릴지 보이기만 한다(올리지 않고 영수증도 쓰지 않는다)
 *     --점검      버킷 보안만 확인하고 마지막 영수증을 요약한다
 *
 * 안전 원칙(fail-closed):
 *   - 이름이 .enc로 끝나고 머리가 "SYNK-ENC-1\n" + 올바른 머리 JSON(RSA-OAEP-256+AES-256-GCM)이며 GCM 태그 길이까지 갖춘 파일만 올린다.
 *     .enc가 아니면 보지도 않고, .enc인데 형식이 틀리면 거절하고 실패로 센다(아침 점검이 알린다).
 *   - 올리기 전마다 버킷의 publicAccessPrevention=enforced · 균일 접근 · IAM에 allUsers/allAuthenticatedUsers 없음을 확인한다. 하나라도 어긋나면 멈춘다(종료 1).
 *   - 같은 이름 + 같은 md5가 이미 있으면 건너뛴다. 올린 뒤에는 GCS가 돌려준 md5Hash를 로컬 md5와 대조한다.
 *   - 크기는 파일을 열기 전에 stat으로 먼저 본다. --최대파일MB(기본 16384MB)를 넘는 파일은
 *     열지 않고 크기 초과로 센다(G: 온라인 전용 대용량 파일을 통째로 내려받지 않게). 크기 초과가 하나라도 있으면 회차는 실패다(조용한 누락 방지).
 *   - 올리기 시작 요청에 md5Hash를 실어 GCS가 세대를 확정하기 전에 체크섬을 서버에서 대조하게 하고, 보낸 바이트의 md5도 따로 계산해 대조한다.
 *   - 버킷 수명주기는 비최신 30일 · 5세대 규칙만 허용한다. 최신 객체를 지울 수 있는 규칙이 하나라도 있으면 보안 실패다.
 *   - 지난 회차에 검사 · 업로드를 마친 파일(md5 캐시의 경로 · 크기 · 수정 시각이 같고 그 md5가 원격 md5와 같다)은 다시 열지 않고 건너뛴다.
 *     새 파일 · 바뀐 파일 · 원격에 없는 파일은 예외 없이 암호문검사 → 올리기 직전 암호문검사 → 첫 조각 SYNK-ENC-1 확인을 모두 거친다.
 *   - 영수증: %LOCALAPPDATA%\synk\gcs-backup\latest.json(원자적 쓰기). 실제 회차가 어디서 멈추든(토큰 · 버킷 보안 · 목록 실패) 실패 영수증을 남긴다.
 *     아침 점검은 tools/lib/GCS백업점검.js로 읽는다.
 *
 * 기본 원본(--원본이 없을 때만 · 없는 폴더만 조용히 건너뛰고 권한 · I/O 오류는 거절로 센다. 명시 --원본은 없어도 거절). 암호묶음.py가 조각을 만드는 임시 자리와 G:(unmet23 드라이브 데스크톱) 사본이다.
 *   D:/SYNK_복원대기 · %LOCALAPPDATA%/Temp/SYNK_복원대기 · G:/내 드라이브/SYNK_복원  → 객체 <접두사>/SYNK_복원/<묶음>/<조각>
 *   ~/Documents/SYNK_원본창고/상태                                                 → 객체 <접두사>/원본창고상태/...
 *   G:가 붙어 있으면 임시 자리는 보지 않는다. 조각은 G:에 먼저 복사된 뒤 회차 도중에도 임시 자리에서 치워지고, 거기에는 77yuhbs에만 가는 묶음도 섞여 있다.
 *   G:가 없으면 임시 자리를 본다. 거기서는 목적지마다 올라갔거나 다음에 다시 만들 조각만 치워지므로(암호묶음.py) 회차 도중에 없어진 것은 실패로 적지 않는다(자리째 없어졌으면 실패다).
 *   두 원본에 같은 조각이 함께 있으면 같은 객체 이름이 되어 한 번만 올린다(크기와 머리 keyId · iv까지 같아야 같은 조각으로 친다).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { runNativeCommand, runNativeCommandSync, nativeResult } = require('../lib/cortex-native-bridge.cjs');
const hashRequest = inPath => ({ cmd: 'vault-hash-md5-sha256', checkCommand: true, payload: { inPath }, timeoutMs: 4 * 3600_000 });
const { GCS백업점검, 기본영수증경로, 스키마 } = require('../lib/GCS백업점검.js');

export const PROJECT = 'project-ca6bc991-c9d4-42ba-8b2'; // unmet25
export const BUCKET = 'synk-vault-backup-unmet25';
export const LOCATION = 'ASIA-NORTHEAST3';
export const MAGIC = 'SYNK-ENC-1\n';
export const ALG = 'RSA-OAEP-256+AES-256-GCM';
export const TAG_BYTES = 16;
export const HEAD_MAX = 8192; // 암호.js decryptFile이 머리를 찾는 범위
export const CHUNK = 16 * 1024 * 1024; // 이어 올리기 조각(256KiB의 배수)
export const 기본접두사 = 'pc-vault';
export const 기본최대MB = 16384; // 암호묶음.py는 원문 4GB마다 조각을 나누지만, 4GB가 넘는 파일 하나는 통째로 한 조각이 된다(12-24에 3.9GB 영상 원본이 있었다)
export { 스키마 };

/** 기본 원본 목록 [{ 경로, 이름표, 선택: true, 임시? }] — 선택 원본은 폴더가 없으면(ENOENT) 조용히 건너뛰고, 임시 원본은 같은 이름표의 다른 원본이 없을 때만 본다. */
export function 기본원본({ home = os.homedir(), env = process.env } = {}) {
  const 로컬 = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  return [
    { 경로: 'D:/SYNK_복원대기', 이름표: 'SYNK_복원', 선택: true, 임시: true },
    { 경로: path.join(로컬, 'Temp', 'SYNK_복원대기'), 이름표: 'SYNK_복원', 선택: true, 임시: true },
    { 경로: 'G:/내 드라이브/SYNK_복원', 이름표: 'SYNK_복원', 선택: true },
    { 경로: path.join(home, 'Documents', 'SYNK_원본창고', '상태'), 이름표: '원본창고상태', 선택: true },
  ];
}

/** --원본을 하나라도 주면 그것만, 아니면 기본 원본. */
export function 원본정하기(인자, 기본 = 기본원본()) {
  return 인자.원본.length ? 원본목록만들기(인자.원본) : 기본;
}

/**
 * 명시 --원본 배열 → [{ 경로, 이름표, 선택: false }].
 * 끝 폴더 이름이 같아 이름표가 겹치는 원본들은 절대 경로의 sha256 앞 6자를 붙여 서로 다른 객체 경로로 나눈다.
 */
export function 원본목록만들기(원본배열) {
  const 목록 = 원본배열.map((p) => ({ 경로: p, 이름표: 이름표만들기(p), 선택: false }));
  const 셈 = new Map();
  for (const x of 목록) 셈.set(x.이름표, (셈.get(x.이름표) || 0) + 1);
  for (const x of 목록) {
    if (셈.get(x.이름표) > 1) {
      const hex = crypto.createHash('sha256').update(path.resolve(x.경로)).digest('hex').slice(0, 6);
      x.이름표 = `${x.이름표.slice(0, 53)}-${hex}`;
    }
  }
  return 목록;
}

export function 이름표만들기(폴더) {
  const b = path.basename(path.resolve(폴더)).normalize('NFC').replace(/[^\p{L}\p{N}._-]+/gu, '_').replace(/^[._]+/, '');
  return `원본-${b || '폴더'}`.slice(0, 60);
}

export function 인자파싱(argv) {
  const r = { 버킷준비: false, 원본: [], 접두사: 기본접두사, 최대파일MB: 기본최대MB, 미리보기: false, 점검: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const 값 = () => { const v = argv[++i]; if (v === undefined || v === '' || /^--/.test(v)) throw new Error(`${a} 뒤에 값을 준다`); return v; };
    if (a === '--버킷준비') r.버킷준비 = true;
    else if (a === '--미리보기') r.미리보기 = true;
    else if (a === '--점검') r.점검 = true;
    else if (a === '--원본') r.원본.push(값());
    else if (a === '--접두사') r.접두사 = 값();
    else if (a === '--최대파일MB') {
      const n = Number(값());
      if (!Number.isInteger(n) || n < 1 || n > 10240) throw new Error('--최대파일MB는 1~10240 정수다');
      r.최대파일MB = n;
    } else throw new Error(`모르는 인자: ${a}`);
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/.test(r.접두사)) throw new Error(`접두사 형식 오류(${r.접두사})`);
  if (r.버킷준비 && (r.미리보기 || r.점검)) throw new Error('--버킷준비는 혼자 쓴다');
  return r;
}

/** 버킷을 만들거나 맞출 때 쓰는 몸. */
export function 버킷몸통() {
  return {
    name: BUCKET,
    location: LOCATION,
    storageClass: 'STANDARD',
    iamConfiguration: { uniformBucketLevelAccess: { enabled: true }, publicAccessPrevention: 'enforced' },
    versioning: { enabled: true },
    lifecycle: { rule: [
      { action: { type: 'Delete' }, condition: { daysSinceNoncurrentTime: 30 } },
      { action: { type: 'Delete' }, condition: { numNewerVersions: 5 } },
    ] },
    labels: { owner: 'synk', role: 'vault-backup' },
  };
}

/**
 * 수명주기 규칙 하나가 비최신 세대만 지우는지 본다. Delete이고 조건이 daysSinceNoncurrentTime / numNewerVersions(양의 정수)뿐이어야 안전하다.
 * age · createdBefore · isLive · daysSinceCustomTime · customTimeBefore · matchesPrefix/Suffix · 저장 등급 변경 같은 것이 섞이면 위험이다.
 */
export function 수명주기규칙안전(규칙) {
  if (!규칙 || typeof 규칙 !== 'object' || 규칙.action?.type !== 'Delete') return false;
  const c = 규칙.condition;
  if (!c || typeof c !== 'object') return false;
  const 키 = Object.keys(c);
  if (!키.length) return false;
  const 허용 = new Set(['daysSinceNoncurrentTime', 'numNewerVersions']);
  if (키.some((k) => !허용.has(k))) return false;
  return 키.every((k) => Number.isInteger(Number(c[k])) && Number(c[k]) >= 1);
}

/** 버킷 메타데이터(+IAM 정책)의 보안 판정. { ok, 문제[] } — 공개 가능성이 하나라도 있으면 ok=false. */
export function 버킷보안검사(b, iam = null) {
  const 문제 = [];
  if (!b || b.name !== BUCKET) 문제.push(`버킷 이름이 다르다(${b?.name})`);
  if (b?.iamConfiguration?.publicAccessPrevention !== 'enforced') 문제.push(`공개 접근 차단이 enforced가 아니다(${b?.iamConfiguration?.publicAccessPrevention})`);
  if (b?.iamConfiguration?.uniformBucketLevelAccess?.enabled !== true) 문제.push('균일 버킷 접근이 꺼져 있다');
  if (String(b?.location || '').toUpperCase() !== LOCATION) 문제.push(`위치가 서울이 아니다(${b?.location})`);
  if (b?.versioning?.enabled !== true) 문제.push('버전 관리가 꺼져 있다');
  const rules = b?.lifecycle?.rule || [];
  const 있다 = (pred) => rules.some((x) => x.action?.type === 'Delete' && pred(x.condition || {}));
  if (!있다((c) => Number(c.daysSinceNoncurrentTime) === 30)) 문제.push('비최신 버전 30일 삭제 규칙이 없다');
  if (!있다((c) => Number(c.numNewerVersions) === 5)) 문제.push('최신 5세대 초과 삭제 규칙이 없다');
  const 위험 = rules.filter((x) => !수명주기규칙안전(x));
  if (위험.length) 문제.push(`최신 백업을 지울 수 있는 수명주기 규칙이 있다(${위험.map((x) => JSON.stringify(x)).join(', ').slice(0, 300)})`);
  if (iam) {
    const 공개 = (iam.bindings || []).flatMap((x) => (x.members || []).filter((m) => m === 'allUsers' || m === 'allAuthenticatedUsers').map((m) => `${x.role}:${m}`));
    if (공개.length) 문제.push(`IAM에 공개 구성원이 있다(${공개.join(', ')})`);
  }
  return { ok: 문제.length === 0, 문제 };
}

/**
 * 실제 SYNK-ENC-1 암호문인지 본다(암호.js encryptStream 형식). 파일을 열어 머리만 읽는다.
 * → { ok, 까닭, 머리길이, 크기, keyId, iv }
 */
export function 암호문검사(파일) {
  const 이름 = path.basename(파일);
  if (!/\.enc$/i.test(이름) || /\.part$/i.test(이름)) return { ok: false, 까닭: '.enc 파일이 아니다' };
  let fd;
  try {
    fd = fs.openSync(파일, 'r');
    const st = fs.fstatSync(fd);
    if (!st.isFile()) return { ok: false, 까닭: '일반 파일이 아니다' };
    const 크기 = st.size;
    const buf = Buffer.alloc(Math.min(크기, HEAD_MAX));
    fs.readSync(fd, buf, 0, buf.length, 0);
    if (buf.subarray(0, MAGIC.length).toString('latin1') !== MAGIC) return { ok: false, 까닭: 'SYNK-ENC-1 머리가 없다(평문일 수 있다)', 크기 };
    const nl = buf.indexOf(10, MAGIC.length);
    if (nl < 0) return { ok: false, 까닭: '머리 JSON 줄이 끝나지 않는다', 크기 };
    let head;
    try { head = JSON.parse(buf.subarray(MAGIC.length, nl).toString('utf8')); } catch { return { ok: false, 까닭: '머리 JSON이 깨졌다', 크기 }; }
    if (!head || head.alg !== ALG) return { ok: false, 까닭: `알고리즘이 다르다(${head?.alg})`, 크기 };
    const b64 = (s, n) => typeof s === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(s) && Buffer.from(s, 'base64').length === n;
    if (!(typeof head.keyId === 'string' && /^[0-9a-f]{16}$/.test(head.keyId))) return { ok: false, 까닭: '열쇠 번호가 이상하다', 크기 };
    if (!b64(head.iv, 12)) return { ok: false, 까닭: 'iv가 12바이트가 아니다', 크기 };
    const wk = typeof head.wrappedKey === 'string' ? Buffer.from(head.wrappedKey, 'base64').length : 0;
    if (![256, 384, 512].includes(wk) || !b64(head.wrappedKey, wk)) return { ok: false, 까닭: '싼 열쇠 길이가 RSA가 아니다', 크기 };
    const 머리길이 = nl + 1;
    if (크기 < 머리길이 + 1 + TAG_BYTES) return { ok: false, 까닭: '암호문 + GCM 태그 길이가 모자란다', 크기 };
    return { ok: true, 까닭: null, 머리길이, 크기, keyId: head.keyId, iv: head.iv };
  } catch (e) {
    return { ok: false, 까닭: `읽지 못했다(${e.code || e.message})` };
  } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch { /* 닫힘 */ } }
}

/** 객체 이름: <접두사>/<이름표>/<상대 경로(/)> */
export function 객체이름(접두사, 이름표, 상대) {
  const rel = String(상대).replaceAll('\\', '/').split('/').filter(Boolean);
  if (!rel.length || rel.some((x) => x === '.' || x === '..')) throw new Error(`상대 경로 오류(${상대})`);
  return [접두사, 이름표, ...rel].join('/').normalize('NFC');
}

/** 폴더를 훑어 *.enc를 모은다(링크는 따라가지 않는다). */
function* 훑기(뿌리, 오류 = () => {}, 깊이 = 0) {
  if (깊이 > 8) return;
  let 목록;
  try { 목록 = fs.readdirSync(뿌리, { withFileTypes: true }); } catch (e) { 오류(뿌리, e); return; }
  for (const d of 목록) {
    const p = path.join(뿌리, d.name);
    if (d.isSymbolicLink()) continue;
    if (d.isDirectory()) yield* 훑기(p, 오류, 깊이 + 1);
    else if (d.isFile() && /\.enc$/i.test(d.name)) yield p;
  }
}

/**
 * 원본들에서 올릴 후보를 모은다. → { 후보: [{경로, 객체, 크기, 이미확인됨?, md5?}], 거절: [{경로, 까닭}], 큰것: [{경로, 크기}], 중복: n }
 * - 크기는 stat으로 먼저 본다. 최대바이트를 넘으면 파일을 열지 않고 큰것으로 센다(G: 온라인 전용 파일을 내려받지 않게).
 * - 원격(gcs.목록 결과)과 캐시(md5캐시)를 주면, 캐시의 md5(경로 · 크기 · 수정 시각 일치)가 원격 md5와 같은 파일은
 *   지난 회차에 검사와 업로드를 마친 같은 파일이므로 열지 않고 { 이미확인됨: true, md5 }로 둔다.
 * - 같은 객체 이름이 이미 있으면(임시 자리와 G: 사본) 크기 · 머리의 keyId · iv · 실제 바이트 md5가 모두 같을 때만 하나로 친다.
 *   하나라도 다르면 내용이 다른 파일이므로 거절로 센다.
 * - 원본 폴더가 없을 때(ENOENT) 조용히 넘어가는 것은 기본(선택) 원본뿐이다. 권한 · I/O 오류, 명시 --원본의 부재 · 비폴더,
 *   하위 폴더 읽기 실패는 모두 거절로 센다.
 */
export function 수집({ 원본들, 접두사 = 기본접두사, 최대바이트 = 기본최대MB * 1024 * 1024, 원격 = null, 캐시 = null }) {
  const 후보 = [], 거절 = [], 큰것 = [];
  const 본 = new Map();
  const 머리들 = new Map(); // 객체 → 암호문검사 결과(이미확인됨 항목은 필요할 때만 연다)
  let 중복 = 0;
  const 바이트md5 = new Map(); // 경로 → md5(겹칠 때만 계산)
  const 동기md5 = (p) => {
    if (!바이트md5.has(p)) {
      const jsFallback = () => {
        const h = crypto.createHash('md5');
        const fd = fs.openSync(p, 'r');
        try {
          const buf = Buffer.alloc(1024 * 1024);
          for (let pos = 0; ;) { const n = fs.readSync(fd, buf, 0, buf.length, pos); if (!n) break; h.update(buf.subarray(0, n)); pos += n; }
        } finally { fs.closeSync(fd); }
        return { md5b64: h.digest('base64') };
      };
      바이트md5.set(p, nativeResult(runNativeCommandSync({ ...hashRequest(p), jsFallback })).md5b64);
    }
    return 바이트md5.get(p);
  };
  const 머리 = (항목) => {
    if (!머리들.has(항목.객체)) 머리들.set(항목.객체, 암호문검사(항목.경로));
    return 머리들.get(항목.객체);
  };
  const 붙은이름표 = new Set(원본들.filter((x) => !x.임시 && fs.existsSync(x.경로)).map((x) => x.이름표));
  for (const { 경로: 뿌리, 이름표, 선택 = false, 임시 = false } of 원본들) {
    if (임시 && 붙은이름표.has(이름표)) continue;
    let st;
    try { st = fs.statSync(뿌리); } catch (e) {
      if (e.code === 'ENOENT' && 선택 === true) continue;
      거절.push({ 경로: 뿌리, 까닭: `원본 폴더를 읽지 못했다(${e.code || e.message})` });
      continue;
    }
    if (!st.isDirectory()) {
      if (선택 !== true) 거절.push({ 경로: 뿌리, 까닭: '원본이 폴더가 아니다' });
      continue;
    }
    const 읽기오류 = (자리, e) => 거절.push({ 경로: 자리, 까닭: `폴더를 읽지 못했다(${e.code || e.message})` });
    for (const p of 훑기(뿌리, 읽기오류)) {
      let fst;
      try { fst = fs.statSync(p); } catch (e) { 거절.push({ 경로: p, 까닭: `읽지 못했다(${e.code || e.message})` }); continue; }
      if (!fst.isFile()) { 거절.push({ 경로: p, 까닭: '일반 파일이 아니다' }); continue; }
      if (fst.size > 최대바이트) { 큰것.push({ 경로: p, 크기: fst.size }); continue; }
      const 객체 = 객체이름(접두사, 이름표, path.relative(뿌리, p));
      const 캐시md5 = 원격 && 캐시 && typeof 캐시.조회 === 'function' ? 캐시.조회(p, fst) : null;
      const 원격md5 = 원격?.get(객체)?.md5Hash;
      const 이미 = typeof 캐시md5 === 'string' && 캐시md5 !== '' && 캐시md5 === 원격md5;
      let 검사 = null;
      if (!이미) {
        검사 = 암호문검사(p);
        if (!검사.ok) { 거절.push({ 경로: p, 까닭: 검사.까닭 }); continue; }
        if (검사.크기 > 최대바이트) { 큰것.push({ 경로: p, 크기: 검사.크기 }); continue; }
      }
      const 크기 = 검사 ? 검사.크기 : fst.size;
      const 앞 = 본.get(객체);
      if (앞) {
        if (앞.크기 !== 크기) { 거절.push({ 경로: p, 까닭: `같은 객체 이름(${객체})에 크기가 다른 파일이 있다(${앞.경로})` }); continue; }
        if (이미 && 앞.이미확인됨 && 앞.md5 === 캐시md5) { 중복++; continue; }
        const 앞머리 = 머리(앞);
        const 이머리 = 검사 || 암호문검사(p);
        if (!이머리.ok) { 거절.push({ 경로: p, 까닭: 이머리.까닭 }); continue; }
        if (!(앞머리.ok && 앞머리.keyId === 이머리.keyId && 앞머리.iv === 이머리.iv)) {
          거절.push({ 경로: p, 까닭: `같은 객체 이름(${객체})에 크기는 같지만 내용(keyId · iv)이 다른 파일이 있다(${앞.경로})` });
          continue;
        }
        let 같은바이트;
        try { 같은바이트 = 동기md5(앞.경로) === 동기md5(p); } catch (e) { 거절.push({ 경로: p, 까닭: `겹친 파일을 대조하지 못했다(${e.code || e.message})` }); continue; }
        if (같은바이트) { 중복++; continue; }
        거절.push({ 경로: p, 까닭: `같은 객체 이름(${객체})에 크기 · keyId · iv는 같지만 바이트 md5가 다른 파일이 있다(${앞.경로})` });
        continue;
      }
      const 항목 = 이미 ? { 경로: p, 객체, 크기, 이미확인됨: true, md5: 캐시md5 } : { 경로: p, 객체, 크기 };
      if (검사) 머리들.set(객체, 검사);
      본.set(객체, 항목);
      후보.push(항목);
    }
  }
  return { 후보, 거절, 큰것, 중복 };
}

export async function md5파일(파일) {
  const jsFallback = async () => {
    const h = crypto.createHash('md5');
    for await (const c of fs.createReadStream(파일)) h.update(c);
    return { md5b64: h.digest('base64') };
  };
  return nativeResult(await runNativeCommand({ ...hashRequest(파일), jsFallback })).md5b64;
}

/** 경로 · 크기 · 수정 시각이 같으면 md5를 다시 읽지 않는다(G: 온라인 전용 파일을 매일 내려받지 않게). */
export function md5캐시({ 파일 } = {}) {
  let 표 = {};
  if (파일) try { 표 = JSON.parse(fs.readFileSync(파일, 'utf8')) || {}; } catch { 표 = {}; }
  let 바뀜 = false;
  return {
    /** 파일을 읽지 않고 (경로, size, mtimeMs)가 맞는 캐시 md5만 돌려준다. 없으면 null. */
    조회(p, st) {
      const v = 표[path.resolve(p)];
      return v && st && v.size === st.size && v.mtimeMs === st.mtimeMs && typeof v.md5 === 'string' ? v.md5 : null;
    },
    async 얻기(p) {
      const st = fs.statSync(p);
      const k = path.resolve(p);
      const v = 표[k];
      if (v && v.size === st.size && v.mtimeMs === st.mtimeMs && typeof v.md5 === 'string') return v.md5;
      const md5 = await md5파일(p);
      표[k] = { size: st.size, mtimeMs: st.mtimeMs, md5 };
      바뀜 = true;
      return md5;
    },
    저장() { if (파일 && 바뀜) 원자쓰기(파일, 표); },
  };
}

export function 원자쓰기(파일, 값) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.${process.pid}.${Date.now().toString(36)}.tmp`;
  try {
    fs.writeFileSync(임시, JSON.stringify(값, null, 1) + '\n', { flag: 'wx' });
    fs.renameSync(임시, 파일);
  } finally { fs.rmSync(임시, { force: true }); }
}

/* ───────── GCS REST ───────── */

export const 토큰주소 = 'https://oauth2.googleapis.com/token';
// getIamPolicy(매 회차 버킷보안확인) · 버킷 메타데이터 수정(--버킷준비)은 read_write 범위로는 403이다.
// 실제 권한은 여전히 전용 서비스 계정에 부여한 단일 버킷 IAM 역할로 제한된다.
export const 저장소범위 = 'https://www.googleapis.com/auth/devstorage.full_control';

/**
 * 전용 서비스 계정 키 자리 → { 원문, 출처 } | null.
 * env.SYNK_GCS_SA_KEY(JSON 본문 또는 파일 경로)가 먼저이고, 없으면 ~/SYNK_보안/gcs_vault_backup_sa.json.
 * 명시한 env 경로가 없거나 기본 파일을 읽다 ENOENT 외 오류가 나면 조용히 OAuth로 새지 않고 던진다(fail-closed).
 */
export function 서비스계정원문({ env = process.env, home = os.homedir() } = {}) {
  const v = typeof env.SYNK_GCS_SA_KEY === 'string' ? env.SYNK_GCS_SA_KEY.trim() : '';
  if (v) {
    if (v.startsWith('{')) return { 원문: v, 출처: 'SYNK_GCS_SA_KEY' };
    try { return { 원문: fs.readFileSync(v, 'utf8'), 출처: 'SYNK_GCS_SA_KEY 파일' }; } catch (e) { throw new Error(`서비스 계정 키(SYNK_GCS_SA_KEY 파일)를 읽지 못했다(${e.code || e.message})`); }
  }
  const 파일 = path.join(home, 'SYNK_보안', 'gcs_vault_backup_sa.json');
  try { return { 원문: fs.readFileSync(파일, 'utf8'), 출처: 'SYNK_보안/gcs_vault_backup_sa.json' }; } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw new Error(`서비스 계정 키(SYNK_보안/gcs_vault_backup_sa.json)를 읽지 못했다(${e.code || e.message})`);
  }
}

/** 서비스 계정 JSON 엄격 검사 → { client_email, private_key, token_uri }. 키 값은 오류에 싣지 않는다. */
export function 서비스계정검사(원문, 출처 = '서비스 계정 키') {
  let v;
  try { v = JSON.parse(String(원문).replace(/^\uFEFF/, '')); } catch { throw new Error(`${출처} JSON이 깨졌다 — OAuth로 넘어가지 않는다`); }
  const 틀림 = (무엇) => new Error(`${출처} 형식 오류(${무엇}) — OAuth로 넘어가지 않는다`);
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw 틀림('객체가 아니다');
  if (v.type !== 'service_account') throw 틀림('type');
  if (typeof v.client_email !== 'string' || !/^[^@\s]+@[^@\s]+$/.test(v.client_email)) throw 틀림('client_email');
  if (typeof v.private_key !== 'string') throw 틀림('private_key');
  try {
    const k = crypto.createPrivateKey(v.private_key);
    if (k.asymmetricKeyType !== 'rsa') throw new Error('rsa 아님');
  } catch { throw 틀림('private_key'); }
  const token_uri = v.token_uri === undefined ? 토큰주소 : v.token_uri;
  if (token_uri !== 토큰주소) throw 틀림('token_uri'); // 서명한 assertion을 다른 곳으로 보내지 않는다
  return { client_email: v.client_email, private_key: v.private_key, token_uri };
}

const b64url = (x) => Buffer.from(x).toString('base64url');

/** RS256 JWT(구글 OAuth 서비스 계정 assertion). */
export function 서비스계정서명(sa, { 지금 = Date.now(), scope = 저장소범위 } = {}) {
  const iat = Math.floor(지금 / 1000);
  const 머리 = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const 몸 = b64url(JSON.stringify({ iss: sa.client_email, scope, aud: sa.token_uri, iat, exp: iat + 3600 }));
  const 서명 = crypto.sign('RSA-SHA256', Buffer.from(`${머리}.${몸}`), sa.private_key);
  return `${머리}.${몸}.${b64url(서명)}`;
}

/**
 * 접근 토큰(1시간). 전용 서비스 계정 키가 있으면 그 키로 RS256 JWT를 서명해 바꾸고, 없으면 ~/.clasprc.json의 OAuth refresh_token을 쓴다.
 * 키가 있는데 깨졌으면 조용히 OAuth로 넘어가지 않고 던진다.
 */
export async function 토큰({ fetchImpl = fetch, env = process.env, home = os.homedir(), 지금 = () => Date.now() } = {}) {
  const sa원문 = 서비스계정원문({ env, home });
  if (sa원문) {
    const sa = 서비스계정검사(sa원문.원문, sa원문.출처);
    const r = await fetchImpl(sa.token_uri, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000), headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: 서비스계정서명(sa, { 지금: 지금() }) }),
    });
    const v = await r.json().catch(() => ({}));
    if (!r.ok || typeof v.access_token !== 'string' || !v.access_token) throw new Error(`서비스 계정 토큰 교환 실패 ${r.status}`);
    return v.access_token;
  }
  let j;
  try { j = JSON.parse(fs.readFileSync(path.join(home, '.clasprc.json'), 'utf8')); } catch { throw new Error('자격 파일(~/.clasprc.json)을 읽지 못했다 — npx clasp login'); }
  const t = (j.tokens && j.tokens.default) || j;
  if (!t?.client_id || !t?.client_secret || !t?.refresh_token) throw new Error('자격 파일 형식 오류 — npx clasp login');
  const r = await fetchImpl(토큰주소, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000), headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: t.client_id, client_secret: t.client_secret, refresh_token: t.refresh_token, grant_type: 'refresh_token' }),
  });
  const v = await r.json().catch(() => ({}));
  if (!v.access_token) throw new Error(`토큰 갱신 실패 ${r.status} — npx clasp login`);
  return v.access_token;
}

/**
 * 실제 GCS 클라이언트. 시험은 같은 모양의 가짜를 넘긴다.
 * 토큰얻기를 주면 접근 토큰(1시간)을 스스로 갱신한다(2026-12-08 첫 회차 md5 계산이 1시간을 넘겨 113건이 401로 실패한 일).
 *   - 받은 지 refreshBeforeMs(기본 45분)가 지나면 다음 요청 전에 미리 새로 받는다.
 *   - 부르기 · 올리기 시작 요청이 401이면 한 번만 강제로 새로 받아 다시 보낸다(다시 401이면 그대로 실패).
 *   - 동시에 갱신이 필요해도 진행 중인 발급 하나를 함께 기다린다(실패하면 비워 다음 요청이 다시 시도한다).
 * 토큰얻기가 없으면 예전처럼 tok 하나만 쓴다.
 */
export function GCS클라이언트({ tok, 토큰얻기 = null, fetchImpl = fetch, refreshBeforeMs = 45 * 60_000, 지금 = () => Date.now() } = {}) {
  const 기본 = `https://storage.googleapis.com/storage/v1/b/${BUCKET}`;
  const 갱신됨 = typeof 토큰얻기 === 'function';
  let 현재 = tok;
  let 받은때 = 지금();
  let 받는중 = null;
  const 새로받기 = () => {
    if (!받는중) {
      받는중 = (async () => {
        const t = await 토큰얻기();
        if (typeof t !== 'string' || !t) throw new Error('토큰 재발급 결과가 비었다');
        현재 = t;
        받은때 = 지금();
        return t;
      })().finally(() => { 받는중 = null; });
    }
    return 받는중;
  };
  const 토큰쓰기 = async () => {
    if (갱신됨 && (!현재 || 지금() - 받은때 >= refreshBeforeMs)) {
      // 미리 받기가 실패해도 아직 쓸 수 있는 토큰이 있으면 그대로 보낸다(정말 만료됐으면 401 재시도가 한 번 더 받는다).
      try { await 새로받기(); } catch (e) { if (!현재) throw e; }
    }
    return 현재;
  };
  // 다른 요청이 이미 새 토큰을 받아 두었으면 또 받지 않는다.
  const 강제갱신 = async (쓴) => (현재 !== 쓴 && !받는중 ? 현재 : 새로받기());
  const 비우기 = async (r) => { try { if (typeof r?.arrayBuffer === 'function') await r.arrayBuffer(); else if (typeof r?.text === 'function') await r.text(); } catch { /* 몸 없음 */ } };
  /** 401이면 한 번만 새 토큰으로 다시 보낸다. 보내기(토큰) → 응답 */
  const 재시도보내기 = async (보내기) => {
    const 쓴 = await 토큰쓰기();
    const r = await 보내기(쓴);
    if (r.status !== 401 || !갱신됨) return r;
    await 비우기(r);
    return 보내기(await 강제갱신(쓴));
  };
  const 머리 = (t, 더 = {}) => ({ authorization: `Bearer ${t}`, 'x-goog-user-project': PROJECT, ...더 });
  async function 부르기(방법, url, 몸, 더 = {}) {
    const r = await 재시도보내기((t) => fetchImpl(url, { method: 방법, redirect: 'error', signal: AbortSignal.timeout(60000), headers: 머리(t, { 'content-type': 'application/json', ...더 }), ...(몸 ? { body: JSON.stringify(몸) } : {}) }));
    const t = await r.text();
    let j; try { j = JSON.parse(t); } catch { j = { _raw: t.slice(0, 300) }; }
    return { ok: r.ok, 코드: r.status, j, r };
  }
  const 꼭 = (x, 무엇) => { if (!x.ok) throw new Error(`${무엇} 실패 ${x.코드}: ${String(x.j?.error?.message || '').slice(0, 200)}`); return x.j; };
  return {
    async 버킷읽기() { const x = await 부르기('GET', 기본); if (x.코드 === 404) return null; return 꼭(x, '버킷 조회'); },
    async iam읽기() { return 꼭(await 부르기('GET', `${기본}/iam`), 'IAM 조회'); },
    async 버킷만들기(몸) { return 꼭(await 부르기('POST', `https://storage.googleapis.com/storage/v1/b?project=${PROJECT}`, 몸), '버킷 만들기'); },
    async 버킷맞추기(몸) {
      const { name, location, storageClass, ...고칠 } = 몸;
      return 꼭(await 부르기('PATCH', 기본, 고칠), '버킷 설정');
    },
    async 목록(접두사) {
      const 표 = new Map();
      let page = '';
      do {
        const q = new URLSearchParams({ prefix: `${접두사}/`, fields: 'items(name,md5Hash,size),nextPageToken', maxResults: '1000' });
        if (page) q.set('pageToken', page);
        const j = 꼭(await 부르기('GET', `${기본}/o?${q}`), '목록');
        for (const it of j.items || []) 표.set(it.name, { md5Hash: it.md5Hash, size: Number(it.size) });
        page = j.nextPageToken || '';
      } while (page);
      return 표;
    },
    /**
     * 이어 올리기(16MiB 조각). 첫 조각이 SYNK-ENC-1로 시작하지 않으면 보내기 전에 멈춘다. → GCS 객체 메타데이터
     * 시작 요청에 md5Hash를 실어 GCS가 세대를 확정하기 전에 서버에서 체크섬을 대조하게 한다(불일치면 GCS가 400으로 거부).
     * 308 응답의 Range 헤더로 GCS가 실제로 받은 자리를 따른다.
     */
    async 올리기(파일, 객체, 크기, md5) {
      const fd = fs.openSync(파일, 'r');
      try {
      const 실제크기 = fs.fstatSync(fd).size;
      if (실제크기 !== 크기) throw new Error(`올리기 전 크기가 다르다(예상 ${크기} · 실제 ${실제크기})`);
      const q = new URLSearchParams({ uploadType: 'resumable', name: 객체 });
      const 시작 = await 재시도보내기((t) => fetchImpl(`https://storage.googleapis.com/upload/storage/v1/b/${BUCKET}/o?${q}`, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60000),
        headers: 머리(t, { 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-type': 'application/octet-stream', 'x-upload-content-length': String(크기) }),
        body: JSON.stringify({ name: 객체, contentType: 'application/octet-stream', md5Hash: md5, metadata: { 'synk-format': 'SYNK-ENC-1', 'synk-local-md5': md5 } }),
      }));
      const 자리 = 시작.headers.get('location');
      if (!시작.ok || !자리) throw new Error(`올리기 시작 실패 ${시작.status}`);
      if (!자리.startsWith('https://storage.googleapis.com/')) throw new Error('올리기 자리가 GCS가 아니다');
        const 해시 = crypto.createHash('md5');
        let 해시끝 = 0; // 해시에 넣은 바이트 수(308 Range로 되감으면 다시 넣지 않도록 앞으로 나간 몫만 넣는다)
        let 보낸 = 0;
        for (;;) {
          const n = Math.min(CHUNK, 크기 - 보낸);
          const buf = Buffer.alloc(n);
          const 읽은 = fs.readSync(fd, buf, 0, n, 보낸);
          if (읽은 !== n) throw new Error('파일이 올리는 사이 짧아졌다');
          if (보낸 === 0 && buf.subarray(0, MAGIC.length).toString('latin1') !== MAGIC) throw new Error('첫 조각이 SYNK-ENC-1이 아니다 — 올리지 않는다');
          if (보낸 + n > 해시끝) { 해시.update(buf.subarray(해시끝 - 보낸)); 해시끝 = 보낸 + n; }
          const 끝 = 보낸 + n - 1;
          const r = await fetchImpl(자리, { method: 'PUT', redirect: 'manual', signal: AbortSignal.timeout(600000), headers: { 'content-length': String(n), 'content-range': `bytes ${보낸}-${끝}/${크기}` }, body: buf });
          if (r.status === 308) {
            await r.arrayBuffer().catch(() => null);
            const 범위 = r.headers?.get?.('range');
            const m = 범위 ? /bytes=0-(\d+)/i.exec(범위) : null;
            if (범위 && !m) throw new Error(`GCS 308 Range 헤더를 읽지 못했다(${범위})`);
            if (m) {
              const 다음 = Number(m[1]) + 1;
              if (다음 <= 보낸 || 다음 > 크기) throw new Error(`비정상 308(Range ${범위} · 보낸 자리 ${보낸})`);
              보낸 = 다음;
            } else 보낸 += n;
            if (보낸 >= 크기) throw new Error('마지막 조각 뒤에도 GCS가 더 기다린다');
            continue;
          }
          const t = await r.text();
          if (!r.ok) throw new Error(`조각 올리기 실패 ${r.status}: ${t.slice(0, 200)}`);
          if (보낸 + n !== 크기 || 해시끝 !== 크기) throw new Error('GCS가 마지막 조각 전에 업로드를 끝냈다');
          const 보낸md5 = 해시.digest('base64');
          if (보낸md5 !== md5) throw new Error(`보낸 바이트 md5가 다르다(예상 ${md5} · 보냄 ${보낸md5}) — 올리는 사이 파일이 바뀌었다`);
          return JSON.parse(t);
        }
      } finally { fs.closeSync(fd); }
    },
  };
}

/** 버킷 보안 확인(매 실행 · fail-closed). 버킷이 없거나 하나라도 어긋나면 던진다. */
export async function 버킷보안확인(gcs) {
  const b = await gcs.버킷읽기();
  if (!b) throw new Error(`버킷 ${BUCKET}이 없다 — 먼저 --버킷준비`);
  const v = 버킷보안검사(b, await gcs.iam읽기());
  if (!v.ok) throw new Error(`버킷 보안 확인 실패 — 올리지 않는다: ${v.문제.join(' / ')}`);
  return b;
}

export async function 버킷준비(gcs) {
  const 몸 = 버킷몸통();
  const 있던 = await gcs.버킷읽기();
  if (!있던) await gcs.버킷만들기(몸);
  else if (!버킷보안검사(있던).ok) await gcs.버킷맞추기(몸);
  return 버킷보안확인(gcs);
}

/**
 * 실패 영수증을 원자적으로 쓰고 오류에 「썼음」 표시를 남긴다(바깥에서 같은 오류로 두 번 쓰지 않게).
 * 영수증을 쓰다 실패해도 원래 오류를 가리지 않는다.
 */
export function 실패영수증쓰기(e, { 영수증경로 = 기본영수증경로(), 접두사 = 기본접두사, 최대파일MB = 기본최대MB, 지금 = () => new Date() } = {}) {
  if (e && typeof e === 'object' && e.실패영수증씀) return false;
  try {
    원자쓰기(영수증경로, { schema: 스키마, ranAt: 지금().toISOString(), bucket: BUCKET, prefix: 접두사, ok: false, uploaded: 0, skipped: 0, failed: 1,
      rejected: 0, tooLarge: 0, duplicates: 0, totalBytes: 0, maxFileMB: 최대파일MB, errors: [String(e?.message || e).slice(0, 500)] });
  } catch { return false; }
  if (e && typeof e === 'object') try { Object.defineProperty(e, '실패영수증씀', { value: true }); } catch { /* 얼린 오류 */ }
  return true;
}

/**
 * 백업 한 회차. 영수증 객체를 돌려준다(미리보기가 아니면 영수증 파일에도 쓴다).
 * 버킷 보안 확인 · 목록 등 회차 전체가 멈추는 오류는 던진다. 실제 회차면 던지기 전에 실패 영수증을 남긴다.
 */
export async function 백업실행({ gcs, 원본들, 접두사 = 기본접두사, 최대파일MB = 기본최대MB, 미리보기 = false, 영수증경로 = 기본영수증경로(), 캐시파일 = null, 지금 = () => new Date(), 기록 = () => {} }) {
  try {
    return await 백업본문({ gcs, 원본들, 접두사, 최대파일MB, 미리보기, 영수증경로, 캐시파일, 지금, 기록 });
  } catch (e) {
    // 아무것도 (더) 올리지 않고 멈춘다. 실제 회차면 실패 영수증을 남겨 아침 점검이 알게 한다.
    if (!미리보기) 실패영수증쓰기(e, { 영수증경로, 접두사, 최대파일MB, 지금 });
    throw e;
  }
}

async function 백업본문({ gcs, 원본들, 접두사, 최대파일MB, 미리보기, 영수증경로, 캐시파일, 지금, 기록 }) {
  const 시작시각 = 지금().toISOString(); // 버킷 확인 · 목록 · md5 계산보다 먼저 찍는다(앞 단계도 회차 시간이다)
  await 버킷보안확인(gcs);
  // 원격 목록과 캐시를 먼저 불러, 지난 회차에 끝낸 파일은 수집에서 열지 않게 한다.
  const 원격 = await gcs.목록(접두사);
  const 캐시 = md5캐시({ 파일: 캐시파일 });
  const 모음 = 수집({ 원본들, 접두사, 최대바이트: 최대파일MB * 1024 * 1024, 원격, 캐시 });
  const 치워졌나 = (p) => {
    const 답 = !fs.existsSync(p) && 원본들.some((x) => x.임시 && p.startsWith(path.join(x.경로, path.sep)) && fs.existsSync(x.경로));
    if (답) 기록(`  임시 자리에서 치워져 건너뜀: ${p}`);
    return 답;
  };
  const 거절 = 모음.거절.filter((x) => !치워졌나(x.경로));
  const 영수증 = { schema: 스키마, ranAt: 시작시각, startedAt: 시작시각, bucket: BUCKET, prefix: 접두사, ok: true, uploaded: 0, skipped: 0, failed: 0,
    rejected: 거절.length, tooLarge: 모음.큰것.length, maxFileMB: 최대파일MB, duplicates: 모음.중복, totalBytes: 0, errors: [] };
  for (const x of 거절) { 영수증.failed++; 영수증.errors.push(`거절 ${x.경로}: ${x.까닭}`); }
  for (const x of 모음.큰것) {
    기록(`  크기 초과로 건너뜀(${(x.크기 / 1048576).toFixed(0)}MB > ${최대파일MB}MB): ${x.경로}`);
    영수증.errors.push(`크기 초과 ${x.경로}: ${(x.크기 / 1048576).toFixed(0)}MB > ${최대파일MB}MB`);
  }
  const 계획 = [];
  for (const h of 모음.후보) {
    if (h.이미확인됨) { 영수증.skipped++; continue; } // 지난 회차에 검사 · 업로드를 마친 같은 파일(열지 않는다)
    try {
      const md5 = await 캐시.얻기(h.경로);
      const 있음 = 원격.get(h.객체);
      if (있음 && 있음.md5Hash === md5) { 영수증.skipped++; continue; }
      계획.push({ ...h, md5 });
    } catch (e) { if (치워졌나(h.경로)) continue; 영수증.failed++; 영수증.errors.push(`읽기 ${h.경로}: ${e.message}`); }
  }
  캐시.저장();
  if (미리보기) {
    for (const p of 계획) 기록(`  올릴 것: ${p.객체} (${(p.크기 / 1048576).toFixed(1)}MB)`);
    영수증.planned = 계획.length;
    영수증.plannedBytes = 계획.reduce((s, p) => s + p.크기, 0);
    영수증.ok = 영수증.failed === 0 && 영수증.tooLarge === 0;
    영수증.ranAt = 지금().toISOString();
    return 영수증;
  }
  for (const p of 계획) {
    try {
      const 다시 = 암호문검사(p.경로); // 올리기 직전에 한 번 더(사이에 바뀌었을 수 있다)
      if (!다시.ok || 다시.크기 !== p.크기) throw new Error(`올리기 직전 검사 실패(${다시.까닭 || '크기 바뀜'})`);
      const 답 = await gcs.올리기(p.경로, p.객체, p.크기, p.md5);
      if (답?.md5Hash !== p.md5) throw new Error(`md5 불일치(로컬 ${p.md5} · GCS ${답?.md5Hash})`);
      if (답?.size !== undefined && Number(답.size) !== p.크기) throw new Error(`크기 불일치(로컬 ${p.크기} · GCS ${답.size})`);
      영수증.uploaded++;
      영수증.totalBytes += p.크기;
      기록(`  올림: ${p.객체}`);
    } catch (e) { if (치워졌나(p.경로)) continue; 영수증.failed++; 영수증.errors.push(`올리기 ${p.객체}: ${e.message}`); }
  }
  영수증.ok = 영수증.failed === 0 && 영수증.tooLarge === 0;
  영수증.errors = 영수증.errors.slice(0, 50);
  영수증.ranAt = 지금().toISOString(); // 실제로 끝난 때(첫 회차는 md5 계산 · 업로드에 몇 시간이 걸린다)
  원자쓰기(영수증경로, 영수증);
  return 영수증;
}

/** CLI 본문. deps는 시험용({ 토큰, gcs만들기, fetchImpl, 영수증경로, 캐시파일, 기본, 기록 }). */
export async function main(argv, deps = {}) {
  const 인자 = 인자파싱(argv);
  const 실제회차 = !인자.버킷준비 && !인자.점검 && !인자.미리보기;
  const 영수증경로 = deps.영수증경로 || 기본영수증경로();
  try {
    return await main본문(인자, { ...deps, 영수증경로 });
  } catch (e) {
    // 토큰 갱신 실패처럼 백업실행에 들어가기 전에 멈춰도 실제 회차면 실패 영수증을 남긴다(이미 쓴 오류는 다시 쓰지 않는다).
    if (실제회차) 실패영수증쓰기(e, { 영수증경로, 접두사: 인자.접두사, 최대파일MB: 인자.최대파일MB });
    throw e;
  }
}

async function main본문(인자, deps) {
  const 기록 = deps.기록 || ((m) => console.log(m));
  const 토큰함수 = deps.토큰 || 토큰;
  const tok = await 토큰함수();
  const gcs = (deps.gcs만들기 || ((t, 더) => GCS클라이언트({ tok: t, ...더, ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}) })))(tok, { 토큰얻기: () => 토큰함수() });
  if (인자.버킷준비) {
    const b = await 버킷준비(gcs);
    기록(`버킷 준비 끝: gs://${b.name} · ${b.location} · 공개 차단 ${b.iamConfiguration.publicAccessPrevention} · 균일 접근 · 버전 관리 · 수명주기 30일/5세대`);
    return 0;
  }
  if (인자.점검) {
    const b = await 버킷보안확인(gcs);
    const v = GCS백업점검({ 경로: deps.영수증경로 });
    기록(`버킷 보안 정상: gs://${b.name}(${b.location})`);
    기록(`마지막 영수증: ${v.상태}${v.영수증 ? ` · ${v.영수증.ranAt} · 올림 ${v.영수증.uploaded} · 건너뜀 ${v.영수증.skipped} · 실패 ${v.영수증.failed}` : ''}`);
    for (const m of v.문제) 기록(`  ⚠ ${m}`);
    for (const m of v.안내 || []) 기록(`  ℹ ${m}`);
    return v.문제.length ? 1 : 0;
  }
  const 원본들 = 원본정하기(인자, deps.기본 || 기본원본());
  const 캐시파일 = deps.캐시파일 || path.join(path.dirname(deps.영수증경로), 'md5캐시.json');
  const r = await 백업실행({ gcs, 원본들, 접두사: 인자.접두사, 최대파일MB: 인자.최대파일MB, 미리보기: 인자.미리보기, 영수증경로: deps.영수증경로, 캐시파일, 기록 });
  기록(`${인자.미리보기 ? '미리보기' : 'GCS 2차 백업'}: ${r.ok ? '정상' : '실패'} · 올림 ${r.uploaded}${r.planned !== undefined ? ` · 올릴 것 ${r.planned}` : ''} · 건너뜀 ${r.skipped} · 실패 ${r.failed} · 크기 초과 ${r.tooLarge} · ${(r.totalBytes / 1048576).toFixed(1)}MB`);
  for (const e of r.errors.slice(0, 10)) 기록(`  ⚠ ${e}`);
  return r.ok ? 0 : 1;
}

/** 직접 띄웠는가(심볼릭 링크 · 정션을 거쳐 띄워도 맞게 realpath로 비교한다). */
export function 직접실행인가(argv1 = process.argv[1], 이파일 = fileURLToPath(import.meta.url)) {
  if (!argv1) return false;
  try { return fs.realpathSync(argv1) === fs.realpathSync(이파일); } catch { return path.resolve(argv1) === 이파일; }
}

if (직접실행인가()) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(`🔴 ${e.message}`); process.exitCode = 1; });
}
