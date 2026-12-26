'use strict';
// 가게 숏폼 제작 1단계 백엔드 시험(docs 장 261208-SHIFT-mascot-shortform-core 68줄 · 82~86줄).
// - 실제 Windows 커널 잠금(solio-shortform-winlock.cjs)과 실제 로컬 FFmpeg로 굽고 저장한다. FFmpeg가 없는 PC에서는 합성 시험을 건너뛴다.
// - tools/lib/SHIFT벤치마크.cjs는 이 시험 파일에서만 부른다(제품 코드는 부르지 않는다는 것을 정적 시험이 단언한다).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');

const DESKTOP = path.resolve(__dirname, '..');
const REPO = path.resolve(DESKTOP, '..');
const S = require('../src/solio-shortform-store.cjs');
const P = require('../src/solio-shortform-planner.cjs');
const R = require('../src/solio-shortform-render.cjs');
const W = require('../src/solio-shortform-winlock.cjs');
const {createSolioShortformHost, CHANNELS, IPC_BY_CHANNEL, IPC_CHANNELS, PROGRESS_CHANNEL, MEDIA_CHANNEL, ERROR_CODES, checkInput} = require('../src/solio-shortform-host.cjs');

const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const WIN = process.platform === 'win32';
const which = name => { try { return execFileSync(WIN ? 'where' : 'which', [name], {encoding: 'utf8'}).split(/\r?\n/)[0].trim() || null; } catch { return null; } };
const FFMPEG = which('ffmpeg'), FFPROBE = which('ffprobe');
const HAVE_FF = !!(FFMPEG && FFPROBE);
const NEED = {skip: !HAVE_FF ? 'FFmpeg가 없는 PC' : false};
const NEED_WIN = {skip: !HAVE_FF ? 'FFmpeg가 없는 PC' : !WIN ? 'Windows 전용 잠금' : false};
let SHARED_FF = null, FF_SAID = '';
const sharedFf = () => {
  if (SHARED_FF) return SHARED_FF;
  const real = R.createFfmpeg({ffmpegPath: FFMPEG, ffprobePath: FFPROBE, pins: {ffmpeg: sha(fs.readFileSync(FFMPEG)), ffprobe: sha(fs.readFileSync(FFPROBE))}, licenses: ['GPL', 'LGPL']});
  // 손님에게 주는 답에는 FFmpeg가 적은 까닭이 없다(RENDER_FAILED뿐). 시험이 어쩌다 깨졌을 때 볼 수 있게 마지막 것을 적어 둔다
  const noting = fn => (...a) => fn(...a).catch(e => { FF_SAID = `${e?.code || ''} ${String(e?.stderr || e?.message || '').slice(-300)}`; throw e; });
  return SHARED_FF = {...real, ffmpeg: noting(real.ffmpeg), ffprobe: noting(real.ffprobe)};
};
const deferred = () => { let resolve; const p = new Promise(r => { resolve = r; }); return {p, resolve}; };
const tick = () => new Promise(r => setTimeout(r, 30));
/* ISO 19566-5 JUMBF 상자(4바이트 big-endian 길이 + 형) · CBOR 빌더 */
const box = (type, ...bodies) => { const body = Buffer.concat(bodies); const h = Buffer.alloc(8); h.writeUInt32BE(8 + body.length); h.write(type, 4, 'latin1'); return Buffer.concat([h, body]); };
const JUMD_TAIL = Buffer.from('00110010800000aa00389b71', 'hex');
const jumd = (t4, label) => box('jumd', Buffer.from(t4, 'latin1'), JUMD_TAIL, Buffer.from([0x03]), Buffer.from(label + '\0', 'utf8'));
const jumb = (t4, label, ...kids) => box('jumb', jumd(t4, label), ...kids);
function cbor(v) {
  const head = (mt, n) => {
    if (n < 24) return Buffer.from([(mt << 5) | n]);
    if (n < 256) return Buffer.from([(mt << 5) | 24, n]);
    if (n < 65536) { const b = Buffer.alloc(3); b[0] = (mt << 5) | 25; b.writeUInt16BE(n, 1); return b; }
    const b = Buffer.alloc(5); b[0] = (mt << 5) | 26; b.writeUInt32BE(n, 1); return b;
  };
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (typeof v === 'string') { const b = Buffer.from(v, 'utf8'); return Buffer.concat([head(3, b.length), b]); }
  if (Array.isArray(v)) return Buffer.concat([head(4, v.length), ...v.map(cbor)]);
  if (Number.isInteger(v) && v >= 0) return head(0, v);
  const keys = Object.keys(v);
  return Buffer.concat([head(5, keys.length), ...keys.flatMap(k => [cbor(k), cbor(v[k])])]);
}
/* c2pa → c2ma → c2as(c2pa.hash.bmff CBOR 32바이트 해시 + c2pa.actions digitalSourceType) */
function c2paStore(digest, aiClaim) {
  const source = 'http://cv.iptc.org/newscodes/digitalsourcetype/' + (aiClaim ? 'trainedAlgorithmicMedia' : 'digitalCapture');
  const assertions = jumb('c2as', 'c2pa.assertions',
    jumb('cbor', 'c2pa.hash.bmff.v2', box('cbor', cbor({exclusions: [{xpath: '/uuid'}], alg: 'sha256', hash: digest, name: 'jumbf manifest'}))),
    jumb('cbor', 'c2pa.actions', box('cbor', cbor({actions: [{action: 'c2pa.created', digitalSourceType: source}]}))));
  return jumb('c2pa', 'c2pa', jumb('c2ma', 'urn:uuid:00000000-0000-4000-8000-000000000000', assertions));
}

/* ── 시험 자료(한 번 만든다) ── */
const FIX = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-fix-'));
process.on('exit', () => { try { fs.rmSync(FIX, {recursive: true, force: true}); } catch { /* 무시 */ } });
const ff = (...args) => execFileSync(FFMPEG, ['-v', 'error', '-y', ...args]);
const F = {};
/* EXIF(GPS 꼬리표 포함) APP1을 JPEG 머리에 끼운다 */
function withExif(jpg) {
  const tiff = Buffer.concat([Buffer.from('MM\x00\x2a\x00\x00\x00\x08', 'latin1'), Buffer.from([0, 1, 0x88, 0x25, 0, 4, 0, 0, 0, 1, 0, 0, 0, 26, 0, 0, 0, 0]),
    Buffer.from([0, 1, 0, 1, 0, 2, 0, 0, 0, 2, 0x4e, 0, 0, 0, 0, 0, 0, 0]), Buffer.from('GPS-LAT-37.5665-SEOUL-DEVICE-PHONE-X', 'latin1')]);
  const body = Buffer.concat([Buffer.from('Exif\x00\x00', 'latin1'), tiff]);
  const seg = Buffer.concat([Buffer.from([0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255]), body]);
  return Buffer.concat([jpg.subarray(0, 2), seg, jpg.subarray(2)]);
}
function withC2pa(jpg) {
  const body = Buffer.concat([Buffer.from('JP', 'latin1'), Buffer.from([0x00, 0x01, 0x00, 0x00, 0x00, 0x01]), c2paStore(Buffer.alloc(32), false)]);
  const seg = Buffer.concat([Buffer.from([0xff, 0xeb, (body.length + 2) >> 8, (body.length + 2) & 255]), body]);
  return Buffer.concat([jpg.subarray(0, 2), seg, jpg.subarray(2)]);
}
if (HAVE_FF) {
  const p = n => path.join(FIX, n);
  ff('-f', 'lavfi', '-i', 'color=c=0xFF8800@0.6:s=512x512,format=rgba', '-frames:v', '1', p('mascot.png')); F.mascot = p('mascot.png');
  ff('-f', 'lavfi', '-i', 'color=c=0x3366FF@0.8:s=400x600,format=rgba', '-frames:v', '1', p('mascot2.png')); F.mascot2 = p('mascot2.png');
  ff('-f', 'lavfi', '-i', 'testsrc2=s=800x600', '-frames:v', '1', p('photo-raw.jpg'));
  fs.writeFileSync(p('photo.jpg'), withExif(fs.readFileSync(p('photo-raw.jpg')))); F.photo = p('photo.jpg');
  ff('-f', 'lavfi', '-i', 'testsrc=s=640x480', '-frames:v', '1', p('photo2.jpg')); F.photo2 = p('photo2.jpg');
  ff('-f', 'lavfi', '-i', 'smptebars=s=720x480', '-frames:v', '1', p('photo3.jpg')); F.photo3 = p('photo3.jpg');
  fs.writeFileSync(p('c2pa.jpg'), withC2pa(fs.readFileSync(p('photo2.jpg')))); F.c2pa = p('c2pa.jpg');
  ff('-f', 'lavfi', '-i', 'color=c=red:s=100x100', '-frames:v', '1', p('small.png')); F.small = p('small.png');
  ff('-f', 'lavfi', '-i', 'color=c=red:s=4098x256', '-frames:v', '1', p('wide.png')); F.wide = p('wide.png');
  ff('-f', 'lavfi', '-i', 'color=c=red:s=4096x4096', '-frames:v', '1', p('huge.png')); F.huge = p('huge.png');
  ff('-f', 'lavfi', '-i', 'testsrc=s=300x300:r=5:d=0.6', '-plays', '0', '-f', 'apng', p('anim.png')); F.anim = p('anim.png');
  ff('-f', 'lavfi', '-i', 'testsrc=s=300x300', '-frames:v', '1', '-c:v', 'libwebp', p('photo.webp')); F.webp = p('photo.webp');
  fs.writeFileSync(p('fake.png'), 'not an image at all, just words'.repeat(4)); F.fake = p('fake.png');
  const big = Buffer.alloc(11 * 1024 * 1024); fs.readFileSync(F.mascot).copy(big); fs.writeFileSync(p('big.png'), big); F.big = p('big.png');
  ff('-f', 'lavfi', '-i', 'sine=f=440:d=20', '-ar', '48000', p('bgm.wav')); F.bgm = p('bgm.wav');
  ff('-f', 'lavfi', '-i', 'sine=f=440:d=61', '-ar', '22050', p('long.wav')); F.long = p('long.wav');
  ff('-f', 'lavfi', '-i', 'sine=f=440:d=10', '-af', 'volume=-80dB', '-ar', '48000', p('quiet.wav')); F.quiet = p('quiet.wav');
}
const MASCOT_DECL = (name = '콩이', over = {}) => ({rightsConfirmed: true, aiGenerated: 'no', assetStyle: 'stylized_character', containsHumanFace: false, realistic: 'no', mascotName: name, ...over});
const PHOTO_DECL = (over = {}) => ({rightsConfirmed: true, aiGenerated: 'no', assetStyle: 'real_photo', containsHumanFace: false, realistic: 'yes', ...over});
const BGM_DECL = (over = {}) => ({rightsConfirmed: true, aiGenerated: 'no', ...over});
const BRAND = {brandName: '콩카페', primary: '#FF6600', secondary: '#222222'};
const FACTS = {menuName: '딸기 라떼', price: '5,500원', feature: '창가 자리'};

