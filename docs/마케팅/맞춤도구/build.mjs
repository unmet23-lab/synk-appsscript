#!/usr/bin/env node
// SYNK 맞춤 도구 빌드 — 원고(core/, <도구>/)를 synk.im에 올릴 폴더(dist/)로 조립한다.
// 사용: node docs/마케팅/맞춤도구/build.mjs [도구이름...]   (기본: 모든 도구)
// 하는 일: 공통 파일·Atlas 엔진 복사(app.css = 화면 양식, 아래 THEMES) → 쓰인 글자만 남긴 SUIT 폰트
//          → 설명서 PDF·링크 미리보기 이미지(Chrome) → 지문 기록.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const FONT = path.join(REPO, 'docs/브랜드_폰트/SUIT/SUIT-Variable.woff2');
const ATLAS = path.join(REPO, 'atlas/engine.js');
// 화면 양식. 새 도구의 기본은 싱ㅋ 시그널(core/signal.css, 플랫폼과 같은 문법) — 유호님 10-13 「우리 플렛폼 만든것처럼 … 앞으로 프로그램 만들때 이 규칙」.
// 'scrapbook'은 펠트 스크랩북(2026-09-29 확정, scrapbook.css + core/wizard.css)으로 만든 옛 도구를 다시 그리기 전까지만 쓴다.
const KIT_CSS = path.join(REPO, 'docs/디자인/펠트스크랩북/scrapbook.css');
const THEMES = {
  signal: () => fs.readFileSync(path.join(HERE, 'core/signal.css'), 'utf8'),
  scrapbook: () => `${fs.readFileSync(KIT_CSS, 'utf8')}\n${fs.readFileSync(path.join(HERE, 'core/wizard.css'), 'utf8')}`,
};
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(p => fs.existsSync(p));

