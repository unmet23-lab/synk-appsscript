#!/usr/bin/env node
/**
 * PATH 공개 묶음을 「지금 공개본의 원본 + 자료 파일」로 짓는다(2026-11-28, 자료갱신 설계 「설계 검토와 반영」 D13).
 *
 * 공용 작업본과 origin에는 다른 세션이 올렸지만 아직 공개하지 않은 PATH 화면 코드가 있을 수 있다(11-28 물어보기 · 상담함).
 * origin 그대로 지으면 하루 두 번 자료 회차가 그 화면까지 synk.im에 올린다. 그래서 공개본 build-manifest.json의 sourceFiles 해시로
 * git 기록에서 공개 판 원본을 되살리고, 자료 파일 넷과 --얹기로 준 파일만 작업본 판으로 얹어 짓는다.
 *
 *   node tools/path자료/공개판짓기.mjs <새 출력 폴더> <공개 config.json> [--얹기 <원본 경로>[=<로컬 파일>]]…
 *
 * 막는 것(끝 코드 3): 공개 명세의 outputFiles 핵심 파일(app.mjs · index.html · styles.css) 해시가 실제 공개본과 다름(옛 manifest), 공개본이나 명세를 못 받음(HTTP 503 · 네트워크), 공개 판 원본을 git 기록에서 못 찾음, 얹지 않은 원본이 공개본과 달라짐, 공개본에 없던 원본이 새로 들어옴(얹기로 준 것 말고),
 * 공개본의 원본이 빠짐, 짓기 실패(자료 파일이 공개본에 없는 모듈을 부르면 여기서 걸린다).
 * 결과: <출력>(공개.js --원본으로 준다)과 <출력>.원본차이.patch(공개본 원본과 달라진 원본의 diff, 검수 배경에 넣는다).
 * 지은 원본은 <뿌리>/공개원본/<sha256>에 둔다. 얹은 판(예: 남의 미공개 줄을 뺀 app.mjs)은 git 기록에 없으니, 그 판을 공개한 다음 회차는 여기서 되살린다.
 * 끝 코드: 0 됨 · 1 오류 · 2 쓰는 법 · 3 막힘.
 */
import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const 저장소 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const 보관자리 = async () => path.join((await import(pathToFileURL(path.join(저장소, 'tools', 'path자료', '원문대조.mjs')).href)).뿌리(), '공개원본');
export const 공개명세주소 = 'https://synk.im/path/app/build-manifest.json';
export const 자료파일 = Object.freeze(['experiences/path-app/study-data.mjs', 'experiences/path-app/channel-data.mjs', 'experiences/path-app/docs-data.mjs', 'experiences/path-app/content.mjs']);
const sha = (b) => createHash('sha256').update(b).digest('hex');
const 쪽 = (p) => p.split(path.sep).join('/');

class 막힘 extends Error {}

/** 인자: <출력> <config> [--얹기 경로[=파일]]… */
export function 인자읽기(argv) {
  const 남은 = [], 얹기 = new Map();
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--얹기') {
      const v = argv[i + 1]; i += 1;
      if (!v) throw new Error('--얹기 뒤에 원본 경로를 준다');
      const k = v.indexOf('=');
      const 원본 = 쪽(k < 0 ? v : v.slice(0, k)), 파일 = k < 0 ? null : v.slice(k + 1);
      if (!/^(experiences|docs)\//.test(원본) || 원본.includes('..')) throw new Error(`--얹기는 저장소 안 원본 경로다: ${원본}`);
      얹기.set(원본, 파일);
    } else 남은.push(argv[i]);
  }
  if (남은.length !== 2) throw new Error('쓰는 법: node tools/path자료/공개판짓기.mjs <새 출력 폴더> <공개 config.json> [--얹기 <원본 경로>[=<로컬 파일>]]…');
  return { 출력: 남은[0], 설정: 남은[1], 얹기 };
}

/**
 * 공개본과 새 묶음의 원본 목록을 견준다. 허용 = 자료 파일 ∪ 얹은 파일.
 * 돌려줌: { 바뀜: [파일], 새것: [파일], 빠짐: [파일], 막힘: [글] }
 */