/* ── 하네스 ── */
let SEQ = 0;
function harness(t, opts = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-host-'));
  const userData = path.join(root, 'userData'); fs.mkdirSync(userData);
  const out = path.join(root, 'out'); fs.mkdirSync(out);
  const clock = {t: Date.parse('2026-12-09T10:00:00+09:00')};
  const auth = {signedIn: true, account: {synk_user_id: 'member-a'}, sessionGeneration: 1};
  const dialogs = {open: [], save: [], opened: 0, saved: 0};
  const hooks = {}, winHooks = {};
  const aiCalls = [];
  const depts = opts.departments || [{id: 'dept-cafe-01', name: '동네 카페'}, {id: 'dept-bistro-2', name: '분식집'}];
  const make = () => createSolioShortformHost({userData, getAuthState: () => (auth.signedIn ? {signedIn: true, account: {...auth.account}, sessionGeneration: auth.sessionGeneration} : {signedIn: false}),
    departments: async () => { if (h.deptGate) await h.deptGate(); return depts.map(d => ({...d})); }, brandSnapshot: opts.brandSnapshot || null,
    aiCopy: async (account, input) => { aiCalls.push(input); if (!h.aiCopy) throw new Error('offline'); return h.aiCopy(input); },
    dialog: {open: async arg => { dialogs.opened++; const n = dialogs.open.shift(); return typeof n === 'function' ? n(arg) : n ?? null; },
      save: async arg => { dialogs.saved++; const n = dialogs.save.shift(); return typeof n === 'function' ? n(arg) : n ?? null; }},
    ffmpeg: opts.ff || (HAVE_FF ? sharedFf() : {ffmpegPath: null}), winlock: opts.winlock || W.createWinLock({hooks: winHooks, ...(opts.platform ? {platform: opts.platform} : {})}),
    appRoot: opts.appRoot || DESKTOP, repoRoot: opts.repoRoot || null, now: () => clock.t, limits: opts.limits || {}, hooks});
  const h = {root, userData, out, clock, auth, dialogs, hooks, winHooks, aiCalls, aiCopy: null, host: null, depts};
  h.host = make();
  h.restart = async () => { await h.host.winlock.dispose?.(); h.host = make(); return h.host; };
  h.call = (name, input = {}) => h.host[name](name === 'snapshot' || name === 'media' ? input : {requestId: 'req-' + (++SEQ).toString(36).padStart(8, '0'), ...input});
  h.storeId = S.storeIdOf(depts[0].id);
  h.storeId2 = S.storeIdOf(depts[1].id);
  h.hash = S.memberHashOf('member-a');
  h.storeDir = (storeId = h.storeId, hash = h.hash) => path.join(userData, 'SolioShortform', 'm-' + hash, 'company', storeId);
  h.index = (storeId = h.storeId) => { try { return JSON.parse(fs.readFileSync(path.join(h.storeDir(storeId), 'index.json'), 'utf8')); } catch { return null; } };
  t.after(async () => { await h.host.winlock.dispose?.(); await fsp.rm(root, {recursive: true, force: true, maxRetries: 10, retryDelay: 100}).catch(() => {}); });
  return h;
}
const save = async (h, kind, file, declaration, storeId = h.storeId) => { h.dialogs.open.push(file); return h.call('saveAsset', {storeId, kind, declaration}); };
async function ready(h, {storeId = h.storeId, photos = [F.photo], mascotDecl = MASCOT_DECL(), photoDecl = PHOTO_DECL()} = {}) {
  const m = await save(h, 'mascot', F.mascot, mascotDecl, storeId);
  assert.equal(m.ok, true, JSON.stringify(m));
  for (const p of photos) { const r = await save(h, 'store_photo', p, photoDecl, storeId); assert.equal(r.ok, true, JSON.stringify(r)); }
  return storeId;
}
let BRIEF = 0;
async function planOk(h, over = {}) {
  const r = await h.call('plan', {storeId: h.storeId, preset: 'sf-cafe-15s', brief: `겨울 신메뉴 소식 ${++BRIEF}호`, facts: FACTS, brand: BRAND, ...over});
  assert.equal(r.ok, true, JSON.stringify(r));
  return r;
}
async function makeVideo(h, over = {}) {
  const p = await planOk(h, over);
  FF_SAID = '';
  const r = await h.call('render', {storeId: over.storeId || h.storeId, runId: p.runId});
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 400) + (r.ok ? '' : ` · FFmpeg: ${FF_SAID}`));
  return {runId: p.runId, version: r.version, manifest: r.manifest};
}
const runRow = (h, runId, storeId = h.storeId) => h.index(storeId).runs.find(r => r.runId === runId);
const listOut = h => fs.readdirSync(h.out).sort();
const stageDirs = (h, runId) => { const d = path.join(h.storeDir(), 'runs', runId, 'export-stage'); return fs.existsSync(d) ? fs.readdirSync(d) : []; };
const journalOf = (h, runId) => {
  let text;
  try { text = fs.readFileSync(path.join(h.storeDir(), 'runs', runId, 'export-journal.json'), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  if (text === '') return {empty: true};
  try { return JSON.parse(text); } catch { return {broken: true, text}; }
};

/* ════════════ 1. 정적 분리 · 패키징 ════════════ */
function lex(src, from = 0, stopBrace = false) {
  const strings = [], ranges = [];
  // bare: 글자(문자열 · 템플릿) 내용을 비운 코드. 동적 require 검사가 글자 속 require(...)를 오탐하지 않게 한다
  let code = '', bare = '', i = from, last = '', braceDepth = 0;
  const regexOk = () => /^$|[(,=:[!&|?{};+\-*%<>~^]$/.test(last) || /(?:^|[^\w$])(?:return|typeof|case|in|of|delete|void|throw|new|else|do)$/.test(code.trimEnd());
  function readString(q) {
    let j = i + 1, s = '';
    while (j < src.length && src[j] !== q) { if (src[j] === '\\') { s += src[j + 1]; j += 2; continue; } s += src[j++]; }
    strings.push(s); ranges.push([code.length, code.length + j + 1 - i]); code += src.slice(i, j + 1); bare += q + q; i = j + 1; last = q;
  }
  function readTemplate() {
    const base = code.length;
    let j = i + 1, part = '', tCode = '`', tBare = '`', partStart = 0;
    const closePart = end => { strings.push(part); if (end > partStart) ranges.push([base + partStart, base + end]); part = ''; };
    while (j < src.length && src[j] !== '`') {
      if (src[j] === '\\') { part += src[j + 1]; tCode += src.slice(j, j + 2); j += 2; continue; }
      if (src[j] === '$' && src[j + 1] === '{') {
        closePart(tCode.length);
        const inner = lex(src, j + 2, true);
        strings.push(...inner.strings);
        const at = base + tCode.length + 2;
        for (const [a, b] of inner.ranges) ranges.push([at + a, at + b]);
        tCode += '${' + inner.code + '}';
        tBare += '${' + inner.bare + '}';
        partStart = tCode.length - 1;
        j = inner.end;
        continue;
      }
      part += src[j]; tCode += src[j++];
    }
    closePart(tCode.length + 1);
    code += tCode + '`';
    bare += tBare + '`';
    i = j < src.length ? j + 1 : j;
    last = '`';
  }
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && n === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? src.length : e + 2; code += ' '; bare += ' '; continue; }
    if (c === "'" || c === '"') { readString(c); continue; }
    if (c === '`') { readTemplate(); continue; }
    if (stopBrace) {
      if (c === '{') braceDepth++;
      else if (c === '}') { if (braceDepth === 0) return {code, bare, strings, ranges, end: i + 1}; braceDepth--; }
    }
    if (c === '/' && regexOk()) {
      let j = i + 1, cls = false;
      while (j < src.length) { const d = src[j]; if (d === '\\') { j += 2; continue; } if (d === '[') cls = true; else if (d === ']') cls = false; else if (d === '/' && !cls) break; else if (d === '\n') break; j++; }
      j++; while (/[a-z]/i.test(src[j] || '')) j++;
      code += src.slice(i, j); bare += src.slice(i, j); i = j; last = 'x'; continue;
    }
    code += c; bare += c; if (!/\s/.test(c)) last = c; i++;
  }
  return {code, strings, bare, ranges, end: i};
}
/* 동적 require · import(GC11: 괄호 뒤 공백은 받고, 글자 속 require(...)는 세지 않는다)와 조각 조립 경로(GC3: path.join(..., 'docs', ...)) */
const DYNAMIC_REQUIRE = /\brequire\s*\((?!\s*(['"])\1\s*\))/;
const DYNAMIC_IMPORT = /\bimport\s*\((?!\s*(['"])\1\s*\))/;
const JOINED_HEAD = /\bpath\s*\.\s*(?:join|resolve)\s*\(/gu;
/* path.join( … ) 인자 전체를 괄호 깊이를 세며 잘라(중첩 호출 포함) 그 안에 'docs' · 'tools' · '오리진' 조각이 있는지 본다 */
const JOINED_PATH = {test(code) {
  JOINED_HEAD.lastIndex = 0;
  let m;
  while ((m = JOINED_HEAD.exec(code))) {
    let depth = 1, k = m.index + m[0].length;
    while (k < code.length && depth > 0) { if (code[k] === '(') depth++; else if (code[k] === ')') depth--; k++; }
    if (/(['"`])(?:docs|tools|오리진)\1/u.test(code.slice(m.index, k))) return true;
  }
  return false;
}};
/* ranges(lex의 글자 자리)를 주면 글자 속 'require(...)' · 'import' 꼴은 건너뛰고 문자열 끝으로 점프해 다음 진짜 import를 삼키지 않는다(GA15) */
const SPECIFIERS = (code, ranges = []) => {
  const out = [];
  const stringEnd = k => { const hit = ranges.find(([a, b]) => k > a && k < b); return hit ? hit[1] : -1; };
  const res = [/\brequire\s*\(\s*(['"])([^'"]+)\1\s*\)/g, /\bimport\s*(?:[^'"()]*?\bfrom\s*)?(['"])([^'"]+)\1/g, /\bimport\s*\(\s*(['"])([^'"]+)\1\s*\)/g, /\bexport\s+[^'";]*?\bfrom\s*(['"])([^'"]+)\1/g];
  for (const re of res) {
    let m;
    while ((m = re.exec(code))) {
      const end = stringEnd(m.index);
      if (end !== -1) { re.lastIndex = end; continue; }
      out.push(m[2]);
    }
  }
  return [...new Set(out)];
};

const SF_FILES = ['src/solio-shortform-winlock.cjs', 'src/solio-shortform-maclock.cjs', 'src/solio-shortform-store.cjs', 'src/solio-shortform-planner.cjs', 'src/solio-shortform-render.cjs', 'src/solio-shortform-host.cjs',
  'renderer/solio-shortform-model.mjs', 'renderer/solio-shortform-view.mjs'].map(f => path.join(DESKTOP, f));
function closure() {
  const seen = new Map(), external = new Set();
  const visit = file => {
    if (seen.has(file)) return;
    const src = fs.readFileSync(file, 'utf8');
    const {code, strings, ranges, bare} = lex(src);
    seen.set(file, {code, strings, bare, ranges});
    for (const spec of SPECIFIERS(code, ranges)) {
      if (spec.startsWith('node:')) continue;
      if (!spec.startsWith('.')) { external.add(spec); continue; }
      let target = path.resolve(path.dirname(file), spec);
      if (!fs.existsSync(target)) for (const ext of ['.cjs', '.js', '.mjs']) if (fs.existsSync(target + ext)) { target += ext; break; }
      assert.ok(fs.existsSync(target), `${path.relative(REPO, file)}의 의존성 ${spec}`);
      visit(target);
    }
  };
  SF_FILES.forEach(visit);
  return {seen, external};
}
/* PULSE 모델 · 몽글 · 사내 마스코트 정본 · 문서 · 도구 · 다른 그림 자원 */
const FORBIDDEN_TEXT = /PULSE|몽글|마스코트자산|PULSE_AI모델|정본_4K|(?:^|[\\/'"`\s.])docs[\\/]|(?:^|[\\/'"`\s.])tools[\\/]|SHIFT벤치마크|오리진|SYNK_ORIGIN_/u;
const TEMP_IMAGES = new Set(['clean.png', 'clean.jpg', 'sticker.png', 'preview-strip.jpg', 'preview-strip.next.jpg', 'poster.png', 'poster.next.png', 'output.mp4', 'title.txt', 'font.otf', 'image/png', 'image/jpeg', 'video/mp4']);

test('정적 분리: 숏폼 7개 파일과 실제 require · import 전이 의존성(주석 제외)에 PULSE · 몽글 · 마스코트자산 · 정본_4K · docs/ · tools/ 참조가 0건이고 바깥 꾸러미가 없다', () => {
  const {seen, external} = closure();
  const rel = [...seen.keys()].map(f => path.relative(DESKTOP, f).split(path.sep).join('/')).sort();
  for (const f of ['src/solio-shortform-store.cjs', 'src/solio-shortform-planner.cjs', 'src/solio-shortform-render.cjs', 'src/solio-shortform-host.cjs', 'src/solio-shortform-winlock.cjs',
    'src/solio-shortform-maclock.cjs', 'src/solio-member-file.cjs', 'renderer/solio-shortform-model.mjs', 'renderer/solio-shortform-view.mjs']) assert.ok(rel.includes(f), '닫힘에 ' + f);
  assert.ok(rel.every(f => f.startsWith('src/') || f.startsWith('renderer/')), '닫힘이 desktop/src · renderer 밖으로 나가지 않는다: ' + rel.join(', '));
  assert.deepEqual([...external], [], '바깥 꾸러미를 부르지 않는다');
  for (const [file, {code, strings, ranges, bare}] of seen) {
    const name = path.relative(REPO, file);
    for (const s of strings) assert.doesNotMatch(s, FORBIDDEN_TEXT, `${name}의 글자 ${JSON.stringify(s).slice(0, 80)}`);
    assert.doesNotMatch(strings.join(''), /PULSE|몽글|마스코트자산|정본_4K|SHIFT벤치마크/u, name + '의 조각 조합');
    for (const spec of SPECIFIERS(code, ranges)) assert.doesNotMatch(spec, /(?:^|\/)(?:docs|tools)\/|SHIFT|PULSE/u, `${name}가 ${spec}을 부르면 안 된다`);
    assert.doesNotMatch(bare, DYNAMIC_REQUIRE, name + '의 동적 require');
    assert.doesNotMatch(bare, DYNAMIC_IMPORT, name + '의 동적 import');
    assert.equal(JOINED_PATH.test(code), false, name + '의 조각 조립 경로');
    // 앱 안의 다른 그림 자원(마스코트 · 로고 · 배경)을 부르지 않는다. 그림 확장자 글자는 실행 임시 파일 이름뿐이다
    for (const s of strings) if (/\.(?:png|jpe?g|webp|gif|svg|avif)$/i.test(s)) assert.ok(TEMP_IMAGES.has(s) || /^(?:frame_|bg_|cut_)/.test(s) || /^\.(?:png|jpe?g)$/.test(s), `${name}의 그림 자원 참조 ${s}`);
    // 앱 자원 폴더를 경로로 부를 때는 assets/shortform(번들 OFL 글꼴)뿐이다
    assert.doesNotMatch(code, /path\s*\.\s*(?:join|resolve)\s*\([^)]*(['"])assets\1\s*,\s*(['"])(?!shortform\2)/, name + '는 assets/shortform만 부른다');
    assert.doesNotMatch(code, /(['"`])[^'"`\n]*assets[\\/](?!shortform)/, name + '의 assets 경로 글자');
  }
});

test('정적 분리: 숏폼 화면 CSS(renderer/solio-shortform.css)도 PULSE · 몽글 · docs/ · tools/ · 다른 그림 자원을 부르지 않는다', () => {
  const css = fs.readFileSync(path.join(DESKTOP, 'renderer', 'solio-shortform.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ');
  assert.doesNotMatch(css, FORBIDDEN_TEXT, 'CSS 본문');
  assert.doesNotMatch(css, /@import/i, 'CSS가 다른 파일을 끌어오지 않는다');
  for (const m of css.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi)) assert.match(m[2], /^data:/, 'CSS 그림 자원 참조 ' + m[2]);
});

test('정적 분리: 주석 걷기는 진짜 참조를 놓치지 않고 주석 속 설명은 오탐하지 않는다(숫자 출처 설명 주석과 구별)', () => {
  const sample = `// 안전 영역 출처: tools/올리기전검사.js 와 docs/브랜드_폰트 는 주석이다\n/* PULSE 몽글 */\nconst a = require('../tools/lib/x.cjs'); const s = 'ok';`;
  const {code, strings, ranges} = lex(sample);
  assert.deepEqual(SPECIFIERS(code, ranges), ['../tools/lib/x.cjs']);
  assert.deepEqual(strings, ['../tools/lib/x.cjs', 'ok']);
  assert.ok(strings.some(s => FORBIDDEN_TEXT.test(s)), '실제 require 글자는 잡는다');
  assert.ok(!strings.some(s => /PULSE|몽글/.test(s)), '주석 속 낱말은 세지 않는다');
  // E5: 중첩 괄호가 있어도 조각 조립 경로를 잡는다
  assert.equal(JOINED_PATH.test("path.join(dirOf(x), 'docs', 'a.md')"), true);
  assert.equal(JOINED_PATH.test("path.resolve(a(b(c)), \"tools\")"), true);
  assert.equal(JOINED_PATH.test("path.join(dirOf(x), 'assets', 'shortform')"), false);
  // E6: 템플릿 정적 조각과 ${…} 안쪽 글자도 글자 자리로 기록해 그 안의 require 꼴은 건너뛴다
  const tpl = lex("const t = `require('../tools/a.cjs') ${'require(\"../docs/b\")'} 끝`; const real = require('./real.cjs');");
  assert.deepEqual(SPECIFIERS(tpl.code, tpl.ranges), ['./real.cjs']);
  assert.ok(tpl.ranges.length >= 3, '정적 조각 2 + 안쪽 글자 1: ' + JSON.stringify(tpl.ranges));
});

test('정적 분리: 번들 글꼴은 desktop/assets/shortform의 OFL 두 파일뿐이고, 패키징 목록 · preload · main 배선에 PULSE · docs/ · tools/ 참조가 없다', () => {
  const dir = path.join(DESKTOP, 'assets', 'shortform');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['LICENSE_OFL.txt', 'SUIT-SemiBold.otf']);
  assert.equal(fs.statSync(path.join(dir, 'SUIT-SemiBold.otf')).size, 351552);
  assert.match(fs.readFileSync(path.join(dir, 'LICENSE_OFL.txt'), 'utf8'), /SIL OPEN FONT LICENSE/i);
  assert.equal(P.FONT_FILE, path.join(dir, 'SUIT-SemiBold.otf'));
  const pkg = fs.readFileSync(path.join(DESKTOP, 'tools', 'package.cjs'), 'utf8');
  assert.match(pkg, /files:\['package\.json','runtime\.json','src\/\*\*','renderer\/\*\*','assets\/\*\*'\]/, '패키징 목록은 src · renderer · assets만 묶는다');
  const line = pkg.split('\n').find(l => l.includes('shortform-ffmpeg'));
  assert.ok(line && !/docs|tools|PULSE|몽글/.test(line), '번들 FFmpeg 자리는 build/shortform-ffmpeg뿐이다');
  assert.ok(fs.readFileSync(path.join(DESKTOP, '.gitignore'), 'utf8').split(/\r?\n/).includes('build/'), 'FFmpeg 바이너리 자리(build/)는 공개 저장소에 올리지 않는다');
  const preload = fs.readFileSync(path.join(DESKTOP, 'src', 'preload.cjs'), 'utf8');
  const start = preload.indexOf('solioShortform:(()=>{');
  assert.ok(start > 0);
  const block = preload.slice(start, preload.indexOf('})(),', start) + 5);
  const exposed = [...block.matchAll(/\n\s*([A-Za-z]+):(?:input|callback)=>/g)].map(m => m[1]);
  assert.deepEqual(exposed, [...CHANNELS, 'media', 'onProgress']);
  assert.deepEqual([...new Set([...block.matchAll(/'(synk:solio-shortform-[a-z-]+)'/g)].map(m => m[1]))].sort(), [...IPC_CHANNELS, MEDIA_CHANNEL, PROGRESS_CHANNEL].sort());
  for (const s of lex(block).strings) assert.doesNotMatch(s, FORBIDDEN_TEXT, 'preload 글자 ' + s);
  assert.doesNotMatch(block, /'(?:path|filePath|file|src|dest|destination|folder)'/, 'preload는 경로 칸을 건너보내지 않는다');
  const main = fs.readFileSync(path.join(DESKTOP, 'src', 'main.cjs'), 'utf8');
  for (const ch of [...IPC_CHANNELS, MEDIA_CHANNEL, PROGRESS_CHANNEL]) assert.ok(main.includes(`'${ch}'`), 'main이 ' + ch + '을 리터럴로 적는다');
  const mStart = main.indexOf('let solioShortformService=null');
  assert.ok(mStart > 0, 'main 배선 블록');
  const mBlock = main.slice(mStart, main.indexOf('\n', main.indexOf('const SOLIO_SHORTFORM_CHANNELS=', mStart)));
  for (const s of lex(mBlock).strings) assert.doesNotMatch(s, FORBIDDEN_TEXT, 'main 배선 글자 ' + s);
  assert.match(mBlock, /dialog\.showOpenDialog/); assert.match(mBlock, /dialog\.showSaveDialog/);
  // 숏폼은 브랜딩 · 홈페이지 기능과 워크플로 설정 · 점검 파일에 섞이지 않는다.
  // 12-10까지는 origin/master와의 차이가 0줄인지 보았다. 그러면 다른 작업이 그 파일을 고칠 때마다 걸리고, 올라간 뒤에는 아무것도 보지 못했다
  for (const name of ['office-feature-branding', 'office-feature-homepage', 'solio-workflow-config', 'oneclick-inspector']) {
    assert.doesNotMatch(fs.readFileSync(path.join(DESKTOP, 'src', name + '.cjs'), 'utf8'), /shortform|숏폼/i, name + '에는 숏폼이 없다');
  }
});

test('정적 분리: 제품 코드는 SHIFT 채점기를 부르지 않고, 채널 이름은 데스크톱 전역 계약(synk:[a-z0-9-]+)을 따른다', () => {
  for (const f of SF_FILES) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /require\([^)]*SHIFT/u, f);
  assert.deepEqual([...CHANNELS], ['snapshot', 'saveAsset', 'deleteAsset', 'plan', 'render', 'reviseText', 'confirmPlatformAiDisclosure', 'exportVideo', 'exportBenchmarkDraft', 'cancel', 'wipe', 'dismissNotice']);
  for (const ch of [...IPC_CHANNELS, PROGRESS_CHANNEL, MEDIA_CHANNEL]) assert.match(ch, /^synk:[a-z0-9-]+$/);
  assert.equal(IPC_BY_CHANNEL.confirmPlatformAiDisclosure, 'synk:solio-shortform-confirm-platform-ai-disclosure');
});

/* ════════════ 2. 입력 관문 · 격리 · 로그인 ════════════ */

test('전 12개 IPC 경로 비수락: 경로 · 파일 이름 칸은 어느 채널에서도 VALUE이고 번호 칸에 경로 글자를 넣어도 VALUE다', async t => {
  const sid = 'a'.repeat(16), rid = 'req-00000001', run = 'abcd1234ef';
  const good = {
    snapshot: {storeId: sid}, saveAsset: {storeId: sid, kind: 'mascot', declaration: MASCOT_DECL(), requestId: rid},
    deleteAsset: {storeId: sid, kind: 'mascot', assetId: run, expectedVersion: 1, confirmToken: 'x', requestId: rid},
    plan: {storeId: sid, preset: 'sf-cafe-15s', brief: 'x', facts: {}, requestId: rid}, render: {storeId: sid, runId: run, requestId: rid},
    reviseText: {storeId: sid, runId: run, baseVersion: 1, edits: {accent: '#FFFFFF'}, requestId: rid},
    confirmPlatformAiDisclosure: {storeId: sid, runId: run, version: 1, mp4Sha256: 'a'.repeat(64), requestId: rid},
    exportVideo: {storeId: sid, runId: run, version: 1, requestId: rid}, exportBenchmarkDraft: {storeId: sid, runId: run, requestId: rid},
    cancel: {storeId: sid, runId: run, requestId: rid}, wipe: {storeId: sid, scope: 'store', confirmToken: 'x', requestId: rid},
    dismissNotice: {storeId: sid, noticeId: '0123456789abcdef', requestId: rid},
  };
  for (const ch of CHANNELS) {
    assert.ok(checkInput(ch, good[ch]), ch + ' 정상 꼴');
    for (const k of ['path', 'filePath', 'file', 'src', 'dest', 'destination', 'folder', 'sourcePath']) assert.equal(checkInput(ch, {...good[ch], [k]: 'C:\\Users\\x\\a.png'}), null, `${ch}.${k}`);
    for (const k of ['storeId', 'runId', 'assetId']) if (good[ch][k] !== undefined) {
      for (const bad of ['C:\\Users\\x\\a.png', '../../etc/passwd', '/etc/passwd', 'ABCDEF1234', ['abcd1234ef']]) assert.equal(checkInput(ch, {...good[ch], [k]: bad}), null, `${ch}.${k}=${bad}`);
    }
  }
  assert.equal(checkInput('media', {storeId: sid, kind: 'video', runId: run}) !== null, true);
  assert.equal(checkInput('media', {storeId: sid, kind: 'video', runId: run, path: 'C:\\x.mp4'}), null);
  assert.equal(checkInput('media', {storeId: sid, kind: 'asset', assetId: '..\\..\\x'}), null);
  const h = harness(t);
  assert.deepEqual(await h.host.saveAsset({storeId: h.storeId, kind: 'mascot', declaration: MASCOT_DECL(), requestId: 'req-pathpath', path: F.mascot || 'C:\\x.png'}), {ok: false, code: 'VALUE'});
  assert.equal(h.dialogs.opened, 0, '거절된 요청은 대화상자도 열지 않는다');
});

test('가게별 격리 · 회원 격리 · AUTH_CHANGED: 자료는 m-<memberHash>/company/<sha256(부서) 앞 16자>/ 아래에만 있고, 다른 가게 · 다른 회원에게 보이지 않는다', NEED, async t => {
  const h = harness(t);
  await ready(h);
  const idx = h.index();
  assert.equal(h.storeId, sha(Buffer.from('dept-cafe-01')).slice(0, 16));
  assert.match(h.storeId, /^[a-z0-9]{16}$/);
  for (const a of idx.assets) assert.ok(fs.existsSync(path.join(h.storeDir(), S.KIND_DIR[a.kind], a.assetId + '.' + a.ext)), a.kind);
  assert.equal(idx.assets[0].sensitivity, '업무·강점', '3단 민감도 기본값');
  for (const d of ['mascots', 'photos']) assert.ok(fs.existsSync(path.join(h.storeDir(), d)));
  const other = await h.call('snapshot', {storeId: h.storeId2});
  assert.deepEqual(other.assets, [], '다른 가게에는 자료가 없다');
  assert.equal((await h.call('snapshot', {storeId: 'f'.repeat(16)})).code, 'NOT_ALLOWED', '허용되지 않은 부서의 가게');
  // 다른 회원
  h.auth.account = {synk_user_id: 'member-b'}; h.auth.sessionGeneration = 2;
  const b = await h.call('snapshot', {storeId: h.storeId});
  assert.deepEqual(b.assets, [], '다른 회원에게 보이지 않는다');
  assert.ok(!fs.existsSync(path.join(h.userData, 'SolioShortform', 'm-' + S.memberHashOf('member-b'), 'company', h.storeId, 'mascots')));
  // 로그인 회차가 일하는 도중 바뀌면 AUTH_CHANGED
  h.auth.account = {synk_user_id: 'member-a'}; h.auth.sessionGeneration = 3;
  h.dialogs.open.push(() => { h.auth.sessionGeneration = 4; return F.mascot2; });
  assert.equal((await h.call('saveAsset', {storeId: h.storeId, kind: 'mascot', declaration: MASCOT_DECL('둘')})).code, 'AUTH_CHANGED');
  h.auth.signedIn = false;
  assert.equal((await h.call('snapshot', {})).code, 'AUTH_CHANGED');
});

test('반입 관문: 앱 userData · 저장소 문서 · 도구 폴더 · 링크 · 정션은 FORBIDDEN_ASSET_SOURCE, 매직 바이트 · 10MB · 4096 · 1,600만 화소 · 움직이는 그림을 거절한다', NEED, async t => {
  const fakeRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-repo-'));
  t.after(() => fs.rmSync(fakeRepo, {recursive: true, force: true}));
  for (const d of ['docs', 'tools', 'notes']) { fs.mkdirSync(path.join(fakeRepo, d)); fs.copyFileSync(F.mascot, path.join(fakeRepo, d, 'm.png')); }
  const h = harness(t, {repoRoot: fakeRepo});
  const inUserData = path.join(h.userData, 'm.png'); fs.copyFileSync(F.mascot, inUserData);
  const code = async (file, kind = 'mascot', decl = MASCOT_DECL()) => (await save(h, kind, file, decl)).code;
  assert.equal(await code(inUserData), 'FORBIDDEN_ASSET_SOURCE', 'userData 안');
  assert.equal(await code(path.join(fakeRepo, 'docs', 'm.png')), 'FORBIDDEN_ASSET_SOURCE', '저장소 문서 폴더');
  assert.equal(await code(path.join(fakeRepo, 'tools', 'm.png')), 'FORBIDDEN_ASSET_SOURCE', '저장소 도구 폴더');
  assert.equal(await code(path.join(DESKTOP, 'assets', 'shortform', 'SUIT-SemiBold.otf')), 'FORBIDDEN_ASSET_SOURCE', '앱 설치 트리');
  const linkDir = path.join(h.root, 'junction');
  fs.symlinkSync(path.join(fakeRepo, 'notes'), linkDir, 'junction');
  assert.equal(await code(path.join(linkDir, 'm.png')), 'FORBIDDEN_ASSET_SOURCE', '정션을 거친 경로');
  try { fs.symlinkSync(F.mascot, path.join(h.root, 'link.png'), 'file'); assert.equal(await code(path.join(h.root, 'link.png')), 'FORBIDDEN_ASSET_SOURCE', '파일 링크'); } catch (e) { if (e.code !== 'EPERM') throw e; }
  assert.equal(await code(path.join(fakeRepo, 'notes', 'm.png')), undefined, '평범한 폴더는 받는다');
  assert.equal(await code(F.fake), 'SHORTFORM_FILE_TYPE');
  assert.equal(await code(F.big), 'SHORTFORM_IMAGE_TOO_LARGE', '10MB 초과');
  assert.equal(await code(F.wide), 'SHORTFORM_IMAGE_TOO_LARGE', '4096 초과');
  assert.equal(await code(F.huge), 'SHORTFORM_IMAGE_TOO_LARGE', '4096×4096은 1,600만 화소 초과');
  assert.equal(await code(F.small), 'SHORTFORM_IMAGE_TOO_SMALL');
  assert.equal(await code(F.anim), 'SHORTFORM_IMAGE_ANIMATED', '움직이는 PNG');
  assert.equal(await code(F.bgm, 'mascot'), 'SHORTFORM_FILE_TYPE', '그림 자리에 음원');
  assert.equal(await code(F.long, 'bgm', BGM_DECL()), 'SHORTFORM_AUDIO_TOO_LONG', '60초 초과 음원');
  assert.equal(await code(F.mascot, 'bgm', BGM_DECL()), 'SHORTFORM_FILE_TYPE');
  assert.equal(await code(F.bgm, 'bgm', BGM_DECL()), undefined);
  assert.equal(await code(F.webp, 'store_photo', PHOTO_DECL()), undefined, 'WebP 정지 그림');
  // 파일을 받은 뒤에 막힌 반입은 아무것도 남기지 않는다
  const idx = h.index();
  assert.deepEqual(idx.assets.map(a => a.kind).sort(), ['bgm', 'mascot', 'store_photo']);
  assert.deepEqual(fs.readdirSync(h.storeDir()).filter(n => n.startsWith('work-')), [], '임시 반입 폴더 0건');
});

test('EXIF GPS · 기기 정보 제거 · 원본 C2PA 기록 · 권리/AI 선언(unknown은 예, 모순 거절) · 비밀값 차단', NEED, async t => {
  const h = harness(t);
  assert.ok(fs.readFileSync(F.photo).includes(Buffer.from('GPS-LAT-37.5665')), '원본에는 GPS 꼬리표가 있다');
  assert.equal(S.inspectImage(fs.readFileSync(F.photo)).hadExif, true);
  const r = await save(h, 'store_photo', F.photo, PHOTO_DECL());
  assert.equal(r.ok, true);
  const a = h.index().assets.find(x => x.assetId === r.assetId);
  const stored = fs.readFileSync(path.join(h.storeDir(), 'photos', a.assetId + '.jpg'));
  assert.ok(!stored.includes(Buffer.from('GPS-LAT')) && !stored.includes(Buffer.from('Exif')) && !stored.includes(Buffer.from('PHONE-X')), '저장본에 EXIF · GPS · 기기 정보가 없다');
  assert.equal(S.inspectImage(stored).hadExif, false);
  assert.equal(a.sha256, sha(stored));
  assert.equal(a.declaration.rightsConfirmed, true);
  assert.equal(a.declaration.rightsConfirmedAt, h.clock.t, '권리 확인 시각');
  assert.equal(a.sourceHadC2pa, false);
  const c = await save(h, 'store_photo', F.c2pa, PHOTO_DECL());
  assert.equal(c.sourceHadC2pa, true, '원본에 C2PA가 있었음을 기록한다');
  assert.equal((await save(h, 'mascot', F.mascot, MASCOT_DECL('콩', {assetStyle: 'realistic_ai_synthetic', aiGenerated: 'no'}))).code, 'SHORTFORM_DECLARATION_CONFLICT');
  assert.equal((await save(h, 'mascot', F.mascot, MASCOT_DECL('콩', {rightsConfirmed: false}))).code, 'SHORTFORM_RIGHTS_REQUIRED');
  assert.equal((await save(h, 'mascot', F.mascot, MASCOT_DECL('sk-ant-' + 'a'.repeat(30)))).code, 'VALUE', '비밀값 꼴 이름');
  assert.equal((await h.call('saveAsset', {storeId: h.storeId, kind: 'mascot', declaration: {...MASCOT_DECL(), extra: 1}})).code, 'VALUE');
  assert.equal(h.dialogs.opened, 2, '선언이 틀리면 대화상자를 열지 않는다');
  // unknown은 안전 측 예로 판정한다
  const asset = (decl, kind = 'store_photo') => ({kind, declaration: decl});
  assert.equal(S.aiYes(asset({aiGenerated: 'unknown'})), true);
  assert.equal(S.realisticYes(asset({aiGenerated: 'yes', realistic: 'unknown', assetStyle: 'stylized_character', containsHumanFace: false})), true);
  assert.equal(S.realisticYes(asset({aiGenerated: 'no', realistic: 'yes', assetStyle: 'real_photo', containsHumanFace: true})), false, '비AI 실사 사진은 합성으로 보지 않는다');
  assert.equal(S.realisticYes(asset({aiGenerated: 'yes', realistic: 'no', assetStyle: 'stylized_character', containsHumanFace: true})), true, '얼굴이 보이는 AI 그림');
  assert.equal(S.realisticYes(asset({aiGenerated: 'yes'}, 'bgm')), false, '음원은 실사 합성에 넣지 않는다');
  // 마스코트 10개 · 각 4컷
  for (let i = 0; i < 4; i++) assert.equal((await save(h, 'mascot', F.mascot, MASCOT_DECL('하나'))).ok, true);
  assert.equal((await save(h, 'mascot', F.mascot, MASCOT_DECL('하나'))).code, 'SHORTFORM_ASSET_LIMIT', '마스코트마다 4컷');
  const st = S.createShortformStore({userData: h.userData});
  assert.equal(st.limits.mascots, 10);
});

/* ════════════ 3. 계획 ════════════ */

test('계획: 매장 사진 1장(서로 다른 SHA-256) + 사실 2종이 없으면 INSUFFICIENT_STORE_ASSETS, 마스코트가 없으면 기본 마스코트 없이 막는다', NEED, async t => {
  const h = harness(t);
  const plan = over => h.call('plan', {storeId: h.storeId, preset: 'sf-cafe-15s', brief: '새 메뉴 소식', facts: FACTS, brand: BRAND, ...over});
  assert.equal((await plan()).code, 'SHORTFORM_MASCOT_REQUIRED');
  await save(h, 'mascot', F.mascot, MASCOT_DECL());
  assert.equal((await plan()).code, 'INSUFFICIENT_STORE_ASSETS', '매장 사진 없음');
  await save(h, 'store_photo', F.photo2, PHOTO_DECL());
  assert.equal((await plan({facts: {menuName: '딸기 라떼'}})).code, 'INSUFFICIENT_STORE_ASSETS', '사실 1종');
  assert.equal((await plan({facts: {menuName: '딸기 라떼', price: ' 1 '}})).code, 'INSUFFICIENT_STORE_ASSETS', '2자 미만 사실은 세지 않는다');
  assert.equal((await plan({brand: undefined})).code, 'SHORTFORM_BRAND_REQUIRED', '확정 키트도 직접 입력도 없다');
  assert.equal((await plan({brand: {brandName: 'x'.repeat(41), primary: '#000000', secondary: '#FFFFFF'}})).code, 'SHORTFORM_BRAND_REQUIRED', '가게명 40자 초과');
  assert.equal((await plan({brief: 'ghp_' + 'a'.repeat(30)})).code, 'SECRET_IN_BRIEF');
  assert.equal((await plan({brief: 'x'.repeat(301)})).code, 'VALUE', '한 줄 소개 300자 초과');
  assert.equal((await plan({adapter: 'creatify-api'})).code, 'ADAPTER_DISABLED');
  const ok = await plan();
  assert.equal(ok.ok, true);
  // 같은 사진을 두 번 넣어도 고유 사진은 1장이다
  const assets = [{assetId: 'mascot0001', kind: 'mascot', sha256: 'a'.repeat(64)}, {assetId: 'photo00001', kind: 'store_photo', sha256: 'b'.repeat(64)}, {assetId: 'photo00002', kind: 'store_photo', sha256: 'b'.repeat(64)}];
  const p = P.buildPlan({preset: 'sf-event-15s', brief: '시즌 이벤트', facts: FACTS, brand: P.brandFromManual(BRAND), assets});
  assert.equal(p.usedStoreAssets.photos.length, 1);
  assert.ok(p.usedStoreAssets.facts.length >= 2, '노출 사실 2종 이상');
});

test('계획 산술: 최소 2장(마스코트 1 + 매장 사진 1) + 그래픽 끝 장면 1컷(90~105)으로 5 · 6 · 7컷 모두 정확히 30fps 450프레임, 컷당 54~105, 주 배경 180 이하, 인접 중복 0', () => {
  const assets = [{assetId: 'mascot0001', kind: 'mascot', sha256: 'a'.repeat(64)}, {assetId: 'photo00001', kind: 'store_photo', sha256: 'b'.repeat(64)}];
  const brand = P.brandFromManual(BRAND);
  const seen = new Set();
  for (const preset of P.PRESET_IDS) {
    for (const brief of ['짧은 소개', '겨울 한정 딸기 라떼가 새로 나왔어요 많이 와 주세요', '점심 특가 이벤트']) {
      const plan = P.buildPlan({preset, brief, facts: FACTS, brand, assets});
      seen.add(plan.cuts.length);
      assert.equal(plan.fps, 30);
      assert.equal(plan.cuts.reduce((a, c) => a + c.frames, 0), 450, preset);
      assert.ok(plan.cuts.length >= 5 && plan.cuts.length <= 7);
      for (const c of plan.cuts) assert.ok(c.frames >= 54 && c.frames <= 105, `${preset} 컷 ${c.index} ${c.frames}`);
      const end = plan.cuts.at(-1);
      assert.equal(end.kind, 'endcard'); assert.ok(end.frames >= 90 && end.frames <= 105);
      for (let i = 1; i < plan.cuts.length; i++) assert.notEqual(plan.cuts[i].primaryVisualId, plan.cuts[i - 1].primaryVisualId);
      const per = {};
      for (const c of plan.cuts.slice(0, -1)) per[c.primaryVisualId] = (per[c.primaryVisualId] || 0) + c.frames;
      assert.ok(Object.values(per).every(v => v <= 180), JSON.stringify(per));
      assert.ok(plan.stickerFrames > 0, '마스코트 스티커는 주 배경과 따로 센다');
      assert.equal(plan.aiCopyAdopted, false);
    }
  }
  assert.deepEqual([...seen].sort(), [5, 6, 7]);
  // 6컷(내용 5컷)처럼 같은 배경이 3번 서도 주 배경 180 상한 안에서 450을 맞춘다
  const al = P.allocateFrames([{visualId: 'm', minFrames: 54}, {visualId: 'p', minFrames: 54}, {visualId: 'm', minFrames: 54}, {visualId: 'p', minFrames: 54}, {visualId: 'm', minFrames: 54}]);
  assert.equal(al.frames.reduce((a, b) => a + b, 0) + al.endFrames, 450);
});

test('계획 검사(GE13): 컷 경계를 넘는 같은 화면 정지는 60+60=120 정상 통과, 60+61=121 차단(SHORTFORM_STATIC_FREEZE), 인접 같은 주 배경은 따로 막는다', () => {
  const cap = {lines: ['같은 화면'], fontSize: 64, box: {x: 300, y: 1180, w: 300, h: 100}, factKeys: []};
  const mk = (a, b, sameId = false) => {
    const rest = 450 - 90 - a - b, x = Math.floor(rest / 3);
    return {fps: 30, cuts: [
      {kind: 'content', primaryVisualId: 'p1', visualKind: 'store_photo', visualSha256: 'b', frames: a, caption: {...cap, factKeys: ['menuName']}},
      {kind: 'content', primaryVisualId: sameId ? 'p1' : 'p1b', visualKind: 'store_photo', visualSha256: 'b', frames: b, caption: {...cap, factKeys: ['price']}},
      {kind: 'content', primaryVisualId: 'm1', visualKind: 'mascot', visualSha256: 'm', frames: rest - 2 * x, caption: {...cap, lines: ['다른 화면 하나']}},
      {kind: 'content', primaryVisualId: 'p2', visualKind: 'store_photo', visualSha256: 'c', frames: x, caption: {...cap, lines: ['또 다른 화면']}},
      {kind: 'content', primaryVisualId: 'm2', visualKind: 'mascot', visualSha256: 'n', frames: x, caption: {...cap, lines: ['세 번째 화면']}},
      {kind: 'endcard', primaryVisualId: 'endcard', visualKind: 'endcard', frames: 90, caption: {...cap, lines: ['끝']}, title: {lines: ['콩카페'], fontSize: 76, box: {x: 380, y: 640, w: 230, h: 147}}}]};
  };
  const codeOf = plan => { try { P.validateStoryboard(plan); return 'OK'; } catch (e) { return e.code + (e.rule ? ':' + e.rule : ''); } };
  assert.equal(codeOf(mk(60, 60)), 'OK', '같은 그림을 다른 ID로 둔 120프레임 정지는 정상 통과');
  assert.equal(codeOf(mk(61, 60)), 'SHORTFORM_STATIC_FREEZE', '121프레임 정지는 차단');
  assert.equal(codeOf(mk(60, 61)), 'SHORTFORM_STATIC_FREEZE', '121프레임 정지는 차단(뒤 컷이 긴 경우)');
  assert.equal(codeOf(mk(60, 60, true)), 'SHORTFORM_PLAN_INVALID:consecutivePrimaryCuts', '인접 같은 주 배경 ID는 따로 막는다');
});

test('자막 안전 영역: 번들 OFL 글꼴의 실제 폭으로 x 65~920 · y 269~1428 안을 계산하고, 넘으면 한 단계 줄이며 그래도 넘으면 SHORTFORM_SUBTITLE_OVERFLOW', () => {
  const font = P.loadFont();
  assert.equal(font.unitsPerEm, 1000);
  assert.ok(P.textWidth('가', 64) > 40 && P.textWidth('가', 64) < 70, '한글 한 글자 폭은 글꼴에서 잰다');
  assert.ok(P.textWidth('iiii', 64) < P.textWidth('WWWW', 64), '글자마다 폭이 다르다');
  const fit = P.fitCaption('가나다라마바사아자차카타파하');
  assert.equal(fit.lines.length, 1);
  assert.ok(fit.box.x >= 65 && fit.box.x + fit.box.w <= 920 && fit.box.w <= 855 && fit.box.y >= 269 && fit.box.y + fit.box.h <= 1428, JSON.stringify(fit.box));
  assert.ok(Math.abs(fit.box.x + fit.box.w / 2 - 492) <= 1, '중심 x=492');
  const wide = P.fitCaption('@@@@@@@@@@@@@@');
  assert.equal(wide.fontSize, 54, '넘으면 한 단계 줄인다');
  assert.throws(() => P.fitCaption('가나다라마바사아자차카타파하 가나다라마바사아자차카타파하 가나다'), e => e.code === 'SHORTFORM_SUBTITLE_OVERFLOW', '3줄');
  assert.throws(() => P.fitCaption('WWWWWWWWWWWWWW'), e => e.code === 'SHORTFORM_SUBTITLE_OVERFLOW', '줄여도 넘친다');
  assert.equal(P.captionMinFrames('가'.repeat(26)), 60, '초당 13글자');
  assert.equal(P.captionMinFrames('가'), 54);
  assert.deepEqual(P.wrapLines('겨울 한정 딸기 라떼가 새로 나왔어요', 14, 2), ['겨울 한정 딸기 라떼가', '새로 나왔어요']);
});

test('비용 상한: 정수 센트 249 · 250 통과, 251 · 정수 아님 · 음수 · 누적 초과는 확인 우회 없이 SHORTFORM_COST_LIMIT, 외부 어댑터 실행은 ADAPTER_DISABLED', () => {
  assert.equal(P.assertCost(249), 249);
  assert.equal(P.assertCost(250), 250);
  for (const v of [251, 249.5, -1, NaN, Infinity, '10', null, Number.MAX_SAFE_INTEGER + 2]) assert.throws(() => P.assertCost(v), e => e.code === 'SHORTFORM_COST_LIMIT', String(v));
  assert.equal(P.addCost(200, 50), 250);
  assert.throws(() => P.addCost(200, 51), e => e.code === 'SHORTFORM_COST_LIMIT', '누적 251');
  assert.throws(() => P.addCost(251, 0), e => e.code === 'SHORTFORM_COST_LIMIT');
  assert.deepEqual(P.estimateAdapter('creatify-api'), {adapter: 'creatify-api', cents: 120, enabled: false}, '견적은 허용');
  assert.throws(() => P.assertAdapter('creatify-api'), e => e.code === 'ADAPTER_DISABLED');
  assert.throws(() => P.assertAdapter('heygen-api'), e => e.code === 'ADAPTER_DISABLED');
  assert.equal(P.assertAdapter('local-ffmpeg').cents, 0);
});

test('비용 상한: 렌더 진입과 컷 반복에서도 누적 센트가 251이면 굽지 않고 SHORTFORM_COST_LIMIT', NEED, async t => {
  const h = harness(t);
  await ready(h);
  const p = await planOk(h);
  const idx = h.index();
  idx.runs.find(r => r.runId === p.runId).totalCents = 251;
  fs.writeFileSync(path.join(h.storeDir(), 'index.json'), JSON.stringify(idx));
  assert.equal((await h.call('render', {storeId: h.storeId, runId: p.runId})).code, 'SHORTFORM_COST_LIMIT');
  assert.equal(fs.existsSync(path.join(h.storeDir(), 'runs', p.runId, 'output.mp4')), false);
  let checks = 0;
  const plan = runRow(h, p.runId).plan;
  const work = fs.mkdtempSync(path.join(h.root, 'w-'));
  await assert.rejects(R.composeVideo(sharedFf(), {workDir: work, plan, assetFile: () => ({path: F.mascot, sha256: sha(fs.readFileSync(F.mascot)), ext: 'png'}), bgm: null, deadline: Date.now() + 60000,
    costCheck: () => { if (++checks === 2) P.assertCost(251); }}), e => e.code === 'SHORTFORM_COST_LIMIT', '컷 반복 중 누적 초과');
});

/* ── 멈춤 지점 도우미 ── */
function pause(obj, name) {
  const started = deferred(), gate = deferred();
  let hits = 0;
  obj[name] = async arg => { hits += 1; if (hits > 1) return undefined; started.resolve(arg); await gate.p; return undefined; };
  return {started: started.p, release: () => gate.resolve(), off: () => { delete obj[name]; gate.resolve(); }};
}
const settled = async (p, ms = 400) => { let done = false; p.then(() => { done = true; }, () => { done = true; }); await new Promise(r => setTimeout(r, ms)); return done; };
const ffprobeJson = file => JSON.parse(execFileSync(FFPROBE, ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_type,codec_name,width,height,pix_fmt,r_frame_rate,nb_read_frames,color_primaries,color_transfer,color_space:format=duration', '-of', 'json', file], {encoding: 'utf8'}));
const loudnessOf = file => { const r = require('node:child_process').spawnSync(FFMPEG, ['-hide_banner', '-i', file, '-af', 'loudnorm=I=-14.5:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'], {encoding: 'utf8'}); return R.parseLoudnorm(r.stderr); };

/* ════════════ 4. 실제 FFmpeg 합성 ════════════ */

test('실제 합성: 특수문자 10종(:\'\\%[]{};,) 자막이 필터 문자열에 들어가지 않고 파일로만 읽혀 30fps 450프레임 · H.264 · yuv420p · BT.709 · faststart · 무음 silent로 굽힌다', NEED, async t => {
  const seen = [];
  const spy = R.createFfmpeg({ffmpegPath: FFMPEG, ffprobePath: FFPROBE, pins: {ffmpeg: sha(fs.readFileSync(FFMPEG)), ffprobe: sha(fs.readFileSync(FFPROBE))}, licenses: ['GPL', 'LGPL'],
    onRun: (file, args) => { if (!/ffprobe/i.test(path.basename(file))) seen.push(args); }});
  t.after(() => spy.killAll());
  const h = harness(t, {ff: spy});
  await ready(h);
  const SPECIAL = ":'\\%[]{};,";
  const v = await makeVideo(h, {brief: `특수 ${SPECIAL} 시험`, facts: {menuName: `라떼${SPECIAL}`.slice(0, 14), price: '5,500원', feature: '창가 {자리}; 넓음'}});
  assert.equal(v.version, 1);
  const file = path.join(h.storeDir(), 'runs', v.runId, 'output.mp4');
  const j = ffprobeJson(file);
  const vs = j.streams.find(s => s.codec_type === 'video'), as = j.streams.find(s => s.codec_type === 'audio');
  assert.deepEqual([vs.width, vs.height, vs.codec_name, vs.pix_fmt, vs.r_frame_rate, Number(vs.nb_read_frames), vs.color_primaries, vs.color_transfer, vs.color_space],
    [1080, 1920, 'h264', 'yuv420p', '30/1', 450, 'bt709', 'bt709', 'bt709']);
  assert.equal(as.codec_name, 'aac');
  assert.ok(Math.abs(Number(j.format.duration) - 15) < 0.1, j.format.duration);
  assert.equal(R.isFaststart(fs.readFileSync(file)), true, 'moov가 mdat보다 앞');
  assert.equal(v.manifest.audio.mode, 'silent');
  assert.equal(v.manifest.video.frames, 450);
  assert.equal(v.manifest.mp4Sha256, sha(fs.readFileSync(file)));
  assert.ok(fs.existsSync(path.join(h.storeDir(), 'runs', v.runId, 'preview-strip.jpg')));
  const strip = S.inspectImage(fs.readFileSync(path.join(h.storeDir(), 'runs', v.runId, 'preview-strip.jpg')));
  assert.deepEqual([strip.width, strip.height], [1080, 384], '5칸 미리보기');
  // 사용자 글자는 어떤 FFmpeg 인자에도 들어가지 않는다(자막은 cut_N.txt를 상대 경로로 읽는다)
  const flat = seen.flat().join('\n');
  assert.ok(!flat.includes('특수') && !flat.includes('라떼') && !flat.includes('창가') && !flat.includes('콩카페'), '사용자 글자 보간 0건');
  assert.ok(seen.length > 0, 'FFmpeg 호출을 보았다');
  for (const a of seen) {
    assert.ok(a.includes('-nostdin'), '-nostdin: ' + a.join(' ').slice(0, 200));
    a.forEach((x, i) => { if (x === '-i') assert.deepEqual([a[i - 2], a[i - 1]], ['-protocol_whitelist', 'file'], '-i 앞 protocol_whitelist: ' + a.slice(Math.max(0, i - 3), i + 2).join(' ')); });
  }
  assert.ok(seen.some(a => a.join(' ').includes('textfile=cut_0.txt:expansion=none')));
  assert.ok(seen.every(a => !a.join(' ').match(/[A-Za-z]:\\/)), '절대 경로 0건(상대 경로만)');
  // 같은 계획을 임시 폴더에 다시 그려 cut_N.txt가 UTF-8 LF 원문 그대로인지 본다
  const plan = runRow(h, v.runId).plan;
  const work = fs.mkdtempSync(path.join(h.root, 'w-'));
  const assets = Object.fromEntries(h.index().assets.map(a => [a.assetId, {path: path.join(h.storeDir(), S.KIND_DIR[a.kind], a.assetId + '.' + a.ext), sha256: a.sha256, ext: a.ext}]));
  await R.composeVideo(sharedFf(), {workDir: work, plan, assetFile: id => assets[id], bgm: null, deadline: Date.now() + 120000});
  const cut0 = fs.readFileSync(path.join(work, 'cut_0.txt'), 'utf8');
  assert.equal(cut0, plan.cuts[0].caption.lines.join('\n'));
  assert.ok(cut0.includes(SPECIAL.slice(0, 6)), '특수문자가 그대로 파일에 있다: ' + JSON.stringify(cut0));
  const allCuts = fs.readdirSync(work).filter(n => /^cut_\d+\.txt$/.test(n)).map(n => fs.readFileSync(path.join(work, n), 'utf8')).join('\n');
  for (const ch of SPECIAL) assert.ok(allCuts.includes(ch), '특수문자 ' + JSON.stringify(ch) + '가 실제 cut_*.txt에 있다');
  assert.ok(!cut0.includes('\r'));
  assert.ok(fs.existsSync(path.join(work, 'font.otf')), '번들 글꼴을 임시 폴더로 복사해 상대 경로로 쓴다');
});

test('실제 합성: 유음 배경 음악은 2패스 loudnorm으로 -14.5 ±1 LU, 너무 조용한 음악은 silent로 바꾼다', NEED, async t => {
  const h = harness(t);
  await ready(h);
  const m = await save(h, 'bgm', F.bgm, BGM_DECL());
  const v = await makeVideo(h, {bgmAssetId: m.assetId});
  assert.equal(v.manifest.audio.mode, 'music');
  assert.ok(Math.abs(v.manifest.audio.measuredI - (-14.5)) <= 1, '기록값 ' + v.manifest.audio.measuredI);
  const got = loudnessOf(path.join(h.storeDir(), 'runs', v.runId, 'output.mp4'));
  assert.ok(Math.abs(got.input_i - (-14.5)) <= 1, '실측 ' + got.input_i);
  const q = await save(h, 'bgm', F.quiet, BGM_DECL());
  const s = await makeVideo(h, {bgmAssetId: q.assetId});
  assert.equal(s.manifest.audio.mode, 'silent', '-60 이하는 loudnorm 없이 무음');
});

test('자원 한도: 동시 합성 1건(SHORTFORM_BUSY) · 임시 512MiB(RESOURCE_LIMIT) · 120초(RENDER_TIMEOUT) · 취소 때 프로세스 트리 종료와 임시 폴더 정리 · 고정 바이너리 검증(SHORTFORM_FFMPEG_MISSING)', NEED, async t => {
  const h = harness(t);
  await ready(h);
  const a = await planOk(h), b = await planOk(h);
  const hold = pause(h.hooks, 'beforeCompose');
  const first = h.call('render', {storeId: h.storeId, runId: a.runId});
  await hold.started;
  assert.equal((await h.call('render', {storeId: h.storeId, runId: b.runId})).code, 'SHORTFORM_BUSY');
  assert.equal(h.host.ops.isBusy(), true, '만드는 동안 앱을 저절로 끄지 않게 본체가 묻는다(main.cjs officeAtWork)');
  hold.off();
  assert.equal((await first).ok, true);
  assert.equal(h.host.ops.isBusy(), false);
  // 취소: FFmpeg가 도는 중에 그만두면 트리를 끝내고 임시 폴더를 지운다
  const r = h.call('render', {storeId: h.storeId, runId: b.runId});
  for (let i = 0; i < 200 && sharedFf().count() === 0; i++) await tick();
  assert.ok(sharedFf().count() > 0, 'FFmpeg가 돌고 있다');
  const c = await h.call('cancel', {storeId: h.storeId, runId: b.runId});
  assert.equal(c.ok, true);
  assert.equal((await r).code, 'SHORTFORM_CANCELLED');
  assert.equal(sharedFf().count(), 0, '자식 프로세스 0');
  assert.equal(runRow(h, b.runId).status, 'cancelled');
  assert.deepEqual(fs.readdirSync(path.join(h.storeDir(), 'runs', b.runId)).filter(n => n.startsWith('work-')), [], '임시 폴더 정리');
  assert.equal((await h.call('cancel', {storeId: h.storeId, runId: a.runId})).code, 'SHORTFORM_NOT_CANCELLABLE');
  const plan = runRow(h, a.runId).plan;
  const assets = Object.fromEntries(h.index().assets.map(x => [x.assetId, {path: path.join(h.storeDir(), S.KIND_DIR[x.kind], x.assetId + '.' + x.ext), sha256: x.sha256, ext: x.ext}]));
  const w1 = fs.mkdtempSync(path.join(h.root, 'w-'));
  await assert.rejects(R.composeVideo(sharedFf(), {workDir: w1, plan, assetFile: id => assets[id], bgm: null, deadline: Date.now() + 120000, tempLimit: 1000}), e => e.code === 'RESOURCE_LIMIT');
  const w2 = fs.mkdtempSync(path.join(h.root, 'w-'));
  await assert.rejects(R.composeVideo(sharedFf(), {workDir: w2, plan, assetFile: id => assets[id], bgm: null, deadline: Date.now() + 300}), e => e.code === 'RENDER_TIMEOUT');
  assert.equal(R.RENDER_MS, 120000); assert.equal(R.TEMP_LIMIT, 512 * 1024 * 1024);
  const bad = R.createFfmpeg({ffmpegPath: FFMPEG, ffprobePath: FFPROBE, pins: {ffmpeg: 'a'.repeat(64), ffprobe: 'b'.repeat(64)}, licenses: ['GPL']});
  await assert.rejects(bad.verify(), e => e.code === 'SHORTFORM_FFMPEG_MISSING', 'SHA-256 고정값이 다르면 쓰지 않는다');
  await assert.rejects(R.createFfmpeg({ffmpegPath: 'ffmpeg', ffprobePath: 'ffprobe', pins: {}}).verify(), e => e.code === 'SHORTFORM_FFMPEG_MISSING', 'PATH 이름은 받지 않는다');
  const lgplOnly = R.createFfmpeg({ffmpegPath: FFMPEG, ffprobePath: FFPROBE, pins: {ffmpeg: sha(fs.readFileSync(FFMPEG)), ffprobe: sha(fs.readFileSync(FFPROBE))}, licenses: ['LGPL']});
  const lic = (await sharedFf().verify()).license;
  if (lic === 'GPL') await assert.rejects(lgplOnly.verify(), e => e.code === 'SHORTFORM_FFMPEG_MISSING', '허용하지 않은 라이선스 표기');
  const missing = harness(t, {ff: R.createFfmpeg({})});
  assert.equal((await save(missing, 'mascot', F.mascot, MASCOT_DECL())).code, 'SHORTFORM_FFMPEG_MISSING');
});

/* ════════════ 5. AI 표시 7케이스 ════════════ */

/* MP4 꼴 버퍼에 C2PA uuid 상자를 붙인다. hashOk면 uuid 상자를 뺀 바이트의 SHA-256을 c2pa.hash.bmff에 넣는다 */
function withUuid(mp4, {hashOk = true, aiClaim = true} = {}) {
  const digest = hashOk ? crypto.createHash('sha256').update(mp4).digest() : Buffer.alloc(32, 0xff);
  const body = Buffer.concat([Buffer.from(R.C2PA_UUID, 'hex'), Buffer.from([0, 0, 0, 0]), Buffer.from('manifest\0', 'latin1'), Buffer.alloc(8), c2paStore(digest, aiClaim)]);
  return Buffer.concat([mp4, box('uuid', body)]);
}
/* 구조 없이 낱말만 적은 가짜(평문 스푸핑) */
const spoofUuid = (mp4, text) => Buffer.concat([mp4, box('uuid', Buffer.from(R.C2PA_UUID, 'hex'), Buffer.from(text, 'latin1'))]);
test('AI 표시 7케이스: C2PA 존재와 유효 AI 주장을 따로 재고 c2paAiLabelCompliant를 항진 없이 판정한다(AI 없음 · unknown · 유효 C2PA 비AI주장 · 무효 C2PA · 유효 C2PA AI주장 · 현재 해시 확인 · 글자 고치기 재초기화)', NEED, async t => {
  const mp4 = Buffer.concat([box('ftyp', Buffer.from('isom0000')), box('moov', Buffer.alloc(16)), box('mdat', Buffer.alloc(64, 7))]);
  assert.deepEqual(R.inspectC2pa(mp4), {c2paPresent: false, validAiClaim: false});
  const aiAsset = [{kind: 'store_photo', declaration: {aiGenerated: 'yes', realistic: 'no', assetStyle: 'stylized_character', containsHumanFace: false}}];
  const d = (buf, ack = null) => R.disclosureOf({usedAssets: aiAsset, aiCopyAdopted: false, c2pa: R.inspectC2pa(buf), ack, mp4Sha256: sha(buf)});
  // ③ 유효 C2PA · AI 주장 없음 → false
  const c3 = d(withUuid(mp4, {aiClaim: false}));
  assert.deepEqual([c3.tiktok.c2paPresent, c3.tiktok.validAiClaim, c3.tiktok.manualToggleState, c3.c2paAiLabelCompliant], [true, false, 'required', false]);
  // ④ 무효 C2PA(해시 결합 불일치) → false
  const c4 = d(withUuid(mp4, {hashOk: false}));
  assert.deepEqual([c4.tiktok.c2paPresent, c4.tiktok.validAiClaim, c4.c2paAiLabelCompliant], [true, false, false]);
  // ⑤ 유효 C2PA · AI 주장 → true(수동 표시 불필요)
  const c5 = d(withUuid(mp4));
  assert.deepEqual([c5.tiktok.validAiClaim, c5.tiktok.manualAiToggleRequired, c5.tiktok.manualToggleState, c5.c2paAiLabelCompliant], [true, false, 'not_needed', true]);
  // 확인 기록은 지금 해시에만 묶인다
  // 평문 스푸핑과 상자 밖 64자 hex만 적은 가짜는 유효 AI 주장이 아니다
  assert.equal(R.inspectC2pa(spoofUuid(mp4, 'jumbjumdc2pa manifest c2pa.hash.bmff hash ' + sha(mp4) + ' digitalSourceType trainedAlgorithmicMedia')).validAiClaim, false, '평문 스푸핑');
  assert.equal(R.inspectC2pa(Buffer.concat([withUuid(mp4, {hashOk: false}), Buffer.from(sha(mp4), 'latin1')])).validAiClaim, false, '상자 밖 hex');
  const stale = d(withUuid(mp4, {aiClaim: false}), {sha256: 'a'.repeat(64), at: 1});
  assert.equal(stale.c2paAiLabelCompliant, false, '다른 해시의 확인은 쓰지 않는다');

  // ① AI 없음 + 글자 고치기 뒤에도 true / not_needed
  const h1 = harness(t);
  await ready(h1);
  const v1 = await makeVideo(h1);
  assert.deepEqual([v1.manifest.anyAiGenerated, v1.manifest.tiktok.manualToggleState, v1.manifest.c2paAiLabelCompliant, v1.manifest.youtube.madeWithAi, v1.manifest.instagram.isAiGenerated],
    [false, 'not_needed', true, false, false]);
  assert.deepEqual([v1.manifest.tiktok.c2paPresent, v1.manifest.tiktok.validAiClaim], [false, false], '로컬 합성 결과에는 C2PA가 없다(실측)');
  assert.equal(v1.manifest.instagram.realisticSynthetic, false, '비AI 실사 사진은 합성으로 보지 않는다');
  assert.ok(Number.isInteger(v1.manifest.youtube.uniqueStoreAssetCount) && v1.manifest.youtube.uniqueStoreAssetCount >= 3);
  const r1 = await h1.call('reviseText', {storeId: h1.storeId, runId: v1.runId, baseVersion: v1.version, edits: {accent: '#FFFFFF'}});
  assert.equal(r1.ok, true);
  assert.deepEqual([r1.manifest.tiktok.manualToggleState, r1.manifest.c2paAiLabelCompliant], ['not_needed', true]);
  // ② unknown은 AI로 본다 → required / false
  const h2 = harness(t);
  await ready(h2, {photoDecl: PHOTO_DECL({aiGenerated: 'unknown', realistic: 'unknown'})});
  const v2 = await makeVideo(h2);
  assert.deepEqual([v2.manifest.anyAiGenerated, v2.manifest.realisticSynthetic, v2.manifest.tiktok.manualAiToggleRequired, v2.manifest.tiktok.manualToggleState, v2.manifest.c2paAiLabelCompliant],
    [true, true, true, 'required', false]);
  assert.equal(runRow(h2, v2.runId).disclosure.manualToggleState, 'required', '화면과 기록이 같은 값');
  // ⑥ 지금 MP4 해시로 확인 → true, run.version과 manifest.version이 함께 오른다(MP4 바이트는 그대로)
  assert.equal((await h2.call('confirmPlatformAiDisclosure', {storeId: h2.storeId, runId: v2.runId, version: v2.version, mp4Sha256: 'a'.repeat(64)})).code, 'SHORTFORM_MANIFEST_STALE');
  assert.equal((await h2.call('confirmPlatformAiDisclosure', {storeId: h2.storeId, runId: v2.runId, version: v2.version + 5, mp4Sha256: v2.manifest.mp4Sha256})).code, 'STALE_VERSION');
  const mp4Before = sha(fs.readFileSync(path.join(h2.storeDir(), 'runs', v2.runId, 'output.mp4')));
  const c6 = await h2.call('confirmPlatformAiDisclosure', {storeId: h2.storeId, runId: v2.runId, version: v2.version, mp4Sha256: v2.manifest.mp4Sha256});
  assert.equal(c6.ok, true);
  assert.equal(c6.version, v2.version + 1);
  assert.deepEqual([c6.manifest.version, c6.manifest.tiktok.manualToggleState, c6.manifest.tiktok.acknowledgedSha256, c6.manifest.c2paAiLabelCompliant], [v2.version + 1, 'confirmed', v2.manifest.mp4Sha256, true]);
  assert.equal(sha(fs.readFileSync(path.join(h2.storeDir(), 'runs', v2.runId, 'output.mp4'))), mp4Before);
  const onDisk = JSON.parse(fs.readFileSync(path.join(h2.storeDir(), 'runs', v2.runId, 'shortform-manifest.json'), 'utf8'));
  assert.equal(onDisk.version, runRow(h2, v2.runId).version);
  // ⑦ AI 영상의 글자를 고치면 새 해시에 대해 다시 required / false
  const r7 = await h2.call('reviseText', {storeId: h2.storeId, runId: v2.runId, baseVersion: c6.version, edits: {lastPhrase: '오늘 매장에서 만나요'}});
  assert.equal(r7.ok, true);
  assert.notEqual(r7.manifest.mp4Sha256, v2.manifest.mp4Sha256);
  assert.deepEqual([r7.manifest.tiktok.manualToggleState, r7.manifest.tiktok.acknowledgedSha256, r7.manifest.c2paAiLabelCompliant], ['required', null, false]);
});

/* ════════════ 6. AI 문구 · 중복 · 글자 고치기 ════════════ */

test('로컬 기본은 외부 호출 0회, 선택형 AI 문구는 채택될 때만 aiCopyAdopted=true이고, 손으로 모두 바꾸면 aiCopyAdopted · anyAiGenerated가 함께 false가 된다(SHORTFORM_UNVERIFIED_FACT 포함)', NEED, async t => {
  const h = harness(t);
  await ready(h);
  const local = await planOk(h);
  assert.equal(h.aiCalls.length, 0, '기본 흐름은 외부 호출 0회');
  assert.equal(local.aiCopyAdopted, false);
  // 연결 실패는 로컬 문장으로 대체하고 false
  const fallback = await planOk(h, {useAiCopy: true});
  assert.equal(h.aiCalls.length, 1);
  assert.equal(fallback.aiCopyAdopted, false);
  assert.deepEqual(Object.keys(h.aiCalls[0]).sort(), ['brandName', 'brief', 'count', 'facts', 'preset'], '그림은 보내지 않는다');
  // 입력에 없는 숫자 · 가격
  h.aiCopy = () => ['겨울 신메뉴', '딸기 라떼 9,900원 특가', '5,500원이에요', '창가 자리 있어요', '오늘 들러요'];
  assert.equal((await h.call('plan', {storeId: h.storeId, preset: 'sf-cafe-15s', brief: '새 메뉴 출시', facts: FACTS, brand: BRAND, useAiCopy: true})).code, 'SHORTFORM_UNVERIFIED_FACT');
  h.aiCopy = () => ['따뜻한 겨울 신메뉴', '딸기 라떼 드셔 보세요', '한 잔 5,500원이에요', '창가 자리 있어요', '오늘 들러 주세요'];
  const p = await planOk(h, {useAiCopy: true});
  assert.equal(p.aiCopyAdopted, true);
  const r = await h.call('render', {storeId: h.storeId, runId: p.runId});
  assert.equal(r.ok, true);
  assert.deepEqual([r.manifest.aiCopyAdopted, r.manifest.anyAiGenerated, r.manifest.tiktok.manualToggleState, r.manifest.c2paAiLabelCompliant], [true, true, 'required', false], '비AI 자산이라도 AI 문구가 들어가면 AI 표시');
  assert.equal(runRow(h, p.runId).zeroEdit, true);
  // 손으로 고친 글에도 입력에 없는 숫자는 막는다 · 안전 영역도 다시 본다
  assert.equal((await h.call('reviseText', {storeId: h.storeId, runId: p.runId, baseVersion: r.version, edits: {captions: {2: '한 잔 7,700원'}}})).code, 'SHORTFORM_UNVERIFIED_FACT');
  assert.equal((await h.call('reviseText', {storeId: h.storeId, runId: p.runId, baseVersion: r.version, edits: {captions: {0: '가'.repeat(40)}}})).code, 'SHORTFORM_SUBTITLE_OVERFLOW');
  assert.equal((await h.call('reviseText', {storeId: h.storeId, runId: p.runId, baseVersion: r.version, edits: {captions: {1: '새 메뉴', 2: '새 소식', 3: '어서 오세요'}}})).code, 'INSUFFICIENT_STORE_ASSETS', '노출 사실 2종을 다시 본다');
  assert.equal((await h.call('reviseText', {storeId: h.storeId, runId: p.runId, baseVersion: r.version + 1, edits: {accent: '#FFFFFF'}})).code, 'STALE_VERSION');
  const all = await h.call('reviseText', {storeId: h.storeId, runId: p.runId, baseVersion: r.version, activeEditSeconds: 42,
    edits: {captions: {0: '겨울 소식이에요', 1: '딸기 라떼 출시', 2: '한 잔 5,500원', 3: '창가 자리 넉넉', 4: '놀러 오세요'}}});
  assert.equal(all.ok, true, JSON.stringify(all).slice(0, 300));
  assert.deepEqual([all.manifest.aiCopyAdopted, all.manifest.anyAiGenerated, all.manifest.tiktok.manualToggleState, all.manifest.c2paAiLabelCompliant], [false, false, 'not_needed', true]);
  const row = runRow(h, p.runId);
  assert.deepEqual([row.aiCopyAdopted, row.disclosure.anyAiGenerated, row.zeroEdit, row.editCount], [false, false, false, 1], '화면 요약과 기록이 같고 수정0회는 영구 false');
  assert.ok(row.humanEditSec >= 42, '활성 편집 초 + 다시 굽는 초를 더한다');
  assert.equal(row.totalCents, 0, '글자 고치기는 0센트');
});

test('SHORTFORM_DUPLICATE_STORYBOARD: 직전 완료 · 내보낸 실행과 장면 · 자막이 같으면 거절하고, 취소 · 실패와 자기 runId의 이전 판본(강조색 수정)은 빼고 센다', NEED, async t => {
  const h = harness(t);
  await ready(h);
  const a = await makeVideo(h, {brief: '첫 번째 소식이에요'});
  assert.equal((await h.call('plan', {storeId: h.storeId, preset: 'sf-cafe-15s', brief: '첫 번째 소식이에요', facts: FACTS, brand: BRAND})).code, 'SHORTFORM_DUPLICATE_STORYBOARD');
  const c = await planOk(h, {brief: '두 번째 소식이에요'});
  assert.equal((await h.call('cancel', {storeId: h.storeId, runId: c.runId})).ok, true);
  const again = await planOk(h, {brief: '두 번째 소식이에요'});
  assert.ok(again.runId, '취소한 실행은 중복으로 세지 않는다');
  const r = await h.call('reviseText', {storeId: h.storeId, runId: a.runId, baseVersion: a.version, edits: {accent: '#FFFFFF'}});
  assert.equal(r.ok, true, '자기 이전 판본과 장면 · 자막이 같아도 강조색 수정은 허용');
  const b = await h.call('render', {storeId: h.storeId, runId: again.runId});
  assert.equal(b.ok, true);
  const capA = runRow(h, a.runId).plan.cuts[0].caption.text;
  assert.equal((await h.call('reviseText', {storeId: h.storeId, runId: again.runId, baseVersion: b.version, edits: {captions: {0: capA}}})).code, 'SHORTFORM_DUPLICATE_STORYBOARD', '다른 완료 실행과 같아지는 수정');
});

/* ════════════ 7. 자산 하나 삭제 ════════════ */

test('deleteAsset: 단일 삭제 토큰은 회원 · 가게 · 종류 · 자산 · 판본 · 만료에 묶이고, 타 자산 · wipe · 만료 토큰은 SHORTFORM_CONFIRM_TOKEN_INVALID로 거절하며 무관 자산과 완성본은 보존한다', NEED_WIN, async t => {
  const h = harness(t);
  await ready(h, {photos: [F.photo, F.photo2]});
  const v = await makeVideo(h);
  let s = await h.call('snapshot', {storeId: h.storeId});
  const [p1, p2] = s.assets.filter(a => a.kind === 'store_photo');
  const mascot = s.assets.find(a => a.kind === 'mascot');
  const del = (asset, token, over = {}) => h.call('deleteAsset', {storeId: h.storeId, kind: asset.kind, assetId: asset.assetId, expectedVersion: s.rev, confirmToken: token, ...over});
  assert.equal((await del(p2, p1.deleteToken)).code, 'SHORTFORM_CONFIRM_TOKEN_INVALID', '다른 자산의 토큰');
  assert.equal((await del(p2, s.wipeTokens.store)).code, 'SHORTFORM_CONFIRM_TOKEN_INVALID', '통째 삭제 토큰');
  assert.equal((await del(p2, p2.deleteToken, {kind: 'mascot'})).code, 'SHORTFORM_CONFIRM_TOKEN_INVALID', '종류가 다름');
  assert.equal((await del(p2, p2.deleteToken, {expectedVersion: s.rev + 1})).code, 'SHORTFORM_CONFIRM_TOKEN_INVALID', '판본이 다름');
  h.clock.t += 6 * 60 * 1000;
  assert.equal((await del(p2, p2.deleteToken)).code, 'SHORTFORM_CONFIRM_TOKEN_INVALID', '만료');
  assert.equal(h.index().assets.length, 3, '거절된 삭제는 자산을 보존한다');
  s = await h.call('snapshot', {storeId: h.storeId});
  const p2b = s.assets.find(a => a.assetId === p2.assetId);
  const ok = await h.call('deleteAsset', {storeId: h.storeId, kind: 'store_photo', assetId: p2b.assetId, expectedVersion: s.rev, confirmToken: p2b.deleteToken});
  assert.equal(ok.ok, true);
  assert.deepEqual(h.index().assets.map(a => a.assetId).sort(), [mascot.assetId, p1.assetId].sort(), '그 자산 하나만');
  assert.ok(!fs.existsSync(path.join(h.storeDir(), 'photos', p2.assetId + '.jpg')));
  assert.ok(fs.existsSync(path.join(h.storeDir(), 'runs', v.runId, 'output.mp4')), '완성본 보존');
  // 지운 자산을 쓴 완성본: 저장은 되고 글자 고치기는 막힌다
  h.dialogs.save.push(path.join(h.out, 'kept.mp4'));
  const exp = await h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version});
  assert.equal(exp.ok, true, JSON.stringify(exp));
  assert.equal((await h.call('reviseText', {storeId: h.storeId, runId: v.runId, baseVersion: v.version, edits: {accent: '#FFFFFF'}})).code, 'SHORTFORM_ASSET_DELETED');
  // 진행 중인 합성이 그 자산을 쓰면 그 합성만 취소한다
  const w = await planOk(h);
  const hold = pause(h.hooks, 'beforeCompose');
  const going = h.call('render', {storeId: h.storeId, runId: w.runId});
  await hold.started;
  s = await h.call('snapshot', {storeId: h.storeId});
  const p1b = s.assets.find(a => a.assetId === p1.assetId);
  // deleteAsset은 beforeCompose에 멈춘 합성을 기다리지 않고 취소한 뒤 바로 지우므로, 삭제를 끝까지 받은 다음에 멈춤을 푼다(시간 경합 없음)
  const d2 = await h.call('deleteAsset', {storeId: h.storeId, kind: 'store_photo', assetId: p1b.assetId, expectedVersion: s.rev, confirmToken: p1b.deleteToken});
  hold.off();
  const rr = await going;
  assert.equal(d2.ok, true, JSON.stringify(d2));
  assert.deepEqual(d2.cancelledRuns, [w.runId]);
  assert.ok(['SHORTFORM_ASSET_DELETED', 'SHORTFORM_CANCELLED'].includes(rr.code), rr.code);
  assert.equal(runRow(h, w.runId).status, 'cancelled');
  assert.equal(runRow(h, v.runId).status, 'completed', '이미 끝난 실행은 그대로');
});

/* ════════════ 8. 영상 저장 ════════════ */

test('exportVideo 정상 경로: 부모 폴더 핸들 기준 FILE_CREATE → 쓰기 · fsync → 같은 열린 핸들 3중 해시 → committed 선기록 → 원장 반영(exportedEvents runId당 1회)', NEED_WIN, async t => {
  const h = harness(t);
  await ready(h);
  const v = await makeVideo(h);
  const tamper = {};
  h.hooks.beforeCommit = async ({mp4Path, manifestPath}) => {
    // 마지막 대조 뒤 committed 기록 전까지 잠금에 협조하지 않는 쓰기 · 이름 바꾸기 · 지우기를 커널이 막는다
    for (const [k, f] of [['write', () => fs.writeFileSync(mp4Path, 'x')], ['append', () => fs.appendFileSync(manifestPath, 'x')], ['rename', () => fs.renameSync(mp4Path, mp4Path + '.x')], ['unlink', () => fs.unlinkSync(manifestPath)]]) {
      try { f(); tamper[k] = 'ALLOWED'; } catch (e) { tamper[k] = e.code; }
    }
    tamper.journal = journalOf(h, v.runId)?.phase;
  };
  h.dialogs.save.push(path.join(h.out, '우리 가게.mp4'));
  const r = await h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version});
  assert.equal(r.ok, true, JSON.stringify(r));
  for (const k of ['write', 'append', 'rename', 'unlink']) assert.notEqual(tamper[k], 'ALLOWED', '커널 잠금이 막는다: ' + k + ' ' + tamper[k]);
  assert.equal(tamper.journal, 'staging');
  assert.deepEqual(listOut(h), ['우리 가게.mp4', '우리 가게.shortform-manifest.json']);
  const mp4 = fs.readFileSync(path.join(h.out, '우리 가게.mp4'));
  const man = JSON.parse(fs.readFileSync(path.join(h.out, '우리 가게.shortform-manifest.json'), 'utf8'));
  assert.equal(sha(mp4), v.manifest.mp4Sha256);
  assert.equal(man.mp4Sha256, sha(mp4));
  assert.equal(journalOf(h, v.runId), null, '저널 정리');
  assert.deepEqual(stageDirs(h, v.runId), [], '스테이지 정리');
  const row = runRow(h, v.runId);
  assert.deepEqual([row.exportedMp4Sha256, row.exportedManifestSha256], [row.mp4Sha256, row.manifestSha256]);
  assert.equal(sha(fs.readFileSync(path.join(h.out, '우리 가게.shortform-manifest.json'))), row.manifestSha256, '고객 폴더 표시 파일의 실제 해시');
  const idx = h.index();
  assert.equal(idx.exportedEvents.filter(e => e.runId === v.runId).length, 1);
  h.dialogs.save.push(path.join(h.out, '두번째.mp4'));
  assert.equal((await h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version})).ok, true);
  assert.equal(h.index().exportedEvents.filter(e => e.runId === v.runId).length, 1, '다시 저장해도 1회');
  assert.equal((await h.call('snapshot', {storeId: h.storeId})).aggregates.exported14, 1);
  h.dialogs.save.push(null);
  assert.equal((await h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version})).code, 'SHORTFORM_EXPORT_CANCELLED');
});

test('exportVideo 차단: 앱 관리 저장소(userData의 다른 가게 포함) · 정션 부모는 FORBIDDEN_EXPORT_DESTINATION, 기존 파일 · 동시 생성은 EXPORT_TARGET_EXISTS, 1번째 열기 실패는 EXPORT_IO_ERROR(모두 내부 잔여물 · 보존 안내 0건)', NEED_WIN, async t => {
  const h = harness(t);
  await ready(h);
  await ready(h, {storeId: h.storeId2});
  const v = await makeVideo(h);
  const other = await makeVideo(h, {storeId: h.storeId2});
  const otherDir = path.join(h.storeDir(h.storeId2), 'runs', other.runId);
  const otherHash = sha(fs.readFileSync(path.join(otherDir, 'output.mp4')));
  const exp = async dest => { h.dialogs.save.push(dest); return h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version}); };
  const clean = () => { assert.deepEqual(stageDirs(h, v.runId), [], '스테이지 0'); assert.equal(journalOf(h, v.runId), null, '저널 0'); };
  assert.equal((await exp(path.join(otherDir, 'x.mp4'))).code, 'FORBIDDEN_EXPORT_DESTINATION', '다른 가게 완성본 자리');
  assert.equal((await exp(path.join(h.userData, 'x.mp4'))).code, 'FORBIDDEN_EXPORT_DESTINATION', 'userData');
  const up = await exp(path.join(path.dirname(h.userData), 'x.mp4'));
  assert.equal(up.ok, true, 'userData를 품는 위쪽 폴더(관리 루트 바깥)에 파일 하나 저장은 허용: ' + JSON.stringify(up));
  assert.ok(fs.existsSync(path.join(path.dirname(h.userData), 'x.mp4')));
  assert.equal((await exp(path.join(h.userData, 'SolioShortform', 'x.mp4'))).code, 'FORBIDDEN_EXPORT_DESTINATION', '관리 루트 안쪽');
  assert.equal(sha(fs.readFileSync(path.join(otherDir, 'output.mp4'))), otherHash, '원본 보존');
  assert.ok(!fs.existsSync(path.join(otherDir, 'x.mp4')) && !fs.existsSync(path.join(h.userData, 'x.mp4')));
  clean();
  const link = path.join(h.root, 'link-out');
  fs.symlinkSync(h.out, link, 'junction');
  assert.equal((await exp(path.join(link, 'x.mp4'))).code, 'FORBIDDEN_EXPORT_DESTINATION', '정션 부모');
  assert.deepEqual(listOut(h), []);
  clean();
  fs.writeFileSync(path.join(h.out, 'old.shortform-manifest.json'), 'customer');
  assert.equal((await exp(path.join(h.out, 'old.mp4'))).code, 'EXPORT_TARGET_EXISTS', '짝 파일 이름이 이미 있다');
  assert.equal(fs.readFileSync(path.join(h.out, 'old.shortform-manifest.json'), 'utf8'), 'customer');
  assert.ok(!fs.existsSync(path.join(h.out, 'old.mp4')), '0바이트 수정');
  clean();
  // 사전 검사 직후 다른 프로세스가 같은 이름을 만든 경합: FILE_CREATE가 EEXIST로 막는다
  h.winHooks.beforeCreate = ({nth, leaf}) => { if (leaf === 'race.mp4') fs.writeFileSync(path.join(h.out, 'race.mp4'), 'someone else'); };
  const race = await exp(path.join(h.out, 'race.mp4'));
  assert.equal(race.code, 'EXPORT_TARGET_EXISTS');
  assert.equal(race.preserved, undefined, '보존 안내 0건');
  assert.equal(fs.readFileSync(path.join(h.out, 'race.mp4'), 'utf8'), 'someone else', '기존 고객 파일 100% 보존');
  clean();
  h.winHooks.beforeCreate = ({nth, leaf}) => (leaf === 'denied.mp4' ? 'EACCES' : undefined);
  const io = await exp(path.join(h.out, 'denied.mp4'));
  assert.equal(io.code, 'EXPORT_IO_ERROR');
  assert.ok(!fs.existsSync(path.join(h.out, 'denied.mp4')));
  clean();
  delete h.winHooks.beforeCreate;
  // 실제 쓰기 금지 폴더(ACL)
  const ro = path.join(h.root, 'readonly'); fs.mkdirSync(ro);
  let acl = false;
  try { execFileSync('icacls', [ro, '/deny', '*S-1-1-0:(WD,AD)'], {stdio: 'ignore'}); acl = true; } catch { acl = false; }
  if (acl) {
    try {
      const real = await exp(path.join(ro, 'a.mp4'));
      assert.equal(real.code, 'EXPORT_IO_ERROR', '실제 EACCES');
      clean();
    } finally { try { execFileSync('icacls', [ro, '/remove:d', '*S-1-1-0'], {stdio: 'ignore'}); } catch { /* 무시 */ } }
  }
  assert.equal(h.index().exportedEvents.length, 1, '위쪽 폴더 저장 1회만 세고 실패한 저장은 세지 않는다');
});

test('exportVideo 경합: 부모 · 위쪽 폴더 이름 바꾸기 시도에도 검증된 폴더 안에만 만들고, 대화상자 중 글자 고치기 · 표시 확인 · 표시 파일 변조는 STALE_VERSION · SHORTFORM_MANIFEST_STALE(0바이트)', NEED_WIN, async t => {
  const h = harness(t);
  await ready(h, {photoDecl: PHOTO_DECL({aiGenerated: 'yes', realistic: 'no', assetStyle: 'stylized_character'})});
  let v = await makeVideo(h);
  const nest = path.join(h.out, 'a', 'b'); fs.mkdirSync(nest, {recursive: true});
  const moves = {};
  h.winHooks.afterOpenParent = () => {
    for (const [k, from, to] of [['parent', nest, nest + '-moved'], ['ancestor', path.join(h.out, 'a'), path.join(h.userData, 'stolen')]]) {
      try { fs.renameSync(from, to); moves[k] = 'MOVED'; } catch (e) { moves[k] = e.code; }
    }
  };
  h.dialogs.save.push(path.join(nest, 'safe.mp4'));
  const r = await h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version});
  delete h.winHooks.afterOpenParent;
  assert.equal(typeof moves.parent, 'string', '부모 이동 훅이 실제로 돌았다');
  assert.equal(typeof moves.ancestor, 'string', '위쪽 이동 훅이 실제로 돌았다');
  assert.notEqual(moves.parent, 'MOVED', '부모 폴더는 이름을 바꿀 수 없다(삭제 공유 없음)');
  assert.notEqual(moves.ancestor, 'MOVED', '열린 파일 위쪽 폴더도 옮길 수 없다');
  assert.match(moves.parent, /^E[A-Z]+$/); assert.match(moves.ancestor, /^E[A-Z]+$/);
  assert.equal(r.ok, true);
  assert.ok(fs.existsSync(path.join(nest, 'safe.mp4')));
  assert.ok(fs.existsSync(path.join(nest, 'safe.shortform-manifest.json')), '2번째 파일도 검증된 폴더 안에 만든다');
  assert.ok(!fs.existsSync(path.join(h.userData, 'stolen')), '관리 저장소 안 생성 0건');
  // 대화상자가 열린 사이 글자 고치기
  const exp = dest => h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version}).then(x => x);
  h.dialogs.save.push(async () => { const rr = await h.call('reviseText', {storeId: h.storeId, runId: v.runId, baseVersion: v.version, edits: {accent: '#FFFFFF'}}); assert.equal(rr.ok, true); return path.join(h.out, 'stale1.mp4'); });
  assert.equal((await exp()).code, 'STALE_VERSION');
  v = {runId: v.runId, version: runRow(h, v.runId).version};
  // MP4 바이트가 그대로인 표시 확인
  h.dialogs.save.push(async () => { const row = runRow(h, v.runId); const c = await h.call('confirmPlatformAiDisclosure', {storeId: h.storeId, runId: v.runId, version: row.version, mp4Sha256: row.mp4Sha256}); assert.equal(c.ok, true); return path.join(h.out, 'stale2.mp4'); });
  assert.equal((await exp()).code, 'STALE_VERSION');
  v = {runId: v.runId, version: runRow(h, v.runId).version};
  // 표시 파일 변조(손 확인 상태를 바꿔 해시가 달라짐)
  const mf = path.join(h.storeDir(), 'runs', v.runId, 'shortform-manifest.json');
  h.dialogs.save.push(() => { const m = JSON.parse(fs.readFileSync(mf, 'utf8')); m.tiktok.manualToggleState = 'not_needed'; fs.writeFileSync(mf, JSON.stringify(m)); return path.join(h.out, 'stale3.mp4'); });
  assert.equal((await exp()).code, 'SHORTFORM_MANIFEST_STALE');
  for (const n of ['stale1', 'stale2', 'stale3']) assert.ok(!fs.existsSync(path.join(h.out, n + '.mp4')), n + ' 고객 폴더 0바이트');
  assert.deepEqual(stageDirs(h, v.runId), [], '스테이지 0바이트');
  assert.equal((await h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version})).code, 'SHORTFORM_MANIFEST_STALE', '변조된 표시 파일은 대화상자 전에 막는다');
});

test('exportVideo 중단: 같은 runId 동시 2번째는 대화상자 없이 SHORTFORM_EXPORT_BUSY, 1번째 생성 뒤 2번째 파일 EEXIST · ENOSPC는 고객 파일 무삭제 EXPORT_INCOMPLETE', NEED_WIN, async t => {
  const h = harness(t);
  await ready(h);
  const v = await makeVideo(h);
  const exp = dest => { if (dest) h.dialogs.save.push(dest); return h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version}); };
  const hold = pause(h.hooks, 'afterFirstCreate');
  const first = exp(path.join(h.out, 'one.mp4'));
  await hold.started;
  const saved = h.dialogs.saved;
  assert.equal((await exp()).code, 'SHORTFORM_EXPORT_BUSY');
  assert.equal(h.dialogs.saved, saved, '대화상자를 열지 않는다');
  assert.equal(journalOf(h, v.runId).phase, 'staging', '살아 있는 1번째 staging 저널 보존');
  assert.equal(journalOf(h, v.runId).mp4Created, true);
  hold.off();
  assert.equal((await first).ok, true);
  for (const [code, name] of [['EEXIST', 'two'], ['ENOSPC', 'three']]) {
    h.winHooks.beforeCreate = ({nth, leaf}) => {
      if (leaf !== name + '.shortform-manifest.json') return undefined;
      if (code === 'EEXIST') { fs.writeFileSync(path.join(h.out, leaf), 'other'); return undefined; }
      return code;
    };
    const r = await exp(path.join(h.out, name + '.mp4'));
    assert.equal(r.code, 'EXPORT_INCOMPLETE', code);
    assert.ok(fs.existsSync(path.join(h.out, name + '.mp4')), code + ': 1번째 파일 보존(지우지 않는다)');
    if (code === 'EEXIST') assert.equal(fs.readFileSync(path.join(h.out, name + '.shortform-manifest.json'), 'utf8'), 'other', '기존 고객 파일 원문 그대로');
    assert.deepEqual(r.preserved.map(p => [path.basename(p.path), p.classification]), [[name + '.mp4', 'confirmed_incomplete_artifact']], code);
    assert.ok(r.retryNames.video.endsWith('-다시저장.mp4'), '새 파일명 재저장 안내');
    assert.equal(journalOf(h, v.runId), null, code + ': 저널 정리');
    assert.deepEqual(stageDirs(h, v.runId), [], code + ': 스테이지 정리');
    assert.ok(!listOut(h).some(n => /\.(bak|tmp)$/.test(n)), '고객 폴더 .bak/.tmp 0건');
  }
  delete h.winHooks.beforeCreate;
  assert.equal(h.index().exportedEvents.length, 1, '실패한 시도는 세지 않는다');
  // 한 번도 내보낸 적 없는 새 실행의 실패는 0회다
  const fresh = await makeVideo(h);
  for (const [code, name] of [['EEXIST', 'four'], ['ENOSPC', 'five']]) {
    h.winHooks.beforeCreate = ({leaf}) => {
      if (leaf !== name + '.shortform-manifest.json') return undefined;
      if (code === 'EEXIST') { fs.writeFileSync(path.join(h.out, leaf), 'other'); return undefined; }
      return code;
    };
    h.dialogs.save.push(path.join(h.out, name + '.mp4'));
    const r = await h.call('exportVideo', {storeId: h.storeId, runId: fresh.runId, version: fresh.version});
    assert.equal(r.code, 'EXPORT_INCOMPLETE', code);
    assert.equal(h.index().exportedEvents.filter(e => e.runId === fresh.runId).length, 0, code + ': 새 실행 exportedEvents 0');
  }
  delete h.winHooks.beforeCreate;
  assert.equal(h.host.store.exportedNow(runRow(h, fresh.runId)), false);
});

test('EXPORT_LOCK_UNSUPPORTED: 커널 강제 잠금이 없는 환경(POSIX 권고 잠금)에서는 대화상자 · 목적지 파일 0건, committed 0 · exportedEvents 0', NEED, async t => {
  const h = harness(t, {platform: 'linux'});
  const lock = W.createWinLock({platform: 'linux'});
  assert.equal(lock.supported, false);
  assert.deepEqual(await lock.openParent(h.out), {ok: false, code: 'EXPORT_LOCK_UNSUPPORTED'});
  assert.deepEqual(await lock.createRelative(1, 'a.mp4'), {ok: false, code: 'EXPORT_LOCK_UNSUPPORTED'});
  await ready(h);
  const v = await makeVideo(h);
  h.dialogs.save.push(path.join(h.out, 'x.mp4'), path.join(h.out, 'x.json'));
  assert.deepEqual(await h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version}), {ok: false, code: 'EXPORT_LOCK_UNSUPPORTED'});
  assert.deepEqual(await h.call('exportBenchmarkDraft', {storeId: h.storeId, runId: v.runId}), {ok: false, code: 'EXPORT_LOCK_UNSUPPORTED'});
  assert.equal(h.dialogs.saved, 0);
  assert.deepEqual(listOut(h), []);
  assert.equal(journalOf(h, v.runId), null);
  assert.equal(h.index().exportedEvents.length, 0);
  assert.equal((await h.call('snapshot', {storeId: h.storeId})).canExport, false);
});

test('EXPORT_COMMITTED_METRICS_PENDING: committed 뒤 원장 ENOSPC면 저널을 남기고, 재시작 없이 다른 파일명 재시도 · 공간 확보 · 재시작 뒤에도 처음 committedAt으로 exportedEvents 정확히 1회', NEED_WIN, async t => {
  const h = harness(t);
  await ready(h);
  const v = await makeVideo(h);
  let full = false;
  h.hooks.afterHandlesClosed = () => { full = true; };
  h.hooks.beforeIndexWrite = () => (full ? 'ENOSPC' : undefined);
  const t1 = h.clock.t;
  h.dialogs.save.push(path.join(h.out, 'first.mp4'));
  const r1 = await h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version});
  assert.equal(r1.code, 'EXPORT_COMMITTED_METRICS_PENDING');
  assert.equal(r1.filesSaved, true);
  delete h.hooks.afterHandlesClosed;
  assert.deepEqual(listOut(h), ['first.mp4', 'first.shortform-manifest.json'], '고객 파일 2개는 저장됐다');
  const j = journalOf(h, v.runId);
  assert.deepEqual([j.phase, j.committedAt], ['committed', t1]);
  assert.equal(h.index().exportedEvents.length, 0);
  // 재시작 없이 같은 runId · 새 파일명: ③에서 기존 committed 저널을 먼저 복구한다(아직 공간 부족이면 덮어쓰지 않고 다시 PENDING)
  h.clock.t += 2 * 24 * 60 * 60 * 1000;
  h.dialogs.save.push(path.join(h.out, 'second.mp4'));
  assert.equal((await h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version})).code, 'EXPORT_COMMITTED_METRICS_PENDING');
  assert.equal(journalOf(h, v.runId).committedAt, t1, '기존 committed 저널을 덮어쓰지 않는다');
  assert.ok(!fs.existsSync(path.join(h.out, 'second.mp4')), '대화상자 전에 멈춘다');
  h.dialogs.save.length = 0;
  full = false;
  // 공간이 생긴 뒤의 재시도: 복구 → 대화상자 취소
  h.dialogs.save.push(null);
  assert.equal((await h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version})).code, 'SHORTFORM_EXPORT_CANCELLED');
  let idx = h.index();
  assert.equal(idx.exportedEvents.length, 1);
  assert.equal(idx.exportedEvents[0].date, S.dateOf(t1), '처음 committedAt 날짜로 센다');
  assert.equal(journalOf(h, v.runId), null);
  await h.restart();
  await h.call('snapshot', {storeId: h.storeId, reason: 'refresh'});
  idx = h.index();
  assert.equal(idx.exportedEvents.length, 1, '재시작 뒤에도 1회');
  assert.ok(fs.existsSync(path.join(h.out, 'first.mp4')) && fs.existsSync(path.join(h.out, 'first.shortform-manifest.json')), '고객 파일 2개 보존');
});

