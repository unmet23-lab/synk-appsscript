#!/usr/bin/env node
'use strict';
/* 발표물 첫 시안 확인(2026-12-06, 회고 장부 15행 · 유호님 승인 「1,2,3 전부 진행하자」) — 장표 첫 시안을 쪽별 화면으로 떠서
 * 본보기 창고의 만족 사례 · 참고 시안 · 지적본과 나란히 놓고 미학 맹검(tools/미학맹검.js --매체 발표물)에 견주어 묻는다.
 *
 * 왜: 12-04 회차에서 「좋은가」로만 물어 지난 장표가 세 건 다시 지적됐다. 견줄 것 없이 한 장씩 보면 흔한 짜임도 「괜찮다」로 지나가니,
 *   유호님이 고르신 판 · 지적하신 판과 같은 대화에 이름을 가려 섞어 어느 쪽이 나은지를 묻는다(브랜드킷 「첫 시안에서 확인」).
 *
 *   node tools/발표물첫시안.js <발표물.html> [--출력 <폴더>] [--쪽 1,2,3] [--눈 아르곤|gpt|opus] [--본보기 <종류>=<그림>]…
 *     [--본보기창고 [<폴더>]] [--본보기없음 "<까닭>"] [--참고 "<글>"] [--이름 <이름>] [--준비만] [--캡처만] [--엄격]
 *   1) tools/발표물린트.js의 lint로 기계 위반(폐기 표기 · 색 · 서체)을 먼저 본다. 위반이 있으면 경고하고, --엄격이면 멈춘다(끝 코드 1).
 *   2) 헤드리스 크롬(Playwright, 없으면 크롬 --headless --screenshot)으로 쪽 상자(명시 표식 .sl · .sheet · .slide · .page · [data-slide] · [data-page]의
 *      가장 바깥 상자를 먼저, 표식이 없을 때만 넘침 검사와 같은 셈 — overflow가 hidden이고 가장 큰 상자의 절반 높이 이상인 상자)를 쪽01.png · 쪽02.png …로 뜬다.
 *      쪽 상자가 없으면 페이지 전체 한 장이다. --쪽으로 고른 쪽만 뜨고, --쪽을 줬는데 Playwright가 없거나 쪽 상자를 못 찾았거나 없는 쪽이면 한 장으로 바꾸지 않고 멈춘다.
 *      크롬은 tools/브랜드렌더린트.js의 findChrome(발표물린트.js가 그대로 내보낸다)으로 찾는다.
 *   3) --캡처만이면 뜬 PNG 목록과 린트 요약만 찍고 끝낸다.
 *   4) 아니면 뜬 PNG를 본보기 옵션과 함께 미학맹검(--매체 발표물)에 그대로 넘긴다 — 쪽마다 같은 중립 설명을 쓰고, 끝 코드도 미학맹검의 것이다.
 *   출력: 기본은 <공용 작업본>/.tmp/발표물첫시안/<이름>/(git 밖). 쓰기 전에 실제로 쓸 쪽 파일 전부(쪽 수를 안 뒤에도 한 번 더)와 맹검 작업 폴더가
 *     저장소에 올라가는 자리가 아닌지 묻는다(관문본보기.js 안올라가는지 — 그 도구를 못 부르면 멈춘다). 하나라도 걸리면 아무것도 쓰지 않는다.
 *   --눈 opus는 재료만 만들고(끝 코드 4) 답을 받은 뒤 node tools/미학맹검.js --눈 opus --받기 <이름>으로 결과를 남긴다(편 없는 발표물 재료라 --편이 없다).
 * 시험: node --test tests/발표물첫시안.test.js(크롬이 없으면 캡처 시험은 건너뛴다)
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { 공용작업본 } = require('./lib/공용작업본.js');

const 뿌리 = path.resolve(__dirname, '..');
const 쪽설명 = '발표물 첫 시안의 한 쪽';

function 인자(argv) {
  const o = { html: null, 출력: null, 쪽: [], 눈: null, 본보기: [], 본보기창고: null, 본보기없음: null, 참고: [], 이름: null, 준비만: false, 캡처만: false, 엄격: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const 값 = (이름) => { const v = argv[++i]; if (v == null || String(v).startsWith('--')) throw new Error(`${이름}에 값을 준다`); return v; };
    if (a === '--출력') o.출력 = 값('--출력');
    else if (a === '--쪽') {
      const 글 = 값('--쪽');
      o.쪽 = 글.split(',').map((s) => s.trim()).filter(Boolean).map((s) => { const n = Number(s); if (!Number.isInteger(n) || n < 1) throw new Error(`--쪽은 1부터의 쪽 번호(쉼표로 여럿): ${글}`); return n; });
    }
    else if (a === '--눈') o.눈 = 값('--눈');
    else if (a === '--본보기') o.본보기.push(값('--본보기'));
    else if (a === '--본보기창고') { const v = argv[i + 1]; if (v != null && !String(v).startsWith('--')) { o.본보기창고 = v; i += 1; } else o.본보기창고 = true; }
    else if (a === '--본보기없음') o.본보기없음 = 값('--본보기없음');
    else if (a === '--참고') o.참고.push(값('--참고'));
    else if (a === '--이름') o.이름 = 값('--이름');
    else if (a === '--준비만') o.준비만 = true;
    else if (a === '--캡처만') o.캡처만 = true;
    else if (a === '--엄격') o.엄격 = true;
    else if (a.startsWith('--')) throw new Error(`모르는 인자: ${a}`);
    else if (!o.html) o.html = a;
    else throw new Error(`발표물 HTML은 하나만 준다(받은 것: ${o.html}, ${a})`);
  }
  if (!o.html) throw new Error('사용법: node tools/발표물첫시안.js <발표물.html> [--출력 <폴더>] [--쪽 1,2,3] [--눈 아르곤|gpt|opus] [--본보기 <종류>=<그림>]… [--본보기창고 [<폴더>]] [--본보기없음 "<까닭>"] [--참고 "<글>"] [--이름 <이름>] [--준비만] [--캡처만]');
  if (o.본보기없음 && (o.본보기.length || o.본보기창고)) throw new Error('--본보기 · --본보기창고와 --본보기없음은 따로(본보기를 넣거나, 못 넣는 까닭을 적거나)');
  return o;
}

/** 기본 이름 — HTML 파일 이름 + KST 분 + 프로세스 번호(같은 분에 두 세션이 같은 폴더를 쓰지 않게) */
const 기본이름 = (html) => `${path.basename(html).replace(/\.[^.]+$/, '')}-${new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace(/[-:T]/g, '')}-p${process.pid}`;