export function 원본비교(공개목록, 새목록, 허용) {
  const 공 = new Map(공개목록.map((x) => [x.file, x.sha256])), 새 = new Map(새목록.map((x) => [x.file, x.sha256]));
  const 바뀜 = [], 새것 = [], 빠짐 = [], 막힘들 = [];
  for (const [f, h] of 새) {
    if (!공.has(f)) { 새것.push(f); if (!허용.has(f)) 막힘들.push(`공개본에 없던 원본이 들어온다(얹지 않음): ${f}`); } else if (공.get(f) !== h) { 바뀜.push(f); if (!허용.has(f)) 막힘들.push(`얹지 않은 원본이 공개본과 다르다: ${f}`); }
  }
  for (const f of 공.keys()) if (!새.has(f)) { 빠짐.push(f); 막힘들.push(`공개본의 원본이 빠진다: ${f}`); }
  return { 바뀜, 새것, 빠짐, 막힘: 막힘들 };
}

function git(args, opts = {}) {
  return execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: 저장소, maxBuffer: 64 * 1024 * 1024, ...opts });
}

/** 글 파일의 LF를 CRLF로(이미 CRLF인 줄은 그대로). 바이너리(NUL이 있는 것)는 null. Windows 작업본은 core.autocrlf로 CRLF를 읽어 짓는다. */
export function crlf(b) {
  if (b.includes(0)) return null;
  return Buffer.from(b.toString('latin1').replace(/\r?\n/g, '\r\n'), 'latin1');
}

/** sha256이 맞는 그 파일의 판을 찾는다: 지은 원본 보관(보관 폴더) → HEAD부터 git 기록(그대로, 또는 CRLF로 꺼낸 판). 못 찾으면 null. */
export function 공개판찾기(파일, 해시, { 깊이 = 400, 보기 = git, 보관 = null } = {}) {
  if (보관) { try { const b = readFileSync(path.join(보관, 해시)); if (sha(b) === 해시) return { 커밋: '보관', 바이트: b }; } catch { /* 없음 */ } }
  let 커밋들 = [];
  try { 커밋들 = 보기(['log', '--format=%H', '-n', String(깊이), 'HEAD', '--', 파일], { encoding: 'utf8' }).split('\n').filter(Boolean); } catch { /* 기록 없음 */ }
  for (const c of ['HEAD', ...커밋들]) {
    let b;
    try { b = 보기(['show', `${c}:${파일}`]); } catch { continue; }
    if (sha(b) === 해시) return { 커밋: c, 바이트: b };
    const w = crlf(b);
    if (w && sha(w) === 해시) return { 커밋: c, 바이트: w };
  }
  return null;
}

export const 옛명세막힘글 = '공개본 build-manifest.json의 app.mjs 해시가 실제 공개본과 다르다(옛 manifest) — origin 판으로 manifest 포함 재공개 필요';
/** 공개 명세가 해시를 적는 핵심 출력 파일(tools/prepare-path-app-public.mjs의 PATH_OUTPUT_FILES와 같다). */
export const 핵심출력파일 = Object.freeze(['app.mjs', 'index.html', 'styles.css']);
export const 공개본주소 = 'https://synk.im/path/app/';
const 출력막힘글 = (파일) => (파일 === 'app.mjs' ? 옛명세막힘글 : `공개본 build-manifest.json의 ${파일} 해시가 실제 공개본과 다르다(옛 manifest) — origin 판으로 manifest 포함 재공개 필요`);
const 바이트로 = (v) => (typeof v === 'string' ? Buffer.from(v, 'utf8') : Buffer.from(v));
const 낱판인가 = (v) => typeof v === 'string' || Buffer.isBuffer(v) || v instanceof Uint8Array;

/** 명세에서 핵심 출력 파일마다 적힌 해시를 찾는다. outputFiles가 먼저고, 거기 없는 파일은 files(name 또는 file)에서 찾는다. */
export function 명세핵심해시(공개명세) {
  const 출력목록 = 공개명세 && Array.isArray(공개명세.outputFiles) ? 공개명세.outputFiles : [];
  const 파일목록 = 공개명세 && Array.isArray(공개명세.files) ? 공개명세.files : [];
  const 해시 = new Map();
  for (const 이름 of 핵심출력파일) {
    const 줄 = 출력목록.find((x) => x && x.file === 이름) || 파일목록.find((x) => x && (x.name === 이름 || x.file === 이름));
    if (줄 && 줄.sha256) 해시.set(이름, 줄.sha256);
  }
  return 해시;
}

