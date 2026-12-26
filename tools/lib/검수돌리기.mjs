// 재현 시험을 돌려 「왜 빨간가」까지 읽는다. 검수자와 tools/검수.mjs가 같은 눈으로 보도록 둘 다 이 파일을 쓴다.
//   node 검수돌리기.mjs <시험 파일…>       파일마다 상태 한 줄. 사본에 없는 폴더를 부르면 알아서 꺼내 다시 돌린다
//   node 검수돌리기.mjs --표본 <표본 파일>  { 이름: () => 답 } 표를 돌려 답을 JSON으로. 두 판의 답을 견주는 데 쓴다
//   node 검수돌리기.mjs --꺼내기 <폴더…>    사본에 없는 폴더를 꺼낸다
//   node 검수돌리기.mjs --대본 <대본> [인자…]  시험이 아닌 대본을 시험과 같은 막힌 환경에서 돌린다
// 사본에 복사해 쓰므로 node에 든 것만 부른다. 이 파일은 node:test의 리포터이기도 하다.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inspect } from 'node:util';

const 나 = fileURLToPath(import.meta.url);
const 윈도 = process.platform === 'win32';
const 슬래시 = (p) => String(p || '').replace(/\\/g, '/').normalize('NFC');

/** node:test 리포터: 판정에 쓸 사건만 한 줄 JSON으로 낸다. */
export default async function* 리포터(흐름) {
  for await (const { type, data } of 흐름) {
    if (type !== 'test:pass' && type !== 'test:fail') continue;
    const 까닭 = data.details?.error?.cause;
    yield `${JSON.stringify({ type, 이름: data.name, 뺌: Boolean(data.skip || data.todo), 종류: data.details?.error?.failureType,
      오류: 까닭 && { 이름: 까닭.name, 코드: 까닭.code, 글: String(까닭.message ?? 까닭), 자취: String(까닭.stack || '') } })}\n`;
  }
}

const 이름없음 = /is not a function|is not defined|is not a constructor|Cannot (?:find (?:module|package)|destructure)|ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|does not provide an export|ENOENT/;
/** 오류 자취에서 처음 나오는 우리 파일. 시험 파일이면 시험이, 아니면 제품이 던진 것이다. */
function 던진곳(자취, 시험파일) {
  for (const 줄 of 자취.split('\n')) {
    if (!/^\s+at /.test(줄) || /node:|node_modules/.test(줄)) continue;
    let 곳 = 줄; try { 곳 = decodeURIComponent(줄); } catch { /* 그대로 */ }
    return 슬래시(곳).includes(슬래시(시험파일)) ? '시험' : '제품';
  }
  return '모름';
}

/**
 * 사건 → { 상태, 글 }
 *   어긋남  기대값과 다르다          죽음    제품 코드가 오류를 냈다        (이 둘이 「빨강」)
 *   초록    모두 맞다                못부름  부를 파일이나 함수가 없다      시험잘못  시험 코드 스스로 깨졌다
 *   안끝남  제한 시간을 넘겼다       시험없음 도는 시험이 없다
 */
export function 시험읽기({ 사건들, 오류글 = '', 종료 = 0, 시간초과 = false, 시험파일 }) {
  const 시험 = 사건들.filter((e) => !e.뺌 && e.종류 !== 'subtestsFailed');
  const 실패 = 시험.filter((e) => e.type === 'test:fail');
  const 첫줄 = (글) => String(글).replace(/\s+/g, ' ').trim().slice(0, 220);
  const 어긋남 = 실패.find((e) => e.오류?.코드 === 'ERR_ASSERTION');
  if (어긋남) return { 상태: '어긋남', 글: 첫줄(어긋남.오류.글) };
  const 제품탓 = 실패.find((e) => e.오류 && 던진곳(e.오류.자취, 시험파일) === '제품');
  if (제품탓) return { 상태: '죽음', 글: 첫줄(제품탓.오류.글) };
  if (시간초과) return { 상태: '안끝남', 글: '제한 시간 안에 끝나지 않았다' };
  if (실패.length) return { 상태: 이름없음.test(실패[0].오류?.글 || '') ? '못부름' : '시험잘못', 글: 첫줄(실패[0].오류?.글 || 실패[0].종류) };
  if (종료) { // 시험이 시작하기 전이나 끝난 뒤에 프로그램째 깨졌다
    const 줄 = 첫줄(오류글.split('\n').find((l) => /Error\b.*:/.test(l)) || 오류글);
    if (이름없음.test(오류글)) return { 상태: '못부름', 글: 줄 };
    return { 상태: /ERR_ASSERTION/.test(오류글) ? '어긋남' : 던진곳(오류글, 시험파일) === '제품' ? '죽음' : '시험잘못', 글: 줄 };
  }
  return 시험.length ? { 상태: '초록', 글: '' } : { 상태: '시험없음', 글: '도는 시험이 없다' };
}

