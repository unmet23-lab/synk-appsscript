// 정적 시안 짓기 — 시험장(답안지 세 꼴) · 원고지 · 첫 화면(사진 있음 · 없음)을 HTML로 쓴다. 스크립트 없는 화면이고 CSP는 앱과 같은 엄격한 꼴이다.
//   node experiences/topik-mock/시안/짓기.mjs   → 시안/*.html
// 시안의 글(지문 · 물음 · 답 예시)은 겉을 보려고 쓴 것이고 문항 은행 · 모의시험 문항이 아니다.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { manuscript, marks, sheetRows, COLS } from '../src/writing.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const CSP = "default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; script-src 'none'; base-uri 'none'; form-action 'none'";
const page = (title, bodyClass, body) => `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<title>${esc(title)}</title>
<link rel="stylesheet" href="시안.css">
</head>
<body class="${bodyClass}">
${body}
</body>
</html>
`;

// ── 시험장 ──
const done = [1, 3, 0, 0, 2, 2, 3, 3, 2, 3, 2, 2, 3, 0, 0, 1, 1, 0];
function omr(total, now) {
  const out = [];
  for (let g = 1; g <= total; g += 5) {
    out.push('<div class="grp">');
    for (let n = g; n < g + 5 && n <= total; n++) {
      const mark = n === now ? 0 : done[n - 1];
      const cls = ['r', mark != null ? 'done' : '', n === now ? 'now' : ''].filter(Boolean).join(' ');
      const cells = [0, 1, 2, 3].map(i => `<span class="c${mark === i ? ' on' : ''}">${i + 1}</span>`).join('');
      out.push(`<div class="${cls}"><span class="rn">${n}</span><div class="cells">${cells}</div></div>`);
    }
    out.push('</div>');
  }
  return out.join('\n');
}
const choices = ['예상과 달리', '예전처럼', '하루아침에', '겨우'];
const room = `<header class="strip">
  <div class="strip-in">
    <div class="where"><b>TOPIK II</b><span>2교시 읽기</span></div>
    <div class="clock"><span class="lab">남은 시간</span><b class="num">52:10</b></div>
    <button class="submit" type="button">답안지 제출</button>
  </div>
  <div class="timebar"><i></i></div>
</header>
<main class="desk">
  <article class="paper">
    <p class="guide">※ [19~20] 다음을 읽고 물음에 답하십시오.</p>
    <div class="passage">우리 동네 도서관은 올해부터 밤 열 시까지 문을 연다. 처음에는 늦은 시간에 누가 오겠느냐는 걱정이 많았다. 그런데 막상 문을 열어 보니 일을 마치고 들른 직장인과 시험을 앞둔 대학생들로 열람실이 금세 찼다. 도서관은 (&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;) 이용자가 많아지자 다음 달부터 밤 시간 좌석을 서른 개 더 늘리기로 했다.</div>
    <section class="q">
      <h2><span class="qn">19.</span><span>(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)에 들어갈 알맞은 것을 고르십시오.</span></h2>
      <ol class="choices two">
${choices.map((text, i) => `        <li><button type="button"${i === 0 ? ' class="on"' : ''}><span class="n">${i + 1}</span><span>${esc(text)}</span></button></li>`).join('\n')}
      </ol>
    </section>
    <nav class="step"><button type="button">이전 문제</button><span class="num">19 / 50</span><button type="button">다음 문제</button></nav>
  </article>
  <aside class="omr" aria-label="답안지">
    <div class="omr-head">
      <div class="t"><b>답안지</b><span class="left">안 푼 문제 <span class="num">31</span></span></div>
      <button class="jump" type="button">안 푼 문제로 가기</button>
    </div>
    <div class="rows">
${omr(50, 19)}
    </div>
  </aside>
</main>
<nav class="bar"><button type="button">이전</button><button class="sheet-btn" type="button">답안지</button><button type="button">다음</button></nav>`;
for (const [v, label] of [['a', '칸'], ['b', '숫자'], ['c', '젤리']]) writeFileSync(path.join(here, `시험장-${v}.html`), page(`시험장 시안 ${label}`, `v-${v}`, room));