// 도구 = 원고 폴더 이름 → 올릴 경로. theme은 화면 양식(없으면 signal). assets는 공통 assets/에서 그 도구가 쓰는 것만,
// keep은 <도구>/keep/의 파일을 바이트 그대로 싣는다(이미 공개된 PDF·ZIP처럼 다른 작업이 만든 자료).
const STICKERS = ['sticker-check.webp', 'sticker-envelope.webp', 'sticker-person.webp', 'sticker-search.webp', 'sticker-time.webp', 'sticker-book.webp', 'sticker-adapt.webp'];
const SHARED_ASSETS = ['brand-shift.webp', 'thread-shift.webp', 'felt-paper.webp', 'favicon-32.png', ...STICKERS];
const BRAND_SVGS = ['favicon.svg', 'synk-master-white.svg', 'synk-master-dark.svg'];
const TOOLS = {
  // synkbrief 기초 「AI 하려고 컴퓨터 사기 전에」(09-29 첫 도구). 10-18 스크랩북 → 시그널(유호님 「프론트가 엉망인데 업그레이드 제대로 한 버전으로」).
  // 포스터 그림은 화면마다 내용을 설명하는 펠트 물건 14개(GPT 이미지 2.5로 흰 판 두 장에 구워 오림, 판·지시문 .tmp/computer-signal-20261018/).
  computer: { out: 'brief/computer', files: ['content.js', 'rules.js', 'view.js', 'index.html'], assets: [...BRAND_SVGS, 'favicon-32.png', 'brand-shift.webp', 'computer-art-intro.webp', 'computer-art-owned.webp', 'computer-art-uses.webp', 'computer-art-video.webp', 'computer-art-photo.webp', 'computer-art-code.webp', 'computer-art-localai.webp', 'computer-art-multitask.webp', 'computer-art-current.webp', 'computer-art-place.webp', 'computer-art-os.webp', 'computer-art-budget.webp', 'computer-art-result.webp', 'computer-art-desk.webp'] },
  // synkbrief 활용 「회의 메모를 회의록으로」(09-29). 10-18 스크랩북 → 시그널, 포스터 펠트 물건 12개(GPT 이미지 2.5, 청금석 판에 구워 오림). keep의 11쪽 PDF·연습 ZIP은 영상 속 자료라 바이트 그대로.
  meeting: { out: 'brief/meeting', files: ['content.js', 'rules.js', 'view.js', 'index.html'], assets: [...BRAND_SVGS, 'favicon-32.png', 'brand-shift.webp', 'meeting-art-intro.webp', 'meeting-art-meet.webp', 'meeting-art-record.webp', 'meeting-art-audio.webp', 'meeting-art-length.webp', 'meeting-art-ai.webp', 'meeting-art-freq.webp', 'meeting-art-share.webp', 'meeting-art-channel.webp', 'meeting-art-sensitive.webp', 'meeting-art-result.webp', 'meeting-art-save.webp'], keep: ['meeting-guide.pdf', 'meeting-kit.zip'] },
  // synkbrief 뉴스 「카타나 써 봤습니다」(10-13). 시그널로 그린 첫 도구(10-13). 포스터 그림은 화면마다 내용을 설명하는 펠트 물건(GPT 이미지 2.5로 한 판에 구워 오림 — 클래퍼보드·주인공 후보·필름·사진 묶음·휴대폰과 모니터·코인 탑·자물쇠·체크 메모), 실제 요청 카드는 카타나 결과 장면.
  katana: { out: 'brief/katana', files: ['content.js', 'rules.js', 'view.js', 'index.html'], assets: [...BRAND_SVGS, 'favicon-32.png', 'brand-shift.webp', 'katana-art-intro.webp', 'katana-art-hero.webp', 'katana-art-style.webp', 'katana-art-input.webp', 'katana-art-where.webp', 'katana-art-quality.webp', 'katana-art-keep.webp', 'katana-art-result.webp', 'katana-ex-ad.webp', 'katana-ex-aura.webp'] },
  // synkbrief 뉴스 「GPTs·젬, 올해 둘 다 사라집니다」(10-17). 카타나와 같은 시그널 틀. 포스터 그림은 화면마다 내용을 설명하는 펠트 물건
  // (GPT 이미지 2.5로 한 판에 구워 오림 — 달력·보석과 말풍선 상자·열쇠·집과 회사와 학교·열린 상자·보석과 필름·체크 클립보드).
  skills: { out: 'brief/skills', files: ['content.js', 'rules.js', 'view.js', 'index.html'], assets: [...BRAND_SVGS, 'favicon-32.png', 'brand-shift.webp', 'skills-art-intro.webp', 'skills-art-where.webp', 'skills-art-who.webp', 'skills-art-account.webp', 'skills-art-gpthas.webp', 'skills-art-gemhas.webp', 'skills-art-result.webp', 'skills-shot-migrate.webp', 'skills-shot-confirm.webp', 'skills-shot-confirm-action.webp', 'skills-shot-at.webp', 'skills-shot-private.webp', 'skills-shot-gems.webp', 'gemini-guide-5-slash.webp'] },
  // yuhobuilds 「노트북 이사, AI한테 통째로 맡겨 봤어요」(10-17)의 「내 PC 이사 목록」. 시그널 + 카타나 2판 요소. 그림은 화면마다 내용을 설명하는 펠트 물건
  // (GPT 이미지 2.5로 청금석 바탕 판 세 장에 구워 오림 — 이삿짐 상자·이정표·하는 일 쟁반·꼬리표 단 옛 노트북·방법별 결과 넷·넘친 보관함·열쇠 고리).
  move: { out: 'builds/move', files: ['content.js', 'rules.js', 'view.js', 'index.html'], assets: [...BRAND_SVGS, 'favicon-32.png', 'brand-shift.webp', 'move-art-intro.webp', 'move-art-how.webp', 'move-art-uses.webp', 'move-art-old.webp', 'move-art-ssd.webp', 'move-art-cloud.webp', 'move-art-direct.webp', 'move-art-scale.webp', 'move-art-onedrive.webp', 'move-art-keys.webp'] },
  // yuhobuilds 허브(synk.im/builds/)의 첫 도구. outside = 도구 폴더 밖에 둘 파일(허브 첫 화면).
  // 10-18 스크랩북(theme.css 검정·버터) → 시그널, 포스터 펠트 물건 7개(GPT 이미지 2.5, 청금석 판에 구워 오림). gpt-·gemini-guide = 넣어 두기 단계의 실제 앱 화면.
  // builds-index.html = synk.im/builds/ 허브. 10-17부터 도구 목록(이사 목록·매뉴얼)이고, 글자는 manual의 줄인 SUIT에 함께 실린다(아래 subsetFont가 outside 원고도 읽는다).
  // hero-manual은 허브 첫 화면이 manual/assets/에서 읽으므로 그대로 싣는다.
  manual: { out: 'builds/manual', files: ['content.js', 'rules.js', 'view.js', 'index.html'], assets: [...BRAND_SVGS, 'favicon-32.png', 'brand-shift.webp', 'hero-manual.webp', 'manual-art-intro.webp', 'manual-art-task.webp', 'manual-art-finish.webp', 'manual-art-checks.webp', 'manual-art-stops.webp', 'manual-art-ai.webp', 'manual-art-result.webp', 'gpt-guide-1-sidebar.webp', 'gpt-guide-2-create.webp', 'gpt-guide-3-menu.webp', 'gpt-guide-4-instructions.webp', 'gemini-guide-1-settings.webp', 'gemini-guide-2-menu.webp', 'gemini-guide-3-skills.webp', 'gemini-guide-4-form.webp', 'gemini-guide-5-slash.webp'], outside: { 'builds-index.html': 'builds/index.html' } },
};