/**
 * 공개 명세(build-manifest.json)가 실제 공개본과 같은 판인지 본다(2026-12-06 장애: 화면 셋만 올리고 명세를 빠뜨려
 * sourceFiles가 옛 커밋을 가리켰고, 그 옛 판을 되살려 화면 코드를 되돌리는 후보가 지어졌다).
 * 공개본: app.mjs 하나(Buffer · Uint8Array · UTF-8 글)면 app.mjs만 대조한다(옛 호출 호환).
 *   객체나 Map({ 'app.mjs', 'index.html', 'styles.css' })이면 명세에 적힌 핵심 출력 파일 전부를 바이트 SHA-256으로 대조한다.
 * 돌려줌: 낱판 { 맞음: true, 대조: 'app.mjs' } · 여럿 { 맞음: true, 대조: [파일…] }
 *   · { 맞음: false, 막힘: 글, 불일치파일, 명세해시, 공개해시 } · 명세에 핵심 출력 파일 해시가 하나도 없는 구판만 { 맞음: true, 명세출력미기재: true }.
 * 명세에 app.mjs 해시가 빠졌어도 index.html · styles.css 해시가 적혀 있으면 그 파일을 반드시 대조한다(2차 교차 검수 GA1).
 *   낱판(app.mjs 하나)만 받았는데 명세에 app.mjs 해시가 없으면 대조할 파일을 받지 못한 것이므로 막는다.
 */
export function 공개명세정합검사(공개명세, 공개본) {
  const 명세해시들 = 명세핵심해시(공개명세);
  if (명세해시들.size === 0) return { 맞음: true, 명세출력미기재: true };
  if (!명세해시들.has('app.mjs')) {
    return { 맞음: false, 막힘: `${옛명세막힘글} (명세에 app.mjs 해시가 빠졌다)`, 불일치파일: 'app.mjs', 명세해시: null, 공개해시: null };
  }
  const 낱판 = 공개본 == null || 낱판인가(공개본);
  const 받은 = 낱판 ? new Map([['app.mjs', 공개본]]) : 공개본 instanceof Map ? 공개본 : new Map(Object.entries(공개본));
  const 볼것 = 낱판 && 명세해시들.has('app.mjs') ? ['app.mjs'] : [...명세해시들.keys()];
  for (const 파일 of 볼것) {
    const 명세해시 = 명세해시들.get(파일), 값 = 받은.get(파일);
    if (값 == null) return { 맞음: false, 막힘: `${출력막힘글(파일)} (공개본 ${파일}을 받지 못했다)`, 불일치파일: 파일, 명세해시, 공개해시: null };
    const 공개해시 = sha(바이트로(값));
    if (공개해시 !== 명세해시) return { 맞음: false, 막힘: 출력막힘글(파일), 불일치파일: 파일, 명세해시, 공개해시 };
  }
  return 낱판 && 볼것.length === 1 && 볼것[0] === 'app.mjs' ? { 맞음: true, 대조: 'app.mjs' } : { 맞음: true, 대조: 볼것 };
}

/** 받기 한 번의 시한(본문 수신까지). 넘으면 AbortSignal이 끊어 막힘으로 끝난다(2차 교차 검수 GA8). */
export const 기본시한ms = 30_000;
const 시한초과인가 = (e) => e && (e.name === 'AbortError' || e.name === 'TimeoutError');

/**
 * 공개본의 핵심 출력 파일을 받는다. 모든 파일(app.mjs 포함)을 원시 바이트(arrayBuffer)로 받는다 — app.mjs를 r.text()로 받으면
 * UTF-8 BOM이 떨어져 명세 해시와 다른 바이트를 재게 된다(2차 교차 검수 GA2). 시험이 공개본글을 주입한 경우만 app.mjs를 글로 받는다.
 * 받다 실패하면(HTTP 503 · 네트워크 · 시한 초과) 막힘.
 */