/** 쪽 상자를 찾는 페이지 안 셈 — 넘침 검사(발표물린트.js 넘침측정기)와 같은 규칙에 바깥 상자만 남긴다 → 상자마다 { x, y, 너비, 높이 } */
const 쪽찾기소스 = `(() => {
  const 보임 = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  // 명시 쪽 표식을 먼저 본다(가장 바깥 표식만 — 쪽 안에 든 표식은 쪽이 아니다). 표식이 없을 때만 넘침 상자로 쪽을 짐작한다(GB5)
  let 상자 = [...document.querySelectorAll('.sl, .sheet, .slide, .page, [data-slide], [data-page]')].filter(보임);
  if (상자.length) {
    // <html> · <body>가 다른 표식을 품었으면 쪽이 아니라 문서 그릇이다(GA5 r2)
    상자 = 상자.filter((el) => !((el.tagName === 'HTML' || el.tagName === 'BODY') && 상자.some((x) => x !== el && el.contains(x))));
    // 남은 표식으로 포함 트리를 짓고, 계층과 크기를 함께 보아 독립 장표를 담은 그릇만 뺀다(GPT 6.2 5차 GA1).
    // 장표 안에 든 작은 [data-page] 패널 둘은 장표의 일부라 장표를 쪽으로 남기고, .page > .sheet > (.slide, .slide) 같은 다단 그릇만 벗긴다(r4 GA1)
    const 직계자식 = (el) => 상자.filter((x) => x !== el && el.contains(x) && !상자.some((y) => y !== el && y !== x && el.contains(y) && y.contains(x)));
    const 최상위 = 상자.filter((el) => !상자.some((x) => x !== el && x.contains(el)));
    const 잎 = 상자.filter((x) => !상자.some((y) => y !== x && x.contains(y)));
    const 잎수 = (el) => 잎.filter((x) => x !== el && el.contains(x)).length;
    const 크기 = (el) => { const r = el.getBoundingClientRect(); return { w: r.width, h: r.height, a: r.width * r.height }; };
    const 같은크기 = (a, b) => Math.min(a.w, b.w) / Math.max(a.w, b.w) >= 0.8 && Math.min(a.h, b.h) / Math.max(a.h, b.h) >= 0.8;
    const 쪽뽑기 = (el, 형제들) => {
      const 자식 = 직계자식(el);
      if (!자식.length) return [el];
      const 후보들 = 자식.flatMap((c) => 쪽뽑기(c, 자식));
      // 한 줄기(.slide > .sheet > [data-page])는 바깥 표식 하나를 쪽으로 둔다(r3 GA3)
      if (후보들.length < 2) return [el];
      const 나 = 크기(el);
      const 후보크기 = 후보들.map(크기);
      const 합면적 = 후보크기.reduce((s, r) => s + r.a, 0);
      // 같은 크기의 단일 장표 형제가 있으면 나도 그 형제와 같은 장표다 — 그릇이 아니다
      const 같은크기형제 = 형제들.some((s) => s !== el && 잎수(s) <= 1 && 같은크기(나, 크기(s)));
      const 채움 = 나.a > 0 ? 합면적 / 나.a : 0;
      const 축쌓임 = 후보크기.every((r) => r.w >= 나.w * 0.5 || r.h >= 나.h * 0.5);
      const 큰장표들 = 후보크기.every((r) => r.w >= window.innerWidth * 0.45 && r.h >= window.innerHeight * 0.45);
      const 그릇인가 = !같은크기형제 && ((채움 >= 0.5 && 축쌓임) || (큰장표들 && (나.w > window.innerWidth * 1.05 || 나.h > window.innerHeight * 1.05)));
      return 그릇인가 ? 후보들 : [el];
    };
    상자 = 최상위.flatMap((el) => 쪽뽑기(el, 최상위));
  }
  if (!상자.length) {
    상자 = [...document.querySelectorAll('body *')].filter((el) => { const cs = getComputedStyle(el); return (cs.overflowX === 'hidden' || cs.overflowY === 'hidden') && el.clientHeight > 0; });
    if (상자.length) { const 최대 = Math.max(...상자.map((el) => el.clientHeight)); 상자 = 상자.filter((el) => el.clientHeight >= 최대 / 2); }
  }
  상자 = 상자.filter((el) => !상자.some((x) => x !== el && x.contains(el)));
  return 상자.map((el) => { const r = el.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, 너비: r.width, 높이: r.height }; });
})()`;

