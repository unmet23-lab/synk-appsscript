// 첫 손님 길 시안 짓기: node build.mjs [--책그대로]
//   홈, 책, 솔리오의 원본은 읽기만 한다. 정한 자리만 갈아 끼워 ../_지음/새/에 쓴다. 원본이 바뀌면 다시 돌린다.
//   원본에서 찾는 표식이 꼭 한 번 나오지 않으면 짓지 않고 멈춘다. 다른 세션이 짜임을 바꾼 것을 모르고 지나치지 않게 한다.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../..');
const MADE = path.join(HERE, '..', '_지음');
const SITE = path.join(REPO, 'experiences/synk-home-v2/public');
const SUB = path.join(REPO, 'docs/디자인/synk.im_세페이지_20261222/시안');
const SOLIO = path.join(MADE, '바탕');
const BOOK = path.join(MADE, '책/ai/book');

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

/* 책: 공개된 판과 같은 원고로 제 폴더에 짓고, 끝에 한 구역과 값 구역에 한 줄을 더한다 */
if (!process.argv.includes('--책그대로') || !fs.existsSync(path.join(BOOK, 'index.html'))) {
  const r = spawnSync(process.execPath, [path.join(REPO, 'experiences/synk-ai-book/build.mjs'), '--나갈곳', path.join(MADE, '책')], { cwd: REPO, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`책 쪽을 짓지 못했습니다.\n${r.stderr || r.stdout}`);
}
let book = read(path.join(BOOK, 'index.html'));
book = swap(book, '</head>', '<link rel="stylesheet" href="/_/책.css">\n</head>', '책');
book = before(book, '</main>', part('책_끝.part'), '책');
book = swap(book, '작업 폴더\u00a011종은 모두 포함되며', '작업 폴더\u00a011종, 솔리오\u00a030일은 모두 포함되며', '책');
book = before(book, '<div><dt>이용 기간</dt>', part('책_30일.part'), '책');
save('ai/book/index.html', book);

/* 솔리오: 세페이지 시안을 바탕으로 두고 견적 다음 칸과 맡기는 칸만 바꾼다.
   그 시안은 다른 세션이 계속 고치므로 지은 때의 판을 떠 두고, 서버도 떠 둔 판을 연다 */
fs.cpSync(SUB, SOLIO, { recursive: true });
let solio = inside(read(path.join(SOLIO, 'solio.html')));
solio = swap(solio, '</head>', '<link rel="stylesheet" href="/_/솔리오.css">\n</head>', '솔리오');
solio = swap(solio, '<a class="go" id="solio-quote" href="/shift/solio/#solio-quote">내 상품 견적 체험하기</a>', '<a class="go down" id="solio-quote" href="#my-shop">내 상품 견적 체험하기</a>', '솔리오');
solio = before(solio, '<section class="tools"', part('내가게값.part'), '솔리오');
solio = swapTo(solio, '<section class="help" id="solio-consult"', '</section>', part('맡기기.part'), '솔리오');
solio = swap(solio, '</body>', '<script type="module" src="/_/솔리오.mjs"></script>\n</body>', '솔리오');
save('shift/solio/index.html', solio);

/* 홈: 강의 칸 아래에 책 한 줄 */
let home = read(path.join(SITE, 'index.html'));
home = swap(home, '</head>', '<link rel="stylesheet" href="/_/홈.css">\n</head>', '홈');
home = swapTo(home, '<a class="w service" href="/ai/">', '</a>', part('홈_강의와책.part'), '홈');
save('index.html', home);