test('재시작 복구 · v1/v2: v1 committed 뒤 원장 실패 → 글자 고치기 v2 → v2 저장의 ③이 v1을 복구하고 대화상자 취소 → 2GB 정리에서 exportedEvents 1회 유지 · 해시가 다른 미내보냄 v2 보존', NEED_WIN, async t => {
  const h = harness(t);
  await ready(h);
  const v1 = await makeVideo(h);
  let full = false;
  h.hooks.afterHandlesClosed = () => { full = true; };
  h.hooks.beforeIndexWrite = () => (full ? 'ENOSPC' : undefined);
  h.dialogs.save.push(path.join(h.out, 'v1.mp4'));
  assert.equal((await h.call('exportVideo', {storeId: h.storeId, runId: v1.runId, version: v1.version})).code, 'EXPORT_COMMITTED_METRICS_PENDING');
  delete h.hooks.afterHandlesClosed;
  full = false;
  const v2 = await h.call('reviseText', {storeId: h.storeId, runId: v1.runId, baseVersion: v1.version, edits: {lastPhrase: '이번 주말에 만나요'}});
  assert.equal(v2.ok, true, JSON.stringify(v2).slice(0, 300));
  h.dialogs.save.push(null);
  assert.equal((await h.call('exportVideo', {storeId: h.storeId, runId: v1.runId, version: v2.version})).code, 'SHORTFORM_EXPORT_CANCELLED');
  let row = runRow(h, v1.runId);
  assert.equal(h.index().exportedEvents.length, 1);
  assert.notEqual(row.exportedMp4Sha256, row.mp4Sha256, 'v1 해시 쌍만 기록됐다');
  assert.equal(row.exportedMp4Sha256, v1.manifest.mp4Sha256, 'v1 MP4 해시가 그대로 기록됐다');
  assert.equal(h.host.store.exportedNow(row), false, 'v2는 아직 내보내지 않았다');
  h.host.store.limits.memberBytes = 1;
  assert.equal((await save(h, 'store_photo', F.photo3, PHOTO_DECL())).code, 'SHORTFORM_STORAGE_FULL', '지울 수 있는 완료본이 없으면 보존 대상을 지우지 않는다');
  row = runRow(h, v1.runId);
  assert.ok(row && fs.existsSync(path.join(h.storeDir(), 'runs', v1.runId, 'output.mp4')), '해시가 다른 미내보냄 최신 v2 보존');
  assert.equal(h.index().exportedEvents.length, 1);
});