export const 비밀빼기 = (env = process.env) => Object.fromEntries(Object.entries(env).filter(([k]) => !/KEY|TOKEN|SECRET|PASSW|COOKIE|CREDENTIAL|NODE_TEST_CONTEXT|^GIT_/i.test(k)));

/** 시험이 실제 사용자 자료나 비밀값에 닿지 않게 집 폴더를 버리는 자리로 돌리고, 비밀 이름의 환경 변수를 뺀다. */
export function 시험환경(자리, env = process.env, 집 = path.join(자리, '검수자료', '집')) {
  const 새 = 비밀빼기(env);
  delete 새.NODE_OPTIONS; // 부모가 건 훅(넓은 시험의 읽기 기록기)이 오류 자취의 첫 줄에 끼면, 없는 파일을 부른 시험을 제품이 죽은 것으로 읽는다(12-26)
  fs.mkdirSync(path.join(집, 'AppData', 'Local'), { recursive: true }); // 집에 이 폴더가 없으면 설치된 크롬이 뜨자마자 죽는다(12-26, 검수자 예순 가운데 스물여덟이 여기서 헤맸다)
  const 원집 = os.homedir(), 원앱 = env.LOCALAPPDATA || path.join(원집, '.cache');
  Object.assign(새, { HOME: 집, USERPROFILE: 집, APPDATA: 집, LOCALAPPDATA: 집, TEMP: 집, TMP: 집, TMPDIR: 집,
    GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'safe.directory', GIT_CONFIG_VALUE_0: '*',
    PLAYWRIGHT_BROWSERS_PATH: env.PLAYWRIGHT_BROWSERS_PATH || path.join(원앱, 'ms-playwright'),
    PYTHONUSERBASE: env.PYTHONUSERBASE || path.join(env.APPDATA || path.join(원집, '.local'), 'Python') });
  // agy는 로그인이 없는 집에서 불리면 유호님 화면에 구글 로그인 창을 연다(12-25). 시험에서는 아예 찾지 못하게 한다
  for (const k of Object.keys(새).filter((x) => /^path$/i.test(x))) 새[k] = 새[k].split(path.delimiter).filter((d) => !fs.existsSync(path.join(d, 'agy.exe'))).join(path.delimiter);
  return 새;
}

/** 검수자가 물려받을 환경. 로그인 때문에 집 폴더는 그대로 두고, 저절로 바깥 원장에 실려 가는 기록만 사본 안으로 돌린다(12-25에 검수자가 그냥 돌린 대본의 가짜 판정이 운영 원장에 들어갔다). */
export const 검수자환경 = (자리, env = process.env) => ({ ...비밀빼기(env),
  ...Object.fromEntries(['SYNK_LEARNING_SPOOL_DIR', 'SYNK_CORTEX_TELEMETRY_DIR'].map((k) => [k, path.join(자리, '검수자료', '집', k)])) });