/** 크롬 경로 — 발표물린트.js가 내보내는 findChrome(브랜드렌더린트와 같은 판정) */
function 크롬찾기() {
  try { return require('./발표물린트.js').findChrome(); } catch { return null; }
}

const 쪽파일 = (출력, n) => path.join(출력, `쪽${String(n).padStart(2, '0')}.png`);

/**
 * 쪽별 캡처 — Playwright로 쪽 상자마다 뜬다. Playwright를 못 쓰면 크롬 --headless --screenshot으로 페이지 전체 한 장.
 * 쓰기전확인(경로들)을 주면 실제로 쓸 쪽 파일 전부(쪽 수를 안 뒤)를 쓰기 전에 넘긴다 — 던지면 아무것도 쓰지 않는다(GB1).
 * --쪽을 줬는데 Playwright가 없거나 · 쪽 상자를 못 찾았거나 · 없는 쪽이면 쪽01 한 장으로 바꾸지 않고 던진다(GB4).
 * 옵션 pw: 시험이 Playwright를 바꿔 끼운다(null이면 없는 것으로 본다).
 * → { 파일들: [쪽NN.png], 쪽수, 길: 'playwright' | 'chrome' }
 */
async function 캡처(html, 출력, 옵션 = {}) {
  const { 쪽 = [], 크롬 = 크롬찾기(), 쓰기전확인 = () => {} } = 옵션;
  if (!크롬) throw new Error('크롬을 못 찾았다 — 쪽을 뜨지 못했다(CHROME_PATH로 지정할 수 있다)');
  const url = `file://${process.platform === 'win32' ? '/' : ''}${encodeURI(path.resolve(html).replace(/\\/g, '/'))}`;
  let pw = null;
  if ('pw' in 옵션) pw = 옵션.pw;
  else { try { pw = require('playwright'); } catch { pw = null; } }
  if (쪽.length && !(pw && pw.chromium)) throw new Error(`--쪽 ${쪽.join(',')}을 뜨려면 Playwright가 있어야 한다 — 쪽을 나누지 못해 페이지 전체 한 장으로 바꾸지 않는다(npm i playwright 뒤 다시)`);
  if (pw && pw.chromium) {
    // 리눅스 크롬은 TMPDIR 아래에 소켓을 만든다 — 경로가 길면(작업 폴더 아래 tmp) 「Socket path too long」으로 죽으니 짧은 /tmp로 띄운다
    const 환경 = process.platform !== 'win32' && String(process.env.TMPDIR || '').length > 40 && fs.existsSync('/tmp') ? { env: { ...process.env, TMPDIR: '/tmp' } } : {};
    const 브라우저 = await pw.chromium.launch({ executablePath: 크롬, args: ['--no-sandbox', '--disable-gpu', '--allow-file-access-from-files'], ...환경 });
    try {
      const 쪽창 = await 브라우저.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
      await 쪽창.goto(url, { waitUntil: 'load' });
      await 쪽창.evaluate(() => (document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true));
      const 상자들 = await 쪽창.evaluate(쪽찾기소스);
      const 파일들 = [];
      if (!상자들.length) {
        if (쪽.length) throw new Error(`쪽 상자를 찾지 못했다 — --쪽 ${쪽.join(',')}을 뜨지 않는다(페이지 전체 한 장으로 바꾸지 않는다). 쪽마다 .slide · .page · [data-slide] 같은 표식을 단다`);
        const f = 쪽파일(출력, 1);
        await 쓰기전확인([f]);
        fs.mkdirSync(출력, { recursive: true });
        await 쪽창.screenshot({ path: f, fullPage: true });
        return { 파일들: [f], 쪽수: 0, 길: 'playwright' };
      }
      const 고른 = 쪽.length ? 쪽.filter((n) => n <= 상자들.length) : 상자들.map((_, i) => i + 1);
      if (쪽.length && 고른.length !== 쪽.length) throw new Error(`쪽 상자가 ${상자들.length}개뿐이다 — --쪽 ${쪽.join(',')} 가운데 없는 쪽이 있다`);
      // 쪽 수를 안 뒤 실제로 쓸 파일 전부를 쓰기 전에 한 번에 묻는다 — 하나라도 걸리면 한 장도 쓰지 않는다(GB1)
      await 쓰기전확인(고른.map((n) => 쪽파일(출력, n)));
      fs.mkdirSync(출력, { recursive: true });
      for (const n of 고른) {
        const b = 상자들[n - 1];
        const f = 쪽파일(출력, n);
        await 쪽창.screenshot({ path: f, fullPage: true, clip: { x: b.x, y: b.y, width: Math.max(1, b.너비), height: Math.max(1, b.높이) } });
        파일들.push(f);
      }
      return { 파일들, 쪽수: 상자들.length, 길: 'playwright' };
    } finally { await 브라우저.close(); }
  }
  // Playwright 없이 — 쪽을 나누지 못하고 페이지 전체 한 장(--쪽을 줬으면 위에서 멈췄다)
  const f = 쪽파일(출력, 1);
  await 쓰기전확인([f]);
  fs.mkdirSync(출력, { recursive: true });
  execFileSync(크롬, ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--allow-file-access-from-files', '--virtual-time-budget=8000', '--window-size=1600,900', `--screenshot=${f}`, url], { stdio: 'ignore' });
  if (!fs.existsSync(f)) throw new Error('크롬이 화면을 뜨지 못했다');
  return { 파일들: [f], 쪽수: 0, 길: 'chrome' };
}

/** 뜬 쪽들과 본보기 옵션 → 미학맹검 인자(--매체 발표물). 쪽마다 같은 중립 설명을 붙인다 */
function 맹검인자짓기(o, 파일들, 이름) {
  const 인자들 = [...파일들.map((f) => `${f}::${쪽설명}`)];
  if (o.본보기창고) 인자들.push('--본보기창고', ...(typeof o.본보기창고 === 'string' ? [o.본보기창고] : []));
  인자들.push('--매체', '발표물', '--이름', 이름);
  for (const b of o.본보기) 인자들.push('--본보기', b);
  if (o.본보기없음) 인자들.push('--본보기없음', o.본보기없음);
  for (const r of o.참고) 인자들.push('--참고', r);
  if (o.눈) 인자들.push('--눈', o.눈);
  if (o.준비만) 인자들.push('--준비만');
  return 인자들;
}

/** 쓰기 전에 쓸 파일들이 공개 저장소에 올라가지 않는지 본다. 검사 도구(관문본보기.js 안올라가는지)를 못 부르면 통과시키지 않고 멈춘다(GB1 — fail-closed) */
function 출력자리확인(경로들, 불러오기 = () => require('./관문본보기.js')) {
  let 안올라가는지 = null;
  try { ({ 안올라가는지 } = 불러오기() || {}); } catch (e) { throw new Error(`올라가는 자리 검사 도구(tools/관문본보기.js)를 부르지 못해 쓰지 않는다: ${e.message}`); }
  if (typeof 안올라가는지 !== 'function') throw new Error('올라가는 자리 검사 도구(tools/관문본보기.js 안올라가는지)가 없어 쓰지 않는다');
  const r = 안올라가는지(경로들);
  if (!r || !r.ok) throw new Error(`출력 자리가 저장소에 올라갈 수 있다 — ${String(r?.까닭 || '판정하지 못함').replace(/판 폴더와 메모는[^.]*둔다/, '출력은 .tmp/ 아래나 저장소 밖에 둔다')}`);
}

/** 미학맹검의 작업 폴더(<작업뿌리>/<이름>) */
const 맹검폴더 = (이름, 손 = {}) => path.join(손.맹검손?.작업뿌리 || path.join(공용작업본(뿌리), '.tmp', '미학맹검'), 이름);

/** 맹검이 쓸 자리 — 미학맹검의 작업 폴더(<작업뿌리>/<이름>)에 놓일 대표 파일들 */
function 맹검쓸파일(이름, 손 = {}, 눈 = 'opus') {
  const 폴더 = 맹검폴더(이름, 손);
  // 본보기는 회차마다 본보기/회차_<…>/ 아래에 뜬다(미학맹검 GA2) — 같은 깊이의 견본 이름으로 묻는다. --눈 opus 받기가 쓸 결과_opus.*는 그 눈일 때만(GA6 · 3차 GA5)
  return ['결과.json', '결과.md', ...(눈 === 'opus' ? ['결과_opus.json', '결과_opus.md'] : []),'화면.json', '묶음.json', '화면01.png', '유호님_기준.md', path.join('본보기', '회차_검사견본', '본보기_01.png')].map((f) => path.join(폴더, f));
}

async function main(argv, 손 = {}) {
  const o = 인자(argv);
  const html = path.resolve(o.html);
  if (!fs.existsSync(html)) throw new Error(`발표물 HTML이 없다: ${o.html}`);
  const 이름 = o.이름 || 기본이름(html);
  const 출력 = path.resolve(o.출력 || path.join(손.출력뿌리 || path.join(공용작업본(뿌리), '.tmp', '발표물첫시안'), 이름));
  // 1) 린트
  const { lint } = require('./발표물린트.js');
  const 린트 = (손.린트 || lint)(html);
  const 위반 = Array.isArray(린트?.bad) ? 린트.bad : [];
  const 린트줄 = `린트: ${위반.length ? `위반 ${위반.length}건` : '위반 없음'}${Array.isArray(린트?.info) && 린트.info.length ? ` (${린트.info.join(' · ')})` : ''}`;
  console.log(린트줄);
  for (const b of 위반) console.log(`  ⚠ ${b}`);
  if (위반.length && o.엄격) { console.log('--엄격: 기계 위반을 먼저 고친 뒤 다시 돌린다 — 쪽을 뜨지 않았다'); return 1; }
  // 2) 캡처 — 미리 알 수 있는 쓸 파일(고른 쪽 · 맹검 작업 폴더)을 먼저 묻고, 쪽 수를 안 뒤에 실제로 쓸 쪽 파일 전부를 다시 묻는다
  const 불러오기 = 손.검사불러오기 || undefined;
  const 맹검파일 = o.캡처만 ? [] : 맹검쓸파일(이름, 손, o.눈);
  출력자리확인([...(o.쪽.length ? o.쪽 : [1]).map((n) => 쪽파일(출력, n)), ...맹검파일], 불러오기);
  const 쓰기전확인 = (경로들) => 출력자리확인([...경로들, ...맹검파일], 불러오기);
  const 떴다 = await (손.캡처 || 캡처)(html, 출력, { 쪽: o.쪽, 쓰기전확인, ...(손.캡처옵션 || {}) });
  console.log(`쪽 ${떴다.파일들.length}장을 떴다${떴다.쪽수 ? `(쪽 상자 ${떴다.쪽수}개 가운데)` : '(쪽 상자가 없어 페이지 전체 한 장)'} → ${출력}`);
  for (const f of 떴다.파일들) console.log(`  ${f}`);
  if (o.캡처만) return 0;
  // 3) 견주어 묻기
  const 넘길 = 맹검인자짓기(o, 떴다.파일들, 이름);
  const 맹검 = 손.맹검 || require('./미학맹검.js').main;
  const 끝 = await 맹검(넘길, 손.맹검손 || {});
  if (끝 === 4 && o.눈 === 'opus') {
    // 실제 작업 폴더 전체 경로와 이름을 따옴표로 감싸 그대로 붙여 넣어도 돌게 하고, 설명은 다른 줄에 둔다(GA9)
    const { 인용 } = require('./미학맹검.js');
    console.log(`Opus 답을 받은 뒤:\n  node tools/미학맹검.js --눈 opus --받기 ${인용(맹검폴더(이름, 손))} --이름 ${인용(이름)}\n  (발표물은 편이 없어 --편 없이 받는다)`);
  }
  return 끝;
}

if (require.main === module) { main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.message); process.exitCode = 2; }); }

module.exports = { 맹검쓸파일, 인자, 캡처, 맹검인자짓기, 쪽찾기소스, 크롬찾기, 출력자리확인, main, 쪽설명 };