test('④ 스테이지 직후 강제 종료 → 재시작 → 새 요청 재시도 · 2GB 정리에서 저널 없는 고아 export-stage는 0건으로 회수하고 고객 파일은 보존한다', NEED_WIN, async t => {
  const h = harness(t);
  await ready(h);
  const v = await makeVideo(h);
  h.hooks.afterStage = () => { throw Object.assign(new Error('crash'), {code: 'CRASH'}); };
  h.dialogs.save.push(path.join(h.out, 'crash.mp4'));
  assert.equal((await h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version})).ok, false);
  delete h.hooks.afterStage;
  assert.equal(stageDirs(h, v.runId).length, 1, '강제 종료 흉내: 고아 스테이지 1');
  assert.equal(journalOf(h, v.runId), null);
  await h.restart();
  h.dialogs.save.push(path.join(h.out, 'retry.mp4'));
  assert.equal((await h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version})).ok, true);
  assert.deepEqual(stageDirs(h, v.runId), [], '재시도의 ③이 고아 스테이지를 회수했다');
  // 2GB 정리 경로에서도 회수한다
  const orphan = path.join(h.storeDir(), 'runs', v.runId, 'export-stage', 'orphan0000001');
  fs.mkdirSync(orphan, {recursive: true}); fs.writeFileSync(path.join(orphan, 'output.mp4'), Buffer.alloc(4096));
  await h.restart();
  assert.equal((await save(h, 'store_photo', F.photo3, PHOTO_DECL())).ok, true);
  assert.deepEqual(stageDirs(h, v.runId), [], '정리 경로 회수');
  assert.ok(fs.existsSync(path.join(h.out, 'retry.mp4')), '고객 파일 보존');
  assert.deepEqual((await h.call('snapshot', {storeId: h.storeId})).notices, [], '저널 없는 고아 스테이지는 안내 0건');
});

test('2GB 정리: 이미 내보낸 오래된 실행에 이전 부팅의 staging 저널이 남아도 고객 파일을 보존한 채 안내를 기록하고 저널을 닫아 후보를 다시 세며 새 반입을 허용한다', NEED_WIN, async t => {
  const h = harness(t);
  await ready(h);
  const old = await makeVideo(h);
  h.dialogs.save.push(path.join(h.out, 'old.mp4'));
  assert.equal((await h.call('exportVideo', {storeId: h.storeId, runId: old.runId, version: old.version})).ok, true);
  h.clock.t += 1000;
  const latest = await makeVideo(h);
  // 이전 부팅에서 멈춘 내보내기: 1번째 파일만 만든 상태
  const partial = path.join(h.out, 'half.mp4'); fs.writeFileSync(partial, Buffer.alloc(1000));
  const st = fs.lstatSync(partial, {bigint: true});
  const jdir = path.join(h.storeDir(), 'runs', old.runId);
  fs.mkdirSync(path.join(jdir, 'export-stage', 'prevboot0001'), {recursive: true});
  fs.writeFileSync(path.join(jdir, 'export-stage', 'prevboot0001', 'output.mp4'), Buffer.alloc(2048));
  fs.writeFileSync(path.join(jdir, 'export-journal.json'), JSON.stringify({phase: 'staging', bootId: 'previous-boot', attemptId: 'prevboot0001', version: old.version,
    mp4Path: partial, manifestPath: path.join(h.out, 'half.shortform-manifest.json'), mp4Created: true, mp4Stat: {dev: String(st.dev), ino: String(st.ino)}, manifestCreated: false, manifestStat: null,
    mp4Sha256: 'a'.repeat(64), manifestSha256: 'b'.repeat(64), committedAt: null}));
  const before = await h.host.store.memberBytes(h.hash);
  h.host.store.limits.memberBytes = before - 60000;
  const r = await save(h, 'store_photo', F.photo3, PHOTO_DECL());
  assert.equal(r.ok, true, '교착 없이 새 반입 허용: ' + JSON.stringify(r));
  assert.ok(fs.existsSync(partial), '고객 파일 보존');
  const idx = h.index();
  assert.ok(!idx.runs.some(x => x.runId === old.runId), '이미 내보낸 오래된 실행부터 정리');
  assert.ok(idx.runs.some(x => x.runId === latest.runId), '미내보냄 최신 1건 보존');
  assert.deepEqual(idx.unfinishedExportNotices.map(n => [n.path, n.created]), [[partial, true], [path.join(h.out, 'half.shortform-manifest.json'), false]],
    'GD5: 만들었는지 모르는 짝 파일(created:false)도 안내 후보로 남긴다(만든 직후 저널 전 강제 종료 대비)');
  const s = await h.call('snapshot', {storeId: h.storeId});
  assert.deepEqual(s.notices.map(n => [path.basename(n.path), n.classification]), [['half.mp4', 'confirmed_incomplete_artifact']], '없는 짝 파일은 안내에서 뺀다');
  assert.ok(s.notices[0].suggestedName.includes('다시저장'));
  // 지울 수 있는 완료본이 없는데 넘으면 보존 대상을 지우지 않고 SHORTFORM_STORAGE_FULL
  h.host.store.limits.memberBytes = 1;
  assert.equal((await save(h, 'store_photo', F.photo2, PHOTO_DECL())).code, 'SHORTFORM_STORAGE_FULL');
  assert.equal((await h.call('plan', {storeId: h.storeId, preset: 'sf-lunch-15s', brief: '점심 소식', facts: FACTS, brand: BRAND})).code, 'SHORTFORM_STORAGE_FULL');
  assert.ok(h.index().runs.some(x => x.runId === latest.runId));
  assert.equal(h.host.store.limits.keepRuns, 20);
});

/* ════════════ 9. 성능 측정 초안 ════════════ */

test('exportBenchmarkDraft: 같은 winlock 규칙(FORBIDDEN · TARGET_EXISTS)으로 1과업 부분 초안만 저장하고, FILE_CREATE 뒤 쓰기 ENOSPC는 고객 파일 보존 EXPORT_INCOMPLETE', NEED_WIN, async t => {
  const h = harness(t);
  await ready(h);
  const v = await makeVideo(h);
  const draft = dest => { h.dialogs.save.push(dest); return h.call('exportBenchmarkDraft', {storeId: h.storeId, runId: v.runId}); };
  const ok = await draft(path.join(h.out, 'draft.json'));
  assert.equal(ok.ok, true);
  const d = JSON.parse(fs.readFileSync(path.join(h.out, 'draft.json'), 'utf8'));
  assert.deepEqual(Object.keys(d).sort(), ['c2paAiLabelCompliant', '결과', '과업ID', '기준대안', '기준대안판본', '사람수정분_대안', '사람수정분_실험', '상태', '수정0회', '실험ID', '완성품총비용_실험', '최종MP4해시', '총소요분_실험'].sort());
  assert.deepEqual([d.과업ID, d.최종MP4해시, d.수정0회, d.c2paAiLabelCompliant, d.완성품총비용_실험, d.결과, d.상태], ['sf-cafe-15s', v.manifest.mp4Sha256, true, true, 0, null, 'BENCHMARK_INCOMPLETE']);
  assert.ok(d.총소요분_실험 >= 0 && Number.isFinite(d.총소요분_실험));
  assert.equal((await draft(path.join(h.out, 'draft.json'))).code, 'EXPORT_TARGET_EXISTS');
  assert.equal(fs.readFileSync(path.join(h.out, 'draft.json'), 'utf8'), JSON.stringify(d, null, 2), '무덮어쓰기');
  assert.equal((await draft(path.join(h.userData, 'draft.json'))).code, 'FORBIDDEN_EXPORT_DESTINATION');
  h.winHooks.beforeWrite = ({kind}) => (kind === 'bytes' ? 'ENOSPC' : undefined);
  const inc = await draft(path.join(h.out, 'full.json'));
  delete h.winHooks.beforeWrite;
  assert.equal(inc.code, 'EXPORT_INCOMPLETE');
  assert.ok(fs.existsSync(path.join(h.out, 'full.json')), '만든 파일은 지우지 않는다');
  assert.deepEqual(inc.preserved.map(p => [path.basename(p.path), p.classification]), [['full.json', 'confirmed_incomplete_artifact']]);
  assert.ok(inc.retryNames.draft.includes('다시저장'));
});

test('벤치마크 호환: 3과업 부분 초안 + 사람 고정값이 tools/lib/SHIFT벤치마크.cjs 실험판정()을 스키마 오류 없이 통과하고, c2paAiLabelCompliant=false는 자동 패다', NEED_WIN, async t => {
  const h = harness(t);
  await ready(h);
  const drafts = [];
  for (const preset of P.PRESET_IDS) {
    const v = await makeVideo(h, {preset});
    h.dialogs.save.push(path.join(h.out, preset + '.json'));
    const r = await h.call('exportBenchmarkDraft', {storeId: h.storeId, runId: v.runId});
    assert.equal(r.ok, true);
    drafts.push(JSON.parse(fs.readFileSync(path.join(h.out, preset + '.json'), 'utf8')));
  }
  assert.deepEqual(drafts.map(d => d.과업ID), P.PRESET_IDS);
  const 벤 = require('../../tools/lib/SHIFT벤치마크.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-bench-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const out = path.join(dir, 'sf-eval');
  const init = 벤.초기화({축: 'shortform', 출력: out, 시드: 'shortform-host-test'});
  const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
  const 시트 = read(path.join(out, 'eval-sheet.json')), 사전등록 = read(path.join(out, '사전등록.json')), 키 = read(init.키출력);
  const HUMAN = {'sf-cafe-15s': {결과: '승', 대안: 30}, 'sf-lunch-15s': {결과: '무', 대안: 25}, 'sf-event-15s': {결과: '승', 대안: 40}};
  const byTask = Object.fromEntries(drafts.map(d => [d.과업ID, d]));
  for (const item of 시트.항목) {
    const d = byTask[item.과업ID], human = HUMAN[item.과업ID];
    const mine = 키.대응[item.항목ID].안A === '실험' ? '안A' : '안B';
    item.선택 = human.결과 === '승' ? mine : human.결과;
    Object.assign(item, {사람수정분_실험: d.사람수정분_실험, 사람수정분_대안: human.대안, 수정0회: d.수정0회, c2paAiLabelCompliant: d.c2paAiLabelCompliant,
      완성품총비용_실험: d.완성품총비용_실험, 완성품총비용_대안: 4.5, 총소요분_실험: d.총소요분_실험, 총소요분_대안: 60});
  }
  const 판정 = 벤.실험판정({시트, 사전등록, 키});
  assert.equal(판정.통과, true, JSON.stringify(판정.까닭 || 판정).slice(0, 400));
  // 표시 확인을 하지 않은 AI 영상(c2paAiLabelCompliant=false)은 승으로 적어도 패로 센다
  const 집계 = 벤.실험집계({축: 'shortform', 실험ID: 'sf-test', 기준대안: 'Creatify Pro', 항목: drafts.map((d, i) => ({과업ID: d.과업ID, 결과: '승', 사람수정분_실험: d.사람수정분_실험,
    사람수정분_대안: 30, 수정0회: d.수정0회, c2paAiLabelCompliant: i === 0 ? false : d.c2paAiLabelCompliant, 완성품총비용_실험: 0, 완성품총비용_대안: 4.5, 총소요분_실험: 1, 총소요분_대안: 60}))});
  assert.deepEqual([집계.요약.c2pa미준수, 집계.실험.패, 집계.실험.승], [1, 1, 2]);
  // 표시 확인 전 AI 영상의 실제 초안 파일을 고치지 않고 그대로 넣는다(사람 칸만 더한다)
  const ha = harness(t);
  await ready(ha, {photoDecl: PHOTO_DECL({aiGenerated: 'yes', realistic: 'no', assetStyle: 'stylized_character'})});
  const av = await makeVideo(ha);
  ha.dialogs.save.push(path.join(ha.out, 'ai.json'));
  assert.equal((await ha.call('exportBenchmarkDraft', {storeId: ha.storeId, runId: av.runId})).ok, true);
  const aiDraft = JSON.parse(fs.readFileSync(path.join(ha.out, 'ai.json'), 'utf8'));
  assert.equal(aiDraft.c2paAiLabelCompliant, false, '초안 파일 자체가 미준수다');
  const 집계2 = 벤.실험집계({축: 'shortform', 실험ID: 'sf-test-ai', 기준대안: 'Creatify Pro',
    항목: [{...aiDraft, 결과: '승', 사람수정분_대안: 30, 완성품총비용_대안: 4.5, 총소요분_대안: 60}]});
  assert.deepEqual([집계2.요약.c2pa미준수, 집계2.실험.패, 집계2.실험.승], [1, 1, 0], '승으로 적어도 자동 패');
});

/* ════════════ 10. 통째 삭제 ════════════ */

test('wipe: 반입 대화상자 · 초안 저장 대화상자가 열린 동안 store/member 삭제가 바로 끝나고, 선택을 마쳐도 SHORTFORM_WIPED로 자산 · 원장 · 목적지 파일 0건', NEED_WIN, async t => {
  const h = harness(t);
  await ready(h);
  const v = await makeVideo(h);
  let s = await h.call('snapshot', {storeId: h.storeId});
  const pick = deferred();
  h.dialogs.open.push(() => pick.p);
  const opened0 = h.dialogs.opened;
  const importing = h.call('saveAsset', {storeId: h.storeId, kind: 'mascot', declaration: MASCOT_DECL('둘')});
  for (let i = 0; i < 200 && h.dialogs.opened === opened0; i++) await tick();
  assert.equal(h.dialogs.opened, opened0 + 1, '반입 대화상자가 실제로 열렸다');
  const w = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
  assert.equal(w.ok, true, '대화상자가 열려 있어도 삭제는 기다리지 않는다');
  assert.equal(w.exportedFilesKept, true);
  pick.resolve(F.mascot2);
  assert.equal((await importing).code, 'SHORTFORM_WIPED');
  assert.ok(!fs.existsSync(h.storeDir()), '자산 · 원장 재생성 0건');
  // 회원 범위: 초안 저장 대화상자
  await ready(h);
  const v2 = await makeVideo(h);
  s = await h.call('snapshot', {storeId: h.storeId});
  const dest = deferred();
  h.dialogs.save.push(() => dest.p);
  const saved0 = h.dialogs.saved;
  const drafting = h.call('exportBenchmarkDraft', {storeId: h.storeId, runId: v2.runId});
  for (let i = 0; i < 200 && h.dialogs.saved === saved0; i++) await tick();
  assert.equal(h.dialogs.saved, saved0 + 1, '초안 저장 대화상자가 실제로 열렸다');
  assert.equal((await h.call('wipe', {scope: 'member', confirmToken: s.wipeTokens.member})).ok, true);
  dest.resolve(path.join(h.out, 'late.json'));
  assert.equal((await drafting).code, 'SHORTFORM_WIPED');
  assert.ok(!fs.existsSync(path.join(h.out, 'late.json')), '목적지 파일 0건');
  assert.ok(!fs.existsSync(path.join(h.userData, 'SolioShortform', 'm-' + h.hash)), '회원 자리 전체 삭제');
  // 토큰: 삭제 토큰 · 다른 범위 · 만료
  await ready(h);
  s = await h.call('snapshot', {storeId: h.storeId});
  assert.equal((await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.assets[0].deleteToken})).code, 'SHORTFORM_CONFIRM_TOKEN_INVALID', 'deleteAsset 토큰과 교차 불가');
  assert.equal((await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.member})).code, 'SHORTFORM_CONFIRM_TOKEN_INVALID');
  assert.equal((await h.call('wipe', {storeId: h.storeId2, scope: 'store', confirmToken: s.wipeTokens.store})).code, 'SHORTFORM_CONFIRM_TOKEN_INVALID', '다른 가게');
  await save(h, 'store_photo', F.photo2, PHOTO_DECL());
  assert.equal((await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store})).code, 'SHORTFORM_CONFIRM_TOKEN_INVALID', '발급 뒤 판본이 바뀜');
  h.clock.t += 6 * 60 * 1000;
  s = await h.call('snapshot', {storeId: h.storeId});
  h.clock.t += 6 * 60 * 1000;
  assert.equal((await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store})).code, 'SHORTFORM_CONFIRM_TOKEN_INVALID', '만료');
  assert.ok(v);
});

test('wipe: 방 진입 기록 · 표시 확인 · 취소 기록을 디스크 쓰기 직전에 멈춘 뒤 store/member 삭제를 끝내도 원장 · 판본 재생성 0건', NEED, async t => {
  const h = harness(t);
  await ready(h, {photoDecl: PHOTO_DECL({aiGenerated: 'yes', realistic: 'no', assetStyle: 'stylized_character'})});
  const v = await makeVideo(h);
  const planned = await planOk(h);
  const cases = [
    ['beforeSnapshotWrite', () => h.call('snapshot', {storeId: h.storeId, reason: 'enter_room', roomSessionId: 'roomWIPE0001'}), 'store'],
    ['beforeConfirmWrite', () => { const row = runRow(h, v.runId); return h.call('confirmPlatformAiDisclosure', {storeId: h.storeId, runId: v.runId, version: row.version, mp4Sha256: row.mp4Sha256}); }, 'member'],
    ['beforeCancelWrite', () => h.call('cancel', {storeId: h.storeId, runId: planned.runId}), 'store'],
  ];
  let first = true;
  for (const [hook, start, scope] of cases) {
    if (!first) {
      await ready(h, {photoDecl: PHOTO_DECL({aiGenerated: 'yes', realistic: 'no', assetStyle: 'stylized_character'})});
      if (hook === 'beforeConfirmWrite') Object.assign(v, await makeVideo(h));
      if (hook === 'beforeCancelWrite') Object.assign(planned, await planOk(h));
    }
    first = false;
    const s = await h.call('snapshot', {storeId: h.storeId});
    const hold = pause(h.hooks, hook);
    const op = start();
    await hold.started;
    const wipe = h.call('wipe', {storeId: h.storeId, scope, confirmToken: s.wipeTokens[scope]});
    assert.equal(await settled(wipe, 300), false, hook + ': 디스크 단계에 들어간 변이가 끝나기를 기다린다');
    hold.off();
    const [r, w] = await Promise.all([op, wipe]);
    assert.equal(w.ok, true, hook);
    assert.equal(r.code, 'SHORTFORM_WIPED', hook);
    await tick();
    assert.ok(!fs.existsSync(h.storeDir()), hook + ': 원장 · 판본 재생성 0건');
  }
});

test('wipe: exportVideo ③ 기존 저널 복구 중에는 기다리고, 저장 대화상자가 열린 동안에는 바로 진행하며 반환 시 0바이트 SHORTFORM_WIPED', NEED_WIN, async t => {
  const h = harness(t);
  await ready(h);
  let v = await makeVideo(h);
  // 이전 부팅에서 멈춘 내보내기 저널(1번째 파일만 만든 상태)을 심는다
  const half = path.join(h.out, 'prev-half.mp4'); fs.writeFileSync(half, Buffer.alloc(500));
  const hst = fs.lstatSync(half, {bigint: true});
  fs.writeFileSync(path.join(h.storeDir(), 'runs', v.runId, 'export-journal.json'), JSON.stringify({phase: 'staging', bootId: 'previous-boot', attemptId: 'prevboot0002', version: v.version,
    mp4Path: half, manifestPath: path.join(h.out, 'prev-half.shortform-manifest.json'), mp4Created: true, mp4Stat: {dev: String(hst.dev), ino: String(hst.ino)}, manifestCreated: false, manifestStat: null,
    mp4Sha256: 'a'.repeat(64), manifestSha256: 'b'.repeat(64), committedAt: null}));
  let s = await h.call('snapshot', {storeId: h.storeId, reason: 'poll'});
  // snapshot이 저널을 이미 거뒀으면 다시 심는다(③ 복구가 실제로 할 일이 있게)
  if (!journalOf(h, v.runId)) fs.writeFileSync(path.join(h.storeDir(), 'runs', v.runId, 'export-journal.json'), JSON.stringify({phase: 'staging', bootId: 'previous-boot', attemptId: 'prevboot0003', version: v.version,
    mp4Path: half, manifestPath: path.join(h.out, 'prev-half.shortform-manifest.json'), mp4Created: true, mp4Stat: {dev: String(hst.dev), ino: String(hst.ino)}, manifestCreated: false, manifestStat: null,
    mp4Sha256: 'a'.repeat(64), manifestSha256: 'b'.repeat(64), committedAt: null}));
  s = await h.call('snapshot', {storeId: h.storeId});
  const hold = pause(h.hooks, 'beforeRecover');
  const exp = h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version});
  await hold.started;
  const wipe = h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
  assert.equal(await settled(wipe, 300), false, '③ 복구 쓰기가 끝날 때까지 기다린다');
  hold.off();
  assert.equal((await exp).code, 'SHORTFORM_WIPED');
  const wr = await wipe;
  assert.equal(wr.ok, true);
  assert.ok(wr.preserved.some(p => p.path === half), '복구가 거둔(또는 wipe가 인계받은) 1번째 파일 보존 안내: ' + JSON.stringify(wr.preserved));
  assert.ok(fs.existsSync(half), '고객 파일 무삭제');
  assert.equal(h.dialogs.saved, 0);
  await new Promise(r => setTimeout(r, 300));
  assert.ok(!fs.existsSync(h.storeDir()), 'wipe 직후 가게 폴더 재생성 0건');
  await ready(h);
  v = await makeVideo(h);
  s = await h.call('snapshot', {storeId: h.storeId});
  const dest = deferred();
  h.dialogs.save.push(() => dest.p);
  const exp2 = h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version});
  for (let i = 0; i < 100 && h.dialogs.saved === 0; i++) await tick();
  assert.equal((await h.call('wipe', {scope: 'member', confirmToken: s.wipeTokens.member})).ok, true, '대화상자 대기 중 삭제가 바로 끝난다');
  dest.resolve(path.join(h.out, 'late.mp4'));
  assert.equal((await exp2).code, 'SHORTFORM_WIPED');
  assert.ok(!listOut(h).some(n => n.startsWith('late')), '늦게 고른 목적지 0바이트');
});

test('wipe: 1번째 파일을 만든 직후의 활성 exportVideo 도중 store/member 삭제는 그 내보내기 전체 종료를 기다리고 인계받은 저널로 응답 본문에 1번째 파일 보존 경로와 새 이름 안내를 담는다(응답 뒤 쓰기 0건)', NEED_WIN, async t => {
  for (const scope of ['store', 'member']) {
    const h = harness(t);
    await ready(h);
    const v = await makeVideo(h);
    const s = await h.call('snapshot', {storeId: h.storeId});
    const hold = pause(h.hooks, 'afterFirstCreate');
    h.dialogs.save.push(path.join(h.out, scope + '.mp4'));
    const exp = h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version});
    await hold.started;
    const wipe = h.call('wipe', {storeId: h.storeId, scope, confirmToken: s.wipeTokens[scope]});
    assert.equal(await settled(wipe, 300), false, scope + ': 활성 내보내기를 기다린다');
    assert.equal((await h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version})).code, 'SHORTFORM_WIPED', '새 내보내기 진입 차단');
    hold.off();
    const [e, w] = await Promise.all([exp, wipe]);
    assert.equal(e.code, 'EXPORT_INCOMPLETE');
    assert.equal(w.ok, true);
    assert.deepEqual(w.preserved.map(p => [path.basename(p.path), p.classification]), [[scope + '.mp4', 'confirmed_incomplete_artifact']], 'wipe 응답에 보존 경로');
    assert.ok(w.preserved[0].suggestedName.includes('다시저장'));
    assert.ok(fs.existsSync(path.join(h.out, scope + '.mp4')), '고객 파일 무삭제');
    await new Promise(r => setTimeout(r, 300));
    assert.ok(!fs.existsSync(h.storeDir()), '응답 뒤 추가 쓰기 0건');
  }
});

test('wipe: 목적지 핸들을 닫은 직후 원장 기록 직전에 멈춘 exportVideo가 끝나기 전에는 삭제 · 응답하지 않고, ENOSPC가 이어지는 committed 저널이 있어도 고객 파일 2개를 보존한 채 삭제를 완결한다', NEED_WIN, async t => {
  const h = harness(t);
  await ready(h);
  const v = await makeVideo(h);
  let s = await h.call('snapshot', {storeId: h.storeId});
  const hold = pause(h.hooks, 'afterHandlesClosed');
  h.dialogs.save.push(path.join(h.out, 'closing.mp4'));
  const exp = h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version});
  await hold.started;
  const wipe = h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
  assert.equal(await settled(wipe, 400), false, 'exportVideo 완료 전 삭제 · 응답 불가');
  assert.ok(fs.existsSync(h.storeDir()));
  hold.off();
  const [e, w] = await Promise.all([exp, wipe]);
  assert.equal(e.ok, true); assert.equal(w.ok, true);
  assert.deepEqual(w.preserved, []);
  // ENOSPC가 이어지는 상태
  await ready(h);
  const v2 = await makeVideo(h);
  let full = false;
  h.hooks.afterHandlesClosed = () => { full = true; };
  h.hooks.beforeIndexWrite = () => (full ? 'ENOSPC' : undefined);
  h.dialogs.save.push(path.join(h.out, 'pending.mp4'));
  assert.equal((await h.call('exportVideo', {storeId: h.storeId, runId: v2.runId, version: v2.version})).code, 'EXPORT_COMMITTED_METRICS_PENDING');
  delete h.hooks.afterHandlesClosed;
  s = await h.call('snapshot', {storeId: h.storeId});
  assert.equal(journalOf(h, v2.runId).phase, 'committed', '공간 부족이 이어져 committed 저널이 남아 있다');
  const w2 = await h.call('wipe', {storeId: h.storeId, scope: 'member', confirmToken: s.wipeTokens.member});
  assert.equal(w2.ok, true);
  assert.ok(!fs.existsSync(h.storeDir()));
  assert.ok(fs.existsSync(path.join(h.out, 'pending.mp4')) && fs.existsSync(path.join(h.out, 'pending.shortform-manifest.json')), '고객 파일 2개 보존');
});

test('wipe 재대조: 앱 자료 삭제 도중 고객 파일이 교체되거나 지워지거나 읽기 권한이 EACCES로 사라져도 반환 직전 lstat(bigint)로 다시 분류하고(교체 · EACCES는 ownership_unconfirmed, 지운 경로는 제외) 무교착으로 끝낸다', NEED, async t => {
  for (const scope of ['store', 'member']) {
    const h = harness(t);
    await ready(h);
    const p = await planOk(h);
    const mk = name => { const f = path.join(h.out, name); fs.writeFileSync(f, name); const st = fs.lstatSync(f, {bigint: true}); return {f, stat: {dev: String(st.dev), ino: String(st.ino)}}; };
    const kept = mk('kept.mp4'), replaced = mk('replaced.mp4'), gone = mk('gone.mp4'), denied = mk('denied.mp4'), notMine = mk('notmine.mp4');
    // 이전 부팅에서 멈춘 저널(replaced · gone)과 snapshot이 옮겨 둔 안내(kept · denied · notMine)
    fs.mkdirSync(path.join(h.storeDir(), 'runs', p.runId), {recursive: true});
    fs.writeFileSync(path.join(h.storeDir(), 'runs', p.runId, 'export-journal.json'), JSON.stringify({phase: 'staging', bootId: 'previous-boot', mp4Path: replaced.f, mp4Created: true, mp4Stat: replaced.stat,
      manifestPath: gone.f, manifestCreated: true, manifestStat: gone.stat}));
    const idx = h.index();
    idx.unfinishedExportNotices = [{path: kept.f, created: true, stat: kept.stat}, {path: denied.f, created: true, stat: denied.stat}, {path: notMine.f, created: false, stat: null}];
    fs.writeFileSync(path.join(h.storeDir(), 'index.json'), JSON.stringify(idx));
    const s = await h.call('snapshot', {storeId: h.storeId});
    h.hooks.wipeBeforeDelete = () => { if (fs.readFileSync(replaced.f, 'utf8') === 'someone else') return; const tmp = replaced.f + '.new'; fs.writeFileSync(tmp, 'someone else'); fs.rmSync(replaced.f); fs.renameSync(tmp, replaced.f); fs.rmSync(gone.f, {force: true}); };
    h.hooks.lstatExternal = (p2, o) => (p2 === denied.f ? Promise.reject(Object.assign(new Error('EACCES'), {code: 'EACCES'})) : fsp.lstat(p2, o));
    const w = await h.call('wipe', {storeId: h.storeId, scope, confirmToken: s.wipeTokens[scope]});
    assert.equal(w.ok, true, scope);
    const got = Object.fromEntries(w.preserved.map(x => [path.basename(x.path), x.classification]));
    assert.notEqual(fs.lstatSync(replaced.f, {bigint: true}).ino.toString(), replaced.stat.ino, '교체된 파일은 다른 inode다');
    assert.deepEqual(got, {'kept.mp4': 'confirmed_incomplete_artifact', 'denied.mp4': 'ownership_unconfirmed', 'notmine.mp4': 'ownership_unconfirmed', 'replaced.mp4': 'ownership_unconfirmed'}, scope);
    for (const f of [kept.f, replaced.f, denied.f, notMine.f]) assert.ok(fs.existsSync(f), '고객 파일 무삭제 ' + f);
    assert.ok(!fs.existsSync(h.storeDir()));
  }
});

/* ════════════ 11. 브랜딩 키트 공개 읽기 계약 ════════════ */

test('Brand Kit 계약: office-features.snapshot(a, { feature: branding, departmentId })의 정해진 칸만 읽고, 계약이 어긋나거나 미확정이면 다른 가게 시안을 대입하지 않고 직접 입력으로 폴백한다', NEED, async t => {
  assert.deepEqual([...P.BRAND_KIT_READ_KEYS], ['ok', 'feature', 'departmentId', 'activeKit.v', 'activeKit.id', 'activeKit.readId', 'activeKit.departmentId', 'activeKit.brandName',
    'activeKit.palette.primary', 'activeKit.palette.secondary', 'activeKit.palette.accent', 'activeKit.confirmedAt', 'activeKit.updatedAt']);
  const kit = {v: 1, id: 'opt1', readId: 'read1', brandName: '키트 가게', palette: {primary: '#112233', secondary: '#445566', accent: '#778899', surface: '#FFFFFF', ink: '#000000'},
    tagline: 't', voice: 'v', confirmedAt: 5, updatedAt: 7};
  const res = dept => ({ok: true, feature: 'branding', departmentId: dept, activeKit: kit});
  assert.deepEqual(P.brandFromKit(res('dept-cafe-01'), 'dept-cafe-01'), {source: 'brand_kit', kitId: 'opt1', kitVersion: 7, brandName: '키트 가게', primary: '#112233', secondary: '#445566', accent: '#778899'});
  assert.equal(P.brandFromKit(res('dept-other'), 'dept-cafe-01'), null, '다른 부서의 키트');
  assert.equal(P.brandFromKit({...res('dept-cafe-01'), feature: 'homepage'}, 'dept-cafe-01'), null);
  assert.equal(P.brandFromKit({...res('dept-cafe-01'), activeKit: null}, 'dept-cafe-01'), null, '미확정');
  assert.equal(P.brandFromKit({...res('dept-cafe-01'), activeKit: {...kit, confirmedAt: null}}, 'dept-cafe-01'), null);
  assert.equal(P.brandFromKit({...res('dept-cafe-01'), activeKit: {...kit, palette: {primary: 'red'}}}, 'dept-cafe-01'), null);
  assert.equal(P.brandFromKit({ok: false, code: 'NOT_ALLOWED'}, 'dept-cafe-01'), null);
  // 실제 브랜딩 기능의 공개 스냅숏(office-features.snapshot → office-feature-branding.snapshot)을 불러 확정 키트가 그대로 읽히는지 본다(이 장은 그 파일을 고치지 않는다)
  const OF = require('../src/office-features.cjs');
  const realDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-brandkit-'));
  t.after(() => fs.rmSync(realDir, {recursive: true, force: true}));
  const featureStore = OF.createFeatureStore(realDir);
  const realKit = {v: 1, id: 'a1b2c3d4e5f6', code: 'A', name: '안 하나', summary: '요약', tagline: '한 줄', voice: '다정하게', keywords: ['따뜻', '동네', '커피'],
    palette: {primary: '#112233', secondary: '#445566', accent: '#778899', surface: '#FFFFFF', ink: '#000000'}, typography: {heading: 'SUIT', body: 'SUIT', numeral: 'SUIT', note: ''},
    doList: ['가', '나'], dontList: ['다', '라'], heroCopy: {headline: 'h', subline: 's', cta: 'c'}, readId: '20261209T010203Z-0123abcd-0123-4567-89ab-0123456789ab',
    brandName: '키트 가게', confirmedAt: 5, updatedAt: 7};
  const about = {brandName: '', work: '', target: '', audienceMood: '', avoidColors: ''};
  const writeList = (dept, activeKit) => featureStore.writeJson(featureStore.dir('member-a', 'branding', dept), 'list.json', {v: 1, about, selected: null, custom: null, activeKit, pending: null, lastError: null});
  await writeList('dept-cafe-01', realKit);
  await writeList('dept-bistro-2', {...realKit, confirmedAt: null});
  const office = OF.createOfficeFeatures({userData: realDir, departments: async () => [{id: 'dept-cafe-01', name: '동네 카페'}, {id: 'dept-bistro-2', name: '분식집'}]});
  const live = await office.snapshot({synk_user_id: 'member-a'}, {feature: 'branding', departmentId: 'dept-cafe-01'});
  assert.deepEqual([live.ok, live.feature, live.departmentId], [true, 'branding', 'dept-cafe-01'], '공개 반환 구조');
  assert.deepEqual(P.brandFromKit(live, 'dept-cafe-01'), {source: 'brand_kit', kitId: 'a1b2c3d4e5f6', kitVersion: 7, brandName: '키트 가게', primary: '#112233', secondary: '#445566', accent: '#778899'}, '실제 확정 키트를 읽는다');
  assert.equal(P.brandFromKit(live, 'dept-bistro-2'), null, '다른 부서 이름으로 읽지 않는다');
  const unconfirmed = await office.snapshot({synk_user_id: 'member-a'}, {feature: 'branding', departmentId: 'dept-bistro-2'});
  assert.equal(P.brandFromKit(unconfirmed, 'dept-bistro-2'), null, '확정 시각이 없는 키트는 브랜딩 기능이 거르고 숏폼도 쓰지 않는다');
  const missing = await office.snapshot({synk_user_id: 'member-a'}, {feature: 'branding', departmentId: 'dept-none-03'});
  assert.equal(P.brandFromKit(missing, 'dept-none-03'), null, '허용되지 않은 부서');
  // 호스트는 가게(부서)마다 그 부서의 키트만 읽는다
  const calls = [];
  const h = harness(t, {brandSnapshot: async (a, input) => { calls.push(input); return input.departmentId === 'dept-cafe-01' ? res('dept-cafe-01') : {ok: true, feature: 'branding', departmentId: input.departmentId, activeKit: null}; }});
  await ready(h);
  await ready(h, {storeId: h.storeId2});
  const p = await h.call('plan', {storeId: h.storeId, preset: 'sf-cafe-15s', brief: '키트 시험', facts: FACTS});
  assert.equal(p.ok, true);
  assert.equal(runRow(h, p.runId).plan.brand.brandName, '키트 가게');
  assert.deepEqual([runRow(h, p.runId).plan.brand.kitId, runRow(h, p.runId).plan.brand.kitVersion], ['opt1', 7], '계획 확정 때 키트 판본 고정');
  assert.equal((await h.call('plan', {storeId: h.storeId2, preset: 'sf-cafe-15s', brief: '키트 없는 가게', facts: FACTS})).code, 'SHORTFORM_BRAND_REQUIRED', '다른 가게 시안을 대입하지 않는다');
  const manual = await h.call('plan', {storeId: h.storeId2, preset: 'sf-cafe-15s', brief: '직접 입력 가게', facts: FACTS, brand: {brandName: '분식집', primary: '#000000', secondary: '#FFFFFF'}});
  assert.equal(runRow(h, manual.runId, h.storeId2).plan.brand.source, 'manual');
  assert.ok(calls.every(c => Object.keys(c).sort().join() === 'departmentId,feature' && c.feature === 'branding'));
});

/* ════════════ 12. 14일 롤링 집계 ════════════ */

test('14일 집계: enter_room만 roomSessionId마다 한 번 방문으로 세고 poll · refresh는 빼며, 날짜 경계 · 재시작 · 실행 정리 · 재저장 뒤에도 중복 0건', NEED_WIN, async t => {
  const h = harness(t);
  const enter = id => h.call('snapshot', {storeId: h.storeId, reason: 'enter_room', roomSessionId: id});
  const agg = async () => (await h.call('snapshot', {storeId: h.storeId})).aggregates;
  await ready(h);
  await enter('roomAAAAAAAA'); await enter('roomAAAAAAAA');
  await h.call('snapshot', {storeId: h.storeId, reason: 'poll'}); await h.call('snapshot', {storeId: h.storeId, reason: 'refresh'});
  assert.equal((await agg()).visits14, 1);
  assert.deepEqual(await h.call('snapshot', {storeId: h.storeId, reason: 'enter_room'}), {ok: false, code: 'VALUE'}, '방 진입에는 roomSessionId가 필요');
  await enter('roomBBBBBBBB');
  assert.equal((await agg()).visits14, 2);
  await h.restart();
  await enter('roomBBBBBBBB');
  assert.equal((await agg()).visits14, 2, '재시작 뒤 같은 방 진입은 한 번');
  const v = await makeVideo(h);
  for (const n of ['a', 'b']) { h.dialogs.save.push(path.join(h.out, n + '.mp4')); assert.equal((await h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version})).ok, true); }
  assert.equal((await agg()).exported14, 1, '재저장은 세지 않는다');
  // 14일 날짜 창(로컬 달력)
  h.clock.t += 13 * 24 * 60 * 60 * 1000;
  assert.deepEqual([(await agg()).visits14, (await agg()).exported14], [2, 1], '13일 뒤에는 창 안');
  h.clock.t += 1 * 24 * 60 * 60 * 1000;
  await enter('roomCCCCCCCC');
  const a = await agg();
  assert.deepEqual([a.visits14, a.exported14], [1, 0], '14일 지난 기록은 창 밖');
  // 창 밖으로 거둔 뒤 같은 실행을 다시 저장해도 다시 세지 않는다(countedRunIds)
  h.dialogs.save.push(path.join(h.out, 'c.mp4'));
  assert.equal((await h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version})).ok, true);
  assert.equal((await agg()).exported14, 0);
});


