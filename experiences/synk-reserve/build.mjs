// SYNK 사전예약 빌드 → dist/reserve/ · dist/lab/topik4/index.html
//   node experiences/synk-reserve/build.mjs
// 첫 화면(12-07 두 칸 판)의 그림은 src/img의 WORLD 칸 드라마 촬영 장면(world-drama.webp)과 몽글 칸 조각(mg-*.webp)이다(panels/README.md가 굽는다).
// 영상(mp4)을 쓰게 되면 git에 넣지 않으니 공용 작업본에만 있고, 없으면 공개본 git(SYNK_PUBLISH_GIT, 기본 ~/Documents/synk-vendor/synk-policy-publish.git의
// origin/main)에서 같은 파일을 꺼낸다. 링크 미리보기(og.jpg)는 src/og.html을 그 그림들 옆에 두고 찍는다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

// 앱 이름은 copy.js의 NAMES 한 곳에만 있다(12-07 유호님 「synk world 이름만 바꾸면 되겠다」). index.html · og.html의 {world} · {mongle} 자리를
// 빌드가 한국어 이름으로 채운다(조사 {mongle:과/와}까지). 주소(/reserve/, synk.im/world, synk.im/path/app)는 이름과 상관없이 그대로다.
const C = createRequire(import.meta.url)('./src/copy.js');
const withNames = (text, file) => {
  const out = C.nameIn(text, 'ko');
  const left = out.match(/\{(?:world|mongle)[^}]*\}/);
  if (left) throw new Error(`${file}에 채우지 못한 이름 자리가 있어요: ${left[0]}`);
  return out;
};

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const SRC = path.join(HERE, 'src');
const DIST = path.join(HERE, 'dist');
const OUT = path.join(DIST, 'reserve');
const ASSETS = path.join(OUT, 'assets');
const FONTS = path.join(REPO, 'docs/브랜드_폰트');
const PUBLISH_GIT = process.env.SYNK_PUBLISH_GIT || path.join(os.homedir(), 'Documents/synk-vendor/synk-policy-publish.git');
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(p => fs.existsSync(p));

const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' }, ...opts });
  if (r.status !== 0) throw new Error(`${path.basename(cmd)} 실패(${r.status}): ${(r.stderr || r.stdout || '').slice(0, 800)}`);
  return r;
};
const subset = (font, text, out) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-rsv-'));
  const list = path.join(tmp, 'chars.txt');
  fs.writeFileSync(list, text, 'utf8');
  run('python', ['-m', 'fontTools.subset', font, `--text-file=${list}`, `--output-file=${out}`, '--flavor=woff2', '--layout-features=*', '--no-hinting']);
  fs.rmSync(tmp, { recursive: true, force: true });
};
const ascii = () => { let s = ''; for (let c = 0x20; c <= 0x7e; c += 1) s += String.fromCharCode(c); return s; };
const EXTRA = '‘’“”«»·…→←×—–「」';
let CYRILLIC = '';
for (let c = 0x0400; c <= 0x04ff; c += 1) CYRILLIC += String.fromCharCode(c);

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(ASSETS, { recursive: true });

// 1) 글 · 코드 · 꼴. 지문(?v=)은 글꼴을 구운 뒤 3)에서 단다.
// 공용 작업본은 core.autocrlf라 원고가 CRLF일 수 있다 — 공개본과 같은 LF로 쓴다.
for (const f of ['index.html', 'copy.js', 'app.js', 'reserve.css']) {
  const text = fs.readFileSync(path.join(SRC, f), 'utf8').replace(/\r\n/g, '\n');
  fs.writeFileSync(path.join(OUT, f), f === 'index.html' ? withNames(text, f) : text, 'utf8');
}
// 솔리오 사전예약 쪽(/reserve/solio/ — 11-30). 같은 css · copy · app을 ../로 부르고, 첫 화면 그림은 src/solio-hero.py가 구운 img/solio-hero.webp다.
fs.mkdirSync(path.join(OUT, 'solio'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'solio', 'index.html'), fs.readFileSync(path.join(SRC, 'solio', 'index.html'), 'utf8').replace(/\r\n/g, '\n'), 'utf8');
fs.mkdirSync(path.join(OUT, 'img'), { recursive: true });
fs.copyFileSync(path.join(SRC, 'img', 'solio-hero.webp'), path.join(OUT, 'img', 'solio-hero.webp'));
// 첫 화면 두 칸의 그림 · 영상과 솔리오 안내 칸의 구(src/solio-orb.py가 구운 몸, 12-07), 몽글의 하루 띠의 동네 길(ms-*, panels/mongle-street.py가 굽는다).
// index.html이 부르는 img/ 파일이 모두 있어야 한다.
const MEDIA = ['world-drama.webp', 'mg-street.webp', 'mg-ga.webp', 'mg-bang.webp', 'mg-mongle.webp', 'solio-orb.webp', 'name-card-mn.webp',
  'ms-street.webp', 'ms-mongle.webp', 'ms-ga.webp', 'ms-bang.webp', 'ms-ppang.webp', 'ms-kkot.webp', 'ms-keopi.webp', 'ms-ramyeon.webp', 'ms-chaek.webp', 'ms-hakgyo.webp'];