function 끄기(자식) {
  if (윈도) spawnSync('taskkill', ['/pid', String(자식.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  else { try { process.kill(-자식.pid, 'SIGKILL'); } catch { 자식.kill('SIGKILL'); } }
}

/** 리포터가 낸 줄만 고른다. 제품이 화면에 찍은 글이나 JSON이 앞에 붙어 있어도 가려낸다. */
const 사건읽기 = (줄) => { const i = 줄.indexOf('{"type":"test:'); try { return i < 0 ? [] : [JSON.parse(줄.slice(i))]; } catch { return []; } };

const 검수사본인가 = (자리) => fs.existsSync(path.join(자리, '.git', 'synk-review.json'));
/**
 * 시험 하나가 쓰고 버리는 집 → { env, 고른글, 치우기 }. 함께 도는 시험이나 앞 판이 남긴 상태, 검수자의 샌드박스 계정이 잠가 둔 폴더에 걸려 엉뚱하게 깨지지 않게 한다.
 * 만든 계정이 바로 치우므로, 다른 계정은 열지도 지우지도 못하는 폴더가 사본에 쌓이지 않는다. 집 이름의 꼬리는 부를 때마다 달라서, 두 판의 글을 견줄 수 있게 나온 글에서 뺀다.
 * 집은 사본 옆에 둔다. 사본 안에 두면 「자료는 저장소 밖에만 둔다」를 지키는 제품이 모두 깨진다. GPT의 울타리는 사본 밖에 쓰지 못하므로 그때만 안에 둔다.
 */
function 새집(자리, env) {
  const 자료 = path.join(자리, '검수자료'), 짓기 = (곳) => fs.mkdtempSync(path.join(곳, '집-'));
  fs.mkdirSync(자료, { recursive: true });
  let 집; try { 집 = 짓기(검수사본인가(자리) ? path.dirname(자리) : 자료); } catch { 집 = 짓기(자료); }
  const 꼬리 = path.basename(집).slice(1); // 영문과 숫자뿐이라 파일 주소로 바꿔 적어도 그대로 있다
  return { env: 시험환경(자리, env, 집), 고른글: (글) => 글.replaceAll(꼬리, ''), 치우기: () => { try { fs.rmSync(집, { recursive: true, force: true }); } catch { /* 아직 쥐고 있는 프로그램이 있다. 사본을 닫을 때 치운다 */ } } };
}

/** 시험 파일 하나. 안 끝나는 시험은 node의 시간 제한으로 멈추지 않으므로 여기서 끊는다. */
export function 시험하나(자리, 시험파일, { 제한ms = 180_000, env: 준것 = process.env } = {}) {
  const { env, 고른글, 치우기 } = 새집(자리, 준것);
  return new Promise((끝) => {
    if (!fs.existsSync(path.join(자리, 시험파일))) return 끝({ 상태: '시험없음', 글: '시험 파일이 없다' });
    const 자식 = spawn(process.execPath, [`--test-reporter=${pathToFileURL(나).href}`, 시험파일], { cwd: 자리, env, windowsHide: true, detached: !윈도, stdio: ['ignore', 'pipe', 'pipe'] });
    let 글 = '', 오류글 = '', 시간초과 = false;
    자식.stdout.setEncoding('utf8').on('data', (d) => { 글 += d; });
    자식.stderr.setEncoding('utf8').on('data', (d) => { 오류글 += d; });
    const 시계 = setTimeout(() => { 시간초과 = true; 끄기(자식); }, 제한ms);
    자식.on('error', (e) => { clearTimeout(시계); 끝({ 상태: '시험잘못', 글: e.message }); });
    자식.on('close', (종료) => {
      clearTimeout(시계);
      const 사건들 = 고른글(글).split('\n').flatMap(사건읽기), r = 시험읽기({ 사건들, 오류글: 고른글(오류글), 종료, 시간초과, 시험파일 });
      끝(r.상태 === '초록' ? r : { ...r, 온글: [...사건들.map((e) => e.오류?.글), 고른글(오류글)].join('\n') });
    });
  }).finally(치우기);
}

const 사본깃 = (자리, 인자, { 색인, input } = {}) => spawnSync('git', ['-c', 'safe.directory=*', '-c', 'core.sparseCheckout=false', ...인자], { cwd: 자리, input, env: { ...비밀빼기(), ...(색인 && { GIT_INDEX_FILE: 색인 }) }, encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 28 });
/** 그 파일과 함께 꺼낼 폴더. 앱은 통째로 꺼내고, 문서와 앱들 사이에 놓인 파일은 그 폴더 바로 아래만 꺼낸다(docs는 4GB, experiences는 1GB가 넘는다). */
const 함께꺼낼 = (p) => { const 토막 = p.split('/'), 깊이 = { docs: Infinity, experiences: 2 }[토막[0]] || 1; return 토막.length > 깊이 ? 토막.slice(0, 깊이).join('/') : `${토막.slice(0, -1).join('/')}/*`; };
/**
 * 깨진 글에 적힌 파일 가운데 그 판에는 있는데 사본에만 없는 것 → 꺼낼 폴더들.
 * 어떤 꼴로 적었든 몇 번을 거쳐 읽든, 못 찾은 자리는 깨진 글에 적힌다. 그 판에 정말 있는 것만 남기므로 넉넉히 모아도 된다.
 */
function 빠진곳(자리, 글) {
  const 앞 = `${자리.replace(/\\/g, '/')}/`, 후보 = new Set();
  const 온 = (글.slice(0, 50_000) + 글.slice(50_000).slice(-50_000)).replace(/\\+/g, '/').replace(/(?:%[\dA-F]{2})+/gi, (m) => { try { return decodeURIComponent(m); } catch { return m; } });
  const 넣기 = (글) => { // 뒤에 붙은 줄 번호, 마침표, 조사를 뗀 것도 함께 본다
    const 안 = 글.indexOf(앞), p = 안 < 0 ? 글 : 글.slice(안 + 앞.length);
    if (안 >= 0 || p.includes('/')) for (const x of [p, p.replace(/[^\p{L}\p{N}]+$/u, ''), p.replace(/^(.*\.[a-z\d]{1,8}).*$/i, '$1')]) 후보.add(x);
  };
  for (const 꼴 of [/'(.{1,300}?)'(?![\p{L}\p{N}])/gu, /"(.{1,300}?)"/g]) for (const [, 글] of 온.matchAll(꼴)) 넣기(글);
  // 따옴표 없이 적은 이름은 빈칸에서 끝났는지 알 수 없으므로 뒤의 낱말을 하나씩 이어 붙여 가며 넣는다
  for (const [, 글] of 온.matchAll(/(?<![^\s'"`(),])(?=([^\s'"`(),]*\/[^\n]{0,300}))/g)) { let 이은 = ''; for (const 토막 of 글.split(/(?=[\s'"`(),])/).slice(0, 10)) 넣기(이은 += 토막); }
  for (const [, 대상, 곳] of 온.matchAll(/Cannot find module '(\.[^\n']*)'\s+Require stack:\s+- ([^\n]+)/g)) 후보.add(`${path.posix.dirname(곳.trim().replace(앞, ''))}/${대상}`);
  const 볼것 = [...후보].map((p) => path.posix.normalize(p).replace(/\/$/, '')).filter((p) => !/^(?:\.|\.\..*|\/.*|\w+:.*)$/.test(p)), 꼬리 = ['', '.js', '.json', '/index.js'];
  if (!볼것.length) return [];
  const 꼴 = (사본깃(자리, ['cat-file', '--batch-check=%(objecttype)'], { input: 볼것.flatMap((p) => 꼬리.map((x) => `HEAD:${p}${x}\n`)).join('') }).stdout || '').split('\n');
  return [...new Set(볼것.flatMap((p, i) => {
    const j = 꼬리.findIndex((_, k) => /^(?:blob|tree)$/.test(꼴[i * 꼬리.length + k])), 진짜 = p + 꼬리[j];
    return j < 0 || fs.existsSync(path.join(자리, 진짜)) ? [] : [함께꺼낼(꼴[i * 꼬리.length + j] === 'tree' ? `${진짜}/x` : 진짜)];
  }))];
}
/** 사본에 없는 폴더를 꺼낸다(끝이 별표면 바로 아래 파일만) → [폴더, 막힌 까닭]들. 이미 있는 파일은 덮지 않는다. GPT의 울타리는 .git에 쓰지 못해 git sparse-checkout이 막히므로 색인을 밖에 둔다. 적어 둔 이름은 도구가 같은 폴더를 제 판으로 맞출 때 쓴다. */
function 폴더꺼내기(자리, 폴더들) {
  if (!검수사본인가(자리)) return 폴더들.map((d) => [d, `검수 사본이 아닌 곳에는 꺼내지 않는다: ${d}`]);
  const 색인 = path.join(자리, '검수자료', `색인-${process.pid}`);
  for (const d of ['검수자료', '재현']) fs.mkdirSync(path.join(자리, d), { recursive: true });
  const 답 = 폴더들.map((d) => {
    const 곳 = d.replace(/\/\*$/, ''), 읽은 = [['read-tree', '--empty'], ['read-tree', `--prefix=${곳}/`, `HEAD:${곳}`], ['ls-files', '-z']].map((a) => 사본깃(자리, a, { 색인 }));
    const 든것 = (읽은[2].stdout || '').split('\0').filter(Boolean).map((p) => [p, p.slice(곳.length + 1).split('/')]), 아래만 = 곳 !== d;
    const 없는것 = 든것.filter(([p, 토막]) => (!아래만 || 토막.length === 1) && !fs.existsSync(path.join(자리, p))).map(([p]) => p);
    const 막힘 = [...읽은, 사본깃(자리, ['checkout-index', '-q', '-z', '--stdin'], { 색인, input: 없는것.join('\0') })].find((r) => r.status !== 0);
    // 바로 아래에 파일이 하나도 없으면 폴더조차 안 생기므로 안쪽 폴더의 이름을 둔다. 늘 두면 「없다」며 자리를 알려 주던 시험이 「비었다」로 지나가 버린다(12-26에 재 보니 둘을 깨뜨렸다)
    if (!막힘 && 아래만 && 든것.every(([, 토막]) => 토막.length > 1)) for (const [, [x]] of 든것) fs.mkdirSync(path.join(자리, 곳, x), { recursive: true });
    if (!막힘) fs.appendFileSync(path.join(자리, '재현', '꺼낸폴더.txt'), `${d}\n`);
    return [d, 막힘 && `못 꺼냄 ${d}: ${(막힘.stderr || 막힘.error?.message || '').trim()}`];
  });
  fs.rmSync(색인, { force: true });
  return 답;
}

const 바쁨 = /\b(?:ETIMEDOUT|EAGAIN|ENOMEM|EMFILE|ENOBUFS)\b/;
/** 시간을 넘긴 것은 컴퓨터가 바빠 늦었는지 정말 멈췄는지 이것만으로는 모른다. */
const 늦음 = (r) => r.상태 === '안끝남' || /\btest timed out after \d+ms/.test(r.글);
/**
 * 여러 파일을 넷씩 → Map(파일 → 상태). 컴퓨터가 바빠 못 돈 것과 시간을 넘긴 것은 하나씩 다시 돌린다.
 * 다시 돌려도 못 돌면 흠이 아니라 못 부른 것으로 세고, 혼자서도 시간을 넘기면 정말 멈춘 것이라 그대로 둔다.
 * 검수 사본에서는 사본에 없는 폴더를 부르다 깨진 시험만, 그 폴더를 꺼내 다시 돌린다. 꺼내지 못하면 흠도 고친 증거도 아니므로 못 부른 것으로 센다.
 */
export async function 시험들(자리, 파일들, { 동시 = 4, ...나머지 } = {}) {
  const 결과 = new Map(), 꺼낸 = new Map(), 사본 = 검수사본인가(자리);
  const 돌기 = async (줄) => {
    for (let 번 = 0; 줄.length; 번++) {
      const 이번 = [...줄];
      await Promise.all(Array.from({ length: Math.min(동시, 줄.length) }, async () => {
        for (let f = 줄.shift(); f; f = 줄.shift()) 결과.set(f, await 시험하나(자리, f, 나머지));
      }));
      const 없는것 = 사본 ? 이번.map((f) => [f, 빠진곳(자리, 결과.get(f).온글 || '')]) : [];
      if (번 === 20) for (const d of 없는것.flatMap(([, d]) => d)) if (!꺼낸.has(d)) 꺼낸.set(d, `사본에 없는 폴더를 스무 번 꺼냈는데도 더 부른다: ${d}`); // 저장소를 통째로 훑는 시험이다
      for (const [f, d] of 없는것) { const 막힘 = d.map((x) => 꺼낸.get(x)).find(Boolean); if (막힘) 결과.set(f, { 상태: '못부름', 글: 막힘 }); }
      줄 = 없는것.filter(([, d]) => d.some((x) => !꺼낸.has(x))).map(([f]) => f);
      for (const [d, 막힘] of 폴더꺼내기(자리, [...new Set(없는것.flatMap(([, d]) => d))].filter((d) => !꺼낸.has(d)))) 꺼낸.set(d, 막힘);
    }
  };
  await 돌기([...파일들]);
  for (const [f, r] of 결과) {
    if (!바쁨.test(r.글) && !늦음(r)) continue;
    await 돌기([f]);
    const 다시 = 결과.get(f);
    if (바쁨.test(다시.글)) 결과.set(f, { 상태: '못부름', 글: `컴퓨터가 바빠 돌리지 못했다. 조금 뒤 다시 친다: ${다시.글}` });
  }
  return 결과;
}

/** 표본 파일을 지금 판에서 돌린 답 { 이름: 글 }. 못 돌리면 null. */
export function 표본답(자리, 표본파일, { 제한ms = 60_000 } = {}) {
  const { env, 고른글, 치우기 } = 새집(자리, process.env), r = spawnSync(process.execPath, [나, '--표본', 표본파일], { cwd: 자리, env, encoding: 'utf8', windowsHide: true, timeout: 제한ms, maxBuffer: 1 << 26 });
  치우기();
  try { const 글 = 고른글(r.stdout); return JSON.parse(글.slice(글.lastIndexOf('\n{"표본"') + 1)).표본; } catch { return null; }
}
/** 두 답에서 달라진 것 [{ 이름, 전, 뒤 }]. 한쪽에만 있는 이름은 견주지 않는다. */
export const 달라진답 = (전, 뒤) => !전 || !뒤 ? [] : Object.keys(뒤).filter((k) => k in 전 && 전[k] !== 뒤[k]).map((k) => ({ 이름: k, 전: 전[k], 뒤: 뒤[k] }));

if (process.argv[1] && path.resolve(process.argv[1]) === 나 && process.argv[2] === '--꺼내기') console.log(폴더꺼내기(process.cwd(), process.argv.slice(3).map((d) => 슬래시(d).replace(/^\/+|\/+$/g, ''))).map(([d, 막힘]) => 막힘 || `꺼냄 ${d}`).join('\n'));
else if (process.argv[1] && path.resolve(process.argv[1]) === 나 && process.argv[2] === '--표본') {
  const 답 = {};
  for (const [이름, 부르기] of Object.entries((await import(pathToFileURL(path.resolve(process.argv[3])).href)).default)) {
    try { 답[이름] = inspect(await 부르기(), { depth: 6, sorted: true, breakLength: Infinity, maxArrayLength: 60, maxStringLength: 600 }); } catch (e) { 답[이름] = `오류: ${e?.message || e}`; }
  }
  process.stdout.write(`\n${JSON.stringify({ 표본: 답 })}`, () => process.exit(0));
} else if (process.argv[1] && path.resolve(process.argv[1]) === 나 && process.argv[2] === '--대본') {
  process.exitCode = spawnSync(process.execPath, process.argv.slice(3), { env: 시험환경(process.cwd()), stdio: 'inherit', windowsHide: true }).status ?? 1;
} else if (process.argv[1] && path.resolve(process.argv[1]) === 나) {
  const 파일들 = process.argv.slice(2).map(슬래시);
  if (!파일들.length) { console.error('쓰는 법: node 검수자료/돌리기.mjs 재현/<시험 파일>…'); process.exit(2); }
  for (const [f, r] of await 시험들(process.cwd(), 파일들)) console.log(`${r.상태}\t${f}${r.글 ? `\t${r.글}` : ''}`);
}
