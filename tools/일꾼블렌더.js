#!/usr/bin/env node
/**
 * 일꾼 블렌더 — Blender 헤드리스 CPU 렌더를 일꾼 서버(synk-worker-1)에서 돌리고, 결과를 SHA-256으로 대조해 이 PC로 원자적으로 회수한다(2026-12-07).
 *
 * 퀄리티 동일성 지킴:
 *   - 서버 Blender는 /opt/synk-worker/blender/blender(PC와 같은 5.2.x LTS 공식 Linux 판)를 먼저 쓰고, 없으면 배포판 blender를 쓴다.
 *     이 PC의 Blender와 주 버전(5.2)이 다르면 셰이더 · 파일 호환이 깨질 수 있어 --버전무시 없이는 렌더하지 않는다.
 *   - 원격은 CYCLES만 허용한다. EEVEE는 GPU에 기대어 CPU 서버에서 빛 · 그림자가 달라질 수 있어 거절하고, --로컬대체면 이 PC의 GPU로 넘긴다.
 *     --엔진을 주지 않아도 렌더 직전에 장면 엔진을 확인하는 가드를 끼워, CYCLES가 아니면 렌더하지 않고 멈춘다.
 *
 * 사용법:
 *   node tools/일꾼블렌더.js --점검 [--json]
 *   node tools/일꾼블렌더.js --폴더 <작업폴더> [--블렌드 <상대.blend>] [--스크립트 <상대.py>] --회수 <상대 출력 경로(파일 또는 폴더)> --출력 <로컬 출력 경로>
 *       [--프레임 <N|S..E>] [--스레드 <1~16, 기본 16>] [--엔진 CYCLES] [--버전무시] [--로컬대체] [--유지] [--타임아웃초 <초>] [-- <스크립트 추가 인자…>]
 *     --로컬대체(또는 SYNK_원격블렌더_로컬대체=1): 서버를 못 쓰거나 원격 렌더가 실패하거나 EEVEE면 이 PC의 Blender로 같은 렌더를 한다.
 *     SYNK_일꾼=끔 · SYNK_원격블렌더=끔이면 서버를 부르지 않는다. 이 PC의 Blender는 SYNK_BLENDER_BIN → 기본 설치 자리 → PATH 순서로 찾는다.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { pipeline } = require('node:stream/promises');
const { spawn, spawnSync } = require('node:child_process');
const 일꾼서버 = require('./일꾼서버.js');
const 일꾼렌더 = require('./일꾼렌더.js');

const { 셸따옴, 안전상대경로, 원격실행, 결과회수 } = 일꾼렌더;

const 원격작업뿌리 = '~/blender-jobs';
const 원격작업절대뿌리 = `/home/${일꾼서버.사용자}/blender-jobs`;
const 원격블렌더경로 = '/opt/synk-worker/blender/blender';
const 기준주버전 = '5.2';
const 로컬기본경로 = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';
const 최대스레드 = 일꾼서버.코어수;
const 기본시간한도ms = 2 * 60 * 60 * 1000;
const 엔진거절코드 = 86;
const 작업ID꼴 = /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/;
const 엔진꼴 = /^[A-Z][A-Z_]{1,31}$/;
const 전송제외 = ['--exclude=.git', '--exclude=node_modules', '--exclude=.tmp', '--exclude=*.blend1', '--exclude=*.log'];
/** 작업 폴더 최상위에서 보내지 않는 이름(전송제외의 이름 항목과 같다). */
const 전송제외이름 = ['.git', 'node_modules', '.tmp'];

/** 이 PC의 tar — Windows에서는 System32의 bsdtar를 쓴다(Git Bash의 GNU tar는 C:를 원격 호스트로 읽는다). */
function 로컬tar({ 플랫폼 = process.platform, env = process.env, 있나 = (p) => fs.existsSync(p) } = {}) {
  if (플랫폼 !== 'win32') return 'tar';
  const p = path.win32.join(env.SystemRoot || env.SYSTEMROOT || 'C:/Windows', 'System32', 'tar.exe');
  return 있나(p) ? p : 'tar';
}

/** 엔진 이름 정리 — 대문자로 맞추고 EEVEE 별칭을 하나로 본다. */
function 엔진정리(엔진) {
  if (엔진 === null || 엔진 === undefined || 엔진 === '') return null;
  const e = String(엔진).trim().toUpperCase();
  if (!엔진꼴.test(e)) throw new Error(`--엔진 형식이 올바르지 않다: ${엔진}`);
  if (e === 'EEVEE' || e === 'EEVEE_NEXT') return 'BLENDER_EEVEE';
  return e;
}

/** 원격(CPU 서버)에서 돌려도 결과가 같은 엔진인가 — CYCLES만 허용한다. 엔진을 안 주면 렌더 직전 가드가 장면 엔진을 본다(true). */
function 엔진원격허용여부(엔진) {
  const e = 엔진정리(엔진);
  return e === null || e === 'CYCLES';
}

