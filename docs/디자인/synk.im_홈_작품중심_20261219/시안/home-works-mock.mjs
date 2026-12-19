// 홈 작품 중심 시안 미리보기. node home-works-mock.mjs → http://127.0.0.1:5391/
// 지금 홈 원본(experiences/synk-home-v2/public/index.html)을 읽어 구역만 바꿔 끼운다. 원본은 고치지 않는다.
//   /        시안
//   /now/    지금 홈(견줌용)
//   /mock/   시안의 스타일, 코드, 대표 장면. 반복 영상은 git 밖 .tmp/home-works-20261219/
// 나머지 주소는 홈 미리보기 서버(serve.mjs)가 그대로 맡는다.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../..');
const HOME = path.join(REPO, 'experiences/synk-home-v2');
const LOOPS = path.join(REPO, '.tmp/home-works-20261219');
const base = await import(pathToFileURL(path.join(HOME, 'serve.mjs')).href);
const inner = base.createServer();
const TYPE = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.webp': 'image/webp', '.mp4': 'video/mp4' };

// 이름 옆 재생 표시: 누르면 작품 전체를 볼 수 있음을 알린다
const PLAY = '<svg class="wkf-play" viewBox="0 0 16 18" aria-hidden="true" focusable="false"><path d="M1 1l14 8-14 8z"/></svg>';
const film = (id, href, name, note, en, wide) => `<a class="wkf${wide ? ' wkf--wide' : ''}" href="${href}"${wide ? '' : ` style="--pos:${id === 'jamkkan' ? '50% 62%' : '50% 34%'}"`}><img src="/mock/img/home-works-${id}.webp" alt="" width="${wide ? 1920 : 720}" height="${wide ? 1080 : 1280}" loading="lazy" decoding="async"><video data-src="/mock/${id}.mp4" muted loop playsinline preload="none" tabindex="-1" aria-hidden="true"></video><span class="wkf-name"><b${en ? ' lang="en"' : ''}>${name}${PLAY}</b><span>${note}</span></span></a>`;
const award = (what, title, org, ym) => `<li><strong>${what}</strong><div><b>「${title}」</b><p>${org}</p></div><time datetime="${ym.replace('.', '-')}">${ym}</time></li>`;

const WORKS = `<section class="wk" id="works" aria-label="수상작과 연출 필름">
  <div class="wk-lead">
    ${film('bridge', '/studio/#work-bridge', '다리가 기억하는 것', '2026 서울로미디어캔버스 단편 애니메이션 공모 당선', false, true)}
    <button class="wk-toggle" type="button" hidden aria-label="작품 영상 멈춤"><span aria-hidden="true"><svg viewBox="0 0 16 16" focusable="false"><path class="s" d="M4.5 3.5h2.2v9H4.5zm4.8 0h2.2v9H9.3z"/><path class="p" d="M5.2 3.4l7.2 4.6-7.2 4.6z"/></svg></span></button>
  </div>
  <div class="wkf-row">
    ${film('rivet', '/studio/#work-rivet', 'RIVET', '버추얼 그룹 데뷔 필름', true)}
    ${film('jamkkan', '/studio/#work-jamkkan', '잠깐', '유스업 SDGs 공모전 숏츠 부문 대상')}
    ${film('noctin', '/studio/#work-noctin', 'NOCTIN', '버추얼 그룹 데뷔 필름', true)}
  </div>
</section>

<section class="band wh aw" id="awards" aria-labelledby="aw-t">
  <div class="wrap">
    <h2 id="aw-t">수상과 제작지원 선정</h2>
    <ol>
      ${award('대상', '잠깐', '한국지속가능발전학회 제1회 유스업(Youth&nbsp;UP!) SDGs 공모전 숏츠 부문', '2026.12')}
      ${award('당선', '다리가 기억하는 것', '2026 서울로미디어캔버스 단편 애니메이션 공모', '2026.11')}
      ${award('우수상', '첫 100일 동행', '서울시 용산국제업무지구 AI 스마트도시 아이디어 공모', '2026.12')}
      ${award('최종 선정', '문 밖에 서서', '2026 CTS 국제 AI 단편영화 제작지원사업', '2026.12')}
    </ol>
  </div>
</section>
`;

// 한 번만 나와야 하는 자리를 바꾼다. 원본이 바뀌어 자리를 못 찾으면 멈춘다
function swap(html, from, to, what) {
  const hit = html.match(from);
  if (!hit) throw new Error('원본에서 자리를 찾지 못했습니다: ' + what);
  return html.replace(from, () => to);
}
export function page() {
  let h = fs.readFileSync(path.join(HOME, 'public/index.html'), 'utf8').replace(/\r\n/g, '\n');
  h = swap(h, /<link rel="stylesheet" href="\/assets\/v13\/apps\.css[^>]*>/, '<meta name="color-scheme" content="only light">\n<link rel="stylesheet" href="/mock/home-works-mock.css">\n<script defer src="/mock/home-works-player.js"></script>', '스타일');
  h = swap(h, /<section class="gate wh" id="gate" aria-labelledby="gate-t">\s*<div class="gate-top">[\s\S]*?<\/div>\s*<\/div>/, '<section class="gate wh" id="gate" aria-label="두 사업부">', '관문 머리');
  h = swap(h, /<section class="band of" id="apps"[\s\S]*?(?=<\/main>)/, WORKS, '앱, 소식, SYNK ID');
  h = swap(h, /<footer class="foot">/, '<footer class="foot foot--home">', '바닥');
  h = swap(h, /<a href="\/reserve\/">사전예약<\/a><a href="(\/account\/platform\.html#home)">내 홈<\/a><\/div>/, '<a href="/reserve/">앱 사전예약</a></div>', '바닥 링크');
  h = swap(h, /(?=<a href="\/privacy\/">개인정보처리방침<\/a>)/, '<a href="/account/platform.html#home">SYNK ID 내 홈</a>', '작은 링크');
  return h;
}

const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://local').pathname);
  const html = (body) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(body); };
  try {
    if (p === '/') return html(page());
    if (p === '/now/') return html(fs.readFileSync(path.join(HOME, 'public/index.html')));
  } catch (e) { res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end(e.message); }
  if (p.startsWith('/mock/')) {
    const rel = p.slice(6), ext = path.extname(rel), file = path.resolve(ext === '.mp4' ? LOOPS : HERE, rel);
    const root = ext === '.mp4' ? LOOPS : HERE;
    if (!TYPE[ext] || !file.startsWith(root + path.sep) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    const size = fs.statSync(file).size, m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    const a = m ? +m[1] : 0, b = m && m[2] ? Math.min(+m[2], size - 1) : size - 1;
    res.writeHead(m ? 206 : 200, { 'Content-Type': TYPE[ext], 'Content-Length': b - a + 1, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', ...(m ? { 'Content-Range': `bytes ${a}-${b}/${size}` } : {}) });
    return fs.createReadStream(file, { start: a, end: b }).pipe(res);
  }
  inner.emit('request', req, res);
});
const port = Number(process.argv[2] || 5391);
server.listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/`));
