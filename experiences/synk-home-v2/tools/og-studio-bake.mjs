// 광고 스튜디오 공유 그림 두 장(public/assets/v13/og/studio-ko.jpg, studio-en.jpg)을 굽고, 그림을 부르는 쪽의 ?v= 꼬리표를 맞춘다.
//   node experiences/synk-home-v2/tools/og-studio-bake.mjs                     두 장을 굽고 꼬리표를 맞춘다
//   node experiences/synk-home-v2/tools/og-studio-bake.mjs --사진 <PNG>         오른쪽 사진 원본을 바꿔 준다
//   node experiences/synk-home-v2/tools/og-studio-bake.mjs --시험 <폴더>        그 폴더에만 굽는다(공개 폴더와 쪽은 건드리지 않는다)
//   node experiences/synk-home-v2/tools/og-studio-bake.mjs --옛글 --시험 <폴더>  12-09 처음 판의 글로 구워 틀이 옛 그림과 같은지 견준다
//
// 틀은 12-09에 처음 만든 판(왼쪽 650px 검정 판에 상표, 꼬리표, 큰 제목 두 줄, 설명 두 줄, 실선 아래 명단과 주소, 오른쪽 550px RIVET 리더
// 카린 사진)을 옛 그림에서 재어 그대로 옮겼다. 그때 만든 도구가 저장소에 없어 12-17에 이 파일로 새로 지었다.
// 글은 docs/마케팅/프로필최신화_20261209/확정문구표.md 머리의 12-14 대표 경력 정정과 12-17 PULSE 명단을 따른다(네온 초안, 카본 교차 검수).
// 사진 원본은 공개 저장소 밖에 있어 경로만 기본값으로 적는다. 꼬리표는 그림 sha256 앞 10자다(공개 도구 tools/공개.js와 같은 셈).
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = path.resolve(HERE, '../..');
const PUBLIC = path.join(HERE, 'public');
const OG = path.join(PUBLIC, 'assets/v13/og');
const LOGO = path.join(REPO, 'docs/디자인/브랜드로고_정본_20261209/svg/synk-pulse-white.svg');
const 기본사진 = 'C:/SYNK-LoRA/casting/girlgroup_v5_20261207/hero_2k/F12_karin_hero_1.png';

/** 그림 안 글. 줄마다 한도는 제목 한국어 11자, 영어 21자, 설명 한국어 22자, 영어 46자, 아래 줄 한국어 30자, 영어 40자 */
export const COPY = Object.freeze({
  ko: {
    kicker: 'AI COMMERCIAL STUDIO',
    head: ['진짜 같은 AI 모델', '연기하게 만듭니다'],
    sub: ['엔터테인먼트와 제작사 10년의 눈으로', '브랜드 필름과 제품 광고를 연출합니다.'],
    foot: 'RIVET, NOCTIN, 전속 솔로 2인 캐스팅',
    url: 'synk.im/studio',
  },
  en: {
    kicker: 'AI COMMERCIAL STUDIO',
    head: ['AI Models Look Real.', 'We Make Them Act.'],
    sub: ['Brand films and product ads directed with', 'ten years in entertainment and production.'],
    foot: 'RIVET, NOCTIN & Solo Models',
    url: 'synk.im/en/studio',
  },
});