/** `blender --version` 출력에서 판(5.2.3)을 읽는다. 못 읽으면 null. */
function 버전읽기(글) {
  const m = /Blender\s+(\d+)\.(\d+)(?:\.(\d+))?/.exec(String(글 || ''));
  return m ? `${m[1]}.${m[2]}${m[3] !== undefined ? `.${m[3]}` : ''}` : null;
}

/** 주 버전(앞 두 자리)이 같으면 호환이다. 어느 한쪽이라도 못 읽으면 호환이 아니다. */
function 버전호환여부(로컬판, 원격판) {
  const 주 = (v) => { const m = /^(\d+)\.(\d+)/.exec(String(v || '').trim()); return m ? `${Number(m[1])}.${Number(m[2])}` : null; };
  const a = 주(로컬판), b = 주(원격판);
  return !!a && !!b && a === b;
}

/** --프레임 값: N → { 하나: N } · S..E → { 시작, 끝 } */
function 프레임읽기(값) {
  const s = String(값 ?? '').trim();
  let m = /^(\d{1,7})$/.exec(s);
  if (m) return { 하나: Number(m[1]) };
  m = /^(\d{1,7})\.\.(\d{1,7})$/.exec(s);
  if (m && Number(m[1]) <= Number(m[2])) return { 시작: Number(m[1]), 끝: Number(m[2]) };
  throw new Error(`--프레임은 N 또는 S..E(S ≤ E) 꼴이어야 한다: ${s}`);
}