// 질문 흐름이 없는 한 쪽 페이지. 원고 <이름>/프롬프트.json을 <이름>/page.js가 검사하고 그린다(wizard·Atlas를 싣지 않는다).
// prompts = synk.im/prompts(10-22 유호님 「우리 프롬프트들 모아놓자」) — yuhobuilds 편마다 「가져갈 프롬프트」 한 항목. 영상·글 주소는 각 편 게시결과.json에서 읽는다.
const PAGES = {
  prompts: { out: 'prompts', assets: [...BRAND_SVGS, 'favicon-32.png', 'logo-synk.webp'] },
};

// 질문 흐름도 Atlas도 없는 한 쪽 도구. 원고 폴더의 files를 그대로 싣고, 화면 양식은 시그널 app.css 하나, keep은 <도구>/의 파일을 바이트 그대로.
// voice = synk.im/builds/voice-check(10-30, yuhobuilds Y22 「AI 목소리가 지지직 깨질 때」) — 파일을 넣으면 브라우저 안에서 깨짐 %·최고 음높이를 잰다.
// 그림은 펠트 마이크(GPT 이미지 2.5로 청금석 판에 구워 오림, 판·지시문 .tmp/voice-check-felt-20261030/). samples = 영상 속 그 한 줄의 목소리 A · B.
const STATIC = {
  voice: { out: 'builds/voice-check', files: ['index.html', 'crackle.js', 'view.js'], assets: [...BRAND_SVGS, 'favicon-32.png', 'brand-shift.webp', 'voice-art-intro.webp'], keep: ['samples/voice-a.wav', 'samples/voice-b.wav'] },
  // homepage = synk.im/builds/homepage(11-01, yuhobuilds Y29 「AI 홈페이지가 다 똑같은 이유」 나눔 자료) — render(page.js)가 내용.json 하나로 쪽(index.html)과 PDF 원고를 그린다.
  // keepDirs = 폴더째 싣는 그림(실험 화면 28장 · 작은 그림과 큰 그림). 펠트 우체통은 GPT 이미지 2.5로 청금석 판에 구워 오림(판·지시문 .tmp/homepage-felt-20261101/).
  homepage: { out: 'builds/homepage', render: 'page.js', files: ['request.js', 'view.js'], assets: [...BRAND_SVGS, 'favicon-32.png', 'brand-shift.webp', 'homepage-art-intro.webp'], keepDirs: ['shots'] },
  // profile-photo = synk.im/brief/profile-photo(11-22, synkbrief 「셀카 한 장으로 프로필 사진」 나눔 자료) — page.js가 편의 자료 원고(.md)를 글 그대로 읽어 한 쪽을 그린다.
  // 인스타 앱 안 브라우저에서 가볍게 열리도록 화면 양식은 쪽 안에 두고 app.css(시그널 68KB)를 싣지 않는다(theme 'none'). PDF 없음. shots = 실험 사진 일곱 장(webp, 메타데이터 없음), brand-shift-sm = 머리 로고를 표시 크기의 3배(264×72)로 줄인 사본(원본 142KB → 10KB).
  'profile-photo': { out: 'brief/profile-photo', render: 'page.js', files: [], assets: [...BRAND_SVGS, 'favicon-32.png'], keep: ['brand-shift-sm.webp'], keepDirs: ['shots'], theme: 'none' },
  // privacy-check = synk.im/brief/privacy-check(11-23, synkbrief 「인터넷에 드러난 내 정보를 ChatGPT로 찾고 지우기」 나눔 자료) — profile-photo와 같은 짜임. shots = 실험 화면 세 장(가린 판, webp).
  'privacy-check': { out: 'brief/privacy-check', render: 'page.js', files: [], assets: [...BRAND_SVGS, 'favicon-32.png'], keep: ['brand-shift-sm.webp'], keepDirs: ['shots'], theme: 'none' },
};