// 영상(mp4)은 저장소 규칙(.gitignore *.mp4)으로 git에 넣지 않는다. 공용 작업본에 있고, 없으면(깨끗한 git archive 빌드 등) 공개본 git(origin/main)의 같은 파일을 꺼낸다.
const fromPublish = (rel, to) => { const r = spawnSync('git', ['--git-dir', PUBLISH_GIT, 'show', `origin/main:${rel}`], { encoding: 'buffer', maxBuffer: 1 << 26 }); if (r.status !== 0 || !r.stdout.length) return false; fs.writeFileSync(to, r.stdout); return true; };
{
  for (const f of MEDIA) {
    const from = path.join(SRC, 'img', f), to = path.join(OUT, 'img', f);
    if (fs.existsSync(from)) { fs.copyFileSync(from, to); continue; }
    if (f.endsWith('.mp4') && fromPublish(`reserve/img/${f}`, to)) continue;
    throw new Error(`그림이 없어요: src/img/${f}${f.endsWith('.mp4') ? ' — 공용 작업본의 같은 파일을 이 사본의 같은 자리에 두세요(panels/README.md)' : ''}`);
  }
  const html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
  for (const m of html.matchAll(/"img\/([^"?]+)"/g)) if (!MEDIA.includes(m[1])) throw new Error(`index.html이 부르는 img/${m[1]}을 빌드가 옮기지 않아요`);
}
// SYNK WORLD 띠의 앱 녹화(12-07, 11-26 판의 휴대폰 다섯 대에 쓰던 녹화): 언어마다 app.js TOUR의 넷을 영상(mp4)과 첫 장면(webp)으로 옮긴다.
// 목록은 app.js의 TOUR 한 곳에서 읽는다. 영상이 공용 작업본에 없으면 공개본 git의 reserve/clips/<언어>/에서 꺼낸다.
{
  const tour = fs.readFileSync(path.join(SRC, 'app.js'), 'utf8').match(/const TOUR = \[([^\]]+)\]/);
  if (!tour) throw new Error('app.js에서 TOUR 목록을 찾지 못했어요');
  const names = [...tour[1].matchAll(/'([a-z-]+)'/g)].map(m => m[1]);
  for (const lang of C.LANGS) {
    fs.mkdirSync(path.join(OUT, 'clips', lang), { recursive: true });
    for (const name of names) for (const ext of ['mp4', 'webp']) {
      const from = path.join(SRC, 'clips', lang, `${name}.${ext}`), to = path.join(OUT, 'clips', lang, `${name}.${ext}`);
      if (fs.existsSync(from)) { fs.copyFileSync(from, to); continue; }
      // 공개 저장소에서 가져오는 것은 git에 두지 않는 mp4뿐이다. git이 따르는 webp가 없으면 옛 파일을 조용히 쓰지 않고 멈춘다(검수 A4).
      if (ext === 'mp4' && fromPublish(`reserve/clips/${lang}/${name}.${ext}`, to)) continue;
      throw new Error(`앱 녹화가 없어요: src/clips/${lang}/${name}.${ext} — 공용 작업본의 같은 파일을 이 사본의 같은 자리에 두세요`);
    }
  }
  const html = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8');
  for (const m of html.matchAll(/"clips\/([^"?]+)"/g)) if (!fs.existsSync(path.join(OUT, 'clips', m[1]))) throw new Error(`index.html이 부르는 clips/${m[1]}을 빌드가 옮기지 않아요`);
}

// 1회용 체험(/reserve/play/ — 11-25). 글은 play.mjs에 있다.
fs.mkdirSync(path.join(OUT, 'play'), { recursive: true });
for (const f of ['index.html', 'play.css', 'play.mjs']) fs.writeFileSync(path.join(OUT, 'play', f), fs.readFileSync(path.join(SRC, 'play', f), 'utf8').replace(/\r\n/g, '\n'), 'utf8');