/* ════════════ 13. 1차 교차검수 회귀 ════════════ */

test('A1 · GA1: 부서 권한을 멱등 기억 · 원장보다 먼저 보고, 권한 거절은 기억하지 않으며 회수된 가게의 이전 답도 재생하지 않는다', NEED, async t => {
  const h = harness(t);
  await ready(h);
  const input = {storeId: h.storeId, preset: 'sf-cafe-15s', brief: '권한 시험 소식', facts: FACTS, brand: BRAND, requestId: 'req-perm-0001'};
  const first = await h.host.plan(input);
  assert.equal(first.ok, true);
  const removed = h.depts.splice(0, 1);
  assert.deepEqual(await h.host.plan(input), {ok: false, code: 'NOT_ALLOWED'}, '회수된 가게의 같은 requestId는 재생하지 않는다');
  assert.deepEqual(await h.host.snapshot({storeId: h.storeId}), {ok: false, code: 'NOT_ALLOWED'});
  const reqs = h.index().requests.filter(r => r.key === 'plan/req-perm-0001');
  assert.equal(reqs.length, 1);
  assert.equal(reqs[0].result.ok, true, '권한 거절은 원장에 남지 않는다');
  h.depts.unshift(...removed);
  await h.restart();
  const again = await h.host.plan(input);
  assert.deepEqual([again.ok, again.replayed, again.runId, again.aiCopyAdopted, again.run?.runId], [true, true, first.runId, false, first.runId], '디스크 멱등 답은 핵심 칸(run · aiCopyAdopted)을 보존한다');
});

test('GA5 · GA9 · GA10: 반입 대화상자 중 권한 회수는 NOT_ALLOWED, 원장 쓰기 실패는 새 자산 파일을 되돌리고, 자산 삭제는 원장을 먼저 저장한다', NEED, async t => {
  const h = harness(t);
  await ready(h);
  h.dialogs.open.push(() => { h.depts.splice(0, 1); return F.photo2; });
  const r = await h.call('saveAsset', {storeId: h.storeId, kind: 'store_photo', declaration: PHOTO_DECL()});
  assert.equal(r.code, 'NOT_ALLOWED');
  h.depts.unshift({id: 'dept-cafe-01', name: '동네 카페'});
  const before = fs.readdirSync(path.join(h.storeDir(), 'photos')).sort();
  assert.equal(h.index().assets.length, 2);
  h.hooks.beforeIndexWrite = () => 'ENOSPC';
  const fail = await save(h, 'store_photo', F.photo2, PHOTO_DECL());
  delete h.hooks.beforeIndexWrite;
  assert.equal(fail.code, 'STORAGE');
  assert.deepEqual(fs.readdirSync(path.join(h.storeDir(), 'photos')).sort(), before, '원장에 못 올린 새 자산 파일은 남지 않는다');
  // 삭제: 원장을 먼저 저장하고, 실패하면 파일을 지우지 않는다
  const s = await h.call('snapshot', {storeId: h.storeId});
  const photo = s.assets.find(a => a.kind === 'store_photo');
  h.hooks.beforeIndexWrite = () => 'ENOSPC';
  const d = await h.call('deleteAsset', {storeId: h.storeId, kind: 'store_photo', assetId: photo.assetId, expectedVersion: s.rev, confirmToken: photo.deleteToken});
  delete h.hooks.beforeIndexWrite;
  assert.equal(d.code, 'STORAGE');
  assert.ok(fs.existsSync(path.join(h.storeDir(), 'photos', photo.assetId + '.jpg')), '원장 저장이 실패하면 파일은 그대로');
  assert.ok(h.index().assets.some(a => a.assetId === photo.assetId));
  // r6 A2: 저장 차례에 들어간 직후 부서 권한이 회수되면 NOT_ALLOWED이고, 보관 한도 정리(enforceLimits)도 돌지 않는다
  {
    const h = harness(t);
    const real = h.host.store.checkSourcePath, enf = h.host.store.enforceLimits;
    let limits = 0;
    h.host.store.checkSourcePath = p => { h.depts.splice(0); return real(p); };
    h.host.store.enforceLimits = async (...a) => { limits += 1; return enf(...a); };
    assert.equal((await save(h, 'mascot', F.mascot, MASCOT_DECL())).code, 'NOT_ALLOWED');
    assert.equal(limits, 0);
  }
});

test('A3 · A2 · CA6: 선택 칸 null은 본체와 preload가 똑같이 받고, 필수 칸 null은 거절한다', async t => {
  const sid = 'a'.repeat(16), rid = 'req-00000001';
  assert.ok(checkInput('snapshot', {storeId: null}));
  assert.ok(checkInput('plan', {storeId: sid, preset: 'sf-cafe-15s', brief: 'x', facts: {}, brand: null, bgmAssetId: null, adapter: null, useAiCopy: null, requestId: rid}));
  assert.ok(checkInput('wipe', {storeId: null, scope: 'member', confirmToken: 'x', requestId: rid}));
  assert.equal(checkInput('wipe', {storeId: null, scope: 'store', confirmToken: 'x', requestId: rid}), null);
  assert.equal(checkInput('plan', {storeId: null, preset: 'sf-cafe-15s', brief: 'x', facts: {}, requestId: rid}), null);
  assert.equal(checkInput('render', {storeId: sid, runId: null, requestId: rid}), null);
  assert.equal(checkInput('plan', {storeId: sid, preset: 'sf-cafe-15s', brief: 'x', facts: {}, adapter: '__proto__', requestId: rid}), null);
  // preload 다리
  const vm = require('node:vm');
  const calls = [];
  const exposed = [];
  const ctx = vm.createContext({require: () => ({contextBridge: {exposeInMainWorld: (n, v) => exposed.push([n, v])},
    ipcRenderer: {invoke: async (...a) => { calls.push(a); return {ok: true}; }, send: () => {}, on: () => {}, removeListener: () => {}}, webUtils: {getPathForFile: () => ''}}), process: {argv: []}});
  vm.runInContext(fs.readFileSync(path.join(DESKTOP, 'src', 'preload.cjs'), 'utf8'), ctx);
  // 화면 쪽 값은 preload와 같은 세계에서 만든다(평범한 객체 검사)
  const inWorld = v => vm.runInContext('(' + JSON.stringify(v) + ')', ctx);
  const bridge = exposed[0][1].solioShortform;
  const sf = Object.fromEntries(Object.keys(bridge).map(k => [k, input => bridge[k](inWorld(input))]));
  const plain = v => JSON.parse(JSON.stringify(v));
  assert.deepEqual(await sf.plan({storeId: sid, preset: 'sf-cafe-15s', brief: 'x', facts: {menuName: '라떼'}, brand: null, bgmAssetId: null, adapter: null, requestId: rid}), {ok: true});
  assert.deepEqual(plain(calls.at(-1)[1]), {storeId: sid, preset: 'sf-cafe-15s', brief: 'x', facts: {menuName: '라떼'}, brand: null, bgmAssetId: null, adapter: null, requestId: rid});
  assert.deepEqual(await sf.snapshot({storeId: null}), {ok: true});
  assert.deepEqual(await sf.wipe({storeId: null, scope: 'member', confirmToken: 'x', requestId: rid}), {ok: true});
  assert.deepEqual(await sf.media({storeId: sid, kind: 'video', runId: 'abcd1234ef', assetId: null}), {ok: true});
  assert.deepEqual(await sf.saveAsset({storeId: sid, kind: 'store_photo', declaration: {...PHOTO_DECL(), mascotName: null, assetStyle: null}, requestId: rid}), {ok: true});
  assert.deepEqual(plain(calls.at(-1)[1]).declaration.mascotName, null);
  assert.deepEqual(plain(await sf.plan({storeId: sid, preset: 'sf-cafe-15s', brief: 'x', facts: {}, requestId: null})), {ok: false, code: 'VALUE'}, '필수 칸 null');
  assert.deepEqual(plain(await sf.plan({storeId: sid, preset: 'sf-cafe-15s', brief: 'x', facts: {}, brand: 'red', requestId: rid})), {ok: false, code: 'VALUE'});
});

test('GA16 · GA4: 허용 부서가 0개여도 디스크에 회원 자료가 있으면 회원 통째 삭제 열쇠를 주고, 열쇠는 화면 판본과 같은 때 발급된다', NEED, async t => {
  const h = harness(t);
  await ready(h);
  const s = await h.call('snapshot', {storeId: h.storeId});
  assert.equal(s.rev, h.index().rev);
  assert.equal(h.host.store.verifyWipeToken(s.wipeTokens.store, {hash: h.hash, scope: 'store', storeId: h.storeId, targetVersion: await h.host.store.wipeTargetVersion(h.hash, 'store', h.storeId)}), true);
  h.depts.length = 0;
  const none = await h.call('snapshot', {});
  assert.deepEqual([none.ok, none.storeId, none.wipeTokens.store], [true, null, null]);
  assert.equal(typeof none.wipeTokens.member, 'string', '남은 회원 자료를 지울 열쇠');
  const w = await h.call('wipe', {scope: 'member', confirmToken: none.wipeTokens.member});
  assert.equal(w.ok, true);
  assert.ok(!fs.existsSync(path.join(h.userData, 'SolioShortform', 'm-' + h.hash)));
  assert.equal((await h.call('snapshot', {})).wipeTokens.member, null, '지울 자료가 없으면 열쇠도 없다');
});

test('GA2 · CA5: wipe는 지우기 직전에 로그인을 다시 보고, 폴더 삭제가 실패해도 모은 보존 안내를 돌려준다', NEED, async t => {
  const h = harness(t);
  await ready(h);
  const p = await planOk(h);
  const half = path.join(h.out, 'half.mp4'); fs.writeFileSync(half, 'x');
  const st = fs.lstatSync(half, {bigint: true});
  fs.mkdirSync(path.join(h.storeDir(), 'runs', p.runId), {recursive: true});
  fs.writeFileSync(path.join(h.storeDir(), 'runs', p.runId, 'export-journal.json'), JSON.stringify({phase: 'staging', bootId: 'previous-boot', mp4Path: half, mp4Created: true,
    mp4Stat: {dev: String(st.dev), ino: String(st.ino)}, manifestPath: path.join(h.out, 'half.shortform-manifest.json'), manifestCreated: false, manifestStat: null}));
  let s = await h.call('snapshot', {storeId: h.storeId});
  // 지우기 직전 계정 전환
  h.hooks.wipeBeforeDelete = () => { h.auth.sessionGeneration += 1; };
  const w1 = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
  assert.equal(w1.code, 'AUTH_CHANGED');
  assert.ok(fs.existsSync(h.storeDir()), '전환 뒤에는 지우지 않는다');
  delete h.hooks.wipeBeforeDelete;
  s = await h.call('snapshot', {storeId: h.storeId});
  // 폴더 삭제 실패(EACCES 흉내)
  const real = h.host.store.removeTree;
  h.host.store.removeTree = async () => { throw Object.assign(new Error('denied'), {code: 'EACCES'}); };
  const w2 = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
  h.host.store.removeTree = real;
  assert.equal(w2.code, 'STORAGE');
  assert.ok(Array.isArray(w2.preserved) && w2.preserved.some(x => x.path === half), '모은 보존 안내를 잃지 않는다: ' + JSON.stringify(w2));
});

test('GF3 · GD4: AI 표시 확인만 해 MP4 해시는 같고 표시 파일 해시만 바뀌면 exportedNow는 거짓이다', NEED_WIN, async t => {
  const h = harness(t);
  await ready(h, {photoDecl: PHOTO_DECL({aiGenerated: 'yes', realistic: 'no', assetStyle: 'stylized_character'})});
  const v = await makeVideo(h);
  h.dialogs.save.push(path.join(h.out, 'ai.mp4'));
  assert.equal((await h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version})).ok, true);
  let row = runRow(h, v.runId);
  assert.equal(row.exportedMp4Sha256, v.manifest.mp4Sha256);
  assert.equal(h.host.store.exportedNow(row), true);
  const c = await h.call('confirmPlatformAiDisclosure', {storeId: h.storeId, runId: v.runId, version: row.version, mp4Sha256: row.mp4Sha256});
  assert.equal(c.ok, true);
  row = runRow(h, v.runId);
  assert.equal(row.mp4Sha256, row.exportedMp4Sha256, 'MP4 해시는 같다');
  assert.notEqual(row.manifestSha256, row.exportedManifestSha256, '표시 파일 해시만 바뀌었다');
  assert.equal(h.host.store.exportedNow(row), false);
});

test('GF4: committed 저널이 디스크에 남은 채 바로 재시작하면 snapshot 복구가 처음 committedAt으로 정확히 1회 반영한다', NEED_WIN, async t => {
  const h = harness(t);
  await ready(h);
  const v = await makeVideo(h);
  let full = false;
  h.hooks.afterHandlesClosed = () => { full = true; };
  h.hooks.beforeIndexWrite = () => (full ? 'ENOSPC' : undefined);
  const t1 = h.clock.t;
  h.dialogs.save.push(path.join(h.out, 'kept.mp4'));
  assert.equal((await h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version})).code, 'EXPORT_COMMITTED_METRICS_PENDING');
  delete h.hooks.afterHandlesClosed;
  full = false;
  assert.equal(journalOf(h, v.runId).phase, 'committed');
  h.clock.t += 3 * 24 * 60 * 60 * 1000;
  await h.restart();
  await h.call('snapshot', {storeId: h.storeId, reason: 'poll'});
  await h.call('snapshot', {storeId: h.storeId, reason: 'poll'});
  const idx = h.index();
  assert.equal(idx.exportedEvents.filter(e => e.runId === v.runId).length, 1, '정확히 1회');
  assert.equal(idx.exportedEvents[0].date, S.dateOf(t1), '처음 committedAt 날짜');
  assert.equal(journalOf(h, v.runId), null);
  assert.equal(h.host.store.exportedNow(runRow(h, v.runId)), true);
});

test('GF10: 14일 달력 경계(23:59 → 14일 뒤 00:00, 312시간 경과)는 창 밖이고, 실행 정리 뒤에도 내보냄 기록은 따로 남는다', NEED_WIN, async t => {
  const h = harness(t);
  const startAt = new Date(2026, 11, 9, 23, 59, 0).getTime();
  h.clock.t = startAt;
  await ready(h);
  await h.call('snapshot', {storeId: h.storeId, reason: 'enter_room', roomSessionId: 'roomLATE0001'});
  const old = await makeVideo(h);
  h.dialogs.save.push(path.join(h.out, 'late.mp4'));
  assert.equal((await h.call('exportVideo', {storeId: h.storeId, runId: old.runId, version: old.version})).ok, true);
  h.clock.t += 1000;
  const latest = await makeVideo(h);
  // 실행 정리로 내보낸 실행을 지운다
  h.host.store.limits.memberBytes = (await h.host.store.memberBytes(h.hash)) - 60000;
  assert.equal((await save(h, 'store_photo', F.photo3, PHOTO_DECL())).ok, true);
  let idx = h.index();
  assert.ok(!idx.runs.some(r => r.runId === old.runId), '내보낸 오래된 실행은 정리됐다');
  assert.ok(idx.runs.some(r => r.runId === latest.runId));
  assert.equal(idx.exportedEvents.filter(e => e.runId === old.runId).length, 1, '내보냄 기록은 실행과 따로 남는다');
  h.host.store.limits.memberBytes = 2 * 1024 * 1024 * 1024;
  const agg = async () => (await h.call('snapshot', {storeId: h.storeId})).aggregates;
  const a0 = await agg();
  assert.deepEqual([a0.visits14, a0.exported14], [1, 1], '정리 뒤에도 그날의 방문 · 내보냄을 센다');
  h.clock.t = new Date(2026, 11, 22, 23, 59, 0).getTime();
  const a13 = await agg();
  assert.deepEqual([a13.visits14, a13.exported14], [1, 1], '13일 뒤 23:59는 창 안');
  h.clock.t = new Date(2026, 11, 23, 0, 0, 0).getTime();
  assert.ok((h.clock.t - startAt) / 3600000 < 336, '경과는 336시간보다 짧다');
  const a14 = await agg();
  // TZ=UTC Windows CI에서 [1, 1]이 나왔던 회차를 다시 만나면 원인을 바로 볼 수 있게 시간대 · 기록 날짜 · 창을 함께 남긴다
  const why = JSON.stringify({a14: [a14.visits14, a14.exported14], tz: Intl.DateTimeFormat().resolvedOptions().timeZone, envTZ: process.env.TZ ?? null, offsetMin: new Date(h.clock.t).getTimezoneOffset(),
    now: S.dateOf(h.clock.t), from: S.shiftDays(h.clock.t, -13), startDate: S.dateOf(startAt), opened: h.index().openedEvents.map(e => e.date), exported: h.index().exportedEvents.map(e => e.date)});
  assert.deepEqual([a14.visits14, a14.exported14], [0, 0], '14일 뒤 00:00에는 달력 창 밖 ' + why);
});

test('macOS 2단계: FFmpeg 8.1.4 LGPL-2.1 안내의 72칸 줄바꿈(GNU Lesser General Public\\nLicense)을 LGPL로 읽고, GPL · nonfree는 계속 거절한다', async t => {
  const LGPL_814 = 'ffmpeg version 8.1.4 Copyright (c) 2000-2026 the FFmpeg developers\nFFmpeg is free software; you can redistribute it and/or modify\nit under the terms of the GNU Lesser General Public\nLicense as published by the Free Software Foundation; either\nversion 2.1 of the License, or (at your option) any later version.\n';
  const GPL = 'ffmpeg is free software; you can redistribute it and/or modify it under the terms of the GNU General\r\n  Public License as published by the Free Software Foundation; either version 3 of the License\n';
  assert.equal(R.ffmpegLicenseKind(LGPL_814), 'LGPL');
  assert.equal(R.ffmpegLicenseKind('GNU   Lesser\tGeneral\r\nPublic License'), 'LGPL');
  assert.equal(R.ffmpegLicenseKind('GNU Lesser General Public License'), 'LGPL', '한 줄 표기(기존)도 그대로');
  assert.equal(R.ffmpegLicenseKind(GPL), 'GPL');
  assert.equal(R.ffmpegLicenseKind(LGPL_814 + '\nThis version of ffmpeg has nonfree parts compiled in.\n'), 'NONFREE');
  assert.equal(R.ffmpegLicenseKind('MIT License'), null);
  assert.equal(R.ffmpegLicenseKind(''), null);
  // createFfmpeg 검증 경로 전체(해시 · -L · -encoders): 실행 파일 대역은 POSIX 셸 대본으로 만든다(Windows는 위 판정 단위 시험으로 같은 정규식을 본다)
  if (process.platform !== 'win32') {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-lic-'));
    t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
    const fake = (name, license) => {
      const file = path.join(dir, name);
      fs.writeFileSync(file, '#!/bin/sh\nif [ "$3" = "-L" ]; then printf \'%s\' "$LIC_TEXT"; cat <<\'EOF\'\n' + license + 'EOF\nexit 0; fi\nif [ "$3" = "-encoders" ]; then echo " V....D libopenh264           OpenH264 H.264 / AVC / MPEG-4 AVC codec (codec h264)"; echo " A....D aac                  AAC (Advanced Audio Coding)"; exit 0; fi\nexit 1\n', {mode: 0o755});
      return file;
    };
    const verify = async (license, licenses) => {
      const ffmpegPath = fake('ffmpeg-' + crypto.randomBytes(4).toString('hex'), license), ffprobePath = fake('ffprobe-' + crypto.randomBytes(4).toString('hex'), '');
      return R.createFfmpeg({ffmpegPath, ffprobePath, pins: {ffmpeg: sha(fs.readFileSync(ffmpegPath)), ffprobe: sha(fs.readFileSync(ffprobePath))}, licenses}).verify();
    };
    assert.deepEqual(await verify(LGPL_814, ['LGPL']), {license: 'LGPL', h264: 'libopenh264'});
    await assert.rejects(verify(GPL, ['LGPL']), e => e.code === 'SHORTFORM_FFMPEG_MISSING', 'LGPL만 허용하면 GPL 빌드는 거절');
    await assert.rejects(verify(LGPL_814 + 'nonfree\n', ['LGPL', 'GPL']), e => e.code === 'SHORTFORM_FFMPEG_MISSING', 'nonfree는 거절');
    await assert.rejects(verify('no license text\n', ['LGPL', 'GPL']), e => e.code === 'SHORTFORM_FFMPEG_MISSING');
  }
});

test('GC18: 엔드카드 제목 색은 plan.brand.primary 명도로 정한다(밝은 바탕 0x111111, 어두운 바탕 0xFFFFFF)', () => {
  assert.equal(R.inkOn('#FFEE88'), '0x111111');
  assert.equal(R.inkOn('#112233'), '0xFFFFFF');
});

test('GC12 · C3: 렌더에 쓴 자산을 지운 뒤에도 AI 표시 확인은 저장된 표시 기록으로 다시 계산해 성공한다', NEED, async t => {
  const h = harness(t);
  await ready(h, {photoDecl: PHOTO_DECL({aiGenerated: 'unknown', realistic: 'unknown'})});
  const v = await makeVideo(h);
  assert.equal(v.manifest.tiktok.manualToggleState, 'required');
  const s = await h.call('snapshot', {storeId: h.storeId});
  const photo = s.assets.find(a => a.kind === 'store_photo');
  assert.equal((await h.call('deleteAsset', {storeId: h.storeId, kind: 'store_photo', assetId: photo.assetId, expectedVersion: s.rev, confirmToken: photo.deleteToken})).ok, true);
  const c = await h.call('confirmPlatformAiDisclosure', {storeId: h.storeId, runId: v.runId, version: v.version, mp4Sha256: v.manifest.mp4Sha256});
  assert.equal(c.ok, true, JSON.stringify(c).slice(0, 300));
  assert.deepEqual([c.manifest.tiktok.manualToggleState, c.manifest.c2paAiLabelCompliant, c.manifest.anyAiGenerated], ['confirmed', true, true]);
  assert.equal(c.manifest.youtube.uniqueStoreAssetCount, v.manifest.youtube.uniqueStoreAssetCount, '렌더 때 센 사용 자산 수 그대로');
});

test('GC14 · C4: 글자 고치기 도중 cancel은 그 작업만 멈추고 완성본 상태와 파일을 보존한다', NEED, async t => {
  const h = harness(t);
  await ready(h);
  const v = await makeVideo(h);
  const out = path.join(h.storeDir(), 'runs', v.runId, 'output.mp4');
  const before = sha(fs.readFileSync(out));
  const hold = pause(h.hooks, 'beforeCompose');
  const revising = h.call('reviseText', {storeId: h.storeId, runId: v.runId, baseVersion: v.version, edits: {lastPhrase: '이번 주에 만나요'}});
  await hold.started;
  // 취소는 멈춘 작업이 실제로 끝나고 정리될 때까지 기다린 뒤 답한다
  const cancelling = h.call('cancel', {storeId: h.storeId, runId: v.runId});
  assert.equal(await settled(cancelling, 200), false, '작업이 끝나기 전에는 취소 답을 주지 않는다');
  hold.off();
  const c = await cancelling;
  assert.deepEqual([c.ok, c.cancelled], [true, true]);
  assert.equal((await revising).code, 'SHORTFORM_CANCELLED');
  const row = runRow(h, v.runId);
  assert.deepEqual([row.status, row.version, row.mp4Sha256], ['completed', v.version, before], '완성본 상태 · 판본 보존');
  assert.equal(sha(fs.readFileSync(out)), before, '완성본 파일 보존');
  assert.equal((await h.call('cancel', {storeId: h.storeId, runId: v.runId})).code, 'SHORTFORM_NOT_CANCELLABLE', '진행 중인 작업이 없으면 취소할 것이 없다');
});

/* ════════════ 2차 교차검수(R2) 회귀 ════════════ */

test('R2 GA11: 같은 로그인 재발행은 작업을 끊지 않고({changed:false}), 회원 · 세대가 바뀌거나 인자 없이 부르면 끊는다. main.cjs는 바뀐 때만 auth_changed를 알린다', async t => {
  const h = harness(t, {ff: {ffmpegPath: null}});
  let kills = 0;
  const realKill = h.host.ff.killAll;
  h.host.ff.killAll = async () => { kills += 1; return realKill.call(h.host.ff); };
  const aborted = [];
  h.host.ops.controllers.set('x/y/z', {ac: {abort: e => aborted.push(e?.code)}, assetIds: []});
  const same = {signedIn: true, account: {synk_user_id: 'member-a'}, sessionGeneration: 1};
  const r1 = h.host.accountChanged(same);
  assert.equal(r1.changed, false);
  assert.deepEqual(await r1, {changed: false});
  assert.deepEqual([kills, aborted.length], [0, 0], '같은 회원 · 같은 세대는 아무것도 끊지 않는다');
  const r2 = h.host.accountChanged({...same, sessionGeneration: 2});
  assert.equal(r2.changed, true);
  await r2;
  assert.deepEqual([kills, aborted], [1, ['AUTH_CHANGED']]);
  assert.equal(h.host.accountChanged({...same, sessionGeneration: 2}).changed, false, '바뀐 뒤 같은 상태 재발행은 다시 무중단');
  assert.equal(h.host.accountChanged({signedIn: false}).changed, true, '로그아웃');
  await h.host.accountChanged();
  assert.equal(kills, 3, '인자 없이 부르면 늘 끊는다(기존 호출 호환)');
  h.host.ops.controllers.delete('x/y/z');
  const main = fs.readFileSync(path.join(DESKTOP, 'src', 'main.cjs'), 'utf8');
  assert.match(main, /solioShortformService\.accountChanged\(state\)\?\.changed!==false/);
  assert.match(main, /if\(changed\)sendDesktop\('synk:solio-shortform-progress',\{storeId:null,runId:null,status:'auth_changed'\}\)/);
});

test('R2 GA1: 부서 조회를 기다리는 사이 가게 지우기가 끝나면 SHORTFORM_WIPED이고 지워진 가게 원장을 다시 만들지 않는다', NEED, async t => {
  const h = harness(t);
  await ready(h);
  const s = await h.call('snapshot', {storeId: h.storeId});
  const started = deferred(), gate = deferred();
  let blocked = false;
  h.deptGate = async () => { if (blocked) return; blocked = true; started.resolve(); await gate.p; };
  const planning = h.call('plan', {storeId: h.storeId, preset: 'sf-cafe-15s', brief: '지우기 경합 소식', facts: FACTS, brand: BRAND});
  await started.p;
  const w = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
  assert.equal(w.ok, true, JSON.stringify(w));
  gate.resolve();
  assert.equal((await planning).code, 'SHORTFORM_WIPED');
  assert.equal(fs.existsSync(h.storeDir()), false, '지워진 가게 폴더가 되살아나지 않는다');
  // 가게를 고르지 않은 snapshot(기본 가게)도 같은 사이 지우기가 있으면 옛 원장을 내주지 않는다
  await ready(h);
  const s2 = await h.call('snapshot', {storeId: h.storeId});
  blocked = false;
  const gate2 = deferred(), started2 = deferred();
  h.deptGate = async () => { if (blocked) return; blocked = true; started2.resolve(); await gate2.p; };
  const snap = h.call('snapshot', {reason: 'enter_room', roomSessionId: 'room-session-0001'});
  await started2.p;
  assert.equal((await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s2.wipeTokens.store})).ok, true);
  gate2.resolve();
  assert.equal((await snap).code, 'SHORTFORM_WIPED');
  assert.equal(fs.existsSync(h.storeDir()), false);
});

test('R2 GA2 · GA3 · CA5: wipe는 활성 변이를 기다린 뒤 원장 판본 · 부서 권한을 다시 보고, 바뀌었으면 지우지 않는다. 열쇠 만료는 now()로 본다', NEED, async t => {
  const h = harness(t);
  await ready(h);
  let s = await h.call('snapshot', {storeId: h.storeId});
  // 기다리는 동안 진행 중이던 저장이 새 판본을 확정
  h.hooks.wipeBeforeDrain = async () => {
    await h.host.store.line(h.hash, async () => { const idx = await h.host.store.readIndex(h.hash, h.storeId); idx.rev += 1; await h.host.store.writeIndex(h.hash, h.storeId, idx); });
  };
  const w1 = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
  delete h.hooks.wipeBeforeDrain;
  assert.equal(w1.code, 'SHORTFORM_CONFIRM_TOKEN_INVALID');
  assert.ok(fs.existsSync(h.storeDir()), '새 판본이 확정됐으면 지우지 않는다');
  // 기다리는 동안 부서 권한 회수
  s = await h.call('snapshot', {storeId: h.storeId});
  h.hooks.wipeBeforeDrain = () => { h.depts.splice(0, 1); };
  const w2 = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
  delete h.hooks.wipeBeforeDrain;
  h.depts.unshift({id: 'dept-cafe-01', name: '동네 카페'});
  assert.equal(w2.code, 'NOT_ALLOWED');
  assert.ok(fs.existsSync(h.storeDir()), '회수된 부서는 지우지 않는다');
  // 만료
  s = await h.call('snapshot', {storeId: h.storeId});
  h.clock.t += S.CONFIRM_TTL + 1;
  assert.equal((await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store})).code, 'SHORTFORM_CONFIRM_TOKEN_INVALID');
  assert.ok(fs.existsSync(h.storeDir()));
});

test('R2 GA3 · GA7 · A2: media는 바이트를 읽은 뒤 로그인 · 부서 권한 · 지우기 세대를 다시 보고, plan은 AI 문구를 받은 뒤 회수된 부서의 계획을 저장하지 않는다', NEED, async t => {
  const h = harness(t);
  await ready(h);
  const s = await h.call('snapshot', {storeId: h.storeId});
  const mascot = s.assets.find(a => a.kind === 'mascot');
  const ok = await h.call('media', {storeId: h.storeId, kind: 'asset', assetId: mascot.assetId});
  assert.equal(ok.ok, true);
  const real = h.host.store.readBytes;
  h.host.store.readBytes = async (...a) => { const b = await real(...a); h.depts.splice(0, 1); return b; };
  assert.equal((await h.call('media', {storeId: h.storeId, kind: 'asset', assetId: mascot.assetId})).code, 'NOT_ALLOWED');
  h.depts.unshift({id: 'dept-cafe-01', name: '동네 카페'});
  h.host.store.readBytes = async (...a) => { const b = await real(...a); h.host.store.bumpEpoch(h.hash, 'store', h.storeId)(); return b; };
  assert.equal((await h.call('media', {storeId: h.storeId, kind: 'asset', assetId: mascot.assetId})).code, 'SHORTFORM_WIPED');
  h.host.store.readBytes = real;
  // plan: AI 문구를 기다리는 사이 부서 회수
  const runsBefore = h.index().runs.length;
  h.aiCopy = () => { h.depts.splice(0, 1); return ['겨울 딸기 라떼', '창가 자리에서']; };
  const p = await h.call('plan', {storeId: h.storeId, preset: 'sf-cafe-15s', brief: '부서 회수 소식', facts: FACTS, brand: BRAND, useAiCopy: true});
  h.depts.unshift({id: 'dept-cafe-01', name: '동네 카페'});
  assert.equal(p.code, 'NOT_ALLOWED');
  assert.equal(h.index().runs.length, runsBefore, '회수된 부서의 계획은 저장하지 않는다');
});

test('R2 GA7: snapshot은 응답 직전 지우기 세대를 다시 보고, 그 사이 지우기가 있었으면 옛 자산 목록을 내주지 않는다', NEED, async t => {
  const h = harness(t);
  await ready(h);
  const real = h.host.store.classifyCandidates;
  h.host.store.classifyCandidates = async list => { h.host.store.bumpEpoch(h.hash, 'store', h.storeId)(); return real(list); };
  const r = await h.call('snapshot', {storeId: h.storeId});
  h.host.store.classifyCandidates = real;
  assert.deepEqual(r, {ok: false, code: 'SHORTFORM_WIPED'});
});

test('R2 CA1: 디스크가 차서 방 진입 기록을 못 써도 snapshot은 최신 원장으로 방을 열고 삭제 열쇠를 준다', NEED, async t => {
  const h = harness(t);
  await ready(h);
  h.hooks.beforeIndexWrite = () => 'ENOSPC';
  const r = await h.call('snapshot', {storeId: h.storeId, reason: 'enter_room', roomSessionId: 'room-session-full'});
  delete h.hooks.beforeIndexWrite;
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  assert.equal(r.assets.length, 2);
  assert.equal(typeof r.wipeTokens.store, 'string');
  assert.ok(r.assets.every(a => typeof a.deleteToken === 'string'));
});

test('R2 GA6 · CA2 · CA3: 회원 통째 삭제는 모든 가게를 먼저 읽고, 한 가게라도 읽기 오류면 아무것도 지우지 않으며, 지우는 도중 로그인이 바뀌어도 모은 보존 후보를 돌려준다', NEED, async t => {
  const h = harness(t);
  await ready(h);
  await ready(h, {storeId: h.storeId2});
  const p = await planOk(h);
  const half = path.join(h.out, 'half.mp4'); fs.writeFileSync(half, 'x');
  const st = fs.lstatSync(half, {bigint: true});
  fs.mkdirSync(path.join(h.storeDir(), 'runs', p.runId), {recursive: true});
  fs.writeFileSync(path.join(h.storeDir(), 'runs', p.runId, 'export-journal.json'), JSON.stringify({phase: 'staging', bootId: 'previous-boot', mp4Path: half, mp4Created: true,
    mp4Stat: {dev: String(st.dev), ino: String(st.ino)}, manifestPath: path.join(h.out, 'half.shortform-manifest.json'), manifestCreated: false, manifestStat: null}));
  let s = await h.call('snapshot', {});
  // 두 번째 가게 원장 읽기가 일시 IO 오류
  const realRead = h.host.store.readIndex;
  let armed = false;
  h.hooks.wipeBeforeDrain = () => { armed = true; };
  h.host.store.readIndex = async (hash, sid, ...rest) => { if (armed && sid === h.storeId2) throw Object.assign(new Error('io'), {code: 'STORAGE'}); return realRead(hash, sid, ...rest); };
  const w1 = await h.call('wipe', {scope: 'member', confirmToken: s.wipeTokens.member});
  h.host.store.readIndex = realRead;
  delete h.hooks.wipeBeforeDrain;
  assert.equal(w1.code, 'STORAGE');
  assert.ok(fs.existsSync(h.storeDir()) && fs.existsSync(h.storeDir(h.storeId2)), '어느 가게도 지우지 않았다');
  // 한 가게를 지운 뒤 계정 전환
  s = await h.call('snapshot', {});
  let deletes = 0;
  h.hooks.wipeBeforeDelete = () => { deletes += 1; if (deletes === 2) h.auth.sessionGeneration += 1; };
  const w2 = await h.call('wipe', {scope: 'member', confirmToken: s.wipeTokens.member});
  delete h.hooks.wipeBeforeDelete;
  assert.equal(w2.code, 'AUTH_CHANGED');
  assert.ok(Array.isArray(w2.preserved) && w2.preserved.some(x => x.path === half && x.classification === 'confirmed_incomplete_artifact'), JSON.stringify(w2));
});

test('R2 GA13: wipe 멱등 재생은 옛 보존 판정을 고정하지 않고 지금 디스크로 다시 대조한다', NEED, async t => {
  const h = harness(t);
  await ready(h);
  const p = await planOk(h);
  const half = path.join(h.out, 'half.mp4'); fs.writeFileSync(half, 'x');
  const st = fs.lstatSync(half, {bigint: true});
  fs.mkdirSync(path.join(h.storeDir(), 'runs', p.runId), {recursive: true});
  fs.writeFileSync(path.join(h.storeDir(), 'runs', p.runId, 'export-journal.json'), JSON.stringify({phase: 'staging', bootId: 'previous-boot', mp4Path: half, mp4Created: true,
    mp4Stat: {dev: String(st.dev), ino: String(st.ino)}, manifestPath: path.join(h.out, 'half.shortform-manifest.json'), manifestCreated: false, manifestStat: null}));
  const s = await h.call('snapshot', {storeId: h.storeId});
  const input = {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store, requestId: 'req-wipe-replay1'};
  const w1 = await h.host.wipe(input);
  assert.equal(w1.ok, true);
  assert.ok(w1.preserved.some(x => x.path === half));
  assert.equal(Object.getOwnPropertySymbols(w1).length, 0, '안쪽 표식은 밖으로 나가지 않는다');
  fs.rmSync(half);
  const w2 = await h.host.wipe(input);
  assert.deepEqual([w2.ok, w2.replayed], [true, true]);
  assert.equal(w2.preserved.some(x => x.path === half), false, '사라진 파일을 확인된 잔여물로 안내하지 않는다');
});

test('R2 CA7: 열쇠 만료 · 저장 오류 같은 잠깐의 실패는 기억하지 않아 같은 requestId로 다시 하면 새로 처리한다', NEED, async t => {
  const h = harness(t);
  await ready(h);
  const s = await h.call('snapshot', {storeId: h.storeId});
  const photo = s.assets.find(a => a.kind === 'store_photo');
  const base = {storeId: h.storeId, kind: 'store_photo', assetId: photo.assetId, expectedVersion: s.rev, requestId: 'req-retry-del01'};
  assert.equal((await h.host.deleteAsset({...base, confirmToken: 'bad'})).code, 'SHORTFORM_CONFIRM_TOKEN_INVALID');
  h.hooks.beforeIndexWrite = () => 'ENOSPC';
  assert.equal((await h.host.deleteAsset({...base, confirmToken: photo.deleteToken})).code, 'STORAGE');
  delete h.hooks.beforeIndexWrite;
  const ok = await h.host.deleteAsset({...base, confirmToken: photo.deleteToken});
  assert.deepEqual([ok.ok, ok.replayed], [true, undefined]);
});