function 인자파싱(argv, env = process.env) {
  const 옵션 = {
    점검: false, json: false, 폴더: null, 블렌드: null, 스크립트: null, 회수: null, 출력: null,
    프레임: null, 스레드: 최대스레드, 엔진: null, 버전무시: false, 유지: false,
    로컬대체: env.SYNK_원격블렌더_로컬대체 === '1', 타임아웃ms: 기본시간한도ms, 추가인자: [],
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const 값 = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} 뒤에 값이 없다`);
      return argv[++i];
    };
    if (a === '--') { 옵션.추가인자 = argv.slice(i + 1).map(String); break; }
    if (a === '--점검') 옵션.점검 = true;
    else if (a === '--json') 옵션.json = true;
    else if (a === '--버전무시') 옵션.버전무시 = true;
    else if (a === '--로컬대체') 옵션.로컬대체 = true;
    else if (a === '--유지') 옵션.유지 = true;
    else if (a === '--폴더') 옵션.폴더 = 값();
    else if (a === '--블렌드') 옵션.블렌드 = 값();
    else if (a === '--스크립트') 옵션.스크립트 = 값();
    else if (a === '--회수') 옵션.회수 = 값();
    else if (a === '--출력') 옵션.출력 = 값();
    else if (a === '--프레임') 옵션.프레임 = 프레임읽기(값());
    else if (a === '--엔진') 옵션.엔진 = 엔진정리(값());
    else if (a === '--스레드') {
      const n = Number(값());
      if (!Number.isInteger(n) || n < 1 || n > 최대스레드) throw new Error(`--스레드 값은 1~${최대스레드} 정수여야 한다`);
      옵션.스레드 = n;
    } else if (a === '--타임아웃초') {
      const sec = Number(값());
      if (!Number.isFinite(sec) || sec < 30 || sec > 24 * 3600) throw new Error('--타임아웃초는 30~86400 사이여야 한다');
      옵션.타임아웃ms = Math.round(sec * 1000);
    } else throw new Error(`알 수 없는 인자: ${a}`);
  }
  for (const x of 옵션.추가인자) if (x.includes('\0')) throw new Error('추가 인자에 널 바이트가 있다');
  if (옵션.점검) return 옵션;
  if (!옵션.폴더) throw new Error('--폴더 <작업폴더> 또는 --점검을 지정해 주세요');
  if (!옵션.블렌드 && !옵션.스크립트) throw new Error('--블렌드 또는 --스크립트 중 하나는 있어야 한다');
  if (옵션.블렌드) {
    옵션.블렌드 = 안전상대경로(옵션.블렌드);
    if (!/\.blend$/i.test(옵션.블렌드)) throw new Error(`--블렌드는 .blend 파일이어야 한다: ${옵션.블렌드}`);
  }
  if (옵션.스크립트) {
    옵션.스크립트 = 안전상대경로(옵션.스크립트);
    if (!/\.py$/i.test(옵션.스크립트)) throw new Error(`--스크립트는 .py 파일이어야 한다: ${옵션.스크립트}`);
  }
  if (!옵션.회수 || !옵션.출력) throw new Error('--회수 <상대 출력 경로>와 --출력 <로컬 출력 경로>가 모두 필요하다');
  옵션.회수 = 안전상대경로(옵션.회수);
  if (String(옵션.출력).includes('\0')) throw new Error('--출력 경로에 널 바이트가 있다');
  return 옵션;
}

/** 렌더 직전에 장면 엔진을 보고 CYCLES가 아니면 표식을 찍고 86으로 끝내는 파이썬 한 줄(원격 전용 · -P 뒤의 보조 가드). */
const 엔진가드식 = `import bpy,os;e=bpy.context.scene.render.engine;print('@@ENGINE',e,flush=True);(e=='CYCLES') or (print('@@ENGINE_REFUSED',e,flush=True),os._exit(${엔진거절코드}))`;

/**
 * -P 스크립트보다 먼저 render_pre에 거는 선제 엔진 가드(원격 전용). 스크립트가 렌더를 직접 부르거나 파일을 다시 열어도
 * (persistent 핸들러라 유지된다) 실제 렌더가 시작되는 순간 CYCLES가 아니면 표식을 찍고 86으로 끝낸다.
 */
const 선제엔진가드식 = `import bpy,os;from bpy.app.handlers import persistent;g=persistent(lambda s,*a:(s.render.engine=='CYCLES') or (print('@@ENGINE_REFUSED',s.render.engine,flush=True),os._exit(${엔진거절코드})));bpy.app.handlers.render_pre.append(g)`;

/**
 * blender 인자 배열 — 원격 · 로컬이 같은 순서를 쓴다:
 *   -b --factory-startup [blend] [-E 엔진] -t N [--python-exit-code 1] [선제 가드] [-P 스크립트] [보조 가드] [-f | -s -e -a] [-- 추가 인자]
 * 파이썬을 하나라도 돌리면 --python-exit-code 1로 파이썬 예외가 종료 코드 0으로 숨지 않게 한다.
 */
function 블렌더인자짓기({ 블렌드 = null, 스크립트 = null, 엔진 = null, 스레드 = 최대스레드, 프레임 = null, 추가인자 = [], 가드 = false }) {
  const args = ['-b', '--factory-startup'];
  if (블렌드) args.push(안전상대경로(블렌드));
  const e = 엔진정리(엔진);
  if (e) args.push('-E', e);
  if (!Number.isInteger(스레드) || 스레드 < 1 || 스레드 > 최대스레드) throw new Error(`스레드 값이 올바르지 않다: ${스레드}`);
  args.push('-t', String(스레드));
  if (스크립트 || 가드) args.push('--python-exit-code', '1');
  if (가드) args.push('--python-expr', 선제엔진가드식);
  if (스크립트) args.push('-P', 안전상대경로(스크립트));
  if (가드) args.push('--python-expr', 엔진가드식);
  if (프레임?.하나 !== undefined) args.push('-f', String(프레임.하나));
  else if (프레임?.시작 !== undefined) args.push('-s', String(프레임.시작), '-e', String(프레임.끝), '-a');
  if (추가인자.length) args.push('--', ...추가인자.map(String));
  return args;
}

/** 서버의 Blender 자리를 고르는 셸 줄 — 공식 판이 먼저, 없으면 PATH의 blender. */
const 블렌더고르기줄 = `BL=${원격블렌더경로}; [ -x "$BL" ] || BL=$(command -v blender || true); [ -n "$BL" ] || { echo "서버에 blender가 없다" >&2; exit 127; }`;

/** 원격 작업 스크립트를 짓는다. 모든 동적 값은 셸따옴으로 감싼다. 회수가 파일이면 @@BLEND_OK FILE, 폴더면 tar+zstd로 묶어 @@BLEND_OK DIR을 낸다. */
function 블렌더원격명령짓기({ 작업ID, 블렌드 = null, 스크립트 = null, 엔진 = null, 스레드 = 최대스레드, 프레임 = null, 추가인자 = [], 회수 }) {
  if (!작업ID꼴.test(String(작업ID || ''))) throw new Error(`작업 ID 형식 오류: ${작업ID}`);
  if (!엔진원격허용여부(엔진)) throw new Error(`원격은 CYCLES만 허용한다(받음 ${엔진정리(엔진)}) — --로컬대체로 이 PC의 GPU에서 렌더한다`);
  const rel = 안전상대경로(회수);
  const args = 블렌더인자짓기({ 블렌드, 스크립트, 엔진, 스레드, 프레임, 추가인자, 가드: true });
  const 줄 = [
    'set -euo pipefail',
    `JOB_DIR=${원격작업뿌리}/${작업ID}`,
    'cd "$JOB_DIR"',
    일꾼렌더.활성표식줄,
    'trap \'rm -f "$JOB_DIR/.active.pid"\' EXIT',
    'trap \'exit 143\' INT TERM',
    버린작업치우기줄(작업ID),
    `rm -rf -- ${셸따옴(rel)}`, // 옛 결과(중첩 회수 경로 포함)가 새 결과로 오인되지 않게 렌더 전에 지운다
    블렌더고르기줄,
    'rc=0',
    `"$BL" ${args.map(셸따옴).join(' ')} </dev/null >"$JOB_DIR/_blender.log" 2>&1 || rc=$?`,
    `if grep -q '^@@ENGINE_REFUSED' "$JOB_DIR/_blender.log"; then grep -m1 '^@@ENGINE_REFUSED' "$JOB_DIR/_blender.log"; exit ${엔진거절코드}; fi`,
    'if [ "$rc" -ne 0 ]; then tail -n 40 "$JOB_DIR/_blender.log" >&2; exit "$rc"; fi',
    'tail -n 5 "$JOB_DIR/_blender.log" >&2',
    `R=${셸따옴(rel)}`,
    'if [ -L "$R" ]; then echo "회수 자리가 링크다: $R" >&2; exit 3; fi',
    'if [ -f "$R" ]; then',
    '  echo "@@BLEND_OK FILE $(sha256sum -- "$R" | awk \'{print $1}\') $(stat -c %s -- "$R")"',
    'elif [ -d "$R" ]; then',
    '  tar -C "$R" -cf - . | zstd -T0 -q -c > "$JOB_DIR/_result.tar.zst"',
    '  echo "@@BLEND_OK DIR $(sha256sum "$JOB_DIR/_result.tar.zst" | awk \'{print $1}\') $(stat -c %s "$JOB_DIR/_result.tar.zst")"',
    'else echo "렌더 결과가 없다: $R" >&2; exit 4; fi',
  ];
  return 줄.join('\n') + '\n';
}

/** 돌고 있는 남의 작업은 두고 6시간 넘게 버려진 폴더만 치우는 줄(일꾼렌더와 같은 규칙 · 뿌리만 다르다). */
function 버린작업치우기줄(작업ID) {
  const 줄 = 일꾼렌더.버린작업치우기줄(작업ID).replaceAll('~/render-jobs', 원격작업뿌리);
  if (!줄.includes(`${원격작업뿌리}/`) || 줄.includes('~/render-jobs')) throw new Error('버린 작업 치우기 줄의 뿌리를 blender-jobs로 바꾸지 못했다(일꾼렌더 형식이 바뀌었다)');
  return 줄;
}

/** 연결이 끊겨도 서버에 남은 작업까지 멈추고 작업 폴더를 지우는 명령(일꾼렌더와 같은 규칙 · 뿌리만 다르다). */
function 원격정리명령(작업ID) {
  const 명령 = 일꾼렌더.원격정리명령(작업ID).replace('d=~/render-jobs/', `d=${원격작업뿌리}/`);
  if (!명령.includes(`d=${원격작업뿌리}/`) || 명령.includes('~/render-jobs')) throw new Error('원격 정리 명령의 뿌리를 blender-jobs로 바꾸지 못했다(일꾼렌더 형식이 바뀌었다)');
  return 명령;
}

/**
 * 이 PC의 Blender를 찾는다: SYNK_BLENDER_BIN(주면 꼭 있어야 한다) → 기본 설치 자리 → PATH의 blender. 없으면 null.
 * 덧(시험용): { env, 있나(경로), PATH찾기(이름) }
 */
function 로컬블렌더찾기({ env = process.env, 있나 = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } }, PATH찾기 = 기본PATH찾기 } = {}) {
  if (env.SYNK_BLENDER_BIN) {
    if (!있나(env.SYNK_BLENDER_BIN)) throw new Error(`SYNK_BLENDER_BIN이 가리키는 Blender가 없다: ${env.SYNK_BLENDER_BIN}`);
    return env.SYNK_BLENDER_BIN;
  }
  if (있나(로컬기본경로)) return 로컬기본경로;
  return PATH찾기(process.platform === 'win32' ? 'blender.exe' : 'blender') || null;
}

function 기본PATH찾기(이름) {
  for (const d of String(process.env.PATH || '').split(path.delimiter)) {
    if (!d) continue;
    const p = path.join(d, 이름);
    try { if (fs.statSync(p).isFile()) return p; } catch { /* 없다 */ }
  }
  return null;
}

function 로컬버전(bin) {
  if (!bin) return null;
  const r = spawnSync(bin, ['--version'], { encoding: 'utf8', timeout: 60000, windowsHide: true });
  return r.status === 0 ? 버전읽기(r.stdout) : null;
}

/** 원격을 쓸 수 없는 까닭(네트워크는 부르지 않는다) — 없으면 null. */
function 원격비활성까닭(env = process.env) {
  if (env.SYNK_원격블렌더 === '끔') return 'SYNK_원격블렌더=끔';
  return 일꾼렌더.원격비활성까닭();
}

/** 서버의 Blender 판 · 코어 수 · 여유 디스크를 한 번에 본다. */
function 원격정보(주소) {
  const 명령 = `${블렌더고르기줄}; echo "@@BIN $BL"; echo "@@VER $("$BL" --version 2>/dev/null | head -n 1)"; echo "@@CPU $(nproc)"; echo "@@DISK $(df -h --output=avail / | tail -1 | tr -d ' ')"; echo "@@ZSTD $(command -v zstd || true)"`;
  const r = 원격실행(주소, 명령, { timeout: 60000 });
  if (r.status !== 0) throw Object.assign(new Error(`서버 Blender 확인 실패: ${(r.stderr || r.stdout || '').trim().slice(0, 300)}`), { 원격불가: true });
  const 칸 = (k) => (new RegExp(`^@@${k} ?(.*)$`, 'm').exec(r.stdout || '')?.[1] || '').trim();
  return { bin: 칸('BIN'), 버전글: 칸('VER'), 버전: 버전읽기(칸('VER')), 코어: Number(칸('CPU')) || null, 여유디스크: 칸('DISK'), zstd: !!칸('ZSTD') };
}

async function 서버점검(json출력 = false) {
  const 주소 = await 일꾼서버.주소얻기({ 켜기: true });
  if (!주소) throw new Error('일꾼 서버를 켜지 못했다');
  const 정보 = 원격정보(주소);
  const 로컬bin = (() => { try { return 로컬블렌더찾기(); } catch { return null; } })();
  const 로컬판 = 로컬버전(로컬bin);
  const 기준 = 로컬판 || 기준주버전;
  const 보고 = { server: 일꾼서버.서버이름, address: 주소, remoteBlender: 정보.bin, remoteVersion: 정보.버전, cpus: 정보.코어, diskAvail: 정보.여유디스크,
    localBlender: 로컬bin, localVersion: 로컬판, compatible: 버전호환여부(기준, 정보.버전) };
  if (json출력) console.log(JSON.stringify(보고, null, 2));
  else {
    console.log(`\n일꾼 블렌더 — ${일꾼서버.서버이름} (${주소})`);
    console.log(`  서버 Blender: ${정보.버전글 || '없음'} (${정보.bin || '-'})`);
    console.log(`  이 PC Blender: ${로컬판 || '못 찾음'} (${로컬bin || '-'})`);
    console.log(`  코어 ${정보.코어 ?? '?'}개 · 여유 디스크 ${정보.여유디스크 || '?'} · 주 버전 ${보고.compatible ? '같음' : `다름(기준 ${기준}) — --버전무시 없이는 원격 렌더하지 않는다`}\n`);
  }
  return 보고;
}

/**
 * 보낼 최상위 항목(./이름) 목록. 전송제외이름과, 회수가 한 칸짜리(out · frame.png)면 그 이름만 뺀다.
 * Windows bsdtar의 --exclude=./out은 하위의 textures/out까지 빼므로 회수는 --exclude가 아니라 목록에서 뺀다.
 * 여러 칸짜리 회수(sub/out.png)는 보내되, 원격에서 풀자마자 지운다.
 */
function 전송목록(로컬폴더, 회수) {
  const rel = 안전상대경로(회수);
  const 뺄 = new Set(전송제외이름);
  if (!rel.includes('/')) 뺄.add(rel);
  return fs.readdirSync(로컬폴더).filter((n) => !뺄.has(n)).sort().map((n) => `./${n}`);
}

/** 이 PC tar 인자: tar -cf - [제외 무늬…] -C <폴더> -- ./이름… 보낼 항목이 없으면 빈 묶음 대신 멈춘다. */
function 전송tar인자(로컬폴더, 회수) {
  const 항목 = 전송목록(로컬폴더, 회수);
  if (!항목.length) throw new Error(`작업 폴더에 보낼 항목이 없다(회수 자리 ${회수}만 있다): ${로컬폴더}`);
  return ['-cf', '-', ...전송제외, '-C', 로컬폴더, '--', ...항목];
}

/** 원격에서 받는 줄 — 풀자마자 회수 자리(중첩 경로 포함)의 옛 결과를 지운다. */
function 원격받기줄(작업ID, 회수) {
  if (!작업ID꼴.test(String(작업ID || ''))) throw new Error(`작업 ID 형식 오류: ${작업ID}`);
  const 자리 = `${원격작업뿌리}/${작업ID}`;
  return `mkdir -p ${자리} && tar -xf - -m -C ${자리} && cd ${자리} && rm -rf -- ${셸따옴(안전상대경로(회수))}`;
}

/** 작업 폴더를 tar → ssh 파이프로 보낸다. 회수 자리는 보내지 않거나 받자마자 지운다(옛 결과가 새 결과로 오인되지 않게). */
function 폴더전송(주소, 로컬폴더, 작업ID, 회수) {
  const tar인자 = 전송tar인자(로컬폴더, 회수);
  const 받기 = 원격받기줄(작업ID, 회수);
  return new Promise((resolve, reject) => {
    let bytes = 0, 끝남 = false, tarCode = null, sshCode = null, sshErr = '', tarErr = '';
    const 실패 = (e) => { if (끝남) return; 끝남 = true; clearTimeout(timer); try { tarProc.kill(); } catch { /* 끝났다 */ } try { sshProc.kill(); } catch { /* 끝났다 */ } reject(e); };
    const tarProc = spawn(로컬tar(), tar인자, { windowsHide: true });
    const sshProc = spawn('ssh', [...일꾼서버.ssh인자(주소), 받기], { windowsHide: true });
    const timer = setTimeout(() => 실패(Object.assign(new Error('작업 폴더 전송 시간 초과(20분)'), { 원격불가: true })), 20 * 60 * 1000);
    tarProc.on('error', (e) => 실패(new Error(`tar 실행 실패: ${e.message}`)));
    sshProc.on('error', (e) => 실패(Object.assign(new Error(`ssh 실행 실패: ${e.message}`), { 원격불가: true })));
    tarProc.stderr.on('data', (d) => { if (tarErr.length < 4000) tarErr += d; });
    sshProc.stderr.on('data', (d) => { if (sshErr.length < 4000) sshErr += d; });
    sshProc.stdin.on('error', () => { /* close에서 본다 */ });
    tarProc.stdout.on('data', (c) => { bytes += c.length; });
    tarProc.stdout.pipe(sshProc.stdin);
    const 볼까 = () => {
      if (끝남) return;
      if (sshCode !== null && sshCode !== 0) return 실패(Object.assign(new Error(`원격 전송 실패(${sshCode}): ${sshErr.slice(0, 300)}`), { 원격불가: true }));
      if (tarCode !== null && tarCode !== 0) return 실패(new Error(`로컬 tar 묶기 실패(${tarCode}): ${tarErr.slice(0, 300)}`));
      if (tarCode === null || sshCode === null) return;
      끝남 = true; clearTimeout(timer); resolve(bytes);
    };
    tarProc.on('close', (c) => { tarCode = c ?? 1; 볼까(); });
    sshProc.on('close', (c) => { sshCode = c ?? 1; 볼까(); });
  });
}

/**
 * 다 만든 임시 폴더를 대상 폴더 자리에 바꿔 넣는다. 옛 대상은 잠시 .old로 옮겼다가 새 폴더가 들어간 뒤에만 지운다.
 * 두 번째 이름 바꾸기가 실패하면 옛 폴더를 반드시 원래 자리로 되돌린다.
 */
function 폴더원자교체(임시폴더, 대상폴더, { rename = fs.renameSync } = {}) {
  const abs = path.resolve(대상폴더);
  const 옛 = `${abs}.old.${process.pid}.${crypto.randomBytes(3).toString('hex')}`;
  let 옮김 = false;
  if (fs.existsSync(abs)) { rename(abs, 옛); 옮김 = true; }
  try { rename(임시폴더, abs); } catch (e) {
    if (옮김) {
      try { fs.rmSync(abs, { recursive: true, force: true }); fs.renameSync(옛, abs); } catch (e2) {
        e.message += ` (옛 폴더를 되돌리지 못했다: ${옛} — ${e2.message})`;
      }
    }
    throw e;
  }
  if (옮김) fs.rmSync(옛, { recursive: true, force: true });
  return abs;
}

/** tar.zst 묶음을 임시 폴더에 풀고, 다 풀린 뒤에만 출력 폴더와 바꿔 넣는다(옛 폴더는 그 뒤에 지운다). */
async function 묶음풀어교체(묶음, 출력폴더, { tar = 로컬tar() } = {}) {
  const absOut = path.resolve(출력폴더);
  const 임시 = `${absOut}.tmp.${process.pid}.${crypto.randomBytes(6).toString('hex')}`;
  const 임시tar = `${임시}.tar`;
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  fs.mkdirSync(임시);
  try {
    // zstd를 먼저 끝까지 풀고 검증한 뒤 tar에 넘긴다 — GNU tar가 끝 0블록을 읽자마자 stdin을 닫아 파이프가 ERR_STREAM_PREMATURE_CLOSE로 깨지는 일을 막는다
    await pipeline(fs.createReadStream(묶음), zlib.createZstdDecompress(), fs.createWriteStream(임시tar, { flags: 'wx', mode: 0o600 }));
    await new Promise((res, rej) => {
      const 풀기 = spawn(tar, ['-xf', 임시tar, '-C', 임시], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
      let 오류 = '';
      풀기.stderr.on('data', (d) => { if (오류.length < 4000) 오류 += d; });
      풀기.on('error', rej);
      풀기.on('close', (c, sig) => (c === 0 ? res() : rej(new Error(`tar 풀기 실패(${c ?? sig}): ${오류.slice(0, 300)}`))));
    });
    fs.rmSync(임시tar, { force: true });
    return 폴더원자교체(임시, absOut);
  } finally {
    try { fs.rmSync(임시tar, { force: true }); } finally { fs.rmSync(임시, { recursive: true, force: true }); }
  }
}

/** 파일 SHA-256 · 바이트 */
function 파일지문(p) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(p, 'r');
  const buf = Buffer.allocUnsafe(1 << 20);
  let bytes = 0;
  try { for (let n; (n = fs.readSync(fd, buf, 0, buf.length, null)) > 0;) { hash.update(buf.subarray(0, n)); bytes += n; } } finally { fs.closeSync(fd); }
  return { sha256: hash.digest('hex'), bytes };
}

/**
 * 이 PC의 Blender로 같은 렌더를 하고 회수 자리를 출력으로 원자 교체한다. 엔진 가드는 끼우지 않는다(EEVEE도 이 PC GPU에서 그대로 돈다).
 * 회수 자리에 옛 결과가 있으면 렌더 전에 옆자리(.stale)로 옮겨 두어, 렌더가 아무것도 만들지 않았을 때 옛 결과를 새 결과로 오인하지 않는다.
 * 렌더가 실패하면 옛 결과를 되돌리고, 성공하면 새 결과가 실제로 생겼는지 본 뒤 옛 결과를 지운다.
 */
function 로컬대체실행(옵션, 폴더, 까닭, { 로컬bin = 로컬블렌더찾기(), 앞인자 = [] } = {}) {
  const 까닭글 = String(까닭).replace(/\s+/g, ' ').slice(0, 400);
  if (!로컬bin) throw new Error(`원격 렌더 불가(${까닭글})이고 이 PC의 Blender도 찾지 못했다(SYNK_BLENDER_BIN으로 지정)`);
  process.stderr.write(`[일꾼블렌더] 원격 렌더 불가(${까닭글}) → 이 PC의 Blender로 대체 실행\n`);
  const t0 = Date.now();
  const args = 블렌더인자짓기({ ...옵션, 가드: false });
  const 원본 = path.join(폴더, ...옵션.회수.split('/'));
  const absOut = path.resolve(옵션.출력);
  let 옛결과 = null;
  if (fs.existsSync(원본)) {
    옛결과 = `${원본}.stale.${process.pid}.${crypto.randomBytes(3).toString('hex')}`;
    fs.renameSync(원본, 옛결과);
  }
  try {
    const r = spawnSync(로컬bin, [...앞인자, ...args], { cwd: 폴더, stdio: ['ignore', 2, 2], windowsHide: true, timeout: 옵션.타임아웃ms });
    if (r.error?.code === 'ETIMEDOUT') throw new Error(`로컬 Blender 렌더 시간 초과(${Math.round(옵션.타임아웃ms / 1000)}초)`);
    if (r.error) throw new Error(`로컬 Blender 실행 실패: ${r.error.message}`);
    if (r.status !== 0) throw new Error(`로컬 Blender 렌더 실패(종료 ${r.status ?? r.signal})`);
    if (!fs.existsSync(원본)) throw new Error(`로컬 렌더 결과가 없다: ${원본}${옛결과 ? '(옛 결과는 되돌렸다)' : ''}`);
  } catch (e) {
    if (옛결과) {
      try { fs.rmSync(원본, { recursive: true, force: true }); fs.renameSync(옛결과, 원본); } catch (e2) { e.message += ` (옛 결과를 되돌리지 못했다: ${옛결과} — ${e2.message})`; }
    }
    throw e;
  }
  if (옛결과) fs.rmSync(옛결과, { recursive: true, force: true });
  let 보고;
  if (path.resolve(원본) === absOut) 보고 = fs.statSync(원본).isFile() ? 파일지문(원본) : {};
  else if (fs.statSync(원본).isFile()) {
    fs.mkdirSync(path.dirname(absOut), { recursive: true });
    const tmp = `${absOut}.tmp.${process.pid}`;
    try { fs.copyFileSync(원본, tmp); 보고 = 파일지문(tmp); fs.renameSync(tmp, absOut); } finally { fs.rmSync(tmp, { force: true }); }
  } else {
    const tmp = `${absOut}.tmp.${process.pid}.${crypto.randomBytes(3).toString('hex')}`;
    try {
      fs.mkdirSync(path.dirname(absOut), { recursive: true });
      fs.cpSync(원본, tmp, { recursive: true });
      폴더원자교체(tmp, absOut);
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
    보고 = {};
  }
  console.log(JSON.stringify({ ok: true, worker: 'local-fallback', fallbackReason: 까닭글, blender: 로컬bin, seconds: Math.round((Date.now() - t0) / 1000), path: absOut, ...보고 }, null, 2));
  return 0;
}

async function 원격으로(옵션, 폴더, { 로컬판 }) {
  const 주소 = await 일꾼서버.주소얻기({ 켜기: true });
  if (!주소) throw Object.assign(new Error('일꾼 서버를 켜지 못했다'), { 원격불가: true });
  const 정보 = 원격정보(주소);
  const 기준 = 로컬판 || 기준주버전;
  if (!버전호환여부(기준, 정보.버전)) {
    const 글 = `서버 Blender(${정보.버전 || '못 읽음'})와 기준(${기준})의 주 버전이 다르다 — 셰이더 · 파일이 달라질 수 있다`;
    if (!옵션.버전무시) throw Object.assign(new Error(`${글}. 그래도 하려면 --버전무시`), { 버전불일치: true });
    process.stderr.write(`[일꾼블렌더] ⚠ ${글}(--버전무시로 계속)\n`);
  }
  if (!정보.zstd) throw Object.assign(new Error('서버에 zstd가 없다'), { 원격불가: true });
  const 작업ID = `b-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const t0 = Date.now();
  try {
    const 보낸 = await 폴더전송(주소, 폴더, 작업ID, 옵션.회수);
    process.stderr.write(`[일꾼블렌더] 전송 ${(보낸 / 1048576).toFixed(2)}MiB → ${일꾼서버.서버이름}/${작업ID} · Blender ${정보.버전} · 스레드 ${옵션.스레드}\n`);
    const 스크립트 = 블렌더원격명령짓기({ 작업ID, ...옵션 });
    const run = 원격실행(주소, 'bash -s', { input: 스크립트, timeout: 옵션.타임아웃ms });
    if (run.stderr) process.stderr.write(run.stderr);
    if (run.status === 엔진거절코드) {
      const e = /^@@ENGINE_REFUSED (\S+)/m.exec(run.stdout || '')?.[1] || '?';
      throw Object.assign(new Error(`장면 엔진이 ${e}라 원격(CPU)에서 렌더하지 않았다 — CYCLES만 원격 허용`), { 엔진거절: true });
    }
    if (run.status !== 0) throw new Error(`원격 Blender 실패(종료 ${run.status ?? run.signal})`);
    const m = /^@@BLEND_OK (FILE|DIR) ([a-f0-9]{64}) (\d+)\r?$/m.exec(run.stdout || '');
    if (!m) throw new Error('원격 결과 표식(@@BLEND_OK)을 찾지 못했다');
    const 자리 = `${원격작업절대뿌리}/${작업ID}`;
    let 회수결과;
    if (m[1] === 'FILE') 회수결과 = await 결과회수(주소, `${자리}/${옵션.회수}`, 옵션.출력, m[2], Number(m[3]));
    else {
      const 묶음 = `${path.resolve(옵션.출력)}.tmp.${process.pid}.tar.zst`;
      try {
        const 받음 = await 결과회수(주소, `${자리}/_result.tar.zst`, 묶음, m[2], Number(m[3]));
        회수결과 = { path: await 묶음풀어교체(묶음, 옵션.출력), archiveSha256: 받음.sha256, archiveBytes: 받음.bytes };
      } finally { fs.rmSync(묶음, { force: true }); }
    }
    console.log(JSON.stringify({ ok: true, worker: 일꾼서버.서버이름, blender: 정보.버전, threads: 옵션.스레드, kind: m[1] === 'FILE' ? 'file' : 'dir', seconds: Math.round((Date.now() - t0) / 1000), ...회수결과 }, null, 2));
    return 0;
  } finally {
    if (!옵션.유지) 원격실행(주소, 원격정리명령(작업ID), { timeout: 30000 });
  }
}