async function buildStatic(name) {
  const tool = STATIC[name];
  const src = path.join(HERE, name);
  const out = path.join(HERE, 'dist', tool.out);
  const require = createRequire(import.meta.url);
  const page = tool.render ? require(path.join(src, tool.render)) : null;
  const data = page ? page.read() : null;
  if (page) {
    const problems = [...page.check(data), ...page.missingShots(data).map(f => `그림이 없어요: ${f}`)];
    if (problems.length) throw new Error(`${name}: 내용 검사에서 ${problems.length}곳이 걸렸어요.\n- ${problems.join('\n- ')}`);
  }
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, 'assets'), { recursive: true });
  for (const f of tool.files) fs.copyFileSync(path.join(src, f), path.join(out, f));
  const rendered = page ? { index: path.join(out, 'index.html'), ...(page.renderGuide ? { guide: path.join(out, 'guide.html') } : {}) } : null;
  if (page) { fs.writeFileSync(rendered.index, page.renderPage(data)); if (rendered.guide) fs.writeFileSync(rendered.guide, page.renderGuide(data)); }
  if (tool.theme !== 'none') fs.writeFileSync(path.join(out, 'app.css'), THEMES.signal());
  for (const f of tool.assets) fs.copyFileSync(path.join(HERE, 'assets', f), path.join(out, 'assets', f));
  for (const f of tool.keep || []) { fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); fs.copyFileSync(path.join(src, f), path.join(out, f)); }
  for (const d of tool.keepDirs || []) fs.cpSync(path.join(src, d), path.join(out, d), { recursive: true });
  const og = path.join(src, 'og.html');
  const font = subsetFont([...tool.files.map(f => path.join(src, f)), ...(rendered ? Object.values(rendered) : []), ...(fs.existsSync(og) ? [og] : [])], path.join(out, 'assets/SUIT-subset.woff2'));
  console.log(`${name}: 글자 ${font.chars}개로 폰트를 줄임${font.missing ? ` (폰트에 없어 시스템 글꼴로 보일 기호: ${font.missing})` : ''}`);
  subsetLatin(path.join(out, 'assets'));
  if (rendered && rendered.guide) {
    const printed = printOnePage(rendered.guide, path.join(out, 'guide.pdf'), page.WIDTH);
    fs.rmSync(rendered.guide);
    if (printed) console.log(`${name}: PDF 한 장 생성`);
  }
  if (fs.existsSync(og) && chrome(['--window-size=1200,630', `--screenshot=${path.join(out, 'og.png')}`, pathToFileURL(og).href])) console.log(`${name}: 링크 미리보기 이미지 생성`);
  console.log(`${name}: ${writeManifest(name, out)}개 파일 → dist/${tool.out}/`);
}