/** 12-09 처음 판의 글. 틀을 옛 그림과 견줄 때만 쓰고 정본이 아니다 */
const OLD = Object.freeze({
  ko: { ...COPY.ko, head: ['배우가 연출하는', 'AI 광고 영상'], sub: ['카메라 앞 10년의 연출 감각으로', '브랜드의 장면을 끝까지 완성합니다'], foot: 'RIVET, NOCTIN, 전속 솔로 3인 캐스팅' },
  en: { ...COPY.en, sub: ['Commercial films and short dramas directed', 'frame by frame by an actor in Seoul.'], foot: 'RIVET, NOCTIN, 3 Solo Models' },
});

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function cardHtml(lang, copy, logoSvg) {
  const c = copy[lang];
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><style>
@font-face{font-family:'SYNK Sans';src:url(/assets/v13/fonts/SUIT.woff2) format('woff2');font-weight:100 900}
@font-face{font-family:'SYNK Latin';src:url(/assets/v13/fonts/SYNKLatin-SemiBold.woff2) format('woff2');font-weight:600}
@font-face{font-family:'Inter Tight';src:url(/assets/v13/fonts/InterTight-Variable.woff2) format('woff2');font-weight:100 900}
*{box-sizing:border-box}
html,body{margin:0;width:1200px;height:630px;overflow:hidden;background:#0a0a0a;-webkit-font-smoothing:antialiased}
.card{display:flex;width:1200px;height:630px}
.panel{position:relative;flex:0 0 650px;height:630px;background:#0a0a0a;color:#fff;font-family:'SYNK Sans',sans-serif}
.photo{flex:0 0 550px;height:630px;background:#111 url(/photo.png) 0 -17px/550px auto no-repeat}
.logo{position:absolute;left:60px;top:54px;width:200px;height:auto;display:block}
.kicker{position:absolute;left:60px;top:191px;margin:0;font:600 14.5px/18px 'SYNK Latin','Inter Tight',sans-serif;letter-spacing:.128em;color:#8c93a1}
.head{position:absolute;left:60px;top:225px;margin:0;font-weight:700;font-size:54.4px;line-height:62px;letter-spacing:-.035em;color:#fff}
.head span{display:block;white-space:nowrap}
.sub{position:absolute;left:60px;top:372px;margin:0;font-weight:400;font-size:20.5px;line-height:32px;letter-spacing:0;color:#babdc8}
.sub span{display:block;white-space:nowrap}
.rule{position:absolute;left:60px;width:534px;top:544px;height:1px;background:rgba(255,255,255,.14)}
.foot{position:absolute;left:60px;width:534px;top:564px;display:flex;justify-content:space-between;align-items:baseline;font-size:14.8px;line-height:22px;white-space:nowrap}
.foot .roster{color:#96989f;font-weight:400}
.foot .url{color:#fff;font:700 15.7px 'Inter Tight',sans-serif;letter-spacing:-.01em}
html[lang=en] .kicker{top:193px}
html[lang=en] .head{font-family:'Inter Tight',sans-serif;font-weight:800;font-size:57px;line-height:60px;letter-spacing:-.045em;top:229px}
html[lang=en] .sub{top:369px;font-size:20.3px}
</style></head><body><div class="card"><div class="panel">
${logoSvg.replace('<svg ', '<svg class="logo" aria-label="SYNK PULSE" ')}
<p class="kicker">${esc(c.kicker)}</p>
<h1 class="head">${c.head.map((l) => `<span>${esc(l)}</span>`).join('')}</h1>
<p class="sub">${c.sub.map((l) => `<span>${esc(l)}</span>`).join('')}</p>
<div class="rule"></div>
<div class="foot"><span class="roster">${esc(c.foot)}</span><span class="url">${esc(c.url)}</span></div>
</div><div class="photo" role="img" aria-label="RIVET 카린"></div></div></body></html>`;
}

const 꼬리표 = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 10);
const TOKEN = /(\/assets\/v13\/og\/studio-(ko|en)\.jpg\?v=)[0-9a-f]{10}/g;

/** 저장소에서 스튜디오 공유 그림을 꼬리표와 함께 부르는 파일(홈 쪽, 링크 허브, 영어 견적 진단과 그 시험, 회사 PULSE 앱, 문구표)의
 *  꼬리표를 새 값으로 바꾼다 → 바꾼 파일 목록. 공개 도구가 synk.im에서 같은 셈으로 바꾸는 값과 같아 저장소와 라이브가 어긋나지 않는다. */
export function stampRefs(tokens, repo = REPO) {
  const r = spawnSync('git', ['grep', '-l', '-E', 'assets/v13/og/studio-(ko|en)\\.jpg\\?v=[0-9a-f]{10}'], { cwd: repo, encoding: 'utf8' });
  if (r.status > 1) throw new Error(`git grep 실패: ${r.stderr}`);
  const changed = [];
  for (const rel of r.stdout.split('\n').map((s) => s.trim()).filter(Boolean)) {
    const p = path.join(repo, rel);
    const before = fs.readFileSync(p, 'utf8');
    const after = before.replace(TOKEN, (_, head, lang) => head + tokens[lang]);
    if (after !== before) { fs.writeFileSync(p, after); changed.push(rel); }
  }
  return changed;
}

function 인자(argv, 이름) { const i = argv.indexOf(이름); return i < 0 ? null : argv[i + 1]; }

async function main(argv = process.argv.slice(2)) {
  const 사진 = 인자(argv, '--사진') || 기본사진;
  const 시험 = 인자(argv, '--시험');
  const copy = argv.includes('--옛글') ? OLD : COPY;
  if (argv.includes('--옛글') && !시험) throw new Error('--옛글은 --시험 <폴더>와 함께만 쓴다(공개 그림을 옛 글로 덮지 않게)');
  if (!fs.existsSync(사진)) throw new Error(`사진 원본이 없다: ${사진}`);
  const outDir = 시험 ? path.resolve(시험) : OG;
  fs.mkdirSync(outDir, { recursive: true });
  const logoSvg = fs.readFileSync(LOGO, 'utf8').replace(/<\?xml[^>]*>\s*/, '').trim();

  const req = createRequire(fs.existsSync(path.join(REPO, 'node_modules/playwright')) ? path.join(REPO, 'package.json') : 'C:/Users/q1212/Documents/SYNK-appsscript/package.json');
  const { chromium } = req('playwright');
  const { 화면시험, 닫기 } = req(path.join(REPO, 'tools/lib/화면시험.cjs'));
  await 화면시험({ 분: 5 }, async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
      const tokens = {};
      for (const lang of ['ko', 'en']) {
        const page = await (await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })).newPage();
        const html = cardHtml(lang, copy, logoSvg);
        await page.route('http://og.local/**', (r) => {
          const u = new URL(r.request().url()).pathname;
          if (u === '/card.html') return r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html });
          if (u === '/photo.png') return r.fulfill({ status: 200, contentType: 'image/png', body: fs.readFileSync(사진) });
          const f = path.join(PUBLIC, decodeURIComponent(u));
          if (u.startsWith('/assets/v13/fonts/') && fs.existsSync(f)) return r.fulfill({ status: 200, contentType: 'font/woff2', body: fs.readFileSync(f) });
          return r.fulfill({ status: 404, body: '' });
        });
        await page.goto('http://og.local/card.html', { waitUntil: 'load' });
        await page.evaluate(() => document.fonts.ready);
        const fonts = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family} ${f.weight}`));
        const need = ['SYNK Sans', 'SYNK Latin', 'Inter Tight'];
        for (const n of need) if (!fonts.some((f) => f.startsWith(`${n} `) || f.startsWith(`"${n}" `))) throw new Error(`${lang}: 글꼴 ${n}이 안 실렸다 (${fonts.join(', ')})`);
        const over = await page.evaluate(() => {
          const bad = [...document.querySelectorAll('.head, .sub')].filter((e) => e.getBoundingClientRect().right > 594.5).map((e) => e.textContent);
          const [roster, url] = ['.foot .roster', '.foot .url'].map((s) => document.querySelector(s).getBoundingClientRect());
          if (roster.right + 24 > url.left) bad.push('아래 줄 명단이 주소에 붙음');
          return bad;
        });
        if (over.length) throw new Error(`${lang}: 판 오른쪽 여백(594px)을 넘거나 겹친 줄: ${over.join(' / ')}`);
        const file = path.join(outDir, `studio-${lang}.jpg`);
        await page.screenshot({ path: file, type: 'jpeg', quality: 88, clip: { x: 0, y: 0, width: 1200, height: 630 } });
        tokens[lang] = 꼬리표(file);
        console.log(`${path.relative(REPO, file).replace(/\\/g, '/')}  ${fs.statSync(file).size} 바이트  ?v=${tokens[lang]}`);
      }
      if (!시험) {
        const changed = stampRefs(tokens);
        console.log(`꼬리표를 바꾼 파일 ${changed.length}개${changed.length ? `:\n  ${changed.join('\n  ')}` : ''}`);
      }
    } finally { await 닫기(browser); }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