async function 실행(argv, env = process.env) {
  const 옵션 = 인자파싱(argv, env);
  if (옵션.점검) { await 서버점검(옵션.json); return 0; }
  const 폴더 = path.resolve(옵션.폴더);
  if (!fs.existsSync(폴더) || !fs.statSync(폴더).isDirectory()) throw new Error(`작업 폴더가 없다: ${폴더}`);
  for (const rel of [옵션.블렌드, 옵션.스크립트].filter(Boolean)) {
    if (!fs.existsSync(path.join(폴더, ...rel.split('/')))) throw new Error(`작업 폴더 안에 없다: ${rel}`);
  }
  if (!엔진원격허용여부(옵션.엔진)) {
    const 까닭 = `${옵션.엔진}은 GPU 의존이라 CPU 서버에서 빛 · 그림자가 달라질 수 있다`;
    if (!옵션.로컬대체) throw new Error(`${까닭} — 원격은 CYCLES만 허용한다. 이 PC의 GPU로 하려면 --로컬대체`);
    return 로컬대체실행(옵션, 폴더, 까닭);
  }
  let 로컬bin = null;
  try { 로컬bin = 로컬블렌더찾기({ env }); } catch (e) { if (옵션.로컬대체) throw e; }
  const 로컬판 = 로컬버전(로컬bin);
  let 까닭 = 원격비활성까닭(env);
  if (!까닭) {
    try { return await 원격으로(옵션, 폴더, { 로컬판 }); } catch (e) {
      if (!옵션.로컬대체) throw e;
      까닭 = e.message;
    }
  }
  if (!옵션.로컬대체) throw new Error(`원격 렌더를 쓸 수 없다(${까닭}) — 이 PC로 하려면 --로컬대체`);
  return 로컬대체실행(옵션, 폴더, 까닭, { 로컬bin });
}

