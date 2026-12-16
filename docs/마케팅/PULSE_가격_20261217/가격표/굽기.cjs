#!/usr/bin/env node
'use strict';
/**
 * PULSE 가격표 굽기(2026-12-17, 유호님 「고객에게 전달하거나 메일보낼때가 필요할것같아서 가격표 템플릿」).
 * 가격.json(값과 사실)과 문구.json(고객에게 보이는 글, 카본)으로 글꼴과 그림을 심은 자립형 HTML, A4 PDF, 메일 본문을 만든다.
 * 디자인은 대표 홈페이지 시안의 ENT 쪽 짜임(DESIGN.md 0번 바닥선)을 잇는다. 모양은 가격표.css 한 곳에 있다.
 *
 *   node docs/마케팅/PULSE_가격_20261217/가격표/굽기.cjs [--받는분 "OO 대표님"] [--날짜 2026-12-17] [--유효 30] [--출력 <폴더>] [--확인]
 *     --받는분  표지와 메일 인사에 넣는다. 주면 출력 기본값이 저장소 밖(<공용 작업본>/.tmp/pulse가격표/<날짜>_<받는분>/)이다.
 *               고객 이름이 든 파일은 공개 저장소에 올리지 않는다.
 *     --확인    1440 · 390 화면과 A4 쪽마다 캡처를 찍고 넘침 · 겹침 · 콘솔 오류를 본다(<출력>/확인/).
 * 끝 코드: 0 됨 · 1 오류 · 3 확인에서 문제가 나옴.
 */
const fs = require('node:fs');
const path = require('node:path');

const 여기 = __dirname;
const 저장소 = path.resolve(여기, '..', '..', '..', '..');
const 크롬 = require(path.join(저장소, 'tools', 'lib', '크롬조종.js'));
const 브랜드폰트 = require(path.join(저장소, 'tools', 'lib', '브랜드폰트.js'));
const { 공용작업본 } = require(path.join(저장소, 'tools', 'lib', '공용작업본.js'));

const 시안글꼴 = path.join(저장소, 'docs', '디자인', 'synk.im_두줄기_리디자인_20261208', '시안', 'fonts');
const 로고폴더 = path.join(저장소, 'docs', '디자인', '브랜드로고_정본_20261209', 'svg');
const A4 = { 폭: 794, 높이: 1123 };