const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' }, ...opts });
  if (r.status !== 0) throw new Error(`${path.basename(cmd)} 실패(${r.status}): ${(r.stderr || r.stdout || '').slice(0, 800)}`);
  return r;
};

function subsetFont(textFiles, outFile) {
  const chars = new Set();
  for (let c = 0x20; c <= 0x7e; c += 1) chars.add(String.fromCharCode(c));
  for (const ch of '‘’“”·…→←–—×✓✔△✕₩%「」') chars.add(ch);
  for (const f of textFiles) for (const ch of fs.readFileSync(f, 'utf8')) if (ch.codePointAt(0) >= 0x20) chars.add(ch);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-font-'));
  const list = path.join(tmp, 'chars.txt');
  fs.writeFileSync(list, [...chars].join(''), 'utf8');
  run('python', ['-m', 'fontTools.subset', FONT, `--text-file=${list}`, `--output-file=${outFile}`, '--flavor=woff2', '--layout-features=*', '--no-hinting']);
  // 폰트에 원래 없는 글자(기호 몇 개)는 시스템 글꼴로 대체된다. 한글이 빠지면 빌드를 멈춘다.
  const check = run('python', ['-c', `import sys\nfrom fontTools.ttLib import TTFont\ncmap=TTFont(sys.argv[1]).getBestCmap()\ntext=open(sys.argv[2],encoding='utf-8').read()\nmiss=sorted({c for c in text if ord(c) not in cmap and not c.isspace()})\nprint(''.join(miss))`, outFile, list]);
  const missing = check.stdout.trim();
  const hangul = [...missing].filter(ch => /[\uac00-\ud7a3]/.test(ch));
  if (hangul.length) throw new Error(`서브셋 폰트에 한글이 빠졌어요: ${hangul.join('')}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  return { chars: chars.size, missing };
}

// 브랜드 서체 규칙(DESIGN §3): 한글은 SUIT, 라틴은 Inter Tight, 숫자·코드는 DM Mono. 라틴 글자만 남긴 작은 파일을 만든다.
const BRAND_FONT_DIR = path.join(REPO, 'docs/브랜드_폰트');
const LATIN_FONTS = [
  ['InterTight/InterTight-Regular.ttf', 'InterTight-400.woff2'],
  ['InterTight/InterTight-Medium.ttf', 'InterTight-500.woff2'],
  ['InterTight/InterTight-Bold.ttf', 'InterTight-700.woff2'],
  ['DM_Mono/DMMono-Regular.ttf', 'DMMono-400.woff2'],
  ['DM_Mono/DMMono-Medium.ttf', 'DMMono-500.woff2'],
];
function subsetLatin(outDir) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-latin-'));
  const list = path.join(tmp, 'latin.txt');
  let text = '';
  for (let c = 0x20; c <= 0x7e; c += 1) text += String.fromCharCode(c);
  text += '‘’“”·…→←↗×✓%₩°•–—';
  fs.writeFileSync(list, text, 'utf8');
  for (const [src, out] of LATIN_FONTS) run('python', ['-m', 'fontTools.subset', path.join(BRAND_FONT_DIR, src), `--text-file=${list}`, `--output-file=${path.join(outDir, out)}`, '--flavor=woff2', '--layout-features=*', '--no-hinting']);
  fs.rmSync(tmp, { recursive: true, force: true });
}

function chrome(args) {
  if (!CHROME) { console.warn('  Chrome을 찾지 못해 PDF·이미지는 건너뜀'); return false; }
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-chrome-'));
  try { return run(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${profile}`, '--hide-scrollbars', '--virtual-time-budget=4000', ...args]); }
  finally { fs.rmSync(profile, { recursive: true, force: true }); }
}