// ── 원고지 ──
const answer = `요즘 사람들은 하루에도 여러 번 사진을 찍고 짧은 글을 남긴다. 나는 기록하는 습관이 자신을 돌아보게 해 준다는 점에서 개인에게 큰 도움이 된다고 생각한다. 지난 기록을 다시 읽으면 그때 무엇을 고민했는지, 지금은 얼마나 달라졌는지 분명하게 알 수 있기 때문이다. 또한 계획을 세우고 지키는 데에도 기록은 좋은 도구가 된다.
그러나 기록에만 마음을 쓰면 정작 지금 이 순간을 놓치기 쉽다. 여행을 가서도 풍경을 바라보기보다 사진을 고르는 데 시간을 보내는 사람이 적지 않다. 남에게 보여 주기 위한 기록이 늘어나면 기록이 오히려 부담이 될 수도 있다.`;
const sheet = manuscript(answer);
const rows = sheetRows(sheet.used, 700);
const eyes = new Map(marks(rows).map(m => [m.row, m.value]));
const at = new Map(sheet.cells.map(c => [`${c.row}:${c.col}`, c]));
const grid = [];
for (let r = 0; r < rows; r++) {
  for (let c = 0; c < COLS; c++) {
    const cell = at.get(`${r}:${c}`);
    const cls = ['m', c === 0 ? 'first' : '', r === 0 ? 'top' : '', cell && /^[0-9a-z]+$/.test(cell.text) ? 'lat' : ''].filter(Boolean).join(' ');
    grid.push(`<span class="${cls}">${cell ? esc(cell.text) : ''}</span>`);
  }
  grid.push(`<span class="eye">${eyes.has(r) ? eyes.get(r) : ''}</span>`);
}
const writing = `<header class="strip">
  <div class="strip-in">
    <div class="where"><b>TOPIK II</b><span>1교시 쓰기</span></div>
    <div class="clock"><span class="lab">남은 시간</span><b class="num">31:42</b></div>
    <button class="submit" type="button">답안지 제출</button>
  </div>
  <div class="timebar"><i></i></div>
</header>
<main class="wdesk">
  <article class="wq">
    <h2 class="guide"><span class="num">54.</span> 다음을 주제로 하여 자신의 생각을 600~700자로 글을 쓰십시오. 단, 문제를 그대로 옮겨 쓰지 마십시오.</h2>
    <div class="prompt">
      <p>요즘 많은 사람이 일상을 사진이나 글로 남긴다. 아래의 내용을 중심으로 기록하는 습관에 대한 자신의 생각을 쓰십시오.</p>
      <ul>
        <li>• 기록하는 습관은 개인에게 어떤 도움을 주는가?</li>
        <li>• 기록에만 신경을 쓰면 어떤 문제가 생길 수 있는가?</li>
        <li>• 바람직한 기록 습관은 무엇인가?</li>
      </ul>
    </div>
  </article>
  <section class="wans">
    <textarea class="wbox" aria-label="54번 답 쓰기" rows="6">${esc(answer)}</textarea>
    <div class="count"><b class="num">${sheet.used}</b><span class="of">칸 썼어요. 600~700칸이 되게 써 보세요.</span></div>
    <div class="sheet" aria-label="원고지"><div class="mgrid">${grid.join('')}</div></div>
  </section>
</main>`;
writeFileSync(path.join(here, '원고지.html'), page('원고지 시안', 'w', writing));

// ── 첫 화면 ──
const entry = `<main class="entry">
  <img class="hero" src="판/첫화면.jpg" alt="">
  <div class="txt">
    <h1>시험 날처럼 한 번 풀어 보세요</h1>
    <p class="sub">시간을 재고 답안지에 표시해요. 다 풀고 나면 놓친 곳만 짚어 드려요.</p>
    <div class="pick" aria-label="시험"><span>TOPIK I</span><span class="on">TOPIK II</span></div>
    <div class="pick" aria-label="방식"><span class="on">실전 모드</span><span>연습 모드</span></div>
    <ul class="plan">
      <li><b>1교시 듣기</b><span><span class="num">50</span>문제</span><span><span class="num">60</span>분</span></li>
      <li><b>1교시 쓰기</b><span><span class="num">4</span>문제</span><span><span class="num">50</span>분</span></li>
      <li><b>2교시 읽기</b><span><span class="num">50</span>문제</span><span><span class="num">70</span>분</span></li>
    </ul>
    <p class="mode-note">실전 모드에서는 시험 시간이 흐르고, 듣기는 시험장처럼 정해진 횟수만 들려요.</p>
    <button class="go" type="button">시험 시작</button>
    <div class="lang"><span class="on">한국어</span><span>English</span><span>Монгол</span></div>
  </div>
</main>`;
writeFileSync(path.join(here, '첫화면-사진.html'), page('첫 화면 시안 사진', '', entry));
writeFileSync(path.join(here, '첫화면-글.html'), page('첫 화면 시안 글', 'plain', entry));
console.log(`시안 6장 · 원고지 ${sheet.used}칸 ${rows}줄`);