test('R2 GA10 · GA5 · GA9: 쓰는 합성이 없으면 한 차례 안에서 바로 지우고, 지우지 못한 파일은 orphanFiles로 남겨 다음 방 열기에서 지우며, 남은 work-import 임시 폴더도 쓸어 낸다', NEED, async t => {
  const h = harness(t);
  await ready(h, {photos: [F.photo, F.photo2]});
  const s = await h.call('snapshot', {storeId: h.storeId});
  const photo = s.assets.find(a => a.kind === 'store_photo');
  const realCancel = h.host.ops.cancelByAsset;
  h.host.ops.cancelByAsset = async () => { throw new Error('쓰는 합성이 없으면 부르지 않는다'); };
  const realRemove = h.host.store.removeFile;
  let tries = 0;
  h.host.store.removeFile = async (...a) => { tries += 1; throw Object.assign(new Error('busy'), {code: 'STORAGE'}); };
  const d = await h.call('deleteAsset', {storeId: h.storeId, kind: 'store_photo', assetId: photo.assetId, expectedVersion: s.rev, confirmToken: photo.deleteToken});
  h.host.store.removeFile = realRemove;
  h.host.ops.cancelByAsset = realCancel;
  assert.equal(d.ok, true, JSON.stringify(d));
  assert.equal(tries, 2, '한 번 더 해 본다');
  const file = path.join(h.storeDir(), 'photos', photo.assetId + '.jpg');
  assert.ok(fs.existsSync(file));
  const rel = S.KIND_DIR.store_photo + '/' + photo.assetId + '.jpg';
  assert.ok((h.index().orphanFiles || []).includes(rel), JSON.stringify(h.index().orphanFiles));
  // 강제 종료로 남은 반입 임시 폴더
  const stray = path.join(h.storeDir(), 'work-import-' + S.newId());
  fs.mkdirSync(stray); fs.writeFileSync(path.join(stray, 'src.jpg'), fs.readFileSync(F.photo));
  const again = await h.call('snapshot', {storeId: h.storeId});
  assert.equal(again.ok, true);
  assert.equal(fs.existsSync(file), false, '고아 자산 파일을 디스크에서 지운다');
  assert.deepEqual(h.index().orphanFiles || [], []);
  assert.equal(fs.readdirSync(h.storeDir()).filter(n => n.startsWith('work-import-')).length, 0, 'EXIF가 남은 원본 임시 폴더 0건');
});

test('R2 GA8 · GC12: 반입은 열기 전에 lstat을 먼저 적고, 음원 길이 측정은 가게 범위로 묶여 지우기가 끊을 수 있다', () => {
  const src = fs.readFileSync(path.join(DESKTOP, 'src', 'solio-shortform-host.cjs'), 'utf8');
  const body = src.slice(src.indexOf('async function readPicked'), src.indexOf('/* 개수 한도'));
  assert.ok(body.indexOf('fsp.lstat(real') > -1 && body.indexOf('fsp.lstat(real') < body.indexOf('fsp.open(real'), 'lstat이 open보다 먼저');
  assert.match(src, /R\.probeDuration\(ff, work, 'src\.' \+ ext, ext, \{scope: held\.hash \+ '\/' \+ value\.storeId\}\)/);
});

test('R2 GA12: dispose는 진행 중 디스크 변이가 끝날 때까지 기다린 뒤 잠금을 닫고, 상한 시간이 지나면 걸리지 않고 끝나며, 그 뒤 호출은 받지 않는다', NEED, async t => {
  const h = harness(t);
  await ready(h);
  const hold = pause(h.hooks, 'beforeSnapshotWrite');
  const snap = h.call('snapshot', {storeId: h.storeId, reason: 'enter_room', roomSessionId: 'room-session-dispose'});
  await hold.started;
  let lockClosed = false;
  const realDispose = h.host.winlock.dispose?.bind(h.host.winlock);
  h.host.winlock.dispose = async () => { lockClosed = true; await realDispose?.(); };
  const disposing = h.host.dispose({timeoutMs: 5000});
  assert.equal(await settled(disposing, 300), false, '쓰기가 끝나기 전에는 끝내지 않는다');
  assert.equal(lockClosed, false);
  hold.release();
  await disposing;
  assert.equal(lockClosed, true);
  assert.equal((await snap).ok, true, '진행 중이던 쓰기는 끝까지 마친다');
  assert.deepEqual(await h.call('snapshot', {storeId: h.storeId}), {ok: false, code: 'NOT_AVAILABLE'});
  // 상한 시간
  const h2 = harness(t);
  await ready(h2);
  const hold2 = pause(h2.hooks, 'beforeSnapshotWrite');
  const snap2 = h2.call('snapshot', {storeId: h2.storeId, reason: 'enter_room', roomSessionId: 'room-session-stuck1'});
  await hold2.started;
  const t0 = Date.now();
  await h2.host.dispose({timeoutMs: 300});
  assert.ok(Date.now() - t0 < 3000, '영원히 걸리지 않는다');
  hold2.off();
  await snap2;
});

test('R2 A4: preload는 음원 선언의 containsHumanFace · realistic null을 본체처럼 받는다', async () => {
  const vm = require('node:vm');
  const calls = [], exposed = [];
  const ctx = vm.createContext({require: () => ({contextBridge: {exposeInMainWorld: (n, v) => exposed.push([n, v])},
    ipcRenderer: {invoke: async (...a) => { calls.push(a); return {ok: true}; }, send: () => {}, on: () => {}, removeListener: () => {}}, webUtils: {getPathForFile: () => ''}}), process: {argv: []}});
  vm.runInContext(fs.readFileSync(path.join(DESKTOP, 'src', 'preload.cjs'), 'utf8'), ctx);
  const bridge = exposed[0][1].solioShortform;
  const decl = {rightsConfirmed: true, aiGenerated: 'no', assetStyle: null, containsHumanFace: null, realistic: null, mascotName: null};
  const r = await bridge.saveAsset(vm.runInContext('(' + JSON.stringify({storeId: 'a'.repeat(16), kind: 'bgm', declaration: decl, requestId: 'req-00000001'}) + ')', ctx));
  assert.deepEqual(JSON.parse(JSON.stringify(r)), {ok: true});
  assert.deepEqual(JSON.parse(JSON.stringify(calls.at(-1)[1].declaration)), decl);
  assert.ok(checkInput('saveAsset', {storeId: 'a'.repeat(16), kind: 'bgm', declaration: decl, requestId: 'req-00000001'}));
});

/* ════════════ 앱의 삭제 차례와 만나는 자리(솔리오 통합 합류 설계 5-1절 「자기 세대를 가진 서비스」) ════════════ */
const GUARD = require('../src/write-guard.cjs');
function appWipe(t, h) {
  const {classifyPath} = require('../src/storage-roots.cjs'), {createDesktopDataWipe} = require('../src/data-wipe-desktop.cjs');
  const key = {generation: 1, member: 'member-a'}, boxes = [];
  GUARD.configure({classifyPath: classifyPath(h.userData, {configFingerprint: 'f'}), currentKey: () => key});
  t.after(() => GUARD.resetForTest());
  const wipe = createDesktopDataWipe({userData: h.userData, getWindow: () => null, readKey: () => key, sameKey: () => true, seeds: {configFingerprint: 'f'}, invalidate() {}, block() {}, republish() {},
    dialog: {showMessageBox: async options => { boxes.push(options); return {response: 1}; }},
    services: () => [{product: 'shortform', compartments: ['company'], timeoutMs: 15_000, notices: true, wipeVolatile: scope => h.host.wipeVolatile(scope, h.wipeTimes), wipeStored: scope => h.host.wipeStored(scope)}]});
  return {wipe, boxes, told: () => boxes.filter(b => b.buttons.length === 1).at(-1)};
}

test('계정 화면의 지우기: 저장 중에 지워도 고객 폴더에 남은 파일을 확인한 식별값과 함께 알리고, 앱 자료는 남기지 않으며, 그 뒤의 새 일은 된다', NEED_WIN, async t => {
  for (const scope of ['company', 'member']) {
    const h = harness(t), app = appWipe(t, h);
    await ready(h);
    const v = await makeVideo(h), half = path.join(h.out, 'half.mp4');
    const hold = pause(h.hooks, 'afterFirstCreate');
    h.dialogs.save.push(half);
    const exp = h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version});
    await hold.started;
    const wiping = scope === 'member' ? app.wipe.member() : app.wipe.compartment('company');
    await new Promise(r => setTimeout(r, 200));
    hold.off();
    assert.equal((await exp).ok, false);
    const r = await wiping;
    assert.equal(r.ok, true, JSON.stringify(r.failed));
    assert.deepEqual(r.preserved.map(p => [p.path, p.classification]), [[half, 'confirmed_incomplete_artifact']], scope);
    assert.ok(fs.existsSync(half), '고객 파일은 지우지 않는다');
    assert.equal(fs.existsSync(path.join(h.userData, 'SolioShortform', 'm-' + h.hash, 'company')), false, scope);
    await tick();
    assert.match(app.told().detail, /저장하다 멈춘 파일이 남아 있습니다/); assert.ok(app.told().detail.includes(half));
    await ready(h);
    assert.equal((await makeVideo(h)).version, 1, '지운 뒤의 새 일은 막히지 않는다');
  }
});

test('계정 화면의 지우기: 식별값을 적기 전에 잠겼어도, 저장이 상한 안에 물러나지 않아도 지금까지 만든 파일을 알린다', NEED_WIN, async t => {
  const h = harness(t), app = appWipe(t, h);
  await ready(h);
  const v = await makeVideo(h), half = path.join(h.out, 'stuck.mp4');
  const hold = pause(h.hooks, 'afterFirstCreate');
  h.dialogs.save.push(half);
  const exp = h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version});
  await hold.started;
  // 저널에는 「아직 만들지 않음」으로 남은 때를 흉내 낸다(잠금이 식별값 기록을 막은 자리)
  const file = path.join(h.storeDir(), 'runs', v.runId, 'export-journal.json');
  fs.writeFileSync(file, JSON.stringify({...JSON.parse(fs.readFileSync(file, 'utf8')), mp4Created: false, mp4Stat: null}));
  const r = await app.wipe.compartment('company');
  assert.ok(r.preserved.some(p => p.path === half && p.classification === 'confirmed_incomplete_artifact'), JSON.stringify(r.preserved));
  assert.deepEqual(r.failed, [], '앱 자료를 다 지웠다(남았으면 다음 지우기가 그 기록을 읽어 다시 알리는 것이 맞다)');
  assert.deepEqual((await app.wipe.compartment('company')).preserved, [], '그 저장이 아직 멈춰 있어도 알린 자리를 또 내지 않는다');
  hold.off();
  assert.equal((await exp).ok, false);
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.ok(fs.existsSync(half));
  assert.equal(fs.existsSync(path.join(h.storeDir(), 'runs', v.runId, 'export-journal.json')), false, '늦게 끝난 저장이 저널을 되살리지 않는다');
  assert.deepEqual((await app.wipe.compartment('company')).preserved, [], '이미 알린 자리를 다음 지우기가 또 내지 않는다');
});

test('계정 화면의 지우기: 앞선 회차가 남긴 안내는 이번에 방을 열지 않았어도 읽어 알린다. 개인 칸 지우기는 건드리지 않는다', NEED_WIN, async t => {
  const h = harness(t);
  await ready(h);
  const v = await makeVideo(h), half = path.join(h.out, 'old.mp4');
  fs.writeFileSync(half, 'half');
  const st = fs.lstatSync(half, {bigint: true});
  const file = path.join(h.storeDir(), 'index.json'), idx = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({...idx, unfinishedExportNotices: [{path: half, created: true, stat: {dev: String(st.dev), ino: String(st.ino)}, at: 1}]}));
  await h.restart();
  const app = appWipe(t, h);
  assert.deepEqual((await app.wipe.compartment('personal')).preserved, []);
  assert.ok(runRow(h, v.runId));
  const r = await app.wipe.compartment('company');
  assert.deepEqual(r.preserved.map(p => [p.path, p.classification]), [[half, 'confirmed_incomplete_artifact']]);
  assert.equal(fs.existsSync(h.storeDir()), false);
});

test('계정 화면의 지우기: 깨진 기록은 깨졌다고 알리며 지우고, 디스크 대조가 늦어도 모은 자리는 돌려주며, 한 번 알린 자리를 다음 지우기가 또 내지 않는다', NEED_WIN, async t => {
  const h = harness(t), app = appWipe(t, h);
  await ready(h);
  const half = path.join(h.out, 'late.mp4'); fs.writeFileSync(half, 'half');
  const file = path.join(h.storeDir(), 'index.json'), idx = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({...idx, unfinishedExportNotices: [{path: half, created: true, stat: null, at: 1}]}));
  const scope = {member: 'member-a', compartment: 'company', product: null}, {classifyCandidates} = h.host.store;
  await h.host.wipeVolatile(scope);
  h.host.store.classifyCandidates = () => new Promise(() => {});
  assert.deepEqual(await h.host.wipeStored(scope, {checkMs: 50}), {preserved: [{path: half, classification: 'ownership_unconfirmed'}]});
  h.host.store.classifyCandidates = classifyCandidates;
  fs.writeFileSync(file, '{깨짐');
  const r = await app.wipe.compartment('company');
  assert.equal(r.ok, true, JSON.stringify(r.failed)); assert.deepEqual(r.unreadable, ['shortform']); assert.equal(fs.existsSync(h.storeDir()), false);
  assert.match(app.told().detail, /깨진 기록이 있어/);
});

test('계정 화면의 지우기: 남긴 파일의 안내를 제때 다 읽지 못하면 원장을 지우지 않고 알리며, 다시 지우면 안내와 함께 지운다', NEED_WIN, async t => {
  const h = harness(t), app = appWipe(t, h);
  await ready(h);
  const half = path.join(h.out, 'slow.mp4'); fs.writeFileSync(half, 'half');
  const file = path.join(h.storeDir(), 'index.json'), idx = JSON.parse(fs.readFileSync(file, 'utf8')), st = fs.lstatSync(half, {bigint: true});
  fs.writeFileSync(file, JSON.stringify({...idx, unfinishedExportNotices: [{path: half, created: true, stat: {dev: String(st.dev), ino: String(st.ino)}, at: 1}]}));
  const {listStores} = h.host.store; let slow = true; h.wipeTimes = {readMs: 300};
  h.host.store.listStores = async hash => { if (slow) await new Promise(resolve => setTimeout(resolve, 1500)); return listStores(hash); };
  const first = await app.wipe.compartment('company');
  assert.deepEqual(first.failed, [{product: 'shortform', code: 'NOTICES_UNREAD'}]); assert.equal(fs.existsSync(file), true);
  slow = false; h.wipeTimes = undefined;
  const next = await app.wipe.compartment('company');
  assert.equal(next.ok, true, JSON.stringify(next.failed)); assert.deepEqual(next.preserved.map(p => p.path), [half]); assert.equal(fs.existsSync(h.storeDir()), false);
});

test('방의 통째 지우기: 지나간 확인 열쇠로 거절되면 잠그지 않고 돌던 저장이 끝까지 간다. 맞는 열쇠면 저장 중이던 파일을 알린다', NEED_WIN, async t => {
  const h = harness(t), app = appWipe(t, h);
  await ready(h);
  const v = await makeVideo(h), s = await h.call('snapshot', {storeId: h.storeId});
  const room = confirmToken => { const input = {scope: 'member', confirmToken, requestId: 'req-wipe' + crypto.randomUUID().slice(0, 8)}; return app.wipe.product('shortform', 'company', () => h.host.wipe(input), () => h.host.wipeReady(input)); };
  const hold = pause(h.hooks, 'afterFirstCreate');
  h.dialogs.save.push(path.join(h.out, 'done.mp4'));
  const exp = h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version});
  await hold.started;
  const target = {member: 'member-a', compartment: 'company', product: 'shortform'};
  const refused = room('old');
  assert.equal(GUARD.deleting(target), false);
  assert.equal((await refused).code, 'SHORTFORM_CONFIRM_TOKEN_INVALID');
  assert.equal(GUARD.deleting(target), false);
  hold.off();
  assert.equal((await exp).ok, true, '거절된 지우기는 돌던 저장을 끊지 않는다');
  assert.equal(app.boxes.length, 0);
  const s2 = await h.call('snapshot', {storeId: h.storeId});
  const hold2 = pause(h.hooks, 'afterFirstCreate'), cut = path.join(h.out, 'cut.mp4');
  h.dialogs.save.push(cut);
  const exp2 = h.call('exportVideo', {storeId: h.storeId, runId: v.runId, version: v.version});
  await hold2.started;
  const wiping = room(s2.wipeTokens.member);
  await new Promise(r => setTimeout(r, 200));
  hold2.off();
  assert.equal((await exp2).ok, false);
  const r = await wiping;
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.preserved.map(p => [p.path, p.classification]), [[cut, 'confirmed_incomplete_artifact']]);
});

test('지우는 중이거나 지운 범위의 옛 일은 FFmpeg를 새로 띄우지 않는다', async t => {
  t.after(() => GUARD.resetForTest());
  const target = {member: 'member-a', compartment: 'company', product: 'shortform'};
  const old = GUARD.capture({key: {generation: 1, member: 'member-a'}, product: 'shortform', compartment: 'company'});
  let ran = 0;
  const go = context => GUARD.run(context, () => R.runProcess(process.execPath, ['-e', '0'], {}, {onRun: () => { ran++; }}));
  const held = GUARD.beginWipe(target);
  const inside = GUARD.capture({key: {generation: 1, member: 'member-a'}, product: 'shortform', compartment: 'company'});
  await assert.rejects(go(old), {code: 'SHORTFORM_WIPED'}); await assert.rejects(go(inside), {code: 'SHORTFORM_WIPED'});
  held.unlock();
  await assert.rejects(go(old), {code: 'SHORTFORM_WIPED'});
  await go(GUARD.capture({key: {generation: 1, member: 'member-a'}, product: 'shortform', compartment: 'company'}));
});

/* ── 2단계 교차 검수 A1 · GA1 · GA2: macOS 불변 플래그(UF_IMMUTABLE) 해제는 지우기 직전 재확인을 모두 통과한 뒤에만 ── */
/* mode: 모든 파일의 답('ok' · 'enoent' · 'fail'). byName[파일 이름]이 있으면 그 파일만 따로 답한다(실제로 있는 파일에 거짓 ENOENT를 주지 않게).
   'ok'는 실제 도우미처럼 지금 디스크를 본다: 없으면 ENOENT, (dev, ino, 잠근 직후 ctime) 넷이 모두 같을 때만 cleared: true,
   하나라도 다르면 IDENTITY_MISMATCH, ctime이 빠진 요청은 EINVAL이다(GB6).
   onClear(이름)는 풀기 직전에 불린다(도중 로그아웃 · 권한 회수 흉내). results에 [이름, 답]을 모은다 */
const ctimeIdOf = st => ({ctimeSec: String(st.ctimeNs / 1000000000n), ctimeNsec: String(st.ctimeNs % 1000000000n)});
/* 실제 파일의 해제 대조용 식별값(dev, ino, 잠근 직후 ctime) */
/* 이미 푼 잠금(「dev:ino:ctime」). 실제 도우미처럼 처음 한 번만 cleared: true이고, 이미 풀린 파일을 다시 만나면 cleared: false(이미 해제됨)다(GC5) */
const clearedLocks = new Set();
const lockIdOfFile = f => { const st = fs.lstatSync(f, {bigint: true}); return {dev: String(st.dev), ino: String(st.ino), ...ctimeIdOf(st)}; };
function realClear(p, st) {
  if (!st || typeof st.ctimeSec !== 'string' || typeof st.ctimeNsec !== 'string') return {ok: false, code: 'EINVAL'};
  let now;
  // 도우미가 파일을 찾기 전에 연 부모 폴더의 (dev, ino). 부모 폴더가 없으면 두 칸이 빠진다
  let parent = {};
  try { const pst = fs.lstatSync(path.dirname(p), {bigint: true}); parent = {parentDev: String(pst.dev), parentIno: String(pst.ino)}; } catch { /* 부모 없음 */ }
  try { now = fs.lstatSync(p, {bigint: true}); } catch (e) { return e.code === 'ENOENT' ? {ok: true, cleared: false, reason: 'ENOENT', ...parent} : {ok: false, code: e.code || 'EIO'}; }
  const c = ctimeIdOf(now);
  if (String(now.dev) !== String(st.dev) || String(now.ino) !== String(st.ino) || c.ctimeSec !== st.ctimeSec || c.ctimeNsec !== st.ctimeNsec) return {ok: true, cleared: false, reason: 'IDENTITY_MISMATCH', ...parent};
  const key = [now.dev, now.ino, now.ctimeNs].join(':');
  if (clearedLocks.has(key)) return {ok: true, cleared: false};
  clearedLocks.add(key);
  return {ok: true, cleared: true};
}
function immutableLock() {
  const calls = [], results = [], byName = {}, seen = [];
  const answer = (mode, p, st) => (mode === 'ok' ? realClear(p, st) : mode === 'enoent' ? {ok: true, cleared: false, reason: 'ENOENT'} : {ok: false, code: 'EACCES'});
  const lock = {supported: true, platform: 'darwin', mode: 'ok', calls, results, byName, seen, onClear: null,
    clearImmutableByIdentity: async (p, st) => {
      const name = path.basename(p);
      calls.push(name);
      seen.push([name, {...st}]);
      await lock.onClear?.(name);
      const r = answer(byName[name] || lock.mode, p, st);
      results.push([name, r]);
      return r;
    },
    dispose: async () => {}};
  return lock;
}
function seedLockedJournals(h) {
  const half = path.join(h.out, 'half.mp4'), draft = path.join(h.out, 'draft.json');
  fs.writeFileSync(half, 'x'); fs.writeFileSync(draft, '{}');
  const idOf = lockIdOfFile;
  const runA = 'a'.repeat(32), runB = 'b'.repeat(32);
  for (const r of [runA, runB]) fs.mkdirSync(path.join(h.storeDir(), 'runs', r), {recursive: true});
  fs.writeFileSync(path.join(h.storeDir(), 'runs', runA, 'export-journal.json'), JSON.stringify({phase: 'staging', bootId: 'previous-boot', attemptId: 'c'.repeat(32),
    mp4Path: half, mp4Created: true, mp4Stat: idOf(half), mp4Locked: true, manifestPath: path.join(h.out, 'half.shortform-manifest.json'), manifestCreated: false, manifestStat: null, manifestLocked: false}));
  fs.writeFileSync(path.join(h.storeDir(), 'runs', runB, 'draft-export-journal.json'), JSON.stringify({phase: 'draft', bootId: 'previous-boot', draftPath: draft, draftCreated: true,
    draftStat: idOf(draft), draftLocked: true}));
  return {half, draft, journalA: path.join(h.storeDir(), 'runs', runA, 'export-journal.json'), journalB: path.join(h.storeDir(), 'runs', runB, 'draft-export-journal.json')};
}

test('A1 · GA1 · GA2: wipe는 4-1 수집에서 불변 플래그를 풀지 않고, 권한 회수 · 로그아웃이면 해제 0회로 멈추며, 해제 실패여도 영구 교착 없이 앱 자료를 지우고 보존 목록에 lockMayRemain을 단다', async t => {
  const lock = immutableLock();
  const h = harness(t, {winlock: lock});
  const seeded = seedLockedJournals(h);
  // 방을 열 때 복구가 풀기를 시도하지만 실패(EACCES) → 저널(초안 저널 포함)을 지키고 미완성 안내만 병합한다
  lock.mode = 'fail';
  let s = await h.call('snapshot', {storeId: h.storeId});
  assert.equal(s.ok, true, JSON.stringify(s).slice(0, 300));
  assert.deepEqual(lock.calls.sort(), ['draft.json', 'half.mp4']);
  assert.ok(fs.existsSync(seeded.journalA) && fs.existsSync(seeded.journalB), '해제 미확정 저널은 남는다');
  assert.equal(JSON.parse(fs.readFileSync(seeded.journalA, 'utf8')).mp4Locked, true);
  // 1) 지우기 대기 중 부서 권한 회수 → NOT_ALLOWED, 해제 0회.
  //    GB1: 진입 권한 검사는 통과하도록, 회수는 wipe 안(진입 뒤 대기 중)에서 한다
  lock.mode = 'ok'; lock.calls.length = 0;
  let depts = null, hookRan = false;
  h.hooks.wipeBeforeDrain = () => { hookRan = true; depts = h.depts.splice(0); };
  const w1 = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
  assert.equal(hookRan, true, '진입 권한 검사를 통과해 대기 단계까지 왔다');
  assert.equal(w1.code, 'NOT_ALLOWED');
  assert.deepEqual(lock.calls, [], '재확인 전에는 하나도 풀지 않는다');
  assert.ok(fs.existsSync(h.storeDir()), '아무것도 지우지 않았다');
  h.depts.push(...depts);
  delete h.hooks.wipeBeforeDrain;
  // 2) 지우기 대기 중 로그아웃 → AUTH_CHANGED, 해제 0회
  lock.mode = 'fail';
  s = await h.call('snapshot', {storeId: h.storeId});
  lock.mode = 'ok'; lock.calls.length = 0;
  h.hooks.wipeBeforeDrain = () => { h.auth.signedIn = false; };
  const w2 = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
  assert.equal(w2.code, 'AUTH_CHANGED');
  assert.deepEqual(lock.calls, []);
  h.auth.signedIn = true;
  delete h.hooks.wipeBeforeDrain;
  assert.ok(fs.existsSync(seeded.journalA) && fs.existsSync(seeded.journalB));
  // 3) 재확인은 통과했지만 해제 실패(EACCES) → 영구 STORAGE로 막지 않는다: 모든 대상을 한 번씩 풀어 보고, 앱 자료는 지우며,
  //    풀지 못한 고객 파일은 보존 목록에 lockMayRemain: true(까닭 코드)로 알린다
  lock.mode = 'fail';
  s = await h.call('snapshot', {storeId: h.storeId});
  lock.calls.length = 0;
  const w3 = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
  assert.equal(w3.ok, true, JSON.stringify(w3));
  assert.deepEqual(lock.calls.sort(), ['draft.json', 'half.mp4'], '첫 실패에서 멈추지 않고 모든 대상을 풀어 본다');
  assert.equal(fs.existsSync(h.storeDir()), false, '앱 자료는 지운다(회원 자료 삭제가 막히지 않는다)');
  assert.ok(fs.existsSync(seeded.half) && fs.existsSync(seeded.draft), '고객 파일 보존');
  for (const f of [seeded.half, seeded.draft]) {
    const row = w3.preserved.find(p => p.path === f);
    assert.ok(row, JSON.stringify(w3.preserved));
    assert.equal(row.lockMayRemain, true);
    assert.equal(row.unlockPendingReason, 'EACCES');
  }
});

test('P1 교착 해소 · GB6: 분리된 USB(VOLUME_MISSING)의 pendingUnlocks도 wipe를 막지 않고 lockMayRemain으로 알리며, 방 열기는 드라이브가 돌아오면 실제 (dev, ino, ctime)이 같을 때만 남은 잠금을 푼다', async t => {
  // 앞선 저장이 풀지 못하고 원장에 옮겨 둔 잠금 두 개: 외장 드라이브(usb 폴더)의 clip.mp4와 지금 있는 폴더의 kept.mp4.
  // 둘 다 실제로 만든 파일의 lstat (dev, ino, ctime)을 적고, usb 폴더를 옮겨 「분리」를 흉내 낸다(다시 옮기면 「재연결」)
  const seed = h => {
    const usb = path.join(h.root, 'usb'), unplugged = path.join(h.root, 'usb-unplugged');
    fs.mkdirSync(usb);
    const gone = path.join(usb, 'clip.mp4');
    fs.writeFileSync(gone, 'clip');
    const here = path.join(h.out, 'kept.mp4');
    fs.writeFileSync(here, 'x');
    fs.mkdirSync(h.storeDir(), {recursive: true});
    const pending = [{path: gone, stat: lockIdOfFile(gone), since: h.clock.t}, {path: here, stat: lockIdOfFile(here), since: h.clock.t}];
    fs.writeFileSync(path.join(h.storeDir(), 'index.json'), JSON.stringify({v: 1, rev: 0, pendingUnlocks: [...pending, pending[0]]}));
    fs.renameSync(usb, unplugged);
    return {gone, here, pending, plug: () => fs.renameSync(unplugged, usb)};
  };
  const lock = immutableLock();
  const h = harness(t, {winlock: lock});
  const {gone, pending, plug} = seed(h);
  let s = await h.call('snapshot', {storeId: h.storeId});
  assert.equal(s.ok, true, JSON.stringify(s).slice(0, 300));
  assert.deepEqual(lock.calls.sort(), ['clip.mp4', 'kept.mp4'], '겹친 항목은 한 번만 푼다');
  assert.deepEqual(lock.results.find(([n]) => n === 'kept.mp4')[1], {ok: true, cleared: true}, '있는 파일은 실제 식별값 대조 뒤 풀었다');
  assert.deepEqual(lock.results.find(([n]) => n === 'clip.mp4')[1], {ok: true, cleared: false, reason: 'ENOENT'}, '분리된 드라이브');
  // 모의 잠금이 받은 식별값은 원장에 적은 실제 (dev, ino, ctime) 그대로다
  assert.deepEqual(lock.seen.find(([n]) => n === 'kept.mp4')[1], {...pending[1].stat});
  assert.deepEqual(h.index().pendingUnlocks.map(p => p.path), [gone], '풀지 못한 것만 남는다');
  assert.deepEqual(h.index().pendingUnlocks[0].stat, pending[0].stat, 'ctime까지 그대로 지킨다');
  // 드라이브가 다시 연결됐다: 같은 파일(dev, ino, ctime 일치)이므로 실제로 풀고(cleared: true) 원장에서 뺀다
  plug();
  lock.calls.length = 0; lock.results.length = 0;
  s = await h.call('snapshot', {storeId: h.storeId});
  assert.equal(s.ok, true);
  assert.deepEqual(lock.results, [['clip.mp4', {ok: true, cleared: true}]]);
  assert.equal(h.index().pendingUnlocks, undefined, '남은 잠금 기록이 없다');
  // 같은 자리에 다른 파일(다른 ino)이면 IDENTITY_MISMATCH로 건드리지 않는다
  { const r = realClear(gone, {...pending[0].stat, ino: String(BigInt(pending[0].stat.ino) + 1n)}); assert.deepEqual([r.ok, r.cleared, r.reason], [true, false, 'IDENTITY_MISMATCH']); assert.match(r.parentIno, /^\d+$/); }
  assert.deepEqual(realClear(gone, {dev: pending[0].stat.dev, ino: pending[0].stat.ino}), {ok: false, code: 'EINVAL'}, 'ctime 없는 요청은 거절');
  // 통째 삭제: 분리된 드라이브 때문에 영구 실패하지 않는다(새 하네스: 드라이브가 분리된 채)
  const lock2 = immutableLock();
  const h2 = harness(t, {winlock: lock2});
  const seeded2 = seed(h2);
  s = await h2.call('snapshot', {storeId: h2.storeId});
  lock2.calls.length = 0;
  const w = await h2.call('wipe', {scope: 'member', confirmToken: s.wipeTokens.member});
  assert.equal(w.ok, true, JSON.stringify(w));
  assert.deepEqual(lock2.calls, ['clip.mp4']);
  assert.equal(fs.existsSync(path.join(h2.userData, 'SolioShortform', 'm-' + h2.hash)), false, '회원 자료를 지웠다');
  const row = w.preserved.find(p => p.path === seeded2.gone);
  assert.ok(row, '분리돼 보이지 않는 파일도 보존 목록에 남긴다: ' + JSON.stringify(w.preserved));
  assert.deepEqual([row.lockMayRemain, row.unlockPendingReason, row.classification], [true, 'VOLUME_MISSING', 'ownership_unconfirmed']);
});

test('GA2: 방을 열 때 남은 초안 저널(draftLocked: true)을 풀고 지우며 미완성 초안 안내를 남긴다', async t => {
  const lock = immutableLock();
  const h = harness(t, {winlock: lock});
  const seeded = seedLockedJournals(h);
  const s = await h.call('snapshot', {storeId: h.storeId});
  assert.equal(s.ok, true);
  assert.deepEqual(lock.calls.sort(), ['draft.json', 'half.mp4']);
  assert.equal(fs.existsSync(seeded.journalB), false);
  assert.equal(fs.existsSync(seeded.journalA), false);
  assert.ok(h.index().unfinishedExportNotices.some(n => n.path === seeded.draft && n.created === true));
  assert.ok(fs.existsSync(seeded.draft));
});

/* ════════════ 2단계 2회차 교차 검수(GA6 · GA7 · GA12 · GA13) 회귀 ════════════ */
test('GA6: wipe 4-4는 파일 하나를 풀기 직전마다 로그인 · 부서 권한을 다시 보고, 도중 로그아웃 · 권한 회수면 남은 파일을 건드리지 않는다', async t => {
  for (const what of ['logout', 'revoke']) {
    const lock = immutableLock();
    const h = harness(t, {winlock: lock});
    const seeded = seedLockedJournals(h);
    lock.mode = 'fail';
    const s = await h.call('snapshot', {storeId: h.storeId});
    lock.mode = 'ok'; lock.calls.length = 0;
    // 첫 파일을 푸는 동안 로그아웃 · 권한 회수
    lock.onClear = () => { lock.onClear = null; if (what === 'logout') h.auth.signedIn = false; else h.depts.splice(0); };
    const w = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
    assert.equal(w.code, what === 'logout' ? 'AUTH_CHANGED' : 'NOT_ALLOWED', what + JSON.stringify(w));
    assert.equal(lock.calls.length, 1, what + ': 두 번째 파일은 풀지 않았다');
    assert.ok(fs.existsSync(seeded.journalA) && fs.existsSync(seeded.journalB), '앱 자료 · 저널을 지우지 않았다');
  }
});

test('GA7: wipe 도중 다른 회원(B)으로 바뀌면 회원 A의 고객 폴더 경로를 한 건도 돌려주지 않는다(같은 회원의 세션 갱신은 기존처럼 돌려준다)', async t => {
  const run = async (switchAt, change) => {
    const lock = immutableLock();
    const h = harness(t, {winlock: lock});
    seedLockedJournals(h);
    lock.mode = 'fail';
    const s = await h.call('snapshot', {storeId: h.storeId});
    lock.mode = 'ok';
    const flip = () => change(h);
    if (switchAt === 'unlock') lock.onClear = () => { lock.onClear = null; flip(); };
    else h.hooks.wipeBeforeDelete = () => { delete h.hooks.wipeBeforeDelete; flip(); };
    return h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
  };
  const toB = h => { h.auth.account = {synk_user_id: 'member-b'}; h.auth.sessionGeneration = 7; };
  for (const at of ['unlock', 'delete']) {
    const w = await run(at, toB);
    assert.deepEqual(w, {ok: false, code: 'AUTH_CHANGED'}, at + ': 경로 0건');
    assert.equal(JSON.stringify(w).includes('half.mp4'), false);
  }
  // 같은 회원의 세션 갱신(로그인 그대로)은 모은 보존 후보를 함께 돌려준다
  const same = await run('delete', h => { h.auth.sessionGeneration += 1; });
  assert.equal(same.code, 'AUTH_CHANGED');
  assert.ok(Array.isArray(same.preserved) && same.preserved.some(p => p.path.endsWith('half.mp4')), JSON.stringify(same));
});

test('GA12 · GA13: 완성본(draftCommitted 초안 · committed pendingUnlocks)은 통째 삭제 · 방 열기가 미완성으로 오분류하지 않는다', async t => {
  const lock = immutableLock();
  const h = harness(t, {winlock: lock});
  const done = path.join(h.out, 'done.mp4'), half = path.join(h.out, 'half.mp4'), draft = path.join(h.out, 'draft.json');
  for (const f of [done, half, draft]) fs.writeFileSync(f, 'x');
  const idOf = lockIdOfFile;
  fs.mkdirSync(path.join(h.storeDir(), 'runs', 'b'.repeat(32)), {recursive: true});
  fs.writeFileSync(path.join(h.storeDir(), 'index.json'), JSON.stringify({v: 1, rev: 0, pendingUnlocks: [
    {path: done, stat: idOf(done), since: h.clock.t, committed: true}, {path: half, stat: idOf(half), since: h.clock.t, committed: false}]}));
  fs.writeFileSync(path.join(h.storeDir(), 'runs', 'b'.repeat(32), 'draft-export-journal.json'), JSON.stringify({phase: 'draft', bootId: 'previous-boot', draftPath: draft,
    draftCreated: true, draftStat: idOf(draft), draftLocked: true, draftCommitted: true}));
  // 방 열기가 실패(EACCES)해도 완성 초안은 미완성 안내로 병합하지 않는다
  lock.mode = 'fail';
  const s = await h.call('snapshot', {storeId: h.storeId});
  assert.equal(s.ok, true);
  assert.equal(s.notices.some(n => n.path === draft), false, JSON.stringify(s.notices));
  // 통째 삭제: 해제 실패 → 완성본은 exported_completed_lock_pending, 미완성만 confirmed_incomplete_artifact
  const s2 = await h.call('snapshot', {storeId: h.storeId});
  lock.calls.length = 0;
  const w = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s2.wipeTokens.store});
  assert.equal(w.ok, true, JSON.stringify(w));
  const cls = Object.fromEntries(w.preserved.map(p => [path.basename(p.path), [p.classification, p.lockMayRemain === true]]));
  assert.deepEqual(cls, {'done.mp4': ['exported_completed_lock_pending', true], 'draft.json': ['exported_completed_lock_pending', true], 'half.mp4': ['confirmed_incomplete_artifact', true]});
  assert.deepEqual(lock.calls.sort(), ['done.mp4', 'draft.json', 'half.mp4'], '완성본도 잠금 해제는 시도한다');
  // 해제에 성공하면 완성본은 보존 목록에 아예 오르지 않는다
  const lock2 = immutableLock();
  const h2 = harness(t, {winlock: lock2});
  const d2 = path.join(h2.out, 'done.mp4'); fs.writeFileSync(d2, 'x');
  fs.mkdirSync(h2.storeDir(), {recursive: true});
  fs.writeFileSync(path.join(h2.storeDir(), 'index.json'), JSON.stringify({v: 1, rev: 0, pendingUnlocks: [{path: d2, stat: idOf(d2), since: h2.clock.t, committed: true}]}));
  lock2.mode = 'fail';
  const s3 = await h2.call('snapshot', {storeId: h2.storeId});
  lock2.mode = 'ok';
  const w2 = await h2.call('wipe', {storeId: h2.storeId, scope: 'store', confirmToken: s3.wipeTokens.store});
  assert.deepEqual([w2.ok, w2.preserved], [true, []]);
});