// 쪽 나눔 없는 긴 한 장 PDF. 원고가 재 둔 높이(data-height)를 읽어 __HEIGHT__ 자리에 넣고 인쇄한다.
function printOnePage(html, pdf, width) {
  const url = pathToFileURL(html).href;
  const dom = chrome([`--window-size=${width},1000`, '--dump-dom', url]);
  if (!dom) return false; // Chrome이 없으면 다른 PDF처럼 건너뛴다(경고는 chrome()이 낸다)
  const height = Number((/data-height="(\d+)"/.exec(dom.stdout) || [])[1]);
  if (!height) throw new Error('PDF 원고의 높이를 재지 못했어요.');
  fs.writeFileSync(html, fs.readFileSync(html, 'utf8').replace('__HEIGHT__', String(height + 2)));
  return chrome(['--no-pdf-header-footer', `--print-to-pdf=${pdf}`, url]);
}

function writeManifest(name, out, extra = {}) {
  const manifest = {};
  const walk = dir => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p); else manifest[path.relative(out, p).replace(/\\/g, '/')] = { bytes: fs.statSync(p).size, sha256: sha(p) }; } };
  walk(out);
  fs.writeFileSync(path.join(HERE, 'dist', `${name}.manifest.json`), JSON.stringify({ tool: name, path: `/${path.relative(path.join(HERE, 'dist'), out).replace(/\\/g, '/')}/`, builtAt: new Date().toISOString(), ...extra, files: manifest }, null, 1) + '\n');
  return Object.keys(manifest).length;
}