module.exports = {
  셸따옴, 안전상대경로, 인자파싱, 프레임읽기, 엔진정리, 엔진원격허용여부, 버전읽기, 버전호환여부, 블렌더인자짓기, 블렌더원격명령짓기,
  로컬블렌더찾기, 로컬tar, 원격비활성까닭, 원격정리명령, 버린작업치우기줄, 묶음풀어교체, 로컬대체실행, 실행, 엔진가드식, 선제엔진가드식,
  전송목록, 전송tar인자, 원격받기줄, 폴더원자교체, 직접실행인가,
  원격작업뿌리, 원격블렌더경로, 기준주버전, 로컬기본경로, 최대스레드, 엔진거절코드, 전송제외이름,
};

/** 직접 띄웠는가(링크 · 정션을 거쳐 띄워도 realpath로 비교한다). */
function 직접실행인가(argv1 = process.argv[1], 이파일 = __filename) {
  if (!argv1) return false;
  try { return fs.realpathSync(argv1) === fs.realpathSync(이파일); } catch { return path.resolve(argv1) === 이파일; }
}

if (require.main === module || 직접실행인가()) {
  실행(process.argv.slice(2)).then((code) => { process.exitCode = code; }).catch((e) => {
    console.error(`\n🔴 [일꾼블렌더] ${e.message}\n`);
    process.exitCode = 1;
  });
}