// 2) 글꼴. 키릴 밖 글자는 SUIT(빠진 한글이 있으면 멈춤), 몽골어 화면의 라틴 · 숫자 · 키릴은 Inter Tight 둘(500 · 700).
const pageText = ['index.html', 'copy.js', 'app.js', 'og.html', 'og-solio.html', 'solio/index.html', 'play/index.html', 'play/play.mjs'].map(f => fs.readFileSync(path.join(SRC, f), 'utf8')).join('');
const chars = new Set([...ascii(), ...EXTRA]);
for (const ch of pageText) if (ch.codePointAt(0) > 0x7e && !/[\u0400-\u04ff]/.test(ch)) chars.add(ch);
const sans = path.join(ASSETS, 'reserve-sans.woff2');
subset(path.join(FONTS, 'SUIT/SUIT-Variable.woff2'), [...chars].join(''), sans);
const miss = run('python', ['-c', 'import sys\nfrom fontTools.ttLib import TTFont\ncm=TTFont(sys.argv[1]).getBestCmap()\nt="".join(open(f,encoding="utf-8").read() for f in sys.argv[2:])\nprint("".join(sorted({c for c in t if "\\uac00"<=c<="\\ud7a3" and ord(c) not in cm})))', sans, ...['copy.js', 'play/index.html', 'play/play.mjs'].map(f => path.join(SRC, f))]).stdout.trim();
if (miss) throw new Error(`SUIT 서브셋에 한글이 빠졌어요: ${miss}`);
subset(path.join(FONTS, 'InterTight/InterTight-Medium.ttf'), ascii() + EXTRA + CYRILLIC, path.join(ASSETS, 'reserve-inter-500.woff2'));
subset(path.join(FONTS, 'InterTight/InterTight-Bold.ttf'), ascii() + EXTRA + CYRILLIC, path.join(ASSETS, 'reserve-inter-700.woff2'));

// 3) 지문: 글꼴은 reserve.css와 index.html의 미리 받기에, css · js는 index.html에 ?v=<내용 지문 12자>로 단다.
{
  const css = path.join(OUT, 'reserve.css');
  const html = path.join(OUT, 'index.html');
  let c = fs.readFileSync(css, 'utf8');
  let s = fs.readFileSync(html, 'utf8');
  for (const f of fs.readdirSync(ASSETS).filter(n => n.endsWith('.woff2'))) {
    const v = sha(path.join(ASSETS, f)).slice(0, 12);
    if (!c.includes(`url(assets/${f})`)) throw new Error(`reserve.css에서 ${f} 참조를 찾지 못했어요`);
    c = c.split(`url(assets/${f})`).join(`url(assets/${f}?v=${v})`);
    s = s.split(`"/reserve/assets/${f}"`).join(`"/reserve/assets/${f}?v=${v}"`);
  }
  fs.writeFileSync(css, c, 'utf8');
  for (const f of ['reserve.css', 'copy.js', 'app.js']) {
    const before = s;
    s = s.replace(new RegExp(`(["'])${f.replace('.', '\\.')}\\1`), `$1${f}?v=${sha(path.join(OUT, f)).slice(0, 12)}$1`);
    if (s === before) throw new Error(`index.html에서 ${f} 참조를 찾지 못했어요`);
  }
  // 그림 · 영상도 내용 지문을 단다(미리 받기 · 첫 장면 · 영상이 같은 주소를 쓰게 모든 자리에).
  for (const f of MEDIA) s = s.split(`"img/${f}"`).join(`"img/${f}?v=${sha(path.join(OUT, 'img', f)).slice(0, 12)}"`);
  fs.writeFileSync(html, s, 'utf8');
  // 솔리오 쪽: 같은 글꼴 미리 받기 지문과 ../css · js 지문.
  const solioHtml = path.join(OUT, 'solio/index.html');
  let so = fs.readFileSync(solioHtml, 'utf8');
  for (const f of fs.readdirSync(ASSETS).filter(n => n.endsWith('.woff2'))) so = so.split(`"/reserve/assets/${f}"`).join(`"/reserve/assets/${f}?v=${sha(path.join(ASSETS, f)).slice(0, 12)}"`);
  for (const f of ['reserve.css', 'copy.js', 'app.js']) {
    const before = so;
    so = so.replace(`"../${f}"`, `"../${f}?v=${sha(path.join(OUT, f)).slice(0, 12)}"`);
    if (so === before) throw new Error(`solio/index.html에서 ${f} 참조를 찾지 못했어요`);
  }
  const heroV = sha(path.join(OUT, 'img/solio-hero.webp')).slice(0, 12);
  if (!so.includes('"../img/solio-hero.webp"')) throw new Error('solio/index.html에서 첫 화면 그림 참조를 찾지 못했어요');
  so = so.split('"../img/solio-hero.webp"').join(`"../img/solio-hero.webp?v=${heroV}"`);
  fs.writeFileSync(solioHtml, so, 'utf8');
  // 체험 쪽도 같은 글꼴 지문과 자기 css · js 지문을 단다.
  const playCss = path.join(OUT, 'play/play.css'), playHtml = path.join(OUT, 'play/index.html');
  let pc = fs.readFileSync(playCss, 'utf8'), ph = fs.readFileSync(playHtml, 'utf8');
  for (const f of fs.readdirSync(ASSETS).filter(n => n.endsWith('.woff2'))) {
    if (!pc.includes(`url(../assets/${f})`)) throw new Error(`play.css에서 ${f} 참조를 찾지 못했어요`);
    pc = pc.split(`url(../assets/${f})`).join(`url(../assets/${f}?v=${sha(path.join(ASSETS, f)).slice(0, 12)})`);
  }
  fs.writeFileSync(playCss, pc, 'utf8');
  for (const f of ['play.css', 'play.mjs']) {
    const before = ph;
    ph = ph.replace(`"${f}"`, `"${f}?v=${sha(path.join(OUT, 'play', f)).slice(0, 12)}"`);
    if (ph === before) throw new Error(`play/index.html에서 ${f} 참조를 찾지 못했어요`);
  }
  fs.writeFileSync(playHtml, ph, 'utf8');
}