/* ════════════ 2단계 3회차 교차 검수(GA1 · GA4 · GA9 · A2) 회귀 ════════════ */
/* 완성본(committed) 영상 저널 한 개를 심는다(잠긴 채 남은 done.mp4) */
function seedCommittedJournal(h, dir = h.out) {
  const done = path.join(dir, 'done.mp4');
  fs.writeFileSync(done, 'done');
  const runId = 'd'.repeat(32), runDir = path.join(h.storeDir(), 'runs', runId);
  fs.mkdirSync(runDir, {recursive: true});
  const journal = path.join(runDir, 'export-journal.json');
  fs.writeFileSync(journal, JSON.stringify({phase: 'committed', bootId: 'previous-boot', attemptId: 'e'.repeat(32), version: 1, committedAt: h.clock.t,
    mp4Sha256: sha('done'), manifestSha256: 'f'.repeat(64), mp4Path: done, mp4Created: true, mp4Stat: lockIdOfFile(done), mp4Locked: true, manifestPath: path.join(dir, 'done.shortform-manifest.json'), manifestCreated: false, manifestStat: null, manifestLocked: false}));
  return {done, journal};
}

test('GA1: wipe의 committed 저널 복구는 로그인 가드 아래에서 하고, 복구 직전 · 앱 자료 삭제 직전에 부서 권한을 다시 봐 회수면 아무것도 지우지 않는다', async t => {
  // 1) 복구가 잠금을 푸는 사이 다른 회원으로 바뀌면 복구는 저널을 지우지 않고(가드) 경로 0건으로 멈춘다
  {
    const lock = immutableLock();
    const h = harness(t, {winlock: lock});
    lock.mode = 'fail';
    fs.mkdirSync(h.storeDir(), {recursive: true});
    const {journal} = seedCommittedJournal(h);
    const s = await h.call('snapshot', {storeId: h.storeId});
    assert.ok(fs.existsSync(journal), '방 열기에서 못 푼 완성본 저널은 남는다');
    lock.mode = 'ok'; lock.calls.length = 0;
    let n = 0;
    lock.onClear = name => { if (name === 'done.mp4' && ++n === 2) { h.auth.account = {synk_user_id: 'member-b'}; h.auth.sessionGeneration = 9; } };
    const w = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
    assert.deepEqual(w, {ok: false, code: 'AUTH_CHANGED'});
    assert.equal(n, 2, '4-4 해제 뒤 committed 복구가 한 번 더 풀어 본다');
    assert.deepEqual(lock.results.slice(-2).map(([name, r]) => [name, r.cleared]), [['done.mp4', true], ['done.mp4', false]], '두 번째에는 이미 풀린 파일을 만난다(GC5)');
    assert.ok(fs.existsSync(journal), '바뀐 로그인으로는 committed 저널을 지우지 않는다(guard)');
    assert.ok(fs.existsSync(h.storeDir()));
  }
  // 2) 4-4 마지막 해제 도중 권한 회수 → committed 복구 직전 재확인에서 멈춘다(복구 해제 0회)
  {
    const lock = immutableLock();
    const h = harness(t, {winlock: lock});
    lock.mode = 'fail';
    fs.mkdirSync(h.storeDir(), {recursive: true});
    const {journal} = seedCommittedJournal(h);
    const s = await h.call('snapshot', {storeId: h.storeId});
    lock.mode = 'ok'; lock.calls.length = 0;
    let depts = null;
    lock.onClear = () => { lock.onClear = null; depts = h.depts.splice(0); };
    const w = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
    h.depts.push(...depts);
    assert.equal(w.code, 'NOT_ALLOWED', JSON.stringify(w));
    assert.deepEqual(lock.calls, ['done.mp4'], 'committed 복구는 풀지 않았다');
    assert.ok(fs.existsSync(journal) && fs.existsSync(h.storeDir()), '아무것도 지우지 않았다');
  }
  // 3) 앱 자료 삭제 직전(wipeBeforeDelete) 권한 회수 → NOT_ALLOWED, 삭제 0건
  {
    const lock = immutableLock();
    const h = harness(t, {winlock: lock});
    const seeded = seedLockedJournals(h);
    lock.mode = 'fail';
    const s = await h.call('snapshot', {storeId: h.storeId});
    lock.mode = 'ok';
    let depts = null;
    h.hooks.wipeBeforeDelete = () => { delete h.hooks.wipeBeforeDelete; depts = h.depts.splice(0); };
    const w = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
    h.depts.push(...depts);
    assert.deepEqual(w, {ok: false, code: 'NOT_ALLOWED'});
    assert.ok(fs.existsSync(h.storeDir()) && fs.existsSync(path.join(h.storeDir(), 'index.json')), '앱 자료를 지우지 않았다');
    assert.ok(fs.existsSync(seeded.half) && fs.existsSync(seeded.draft));
  }
  const src = fs.readFileSync(path.join(DESKTOP, 'src', 'solio-shortform-host.cjs'), 'utf8');
  assert.match(src, /store\.recoverJournalLocked\(held\.hash, s, runId, \{clearImmutable, guard: authGuard, authorize\}\)/);
});

test('GA4: 로그인 상태를 읽다 예외가 나거나 모양이 불분명하면(누구인지 모르면) 다른 회원으로 보고 wipe 보존 경로를 한 건도 내주지 않는다', async t => {
  const run = async change => {
    const lock = immutableLock();
    const h = harness(t, {winlock: lock});
    seedLockedJournals(h);
    lock.mode = 'fail';
    const s = await h.call('snapshot', {storeId: h.storeId});
    lock.mode = 'ok';
    h.hooks.wipeBeforeDelete = () => { delete h.hooks.wipeBeforeDelete; change(h); };
    return h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
  };
  const throwing = h => { h.auth.account = Object.defineProperty({}, 'synk_user_id', {enumerable: true, get() { throw new Error('keychain locked'); }}); };
  for (const [name, change] of [['예외', throwing], ['빈 회원 번호', h => { h.auth.account = {synk_user_id: ''}; }], ['회원 번호 없음', h => { h.auth.account = {}; }]]) {
    const w = await run(change);
    assert.deepEqual(w, {ok: false, code: 'AUTH_CHANGED'}, name + ': 경로 0건 ' + JSON.stringify(w));
  }
  // GC1 · GA4: 로그아웃 뒤에는 응답을 받는 사람이 그 회원인지 확인할 수 없다. 고객 경로(preserved)를 한 건도 싣지 않는다
  const out = await run(h => { h.auth.signedIn = false; });
  assert.deepEqual(out, {ok: false, code: 'AUTH_CHANGED'}, '로그아웃: 경로 0건');
});

test('A2: wipe가 해제 전에 멈춘 조기 AUTH_CHANGED(같은 회원)에도 아직 풀지 못한 잠금을 lockMayRemain으로 싣는다(미완성 · 완성본 모두)', async t => {
  const lock = immutableLock();
  const h = harness(t, {winlock: lock});
  const seeded = seedLockedJournals(h);
  const {done} = seedCommittedJournal(h);
  lock.mode = 'fail';
  const s = await h.call('snapshot', {storeId: h.storeId});
  lock.mode = 'ok'; lock.calls.length = 0;
  // 수집 직후 · 해제 전(대기 단계)에 같은 회원의 세션 세대가 바뀐다
  h.hooks.wipeBeforeDrain = () => { h.auth.sessionGeneration += 1; };
  const w = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
  assert.equal(w.code, 'AUTH_CHANGED');
  assert.deepEqual(lock.calls, [], '하나도 풀지 않았다');
  const row = p => w.preserved.find(r => r.path === p);
  for (const f of [seeded.half, seeded.draft]) {
    assert.ok(row(f), JSON.stringify(w.preserved));
    assert.deepEqual([row(f).lockMayRemain, row(f).unlockPendingReason], [true, 'AUTH_CHANGED']);
  }
  assert.deepEqual([row(done)?.classification, row(done)?.lockMayRemain], ['exported_completed_lock_pending', true], '완성본도 잠금이 남았을 수 있다고 알린다');
});

test('GA9: 같은 requestId로 wipe를 다시 부르면 잠금 미해제 완성본을 지금 디스크로 다시 본다(그대로면 유지, 같은 폴더에서 지웠거나 바뀌었으면 뺌, 드라이브가 빠졌으면 유지)', async t => {
  const lock = immutableLock();
  const h = harness(t, {winlock: lock});
  const usb = path.join(h.root, 'usb'), unplugged = path.join(h.root, 'usb-gone');
  fs.mkdirSync(usb);
  fs.mkdirSync(h.storeDir(), {recursive: true});
  const done = path.join(usb, 'done.mp4');
  fs.writeFileSync(done, 'done');
  const pst = fs.lstatSync(usb, {bigint: true});
  fs.writeFileSync(path.join(h.storeDir(), 'index.json'), JSON.stringify({v: 1, rev: 0, pendingUnlocks: [
    {path: done, stat: {...lockIdOfFile(done), parentDev: String(pst.dev), parentIno: String(pst.ino)}, since: h.clock.t, committed: true}]}));
  lock.mode = 'fail';
  const s = await h.call('snapshot', {storeId: h.storeId});
  const requestId = 'wipe-ga9-replay-0001';
  const call = () => h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store, requestId});
  const kinds = w => w.preserved.map(p => [path.basename(p.path), p.classification]);
  const w0 = await call();
  assert.equal(w0.ok, true, JSON.stringify(w0));
  assert.deepEqual(kinds(w0), [['done.mp4', 'exported_completed_lock_pending']]);
  // 그대로 있으면 계속 알린다
  const r1 = await call();
  assert.equal(r1.replayed, true);
  assert.deepEqual(kinds(r1), [['done.mp4', 'exported_completed_lock_pending']]);
  // 드라이브가 빠졌으면(부모 폴더 없음) 확인할 수 없으니 유지한다
  fs.renameSync(usb, unplugged);
  assert.deepEqual(kinds(await call()), [['done.mp4', 'exported_completed_lock_pending']]);
  // 같은 이름의 다른 폴더(다른 볼륨 · 다른 폴더)여도 유지한다
  fs.mkdirSync(usb);
  assert.deepEqual(kinds(await call()), [['done.mp4', 'exported_completed_lock_pending']]);
  fs.rmdirSync(usb);
  fs.renameSync(unplugged, usb);
  // 같은 폴더에서 다른 파일(다른 ino)로 바뀌었으면 뺀다
  const tmpNew = path.join(usb, 'new.tmp');
  fs.writeFileSync(tmpNew, 'other');
  fs.renameSync(tmpNew, done);
  assert.deepEqual(kinds(await call()), [], '바뀐 파일은 우리 완성본이 아니다');
  // 같은 폴더에서 지워졌으면 뺀다
  fs.rmSync(done);
  assert.deepEqual(kinds(await call()), []);
});

/* ════════════ 2단계 4회차 교차 검수(GA1 · GA2 · GA3 · GA9 · A4 · A5) 회귀 ════════════ */
test('GA1(r4): 지우기가 일시 잠금(EBUSY)으로 실패해 기다리는 사이 로그아웃 · 권한 회수가 있으면 두 번째 삭제를 하지 않고 AUTH_CHANGED다', async t => {
  for (const what of ['logout', 'revoke', 'same']) {
    const lock = immutableLock();
    const h = harness(t, {winlock: lock});
    seedLockedJournals(h);
    const s = await h.call('snapshot', {storeId: h.storeId});
    let tries = 0;
    const real = h.host.store.removeTree;
    const mine = path.basename(h.storeDir());
    h.host.store.removeTree = async segs => {
      if (segs.at(-1) !== mine) return real(segs);
      tries += 1;
      if (tries > 1) return real(segs);
      if (what === 'logout') h.auth.signedIn = false;
      if (what === 'revoke') h.depts.splice(0);
      throw Object.assign(new Error('busy'), {code: 'EBUSY'});
    };
    const w = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
    if (what === 'same') {
      assert.equal(w.ok, true, JSON.stringify(w));
      assert.deepEqual([tries, fs.existsSync(h.storeDir())], [2, false], '권한이 그대로면 한 번 더 해 본다');
      continue;
    }
    assert.equal(w.code, what === 'revoke' ? 'NOT_ALLOWED' : 'AUTH_CHANGED', what + JSON.stringify(w));
    assert.equal(JSON.stringify(w).includes('half.mp4'), false, what + ': 고객 경로 0건');
    assert.equal(tries, 1, what + ': 두 번째 삭제를 시도하지 않았다');
    assert.ok(fs.existsSync(path.join(h.storeDir(), 'index.json')), what + ': 앱 자료가 남아 있다');
  }
});

/* 두 번째 가게(storeId2)에 잠긴 채 남은 완성본 · 미완성 저널을 심는다 */
function seedSecondStore(h) {
  const first = h.storeId;
  h.storeId = h.storeId2;
  try {
    const out = path.join(h.root, 'out-b');
    fs.mkdirSync(out);
    fs.mkdirSync(h.storeDir(), {recursive: true});
    const done = seedCommittedJournal(h, out).done;
    const half = path.join(out, 'b-half.mp4');
    fs.writeFileSync(half, 'x');
    const runDir = path.join(h.storeDir(), 'runs', 'e'.repeat(32));
    fs.mkdirSync(runDir, {recursive: true});
    fs.writeFileSync(path.join(runDir, 'export-journal.json'), JSON.stringify({phase: 'staging', bootId: 'previous-boot', attemptId: 'c'.repeat(32), mp4Path: half, mp4Created: true, mp4Stat: lockIdOfFile(half), mp4Locked: true,
      manifestPath: path.join(out, 'b-half.json'), manifestCreated: false, manifestStat: null, manifestLocked: false}));
    return {done, half};
  } finally { h.storeId = first; }
}
test('GA2(r4): 회원 전체 삭제는 권한이 회수된 가게의 고객 파일 잠금을 풀지 않고 그 경로도 싣지 않는다(앱 자료는 지운다). 권한 있는 가게는 그대로 처리한다', async t => {
  for (const when of ['before', 'during']) {
    const lock = immutableLock();
    const h = harness(t, {winlock: lock});
    const a = seedLockedJournals(h);
    const b = seedSecondStore(h);
    lock.mode = 'fail';
    const revokeB = () => { const i = h.depts.findIndex(d => S.storeIdOf(d.id) === h.storeId2); if (i >= 0) h.depts.splice(i, 1); };
    if (when === 'before') revokeB();
    const s = await h.call('snapshot', {storeId: h.storeId});
    lock.calls.length = 0;
    // 어느 가게든 첫 파일을 푸는 사이 B 권한이 회수된다
    if (when === 'during') lock.onClear = () => { lock.onClear = null; revokeB(); };
    const w = await h.call('wipe', {scope: 'member', confirmToken: s.wipeTokens.member});
    assert.deepEqual([w.ok, w.code], [false, 'NOT_ALLOWED'], when + JSON.stringify(w));
    const bCalls = lock.calls.filter(n => ['done.mp4', 'b-half.mp4'].includes(n));
    assert.ok(bCalls.length <= (when === 'during' ? 1 : 0), when + ': 회수된 뒤 B 파일 해제 0회 ' + JSON.stringify(lock.calls));
    const text = JSON.stringify(w.preserved);
    assert.equal(text.includes('out-b'), false, when + ': B의 고객 경로 0건');
    for (const f of [a.half, a.draft]) assert.equal(w.preserved.find(p => p.path === f)?.lockMayRemain, true, when + ': A는 그대로 안내한다');
    assert.ok(fs.existsSync(b.done) && fs.existsSync(b.half), '고객 파일은 지우지 않는다');
    assert.equal(fs.existsSync(h.storeDir()), false);
    assert.equal(fs.readdirSync(path.join(h.storeDir(), '..')).length, 1);
  }
});
test('r6 GA1: 부서 조회 일시 오류면 STORAGE', async t => {
  const h = harness(t);
  seedLockedJournals(h);
  const s = await h.call('snapshot', {storeId: h.storeId});
  const real = h.host.store.listStores;
  h.host.store.listStores = async (...a) => { h.deptGate = async () => { throw new Error('x'); }; return real(...a); };
  const w = await h.call('wipe', {scope: 'member', confirmToken: s.wipeTokens.member});
  assert.equal(w.code, 'STORAGE', JSON.stringify(w));
  assert.ok(fs.existsSync(path.join(h.storeDir(), 'index.json')));
});
test('r6 A1 · GA2 · GA8: 응답 직전 회수 · 부모 폴더 바뀜', async t => {
  const h = harness(t, {winlock: immutableLock()});
  const done = path.join(h.out, 'done.mp4');
  fs.writeFileSync(done, 'done');
  fs.mkdirSync(h.storeDir(), {recursive: true});
  const id = lockIdOfFile(done);
  fs.writeFileSync(path.join(h.storeDir(), 'index.json'), JSON.stringify({v: 1, rev: 0, pendingUnlocks: [{path: done, stat: {...id, ino: String(BigInt(id.ino) + 7n), parentDev: id.dev, parentIno: '1'}, since: h.clock.t, committed: true}]}));
  const confirmToken = h.host.store.issueWipeToken(h.hash, 'store', h.storeId, await h.host.store.wipeTargetVersion(h.hash, 'store', h.storeId), h.clock.t);
  const w = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken, requestId: 'wipe-r6-ga2-0001'});
  assert.deepEqual(w.preserved?.map(p => p.path), [done], JSON.stringify(w));
  const real = h.host.store.classifyCandidates, revoke = () => { h.host.store.classifyCandidates = async (...a) => { h.host.store.classifyCandidates = real; h.depts.splice(0); return real(...a); }; };
  revoke();
  const again = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken, requestId: 'wipe-r6-ga2-0001'});
  assert.equal(JSON.stringify(again).includes('done.mp4'), false);
  h.depts.push({id: 'dept-cafe-01', name: '동네 카페'});
  revoke();
  const s = await h.call('snapshot', {storeId: h.storeId});
  assert.deepEqual(s, {ok: false, code: 'NOT_ALLOWED'});
});

test('GA3(r4): 방 열기가 차례를 기다리는 사이 부서 권한이 회수되면 저널 · pendingUnlocks의 고객 파일 잠금을 풀지 않는다(파일 사이 회수 포함)', async t => {
  for (const when of ['waiting', 'between', 'pending']) {
    const lock = immutableLock();
    const h = harness(t, {winlock: lock});
    let seeded = null;
    if (when === 'pending') {
      const f = path.join(h.out, 'left.mp4');
      fs.writeFileSync(f, 'x');
      fs.mkdirSync(h.storeDir(), {recursive: true});
      fs.writeFileSync(path.join(h.storeDir(), 'index.json'), JSON.stringify({v: 1, rev: 0, pendingUnlocks: [{path: f, stat: lockIdOfFile(f), since: h.clock.t}]}));
    } else seeded = seedLockedJournals(h);
    if (when === 'between') lock.onClear = () => { lock.onClear = null; h.depts.splice(0); };
    else {
      // 앞선 작업이 차례를 쥐고 있는 동안 권한이 회수된다
      let go;
      const held = new Promise(r => { go = r; });
      const busy = h.host.store.line(h.hash, () => held);
      setTimeout(() => { h.depts.splice(0); go(); }, 60);
      void busy;
    }
    const s = await h.call('snapshot', {storeId: h.storeId});
    assert.equal(s.code, 'NOT_ALLOWED', when + JSON.stringify(s).slice(0, 200));
    assert.equal(lock.calls.length, when === 'between' ? 1 : 0, when + JSON.stringify(lock.calls));
    if (seeded) assert.ok(fs.existsSync(when === 'between' ? seeded.journalB : seeded.journalA), '풀지 않은 저널은 남는다');
    else assert.equal(h.index().pendingUnlocks.length, 1);
  }
});

test('GA9 · A5(r4): 외장 디스크를 다시 연결해 st_dev만 달라진 잠긴 완성본은 계속 안내하고, 식별값이 비어 있는 기록도 안내에서 빠지지 않는다', async t => {
  const lock = immutableLock();
  const h = harness(t, {winlock: lock});
  const done = path.join(h.out, 'done.mp4');
  fs.writeFileSync(done, 'done');
  fs.mkdirSync(h.storeDir(), {recursive: true});
  const id = lockIdOfFile(done);
  fs.writeFileSync(path.join(h.storeDir(), 'index.json'), JSON.stringify({v: 1, rev: 0, pendingUnlocks: [{path: done, stat: {...id, dev: String(BigInt(id.dev) + 5n)}, since: h.clock.t, committed: true}]}));
  // 확정된 초안 저널인데 식별값(dev · ino)이 비어 있다
  const draft = path.join(h.out, 'done-draft.json');
  fs.writeFileSync(draft, '{}');
  const runDir = path.join(h.storeDir(), 'runs', 'b'.repeat(32));
  fs.mkdirSync(runDir, {recursive: true});
  fs.writeFileSync(path.join(runDir, 'draft-export-journal.json'), JSON.stringify({phase: 'draft', bootId: 'previous-boot', draftPath: draft, draftCreated: true, draftStat: {}, draftLocked: true, draftCommitted: true}));
  const wipeToken = async () => h.host.store.issueWipeToken(h.hash, 'store', h.storeId, await h.host.store.wipeTargetVersion(h.hash, 'store', h.storeId), h.clock.t);
  lock.mode = 'fail';
  const requestId = 'wipe-r4-ga9-0001', confirmToken = await wipeToken();
  const kinds = w => w.preserved.map(p => [path.basename(p.path), p.classification, p.lockMayRemain]).sort();
  const want = [['done-draft.json', 'exported_completed_lock_pending', true], ['done.mp4', 'exported_completed_lock_pending', true]];
  const w = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken, requestId});
  assert.equal(w.ok, true, JSON.stringify(w));
  assert.deepEqual(kinds(w), want);
  assert.equal(JSON.stringify(w).includes('undefined'), false);
  const again = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken, requestId});
  assert.equal(again.replayed, true);
  assert.deepEqual(kinds(again), want, '재생 응답도 같다');
});

test('A4(r4): 여러 가게를 모으다 뒤 가게 · 판본 재확인에서 일시 IO 오류가 나도 앞 가게의 잠금 안내를 잃지 않는다(STORAGE + lockMayRemain)', async t => {
  for (const at of ['collect', 'resign']) {
    const lock = immutableLock();
    const h = harness(t, {winlock: lock});
    [h.storeId, h.storeId2] = [h.storeId, h.storeId2].sort();
    const seeded = seedLockedJournals(h);
    const {done} = seedCommittedJournal(h);
    fs.mkdirSync(h.storeDir(h.storeId2), {recursive: true});
    lock.mode = 'fail';
    const s = await h.call('snapshot', {storeId: h.storeId});
    lock.calls.length = 0;
    const real = h.host.store.readIndex;
    let n = 0;
    // 뒤 가게의 원장 읽기: 1번째는 시작 판본, 2번째는 수집, 3번째는 판본 재확인
    h.host.store.readIndex = async (hash, sid) => { if (sid === h.storeId2 && ++n === (at === 'collect' ? 2 : 3)) throw Object.assign(new Error('io'), {code: 'STORAGE'}); return real(hash, sid); };
    const w = await h.call('wipe', {scope: 'member', confirmToken: s.wipeTokens.member});
    assert.equal(w.code, 'STORAGE', at + JSON.stringify(w));
    assert.deepEqual(lock.calls, [], '아무것도 풀지 않았다');
    assert.ok(fs.existsSync(h.storeDir()), '아무것도 지우지 않았다');
    const row = p => w.preserved.find(r => r.path === p);
    for (const f of [seeded.half, seeded.draft]) assert.deepEqual([row(f)?.lockMayRemain, row(f)?.unlockPendingReason], [true, 'EIO'], at);
    assert.deepEqual([row(done)?.classification, row(done)?.lockMayRemain], ['exported_completed_lock_pending', true], at);
  }
});

/* ════════════ 잠금 안내 자동 해제 · 안내 닫기 ════════════ */
/* 읽기 전용 재조회(isImmutableByIdentity)를 흉내 내는 잠금: probe가 답(문자열이면 state, 함수면 그 결과) */
function probeLock() {
  const lock = immutableLock();
  lock.mode = 'fail';
  lock.probe = 'locked';
  lock.probes = [];
  lock.isImmutableByIdentity = async (p, st) => {
    lock.probes.push([path.basename(p), {...st}]);
    if (typeof lock.probe === 'function') return lock.probe(p, st);
    return {ok: true, state: lock.probe};
  };
  return lock;
}
function seedNoticeIndex(h, {rev = 5} = {}) {
  fs.mkdirSync(h.storeDir(), {recursive: true});
  const done = path.join(h.out, 'done.mp4'), half = path.join(h.out, 'half.mp4');
  fs.writeFileSync(done, 'done'); fs.writeFileSync(half, 'half');
  const id = f => { const st = fs.lstatSync(f, {bigint: true}); return {dev: String(st.dev), ino: String(st.ino)}; };
  const pst = fs.lstatSync(h.out, {bigint: true}), parent = {parentDev: String(pst.dev), parentIno: String(pst.ino)};
  fs.writeFileSync(path.join(h.storeDir(), 'index.json'), JSON.stringify({v: 1, rev, unfinishedExportNotices: [
    {path: done, created: true, completed: true, lockMayRemain: true, lockCode: 'VOLUME_MISSING', stat: {...id(done), ...parent}, at: h.clock.t},
    {path: half, created: true, lockMayRemain: true, lockCode: 'LOCK_CTIME_MISSING', stat: {...id(half), ...parent}, at: h.clock.t}],
  pendingUnlocks: [{path: done, stat: {...lockIdOfFile(done), ...parent}, since: h.clock.t, committed: true}]}));
  return {done, half};
}

test('안내 닫기 채널: 12번째 IPC이고, 안내 번호는 16자 소문자 16진수만 받으며 경로 · 여분 칸은 VALUE다. 볼륨 미지원 코드는 본체 오류 목록에 있다', () => {
  assert.equal(CHANNELS.length, 12);
  assert.equal(IPC_BY_CHANNEL.dismissNotice, 'synk:solio-shortform-dismiss-notice');
  assert.ok(ERROR_CODES.includes('EXPORT_VOLUME_UNSUPPORTED') && ERROR_CODES.includes('EXPORT_LOCK_UNSUPPORTED'));
  const sid = 'a'.repeat(16), rid = 'req-00000001', ok = {storeId: sid, noticeId: '0123456789abcdef', requestId: rid};
  assert.ok(checkInput('dismissNotice', ok));
  for (const bad of ['/Users/a/x.mp4', 'C:\\x\\a.mp4', '../0123456789ab', '0123456789ABCDEF', '0123456789abcde', '0123456789abcdef0', '0123456789abcdeg', '', 12345, null, ['0123456789abcdef']]) {
    assert.equal(checkInput('dismissNotice', {...ok, noticeId: bad}), null, JSON.stringify(bad));
  }
  for (const k of ['path', 'filePath', 'file', 'folder']) assert.equal(checkInput('dismissNotice', {...ok, [k]: '/Users/a/x.mp4'}), null, k);
  assert.equal(checkInput('dismissNotice', {noticeId: ok.noticeId, requestId: rid}), null, '가게 번호 필수');
  assert.equal(checkInput('dismissNotice', {storeId: sid, noticeId: ok.noticeId}), null, 'requestId 필수');
  const main = fs.readFileSync(path.join(DESKTOP, 'src', 'main.cjs'), 'utf8'), preload = fs.readFileSync(path.join(DESKTOP, 'src', 'preload.cjs'), 'utf8');
  assert.match(main, /const SOLIO_SHORTFORM_CHANNELS=\[[^\]]*'dismissNotice'\]/);
  assert.match(main, /'synk:solio-shortform-dismiss-notice':input=>solioHostCall\(solioShortform,service=>service\.dismissNotice\(input\)\),/);
  assert.ok(preload.includes("dismissNotice:input=>go(input,['storeId','noticeId','requestId'],v=>typeof v.noticeId==='string'&&/^[a-f0-9]{16}$/.test(v.noticeId),v=>ipcRenderer.invoke('synk:solio-shortform-dismiss-notice',v)),"));
});

test('방 열기: 사용자가 잠금을 풀었으면(읽기 전용 재조회 unlocked) 완성본 안내는 내리고 미완성 안내는 잠금 표시만 떼며, 판본은 그대로다', async t => {
  const lock = probeLock();
  const h = harness(t, {winlock: lock});
  const {done, half} = seedNoticeIndex(h);
  const s1 = await h.call('snapshot', {storeId: h.storeId});
  assert.equal(s1.ok, true, JSON.stringify(s1));
  const byName = list => Object.fromEntries(list.map(n => [path.basename(n.path), n]));
  const n1 = byName(s1.notices);
  assert.deepEqual([n1['done.mp4']?.classification, n1['done.mp4']?.lockMayRemain], ['exported_completed_lock_pending', true], '아직 잠겨 있으면 알린다');
  assert.deepEqual([n1['half.mp4']?.classification, n1['half.mp4']?.lockMayRemain], ['confirmed_incomplete_artifact', true]);
  const rowsOfIndex = h.index().unfinishedExportNotices;
  for (const n of s1.notices) assert.equal(n.noticeId, S.noticeIdOf(rowsOfIndex.find(r => r.path === n.path)), '원장 행의 인스턴스 번호를 싣는다');
  assert.deepEqual(lock.probes.map(([n, st]) => [n, Object.keys(st).sort()]), [['done.mp4', ['dev', 'ino', 'parentDev', 'parentIno']], ['half.mp4', ['dev', 'ino', 'parentDev', 'parentIno']]], '경로와 식별값만 넘긴다');
  // 조회 오류 · 예외면 그대로 둔다
  lock.probe = () => { throw new Error('boom'); };
  assert.equal((await h.call('snapshot', {storeId: h.storeId})).notices.length, 2);
  lock.probe = 'unlocked';
  const s2 = await h.call('snapshot', {storeId: h.storeId});
  const n2 = byName(s2.notices);
  assert.equal(n2['done.mp4'], undefined, '풀린 완성본 안내는 내린다');
  assert.deepEqual([n2['half.mp4']?.classification, n2['half.mp4']?.lockMayRemain], ['confirmed_incomplete_artifact', undefined], '미완성 안내는 남기고 잠금 표시만 뗀다');
  const idx = h.index();
  assert.equal(idx.rev, 5, '판본을 올리지 않는다');
  assert.equal(s2.rev, 5);
  assert.deepEqual(idx.pendingUnlocks.map(u => u.path), [done], '잠금 해제 대기는 그대로다');
  assert.ok(fs.existsSync(done) && fs.existsSync(half), '고객 파일은 건드리지 않는다');
});

test('앱 전체 자료 지우기(wipeVolatile → wipeStored): 원장의 완성본 잠금 안내는 완성본으로 분류하고, 사용자가 잠금을 풀었으면 wipe와 똑같이 안내를 정리한다', async t => {
  const lock = probeLock();
  const h = harness(t, {winlock: lock});
  const scope = {member: 'member-a', compartment: 'company', product: null};
  const cls = r => Object.fromEntries(r.preserved.map(p => [path.basename(p.path), [p.classification, p.lockMayRemain]]));
  // 아직 잠겨 있으면 완성본은 완성본으로, 미완성은 미완성으로 알린다(완성본을 미완성으로 오분류하지 않는다)
  seedNoticeIndex(h);
  await h.host.wipeVolatile(scope);
  assert.deepEqual(cls(await h.host.wipeStored(scope)), {'done.mp4': ['exported_completed_lock_pending', true], 'half.mp4': ['confirmed_incomplete_artifact', true]});
  // 읽기 전용 재조회가 오류 · 예외면 그대로 둔다
  lock.probe = () => { throw new Error('boom'); };
  await h.host.wipeVolatile(scope);
  assert.deepEqual(cls(await h.host.wipeStored(scope)), {'done.mp4': ['exported_completed_lock_pending', true], 'half.mp4': ['confirmed_incomplete_artifact', true]});
  // 사용자가 잠금을 풀었으면 완성본 안내는 빼고 미완성 안내는 잠금 표시만 뗀다
  lock.probe = 'unlocked';
  await h.host.wipeVolatile(scope);
  const r = await h.host.wipeStored(scope);
  assert.deepEqual(cls(r), {'half.mp4': ['confirmed_incomplete_artifact', undefined]});
  assert.equal(r.preserved[0].unlockPendingReason, undefined);
});

test('wipe: 사용자가 잠금을 푼 완성본은 보존 목록에서 빼고, 미완성 파일은 잠금 표시만 떼고 남긴다', async t => {
  const lock = probeLock();
  const h = harness(t, {winlock: lock});
  const {done, half} = seedNoticeIndex(h);
  // 열쇠는 아직 잠겨 있을 때 받는다(방 열기의 자동 정리가 원장을 먼저 고치지 않게). 그 뒤 사용자가 잠금을 풀고 곧장 지운다
  const s = await h.call('snapshot', {storeId: h.storeId});
  assert.equal(s.notices.length, 2);
  assert.deepEqual(h.index().unfinishedExportNotices.map(n => [path.basename(n.path), n.lockMayRemain]), [['done.mp4', true], ['half.mp4', true]], '원장에는 잠금 안내가 그대로다');
  lock.probe = 'unlocked';
  lock.probes.length = 0;
  const w = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
  assert.equal(w.ok, true, JSON.stringify(w));
  assert.ok(lock.probes.some(([n]) => n === 'done.mp4') && lock.probes.some(([n]) => n === 'half.mp4'), '지우기의 보존 목록이 직접 다시 조회했다');
  assert.equal(w.preserved.find(p => p.path === done), undefined, '풀린 완성본은 알리지 않는다');
  const row = w.preserved.find(p => p.path === half);
  assert.deepEqual([row?.classification, row?.lockMayRemain, row?.unlockPendingReason], ['confirmed_incomplete_artifact', undefined, undefined]);
  assert.ok(fs.existsSync(done) && fs.existsSync(half), '고객 파일은 건드리지 않는다');
});

test('방 열기: 완성본이 같은 폴더에서 사라졌으면 안내를 내리고, 부모 폴더가 다르거나(드라이브 분리) 링크 · 권한 오류면 남긴다', async t => {
  const lock = probeLock();
  const h = harness(t, {winlock: lock});
  seedNoticeIndex(h);
  const pst = fs.lstatSync(h.out, {bigint: true});
  for (const answer of [{ok: true, state: 'missing', parentDev: String(pst.dev), parentIno: String(pst.ino) + '0'}, {ok: true, state: 'missing'}, {ok: false, code: 'ELOOP'}, {ok: false, code: 'EACCES'}, {ok: true, state: 'locked'}]) {
    lock.probe = (p) => (p.endsWith('done.mp4') ? answer : {ok: true, state: 'locked'});
    const s = await h.call('snapshot', {storeId: h.storeId});
    assert.ok(s.notices.some(n => n.path.endsWith('done.mp4')), JSON.stringify(answer));
  }
  lock.probe = (p) => (p.endsWith('done.mp4') ? {ok: true, state: 'mismatch', parentDev: String(pst.dev), parentIno: String(pst.ino)} : {ok: true, state: 'locked'});
  const s = await h.call('snapshot', {storeId: h.storeId});
  assert.ok(!s.notices.some(n => n.path.endsWith('done.mp4')), '같은 폴더에서 다른 파일로 바뀌었으면 내린다');
  assert.ok(s.notices.some(n => n.path.endsWith('half.mp4')));
});

test('dismissNotice: 안내 번호로 한 줄만 닫고, 잠금 해제 대기 · 판본 · 지우기 열쇠는 그대로이며, 같은 requestId는 같은 답을 다시 준다', async t => {
  const lock = probeLock();
  const h = harness(t, {winlock: lock});
  const {done, half} = seedNoticeIndex(h);
  const s1 = await h.call('snapshot', {storeId: h.storeId});
  const halfId = s1.notices.find(n => n.path === half).noticeId;
  assert.match(halfId, /^[a-f0-9]{16}$/);
  const requestId = 'dismiss-req-0001';
  const r = await h.host.dismissNotice({storeId: h.storeId, noticeId: halfId, requestId});
  assert.deepEqual(r, {ok: true, dismissed: true});
  const idx = h.index();
  assert.deepEqual(idx.unfinishedExportNotices.map(n => n.path), [done]);
  assert.deepEqual(idx.pendingUnlocks.map(u => u.path), [done], '드라이브가 다시 연결되면 저절로 풀 기록은 남긴다');
  assert.equal(idx.rev, 5, '판본을 올리지 않는다');
  assert.deepEqual(await h.host.dismissNotice({storeId: h.storeId, noticeId: halfId, requestId}), {ok: true, dismissed: true, replayed: true});
  assert.deepEqual(await h.host.dismissNotice({storeId: h.storeId, noticeId: halfId, requestId: 'dismiss-req-0002'}), {ok: true, dismissed: false});
  const s2 = await h.call('snapshot', {storeId: h.storeId});
  assert.deepEqual(s2.notices.map(n => n.path), [done]);
  assert.equal(s2.wipeTokens.store !== null, true);
  // 닫기 전에 받은 지우기 열쇠도 그대로 쓸 수 있다(판본을 올리지 않았다)
  const w = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s1.wipeTokens.store});
  assert.equal(w.ok, true, JSON.stringify(w));
});

