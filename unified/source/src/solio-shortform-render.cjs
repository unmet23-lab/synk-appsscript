'use strict';
/*
 * 가게 숏폼 1단계 안전 로컬 FFmpeg 합성기 + 최종 파일 실측 기반 3대 플랫폼 AI 표시 기록 + 무덮어쓰기 배타 저장.
 * - FFmpeg · ffprobe는 OS PATH를 찾지 않고 고정 절대 경로 바이너리만 쓴다. 시작할 때 SHA-256 고정값과 라이선스 표기를 확인한다(SHORTFORM_FFMPEG_MISSING).
 * - execFile류 호출은 shell 없이 cwd = 실행 임시 폴더, -nostdin, 입력마다 명시 디먹서와 -i 바로 앞 -protocol_whitelist file을 붙인다.
 *   사용자 글자(자막 · 가게명)는 필터 문자열에 넣지 않는다. 제어 글자를 걷어 cut_N.txt(UTF-8 LF)로 쓰고 textfile=cut_N.txt:expansion=none으로만 읽는다.
 *   글꼴도 번들 OFL 글꼴을 임시 폴더의 font.otf로 복사해 상대 경로로만 참조한다(Windows 드라이브 콜론 문제를 피한다).
 * - 자원 한도: 앱 전체 동시 합성 1건(SHORTFORM_BUSY) · 임시 공간 512MiB(RESOURCE_LIMIT) · 120초(RENDER_TIMEOUT) · -t 15 · stderr 1MB.
 *   취소 · 계정 바뀜 · 종료 · 통째 삭제 때는 자식 프로세스 트리를 바로 끝내고 임시 폴더를 지운다.
 * - 저장(exportVideo · exportBenchmarkDraft)은 solio-shortform-winlock.cjs의 부모 폴더 핸들 기준 FILE_CREATE로만 만들고,
 *   고객 폴더의 파일은 어떤 실패 · 중단 · 재시작 · 통째 삭제에서도 지우지 않는다.
 */
const fs = require('./write-guard.cjs').fs;
const fsp = require('./write-guard.cjs').fsp;
const {trackProcess, refusal, scopeTarget, current: guardContext} = require('./write-guard.cjs');
const path = require('node:path');
const crypto = require('node:crypto');
const {spawn} = require('node:child_process');
const P = require('./solio-shortform-planner.cjs');
const S = require('./solio-shortform-store.cjs');
const {validLeaf} = require('./solio-shortform-winlock.cjs');

const W = 1080, H = 1920;
const TEMP_LIMIT = 512 * 1024 * 1024;
const RENDER_MS = 120 * 1000;
const STDERR_MAX = 1024 * 1024;
const LOUD = Object.freeze({I: -14.5, TP: -1.5, LRA: 11, silentBelow: -60, tolerance: 1});
const C2PA_UUID = 'd8fec3d61b0e483c92975828877ec481';
const MANIFEST_SCHEMA = 'synk.shortform.manifest/1';
const fail = (code, extra = {}) => Object.assign(new Error(code), {code}, extra);
const sha256 = b => crypto.createHash('sha256').update(b).digest('hex');
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g; // ZWJ(\u200d)는 이모지 결합용이라 남긴다
const hex6 = c => { if (!/^#[0-9A-Fa-f]{6}$/.test(c || '')) throw fail('VALUE'); return '0x' + c.slice(1).toUpperCase(); };
async function fileSha(file) {
  const h = crypto.createHash('sha256');
  await new Promise((resolve, reject) => fs.createReadStream(file).on('data', d => h.update(d)).on('end', resolve).on('error', reject));
  return h.digest('hex');
}
async function dirBytes(dir) {
  let total = 0;
  for (const e of await fsp.readdir(dir, {withFileTypes: true}).catch(() => [])) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) total += await dirBytes(p); else if (e.isFile()) total += (await fsp.stat(p).catch(() => ({size: 0}))).size;
  }
  return total;
}

/* ── MP4 상자 · C2PA 실측 ── */
function topBoxes(buf) {
  const out = [];
  for (let o = 0; o + 8 <= buf.length;) {
    let size = buf.readUInt32BE(o);
    const type = buf.toString('latin1', o + 4, o + 8);
    let head = 8;
    if (size === 1) { if (o + 16 > buf.length) break; size = Number(buf.readBigUInt64BE(o + 8)); head = 16; }
    else if (size === 0) size = buf.length - o;
    if (size < head || o + size > buf.length) break;
    out.push({type, offset: o, size, head});
    o += size;
  }
  return out;
}
/* moov가 mdat보다 앞에 있으면 faststart */
const isFaststart = buf => { const b = topBoxes(buf); const m = b.findIndex(x => x.type === 'moov'), d = b.findIndex(x => x.type === 'mdat'); return m >= 0 && d >= 0 && m < d; };
/* ── 최소 CBOR 해석(C2PA 주장 상자 내용용). 정한 길이 항목만 받고 끝까지 정확히 소비해야 한다 ── */
function cborDecode(buf) {
  let o = 0, depth = 0;
  const bad = () => { throw fail('CBOR'); };
  const need = n => { if (!Number.isSafeInteger(n) || n < 0 || o + n > buf.length) bad(); };
  const uint = ai => {
    if (ai < 24) return ai;
    if (ai === 24) { need(1); return buf[o++]; }
    if (ai === 25) { need(2); const v = buf.readUInt16BE(o); o += 2; return v; }
    if (ai === 26) { need(4); const v = buf.readUInt32BE(o); o += 4; return v; }
    if (ai === 27) { need(8); const v = buf.readBigUInt64BE(o); o += 8; if (v > BigInt(Number.MAX_SAFE_INTEGER)) bad(); return Number(v); }
    return bad(); // 길이 미정(31) · 예약값은 받지 않는다
  };
  const item = () => {
    if (++depth > 32) bad();
    need(1);
    const b = buf[o++], mt = b >> 5, ai = b & 31;
    let v;
    switch (mt) {
      case 0: v = uint(ai); break;
      case 1: v = -1 - uint(ai); break;
      case 2: { const n = uint(ai); need(n); v = Buffer.from(buf.subarray(o, o + n)); o += n; break; }
      case 3: { const n = uint(ai); need(n); v = buf.toString('utf8', o, o + n); o += n; break; }
      case 4: { const n = uint(ai); if (n > 4096) bad(); v = []; for (let i = 0; i < n; i++) v.push(item()); break; }
      case 5: { const n = uint(ai); if (n > 4096) bad(); v = new Map(); for (let i = 0; i < n; i++) { const k = item(); v.set(k, item()); } break; }
      case 6: uint(ai); v = item(); break;
      default:
        if (ai === 20) v = false; else if (ai === 21) v = true; else if (ai === 22 || ai === 23) v = null;
        else if (ai === 25) { need(2); o += 2; v = NaN; } else if (ai === 26) { need(4); v = buf.readFloatBE(o); o += 4; }
        else if (ai === 27) { need(8); v = buf.readDoubleBE(o); o += 8; } else if (ai < 20) v = ai; else bad();
    }
    depth -= 1;
    return v;
  };
  const v = item();
  if (o !== buf.length) bad();
  return v;
}
const cborGet = (m, k) => (m instanceof Map ? m.get(k) : undefined);
/* ISO/IEC 19566-5 JUMBF 상자를 [start, end) 안에서 빈틈없이 나눈다(4바이트 big-endian 길이 + 4글자 형). 어긋나면 null */
function jumbfBoxes(buf, start, end) {
  const out = [];
  for (let o = start; o < end;) {
    if (o + 8 > end) return null;
    let size = buf.readUInt32BE(o), head = 8;
    const type = buf.toString('latin1', o + 4, o + 8);
    if (size === 1) { if (o + 16 > end) return null; const big = buf.readBigUInt64BE(o + 8); if (big > BigInt(end - o)) return null; size = Number(big); head = 16; }
    else if (size === 0) size = end - o;
    if (size < head || o + size > end) return null;
    out.push({type, start: o + head, end: o + size, boxStart: o});
    o += size;
  }
  return out;
}
const JUMBF_UUID_TAIL = '00110010800000aa00389b71'; // C2PA · CBOR 등 JUMBF 내용 형 UUID의 공통 뒷부분
/* jumb 상위 상자 하나: 첫 하위가 jumd(16바이트 형 UUID + 토글 + 선택 이름표)여야 한다.
   형 UUID 뒷부분(uuidTail)은 여기서 강제하지 않고 기록만 한다. c2pa.thumbnail.* 같은 내장 파일(bfdb · bidb)이나 코드스트림 상자는
   다른 UUID를 쓰므로, 공통 꼬리는 실제로 읽어 검증하는 c2pa · c2ma · c2as · c2cl · c2cs · cbor 상자에서만 요구한다(isJ) */
function parseJumb(buf, box, depth = 0) {
  if (box.type !== 'jumb' || depth > 8) return null;
  const kids = jumbfBoxes(buf, box.start, box.end);
  if (!kids || !kids.length || kids[0].type !== 'jumd') return null;
  const d = kids[0];
  if (d.end - d.start < 17) return null;
  const uuidTail = buf.toString('hex', d.start + 4, d.start + 16);
  const type = buf.toString('latin1', d.start, d.start + 4);
  const toggles = buf[d.start + 16];
  let label = null;
  if (toggles & 0x02) {
    const z = buf.indexOf(0, d.start + 17);
    if (z < 0 || z >= d.end) return null;
    label = buf.toString('utf8', d.start + 17, z);
  }
  const children = [], contents = [];
  for (const k of kids.slice(1)) {
    if (k.type === 'jumb') { const c = parseJumb(buf, k, depth + 1); if (!c) return null; children.push(c); } else contents.push(k);
  }
  return {type, uuidTail, label, children, contents, boxStart: box.boxStart, start: box.start, end: box.end};
}
const C2PA_JUMBF_TYPES = Object.freeze(new Set(['c2pa', 'c2ma', 'c2as', 'c2cl', 'c2cs', 'cbor']));
/* 검증에 쓰는 C2PA 상자: 형 4글자와 공통 UUID 꼬리가 함께 맞아야 한다 */
const isJ = (j, type) => !!j && C2PA_JUMBF_TYPES.has(type) && j.type === type && j.uuidTail === JUMBF_UUID_TAIL;
/* C2PA uuid 상자 몸(uuid 16바이트 뒤): 판 · 꼬리표(4) + 목적 문자열('manifest\0') + 8바이트 오프셋 + JUMBF 매니페스트 저장소. 저장소가 바로 시작하는 꼴도 받는다 */
function c2paStoreOf(buf, start, end) {
  const tryAt = at => { const boxes = jumbfBoxes(buf, at, end); if (!boxes || boxes.length !== 1) return null; const s = parseJumb(buf, boxes[0]); return isJ(s, 'c2pa') ? s : null; };
  if (end - start >= 4) {
    const z = buf.indexOf(0, start + 4);
    if (z > 0 && z < end && buf.toString('latin1', start + 4, z) === 'manifest' && z + 9 <= end) { const s = tryAt(z + 9); if (s) return s; }
  }
  return tryAt(start);
}
const labelIs = (j, base) => typeof j.label === 'string' && (j.label === base || j.label.startsWith(base + '.v') || /^\S+__\d+$/.test(j.label) && j.label.split('__')[0] === base);
const cborOf = (buf, j) => { const c = j.contents.find(b => b.type === 'cbor'); if (!c) return null; try { return cborDecode(buf.subarray(c.start, c.end)); } catch { return null; } };
/* claim(c2cl)이 참조하는 assertion 목록(1.x assertions, 2.x created_assertions · gathered_assertions)의 hashed-uri 항목 */
function claimRefs(claim) {
  if (!(claim instanceof Map)) return null;
  const out = [];
  for (const k of ['assertions', 'created_assertions', 'gathered_assertions']) {
    const list = claim.get(k);
    if (list === undefined) continue;
    if (!Array.isArray(list)) return null;
    for (const r of list) { if (!(r instanceof Map) || typeof r.get('url') !== 'string') return null; out.push(r); }
  }
  return out;
}
/* claim이 assertion 상자를 참조하고(url이 c2pa.assertions/<이름표>로 끝남), hash 바이트열이 있으면 그 assertion JUMBF 상자 바이트의 SHA-256과 같아야 한다.
   상자 바이트는 superbox 머리(길이 + 'jumb')를 넣은 것과 뺀 것 둘 다 받는다(구현마다 다르다). alg는 sha256만 받는다 */
function claimCovers(buf, refs, box, claimAlg) {
  const ref = refs.find(r => { const u = r.get('url'); return u.endsWith('c2pa.assertions/' + box.label); });
  if (!ref) return false;
  const h = ref.get('hash');
  if (h === undefined) return true;
  if (!Buffer.isBuffer(h) || h.length !== 32) return false;
  const alg = ref.get('alg') ?? claimAlg;
  if (alg !== undefined && alg !== 'sha256') return false;
  const whole = crypto.createHash('sha256').update(buf.subarray(box.boxStart, box.end)).digest();
  const body = crypto.createHash('sha256').update(buf.subarray(box.start, box.end)).digest();
  return h.equals(whole) || h.equals(body);
}
/* C2PA 존재(uuid 상자)와 유효한 AI 주장 결합을 따로 잰다.
   validAiClaim은 JUMBF 구조(c2pa 저장소 → c2ma 매니페스트 → c2as 주장 저장소) + c2pa.hash.bmff CBOR의 32바이트 해시가 uuid 상자를 뺀 바이트의 SHA-256과 같음
   + c2pa.actions CBOR 안의 digitalSourceType이 trainedAlgorithmicMedia일 때만 참이다. 매니페스트에 claim(c2cl)이 있으면 그 assertion 목록이
   두 상자(c2pa.hash.bmff · c2pa.actions)를 참조하고 해시가 상자 바이트와 맞아야 한다(변조된 assertion 차단).
   서명(c2cs)의 COSE 검증과 외부 CA까지의 X.509 인증서 사슬 검증은 1단계 범위 밖이다(2단계에서 신뢰 목록과 함께 붙인다). 로컬 합성 결과에는 C2PA가 없다 */