// 4) 철수한 TOPIK 4급 반 주소 → 사전예약으로 넘기는 쪽.
fs.mkdirSync(path.join(DIST, 'lab/topik4'), { recursive: true });
fs.writeFileSync(path.join(DIST, 'lab/topik4/index.html'), fs.readFileSync(path.join(SRC, 'lab-topik4.html'), 'utf8').replace(/\r\n/g, '\n'), 'utf8');

// 5) 링크 미리보기 og.jpg(1200×630). 첫 화면 두 칸의 그림을 og.html 옆에 두고 찍는다.
if (CHROME) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-rsv-og-'));
  try {
    for (const f of MEDIA.filter(n => n.endsWith('.webp'))) fs.copyFileSync(path.join(OUT, 'img', f), path.join(tmp, f));
    fs.copyFileSync(path.join(REPO, 'docs/디자인/브랜드로고_정본_20261209/svg/synk-master-white.svg'), path.join(tmp, 'synk-master-white.svg'));
    fs.mkdirSync(path.join(tmp, 'reserve/assets'), { recursive: true });
    fs.copyFileSync(sans, path.join(tmp, 'reserve/assets/reserve-sans.woff2'));
    fs.writeFileSync(path.join(tmp, 'og.html'), withNames(fs.readFileSync(path.join(SRC, 'og.html'), 'utf8'), 'og.html'), 'utf8');
    const png = path.join(tmp, 'og.png');
    run(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${path.join(tmp, 'profile')}`, '--hide-scrollbars', '--virtual-time-budget=4000', '--window-size=1200,630', `--screenshot=${png}`, pathToFileURL(path.join(tmp, 'og.html')).href]);
    run('python', ['-I', '-c', 'import sys\nfrom PIL import Image\nim=Image.open(sys.argv[1]).convert("RGB")\nassert im.size==(1200,630),im.size\nim.save(sys.argv[2],"JPEG",quality=86,optimize=True,progressive=True)', png, path.join(OUT, 'og.jpg')]);
    // 솔리오 쪽 링크 미리보기(11-30): og-solio.html이 첫 화면 그림을 옆에 두고 찍힌다.
    fs.copyFileSync(path.join(SRC, 'img', 'solio-hero.webp'), path.join(tmp, 'solio-hero.webp'));
    fs.copyFileSync(path.join(SRC, 'og-solio.html'), path.join(tmp, 'og-solio.html'));
    const png2 = path.join(tmp, 'og-solio.png');
    run(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${path.join(tmp, 'profile2')}`, '--hide-scrollbars', '--virtual-time-budget=4000', '--window-size=1200,630', `--screenshot=${png2}`, pathToFileURL(path.join(tmp, 'og-solio.html')).href]);
    run('python', ['-I', '-c', 'import sys\nfrom PIL import Image\nim=Image.open(sys.argv[1]).convert("RGB")\nassert im.size==(1200,630),im.size\nim.save(sys.argv[2],"JPEG",quality=86,optimize=True,progressive=True)', png2, path.join(OUT, 'solio', 'og.jpg')]);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
} else throw new Error('Chrome을 찾지 못해 og.jpg를 굽지 못했어요');

// 6) 지문 — 공개 뒤 라이브 바이트와 대조할 때 쓴다.
const files = [];
const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else files.push(p); } };
walk(DIST);
const manifest = Object.fromEntries(files.sort().map(f => [path.relative(DIST, f).replace(/\\/g, '/'), { bytes: fs.statSync(f).size, sha256: sha(f) }]));
fs.writeFileSync(path.join(DIST, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(`synk-reserve: ${files.length}개 파일, 한글 ${[...chars].filter(c => /[\uac00-\ud7a3]/.test(c)).length}자, 합계 ${files.reduce((n, f) => n + fs.statSync(f).size, 0).toLocaleString()} 바이트`);