// 예약 시각이 지난 판의 주소는 실제로 열리는지 본다(예약이 풀리거나 놓칠 수 있다). 블로그 글은 공개면 200(비공개 403),
// 유튜브는 oEmbed가 공개 영상에만 200을 준다.
async function opens(href) {
  const url = /youtube\.com|youtu\.be/.test(href) ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(href)}` : href;
  try { return (await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'Mozilla/5.0 (SYNK build)' } })).status === 200; } catch { return false; }
}

async function buildPage(name) {
  const page = PAGES[name];
  const src = path.join(HERE, name);
  const out = path.join(HERE, 'dist', page.out);
  const require = createRequire(import.meta.url);
  const { checkPrompts, linksOf, withEpisodes, renderPage } = require(path.join(src, 'page.js'));
  const raw = JSON.parse(fs.readFileSync(path.join(src, '프롬프트.json'), 'utf8'));
  const problems = checkPrompts(raw, { repo: REPO });
  if (problems.length) throw new Error(`${name}: 항목 검사에서 ${problems.length}곳이 걸렸어요.\n- ${problems.join('\n- ')}`);
  // 한 번 공개한 id는 영상 설명·댓글이 가리키므로 빠지면 멈춘다(공개본을 못 읽으면 경고만). 자료 PDF 주소(pdf/<id>.pdf)도 DM이 가리키니 같이 본다.
  let livePdf = [];
  try {
    const r = await fetch(`https://synk.im/${page.out}/`, { signal: AbortSignal.timeout(15000) });
    if (r.status === 200) {
      const html = await r.text();
      const live = [...html.matchAll(/<article class="item" id="([a-z0-9-]+)"/g)].map(m => m[1]);
      const gone = live.filter(id => !raw.항목.some(it => it.id === id));
      if (gone.length) throw new Error(`${name}: 공개본에 있던 항목 ${gone.join(', ')}이 프롬프트.json에서 빠졌어요 — 영상 설명이 가리키는 주소라 id를 지우거나 바꾸지 않아요.`);
      livePdf = [...html.matchAll(/href="pdf\/([a-z0-9-]+)\.pdf"/g)].map(m => m[1]);
    }
  } catch (error) { if (/빠졌어요/.test(error.message)) throw error; console.warn(`  공개본 id 대조를 건너뜀(${error.message})`); }
  const data = withEpisodes(raw, REPO);
  const pdfGone = livePdf.filter(id => !data.항목.some(it => it.id === id && it.자료PDF));
  if (pdfGone.length) throw new Error(`${name}: 공개본에 있던 자료 PDF(pdf/${pdfGone.join('.pdf, pdf/')}.pdf)를 이 빌드가 싣지 못해요 — 편 게시/의 자료_*.pdf가 있는 사본에서 빌드해요(DM이 가리키는 주소).`);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, 'assets'), { recursive: true });
  const links = {};
  for (const it of data.항목) {
    links[it.id] = [];
    if (it.영상없음) continue; // 보류 편 — 거둔 예약 주소를 열어 보지 않는다(그려도 쓰지 않는다)
    for (const l of linksOf(REPO, it.편)) if (!l.check || await opens(l.href)) links[it.id].push({ href: l.href, label: l.label });
  }
  fs.writeFileSync(path.join(out, 'index.html'), renderPage(data, { links }));
  // 편의 자료 PDF(완전 초보 개편 11-27)는 바이트 그대로 pdf/<id>.pdf로 — 항목의 「PDF로 받기」가 가리킨다.
  for (const it of data.항목) if (it.자료PDF) { fs.mkdirSync(path.join(out, 'pdf'), { recursive: true }); fs.copyFileSync(it.자료PDF, path.join(out, 'pdf', `${it.id}.pdf`)); }
  for (const f of page.assets) fs.copyFileSync(path.join(HERE, 'assets', f), path.join(out, 'assets', f));
  const og = path.join(src, 'og.html');
  const font = subsetFont([path.join(out, 'index.html'), og], path.join(out, 'assets/SUIT-subset.woff2'));
  console.log(`${name}: 글자 ${font.chars}개로 폰트를 줄임${font.missing ? ` (폰트에 없어 시스템 글꼴로 보일 기호: ${font.missing})` : ''}`);
  subsetLatin(path.join(out, 'assets'));
  if (fs.existsSync(og) && chrome(['--window-size=1200,630', `--screenshot=${path.join(out, 'og.png')}`, pathToFileURL(og).href])) console.log(`${name}: 링크 미리보기 이미지 생성`);
  const linked = Object.values(links).filter(l => l.length).length;
  console.log(`${name}: 항목 ${data.항목.length}개(영상 주소가 붙은 것 ${linked}개) · ${writeManifest(name, out, { items: data.항목.map(it => it.id) })}개 파일 → dist/${page.out}/`);
}