function inspectC2pa(buf) {
  const boxes = topBoxes(buf);
  const box = boxes.find(b => b.type === 'uuid' && b.size >= b.head + 16 && buf.toString('hex', b.offset + b.head, b.offset + b.head + 16) === C2PA_UUID);
  if (!box) return {c2paPresent: false, validAiClaim: false};
  const no = {c2paPresent: true, validAiClaim: false};
  const storeBox = c2paStoreOf(buf, box.offset + box.head + 16, box.offset + box.size);
  if (!storeBox) return no;
  const manifest = [...storeBox.children].reverse().find(j => isJ(j, 'c2ma')); // 활성 매니페스트는 마지막
  const assertions = manifest?.children.find(j => isJ(j, 'c2as'));
  if (!assertions) return no;
  const hashBox = assertions.children.find(j => isJ(j, 'cbor') && labelIs(j, 'c2pa.hash.bmff'));
  const actionsBox = assertions.children.find(j => isJ(j, 'cbor') && labelIs(j, 'c2pa.actions'));
  if (!hashBox || !actionsBox) return no;
  const claimBox = manifest.children.find(j => j.type === 'c2cl');
  if (claimBox) {
    if (!isJ(claimBox, 'c2cl')) return no;
    const claim = cborOf(buf, claimBox);
    const refs = claimRefs(claim);
    if (!refs) return no;
    const claimAlg = claim.get('alg');
    if (!claimCovers(buf, refs, hashBox, claimAlg) || !claimCovers(buf, refs, actionsBox, claimAlg)) return no;
  }
  const h = cborOf(buf, hashBox);
  const digest = cborGet(h, 'hash');
  const alg = cborGet(h, 'alg');
  if (!Buffer.isBuffer(digest) || digest.length !== 32 || (alg !== undefined && alg !== 'sha256')) return no;
  const rest = Buffer.concat([buf.subarray(0, box.offset), buf.subarray(box.offset + box.size)]);
  if (!crypto.createHash('sha256').update(rest).digest().equals(digest)) return no;
  const acts = cborGet(cborOf(buf, actionsBox), 'actions');
  const ai = Array.isArray(acts) && acts.some(a => { const t = cborGet(a, 'digitalSourceType'); return typeof t === 'string' && /(^|\/)trainedAlgorithmicMedia$/.test(t); });
  return {c2paPresent: true, validAiClaim: ai};
}
/* 사용 자산 선언과 AI 문구 채택에서 화면 · 기록이 함께 쓰는 단일 진실 값 */
function disclosureOf({usedAssets, aiCopyAdopted, c2pa, ack, mp4Sha256, uniqueStoreAssetCount = 0, usedStoreAssets = null}) {
  const anyAiGenerated = usedAssets.some(a => S.aiYes(a)) || aiCopyAdopted === true;
  const realisticSynthetic = usedAssets.some(a => S.realisticYes(a));
  const validAiClaim = c2pa?.validAiClaim === true;
  const manualAiToggleRequired = anyAiGenerated && !validAiClaim;
  const confirmed = manualAiToggleRequired && isObj(ack) && ack.sha256 === mp4Sha256;
  const manualToggleState = !manualAiToggleRequired ? 'not_needed' : confirmed ? 'confirmed' : 'required';
  return {
    anyAiGenerated, realisticSynthetic,
    youtube: {madeWithAi: anyAiGenerated, uniqueStoreAssetCount, usedStoreAssets},
    instagram: {realisticSynthetic, isAiGenerated: anyAiGenerated},
    tiktok: {c2paPresent: c2pa?.c2paPresent === true, validAiClaim, manualAiToggleRequired, manualToggleState,
      acknowledgedAt: confirmed ? ack.at : null, acknowledgedSha256: confirmed ? ack.sha256 : null},
    c2paAiLabelCompliant: !anyAiGenerated || validAiClaim || manualToggleState === 'confirmed',
  };
}

/* ── FFmpeg 실행 ── */
/* 자식 프로세스 트리를 끝내고 실제 'close'까지 기다린다. taskkill이 실패(실행 불가 · 0이 아닌 종료 코드)하면 SIGKILL로 물러서고, 대기 타이머는 끝나면 치운다 */
function killProcessTree(child, {systemRoot = null, killTimeoutMs = 5000, platform = process.platform} = {}) {
  return new Promise(resolve => {
    if (child.exitCode !== null || child.signalCode !== null) { resolve(); return; }
    let timer = null, settled = false;
    const done = () => { if (settled) return; settled = true; clearTimeout(timer); child.removeListener('close', done); resolve(); };
    child.once('close', done);
    const hard = () => { try { child.kill('SIGKILL'); } catch { /* 무시 */ } };
    if (platform === 'win32') {
      const root = systemRoot || process.env.SystemRoot || 'C:\\Windows';
      try {
        const tk = spawn(path.join(root, 'System32', 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], {shell: false, windowsHide: true, stdio: 'ignore'});
        tk.on('error', hard);
        tk.on('exit', code => { if (code !== 0) hard(); });
      } catch { hard(); }
    } else { try { process.kill(-child.pid, 'SIGKILL'); } catch { hard(); } }
    // 기다림이 끝났는데도 자식이 살아 있으면(taskkill이 늦거나 조용히 실패) SIGKILL을 한 번 더 보내고 정리한다
    timer = setTimeout(() => { if (child.exitCode === null && child.signalCode === null) hard(); done(); }, killTimeoutMs);
  });
}
/* 뒤쪽 꼬리 보존: 버퍼가 max를 넘으면 앞을 버리고 마지막 max 바이트만 남긴다(FFmpeg 오류 · loudnorm JSON은 stderr 끝에 있다) */
function appendTail(buf, chunk, max = STDERR_MAX) {
  const next = buf.length ? Buffer.concat([buf, chunk]) : Buffer.from(chunk);
  return next.length > max ? Buffer.from(next.subarray(next.length - max)) : next;
}
/* 실행 하나. shell 없이, stdout은 앞 1MB, stderr는 마지막 1MB만 모은다 */
function runProcess(file, args, {cwd, timeoutMs = RENDER_MS, signal = null, scope = null, maxBytes = STDERR_MAX} = {}, {procs = new Map(), killTree = c => killProcessTree(c), onRun = null} = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(fail(signal.reason?.code || 'SHORTFORM_CANCELLED')); return; }
    if (typeof onRun === 'function') { try { onRun(file, [...args]); } catch { /* 관찰용 */ } } // 시험 · 진단: 실제로 실행하는 전체 인자(-nostdin 포함)
    // 지운 범위의 옛 일이 다음 단계의 FFmpeg를 새로 띄우지 않게 띄우기 직전에 본다
    if (refusal(scopeTarget(guardContext())) === 'DATA_DELETING') { reject(fail('SHORTFORM_WIPED')); return; }
    let child;
    try { child = spawn(file, args, {cwd, shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32'}); }
    catch { reject(fail('SHORTFORM_FFMPEG_MISSING')); return; }
    procs.set(child, scope);
    trackProcess(child, null, killTree);
    let out = Buffer.alloc(0), err = Buffer.alloc(0), done = false, why = null;
    child.stdout.on('data', d => { if (out.length < maxBytes) out = Buffer.concat([out, d.subarray(0, maxBytes - out.length)]); });
    child.stderr.on('data', d => { err = appendTail(err, d, maxBytes); });
    const stop = code => { if (done) return; why = code; killTree(child); };
    const timer = setTimeout(() => stop('RENDER_TIMEOUT'), Math.max(1, timeoutMs));
    const onAbort = () => stop(signal.reason?.code || 'SHORTFORM_CANCELLED');
    signal?.addEventListener('abort', onAbort, {once: true});
    child.on('error', () => { why = why || 'SHORTFORM_FFMPEG_MISSING'; });
    child.on('close', code => {
      done = true; clearTimeout(timer); signal?.removeEventListener('abort', onAbort); procs.delete(child);
      const stderr = err.toString('utf8');
      if (why) reject(fail(why, {stderr}));
      else if (code !== 0) reject(fail('RENDER_FAILED', {stderr}));
      else resolve({stdout: out.toString('utf8'), stderr});
    });
  });
}
/* ffmpeg -L 안내문의 라이선스 종류. nonfree가 하나라도 있으면 'NONFREE'(거절).
   FFmpeg 8.1.4의 LGPL-2.1 안내는 72칸에서 줄을 바꿔 「GNU Lesser General Public\nLicense」로 나온다. 낱말 사이 공백 · 줄바꿈을 모두 받는다 */
function ffmpegLicenseKind(text) {
  const t = String(text || '');
  if (/nonfree/i.test(t)) return 'NONFREE';
  return /GNU\s+Lesser\s+General\s+Public\s+License/i.test(t) ? 'LGPL' : /GNU\s+General\s+Public\s+License/i.test(t) ? 'GPL' : null;
}
const inputArgs = (format, name, extra = []) => [...extra, '-f', format, '-protocol_whitelist', 'file', '-i', name];
function createFfmpeg({ffmpegPath = null, ffprobePath = null, pins = null, licenses = ['LGPL'], systemRoot = null, killTimeoutMs = 5000, onRun = null} = {}) {
  let verified = null;
  const procs = new Map(); // child -> scopeKey
  /* 고정 절대 경로 바이너리의 SHA-256(스트리밍으로 읽는다) · 라이선스 표기 · H.264 인코더를 한 번만 확인한다 */
  function verify() {
    if (verified) return verified;
    const bad = () => { throw fail('SHORTFORM_FFMPEG_MISSING'); };
    verified = (async () => {
      if (!ffmpegPath || !ffprobePath || !path.isAbsolute(ffmpegPath) || !path.isAbsolute(ffprobePath) || !isObj(pins)) bad();
      for (const [file, want] of [[ffmpegPath, pins.ffmpeg], [ffprobePath, pins.ffprobe]]) {
        let st;
        try { st = fs.lstatSync(file); } catch { bad(); }
        if (!st.isFile() || st.isSymbolicLink() || !/^[a-f0-9]{64}$/.test(want || '')) bad();
        let got = '';
        try { got = await fileSha(file); } catch { bad(); }
        if (got !== want) bad();
      }
      const lic = await run(ffmpegPath, ['-nostdin', '-hide_banner', '-L'], {cwd: path.dirname(ffmpegPath), timeoutMs: 20000}).catch(() => null);
      const text = (lic?.stdout || '') + (lic?.stderr || '');
      const kind = ffmpegLicenseKind(text);
      if (!kind || kind === 'NONFREE' || !licenses.includes(kind)) bad();
      const enc = await run(ffmpegPath, ['-nostdin', '-hide_banner', '-encoders'], {cwd: path.dirname(ffmpegPath), timeoutMs: 20000}).catch(() => null);
      const encoders = enc?.stdout || '';
      const h264 = / libx264 /.test(encoders) ? 'libx264' : / libopenh264 /.test(encoders) ? 'libopenh264' : null;
      if (!h264 || !/ aac /.test(encoders)) bad();
      return {license: kind, h264};
    })();
    verified.catch(() => { verified = null; });
    return verified;
  }
  const killTree = child => killProcessTree(child, {systemRoot, killTimeoutMs});
  const run = (file, args, o = {}) => runProcess(file, args, o, {procs, killTree, onRun});
  /* 범위(회원 · 가게)의 모든 FFmpeg를 끝내고 끝날 때까지 기다린다 */
  async function killScope(prefix) {
    const kids = [...procs.entries()].filter(([, s]) => typeof s === 'string' && (s === prefix || s.startsWith(prefix + '/'))).map(([c]) => c);
    await Promise.all(kids.map(killTree));
  }
  /* -protocol_whitelist는 입력마다 붙는 옵션이라 모든 -i 앞(inputArgs)에 따로 둔다 */
  const base = level => ['-nostdin', '-hide_banner', '-loglevel', level];
  const ffmpeg = (args, o = {}) => verify().then(() => run(ffmpegPath, [...base(args.some(a => /print_format=json/.test(a)) ? 'info' : 'error'), ...args], o));
  const ffprobe = (args, o) => verify().then(() => run(ffprobePath, ['-hide_banner', '-v', 'error', '-protocol_whitelist', 'file', ...args], o));
  return {verify, ffmpeg, ffprobe, killScope, killAll: () => Promise.all([...procs.keys()].map(killTree)), count: () => procs.size, encoder: async () => (await verify()).h264};
}
const DEMUX = Object.freeze({png: 'image2', jpg: 'image2', webp: 'image2', wav: 'wav', mp3: 'mp3', m4a: 'mov'});

/* ── 반입 자산 가공 ── */
/* 이미지를 픽셀만 다시 인코딩해 EXIF(GPS · 기기 정보)와 다른 꼬리표를 모두 버린다. 마스코트는 PNG(투명 유지), 매장 사진은 JPG */
async function reencodeImage(ff, workDir, srcName, kind, opts = {}) {
  const out = kind === 'mascot' ? 'clean.png' : 'clean.jpg';
  const args = [...inputArgs('image2', srcName), '-map_metadata', '-1', '-frames:v', '1'];
  if (kind === 'mascot') args.push('-c:v', 'png', '-pix_fmt', 'rgba');
  else args.push('-c:v', 'mjpeg', '-q:v', '2', '-pix_fmt', 'yuvj420p');
  args.push('-f', 'image2', '-y', out);
  await ff.ffmpeg(args, {cwd: workDir, timeoutMs: 60000, ...opts});
  return path.join(workDir, out);
}
async function probeDuration(ff, workDir, name, format, opts = {}) {
  const pass = {};
  if (opts?.scope !== undefined) pass.scope = opts.scope;
  if (opts?.signal) pass.signal = opts.signal;
  const r = await ff.ffprobe(['-f', DEMUX[format], '-show_entries', 'format=duration', '-of', 'json', name], {cwd: workDir, timeoutMs: 30000, ...pass});
  let d = NaN;
  try { d = Number(JSON.parse(r.stdout).format.duration); } catch { d = NaN; }
  if (!Number.isFinite(d) || d <= 0) throw fail('SHORTFORM_FILE_TYPE');
  return d;
}