test('dismissNotice: 가게 폴더가 없으면 만들지 않고, 경로를 넣거나 로그아웃 · 권한 없는 가게면 거절한다', async t => {
  const h = harness(t, {winlock: probeLock()});
  const r = await h.host.dismissNotice({storeId: h.storeId2, noticeId: '0123456789abcdef', requestId: 'dismiss-req-0003'});
  assert.deepEqual(r, {ok: true, dismissed: false});
  assert.equal(fs.existsSync(h.storeDir(h.storeId2)), false, '폴더를 새로 만들지 않는다');
  assert.deepEqual(await h.host.dismissNotice({storeId: h.storeId, noticeId: '/Users/a/x.mp4', requestId: 'dismiss-req-0004'}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await h.host.dismissNotice({storeId: h.storeId, noticeId: '0123456789abcdef', requestId: 'dismiss-req-0005', path: '/Users/a/x.mp4'}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await h.host.dismissNotice({storeId: 'f'.repeat(16), noticeId: '0123456789abcdef', requestId: 'dismiss-req-0006'}), {ok: false, code: 'NOT_ALLOWED'});
  h.auth.signedIn = false;
  assert.deepEqual(await h.host.dismissNotice({storeId: h.storeId, noticeId: '0123456789abcdef', requestId: 'dismiss-req-0007'}), {ok: false, code: 'AUTH_CHANGED'});
});

test('통째 삭제의 완성본 잠금 안내: 같은 파일이 그대로 있어도 사용자가 잠금을 풀었으면(unlocked) 더 알리지 않고, 조회 오류 · 예외 · 잠김이면 계속 알린다', async t => {
  const lock = probeLock();
  const h = harness(t, {winlock: lock});
  fs.mkdirSync(h.storeDir(), {recursive: true});
  const done = path.join(h.out, 'done.mp4');
  fs.writeFileSync(done, 'done');
  const pst = fs.lstatSync(h.out, {bigint: true});
  fs.writeFileSync(path.join(h.storeDir(), 'index.json'), JSON.stringify({v: 1, rev: 0, pendingUnlocks: [
    {path: done, stat: {...lockIdOfFile(done), parentDev: String(pst.dev), parentIno: String(pst.ino)}, since: h.clock.t, committed: true}]}));
  const s = await h.call('snapshot', {storeId: h.storeId});
  const requestId = 'wipe-probe-replay-0001';
  const call = () => h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store, requestId});
  const kinds = w => w.preserved.map(p => [path.basename(p.path), p.classification]);
  const w0 = await call();
  assert.equal(w0.ok, true, JSON.stringify(w0));
  assert.deepEqual(kinds(w0), [['done.mp4', 'exported_completed_lock_pending']]);
  for (const probe of [() => ({ok: false, code: 'EACCES'}), () => { throw new Error('boom'); }, () => ({ok: true, state: 'locked'})]) {
    lock.probe = probe;
    assert.deepEqual(kinds(await call()), [['done.mp4', 'exported_completed_lock_pending']]);
  }
  lock.probe = 'unlocked';
  assert.deepEqual(kinds(await call()), [], '이미 풀렸으면 알리지 않는다');
  assert.ok(fs.existsSync(done), '고객 파일은 그대로다');
});

test('GA4 · A3: 같은 경로에 분리된 외장 볼륨 A(잠김)와 연결된 볼륨 B(풀림)의 완성본 기록이 함께 있어도, B가 풀렸다고 A의 안내를 내리지 않는다', async t => {
  const lock = probeLock();
  const h = harness(t, {winlock: lock});
  fs.mkdirSync(h.storeDir(), {recursive: true});
  // 볼륨이 분리돼 폴더째 없는 자리
  const file = path.join(h.out, 'Volumes-X', 'done.mp4');
  const statA = {dev: '777001', ino: '11', parentDev: '777001', parentIno: '12'};
  const statB = {dev: '888002', ino: '21', ctimeSec: '1700000000', ctimeNsec: '5', parentDev: '888002', parentIno: '22'};
  fs.writeFileSync(path.join(h.storeDir(), 'index.json'), JSON.stringify({v: 1, rev: 0,
    unfinishedExportNotices: [{path: file, created: true, completed: true, lockMayRemain: true, lockCode: 'VOLUME_MISSING', stat: statA, at: h.clock.t}],
    pendingUnlocks: [{path: file, stat: statB, since: h.clock.t, committed: true}]}));
  // 볼륨 A의 파일은 아직 잠겨 있고, 볼륨 B의 같은 이름 파일은 사용자가 이미 풀었다
  lock.probe = (p, st) => ({ok: true, state: String(st.dev) === statA.dev ? 'locked' : 'unlocked'});
  const s = await h.call('snapshot', {storeId: h.storeId});
  assert.equal(s.ok, true, JSON.stringify(s));
  lock.probes.length = 0;
  const w = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
  assert.equal(w.ok, true, JSON.stringify(w));
  const row = w.preserved.find(p => p.path === file);
  assert.deepEqual([row?.classification, row?.lockMayRemain], ['exported_completed_lock_pending', true], JSON.stringify(w.preserved));
  assert.ok(lock.probes.length > 0, '다시 조회했다');
  // 단일 판정표: 식별값마다 정확히 한 번 묻고, A의 행은 A의 식별값으로 · B의 완성본 잠금 기록은 B 자신의 식별값으로만 묻는다
  assert.deepEqual(lock.probes.map(([, st]) => String(st.dev)).sort(), [statA.dev, statB.dev].sort(), JSON.stringify(lock.probes));
});

/* ── 2차 재검수 회귀(GA1 · GA3 · GA4 · GA5 · GA6 · GA10) ── */
const sleep = ms => new Promise(r => setTimeout(r, ms));
test('GA1 · GA10: 분리된 볼륨 A의 완성본 안내는 같은 경로에 볼륨 B의 실제 파일이 있어도 classifyCandidates · dropUnlockedNotices를 지나며 보존된다(wipe · 앱 전체 지우기)', async t => {
  const seed = h => {
    fs.mkdirSync(h.storeDir(), {recursive: true});
    const dir = path.join(h.out, 'Volumes-X'), file = path.join(dir, 'done.mp4');
    fs.mkdirSync(dir);
    fs.writeFileSync(file, 'volume-b');
    const pst = fs.lstatSync(dir, {bigint: true});
    // 볼륨 A(분리됨)의 기록은 다른 dev, 볼륨 B(연결됨)의 기록은 지금 그 자리의 실제 파일이다
    const statA = {dev: '777001', ino: '11', parentDev: '777001', parentIno: '12'};
    const statB = {...lockIdOfFile(file), parentDev: String(pst.dev), parentIno: String(pst.ino)};
    fs.writeFileSync(path.join(h.storeDir(), 'index.json'), JSON.stringify({v: 1, rev: 0,
      unfinishedExportNotices: [{path: file, created: true, completed: true, lockMayRemain: true, lockCode: 'VOLUME_MISSING', stat: statA, at: h.clock.t}],
      pendingUnlocks: [{path: file, stat: statB, since: h.clock.t, committed: true}]}));
    return {file, statA};
  };
  const check = (preserved, file, lock, statA) => {
    const rows = preserved.filter(p => p.path === file);
    assert.deepEqual(rows.map(r => [r.classification, r.lockMayRemain, r.unlockPendingReason]), [['exported_completed_lock_pending', true, 'VOLUME_MISSING']], JSON.stringify(preserved));
    assert.ok(lock.probes.some(([, st]) => String(st.dev) === statA.dev), 'A의 행은 A의 식별값으로 다시 조회했다');
  };
  {
    const lock = probeLock();
    const h = harness(t, {winlock: lock});
    const {file, statA} = seed(h);
    lock.probe = (p, st) => ({ok: true, state: String(st.dev) === statA.dev ? 'locked' : 'unlocked'});
    const s = await h.call('snapshot', {storeId: h.storeId});
    assert.equal(s.ok, true, JSON.stringify(s));
    lock.probes.length = 0;
    const w = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
    assert.equal(w.ok, true, JSON.stringify(w));
    check(w.preserved, file, lock, statA);
    assert.ok(fs.existsSync(file), '볼륨 B의 파일은 그대로다');
  }
  {
    const lock = probeLock();
    const h = harness(t, {winlock: lock});
    const {file, statA} = seed(h);
    lock.probe = (p, st) => ({ok: true, state: String(st.dev) === statA.dev ? 'locked' : 'unlocked'});
    const scope = {member: 'member-a', compartment: 'company', product: null};
    await h.host.wipeVolatile(scope);
    check((await h.host.wipeStored(scope)).preserved, file, lock, statA);
  }
});

test('GA3: 미완성 파일의 잠금 해제가 실패한 뒤 사용자가 잠금을 풀었으면(unlocked) wipe · 앱 전체 지우기 모두 잠금 표시를 다시 달지 않고, 잠겨 있으면 단다', async t => {
  const rowsOf = (preserved, seeded) => [seeded.half, seeded.draft].map(f => { const r = preserved.find(p => p.path === f); return [path.basename(f), r?.lockMayRemain]; });
  for (const probe of ['unlocked', 'locked']) {
    const want = probe === 'unlocked' ? undefined : true;
    // 방의 통째 삭제: 4-4 해제가 실패해 unresolved에 실린다
    {
      const lock = probeLock();
      const h = harness(t, {winlock: lock});
      const seeded = seedLockedJournals(h);
      const s = await h.call('snapshot', {storeId: h.storeId});
      assert.equal(s.ok, true, JSON.stringify(s).slice(0, 300));
      lock.probe = probe;
      lock.calls.length = 0;
      const w = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
      assert.equal(w.ok, true, JSON.stringify(w));
      assert.deepEqual(lock.calls.sort(), ['draft.json', 'half.mp4'], '해제를 시도했고 실패했다');
      assert.deepEqual(rowsOf(w.preserved, seeded), [['half.mp4', want], ['draft.json', want]], probe + ' wipe ' + JSON.stringify(w.preserved));
      const asked = lock.probes.filter(([n]) => n === 'half.mp4');
      assert.ok(asked.length > 0 && asked.every(([, st]) => st.dev != null && st.ino != null), '미완성 잠금도 자기 (dev, ino)로 다시 조회한다');
    }
    // 앱 전체 지우기: wipeVolatile의 row.locks에 실린다
    {
      const lock = probeLock();
      const h = harness(t, {winlock: lock});
      const seeded = seedLockedJournals(h);
      lock.probe = probe;
      const scope = {member: 'member-a', compartment: 'company', product: null};
      await h.host.wipeVolatile(scope);
      const r = await h.host.wipeStored(scope);
      assert.deepEqual(rowsOf(r.preserved, seeded), [['half.mp4', want], ['draft.json', want]], probe + ' wipeStored ' + JSON.stringify(r.preserved));
    }
  }
});

test('GA4: 회원 통째 삭제에서 가게 A의 보존 행과 가게 B의 완성본 기록이 같은 경로일 때, 디스크 조회 도중 A 권한만 회수되면 A의 행이 B 권한으로 새지 않는다', async t => {
  const lock = probeLock();
  const h = harness(t, {winlock: lock});
  const file = path.join(h.out, 'shared.mp4');
  fs.writeFileSync(file, 'shared');
  const pst = fs.lstatSync(h.out, {bigint: true}), parent = {parentDev: String(pst.dev), parentIno: String(pst.ino)};
  const {dev, ino} = lockIdOfFile(file);
  // 가게 A: 미완성 안내(같은 파일). 가게 B: 같은 경로의 완성본 잠금 대기
  fs.mkdirSync(h.storeDir(h.storeId), {recursive: true});
  fs.writeFileSync(path.join(h.storeDir(h.storeId), 'index.json'), JSON.stringify({v: 1, rev: 0,
    unfinishedExportNotices: [{path: file, created: true, lockMayRemain: true, lockCode: 'EACCES', stat: {dev, ino, ...parent}, at: h.clock.t}]}));
  fs.mkdirSync(h.storeDir(h.storeId2), {recursive: true});
  fs.writeFileSync(path.join(h.storeDir(h.storeId2), 'index.json'), JSON.stringify({v: 1, rev: 0,
    pendingUnlocks: [{path: file, stat: {...lockIdOfFile(file), ...parent}, since: h.clock.t, committed: true}]}));
  const s = await h.call('snapshot', {storeId: h.storeId});
  assert.equal(s.ok, true, JSON.stringify(s).slice(0, 300));
  // 보존 목록을 디스크로 대조하는 도중(classifyCandidates) 가게 A의 부서 권한만 회수된다
  const real = h.host.store.classifyCandidates;
  let revoked = false;
  h.host.store.classifyCandidates = async (...a) => {
    h.host.store.classifyCandidates = real;
    const i = h.depts.findIndex(d => S.storeIdOf(d.id) === h.storeId);
    h.depts.splice(i, 1);
    revoked = true;
    return real(...a);
  };
  const w = await h.call('wipe', {scope: 'member', confirmToken: s.wipeTokens.member});
  assert.equal(revoked, true);
  assert.equal(w.ok, true, JSON.stringify(w));
  const rows = w.preserved.filter(p => p.path === file);
  // A의 행(미완성 · 다시 저장 이름 · 안내 번호)은 나가지 않고, B 자신의 완성본 잠금 안내만 남는다
  assert.deepEqual(rows.map(r => [r.classification, r.suggestedName, r.noticeId, r.lockMayRemain]), [['exported_completed_lock_pending', undefined, undefined, true]], JSON.stringify(w.preserved));
  // 두 가게 권한이 모두 회수되면 아무것도 나가지 않는다
  const h2 = harness(t, {winlock: probeLock()});
  fs.mkdirSync(h2.storeDir(h2.storeId), {recursive: true});
  const file2 = path.join(h2.out, 'shared.mp4');
  fs.writeFileSync(file2, 'shared');
  fs.writeFileSync(path.join(h2.storeDir(h2.storeId), 'index.json'), JSON.stringify({v: 1, rev: 0,
    unfinishedExportNotices: [{path: file2, created: true, lockMayRemain: true, lockCode: 'EACCES', stat: lockIdOfFile(file2), at: h2.clock.t}]}));
  const s2 = await h2.call('snapshot', {storeId: h2.storeId});
  const real2 = h2.host.store.classifyCandidates;
  h2.host.store.classifyCandidates = async (...a) => { h2.host.store.classifyCandidates = real2; h2.depts.splice(0, 1); return real2(...a); };
  const w2 = await h2.call('wipe', {scope: 'member', confirmToken: s2.wipeTokens.member});
  assert.deepEqual(w2.preserved, [], JSON.stringify(w2));
});

test('GA5 · GA6: wipeStored의 디스크 대조가 시간을 넘기면 완성본 · 잠금 표시를 잃지 않은 대체 목록을 돌려주고, 늦게 끝난 대조가 doneLocks 대기 중에 결과를 덮어쓰지 못한다', async t => {
  const lock = probeLock();
  const h = harness(t, {winlock: lock});
  fs.mkdirSync(h.storeDir(), {recursive: true});
  const doneA = path.join(h.out, 'Volumes-Y', 'done-a.mp4'), half = path.join(h.out, 'half.mp4'), doneB = path.join(h.out, 'done-b.mp4');
  fs.writeFileSync(half, 'half'); fs.writeFileSync(doneB, 'done-b');
  const pst = fs.lstatSync(h.out, {bigint: true}), parent = {parentDev: String(pst.dev), parentIno: String(pst.ino)};
  fs.writeFileSync(path.join(h.storeDir(), 'index.json'), JSON.stringify({v: 1, rev: 0,
    unfinishedExportNotices: [
      {path: doneA, created: true, completed: true, lockMayRemain: true, lockCode: 'VOLUME_MISSING', stat: {dev: '777001', ino: '11', parentDev: '777001', parentIno: '12'}, at: h.clock.t},
      {path: half, created: true, lockMayRemain: true, lockCode: 'LOCK_CTIME_MISSING', stat: {...lockIdOfFile(half), ...parent}, at: h.clock.t},
      {path: half, created: false, stat: null, at: h.clock.t}],
    pendingUnlocks: [{path: doneB, stat: {...lockIdOfFile(doneB), ...parent}, since: h.clock.t, committed: true}]}));
  const scope = {member: 'member-a', compartment: 'company', product: null};
  await h.host.wipeVolatile(scope);
  // 대조는 doneB의 잠금 재조회가 시작된 뒤에야 끝난다(늦게 끝난 결과는 빈 목록)
  const late = deferred();
  const real = h.host.store.classifyCandidates;
  h.host.store.classifyCandidates = () => late.p.then(() => []);
  t.after(() => { h.host.store.classifyCandidates = real; });
  lock.probe = async p => {
    if (p === doneB) { late.resolve(); await sleep(20); }
    await sleep(200);
    return {ok: true, state: 'locked'};
  };
  const r = await h.host.wipeStored(scope, {checkMs: 50});
  const by = Object.fromEntries(r.preserved.map(p => [path.basename(p.path), [p.classification, p.lockMayRemain, p.unlockPendingReason]]));
  assert.deepEqual(by, {
    'done-a.mp4': ['exported_completed_lock_pending', true, 'VOLUME_MISSING'],
    'half.mp4': ['ownership_unconfirmed', true, 'LOCK_CTIME_MISSING'],
    'done-b.mp4': ['exported_completed_lock_pending', true, undefined]}, JSON.stringify(r.preserved));
  assert.equal(r.preserved.length, 3, '같은 경로는 한 줄로 합친다');
  // 늦은 대조가 끝난 뒤에도 돌려준 목록은 그대로다
  await sleep(60);
  assert.equal(r.preserved.length, 3);
});

/* ── R4 아키텍처 정리 회귀(단일 판정표 · 가게별 격리 · 식별값 단위 병합) ── */
/* 식별값마다 첫 조회는 locked, 그 뒤는 unlocked로 답한다(같은 응답 안에서 두 번 묻으면 판정이 갈린다) */
function onceThenUnlocked(lock) {
  const asked = new Map();
  lock.probe = (p, st) => {
    const k = path.basename(p) + '@' + String(st.dev) + ':' + String(st.ino);
    asked.set(k, (asked.get(k) || 0) + 1);
    return {ok: true, state: asked.get(k) === 1 ? 'locked' : 'unlocked'};
  };
  return asked;
}
function writeIndex(h, storeId, body) {
  fs.mkdirSync(h.storeDir(storeId), {recursive: true});
  fs.writeFileSync(path.join(h.storeDir(storeId), 'index.json'), JSON.stringify({v: 1, rev: 0, ...body}));
}
/* 방금 다룬 가게의 부서 권한을 처음 대조(classifyCandidates) 도중 회수한다 */
function revokeDuringClassify(h, storeId) {
  const real = h.host.store.classifyCandidates;
  let revoked = false;
  h.host.store.classifyCandidates = async (...a) => {
    if (!revoked) {
      revoked = true;
      const i = h.depts.findIndex(d => S.storeIdOf(d.id) === storeId);
      if (i >= 0) h.depts.splice(i, 1);
    }
    return real(...a);
  };
  return () => revoked;
}
function seedSameFileEverywhere(h) {
  const done = path.join(h.out, 'done.mp4'), half = path.join(h.out, 'half.mp4');
  fs.writeFileSync(done, 'done'); fs.writeFileSync(half, 'half');
  const pst = fs.lstatSync(h.out, {bigint: true}), parent = {parentDev: String(pst.dev), parentIno: String(pst.ino)};
  writeIndex(h, h.storeId, {
    unfinishedExportNotices: [
      {path: done, created: true, completed: true, lockMayRemain: true, lockCode: 'VOLUME_MISSING', stat: {...lockIdOfFile(done), ...parent}, at: h.clock.t},
      {path: half, created: true, lockMayRemain: true, lockCode: 'LOCK_CTIME_MISSING', stat: {...lockIdOfFile(half), ...parent}, at: h.clock.t}],
    pendingUnlocks: [
      {path: done, stat: {...lockIdOfFile(done), ...parent}, since: h.clock.t, committed: true},
      {path: half, stat: {...lockIdOfFile(half), ...parent}, since: h.clock.t}]});
  return {done, half};
}

test('R4 GA1 · GA5: 한 번의 wipe · wipeStored 안에서 같은 (경로, dev, ino)는 isImmutable을 정확히 한 번만 부르고, 보존 행 · 잠금 실패 · 완성본 잠금이 같은 판정을 받는다', async t => {
  const expectRows = (preserved, files) => {
    const by = Object.fromEntries(preserved.map(p => [path.basename(p.path), [p.classification, p.lockMayRemain]]));
    assert.deepEqual(by, {'done.mp4': ['exported_completed_lock_pending', true], 'half.mp4': ['confirmed_incomplete_artifact', true]}, JSON.stringify(preserved));
    assert.equal(preserved.length, 2, '같은 파일은 한 줄');
    assert.ok(fs.existsSync(files.done) && fs.existsSync(files.half));
  };
  {
    const lock = probeLock();
    const h = harness(t, {winlock: lock});
    const files = seedSameFileEverywhere(h);
    const s = await h.call('snapshot', {storeId: h.storeId});
    assert.equal(s.ok, true, JSON.stringify(s).slice(0, 300));
    lock.probes.length = 0;
    const asked = onceThenUnlocked(lock);
    const w = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
    assert.equal(w.ok, true, JSON.stringify(w));
    assert.deepEqual([...asked.values()], [1, 1], '식별값마다 정확히 한 번: ' + JSON.stringify([...asked]));
    expectRows(w.preserved, files);
  }
  {
    const lock = probeLock();
    const h = harness(t, {winlock: lock});
    const files = seedSameFileEverywhere(h);
    const scope = {member: 'member-a', compartment: 'company', product: null};
    await h.host.wipeVolatile(scope);
    const asked = onceThenUnlocked(lock);
    const r = await h.host.wipeStored(scope);
    assert.deepEqual([...asked.values()], [1, 1], '식별값마다 정확히 한 번: ' + JSON.stringify([...asked]));
    expectRows(r.preserved, files);
  }
});

test('R4 GA2 · GA6: 같은 경로에 가게 A(식별값 없는 잠금 안내)와 가게 B(잠금 없는 미완성)가 있을 때, 조회 도중 A 권한이 회수되면 B 행에 A의 잠금 표시 · 코드가 묻지 않는다', async t => {
  const lock = probeLock();
  const h = harness(t, {winlock: lock});
  const file = path.join(h.out, 'shared.mp4');
  fs.writeFileSync(file, 'shared');
  const pst = fs.lstatSync(h.out, {bigint: true}), parent = {parentDev: String(pst.dev), parentIno: String(pst.ino)};
  writeIndex(h, h.storeId, {unfinishedExportNotices: [{path: file, created: false, stat: null, lockMayRemain: true, lockCode: 'EACCES', at: h.clock.t}]});
  writeIndex(h, h.storeId2, {unfinishedExportNotices: [{path: file, created: true, stat: {...lockIdOfFile(file), ...parent}, at: h.clock.t}]});
  const s = await h.call('snapshot', {storeId: h.storeId});
  assert.equal(s.ok, true, JSON.stringify(s).slice(0, 300));
  const revoked = revokeDuringClassify(h, h.storeId);
  const w = await h.call('wipe', {scope: 'member', confirmToken: s.wipeTokens.member});
  assert.equal(revoked(), true);
  assert.equal(w.ok, true, JSON.stringify(w));
  const rows = w.preserved.filter(p => p.path === file);
  assert.deepEqual(rows.map(r => [r.classification, r.lockMayRemain, r.unlockPendingReason]), [['confirmed_incomplete_artifact', undefined, undefined]], JSON.stringify(w.preserved));
});

test('R4 GA2 · GA6 · 보완 1-가: 회원 지우기에서 가게 A와 B가 같은 경로에 서로 다른 볼륨의 잠금 실패를 가질 때, 어느 쪽 권한이 회수돼도 남은 가게의 잠금 실패 표시는 유실되지 않는다', async t => {
  for (const revokeFirst of [true, false]) {
    const lock = probeLock();
    const h = harness(t, {winlock: lock});
    const dir = path.join(h.out, 'Volumes-S'), file = path.join(dir, 'shared.mp4');
    fs.mkdirSync(dir);
    fs.writeFileSync(file, 'shared');
    const pst = fs.lstatSync(dir, {bigint: true}), parent = {parentDev: String(pst.dev), parentIno: String(pst.ino)};
    const real = {...lockIdOfFile(file), ...parent};
    const gone = {dev: '777001', ino: '11', ctimeSec: '1700000000', ctimeNsec: '5', parentDev: '777001', parentIno: '12'};
    // 가게 A: 분리된 볼륨의 잠금 대기 / 가게 B: 지금 연결된 실제 파일의 잠금 대기(둘 다 해제 실패)
    writeIndex(h, h.storeId, {pendingUnlocks: [{path: file, stat: gone, since: h.clock.t}]});
    writeIndex(h, h.storeId2, {pendingUnlocks: [{path: file, stat: real, since: h.clock.t}]});
    const s = await h.call('snapshot', {storeId: h.storeId});
    assert.equal(s.ok, true, JSON.stringify(s).slice(0, 300));
    const [cut, keep, keepId] = revokeFirst ? [h.storeId, h.storeId2, real] : [h.storeId2, h.storeId, gone];
    revokeDuringClassify(h, cut);
    const w = await h.call('wipe', {scope: 'member', confirmToken: s.wipeTokens.member});
    assert.equal(w.ok, true, JSON.stringify(w));
    const rows = w.preserved.filter(p => p.path === file);
    assert.ok(rows.length >= 1 && rows.every(r => r.lockMayRemain === true && typeof r.unlockPendingReason === 'string'), keep + ' ' + JSON.stringify(w.preserved));
    // 남은 가게 자기 식별값으로 조회했다(회수된 가게의 식별값으로는 이 행을 판정하지 않는다)
    assert.ok(lock.probes.some(([, st]) => String(st.dev) === String(keepId.dev)), JSON.stringify(lock.probes));
  }
});

test('R4 GA3 · GA7: 두 가게 원장의 완성본 안내 A(분리 · 잠김)와 B(연결 · 풀림)가 같은 경로에 있어도, B가 풀려 빠질 때 A의 완성본 안내는 남는다', async t => {
  const lock = probeLock();
  const h = harness(t, {winlock: lock});
  const dir = path.join(h.out, 'Volumes-X'), file = path.join(dir, 'done.mp4');
  fs.mkdirSync(dir);
  fs.writeFileSync(file, 'volume-b');
  const pst = fs.lstatSync(dir, {bigint: true});
  const statA = {dev: '777001', ino: '11', parentDev: '777001', parentIno: '12'};
  const statB = {...lockIdOfFile(file), parentDev: String(pst.dev), parentIno: String(pst.ino)};
  writeIndex(h, h.storeId, {unfinishedExportNotices: [{path: file, created: true, completed: true, lockMayRemain: true, lockCode: 'VOLUME_MISSING', stat: statA, at: h.clock.t}]});
  writeIndex(h, h.storeId2, {unfinishedExportNotices: [{path: file, created: true, completed: true, lockMayRemain: true, lockCode: 'EACCES', stat: statB, at: h.clock.t}]});
  lock.probe = (p, st) => ({ok: true, state: String(st.dev) === statA.dev ? 'locked' : 'unlocked'});
  // 방 열기의 자동 정리가 원장을 먼저 고치지 않게 열쇠는 잠긴 채로 받는다
  const probeNow = lock.probe;
  lock.probe = 'locked';
  const s = await h.call('snapshot', {storeId: h.storeId});
  assert.equal(s.ok, true, JSON.stringify(s).slice(0, 300));
  lock.probe = probeNow;
  const w = await h.call('wipe', {scope: 'member', confirmToken: s.wipeTokens.member});
  assert.equal(w.ok, true, JSON.stringify(w));
  const rows = w.preserved.filter(p => p.path === file);
  assert.deepEqual(rows.map(r => [r.classification, r.lockMayRemain, r.unlockPendingReason]), [['exported_completed_lock_pending', true, 'VOLUME_MISSING']], JSON.stringify(w.preserved));
  assert.ok(fs.existsSync(file));
});

test('R4 GA4: wipeStored 대조가 시간을 넘겨도 볼륨 A의 완성본과 볼륨 B의 미완성은 합쳐지지 않아, B가 풀려도 A의 완성본 안내가 남는다', async t => {
  const lock = probeLock();
  const h = harness(t, {winlock: lock});
  const dir = path.join(h.out, 'Volumes-X'), file = path.join(dir, 'clip.mp4');
  fs.mkdirSync(dir);
  fs.writeFileSync(file, 'volume-b');
  const pst = fs.lstatSync(dir, {bigint: true});
  const statA = {dev: '777001', ino: '11', parentDev: '777001', parentIno: '12'};
  const statB = {...lockIdOfFile(file), parentDev: String(pst.dev), parentIno: String(pst.ino)};
  writeIndex(h, h.storeId, {
    unfinishedExportNotices: [{path: file, created: true, completed: true, lockMayRemain: true, lockCode: 'VOLUME_MISSING', stat: statA, at: h.clock.t}],
    pendingUnlocks: [{path: file, stat: statB, since: h.clock.t}]});
  const scope = {member: 'member-a', compartment: 'company', product: null};
  await h.host.wipeVolatile(scope);
  const hang = deferred();
  const real = h.host.store.classifyCandidates;
  h.host.store.classifyCandidates = () => hang.p.then(() => []);
  t.after(() => { h.host.store.classifyCandidates = real; hang.resolve(); });
  lock.probe = (p, st) => ({ok: true, state: String(st.dev) === statA.dev ? 'locked' : 'unlocked'});
  const r = await h.host.wipeStored(scope, {checkMs: 50});
  const rows = r.preserved.filter(p => p.path === file).map(p => [p.classification, p.lockMayRemain, p.unlockPendingReason]);
  assert.deepEqual(rows, [['exported_completed_lock_pending', true, 'VOLUME_MISSING'], ['ownership_unconfirmed', undefined, undefined]], JSON.stringify(r.preserved));
});

test('GA1 · GA3: 앱 전체 지우기에서 대조가 시간을 넘기고 같은 경로의 다른 볼륨(B) 잠금이 풀려도, 식별값 없는 완성본 옛 안내(A)는 사라지지 않는다', async t => {
  const lock = probeLock();
  const h = harness(t, {winlock: lock});
  const dir = path.join(h.out, 'Volumes-X'), file = path.join(dir, 'clip.mp4');
  fs.mkdirSync(dir);
  fs.writeFileSync(file, 'volume-b');
  const pst = fs.lstatSync(dir, {bigint: true});
  const statB = {...lockIdOfFile(file), parentDev: String(pst.dev), parentIno: String(pst.ino)};
  writeIndex(h, h.storeId, {
    unfinishedExportNotices: [{path: file, created: true, completed: true, lockMayRemain: true, lockCode: 'VOLUME_MISSING', stat: null, at: h.clock.t}],
    pendingUnlocks: [{path: file, stat: statB, since: h.clock.t}]});
  const scope = {member: 'member-a', compartment: 'company', product: null};
  await h.host.wipeVolatile(scope);
  const hang = deferred();
  const real = h.host.store.classifyCandidates;
  h.host.store.classifyCandidates = () => hang.p.then(() => []);
  t.after(() => { h.host.store.classifyCandidates = real; hang.resolve(); });
  lock.probe = () => ({ok: true, state: 'unlocked'});
  const r = await h.host.wipeStored(scope, {checkMs: 50});
  const rows = r.preserved.filter(p => p.path === file).map(p => [p.classification, p.lockMayRemain, p.unlockPendingReason]);
  assert.deepEqual(rows, [['exported_completed_lock_pending', true, 'VOLUME_MISSING'], ['ownership_unconfirmed', undefined, undefined]], JSON.stringify(r.preserved));
});

test('GA2 · GA4: 같은 경로의 보존 행이 방금 풀림으로 확인되면, 식별값 없는 잠금 실패 기록이 그 행에 잠금 표시를 다시 달지 않고 따로 알린다', async t => {
  const lock = probeLock();
  const h = harness(t, {winlock: lock});
  const half = path.join(h.out, 'half.mp4');
  fs.writeFileSync(half, 'half');
  const pst = fs.lstatSync(h.out, {bigint: true}), parent = {parentDev: String(pst.dev), parentIno: String(pst.ino)};
  writeIndex(h, h.storeId, {
    unfinishedExportNotices: [{path: half, created: true, lockMayRemain: true, lockCode: 'LOCK_CTIME_MISSING', stat: {...lockIdOfFile(half), ...parent}, at: h.clock.t}]});
  // 식별값을 잃은 옛 잠금 실패 기록({ path }만)을 원장 읽기에 끼운다
  const realRead = h.host.store.readIndex;
  h.host.store.readIndex = async (...a) => {
    const idx = await realRead(...a);
    return idx ? {...idx, pendingUnlocks: [...(idx.pendingUnlocks || []), {path: half, since: h.clock.t}]} : idx;
  };
  t.after(() => { h.host.store.readIndex = realRead; });
  const scope = {member: 'member-a', compartment: 'company', product: null};
  await h.host.wipeVolatile(scope);
  h.host.store.readIndex = realRead;
  lock.probe = () => ({ok: true, state: 'unlocked'});
  const r = await h.host.wipeStored(scope);
  const rows = r.preserved.filter(p => p.path === half).map(p => [p.classification, p.lockMayRemain, p.unlockPendingReason]);
  assert.deepEqual(rows, [['confirmed_incomplete_artifact', undefined, undefined], ['ownership_unconfirmed', true, undefined]], JSON.stringify(r.preserved));
});

test('R4 보완 3-가 · 3-나: wipeStored의 잠금 조회가 시간을 넘겨도 세 목록이 같은 고정 판정표를 받고, 판정표의 unlocked가 디스크 확인의 「아직 확인 못 함」보다 먼저다', async t => {
  // 3-가: 늦게 unlocked로 끝나는 조회는 판정표에 들지 않아, 보존 행과 잠금 실패 목록 모두 잠김으로 남는다(한 번만 묻는다)
  {
    const lock = probeLock();
    const h = harness(t, {winlock: lock});
    const half = path.join(h.out, 'half.mp4');
    fs.writeFileSync(half, 'half');
    const pst = fs.lstatSync(h.out, {bigint: true}), parent = {parentDev: String(pst.dev), parentIno: String(pst.ino)};
    writeIndex(h, h.storeId, {
      unfinishedExportNotices: [{path: half, created: true, lockMayRemain: true, lockCode: 'LOCK_CTIME_MISSING', stat: {...lockIdOfFile(half), ...parent}, at: h.clock.t}],
      pendingUnlocks: [{path: half, stat: {...lockIdOfFile(half), ...parent}, since: h.clock.t}]});
    const scope = {member: 'member-a', compartment: 'company', product: null};
    await h.host.wipeVolatile(scope);
    let calls = 0;
    lock.probe = async () => { calls += 1; await sleep(150); return {ok: true, state: 'unlocked'}; };
    const r = await h.host.wipeStored(scope, {checkMs: 50});
    const view = () => r.preserved.map(p => [path.basename(p.path), p.classification, p.lockMayRemain]);
    assert.deepEqual(view(), [['half.mp4', 'confirmed_incomplete_artifact', true]], JSON.stringify(r.preserved));
    assert.equal(calls, 1, '같은 파일은 한 번만 묻는다');
    await sleep(200);
    assert.deepEqual(view(), [['half.mp4', 'confirmed_incomplete_artifact', true]], '늦게 끝난 조회가 돌려준 목록을 바꾸지 못한다');
  }
  // 3-나: 볼륨이 분리돼 디스크로는 「아직 확인 못 함」이어도 판정표가 unlocked면 완성본 잠금 안내를 되살리지 않는다(wipe · wipeStored)
  const seedDone = h => {
    const file = path.join(h.out, 'Volumes-Z', 'done.mp4');
    writeIndex(h, h.storeId, {pendingUnlocks: [{path: file, stat: {dev: '777001', ino: '11', ctimeSec: '1700000000', ctimeNsec: '5', parentDev: '777001', parentIno: '12'}, since: h.clock.t, committed: true}]});
    return file;
  };
  {
    const lock = probeLock();
    const h = harness(t, {winlock: lock});
    const file = seedDone(h);
    const scope = {member: 'member-a', compartment: 'company', product: null};
    await h.host.wipeVolatile(scope);
    lock.probe = 'locked';
    assert.deepEqual((await h.host.wipeStored(scope)).preserved.map(p => [p.path, p.classification]), [[file, 'exported_completed_lock_pending']], '잠겨 있으면 알린다');
    await h.host.wipeVolatile(scope);
    lock.probe = 'unlocked';
    assert.deepEqual((await h.host.wipeStored(scope)).preserved, [], '풀렸으면 디스크 조기 반환보다 판정표가 먼저다');
  }
  {
    const lock = probeLock();
    const h = harness(t, {winlock: lock});
    seedDone(h);
    const s = await h.call('snapshot', {storeId: h.storeId});
    assert.equal(s.ok, true, JSON.stringify(s).slice(0, 300));
    lock.probe = 'unlocked';
    const w = await h.call('wipe', {storeId: h.storeId, scope: 'store', confirmToken: s.wipeTokens.store});
    assert.equal(w.ok, true, JSON.stringify(w));
    assert.deepEqual(w.preserved, []);
  }
});