export async function 공개본파일받기(파일들, { fetch: 받기 = globalThis.fetch, 공개본글: 앱받기 = null, 지금 = Date.now(), 시한ms = 기본시한ms } = {}) {
  const 결과 = new Map();
  for (const 파일 of 파일들) {
    try {
      if (파일 === 'app.mjs' && 앱받기) {
        결과.set(파일, await 앱받기({ fetch: 받기, 지금 }));
      } else {
        const r = await 받기(`${공개본주소}${파일}?t=${지금}`, { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(시한ms) });
        if (!r.ok) throw new Error(`${파일} HTTP ${r.status}`);
        결과.set(파일, Buffer.from(await r.arrayBuffer()));
      }
    } catch (e) {
      throw new 막힘(`공개본 ${파일}을 받지 못했다(${시한초과인가(e) ? '시간 초과' : e && e.message}) — 명세 대조 없이 짓지 않는다`);
    }
  }
  return 결과;
}

async function 공개명세받기(받기 = globalThis.fetch, 시한ms = 기본시한ms) {
  let j;
  try {
    const r = await 받기(`${공개명세주소}?t=${Date.now()}`, { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(시한ms) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    j = await r.json();
  } catch (e) { throw new 막힘(`공개본 명세를 못 받았다(${시한초과인가(e) ? '시간 초과' : e && e.message})`); }
  if (!Array.isArray(j.sourceFiles) || !j.sourceFiles.length) throw new 막힘('공개본 명세에 sourceFiles가 없다');
  return j;
}

async function 쓰기(뿌리, 파일, 바이트) {
  const p = path.join(뿌리, ...파일.split('/'));
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, 바이트);
}

async function 차이글(뿌리, 공개판, 바뀐) {
  const a = path.join(뿌리, '.tmp', '차이', '공개본'), b = path.join(뿌리, '.tmp', '차이', '새 판');
  for (const 폴더 of [a, b]) await fs.mkdir(폴더, { recursive: true }); // 새 원본만 있거나 빠진 것만 있어도 견준다
  for (const f of 바뀐) {
    if (공개판.has(f)) await 쓰기(a, f, 공개판.get(f));
    await 쓰기(b, f, await fs.readFile(path.join(뿌리, ...f.split('/'))));
  }
  try { return git(['diff', '--no-index', '--no-color', '--', a, b], { encoding: 'utf8' }); } catch (e) { return String(e.stdout || ''); }
}

export async function 짓기({ 출력, 설정, 얹기 = new Map(), 명세 = null, 공개본앱 = null, 공개본파일들 = null, fetch: 받기 = globalThis.fetch, 공개본글: 앱받기 = null, 시한ms = 기본시한ms, 알리기 = () => {} }) {
  const 끝출력 = path.resolve(출력);
  try { await fs.access(끝출력); throw new Error(`출력 폴더가 이미 있다: ${끝출력}`); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const 공개 = 명세 || await 공개명세받기(받기, 시한ms);
  // 0. 명세가 실제 공개본과 같은 판인지 먼저 본다. 명세에 적힌 핵심 출력 파일(app.mjs · index.html · styles.css)을 모두 받아 대조하고,
  //    공개본 app.mjs는 원시 바이트로 한 번만 받아 명세 대조에는 바이트 그대로, 뒷걸음 검사(publicApp)에는 UTF-8로 디코드해 쓴다.
  //    시험이 공개본앱만 주면 옛 호출처럼 app.mjs만 대조한다.
  let 공개본;
  if (공개본파일들) 공개본 = 공개본파일들 instanceof Map ? 공개본파일들 : new Map(Object.entries(공개본파일들));
  else if (공개본앱 != null) 공개본 = 공개본앱;
  else {
    const 볼파일 = [...명세핵심해시(공개).keys()];
    공개본 = await 공개본파일받기(볼파일.includes('app.mjs') ? 볼파일 : ['app.mjs', ...볼파일], { fetch: 받기, 공개본글: 앱받기, 시한ms });
  }
  const 앱값 = 공개본 instanceof Map ? 공개본.get('app.mjs') : 공개본;
  // TextDecoder는 r.text()처럼 UTF-8 BOM을 떼고 디코드한다(뒷걸음 검사는 예전과 같은 글을 본다).
  const 공개앱글 = 앱값 == null || typeof 앱값 === 'string' ? 앱값 : new TextDecoder('utf-8').decode(앱값);
  const 정합 = 공개명세정합검사(공개, 공개본);
  if (!정합.맞음) throw new 막힘(정합.막힘);
  if (정합.명세출력미기재) 알리기('명세출력미기재: true · 공개본 build-manifest.json에 핵심 출력 파일 해시가 없는 구판이라 해시 대조를 건너뛴다');
  const 뿌리 = await fs.mkdtemp(path.join(path.dirname(끝출력), `.공개판원본-${path.basename(끝출력)}-`));
  const 허용 = new Set([...자료파일, ...얹기.keys()]);
  const 공개판 = new Map(), 보관 = await 보관자리();
  // 1. 공개 판 원본을 되살린다.
  for (const { file, sha256 } of 공개.sourceFiles) {
    const 찾음 = 공개판찾기(file, sha256, { 보관 });
    if (!찾음) throw new 막힘(`공개 판 원본을 git 기록에서 못 찾았다: ${file}`);
    공개판.set(file, 찾음.바이트);
    await 쓰기(뿌리, file, 찾음.바이트);
  }
  // 2. 자료 파일과 얹을 파일은 작업본(또는 준 파일) 판으로 덮는다.
  for (const f of 허용) {
    const 로컬 = 얹기.get(f) || path.join(저장소, ...f.split('/'));
    let b;
    try { b = await fs.readFile(로컬); } catch { throw new 막힘(`얹을 파일을 못 읽었다: ${f} ← ${로컬}`); }
    await 쓰기(뿌리, f, b);
  }
  알리기(`공개 판 원본 ${공개판.size}개를 되살리고 ${허용.size}개를 얹었다`);
  // 3. 짓는다. prepare는 root 안 .tmp에만 쓰므로 거기 지은 뒤 옮긴다.
  const { preparePathAppPublic } = await import(pathToFileURL(path.join(저장소, 'tools', 'prepare-path-app-public.mjs')).href);
  const 임시 = path.join(뿌리, '.tmp', '후보');
  let 결과;
  try {
    결과 = await preparePathAppPublic({ out: 임시, config: JSON.parse(await fs.readFile(설정, 'utf8')), root: 뿌리, publicApp: 공개앱글 });
  } catch (e) { throw new 막힘(`짓기 실패: ${e.message}`); }
  const 비교 = 원본비교(공개.sourceFiles, 결과.manifest.sourceFiles, 허용);
  if (비교.막힘.length) throw new 막힘(비교.막힘.join('\n'));
  await fs.cp(임시, 끝출력, { recursive: true, errorOnExist: true, force: false });
  // 이 묶음의 원본을 해시로 둔다(공개한 뒤 다음 회차가 되살린다). 이미 있으면 그대로.
  await fs.mkdir(보관, { recursive: true });
  for (const { file, sha256 } of 결과.manifest.sourceFiles) {
    const 자리 = path.join(보관, sha256);
    try { await fs.access(자리); } catch { await fs.copyFile(path.join(뿌리, ...file.split('/')), 자리); }
  }
  const 패치 = `${끝출력}.원본차이.patch`;
  await fs.writeFile(패치, await 차이글(뿌리, 공개판, [...비교.바뀜, ...비교.새것]));
  await fs.rm(뿌리, { recursive: true, force: true });
  return { 출력: 끝출력, 공개원본: 공개판.size, 바뀐원본: 비교.바뀜, 새원본: 비교.새것, 원본차이: 패치, 뒷걸음: 결과.manifest.regression,
    명세대조: 정합.명세출력미기재 ? { 명세출력미기재: true } : { 대조: 정합.대조 } };
}

/** 덧: 시험이 명세 · 공개본앱 · 공개본파일들 · fetch · 공개본글 · 시한ms를 주입할 때만 쓴다. */
export async function main(argv, 덧 = {}) {
  let o;
  try { o = 인자읽기(argv); } catch (e) { console.error(e.message); return 2; }
  try {
    const r = await 짓기({ ...o, 알리기: (m) => console.error(`… ${m}`), ...덧 });
    console.log(JSON.stringify(r, null, 2));
    return 0;
  } catch (e) {
    if (e instanceof 막힘) { console.error(`막힘 · ${e.message}`); return 3; }
    console.error(e.stack || e.message);
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; });
}