/* ── 합성 ── */
const luminance = hex => { const n = parseInt(String(hex).slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); };
const inkOn = hex => (luminance(hex) > 150 ? '0x111111' : '0xFFFFFF');
/* loudnorm 2패스 측정값이 FFmpeg AVOption 범위 안에 있는 유한수일 때만 2패스 인자로 넣는다 */
const LOUD_RANGES = Object.freeze({input_i: [-99, 0], input_tp: [-99, 99], input_lra: [0, 99], input_thresh: [-99, 0], target_offset: [-99, 99]});
function loudnormTwoPassOk(m) {
  if (!m) return false;
  return Object.entries(LOUD_RANGES).every(([k, [lo, hi]]) => Number.isFinite(m[k]) && m[k] >= lo && m[k] <= hi);
}
function loudnormFilter(m) {
  const base = `loudnorm=I=${LOUD.I}:TP=${LOUD.TP}:LRA=${LOUD.LRA}`;
  if (!loudnormTwoPassOk(m)) return base;
  return `${base}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
}
/* 컷마다 정지 그림을 1회만 읽어 BT.709 YUV420p로 맞춘 뒤 loop 필터로 정확한 정수 프레임 수(1 + (frames-1))를 내보낸다 */
function cutConcatArgs(cuts, fps = P.FPS) {
  const args = [], parts = [];
  cuts.forEach((c, i) => {
    if (!Number.isSafeInteger(c.frames) || c.frames <= 0) throw fail('SHORTFORM_PLAN_INVALID');
    args.push(...inputArgs('image2', `frame_${c.index}.png`, ['-framerate', String(fps)]));
    parts.push(`[${i}:v]scale=${W}:${H}:out_color_matrix=bt709:out_range=tv,format=yuv420p,setsar=1,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv,loop=loop=${c.frames - 1}:size=1:start=0,settb=1/${fps},setpts=N[c${i}]`);
  });
  const graph = parts.join(';') + ';' + cuts.map((_, i) => `[c${i}]`).join('') + `concat=n=${cuts.length}:v=1:a=0,settb=1/${fps},setpts=N[cat]`;
  return {args, graph, audioIndex: cuts.length};
}
/* plan과 준비된 자산으로 15초 MP4 · 5칸 미리보기 · 측정값을 만든다. 결과 파일은 workDir 안에만 있다 */
async function composeVideo(ff, {workDir, plan, assetFile, bgm, fontFile = P.FONT_FILE, signal, deadline, scope = null, tempLimit = TEMP_LIMIT, onStep = () => {}, costCheck = () => {}}) {
  const left = () => {
    if (signal?.aborted) throw fail(signal.reason?.code || 'SHORTFORM_CANCELLED');
    const ms = deadline - Date.now();
    if (ms <= 0) throw fail('RENDER_TIMEOUT');
    return ms;
  };
  const opt = () => ({cwd: workDir, timeoutMs: left(), signal, scope});
  const spaceCheck = async () => { if (await dirBytes(workDir) > tempLimit) throw fail('RESOURCE_LIMIT'); };
  /* 원본 자산을 임시 폴더로 복사한 뒤 복사본의 SHA-256을 다시 대조한다(복사 중 바뀐 파일은 쓰지 않는다) */
  const copied = new Set();
  const copyVerified = async src => {
    const name = `${src.sha256}.${src.ext}`;
    if (copied.has(name)) return name;
    left();
    await fsp.copyFile(src.path, path.join(workDir, name));
    let got = '';
    try { got = await fileSha(path.join(workDir, name)); } catch { got = ''; }
    if (got !== src.sha256) throw fail('SHORTFORM_ASSET_CHANGED');
    copied.add(name);
    return name;
  };
  left();
  const encoder = await ff.encoder();
  left();
  await fsp.copyFile(fontFile, path.join(workDir, 'font.otf'));
  // 1. 쓰는 이미지를 1080×1920으로 맞춘 그림으로 준비한다(매장 사진은 가득 채우기, 마스코트는 가게 색 바탕 위에 투명도를 살려 얹기)
  const prepared = new Map();
  const primary = hex6(plan.brand.primary), secondary = hex6(plan.brand.secondary);
  for (const c of plan.cuts) {
    if (c.kind === 'endcard' || prepared.has(c.primaryVisualId)) continue;
    const src = assetFile(c.primaryVisualId);
    const name = await copyVerified(src);
    const mascot = c.visualKind === 'mascot';
    const out = `bg_${mascot ? 'm' : 'p'}_${src.sha256}.png`;
    if (![...prepared.values()].includes(out)) {
      if (mascot) {
        const graph = `color=c=${secondary}:s=${W}x${H}:d=1,format=rgba[bg];[0:v]scale=${W - 160}:${H - 560}:force_original_aspect_ratio=decrease,format=rgba[m];` +
          `[bg][m]overlay=x=(W-w)/2:y=(H-h)/2-120:format=auto,format=rgb24[o]`;
        await ff.ffmpeg([...inputArgs('image2', name), '-filter_complex', graph, '-map', '[o]', '-frames:v', '1', '-f', 'image2', '-y', out], opt());
      } else {
        await ff.ffmpeg([...inputArgs('image2', name), '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`, '-frames:v', '1', '-f', 'image2', '-y', out], opt());
      }
    }
    prepared.set(c.primaryVisualId, out);
  }
  // 컷마다 자기 스티커 자산을 쓴다(고유 스티커마다 sticker_<n>.png)
  const stickers = new Map();
  for (const id of new Set(plan.cuts.map(c => c.sticker).filter(Boolean))) {
    const name = await copyVerified(assetFile(id));
    const out = `sticker_${stickers.size}.png`;
    await ff.ffmpeg([...inputArgs('image2', name), '-vf', 'scale=300:300:force_original_aspect_ratio=decrease,format=rgba', '-frames:v', '1', '-f', 'image2', '-y', out], opt());
    stickers.set(id, out);
  }
  await spaceCheck();
  // 2. 컷마다 정지 화면 한 장(배경 + 마스코트 스티커 + 자막). 자막 글은 파일로만 넘긴다
  const accent = hex6(plan.accent);
  const textColor = inkOn(plan.accent); // 자막 상자(accent) 위 글자
  const titleColor = inkOn(plan.brand.primary); // 엔드카드 바탕(primary) 위 가게명
  const draw = (file, fit, color, boxColor) => `drawtext=fontfile=font.otf:textfile=${file}:expansion=none:fontsize=${fit.fontSize}:fontcolor=${color}:line_spacing=${Math.round(fit.fontSize * 0.3)}:text_align=C` +
    (boxColor ? `:box=1:boxcolor=${boxColor}@0.88:boxborderw=${P.SUB.pad}` : '') + `:x=${P.SAFE.centerX}-text_w/2:y=${fit.box.y + P.SUB.pad}`;
  const writeText = async (file, lines) => fsp.writeFile(path.join(workDir, file), lines.map(l => String(l).replace(CONTROL, '')).join('\n'), 'utf8');
  for (const c of plan.cuts) {
    costCheck();
    onStep({step: 'cut', index: c.index});
    await writeText(`cut_${c.index}.txt`, c.caption.lines);
    const outFrame = `frame_${c.index}.png`;
    if (c.kind === 'endcard') {
      await writeText('title.txt', c.title.lines);
      const graph = `color=c=${primary}:s=${W}x${H}:d=1,format=rgba,${draw('title.txt', c.title, titleColor, null)},${draw(`cut_${c.index}.txt`, c.caption, textColor, accent)}`;
      await ff.ffmpeg(['-filter_complex', graph, '-frames:v', '1', '-f', 'image2', '-y', outFrame], opt());
    } else {
      const inputs = inputArgs('image2', prepared.get(c.primaryVisualId));
      let graph = '[0:v]format=rgba[b]';
      if (c.sticker) { inputs.push(...inputArgs('image2', stickers.get(c.sticker))); graph += ';[b][1:v]overlay=x=740:y=300[b2]'; }
      graph += `;[${c.sticker ? 'b2' : 'b'}]${draw(`cut_${c.index}.txt`, c.caption, textColor, accent)}`;
      await ff.ffmpeg([...inputs, '-filter_complex', graph, '-frames:v', '1', '-f', 'image2', '-y', outFrame], opt());
    }
  }
  await spaceCheck();
  // 3. 음원: 앞 15초만(입력 -t 15 + atrim) 재서, 평균 -60 LUFS 이상일 때만 음악으로 쓴다. 측정값이 범위 밖이면 1패스 loudnorm. 무음 · 미선택이면 무음 AAC
  let audioMode = 'silent', measured = null;
  if (bgm) {
    const name = 'bgm.' + bgm.ext;
    left();
    await fsp.copyFile(bgm.path, path.join(workDir, name));
    let got = '';
    try { got = await fileSha(path.join(workDir, name)); } catch { got = ''; }
    if (got !== bgm.sha256) throw fail('SHORTFORM_ASSET_CHANGED');
    const r = await ff.ffmpeg([...inputArgs(DEMUX[bgm.ext], name, ['-t', '15']), '-vn', '-map_metadata', '-1', '-af', `atrim=0:15,asetpts=PTS-STARTPTS,loudnorm=I=${LOUD.I}:TP=${LOUD.TP}:LRA=${LOUD.LRA}:print_format=json`, '-f', 'null', '-'], opt());
    measured = parseLoudnorm(r.stderr);
    if (!measured) throw fail('RENDER_LOUDNESS'); // 측정 JSON을 못 읽으면 음량을 모르는 채로 굽지 않는다
    if (measured && Number.isFinite(measured.input_i) && measured.input_i >= LOUD.silentBelow) audioMode = 'music';
  }
  // 4. 컷 그림을 계획한 정수 프레임 수대로 이어 붙여 H.264 · yuv420p · BT.709 · faststart로 굽는다
  const cat = cutConcatArgs(plan.cuts);
  const args = [...cat.args];
  let graph = `${cat.graph.replace(/\[cat\]$/, '[v]')}`;
  if (audioMode === 'music') {
    args.push(...inputArgs(DEMUX[bgm.ext], 'bgm.' + bgm.ext));
    graph += `;[${cat.audioIndex}:a]atrim=0:15,asetpts=PTS-STARTPTS,${loudnormFilter(measured)},aresample=48000,apad,atrim=0:15[a]`;
  } else {
    graph += ';anullsrc=r=48000:cl=stereo,atrim=0:15[a]';
  }
  args.push('-filter_complex', graph, '-map', '[v]', '-map', '[a]', '-c:v', encoder);
  // 사장님 PC 메모리를 지키려고 인코더 스레드와 미리보기 깊이를 묶는다(코어 수만큼 늘리면 1080×1920 프레임 버퍼가 GB 단위로 커진다)
  args.push('-threads', '4', '-filter_threads', '2');
  if (encoder === 'libx264') args.push('-preset', 'veryfast', '-crf', '20', '-profile:v', 'high', '-x264-params', 'rc-lookahead=10');
  else if (encoder === 'libopenh264') args.push('-b:v', '6M', '-maxrate', '8M', '-bufsize', '12M');
  args.push('-pix_fmt', 'yuv420p', '-r', '30', '-frames:v', String(P.TOTAL_FRAMES), '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv',
    '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-t', '15', '-movflags', '+faststart');
  // 임시 폴더에 이미 쓴 만큼을 빼고 남은 자리만 결과 파일 크기 한도로 준다
  const used = await dirBytes(workDir);
  const remain = tempLimit - used;
  if (remain <= 0) throw fail('RESOURCE_LIMIT');
  args.push('-fs', String(remain), '-f', 'mp4', '-y', 'output.mp4');
  onStep({step: 'encode'});
  await ff.ffmpeg(args, opt());
  await spaceCheck();
  // 5. 결과 실측
  const probe = await probeVideo(ff, workDir, 'output.mp4', opt());
  let loudness = {mode: audioMode, targetI: LOUD.I, measuredI: null, withinTolerance: audioMode === 'silent'};
  if (audioMode === 'music') {
    const r = await ff.ffmpeg([...inputArgs('mov', 'output.mp4'), '-vn', '-af', `loudnorm=I=${LOUD.I}:TP=${LOUD.TP}:LRA=${LOUD.LRA}:print_format=json`, '-f', 'null', '-'], opt());
    const got = parseLoudnorm(r.stderr);
    const mi = got ? got.input_i : null;
    loudness = {mode: 'music', targetI: LOUD.I, measuredI: mi, withinTolerance: Number.isFinite(mi) && Math.abs(mi - LOUD.I) <= LOUD.tolerance};
    if (!loudness.withinTolerance) throw fail('RENDER_LOUDNESS');
  }
  onStep({step: 'strip'});
  const picks = [0, 112, 225, 337, 449].map(n => `eq(n\\,${n})`).join('+');
  await ff.ffmpeg([...inputArgs('mov', 'output.mp4'), '-vf', `select=${picks},scale=216:384,tile=5x1`, '-frames:v', '1', '-fps_mode', 'vfr', '-q:v', '3', '-f', 'image2', '-y', 'preview-strip.jpg'], opt());
  return {probe, audioMode, loudness};
}
/* stderr의 loudnorm JSON 중 "input_i"가 든 마지막 블록만 읽는다(앞선 ID3 꼬리표의 중괄호에 흔들리지 않는다). ±inf는 ±Infinity로 바꾼다 */
function parseLoudnorm(stderr) {
  const all = String(stderr || '').match(/\{[^{}]*"input_i"[^{}]*\}/g);
  if (!all || !all.length) return null;
  try {
    const v = JSON.parse(all[all.length - 1]);
    const n = k => {
      const s = typeof v[k] === 'string' ? v[k].trim().toLowerCase() : v[k];
      if (s === '-inf') return -Infinity;
      if (s === 'inf' || s === '+inf') return Infinity;
      if (s === null || s === undefined || s === '') return NaN;
      return Number(s);
    };
    return {input_i: n('input_i'), input_tp: n('input_tp'), input_lra: n('input_lra'), input_thresh: n('input_thresh'), target_offset: n('target_offset')};
  } catch { return null; }
}
async function probeVideo(ff, cwd, name, o) {
  const r = await ff.ffprobe(['-f', 'mov', '-count_frames', '-show_entries', 'stream=codec_type,codec_name,width,height,pix_fmt,r_frame_rate,nb_read_frames,color_primaries,color_transfer,color_space:format=duration', '-of', 'json', name], o);
  let j;
  try { j = JSON.parse(r.stdout); } catch { throw fail('RENDER_VERIFY_FAILED'); }
  const v = (j.streams || []).find(s => s.codec_type === 'video'), a = (j.streams || []).find(s => s.codec_type === 'audio');
  const buf = await fsp.readFile(path.join(cwd, name));
  const out = {width: v?.width, height: v?.height, codec: v?.codec_name, pixFmt: v?.pix_fmt, fps: v?.r_frame_rate, frames: Number(v?.nb_read_frames),
    colorPrimaries: v?.color_primaries, colorTransfer: v?.color_transfer, colorSpace: v?.color_space, audioCodec: a?.codec_name || null, faststart: isFaststart(buf),
    duration: Number(j.format?.duration)};
  const ok = out.width === W && out.height === H && out.codec === 'h264' && out.pixFmt === 'yuv420p' && out.fps === '30/1' && out.frames === P.TOTAL_FRAMES &&
    out.colorPrimaries === 'bt709' && out.colorTransfer === 'bt709' && out.colorSpace === 'bt709' && out.faststart && out.audioCodec === 'aac' &&
    Number.isFinite(out.duration) && Math.abs(out.duration - P.TOTAL_FRAMES / P.FPS) < 0.1;
  if (!ok) throw fail('RENDER_VERIFY_FAILED', {probe: out});
  return out;
}

/* ── 실행 단위 작업(렌더 · 글자 고치기 · 표시 확인 · 취소 · 저장) ──
 * ctx = { hash, storeId, tok(지움 세대), alive()(로그인 + 부서 권한, 동기), recheckStore()(부서 권한 재조회, 비동기 · 선택), remember(idx, result)(멱등 응답을 같은 원장 쓰기에 싣기 · 선택) }.
 * 디스크에 쓰기 직전에는 늘 같은 차례(line) 안에서 guard()를 부른다 */
const EXT = Object.freeze({mascot: 'png', store_photo: 'jpg'});
const round2 = n => Math.round(n * 100) / 100;
/* 원장 · 화면이 함께 보는 판정 요약(기록 파일과 같은 값) */
const pickDisclosure = m => ({anyAiGenerated: m.anyAiGenerated === true, realisticSynthetic: m.realisticSynthetic === true, c2paAiLabelCompliant: m.c2paAiLabelCompliant === true,
  c2paPresent: m.tiktok?.c2paPresent === true, validAiClaim: m.tiktok?.validAiClaim === true, manualToggleState: m.tiktok?.manualToggleState || 'not_needed'});
/* 완성본 세 파일과 판본 교체용 이름(.next = 새 판본 대기, .prev = 직전 판본 보관) */
const RUN_FILES = Object.freeze(['output.mp4', 'preview-strip.jpg', 'shortform-manifest.json']);
const NEXT_OF = Object.freeze({'output.mp4': 'output.next.mp4', 'preview-strip.jpg': 'preview-strip.next.jpg', 'shortform-manifest.json': 'shortform-manifest.next.json'});
async function shaOrNull(file) {
  try { return await fileSha(file); } catch (e) { if (e?.code === 'ENOENT' || e?.code === 'EISDIR') return null; throw e; }
}
/* 판본 교체 도중 멈춘 실행 폴더를 원장(run.mp4Sha256 · run.manifestSha256 · run.previewSha256)에 맞춰 되살린다.
   본 파일이 원장 해시와 다르면 .next(확정 뒤 승격 전) → .prev(교체 뒤 원장 확정 전) 순서로 해시가 맞는 쪽을 본 이름으로 옮긴다.
   세 파일이 모두 원장과 같아진 뒤에만 남은 .next · .prev를 치운다(실패해도 확정본에는 영향이 없다).
   previewSha256이 없는 옛 기록은 미리보기를 MP4가 온 쪽(.next · .prev)을 따라 옮기고, 미리보기 해시는 정리 조건에 넣지 않는다. 바뀐 것이 있으면 true */