/* ── 작은 손 ─────────────────────────────── */
const 이스케이프 = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const 줄글 = (s) => 이스케이프(s).replace(/\n/g, '<br>');
const 원 = (n) => Number(n).toLocaleString('ko-KR');
const 채움 = (꼴, 값) => String(꼴).replace(/\{([^{}]+)\}/g, (m, k) => (k in 값 ? String(값[k]) : m));
const 날짜꼴 = (d) => `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
const 날짜읽기 = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); if (!m) throw new Error(`날짜는 YYYY-MM-DD: ${s}`); return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])); };
const 오늘 = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const 데이터 = (파일, 형) => `data:${형};base64,${fs.readFileSync(파일).toString('base64')}`;
/* 화면 HTML은 webp, PDF용 HTML은 같은 그림의 JPEG를 싣는다. 크롬은 JPEG를 그대로 PDF에 넣고 webp는 풀어서 무손실로 넣어
   첫 판 PDF가 5.15MB였다(12-17). 그림 준비는 img/의 webp와 jpg 두 벌이다. */
let 그림형 = 'webp';
const 그림 = (이름) => (그림형 === 'jpg'
  ? 데이터(path.join(여기, 'img', 이름.replace(/\.webp$/, '.jpg')), 'image/jpeg')
  : 데이터(path.join(여기, 'img', 이름), 'image/webp'));

function 인자(argv) {
  const o = { 받는분: '', 날짜: 오늘(), 유효: null, 출력: '', 확인: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--확인') o.확인 = true;
    else if (['--받는분', '--날짜', '--유효', '--출력'].includes(a)) { o[a.slice(2)] = argv[i + 1] ?? ''; i += 1; }
    else throw new Error(`모르는 인자: ${a}`);
  }
  return o;
}

function 글꼴() {
  const 면 = (이름, 파일, 굵기) => `@font-face{font-family:'${이름}';src:url(${데이터(path.join(시안글꼴, 파일), 'font/woff2')}) format('woff2');font-weight:${굵기};font-display:block}`;
  return 브랜드폰트.블록() + `<style data-가격표-글꼴>${면('Inter Tight', 'InterTight.woff2', '100 900')}${면('SYNK Latin', 'SYNKLatin-Bold.woff2', 700)}</style>`;
}

/* ── 마디마다 ─────────────────────────────── */
function 머리(번호, 마디) {
  return `<header class="sh"><p class="k"><b>${번호}</b>${이스케이프(마디.이름)}</p><h2>${줄글(마디.제목)}</h2>${마디.설명 ? `<p class="sd">${줄글(마디.설명)}</p>` : ''}</header>`;
}

function 표지(값, 글, 판) {
  const t = 글.표지;
  // 돌아가는 표지 그림은 꾸밈으로 둔다: 지금 그림의 이름은 바로 옆 #cap이 글로 읽힌다(가린 그림 셋까지 낭독되지 않게, 12-17 카본 검수 A5)
  const 그림들 = 값.표지그림.map((g, i) => `<img${i === 0 ? ' class="on"' : ''} src="${그림(g)}" alt="">`).join('');
  const 칸 = [];
  if (판.받는분) 칸.push(`<div><dt>${이스케이프(t.받는분)}</dt><dd>${이스케이프(판.받는분)}</dd></div>`);
  칸.push(`<div><dt>${이스케이프(t.발행일)}</dt><dd>${날짜꼴(판.발행)}</dd></div>`);
  칸.push(`<div><dt>${이스케이프(t.유효기간)}</dt><dd>${이스케이프(채움(t.유효꼴, { 날짜: 날짜꼴(판.기한) }))}</dd></div>`);
  return `<section class="stage" aria-label="${이스케이프(글.문서제목)}">
  <header class="top"><span class="logo"><img src="${데이터(path.join(로고폴더, 'synk-pulse-white.svg'), 'image/svg+xml')}" alt="SYNK PULSE"></span><span class="doc">${이스케이프(t.머리)}</span></header>
  <span class="cap l">${이스케이프(t.왼쪽)}</span>
  <div class="frame" id="frame">${그림들}</div>
  <span class="cap r" id="cap">${이스케이프(t.그림설명[0])}</span>
  <h1>${줄글(t.제목)}</h1>
  <dl class="meta">${칸.join('')}</dl>
