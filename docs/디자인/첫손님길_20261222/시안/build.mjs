// 첫 손님 길의 솔리오 두 구역 넣기: node build.mjs [<바탕 html> <나갈 html>]
//   바탕 쪽은 읽기만 한다. 정한 자리만 갈아 끼운다. 인자가 없으면 세 페이지 시안의 솔리오에 넣어 ../_지음/새/에 쓰고, 두 인자를 주면 그 쪽에 넣는다(실제 쪽으로 옮길 때).
//   바탕에서 찾는 표식이 꼭 한 번 나오지 않으면 짓지 않고 멈춘다. 다른 세션이 짜임을 바꾼 것을 모르고 지나치지 않게 한다.
//   홈과 책은 2026-12-23에 실제 화면으로 옮겨 여기서 짓지 않는다. 두 구역의 모양과 동작도 실제 파일(experiences/synk-home-v2/public/shift/solio/my-shop.*, ask.mjs) 한 벌이다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../..');
const MADE = path.join(HERE, '..', '_지음');
const SUB = path.join(REPO, 'docs/디자인/synk.im_세페이지_20261222/시안');
const SOLIO = path.join(MADE, '바탕');

const read = (p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const part = (name) => read(path.join(HERE, '조각', name)).trim();
const save = (rel, text) => { const p = path.join(MADE, '새', rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); console.log(`지음: ${rel} (${(Buffer.byteLength(text) / 1024).toFixed(0)}KB)`); };
const only = (text, mark, where) => { const n = text.split(mark).length - 1; if (n !== 1) throw new Error(`${where}: 「${mark.slice(0, 60)}」 표식이 ${n}번 나옵니다. 원본의 짜임이 바뀌었는지 보세요.`); return text.indexOf(mark); };
const before = (text, mark, piece, where) => { const i = only(text, mark, where); return `${text.slice(0, i)}${piece}\n\n${text.slice(i)}`; };
const swap = (text, mark, piece, where) => { only(text, mark, where); return text.replace(mark, () => piece); };
const swapTo = (text, from, to, piece, where) => { const i = only(text, from, where), j = text.indexOf(to, i); if (j < 0) throw new Error(`${where}: 「${to}」가 없습니다.`); return `${text.slice(0, i)}${piece}${text.slice(j + to.length)}`; };
/** 세페이지 시안의 바깥 주소를 이 시안 안의 주소로 바꾼다 */
export const inside = (text) => text
  .replace(/href="solio\.html/g, 'href="/shift/solio/').replace(/href="shift\.html/g, 'href="/shift/').replace(/href="ent\.html/g, 'href="/entertainment/')
  .replace(/href="https:\/\/synk\.im\//g, 'href="/');

/** 솔리오 쪽 html에 두 구역을 넣는다. 책 끝의 단추가 /shift/solio/?from=book#solio-quote로 들어오므로 그 자리는 첫 구역에 바로 닿는다 */
export function put(html, { css = '/shift/solio/my-shop.css?v=1', js = '/shift/solio/my-shop.mjs?v=1' } = {}) {
  let s = swap(html, '</head>', `<link rel="stylesheet" href="${css}">\n</head>`, '솔리오');
  s = swapTo(s, '<a class="go" id="solio-quote"', '</a>', '<a class="go down" href="#my-shop">내 상품 견적 체험하기</a>', '솔리오');
  s = before(s, '<section class="tools"', part('내가게값.part'), '솔리오');
  s = swapTo(s, '<section class="help" id="solio-consult"', '</section>', part('맡기기.part'), '솔리오');
  return swap(s, '</body>', `<script type="module" src="${js}"></script>\n</body>`, '솔리오');
}

const [from, to] = process.argv.slice(2);
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (from && to) { fs.writeFileSync(to, put(read(from))); console.log(`지음: ${to}`); }
  else {
    // 세 페이지 시안은 다른 세션이 계속 고치므로 지은 때의 판을 떠 두고, 서버도 떠 둔 판을 연다. 시안에서는 접수를 보내지 않고 보낸 것처럼 답한다
    fs.cpSync(SUB, SOLIO, { recursive: true });
    const dry = "<script>{const go=window.fetch;window.fetch=(u,o)=>String(u).startsWith('https://docs.google.com/')?new Promise((r)=>setTimeout(r,700)):go(u,o)}</script>\n";
    save('shift/solio/index.html', swap(put(inside(read(path.join(SOLIO, 'solio.html')))), '<script type="module" src="/shift/solio/my-shop.mjs', `${dry}<script type="module" src="/shift/solio/my-shop.mjs`, '솔리오'));
  }
}