async function recoverRunFiles(dir, run) {
  if (!dir || !run || run.status !== 'completed' || !S.SHA.test(run.mp4Sha256 || '') || !S.SHA.test(run.manifestSha256 || '')) return false;
  let changed = false;
  const fix = async (name, want) => {
    const main = path.join(dir, name);
    if (await shaOrNull(main) === want) return null;
    for (const [from, cand] of [['next', path.join(dir, NEXT_OF[name])], ['prev', main + '.prev']]) {
      if (await shaOrNull(cand) === want) { fs.renameSync(cand, main); changed = true; return from; }
    }
    return 'missing';
  };
  const mp4From = await fix('output.mp4', run.mp4Sha256);
  const manFrom = await fix('shortform-manifest.json', run.manifestSha256);
  let pvFrom = null;
  if (S.SHA.test(run.previewSha256 || '')) pvFrom = await fix('preview-strip.jpg', run.previewSha256);
  else if (mp4From === 'next' || mp4From === 'prev') {
    const pv = path.join(dir, 'preview-strip.jpg');
    const cand = mp4From === 'next' ? path.join(dir, NEXT_OF['preview-strip.jpg']) : pv + '.prev';
    try { if (fs.existsSync(cand)) { fs.renameSync(cand, pv); changed = true; } } catch { /* 미리보기는 다음 합성에서 다시 만든다 */ }
  }
  if (mp4From !== 'missing' && manFrom !== 'missing' && pvFrom !== 'missing') {
    for (const n of RUN_FILES) for (const left of [path.join(dir, NEXT_OF[n]), path.join(dir, n + '.prev')]) { try { fs.rmSync(left, {force: true}); } catch { /* Windows EBUSY는 다음에 */ } }
  }
  return changed;
}
/* 핸들 닫기: 진행 중인 닫기가 있으면 끝날 때까지 기다린 뒤에야 돌아온다(재진입 안전).
   closeAll()은 이번에 닫은 핸들별 결과를 모아 { ok, results(Map: 핸들 → 결과), lockBroken, failedHandles }로 돌려준다.
   답이 없는(undefined) 옛 잠금은 성공으로 본다. 닫는 중 던지면 그 핸들은 실패(EIO)로 적고 다음 핸들도 닫는다 */
function handleCloser(winlock) {
  const handles = [];
  let closing = null;
  const closeAll = async () => {
    while (closing) await closing;
    const results = new Map();
    if (handles.length) {
      const run = (async () => {
        while (handles.length) {
          const h = handles.pop();
          let r;
          try { r = await winlock.close(h); } catch (e) { r = {ok: false, code: e?.code || 'EIO'}; }
          results.set(h, r === undefined || r === null ? {ok: true} : (typeof r === 'object' ? r : {ok: false, code: 'EIO'}));
        }
      })();
      closing = run;
      try { await run; } finally { if (closing === run) closing = null; }
    }
    const failedHandles = [...results].filter(([, r]) => r.ok !== true).map(([h]) => h);
    return {ok: failedHandles.length === 0, results, lockBroken: [...results.values()].some(r => r.ok !== true && r.code === 'LOCK_BROKEN'), failedHandles};
  };
  return {handles, closeAll};
}
/* 저장된 표시 기록(usedAssets)을 disclosureOf가 읽는 자산 행 꼴로 되돌린다 */
const rowsFromManifest = m => (Array.isArray(m?.usedAssets) ? m.usedAssets : []).map(u => ({assetId: u.assetId, kind: u.kind, sha256: u.sha256,
  declaration: {aiGenerated: u.aiGenerated, realistic: u.realistic, assetStyle: u.assetStyle, containsHumanFace: u.containsHumanFace}}));