</section>`;
}

function 가격마디(값, 글) {
  const g = 글.가격;
  const 줄 = 값.상품.map((p, i) => {
    const s = g.상품[p.id];
    if (!s) throw new Error(`문구.json 가격.상품에 ${p.id}가 없다`);
    const 칸값 = (k) => (s[k] != null ? s[k] : (p[k] != null ? 채움(g.단위[k], { n: p[k] }) : ''));
    const 칸 = ['컷', '일', '수정', '화면'].map((k) => `<span><em>${이스케이프(g.칸[k])}</em>${이스케이프(칸값(k))}</span>`).join('');
    return `<div class="prow" data-id="${p.id}"><span class="n">${String(i + 1).padStart(2, '0')}</span>
    <span class="nm"><b>${이스케이프(s.이름)}</b><i>${이스케이프(s.설명)}</i></span>
    <span class="sp">${칸}</span>
    <span class="pr"><b>${원(p.값)}</b><small>${이스케이프(p.부터 ? g.부터 : g.원)}</small></span></div>`;
  }).join('\n');
  return `<section class="sec prices" id="prices">${머리('01', g)}<div class="prows">${줄}</div><p class="pnote">${줄글(g.밑글)}</p></section>`;
}

function 포함마디(값, 글) {
  const g = 글.포함;
  const 열 = 값.비교열;
  const 상품 = Object.fromEntries(값.상품.map((p) => [p.id, p]));
  const 머리줄 = `<tr><th>${이스케이프(g.이름)}</th>${열.map((id) => `<th scope="col">${이스케이프(g.열[id])}</th>`).join('')}</tr>`;
  const 몸 = g.줄.map((r) => {
    const 머리칸 = `<th scope="row">${이스케이프(r.이름)}</th>`;
    if (r.모두) {
      // 세 상품 공통 줄: 넓은 화면과 인쇄는 세 열에 같은 값을 적고(한 열에만 든 것처럼 읽히지 않게, 12-17 카본 검수 B2),
      // 휴대폰은 세 열을 합친 한 칸으로 적는다. 둘 중 하나만 보이고 읽힌다(가격표.css의 tr.w · tr.m).
      const 셋 = 열.map(() => `<td class="all">${이스케이프(r.모두)}</td>`).join('');
      return `<tr class="w">${머리칸}${셋}</tr><tr class="m">${머리칸}<td class="all" colspan="${열.length}">${이스케이프(r.모두)}</td></tr>`;
    }
    const 칸 = r.수
      ? 열.map((id) => `<td>${이스케이프(채움(r.꼴, { n: 상품[id][r.수] }))}</td>`).join('')
      : 열.map((id) => `<td>${이스케이프(r.값[id])}</td>`).join('');
    return `<tr>${머리칸}${칸}</tr>`;
  }).join('');
  return `<section class="sec incl" id="incl">${머리('02', g)}<table class="cmp"><thead>${머리줄}</thead><tbody>${몸}</tbody></table></section>`;
}

function 진행마디(값, 글) {
  const g = 글.진행;
  const 단계 = g.단계.map((s, i) => `<li><span class="sn">${String(i + 1).padStart(2, '0')}</span><b>${이스케이프(s.이름)}</b><p>${이스케이프(s.설명)}</p></li>`).join('');
  const 화면 = g.화면.map((s, i) => `<figure><div class="sc"><img src="${그림(값.작업방그림[i])}" alt="${이스케이프(s.이름)}"></div><figcaption><b>${이스케이프(s.이름)}</b>${이스케이프(s.설명)}</figcaption></figure>`).join('');
  const 기능 = g.기능.map((s) => `<li><b>${이스케이프(s.이름)}</b><p>${이스케이프(s.설명)}</p></li>`).join('');
  // A4 3쪽은 화면을 두 줄 두 칸으로 키우고 넷째 칸에 예시 방 바로가기를 둔다(화면 판에서는 숨김, 12-17 Fable 검수 F5)
  const 바로가기 = `<a class="shotgo" href="${이스케이프(값.연락.예시방)}"><b>${이스케이프(글.상담.예시방)} <i aria-hidden="true">→</i></b><span>${이스케이프(값.연락.예시방.replace(/^https?:\/\//, ''))}</span></a>`;
  return `<section class="sec how dark" id="how">${머리('03', g)}<ol class="steps">${단계}</ol><div class="shots">${화면}${바로가기}</div><p class="shotnote">${이스케이프(g.화면밑글)}</p><ul class="feats">${기능}</ul></section>`;
}

function 다른점마디(값, 글) {
  const g = 글.다른점;
  const 줄 = g.줄.map((r, i) => `<div class="row${i === 0 ? ' on' : ''}" tabindex="0"><span class="t"><sup>${String(i + 1).padStart(2, '0')}</sup>${이스케이프(r.이름)}</span><span class="d">${이스케이프(r.설명)}</span><span class="ph" aria-hidden="true"><img src="${그림(값.다른점그림[i])}" alt=""></span></div>`).join('');
  return `<section class="sec why" id="why">${머리('04', g)}${줄}</section>`;
}

function 작품마디(값, 글) {
  const g = 글.작품;
  const 작품 = g.작품.map((w, i) => `<figure><div class="fr"><img src="${그림(값.작품그림[i])}" alt="${이스케이프(w.이름)}"></div><figcaption><b>${이스케이프(w.이름)}</b><span>${이스케이프(w.설명)}</span></figcaption></figure>`).join('');
  const 출연 = 값.출연진.map((code) => `<figure><div class="fr"><img src="${그림(`cast-${code}.webp`)}" alt="${이스케이프(g.출연진[code])}"></div><figcaption>${이스케이프(g.출연진[code])}</figcaption></figure>`).join('');
  return `<section class="sec wk" id="works">${머리('05', g)}<div class="works">${작품}</div><p class="casthead">${이스케이프(g.출연진제목)}</p><div class="cast">${출연}</div></section>`;
}

function 더마디(값, 글) {
  const g = 글.더;
  const 목록 = (항목, 글들) => 항목.map((o) => {
    const s = 글들[o.id];
    if (!s) throw new Error(`문구.json 더에 ${o.id}가 없다`);
    const v = o.값 != null ? `<span class="v">${원(o.값)}${이스케이프(o.부터 ? 글.가격.부터 : 글.가격.원)}</span>` : `<span class="v ask">${이스케이프(g.값없음)}</span>`;
    return `<li><b>${이스케이프(s.이름)}</b>${v}<p>${이스케이프(s.설명)}</p></li>`;
  }).join('');
  return `<section class="sec more" id="more">${머리('06', g)}<div class="cols"><div><p class="lh">${이스케이프(g.옵션제목)}</p><ul class="opt">${목록(값.옵션, g.옵션)}</ul></div><div><p class="lh">${이스케이프(g.맞춤제목)}</p><ul class="opt">${목록(값.맞춤, g.맞춤)}</ul></div></div></section>`;
}

function 안내마디(글) {
  const g = 글.안내;
  const 항목 = g.항목.map((t) => `<div><dt>${이스케이프(t.이름)}</dt><dd>${이스케이프(t.설명)}</dd></div>`).join('');
  return `<section class="sec tm" id="terms"><header class="sh"><p class="k"><b>07</b>${이스케이프(g.이름)}</p></header><dl class="terms">${항목}</dl></section>`;
}

function 상담띠(값, 글) {
  const g = 글.상담;
  const 메일 = 값.연락.메일;
  return `<section class="next" id="contact"><small>${이스케이프(g.작은글)}</small>
  <a class="big" href="${이스케이프(값.연락.의뢰서)}">${이스케이프(g.큰글)} <i aria-hidden="true">→</i></a>
  <p>${이스케이프(g.설명)}</p>
  <div class="ways"><a href="mailto:${이스케이프(메일)}">${이스케이프(g.메일)}<span>${이스케이프(메일)}</span></a><a href="${이스케이프(값.연락.의뢰서)}">${이스케이프(g.의뢰서)}<span>workspace.synk.im/pulse-app</span></a><a href="${이스케이프(값.연락.예시방)}">${이스케이프(g.예시방)}<span>${이스케이프(값.연락.예시방.replace(/^https?:\/\//, ""))}</span></a></div></section>`;
}

function 문서(값, 글, 판) {
  const css = fs.readFileSync(path.join(여기, '가격표.css'), 'utf8');
  const 쪽들 = [
    { 꼴: 'pg1 dk', 안: 표지(값, 글, 판) },
    { 꼴: 'pg2', 안: 가격마디(값, 글) + 포함마디(값, 글) },
    { 꼴: 'pg3 dk', 안: 진행마디(값, 글) },
    { 꼴: 'pg4', 안: 다른점마디(값, 글) + 작품마디(값, 글) },
    { 꼴: 'pg5', 안: 더마디(값, 글) + 안내마디(글) + 상담띠(값, 글) },
  ];
  const 몸 = 쪽들.map((p, i) => `<div class="pg ${p.꼴}">\n${p.안}\n<div class="pno" aria-hidden="true"><span>SYNK PULSE</span><span>${이스케이프(채움(글.쪽, { n: i + 1, 전체: 쪽들.length }))}</span></div>\n</div>`).join('\n');
  const 그림설명 = JSON.stringify(글.표지.그림설명);
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${이스케이프(글.문서제목)}</title>
<link rel="icon" href="${데이터(path.join(로고폴더, 'synk-symbol-dark.svg'), 'image/svg+xml')}">
${글꼴()}
<style>${css}</style>
</head>
<body>
${몸}
<footer class="foot"><div class="small"><span>© ${판.발행.getFullYear()} SYNK</span><span>${이스케이프(값.연락.메일)}</span></div><div class="word" aria-hidden="true">synk</div></footer>
<script>
(() => {
  const caps = ${그림설명};
  const imgs = [...document.querySelectorAll('#frame img')], cap = document.getElementById('cap');
  let i = 0;
  const 보이기 = (k) => { i = k; imgs.forEach((el, n) => el.classList.toggle('on', n === k)); cap.textContent = caps[k]; };
  window.가격표처음 = () => { clearInterval(window.가격표돌림); 보이기(0); };
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    window.가격표돌림 = setInterval(() => { if (!document.hidden) 보이기((i + 1) % imgs.length); }, 3600);
  }
  matchMedia('print').addEventListener('change', (e) => { if (e.matches) window.가격표처음(); });
  const rows = [...document.querySelectorAll('.row')];
  rows.forEach((r) => {
    const on = () => rows.forEach((x) => x.classList.toggle('on', x === r));
    r.addEventListener('mouseenter', on); r.addEventListener('focus', on);
  });
})();
</script>
</body>
</html>
`;
}

function 메일본문(값, 글, 판) {
  const 목록 = 값.상품.map((p) => `- ${글.가격.상품[p.id].이름}: ${원(p.값)}${p.부터 ? 글.가격.부터 : 글.가격.원}`).join('\n');
  let 본문 = 글.메일.본문;
  if (!판.받는분) 본문 = 본문.replace(/\{받는분\}[ ,]*/g, '');
  본문 = 채움(본문, { 받는분: 판.받는분, 값목록: 목록, 의뢰서: 값.연락.의뢰서, 예시방: 값.연락.예시방, 메일: 값.연락.메일, 유효일: 날짜꼴(판.기한) });
  return `제목: ${글.메일.제목}\n\n${본문}\n`;
}

/* ── 확인: 캡처와 넘침 ─────────────────────────── */
const 화면검사식 = `(() => {
  const 문제 = [];
  const W = innerWidth;
  if (document.documentElement.scrollWidth > W + 1) 문제.push('가로 넘침 ' + document.documentElement.scrollWidth + ' > ' + W);
  for (const el of document.querySelectorAll('h1,h2,b,p,span,dd,dt,td,th,li,figcaption,small,a')) {
    if (el.closest('.foot') || !el.getClientRects().length) continue;
    const r = el.getBoundingClientRect();
    if (r.width && (r.right > W + 1 || r.left < -1)) { 문제.push('화면 밖: ' + (el.textContent || '').trim().slice(0, 24) + ' (' + Math.round(r.left) + '~' + Math.round(r.right) + ')'); if (문제.length > 12) break; }
  }
  const 글꼴 = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family);
  return { 문제, 글꼴: [...new Set(글꼴)], 높이: document.documentElement.scrollHeight };
})()`;

const 인쇄검사식 = `(() => {
  const 문제 = [];
  const 쪽들 = [...document.querySelectorAll('.pg')];
  const 위치 = 쪽들.map((pg, i) => {
    const p = pg.getBoundingClientRect();
    let 아래 = 0;
    for (const el of pg.querySelectorAll('h1,h2,p,b,i,span,dt,dd,td,th,img,figcaption,small,a,li')) {
      if (el.closest('.pno') || el.closest('.frame') || !el.getClientRects().length) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.opacity === '0') continue;
      const r = el.getBoundingClientRect();
      if (r.height && r.bottom - p.top > 아래) 아래 = r.bottom - p.top;
      if (r.width && (r.right - p.left > p.width + 1)) 문제.push((i + 1) + '쪽 오른쪽 넘침: ' + (el.textContent || '').trim().slice(0, 20));
    }
    if (아래 > p.height - 40) 문제.push((i + 1) + '쪽 아래 넘침: 내용 끝 ' + Math.round(아래) + 'px / 쪽 ' + Math.round(p.height) + 'px');
    return { x: p.left + scrollX, y: p.top + scrollY, w: p.width, h: p.height, 아래: Math.round(아래) };
  });
  const tm = document.querySelector('.pg5 .terms'), nx = document.querySelector('.pg5 .next');
  if (tm && nx && tm.getBoundingClientRect().bottom > nx.getBoundingClientRect().top - 8) 문제.push('5쪽 안내와 상담 띠가 겹친다');
  return { 문제, 위치 };
})()`;

const 쉼 = (ms) => new Promise((r) => setTimeout(r, ms));
function 손(c) {
  const 평가 = async (식) => { const r = await c.보냄('Runtime.evaluate', { expression: 식, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text); return r.result.value; };
  const 찍기 = async (파일, clip, 배율 = 1) => { const s = await c.보냄('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 배율 }, captureBeyondViewport: true }, 60000); fs.writeFileSync(파일, Buffer.from(s.data, 'base64')); };
  return { 평가, 찍기 };
}

/* 다른 파일로 옮겨 가 실리고 활자가 앉을 때까지 기다린다(크롬조종.지면열기와 같은 기다림) */
async function 옮기기(c, 파일) {
  const 실림 = c.사건('Page.loadEventFired', 60000);
  await c.보냄('Page.navigate', { url: require('node:url').pathToFileURL(파일).href });
  await 실림;
  await c.보냄('Runtime.evaluate', { expression: 'document.fonts.ready.then(() => new Promise((r) => setTimeout(() => r(true), 0)))', awaitPromise: true, returnByValue: true });
}

async function 인쇄확인(c, 폴더) {
  fs.mkdirSync(폴더, { recursive: true });
  const { 평가, 찍기 } = 손(c);
  await c.보냄('Emulation.setDeviceMetricsOverride', { width: A4.폭, height: A4.높이, deviceScaleFactor: 1, mobile: false });
  await c.보냄('Emulation.setEmulatedMedia', { media: 'print' });
  await 쉼(500);
  await 평가('window.가격표처음 && window.가격표처음()');
  const r = await 평가(인쇄검사식);
  for (let i = 0; i < r.위치.length; i += 1) { const p = r.위치[i]; await 찍기(path.join(폴더, `A4_${i + 1}.png`), { x: p.x, y: p.y, width: p.w, height: p.h }, 1.5); }
  await c.보냄('Emulation.setEmulatedMedia', { media: '' });
  return r;
}

async function 화면확인(c, 폴더) {
  fs.mkdirSync(폴더, { recursive: true });
  const { 평가, 찍기 } = 손(c);
  const 결과 = {};
  for (const [폭, 높이, 휴대폰] of [[1440, 900, false], [390, 844, true]]) {
    await c.보냄('Emulation.setDeviceMetricsOverride', { width: 폭, height: 높이, deviceScaleFactor: 1, mobile: 휴대폰 });
    await 쉼(500);
    await 평가('window.가격표처음 && window.가격표처음()');
    const r = await 평가(화면검사식);
    await 찍기(path.join(폴더, `화면_${폭}.png`), { x: 0, y: 0, width: 폭, height: r.높이 });
    await 찍기(path.join(폴더, `화면_${폭}_첫화면.png`), { x: 0, y: 0, width: 폭, height: 높이 });
    결과[폭] = r;
  }
  return 결과;
}

async function 굽기(옵션) {
  const 값 = JSON.parse(fs.readFileSync(path.join(여기, '가격.json'), 'utf8'));
  const 글 = JSON.parse(fs.readFileSync(path.join(여기, '문구.json'), 'utf8'));
  if (글._임시) console.log('주의: 문구.json이 임시판이다(카본 글이 아니다). 고객에게 보내기 전에 카본 문구로 바꾼다.');
  const 발행 = 날짜읽기(옵션.날짜);
  const 유효일수 = 옵션.유효 != null && 옵션.유효 !== '' ? Number(옵션.유효) : 값.유효일수;
  if (!Number.isInteger(유효일수) || 유효일수 < 1) throw new Error(`--유효는 1 이상의 날 수: ${옵션.유효}`);
  const 기한 = new Date(발행); 기한.setDate(기한.getDate() + 유효일수);
  const 판 = { 받는분: 옵션.받는분.trim(), 발행, 기한 };
  const 이름바탕 = `SYNK_PULSE_가격표_${옵션.날짜.replace(/-/g, '')}`;
  const 출력 = path.resolve(옵션.출력 || (판.받는분
    ? path.join(공용작업본(저장소), '.tmp', 'pulse가격표', `${옵션.날짜.replace(/-/g, '')}_${판.받는분.replace(/[\\/:*?"<>|\s]+/g, '_')}`)
    : path.join(공용작업본(저장소), '.tmp', 'pulse가격표', '견본')));
  fs.mkdirSync(출력, { recursive: true });
  const html경로 = path.join(출력, `${이름바탕}.html`);
  const 인쇄경로 = path.join(출력, `.${이름바탕}_인쇄.html`);
  그림형 = 'webp'; fs.writeFileSync(html경로, 문서(값, 글, 판));
  그림형 = 'jpg'; fs.writeFileSync(인쇄경로, 문서(값, 글, 판));
  그림형 = 'webp';
  fs.writeFileSync(path.join(출력, '메일본문.txt'), 메일본문(값, 글, 판));

  const 콘솔 = [];
  const { c, 닫기 } = await 크롬.지면열기(인쇄경로, { 기다림: 'document.readyState === "complete"' });
  let 확인 = null;
  try {
    await c.보냄('Runtime.enable');
    c.사건('Runtime.exceptionThrown').then((m) => 콘솔.push(`예외: ${m?.exceptionDetails?.text || ''}`), () => {});
    await c.보냄('Runtime.evaluate', { expression: 'window.가격표처음 && window.가격표처음()' });
    const pdf = await c.보냄('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 }, 120000);
    fs.writeFileSync(path.join(출력, `${이름바탕}.pdf`), Buffer.from(pdf.data, 'base64'));
    if (옵션.확인) {
      확인 = { 화면: null, 인쇄: await 인쇄확인(c, path.join(출력, '확인')), 콘솔 };
      await 옮기기(c, html경로);
      확인.화면 = await 화면확인(c, path.join(출력, '확인'));
    }
  } finally { 닫기(); try { fs.rmSync(인쇄경로, { force: true }); } catch { /* 남아도 해가 없다 */ } }

  const 크기 = (f) => `${(fs.statSync(path.join(출력, f)).size / 1024 / 1024).toFixed(2)}MB`;
  console.log(`가격표 · ${출력}`);
  console.log(`  ${이름바탕}.html ${크기(`${이름바탕}.html`)} · ${이름바탕}.pdf ${크기(`${이름바탕}.pdf`)} · 메일본문.txt`);
  let 끝 = 0;
  if (확인) {
    fs.writeFileSync(path.join(출력, '확인', '결과.json'), JSON.stringify(확인, null, 1));
    const 문제 = [...확인.화면[1440].문제.map((m) => `1440 ${m}`), ...확인.화면[390].문제.map((m) => `390 ${m}`), ...확인.인쇄.문제.map((m) => `A4 ${m}`), ...콘솔];
    console.log(`  확인: 글꼴 ${확인.화면[1440].글꼴.join(', ')} · A4 쪽 끝 ${확인.인쇄.위치.map((p) => p.아래).join(' / ')}px`);
    if (문제.length) { 문제.forEach((m) => console.log(`  ✗ ${m}`)); 끝 = 3; } else console.log('  ✓ 넘침 · 겹침 · 콘솔 오류 없음');
  }
  return 끝;
}

if (require.main === module) {
  let 옵션;
  try { 옵션 = 인자(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(2); }
  굽기(옵션).then((끝) => { process.exitCode = 끝; }, (e) => { console.error(e.stack || e.message); process.exitCode = 1; });
}

module.exports = { 굽기, 문서, 메일본문 };