const pick = process.argv.slice(2).filter(a => !a.startsWith('-'));
const names = pick.length ? pick : [...Object.keys(TOOLS), ...Object.keys(PAGES), ...Object.keys(STATIC)];
for (const name of names) {
  if (PAGES[name]) { await buildPage(name); continue; }
  if (STATIC[name]) { await buildStatic(name); continue; }
  const tool = TOOLS[name];
  if (!tool) throw new Error(`모르는 도구: ${name}`);
  const src = path.join(HERE, name);
  const out = path.join(HERE, 'dist', tool.out);
  // 제작 절차(제작절차.md): 탐색노트·추천기준이 있고, 질문·팁 은행이 검사를 통과해야 빌드한다.
  const require = createRequire(import.meta.url);
  const { checkContent } = require('./core/content-check.js');
  for (const doc of ['탐색노트.md', '추천기준.md']) if (!fs.existsSync(path.join(src, doc))) throw new Error(`${name}: ${doc}가 없어요. 제작절차.md의 사전 탐색부터 하세요.`);
  const problems = checkContent(require(path.join(src, 'content.js')));
  if (problems.length) throw new Error(`${name}: 제작 절차 검사에서 ${problems.length}곳이 빠졌어요.\n- ${problems.join('\n- ')}`);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, 'assets'), { recursive: true });
  for (const f of tool.files) fs.copyFileSync(path.join(src, f), path.join(out, f));
  fs.copyFileSync(path.join(HERE, 'core/wizard.js'), path.join(out, 'wizard.js'));
  // SYNK 계정에서 고른 설정 불러오기(누를 때만, 등록한 synk.im 주소에서만).
  fs.copyFileSync(path.join(HERE, 'core/account.js'), path.join(out, 'account.js'));
  // 화면 스타일: 시그널은 core/signal.css 하나, 스크랩북은 공통 양식 + 도구 틀(양식이 앞에 와야 도구 틀이 필요한 곳만 덮는다).
  const theme = THEMES[tool.theme || 'signal'];
  if (!theme) throw new Error(`${name}: 모르는 화면 양식 ${tool.theme}`);
  fs.writeFileSync(path.join(out, 'app.css'), theme());
  fs.copyFileSync(ATLAS, path.join(out, 'atlas-engine.js'));
  for (const f of tool.assets || fs.readdirSync(path.join(HERE, 'assets'))) fs.copyFileSync(path.join(HERE, 'assets', f), path.join(out, 'assets', f));
  for (const f of tool.keep || []) fs.copyFileSync(path.join(src, 'keep', f), path.join(out, f));
  for (const [from, to] of Object.entries(tool.outside || {})) { const dest = path.join(HERE, 'dist', to); fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.copyFileSync(path.join(src, from), dest); }
  // 도구 폴더 밖에 둘 페이지(outside, 예: builds 허브)도 이 도구의 줄인 폰트를 쓰므로 그 글자를 함께 싣는다.
  const font = subsetFont([...tool.files.map(f => path.join(src, f)), ...Object.keys(tool.outside || {}).map(f => path.join(src, f)), path.join(HERE, 'core/wizard.js'), path.join(HERE, 'core/account.js')], path.join(out, 'assets/SUIT-subset.woff2'));
  console.log(`${name}: 글자 ${font.chars}개로 폰트를 줄임${font.missing ? ` (폰트에 없어 시스템 글꼴로 보일 기호: ${font.missing})` : ''}`);
  subsetLatin(path.join(out, 'assets'));

  const guide = path.join(src, 'guide/guide.html');
  if (fs.existsSync(guide) && chrome(['--no-pdf-header-footer', `--print-to-pdf=${path.join(out, 'guide.pdf')}`, pathToFileURL(guide).href])) console.log(`${name}: 설명서 PDF 생성`);
  const og = path.join(src, 'guide/og.html');
  if (fs.existsSync(og) && chrome(['--window-size=1200,630', `--screenshot=${path.join(out, 'og.png')}`, pathToFileURL(og).href])) console.log(`${name}: 링크 미리보기 이미지 생성`);

  const manifest = {};
  const walk = dir => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p); else manifest[path.relative(out, p).replace(/\\/g, '/')] = { bytes: fs.statSync(p).size, sha256: sha(p) }; } };
  walk(out);
  const outside = Object.fromEntries(Object.values(tool.outside || {}).map(to => { const p = path.join(HERE, 'dist', to); return [to, { bytes: fs.statSync(p).size, sha256: sha(p) }]; }));
  fs.writeFileSync(path.join(HERE, 'dist', `${name}.manifest.json`), JSON.stringify({ tool: name, path: `/${tool.out}/`, builtAt: new Date().toISOString(), atlasEngineSha256: sha(ATLAS), files: manifest, ...(Object.keys(outside).length ? { outside } : {}) }, null, 1) + '\n');
  console.log(`${name}: ${Object.keys(manifest).length}개 파일 → dist/${tool.out}/`);
}