function createRenderOps({store, ff, winlock, dialog = null, now = Date.now, hooks = {}, onProgress = () => {}, renderMs = RENDER_MS}) {
  let busy = null; // 앱 전체 동시 합성 1건
  const controllers = new Map(); // `${hash}/${storeId}/${runId}` -> {ac, assetIds, done, committed}
  // done: renderInto의 finally가 임시 폴더 삭제와 unclaim까지 끝낸 뒤 풀린다. committed: 새 판본을 원장에 확정했으면 true
  const exportLocks = new Set(); // 실행 단위 배타 잠금(runExportLock)
  const draftLocks = new Set(); // 성능 측정 초안 저장 중인 실행(초안 저널이 살아 있다)
  const keyOf = (ctx, runId) => ctx.hash + '/' + ctx.storeId + '/' + runId;
  const guardLogin = ctx => () => { if (!ctx.alive()) throw fail('AUTH_CHANGED'); };
  /* 고객 파일을 만든 뒤 앱 안 저널에 식별값 · 잠금 상태를 적을 때: 로그인만 본다(부서 권한이 도중에 회수돼도 권한 있는 복구가 이어받을 기록은 남긴다) */
  const guardMember = ctx => () => { if (!(typeof ctx.loggedIn === 'function' ? ctx.loggedIn() : ctx.alive())) throw fail('AUTH_CHANGED'); };
  /* 지금 고객 파일에 손대도 되는지: 로그인과 부서 권한을 다시 읽는다(경로로 다시 여는 잠금 해제 앞마다 부른다) */
  const mayTouch = async ctx => ctx.alive() && (typeof ctx.recheckStore !== 'function' || await ctx.recheckStore()) && ctx.alive();
  /* 고객 폴더에 쓰기 직전: 로그인 · 지움 세대 · 실시간 부서 권한을 함께 본다. 계속해도 되면 null, 아니면 멈출 까닭 코드 */
  async function blockedReason(ctx) {
    const lost = () => (typeof ctx.loggedIn === 'function' && ctx.loggedIn() ? 'NOT_ALLOWED' : 'AUTH_CHANGED');
    const now = () => (!ctx.alive() ? lost() : store.epochCurrent(ctx.tok) ? null : 'SHORTFORM_WIPED');
    const why = now();
    if (why) return why;
    if (typeof ctx.recheckStore === 'function' && !(await ctx.recheckStore())) return ctx.alive() ? 'NOT_ALLOWED' : lost();
    return now();
  }
  const guardAll = ctx => () => { if (!ctx.alive()) throw fail('AUTH_CHANGED'); store.checkEpoch(ctx.tok); };
  const live = ctx => ctx.alive() && store.epochCurrent(ctx.tok);
  const inLine = (ctx, work) => store.line(ctx.hash, work);
  const hook = async (name, arg) => { if (typeof hooks[name] === 'function') return hooks[name](arg); return undefined; };
  const remember = (ctx, idx, result) => { if (typeof ctx.remember === 'function') ctx.remember(idx, result); };
  const lostAccess = why => why === 'AUTH_CHANGED' || why === 'NOT_ALLOWED';
  const noteCtimeMissing = (ctx, list) => inLine(ctx, async () => {
    const idx = await store.readIndex(ctx.hash, ctx.storeId);
    store.mergeNotices(idx, list.map(x => ({...x, created: true, lockMayRemain: true, lockCode: 'LOCK_CTIME_MISSING'})));
    await store.writeIndex(ctx.hash, ctx.storeId, idx, guardMember(ctx));
  });
  /* 대화상자 뒤 · 디스크 확정 전: 로그인과 부서 권한을 다시 읽는다 */
  async function recheck(ctx) {
    if (!ctx.alive()) throw fail('AUTH_CHANGED');
    if (typeof ctx.recheckStore === 'function' && !(await ctx.recheckStore())) throw fail((typeof ctx.loggedIn === 'function' ? ctx.loggedIn() : ctx.alive()) ? 'NOT_ALLOWED' : 'AUTH_CHANGED');
    if (!ctx.alive()) throw fail('AUTH_CHANGED');
  }
  const isActive = (ctx, runId) => controllers.has(keyOf(ctx, runId)) || busy === keyOf(ctx, runId);
  /* 재시작 · 조회 때 메모리에 활성 합성이 없는 'rendering' 실행을 'failed'(SHORTFORM_INTERRUPTED)로 되돌린다. 원장을 바꿨으면 true(쓰기는 부른 쪽) */
  function recoverStaleRuns(ctx, idx) {
    let changed = false;
    for (const r of idx?.runs || []) {
      if (r.status === 'rendering' && !isActive(ctx, r.runId)) { r.status = 'failed'; r.error = 'SHORTFORM_INTERRUPTED'; changed = true; }
    }
    return changed;
  }
  async function findRun(ctx, runId) {
    const idx = await store.readIndex(ctx.hash, ctx.storeId);
    const run = idx.runs.find(r => r.runId === runId);
    if (!run) throw fail('NOT_FOUND');
    return {idx, run};
  }
  /* 실행이 쓰는 자산 행(주 배경 · 스티커 · 음원). 지운 자산이 있으면 SHORTFORM_ASSET_DELETED */
  function usedAssetRows(idx, run) {
    const ids = new Set(run.plan.cuts.flatMap(c => [c.kind === 'endcard' ? null : c.primaryVisualId, c.sticker]).filter(Boolean));
    if (run.bgmAssetId) ids.add(run.bgmAssetId);
    const rows = [...ids].map(id => idx.assets.find(a => a.assetId === id));
    if (rows.some(r => !r)) throw fail('SHORTFORM_ASSET_DELETED');
    return rows;
  }
  const assetPath = async (ctx, a) => {
    const dir = await store.existingDir(store.storeSegs(ctx.hash, ctx.storeId, S.KIND_DIR[a.kind]));
    if (!dir) throw fail('SHORTFORM_ASSET_DELETED');
    return path.join(dir, a.assetId + '.' + a.ext);
  };
  const usedView = rows => rows.map(a => ({assetId: a.assetId, kind: a.kind, sha256: a.sha256, aiGenerated: a.declaration.aiGenerated,
    ...(a.kind !== 'bgm' ? {assetStyle: a.declaration.assetStyle, realistic: a.declaration.realistic, containsHumanFace: a.declaration.containsHumanFace} : {})}));
  function buildManifest({run, version, plan, rows, probe, audio, mp4Sha256, c2pa, ack}) {
    const d = disclosureOf({usedAssets: rows, aiCopyAdopted: plan.aiCopyAdopted, c2pa, ack, mp4Sha256,
      uniqueStoreAssetCount: plan.uniqueStoreAssetCount, usedStoreAssets: plan.usedStoreAssets});
    return {schema: MANIFEST_SCHEMA, runId: run.runId, version, mp4Sha256, preset: plan.preset, adapter: 'local-ffmpeg', totalCents: run.totalCents,
      video: {...probe, durationFrames: P.TOTAL_FRAMES, fps: P.FPS}, audio, cuts: plan.cuts.map(c => ({index: c.index, kind: c.kind, frames: c.frames, primaryVisualId: c.primaryVisualId, sticker: c.sticker})),
      usedAssets: usedView(rows), aiCopyAdopted: plan.aiCopyAdopted === true, brand: {source: plan.brand.source, kitId: plan.brand.kitId, kitVersion: plan.brand.kitVersion}, ...d};
  }
  /* 완료 실행의 원장 · 표시 기록 · MP4가 한 판본인지 확인한다(교체 도중 멈춘 파일은 먼저 되살린다). 같은 차례 안에서 부른다 */
  async function verifiedRun(ctx, runId) {
    const {idx, run} = await findRun(ctx, runId);
    if (run.status !== 'completed' || !S.SHA.test(run.mp4Sha256 || '')) throw fail('SHORTFORM_NOT_READY');
    const dir = await store.existingDir(store.runSegs(ctx.hash, ctx.storeId, runId));
    if (!dir) throw fail('NOT_FOUND');
    await recoverRunFiles(dir, run);
    let mb, m;
    try { mb = await fsp.readFile(path.join(dir, 'shortform-manifest.json')); m = JSON.parse(mb.toString('utf8')); } catch { throw fail('SHORTFORM_MANIFEST_STALE'); }
    if (sha256(mb) !== run.manifestSha256 || !isObj(m) || m.mp4Sha256 !== run.mp4Sha256 || m.version !== run.version) throw fail('SHORTFORM_MANIFEST_STALE');
    if (await shaOrNull(path.join(dir, 'output.mp4')) !== run.mp4Sha256) throw fail('SHORTFORM_MANIFEST_STALE');
    return {idx, run, dir, manifest: m, manifestBytes: mb};
  }
  /* 합성 자리 잡기: 같은 차례 안에서 상태를 본 직후(비동기 I/O 전에) busy · 컨트롤러를 함께 잡는다 */
  function claim(ctx, runId, assetIds) {
    if (busy) throw fail('SHORTFORM_BUSY');
    const key = keyOf(ctx, runId);
    const ac = new AbortController();
    let finish;
    const done = new Promise(r => { finish = r; });
    busy = key;
    controllers.set(key, {ac, assetIds, done, finish, committed: false});
    return ac;
  }
  /* 자리 풀기: 컨트롤러 · busy를 지운 뒤 done을 푼다(cancel은 이때까지 기다린다) */
  function unclaim(ctx, runId) {
    const key = keyOf(ctx, runId);
    const c = controllers.get(key);
    controllers.delete(key);
    if (busy === key) busy = null;
    c?.finish();
  }
  const limitsOf = (ctx, runId) => ({guard: guardAll(ctx), lockedRuns: new Set([...lockedRunsOf(ctx), runId]), lockedRunsOf: sid => lockedRunsOf(ctx, sid), liveJournal: liveJournal(ctx),
    ...(typeof ctx.canAccessStore === 'function' ? {canAccessStore: sid => ctx.canAccessStore(sid)} : {})});

  /* 합성 한 번: 임시 폴더에서 굽고, 같은 차례 안에서 결과 셋(MP4 · 미리보기 · 표시 기록)을 .next로 세운 뒤 본 이름으로 바꾸고 원장을 한 판본으로 확정한다 */
  async function renderInto(ctx, runId, plan, {revise = null, ac}) {
    const key = keyOf(ctx, runId);
    const t0 = Date.now();
    const deadline = Date.now() + renderMs; // 자산 해시 검사부터 판본 확정까지 한 시계로 잰다
    const timeLeft = () => { if (Date.now() >= deadline) throw fail('RENDER_TIMEOUT'); };
    const ctl = controllers.get(key);
    let work = null;
    try {
      const {idx, run} = await findRun(ctx, runId);
      P.assertCost(run.totalCents);
      const rows = usedAssetRows(idx, {...run, plan});
      const files = new Map();
      for (const a of rows) {
        const p = await assetPath(ctx, a);
        let got;
        try { got = await fileSha(p); } catch { throw fail('SHORTFORM_ASSET_DELETED'); }
        if (got !== a.sha256) throw fail('SHORTFORM_ASSET_CHANGED');
        files.set(a.assetId, {path: p, sha256: a.sha256, ext: a.ext, kind: a.kind});
        timeLeft();
      }
      if (ac.signal.aborted) throw fail(ac.signal.reason?.code || 'SHORTFORM_CANCELLED');
      guardAll(ctx)();
      work = await store.ensureDir([...store.runSegs(ctx.hash, ctx.storeId, runId), 'work-' + S.newId()]);
      onProgress({storeId: ctx.storeId, runId, status: 'rendering', step: 'start'});
      await hook('beforeCompose', {ctx, runId});
      const result = await composeVideo(ff, {workDir: work, plan, assetFile: id => files.get(id), bgm: run.bgmAssetId ? files.get(run.bgmAssetId) : null,
        signal: ac.signal, deadline, scope: key, costCheck: () => P.assertCost(run.totalCents),
        onStep: s => onProgress({storeId: ctx.storeId, runId, status: 'rendering', step: s.step, index: s.index ?? null})});
      timeLeft();
      const mp4 = await fsp.readFile(path.join(work, 'output.mp4'));
      const mp4Sha256 = sha256(mp4);
      const previewSha256 = await fileSha(path.join(work, 'preview-strip.jpg'));
      timeLeft();
      const c2pa = inspectC2pa(mp4);
      const renderSeconds = (Date.now() - t0) / 1000;
      if (ac.signal.aborted) throw fail(ac.signal.reason?.code || 'SHORTFORM_CANCELLED');
      return await inLine(ctx, async () => {
        guardAll(ctx)();
        if (ac.signal.aborted) throw fail(ac.signal.reason?.code || 'SHORTFORM_CANCELLED');
        timeLeft();
        const cur = await store.readIndex(ctx.hash, ctx.storeId);
        const row = cur.runs.find(r => r.runId === runId);
        if (!row || row.status === 'cancelled') throw fail('SHORTFORM_CANCELLED');
        if (revise && row.version !== revise.baseVersion) throw fail('STALE_VERSION');
        // 실제로 음원을 쓰지 않은(무음) 합성은 고른 음원을 사용 자산과 AI 판정에서 뺀다
        const usedNow = usedAssetRows(cur, {...row, plan}).filter(a => !(result.audioMode === 'silent' && a.kind === 'bgm'));
        const version = (row.version || 0) + 1;
        const manifest = buildManifest({run: row, version, plan, rows: usedNow, probe: result.probe, audio: result.loudness, mp4Sha256, c2pa, ack: null});
        const manifestText = JSON.stringify(manifest, null, 2);
        await fsp.writeFile(path.join(work, 'shortform-manifest.json'), manifestText, 'utf8');
        const dir = await store.ensureDir(store.runSegs(ctx.hash, ctx.storeId, runId));
        if (revise) await recoverRunFiles(dir, row);
        // 새 판본을 .next로 먼저 세운다
        for (const n of RUN_FILES) { guardAll(ctx)(); fs.renameSync(path.join(work, n), path.join(dir, NEXT_OF[n])); }
        const moved = [], placed = [];
        const result2 = {ok: true, runId, version, manifest};
        try {
          for (const n of RUN_FILES) {
            guardAll(ctx)();
            if (fs.existsSync(path.join(dir, n))) { fs.renameSync(path.join(dir, n), path.join(dir, n + '.prev')); moved.push(n); }
            fs.renameSync(path.join(dir, NEXT_OF[n]), path.join(dir, n));
            placed.push(n);
          }
          // 확정 직전 마지막 확인: 취소 · 시간 초과면 이전 판본으로 되돌린다
          if (ac.signal.aborted) throw fail(ac.signal.reason?.code || 'SHORTFORM_CANCELLED');
          timeLeft();
          Object.assign(row, {status: 'completed', version, plan, storyboardKey: plan.storyboardKey, mp4Sha256, manifestSha256: sha256(manifestText), previewSha256,
            completedAt: now(), verifiedAt: now(), audioMode: result.audioMode, aiCopyAdopted: plan.aiCopyAdopted === true, ack: null, error: null, disclosure: pickDisclosure(manifest),
            renderSeconds: round2((row.renderSeconds || 0) + renderSeconds)});
          if (revise) {
            row.editCount = (row.editCount || 0) + 1;
            row.zeroEdit = false;
            row.humanEditSec = round2((row.humanEditSec || 0) + revise.activeEditSeconds + renderSeconds);
          }
          remember(ctx, cur, result2);
          await store.writeIndex(ctx.hash, ctx.storeId, cur, guardAll(ctx));
          if (ctl) ctl.committed = true;
        } catch (e) {
          // 원장 확정 전 실패: 이전 완성본을 되돌리고 새 판본 대기 파일을 치운다
          for (const n of RUN_FILES) {
            try {
              if (moved.includes(n)) fs.renameSync(path.join(dir, n + '.prev'), path.join(dir, n));
              else if (placed.includes(n)) fs.rmSync(path.join(dir, n), {force: true});
            } catch { /* 다음 조회의 recoverRunFiles가 원장 해시로 맞춘다 */ }
            try { fs.rmSync(path.join(dir, NEXT_OF[n]), {force: true}); } catch { /* 무시 */ }
          }
          throw e;
        }
        // 확정 뒤 .prev 정리 실패(Windows EBUSY 등)는 확정된 판본을 실패로 뒤집지 않는다
        for (const n of moved) { try { fs.rmSync(path.join(dir, n + '.prev'), {force: true}); } catch { /* 무시 */ } }
        onProgress({storeId: ctx.storeId, runId, status: 'completed', step: 'done'});
        return result2;
      });
    } finally {
      if (work) await fsp.rm(work, {recursive: true, force: true, maxRetries: 3, retryDelay: 50}).catch(() => {});
      unclaim(ctx, runId);
    }
  }
  /* 실패 · 취소를 원장에 남긴다(지움 세대가 바뀌었으면 쓰지 않는다) */
  async function markFailed(ctx, runId, code) {
    if (!live(ctx)) return;
    await inLine(ctx, async () => {
      if (!live(ctx)) return;
      const idx = await store.readIndex(ctx.hash, ctx.storeId).catch(() => null);
      const row = idx?.runs.find(r => r.runId === runId);
      if (!row || row.status !== 'rendering') return;
      row.status = code === 'SHORTFORM_CANCELLED' || code === 'SHORTFORM_ASSET_DELETED' ? 'cancelled' : 'failed';
      row.error = code;
      remember(ctx, idx, {ok: false, code});
      await store.writeIndex(ctx.hash, ctx.storeId, idx, guardAll(ctx)).catch(() => {});
    });
  }

  async function render(ctx, {runId}) {
    if (busy) throw fail('SHORTFORM_BUSY');
    let plan, ac;
    await inLine(ctx, async () => {
      guardAll(ctx)();
      const lim = await store.enforceLimits(ctx.hash, ctx.storeId, limitsOf(ctx, runId));
      if (lim.full) throw fail('SHORTFORM_STORAGE_FULL');
      const {idx, run} = await findRun(ctx, runId);
      recoverStaleRuns(ctx, idx);
      if (!['planned', 'failed'].includes(run.status)) throw fail('SHORTFORM_NOT_READY');
      P.assertCost(run.totalCents);
      const rows = usedAssetRows(idx, run);
      P.validateStoryboard(run.plan);
      P.assertNotDuplicate(run.plan.storyboardKey, idx.runs, runId);
      ac = claim(ctx, runId, rows.map(r => r.assetId));
      run.status = 'rendering';
      run.error = null;
      plan = run.plan;
      try { await store.writeIndex(ctx.hash, ctx.storeId, idx, guardAll(ctx)); } catch (e) { unclaim(ctx, runId); throw e; }
    });
    try { return await renderInto(ctx, runId, plan, {ac}); } catch (e) {
      const code = e?.code || 'RENDER_FAILED';
      await markFailed(ctx, runId, code);
      throw e;
    }
  }
  async function reviseText(ctx, {runId, baseVersion, edits, activeEditSeconds = 0}) {
    if (busy) throw fail('SHORTFORM_BUSY');
    let next, ac;
    await inLine(ctx, async () => {
      guardAll(ctx)();
      const lim = await store.enforceLimits(ctx.hash, ctx.storeId, limitsOf(ctx, runId));
      if (lim.full) throw fail('SHORTFORM_STORAGE_FULL');
      const {idx, run} = await findRun(ctx, runId);
      if (run.status !== 'completed') throw fail('SHORTFORM_NOT_READY');
      if (run.version !== baseVersion) throw fail('STALE_VERSION');
      usedAssetRows(idx, run);
      P.assertCost(run.totalCents);
      next = P.reviseCaptions(run.plan, edits);
      P.assertNotDuplicate(next.storyboardKey, idx.runs, runId);
      ac = claim(ctx, runId, usedAssetRows(idx, {...run, plan: next}).map(r => r.assetId));
    });
    const active = Number.isFinite(activeEditSeconds) ? Math.max(0, Math.min(3600, activeEditSeconds)) : 0;
    return renderInto(ctx, runId, next, {revise: {baseVersion, activeEditSeconds: active}, ac});
  }
  /* 플랫폼 AI 표시 확인: 지금 MP4 해시에만 묶는다. MP4 바이트는 그대로 두고 run.version과 manifest.version을 함께 올린다.
     판정은 렌더 때 해시 대조로 고정된 표시 기록(usedAssets · youtube · aiCopyAdopted)으로 다시 계산하므로, 그 뒤 자산을 지워도 확인할 수 있다.
     새 기록은 shortform-manifest.next.json으로 먼저 쓰고 원장 확정 뒤 본 이름으로 올린다(중간에 멈추면 recoverRunFiles가 원장 해시로 맞춘다) */
  async function confirmPlatformAiDisclosure(ctx, {runId, version, mp4Sha256}) {
    return inLine(ctx, async () => {
      guardAll(ctx)();
      const {run} = await findRun(ctx, runId);
      if (run.status !== 'completed') throw fail('SHORTFORM_NOT_READY');
      // 같은 MP4로 이미 확인했으면(응답을 못 받고 다시 누른 경우 포함) 판본을 올리지 않는다
      const ackedNow = run.mp4Sha256 === mp4Sha256 && run.ack?.sha256 === mp4Sha256;
      if (run.version !== version && !ackedNow) throw fail('STALE_VERSION');
      if (run.mp4Sha256 !== mp4Sha256) throw fail('SHORTFORM_MANIFEST_STALE');
      const {idx, run: row, manifest: old} = await verifiedRun(ctx, runId);
      if (row.mp4Sha256 !== mp4Sha256) throw fail('SHORTFORM_MANIFEST_STALE');
      if (old.tiktok?.manualToggleState === 'confirmed' && old.tiktok?.acknowledgedSha256 === mp4Sha256) return {ok: true, runId, version: row.version, unchanged: true, manifest: old};
      if (row.version !== version) throw fail(ackedNow ? 'SHORTFORM_MANIFEST_STALE' : 'STALE_VERSION');
      if (!old.tiktok?.manualAiToggleRequired) return {ok: true, runId, version, unchanged: true, manifest: old};
      await hook('beforeConfirmWrite', {ctx, runId});
      guardAll(ctx)();
      const at = now();
      const d = disclosureOf({usedAssets: rowsFromManifest(old), aiCopyAdopted: old.aiCopyAdopted === true,
        c2pa: {c2paPresent: old.tiktok.c2paPresent === true, validAiClaim: old.tiktok.validAiClaim === true},
        ack: {sha256: mp4Sha256, at}, mp4Sha256, uniqueStoreAssetCount: old.youtube?.uniqueStoreAssetCount ?? 0, usedStoreAssets: old.youtube?.usedStoreAssets ?? null});
      const next = {...old, ...d, version: version + 1};
      const text = JSON.stringify(next, null, 2);
      const segs = store.runSegs(ctx.hash, ctx.storeId, runId);
      await store.writeAtomic(segs, NEXT_OF['shortform-manifest.json'], text, guardAll(ctx));
      Object.assign(row, {version: version + 1, manifestSha256: sha256(text), ack: {sha256: mp4Sha256, at}, disclosure: pickDisclosure(next)});
      const result = {ok: true, runId, version: version + 1, manifest: next};
      remember(ctx, idx, result);
      try { await store.writeIndex(ctx.hash, ctx.storeId, idx, guardAll(ctx)); } catch (e) {
        await store.removeFile(segs, NEXT_OF['shortform-manifest.json']).catch(() => {});
        throw e;
      }
      const dir = await store.existingDir(segs);
      try { if (dir) fs.renameSync(path.join(dir, NEXT_OF['shortform-manifest.json']), path.join(dir, 'shortform-manifest.json')); } catch { /* 다음 조회에서 recoverRunFiles가 올린다 */ }
      return result;
    });
  }
  /* 취소: 진행 중인 합성(처음 합성이든 글자 고치기든)을 멈춘다. 상태는 planned · rendering일 때만 cancelled로 바꾸고, 글자 고치기 중이던 완료 실행은 기존 완성본을 지킨다 */
  async function cancel(ctx, {runId}) {
    const c = controllers.get(keyOf(ctx, runId));
    if (c) {
      c.ac.abort(fail('SHORTFORM_CANCELLED'));
      // FFmpeg 트리 종료 · 임시 폴더 삭제 · busy 해제까지 끝난 뒤에야 답한다
      await c.done;
      // 중단 신호보다 먼저 새 판본이 원장에 확정됐으면 취소된 것이 아니다
      if (c.committed === true) throw fail('SHORTFORM_NOT_CANCELLABLE');
    }
    return inLine(ctx, async () => {
      guardAll(ctx)();
      const {idx, run} = await findRun(ctx, runId);
      if (!['planned', 'rendering'].includes(run.status)) {
        if (c) return {ok: true, runId, status: run.status, cancelled: true};
        throw fail('SHORTFORM_NOT_CANCELLABLE');
      }
      await hook('beforeCancelWrite', {ctx, runId});
      run.status = 'cancelled';
      run.error = 'SHORTFORM_CANCELLED';
      const result = {ok: true, runId, status: 'cancelled', cancelled: true};
      remember(ctx, idx, result);
      await store.writeIndex(ctx.hash, ctx.storeId, idx, guardAll(ctx));
      return result;
    });
  }
  /* 자산 하나를 지우기 전에 그 자산을 쓰는 진행 중 합성만 끝낸다 */
  async function cancelByAsset(ctx, assetId) {
    const hits = [...controllers.entries()].filter(([k, c]) => k.startsWith(ctx.hash + '/' + ctx.storeId + '/') && c.assetIds.includes(assetId));
    for (const [, c] of hits) c.ac.abort(fail('SHORTFORM_ASSET_DELETED'));
    // 그 자산을 쓰는 실행의 FFmpeg만 끝낸다(같은 가게의 다른 반입 · 합성은 건드리지 않는다)
    await Promise.all(hits.map(([k]) => ff.killScope(k)));
    return hits.map(([k]) => k.split('/')[2]);
  }
  /* 통째 삭제 범위의 합성을 끝내고 FFmpeg 트리가 끝날 때까지 기다린다 */
  async function killScope(hash, storeId = null) {
    for (const [k, c] of controllers) if (k.startsWith(hash + '/') && (!storeId || k.startsWith(hash + '/' + storeId + '/'))) c.ac.abort(fail('SHORTFORM_WIPED'));
    await ff.killScope(storeId ? hash + '/' + storeId : hash);
    for (;;) {
      const left = [...controllers.keys()].filter(k => k.startsWith(hash + '/') && (!storeId || k.startsWith(hash + '/' + storeId + '/')));
      if (!left.length) return;
      await new Promise(r => setTimeout(r, 20));
    }
  }
  /* storeId를 주면 같은 회원의 그 가게(다른 가게 정리용), 없으면 ctx의 가게 */
  function lockedRunsOf(ctx, storeId = ctx.storeId) {
    const out = new Set();
    // 저장 중인 실행과, 합성 · 글자 고치기 중인 실행(컨트롤러가 살아 있는 실행)은 정리 대상에서 뺀다
    for (const k of [...exportLocks, ...draftLocks, ...controllers.keys()]) { const [h, s, r] = k.split('/'); if (h === ctx.hash && s === storeId) out.add(r); }
    return out;
  }
  /* 지금 부팅에서 잠금을 쥔 실행의 staging 저널(초안 저널은 초안 저장 중)은 살아 있는 내보내기다.
     세 번째 인자로 같은 회원의 다른 가게를 물을 수 있다(용량 정리가 다른 가게의 진행 중 저장 저널을 건드리지 않게) */
  const liveJournal = ctx => (runId, j, storeId = ctx.storeId) => j?.bootId === store.bootId &&
    (j?.phase === 'draft' ? draftLocks : exportLocks).has(ctx.hash + '/' + storeId + '/' + runId);

  /* 잠금이 만든 파일의 실제 경로(finalPath, macOS F_GETPATH)가 예상 경로와 다르면 { path, inside }, 같거나 모르면 null.
     HFS+ 외장 볼륨은 F_GETPATH가 한글 이름을 NFD로 돌려주므로 두 경로를 NFC로 맞춰 비교한다(같은 이름을 이동으로 오판하지 않는다).
     inside: 실제 부모 폴더도 내보내기 허용 폴더인지. 허용 폴더 밖이면 그 경로를 안내하지 않는다 */
  function createdElsewhere(created, expected) {
    const actual = created?.finalPath;
    if (typeof actual !== 'string' || !path.isAbsolute(actual) || path.resolve(actual).normalize('NFC') === path.resolve(expected).normalize('NFC')) return null;
    let inside = false;
    try { inside = store.checkExportDir(path.dirname(actual)) === true; } catch { inside = false; }
    return {path: actual, inside};
  }

  /* 지우기가 끼어든 저장이 고객 폴더에 남긴 파일. 지우는 동안에는 저널을 쓸 수 없으므로(쓰기 확인) 식별값을 메모리에 들고 있다가 지우기에 넘긴다 */
  const exporting = new Set(); // 진행 중인 저장 {hash, storeId, list()}
  const cutExports = []; // 지우기가 끼어들어 끝난 저장 {hash, storeId, list}
  /* 지우기가 이 저장에 끼어들었는가. 공용 삭제는 숏폼의 지움 세대보다 잠금을 먼저 건다 */
  const wipedNow = ctx => !store.epochCurrent(ctx.tok) || refusal(scopeTarget(guardContext())) === 'DATA_DELETING';
  const beginExport = (ctx, list) => {
    const row = {hash: ctx.hash, storeId: ctx.storeId, list, given: new Set()}; // given: 앞선 지우기가 이미 알린 자리
    exporting.add(row);
    return {cut: () => { if (!exporting.delete(row)) return; const left = list().filter(c => !row.given.has(c.path)); if (left.length) cutExports.push({...row, list: left}); }, end: () => exporting.delete(row)};
  };
  /* 그 범위에서 남긴 파일 후보. 끝난 것은 한 번 내주면 놓고(keep이면 들고 있고), 아직 도는 것은 지금까지 만든 것만 낸다 */
  function takeExports(hash, storeId = null, {keep = false} = {}) {
    const mine = row => row.hash === hash && (!storeId || row.storeId === storeId);
    const out = [];
    // 지우기가 지금 권한을 가진 가게의 후보만 돌려줄 수 있게 가게 번호를 붙인다
    for (let i = cutExports.length - 1; i >= 0; i--) if (mine(cutExports[i])) { const row = keep ? cutExports[i] : cutExports.splice(i, 1)[0]; out.push(...row.list.map(c => ({...c, storeId: row.storeId}))); }
    for (const row of exporting) if (mine(row)) for (const c of row.list()) { if (row.given.has(c.path)) continue; out.push({...c, storeId: row.storeId}); if (!keep && c.created === true) row.given.add(c.path); }
    return out.filter(c => c.created === true);
  }

  /* ── 영상 저장(①→②→③→④→⑤) ── */
  async function exportVideo(ctx, {runId, version}) {
    // ① 권한 · 판본 · 표시 기록 해시 · 플랫폼 선검사(교체 도중 멈춘 판본 파일은 먼저 되살린다)
    if (!winlock?.supported) return {ok: false, code: 'EXPORT_LOCK_UNSUPPORTED'};
    store.checkEpoch(ctx.tok);
    // ② 실행 단위 배타 잠금은 첫 await(선검사 해싱) 전에 잡는다. 그래야 해싱 동안 정리(enforceLimits)가 이 실행을 지우지 않는다
    const lockKey = keyOf(ctx, runId);
    if (exportLocks.has(lockKey)) return {ok: false, code: 'SHORTFORM_EXPORT_BUSY'};
    exportLocks.add(lockKey);
    try {
      const initialManifestSha256 = await inLine(ctx, async () => {
        guardAll(ctx)();
        const {run} = await findRun(ctx, runId);
        if (run.status !== 'completed' || !S.SHA.test(run.mp4Sha256 || '')) throw fail('SHORTFORM_NOT_READY');
        if (run.version !== version) throw fail('STALE_VERSION');
        const v = await verifiedRun(ctx, runId);
        return sha256(v.manifestBytes);
      });
      // ③ 같은 runId의 기존 저널 선복구와 고아 스테이지 회수(활성 디스크 변이로 등록)
      let release = store.beginMutation(ctx.hash, ctx.storeId, 'export-recover');
      let pre = null;
      try {
        pre = await inLine(ctx, async () => {
          guardAll(ctx)();
          await hook('beforeRecover', {ctx, runId});
          // 선복구는 고객 파일의 잠금을 풀 수 있다: 지금 부서 권한을 다시 읽고(회수됐으면 아무것도 하지 않고 멈춘다), 파일마다 풀기 직전에도 다시 본다
          await recheck(ctx);
          const r = await store.recoverJournalLocked(ctx.hash, ctx.storeId, runId, {guard: guardAll(ctx), authorize: () => recheck(ctx)});
          // 앞선 시도의 불변 플래그를 아직 풀지 못했으면(볼륨 분리 · 권한) 그 기록을 원장 pendingUnlocks로 옮기고 저널을 치운다.
          // 새 저장은 막지 않는다(같은 폴더 같은 이름이면 EXPORT_TARGET_EXISTS). 남은 잠금은 방 열기 · 통째 삭제가 이어서 푼다
          if (r?.state === 'unlock_pending') {
            try { await store.deferPendingUnlockJournal(ctx.hash, ctx.storeId, runId, {guard: guardAll(ctx)}); } catch (e) {
              if (['SHORTFORM_WIPED', 'AUTH_CHANGED'].includes(e?.code)) throw e;
              return {state: 'unlock_pending', deferFailed: true};
            }
          }
          await store.reclaimOrphanStages(ctx.hash, ctx.storeId, runId, guardAll(ctx));
          return r;
        });
      } catch (e) {
        if (e?.code === 'EXPORT_COMMITTED_METRICS_PENDING') return {ok: false, code: 'EXPORT_COMMITTED_METRICS_PENDING', filesSaved: true};
        throw e;
      } finally { release(); }
      // 미확정 잠금 기록을 원장으로 옮기지도 못했으면(원장 쓰기 실패) 그 저널을 새 저널로 덮지 않는다.
      // 잠깐의 저장 오류이므로 STORAGE로 답해 멱등 기억에 남기지 않는다(같은 requestId로 다시 하면 새로 해 본다)
      if (pre?.deferFailed) return {ok: false, code: 'STORAGE', reason: 'UNLOCK_PENDING'};
      // ③ 사이에 통째 삭제가 시작됐으면 대화상자를 열지 않는다
      if (!store.epochCurrent(ctx.tok)) throw fail('SHORTFORM_WIPED');
      // ④ 저장 대화상자(대기 중에는 변이 등록을 풀어 통째 삭제가 막히지 않는다)
      const defaultName = 'synk-shortform-' + runId.slice(0, 8) + '-v' + version + '.mp4';
      const chosen = dialog ? await dialog.save({defaultName, kind: 'video'}) : null;
      if (!store.epochCurrent(ctx.tok)) throw fail('SHORTFORM_WIPED');
      if (!chosen) return {ok: false, code: 'SHORTFORM_EXPORT_CANCELLED'};
      await recheck(ctx);
      release = store.beginMutation(ctx.hash, ctx.storeId, 'export-write');
      try {
        if (!store.epochCurrent(ctx.tok)) throw fail('SHORTFORM_WIPED');
        return await exportWrite(ctx, {runId, version, chosen, initialManifestSha256});
      } finally { release(); }
    } finally { exportLocks.delete(lockKey); }
  }
  async function exportWrite(ctx, {runId, version, chosen, initialManifestSha256}) {
    if (typeof chosen !== 'string' || !path.isAbsolute(chosen)) throw fail('VALUE');
    const ext = path.extname(chosen);
    const base = path.basename(chosen, ext.toLowerCase() === '.mp4' ? ext : '');
    const leafMp4 = base + '.mp4', leafManifest = base + '.shortform-manifest.json';
    if (!validLeaf(leafMp4) || !validLeaf(leafManifest)) throw fail('FORBIDDEN_EXPORT_DESTINATION');
    const {handles, closeAll: closeHandles} = handleCloser(winlock);
    // 닫힌 뒤에도 남는 잠금(macOS UF_IMMUTABLE)이면 파일별 잠금 상태를 저널에 적는다(Windows 핸들 잠금은 닫히면 끝난다)
    const persistentLock = typeof winlock.clearImmutableByIdentity === 'function';
    const closedOk = new Set();
    const closeAll = async () => {
      const closed = await closeHandles();
      for (const [h, r] of closed.results) if (r.ok === true) closedOk.add(h);
      return closed;
    };
    const parent = await winlock.openParent(path.dirname(chosen));
    if (!parent.ok) {
      // 환경 · 도우미 미지원(EXPORT_LOCK_UNSUPPORTED)과 고른 폴더의 볼륨 미지원(EXPORT_VOLUME_UNSUPPORTED)은 그대로 알린다
      if (parent.code === 'EXPORT_LOCK_UNSUPPORTED' || parent.code === 'EXPORT_VOLUME_UNSUPPORTED') return {ok: false, code: parent.code};
      return {ok: false, code: parent.code === 'ELOOP' ? 'FORBIDDEN_EXPORT_DESTINATION' : 'EXPORT_IO_ERROR'};
    }
    handles.push(parent.handle);
    // 잠금이 남은 파일(lockMayRemain): 자동으로 풀 수 없어 넘어간 파일의 잠금 칸과, 아직 못 푼 까닭
    const skippedKeys = new Set(), lockLeftCode = new Map();
    const finalDir = parent.finalPath;
    let h1 = null, h2 = null;
    // 만든 파일의 실제 경로가 예상과 다르면(부모 폴더 이름이 바뀜) 실제 경로로 바꿔 적는다(보존 안내 · 잠금 해제가 실제 파일을 가리키게)
    let mp4Path = path.join(finalDir, leafMp4), manifestPath = path.join(finalDir, leafManifest);
    // 잠금 해제 때 ENOENT를 「같은 볼륨에서 지워짐」으로 확정하려면 부모 폴더의 볼륨 번호가 필요하다(다른 외장 드라이브와 구별)
    const parentDevOf = st => (parent.dev !== undefined && parent.dev !== null && String(parent.dev) !== '' ? String(parent.dev) : String(st.dev));
    // 부모 폴더 번호(ino)도 남겨, 같은 볼륨에서 폴더 이름을 바꾸고 같은 이름의 빈 폴더를 새로 만든 경우도 「원래 폴더가 아님」으로 가린다
    const parentIdOf = st => ({parentDev: parentDevOf(st), ...(parent.ino !== undefined && parent.ino !== null && String(parent.ino) !== '' ? {parentIno: String(parent.ino)} : {})});
    let stageSegs = null, journal = null, keepJournal = false;
    const runSegs = store.runSegs(ctx.hash, ctx.storeId, runId);
    const dropInternal = async () => {
      await inLine(ctx, async () => {
        if (stageSegs) await store.removeTree(stageSegs).catch(() => {});
        if (journal) await store.removeFile(runSegs, 'export-journal.json').catch(() => {});
      });
    };
    // staging · closing · committed 저널 쓰기는 로그인과 지움 세대를 함께 본다(committed 기록 직전에 세대가 바뀌면 거절)
    const writeJournal = () => inLine(ctx, async () => { const why = await blockedReason(ctx); if (why) throw fail(why); return store.writeAtomic(runSegs, 'export-journal.json', JSON.stringify(journal), guardAll(ctx)); });
    // 고객 파일을 이미 만든 뒤의 식별값(mp4Created · mp4Stat / manifestCreated · manifestStat) · 잠금 상태 기록은 로그인만 본다.
    // 지움 세대가 올라가도 (dev, ino)를 남겨야 통째 삭제가 그 파일을 confirmed_incomplete_artifact로 넘겨받는다
    const writeCreatedJournal = () => inLine(ctx, () => store.writeAtomic(runSegs, 'export-journal.json', JSON.stringify(journal), guardMember(ctx)));
    /* 정상 닫힌 핸들의 파일은 잠금이 풀렸다 */
    const settleLocks = () => {
      if (!persistentLock || !journal) return;
      if (h1 && closedOk.has(h1)) journal.mp4Locked = false;
      if (h2 && closedOk.has(h2)) journal.manifestLocked = false;
    };
    /* 닫기로 풀었는지 모르는 파일은 (dev, ino, ctimeSec, ctimeNsec) 4항목이 같을 때만 새 요청으로 풀어 보고, 확정된 것만 false로 바꾼다.
       경로로 다시 여는 해제는 파일마다 풀기 직전에 로그인 · 부서 권한을 다시 읽어 살아 있을 때만 한다(다른 계정으로 바뀌었거나 권한이
       회수됐으면 고객 파일에 손대지 않고 저널을 남겨, 권한이 있는 복구가 이어받게 한다).
       ctime이 없어 건드리지 않은 파일(skippedKeys)은 풀린 것이 아니므로 *Locked: true를 그대로 둔다(저널이 남으면 다음 복구가 안내한다) */
    const unlockLeft = async () => {
      if (!persistentLock || !journal) return;
      const unlock = (p, st) => winlock.clearImmutableByIdentity(p, st);
      for (const [key, file, stat] of [['mp4Locked', journal.mp4Path, journal.mp4Stat], ['manifestLocked', journal.manifestPath, journal.manifestStat]]) {
        if (journal[key] !== true || skippedKeys.has(key)) continue;
        if (!stat) { journal[key] = false; continue; } // 식별값을 얻기 전이면 아직 쓰지도(잠그지도) 않았다
        if (!(await mayTouch(ctx))) { lockLeftCode.set(key, 'AUTH_CHANGED'); continue; }
        const r = await S.tryUnlockFile(unlock, file, stat);
        if (r.skippedMissingCtime) { skippedKeys.add(key); lockLeftCode.set(key, 'LOCK_CTIME_MISSING'); }
        else if (r.resolved) { journal[key] = false; lockLeftCode.delete(key); }
        else lockLeftCode.set(key, r.code || 'EIO');
      }
    };
    /* 아직 풀어 볼 잠금이 남았는지(ctime이 없어 자동으로 풀 수 없는 파일은 빼고 본다) */
    const locksLeft = () => persistentLock && !!journal && ['mp4Locked', 'manifestLocked'].some(k => journal[k] === true && !skippedKeys.has(k));
    /* 1번째 파일을 만든 뒤의 모든 실패: 통째 삭제가 끼어들었으면 무엇보다 먼저 저널을 남기기로 정한다 */
    const incomplete = async why => {
      // 지금 권한 · 로그인을 잃었으면 고객 경로를 싣지 않는다
      const lost = lostAccess(why) ? why : await blockedReason(ctx);
      if (lostAccess(lost)) { keepJournal = true; await closeAll(); settleLocks(); if (journal) await writeCreatedJournal().catch(() => {}); if (wipedNow(ctx)) held.cut(); return {ok: false, code: lost}; }
      if (wipedNow(ctx)) keepJournal = true;
      await closeAll();
      settleLocks();
      await unlockLeft();
      // 잠금을 풀었다고 확정하지 못한 파일이 있거나, 핸들을 닫는 동안 통째 삭제가 시작됐으면 저널을 지우지 않는다
      if (locksLeft() || wipedNow(ctx)) keepJournal = true;
      if (!keepJournal && skippedKeys.size) {
        const left = ['mp4', 'manifest'].filter(k => skippedKeys.has(k + 'Locked')).map(k => ({path: journal[k + 'Path'], stat: journal[k + 'Stat']}));
        try { await noteCtimeMissing(ctx, left); } catch { keepJournal = true; }
      }
      if (keepJournal && wipedNow(ctx)) held.cut();
      if (!keepJournal) await dropInternal();
      // 남기는 저널에는 지금 잠금 상태를 적는다(이미 풀린 파일은 *Locked: false: 다음 복구가 볼륨 분리로 오인해 보류하지 않게)
      else if (persistentLock && journal) await writeCreatedJournal().catch(() => {});
      { const blk = await blockedReason(ctx); if (lostAccess(blk)) return {ok: false, code: blk}; }
      // 이번 시도가 실제로 만든 파일만 안내한다(같은 이름의 남의 파일은 건드리지도 안내하지도 않는다)
      let preserved = await store.classifyCandidates(store.journalCandidates(journal).filter(c => c.created));
      const stuck = [['mp4Locked', journal.mp4Path], ['manifestLocked', journal.manifestPath]].filter(([k]) => lockLeftCode.has(k)).map(([k, p]) => ({path: p, code: lockLeftCode.get(k)}));
      if (stuck.length) preserved = store.markLockMayRemain(preserved, stuck);
      { const blk2 = await blockedReason(ctx); if (lostAccess(blk2)) return {ok: false, code: blk2}; }
      return {ok: false, code: 'EXPORT_INCOMPLETE', reason: why, preserved, retryNames: {video: leafMp4.replace(/\.mp4$/, '-다시저장.mp4')}};
    };
    const stillLive = () => blockedReason(ctx);
    const held = beginExport(ctx, () => (journal?.phase === 'committed' ? [] : store.journalCandidates(journal)));
    try {
      if (parent.reparse || !store.checkExportDir(finalDir)) { await closeAll(); return {ok: false, code: 'FORBIDDEN_EXPORT_DESTINATION'}; }
      for (const p of [mp4Path, manifestPath]) {
        try { await fsp.lstat(p); await closeAll(); return {ok: false, code: 'EXPORT_TARGET_EXISTS'}; } catch (e) { if (e?.code !== 'ENOENT') { await closeAll(); return {ok: false, code: 'EXPORT_IO_ERROR'}; } }
      }
      // 스테이지 직전 재검증(판본 · 처음 표시 기록 해시 · 원본 쌍)과 불변 사본 고정
      const attemptId = S.newId();
      let staged;
      try {
        staged = await inLine(ctx, async () => {
          guardAll(ctx)();
          const {run} = await findRun(ctx, runId);
          if (run.version !== version) throw fail('STALE_VERSION');
          if (run.status !== 'completed') throw fail('SHORTFORM_NOT_READY');
          const dir = await store.existingDir(runSegs);
          if (!dir) throw fail('NOT_FOUND');
          await recoverRunFiles(dir, run);
          const mb = await fsp.readFile(path.join(dir, 'shortform-manifest.json'));
          let m;
          try { m = JSON.parse(mb.toString('utf8')); } catch { throw fail('SHORTFORM_MANIFEST_STALE'); }
          if (sha256(mb) !== initialManifestSha256 || m.version !== version) throw fail(m.version !== version ? 'STALE_VERSION' : 'SHORTFORM_MANIFEST_STALE');
          const vb = await fsp.readFile(path.join(dir, 'output.mp4'));
          if (m.mp4Sha256 !== sha256(vb) || run.mp4Sha256 !== m.mp4Sha256) throw fail('SHORTFORM_MANIFEST_STALE');
          stageSegs = [...runSegs, 'export-stage', attemptId];
          const sdir = await store.ensureDir(stageSegs);
          await fsp.writeFile(path.join(sdir, 'output.mp4'), vb);
          await fsp.writeFile(path.join(sdir, 'shortform-manifest.json'), mb);
          return {dir: sdir, mp4Sha256: sha256(vb), manifestSha256: sha256(mb), manifest: m};
        });
      } catch (e) { await closeAll(); await dropInternal(); throw e; }
      await hook('afterStage', {ctx, runId, attemptId});
      // ⑤ staging 저널을 먼저 기록한다
      journal = {phase: 'staging', bootId: store.bootId, attemptId, version, mp4Path, manifestPath, mp4Created: false, mp4Stat: null, manifestCreated: false, manifestStat: null,
        mp4Sha256: staged.mp4Sha256, manifestSha256: staged.manifestSha256, committedAt: null, mp4Locked: false, manifestLocked: false};
      try { await writeJournal(); }
      catch (e) { await closeAll(); await dropInternal(); if (['SHORTFORM_WIPED', 'AUTH_CHANGED'].includes(e?.code)) throw e; return {ok: false, code: lostAccess(e?.code) ? e.code : 'EXPORT_IO_ERROR'}; }
      // 스테이지 · 저널을 쓰는 동안 로그아웃 · 부서 권한 회수 · 통째 삭제가 있었으면 고객 폴더에 0바이트도 만들지 않는다
      { const why = await stillLive(); if (why) { await closeAll(); await dropInternal(); return {ok: false, code: why}; } }
      // 1번째 파일
      const c1 = await winlock.createRelative(parent.handle, leafMp4);
      if (!c1.ok) { await closeAll(); await dropInternal(); return {ok: false, code: c1.code === 'EEXIST' ? 'EXPORT_TARGET_EXISTS' : 'EXPORT_IO_ERROR'}; }
      handles.push(c1.handle);
      h1 = c1.handle;
      journal.mp4Created = true; // 식별값을 읽기 전에 먼저 '만들었음'을 기억한다
      const st1 = await winlock.fstat(c1.handle);
      if (!st1.ok) return await incomplete('STAT');
      journal.mp4Stat = {dev: st1.dev, ino: st1.ino, ...parentIdOf(st1)};
      // 도우미가 알려 준 실제 경로가 예상과 다르면 그 경로를 저널에 남기고 멈춘다(잘못된 폴더에 성공으로 알리지 않는다)
      { const moved = createdElsewhere(c1, mp4Path); if (moved) { if (moved.inside) { mp4Path = moved.path; journal.mp4Path = moved.path; } try { await writeCreatedJournal(); } catch { /* 아래 incomplete가 다시 적는다 */ } return await incomplete('IDENTITY'); } }
      try { await writeCreatedJournal(); } catch { return await incomplete('JOURNAL'); }
      { const why = await stillLive(); if (why) return await incomplete(why); }
      await hook('afterFirstCreate', {ctx, runId, mp4Path});
      { const why = await stillLive(); if (why) return await incomplete(why); }
      // macOS 잠금은 쓰고 내린 뒤 UF_IMMUTABLE까지 걸려야 ok다. 볼륨이 못 걸면 EXPORT_VOLUME_UNSUPPORTED로 멈춘다(fail-closed, reason에 싣는다):
      // 이미 만든 파일은 지우지 않고 incomplete가 핸들을 닫아(불변 플래그 해제) 미완성 파일로 안내한다.
      // 잠금을 걸 수 있는 쓰기 직전에 「잠갔을 수 있음」을 먼저 저널에 남긴다(쓰는 도중 앱 · 워커가 죽어도 다음 복구가 푼다)
      if (persistentLock) {
        journal.mp4Locked = true;
        try { await writeCreatedJournal(); } catch { return await incomplete('JOURNAL'); }
      }
      // 저널을 쓰는 동안 통째 삭제 · 로그아웃 · 부서 권한 회수가 끼어들었으면 본문을 쓰지(잠그지) 않는다
      { const why = await stillLive(); if (why) return await incomplete(why); }
      const w1 = await winlock.writeFromFileAndSync(c1.handle, path.join(staged.dir, 'output.mp4'));
      if (!w1.ok) return await incomplete(w1.code);
      // 잠근 직후 ctime을 식별값에 더해 둔다(크래시 복구가 사용자가 Finder에서 다시 건 잠금을 풀지 않게). 저장하지 못하면 여기서 멈춘다
      if (persistentLock) {
        journal.mp4Stat = S.withLockCtime(journal.mp4Stat, w1);
        try { await writeCreatedJournal(); } catch { return await incomplete('JOURNAL'); }
      }
      { const why = await stillLive(); if (why) return await incomplete(why); }
      const c2 = await winlock.createRelative(parent.handle, leafManifest);
      if (!c2.ok) return await incomplete(c2.code);
      handles.push(c2.handle);
      h2 = c2.handle;
      journal.manifestCreated = true;
      const st2 = await winlock.fstat(c2.handle);
      if (!st2.ok) return await incomplete('STAT');
      journal.manifestStat = {dev: st2.dev, ino: st2.ino, ...parentIdOf(st2)};
      // 두 번째 파일에서 부모 폴더가 옮겨진 것을 알았으면, 같은 폴더에 먼저 만든 MP4도 실제 폴더 경로로 함께 고쳐 적는다
      { const moved = createdElsewhere(c2, manifestPath); if (moved) { if (moved.inside) { manifestPath = moved.path; journal.manifestPath = moved.path; mp4Path = path.join(path.dirname(moved.path), leafMp4); journal.mp4Path = mp4Path; } try { await writeCreatedJournal(); } catch { /* 아래 incomplete가 다시 적는다 */ } return await incomplete('IDENTITY'); } }
      try { await writeCreatedJournal(); } catch { return await incomplete('JOURNAL'); }
      if (persistentLock) {
        journal.manifestLocked = true;
        try { await writeCreatedJournal(); } catch { return await incomplete('JOURNAL'); }
      }
      { const why = await stillLive(); if (why) return await incomplete(why); }
      const w2 = await winlock.writeFromFileAndSync(c2.handle, path.join(staged.dir, 'shortform-manifest.json'));
      if (!w2.ok) return await incomplete(w2.code);
      if (persistentLock) {
        journal.manifestStat = S.withLockCtime(journal.manifestStat, w2);
        try { await writeCreatedJournal(); } catch { return await incomplete('JOURNAL'); }
      }
      { const why = await stillLive(); if (why) return await incomplete(why); }
      // 열린 두 핸들에서 다시 읽어 3중 해시, 경로의 (dev, ino, size) 동일성
      const r1 = await winlock.readSha256AndSize(c1.handle), r2 = await winlock.readSha256AndSize(c2.handle);
      // 읽는 사이 잠금이 깨졌으면(누가 풀었다 다시 걸었거나 바꿨다) 해시 불일치보다 먼저 그 사유를 그대로 알린다
      if (r1.code === 'LOCK_BROKEN' || r2.code === 'LOCK_BROKEN') return await incomplete('LOCK_BROKEN');
      if (!r1.ok || !r2.ok || r1.sha256 !== staged.mp4Sha256 || r2.sha256 !== staged.manifestSha256 || staged.manifest.mp4Sha256 !== staged.mp4Sha256) return await incomplete('HASH');
      const same = (l, st, r) => S.sameDevIno({dev: String(l.dev), ino: String(l.ino)}, st) && Number(l.size) === r.size && l.isFile() && !l.isSymbolicLink();
      const sameOnDisk = async () => {
        try {
          const l1 = await fsp.lstat(mp4Path, {bigint: true}), l2 = await fsp.lstat(manifestPath, {bigint: true});
          return same(l1, st1, r1) && same(l2, st2, r2);
        } catch { return false; }
      };
      if (!(await sameOnDisk())) return await incomplete('IDENTITY');
      await hook('beforeCommit', {ctx, runId, mp4Path, manifestPath});
      { const why = await stillLive(); if (why) return await incomplete(why); }
      // committed 직전: 두 잠금이 건 그대로인지(누가 풀었다 다시 걸었거나 바꿨으면 LOCK_BROKEN)와 경로의 (dev, ino, size)를 다시 본다
      if (typeof winlock.verifyLocked === 'function') {
        const v1 = await winlock.verifyLocked(c1.handle), v2 = await winlock.verifyLocked(c2.handle);
        if (!v1?.ok || !v2?.ok) return await incomplete('LOCK_BROKEN');
        if (!(await sameOnDisk())) return await incomplete('IDENTITY');
      }
      if (persistentLock) {
        // macOS 2단계 확정: 닫기 전에는 closing(아직 미확정, *Locked: true)까지만 적는다. 닫으며 잠금이 깨졌거나(LOCK_BROKEN) 풀지 못했거나
        // 바로 그때 앱이 죽어도 디스크에 committed가 남지 않아, 다음 복구가 손상된 저장을 내보냄 완료로 적지 않는다
        journal.phase = 'closing';
        try { await writeJournal(); } catch (e) { journal.phase = 'staging'; return await incomplete(lostAccess(e?.code) ? e.code : 'JOURNAL'); }
        const closed = await closeAll();
        // 하나라도 정상으로 닫히지 않았으면 확정하지 않는다. incomplete가 정상 닫힌 파일만 *Locked: false로 내리고, 나머지는 다시 풀어 보거나 저널에 남긴다
        if (!closed.ok) return await incomplete(closed.lockBroken ? 'LOCK_BROKEN' : (closed.results.get(closed.failedHandles[0])?.code || 'EIO'));
        settleLocks();
        Object.assign(journal, {phase: 'committed', committedAt: now()});
        try { await writeJournal(); } catch {
          journal.phase = 'closing'; journal.committedAt = null;
          return await incomplete(await stillLive() || 'JOURNAL');
        }
      } else {
        // Windows: 쓰기를 막는 배타 핸들을 쥔 채 committed를 원자 기록하고 나서 닫는다(핸들 잠금은 닫히면 끝나 남지 않는다)
        Object.assign(journal, {phase: 'committed', committedAt: now()});
        try { await writeJournal(); } catch { journal.phase = 'staging'; journal.committedAt = null; return await incomplete(await stillLive() || 'JOURNAL'); }
        await closeAll();
      }
      await hook('afterHandlesClosed', {ctx, runId});
      // 원장 기록(공통 확정 복구). 실패하면 저널을 남기고 EXPORT_COMMITTED_METRICS_PENDING. 잠금은 위에서 모두 풀렸다(*Locked: false)
      try {
        await inLine(ctx, () => store.recoverJournalLocked(ctx.hash, ctx.storeId, runId, {guard: guardLogin(ctx)}));
      } catch (e) {
        return {ok: false, code: 'EXPORT_COMMITTED_METRICS_PENDING', filesSaved: true, saved: {video: leafMp4, manifest: leafManifest}};
      }
      return {ok: true, runId, version, saved: {video: leafMp4, manifest: leafManifest, folder: path.basename(finalDir)}, mp4Sha256: staged.mp4Sha256, manifestSha256: staged.manifestSha256};
    } finally {
      await closeAll();
      held.end();
    }
  }

  /* ── 성능 측정 초안 저장(1과업 부분 초안) ── */
  function draftOf(run, manifest) {
    return {과업ID: run.plan.preset, 최종MP4해시: run.mp4Sha256, 사람수정분_실험: round2((run.humanEditSec || 0) / 60), 수정0회: run.zeroEdit !== false,
      c2paAiLabelCompliant: manifest.c2paAiLabelCompliant === true, 완성품총비용_실험: run.totalCents / 100,
      총소요분_실험: round2(Math.max(0, (run.verifiedAt || run.completedAt) - run.planStartedAt) / 60000),
      결과: null, 사람수정분_대안: null, 기준대안: null, 기준대안판본: null, 실험ID: null, 상태: 'BENCHMARK_INCOMPLETE'};
  }
  async function exportBenchmarkDraft(ctx, {runId}) {
    if (!winlock?.supported) return {ok: false, code: 'EXPORT_LOCK_UNSUPPORTED'};
    store.checkEpoch(ctx.tok);
    // 원장 · 표시 기록 원문 해시 · MP4 실제 해시 · 판본이 한 판인지 같은 차례 안에서 확인한다
    const snap = await inLine(ctx, async () => { guardAll(ctx)(); return verifiedRun(ctx, runId); });
    const draft = draftOf(snap.run, snap.manifest);
    const bytes = Buffer.from(JSON.stringify(draft, null, 2), 'utf8');
    const chosen = dialog ? await dialog.save({defaultName: 'synk-shortform-draft-' + runId.slice(0, 8) + '.json', kind: 'draft'}) : null;
    if (!store.epochCurrent(ctx.tok)) throw fail('SHORTFORM_WIPED');
    if (!chosen) return {ok: false, code: 'SHORTFORM_EXPORT_CANCELLED'};
    await recheck(ctx);
    const lockKey = keyOf(ctx, runId);
    if (draftLocks.has(lockKey)) return {ok: false, code: 'SHORTFORM_EXPORT_BUSY'};
    draftLocks.add(lockKey);
    const release = store.beginMutation(ctx.hash, ctx.storeId, 'draft-write');
    const {handles, closeAll: closeHandles} = handleCloser(winlock);
    const persistentLock = typeof winlock.clearImmutableByIdentity === 'function';
    const closedOk = new Set();
    const closeAll = async () => {
      const closed = await closeHandles();
      for (const [h, r] of closed.results) if (r.ok === true) closedOk.add(h);
      return closed;
    };
    const runSegs = store.runSegs(ctx.hash, ctx.storeId, runId);
    let held = null;
    try {
      // 앞선 초안 저장이 남긴 저널부터 복구한다(아직 못 푼 잠금이 남았으면 그 저널을 덮지 않는다)
      // 그래도 못 푼 잠금은 원장 pendingUnlocks로 옮기고 저널을 치운 뒤 새 저장을 이어 간다(옮기지 못했을 때만 멈춘다)
      if (persistentLock) {
        const prev = await inLine(ctx, async () => {
          const r = await store.recoverDraftJournalLocked(ctx.hash, ctx.storeId, runId, {guard: guardAll(ctx), authorize: () => recheck(ctx)});
          if (r?.state !== 'unlock_pending') return r;
          try { await store.deferPendingUnlockJournal(ctx.hash, ctx.storeId, runId, {guard: guardAll(ctx), draft: true}); } catch (e) {
            if (['SHORTFORM_WIPED', 'AUTH_CHANGED'].includes(e?.code)) throw e;
            return {state: 'unlock_pending', deferFailed: true};
          }
          return r;
        });
        if (prev?.deferFailed) return {ok: false, code: 'STORAGE', reason: 'UNLOCK_PENDING'};
      }
      const leaf = path.basename(chosen);
      if (!validLeaf(leaf)) return {ok: false, code: 'FORBIDDEN_EXPORT_DESTINATION'};
      const parent = await winlock.openParent(path.dirname(chosen));
      if (!parent.ok) {
        // 환경 · 도우미 미지원(EXPORT_LOCK_UNSUPPORTED)과 고른 폴더의 볼륨 미지원(EXPORT_VOLUME_UNSUPPORTED)은 그대로 알린다
        if (parent.code === 'EXPORT_LOCK_UNSUPPORTED' || parent.code === 'EXPORT_VOLUME_UNSUPPORTED') return {ok: false, code: parent.code};
        return {ok: false, code: parent.code === 'ELOOP' ? 'FORBIDDEN_EXPORT_DESTINATION' : 'EXPORT_IO_ERROR'};
      }
      handles.push(parent.handle);
      if (parent.reparse || !store.checkExportDir(parent.finalPath)) return {ok: false, code: 'FORBIDDEN_EXPORT_DESTINATION'};
      let draftPath = path.join(parent.finalPath, leaf);
      try { await fsp.lstat(draftPath); return {ok: false, code: 'EXPORT_TARGET_EXISTS'}; } catch (e) { if (e?.code !== 'ENOENT') return {ok: false, code: 'EXPORT_IO_ERROR'}; }
      // 앞선 저널 복구 · 폴더 열기 동안 부서 권한이 회수됐으면 고객 폴더에 아무것도 만들지 않는다
      { const why = await blockedReason(ctx); if (why) throw fail(why); }
      // FILE_CREATE 직전 같은 차례 안에서 지움 세대와 판본(대화상자 동안 바뀌지 않았는지)을 다시 본다
      const created = await inLine(ctx, async () => {
        guardAll(ctx)();
        const cur = await verifiedRun(ctx, runId);
        if (cur.run.version !== snap.run.version || cur.run.mp4Sha256 !== snap.run.mp4Sha256 || cur.run.manifestSha256 !== snap.run.manifestSha256) throw fail('STALE_VERSION');
        // 해싱 동안 통째 삭제가 시작됐으면 고객 폴더에 0바이트도 만들지 않는다
        { const why = await blockedReason(ctx); if (why) throw fail(why); }
        return winlock.createRelative(parent.handle, leaf);
      });
      if (!created.ok) return {ok: false, code: created.code === 'EEXIST' ? 'EXPORT_TARGET_EXISTS' : 'EXPORT_IO_ERROR'};
      handles.push(created.handle);
      // 만든 순간 자리부터 올린다. 식별값(dev, ino)과 부모 폴더의 볼륨 번호를 읽는 사이 지우기가 끝나도 그 결과가 이 파일을 안다
      let stat = null;
      held = beginExport(ctx, () => [{path: draftPath, created: true, stat}]);
      const st = await winlock.fstat(created.handle);
      stat = st.ok ? {dev: st.dev, ino: st.ino, parentDev: parent.dev !== undefined && parent.dev !== null && String(parent.dev) !== '' ? String(parent.dev) : String(st.dev),
        ...(parent.ino !== undefined && parent.ino !== null && String(parent.ino) !== '' ? {parentIno: String(parent.ino)} : {})} : null;
      // 부모 폴더 이름이 바뀐 채 만들어졌으면 실제 경로를 안내 · 잠금 해제 기록에 쓰고 IDENTITY로 멈춘다
      const moved = st.ok ? createdElsewhere(created, draftPath) : null;
      if (moved?.inside) draftPath = moved.path;
      // macOS: 잠금을 걸 쓰기 전에 초안 저널(draft-export-journal.json)을 원자 기록한다. 쓰는 도중 앱 · 시스템이 죽어도
      // 다음 시작 · 복구 · 통째 삭제가 이 저널을 읽어 (dev, ino, ctimeSec, ctimeNsec)가 같은 초안의 UF_IMMUTABLE을 푼다
      let draftJournal = null, draftLockCode = null;
      const writeDraftJournal = () => inLine(ctx, () => store.writeAtomic(runSegs, S.DRAFT_JOURNAL_FILE, JSON.stringify(draftJournal), guardMember(ctx)));
      const dropDraftJournal = () => inLine(ctx, () => store.removeFile(runSegs, S.DRAFT_JOURNAL_FILE));
      /* 닫기 결과로 잠금 상태를 정하고, 모르는 것은 4항목이 같을 때만 새 요청으로 풀어 본다. 다 풀렸으면 저널을 지우고 true */
      const settleDraft = async () => {
        if (!draftJournal) return true;
        if (closedOk.has(created.handle)) draftJournal.draftLocked = false;
        let skipped = false;
        if (draftJournal.draftLocked === true) {
          // 경로로 다시 여는 해제는 로그인 · 부서 권한이 살아 있을 때만 한다(아니면 저널을 남겨 권한 있는 복구가 이어받는다)
          if (!(await mayTouch(ctx))) draftLockCode = 'AUTH_CHANGED';
          else {
            const u = await S.tryUnlockFile((p, s2) => winlock.clearImmutableByIdentity(p, s2), draftPath, stat);
            // ctime이 없어 건드리지 않았으면 풀린 것이 아니다: draftLocked: true를 그대로 둔다
            if (u.skippedMissingCtime) { skipped = true; draftLockCode = 'LOCK_CTIME_MISSING'; }
            else if (u.resolved) draftJournal.draftLocked = false;
            else draftLockCode = u.code || 'EIO';
          }
        }
        if (draftJournal.draftLocked === true && !skipped) { await writeDraftJournal().catch(() => {}); return false; }
        // 통째 삭제가 끼어들었으면(영상 저장과 같게) 초안 저널을 지우지 않고 남겨 지우기가 보존 목록과 잠금 해제 · 잠금 안내(LOCK_CTIME_MISSING)를 이어받게 한다
        if (!store.epochCurrent(ctx.tok)) { await writeDraftJournal().catch(() => {}); return true; }
        if (skipped) { try { await noteCtimeMissing(ctx, [{path: draftPath, stat}]); } catch { await writeDraftJournal().catch(() => {}); return false; } }
        await dropDraftJournal().catch(() => {});
        return true;
      };
      const incomplete = async why => {
        await closeAll();
        if (wipedNow(ctx)) held.cut();
        if (!lostAccess(why)) { const now = await blockedReason(ctx); if (lostAccess(now)) why = now; }
        if (lostAccess(why)) {
          if (draftJournal) { if (closedOk.has(created.handle)) draftJournal.draftLocked = false; await writeDraftJournal().catch(() => {}); }
          return {ok: false, code: why};
        }
        await settleDraft();
        { const blk = await blockedReason(ctx); if (lostAccess(blk)) return {ok: false, code: blk}; }
        let preserved = await store.classifyCandidates([{path: draftPath, created: true, stat}]);
        if (draftLockCode) preserved = store.markLockMayRemain(preserved, [{path: draftPath, code: draftLockCode}]);
        { const blk2 = await blockedReason(ctx); if (lostAccess(blk2)) return {ok: false, code: blk2}; }
        return {ok: false, code: 'EXPORT_INCOMPLETE', reason: why, preserved, retryNames: {draft: leaf.replace(/(\.json)?$/i, '-다시저장.json')}};
      };
      if (!st.ok) return await incomplete('STAT');
      if (moved) return await incomplete('IDENTITY');
      if (persistentLock) {
        draftJournal = {phase: 'draft', bootId: store.bootId, draftPath, draftCreated: true, draftStat: stat, draftLocked: true};
        try { await writeDraftJournal(); } catch { draftJournal = null; return await incomplete('JOURNAL'); }
      }
      // 저널을 쓰는 동안 통째 삭제 · 로그아웃 · 부서 권한 회수가 끼어들었으면 본문을 쓰지(잠그지) 않는다
      { const why = await blockedReason(ctx); if (why) return await incomplete(why); }
      await hook('afterDraftCreate', {ctx, runId, draftPath});
      { const why = await blockedReason(ctx); if (why) return await incomplete(why); }
      const w = await winlock.writeBytesAndSync(created.handle, bytes);
      if (!w.ok) return await incomplete(w.code);
      // 잠근 직후 ctime을 초안 저널 식별값에 더한다(크래시 뒤 사용자가 다시 건 잠금을 복구가 풀지 않게). 저장하지 못하면 여기서 멈춘다
      if (draftJournal) {
        stat = S.withLockCtime(stat, w); draftJournal.draftStat = stat;
        try { await writeDraftJournal(); } catch { return await incomplete('JOURNAL'); }
      }
      { const why = await blockedReason(ctx); if (why) return await incomplete(why); }
      const r = await winlock.readSha256AndSize(created.handle);
      if (!r.ok || r.sha256 !== sha256(bytes)) return await incomplete(r.code === 'LOCK_BROKEN' ? 'LOCK_BROKEN' : 'HASH');
      // 경로의 (dev, ino, size)가 연 그 파일인지(대화상자 뒤 Finder 이름 바꾸기 · 바꿔치기 차단)
      try {
        const l = await fsp.lstat(draftPath, {bigint: true});
        if (!(S.sameDevIno({dev: String(l.dev), ino: String(l.ino)}, stat) && Number(l.size) === r.size && l.isFile() && !l.isSymbolicLink())) return await incomplete('IDENTITY');
      } catch { return await incomplete('IDENTITY'); }
      if (typeof winlock.verifyLocked === 'function') {
        const v = await winlock.verifyLocked(created.handle);
        if (!v?.ok) return await incomplete('LOCK_BROKEN');
      }
      // 해시 · 경로 식별값 · 잠금 확인을 모두 통과했다. 그래도 닫기 전에는 「닫는 중」(draftClosing, 아직 미확정)까지만 적고,
      // 정상으로 닫힌 뒤에만 draftCommitted: true로 확정한다(닫으며 잠금이 깨지거나 그때 앱이 죽어도 완성본으로 남지 않는다).
      // 지움 세대 · 부서 권한까지 함께 본다: 확인 사이 통째 삭제가 시작됐으면 미확정으로 남고 미완성 보존 목록에 들어간다
      const writeDraftPhase = () => inLine(ctx, async () => { const why = await blockedReason(ctx); if (why) throw fail(why); return store.writeAtomic(runSegs, S.DRAFT_JOURNAL_FILE, JSON.stringify(draftJournal), guardAll(ctx)); });
      if (draftJournal) {
        Object.assign(draftJournal, {draftCommitted: false, draftClosing: true});
        try { await writeDraftPhase(); } catch { return await incomplete(await blockedReason(ctx) || 'JOURNAL'); }
        const closed = await closeAll();
        if (!closed.ok) return await incomplete(closed.lockBroken ? 'LOCK_BROKEN' : (closed.results.get(closed.failedHandles[0])?.code || 'EIO'));
        Object.assign(draftJournal, {draftLocked: false, draftCommitted: true, draftClosing: false});
        try { await writeDraftPhase(); } catch {
          Object.assign(draftJournal, {draftCommitted: false, draftClosing: true});
          return await incomplete(await blockedReason(ctx) || 'JOURNAL');
        }
      } else await closeAll();
      // 정상 닫혀 확정까지 적었으니 초안 저널을 지운다(지우지 못해도 다음 복구가 완성본으로 보고 정리한다)
      await settleDraft();
      return {ok: true, runId, draft, saved: {draft: leaf}};
    } finally { await closeAll(); held?.end(); release(); draftLocks.delete(lockKey); }
  }

  return {render, reviseText, confirmPlatformAiDisclosure, cancel, cancelByAsset, killScope, exportVideo, exportBenchmarkDraft, draftOf, lockedRunsOf, liveJournal,
    recoverStaleRuns, isActive, exportLocks, takeExports, isBusy: () => !!busy, controllers};
}

module.exports = {createFfmpeg, ffmpegLicenseKind, runProcess, appendTail, composeVideo, reencodeImage, probeDuration, probeVideo, inspectC2pa, disclosureOf, isFaststart, topBoxes, parseLoudnorm, fileSha, dirBytes,
  createRenderOps, pickDisclosure, recoverRunFiles, handleCloser, killProcessTree, loudnormTwoPassOk, loudnormFilter, cutConcatArgs, cborDecode, jumbfBoxes, inputArgs, inkOn,
  W, H, TEMP_LIMIT, RENDER_MS, LOUD, C2PA_UUID, MANIFEST_SCHEMA, DEMUX, EXT, RUN_FILES, NEXT_OF, validLeaf};
