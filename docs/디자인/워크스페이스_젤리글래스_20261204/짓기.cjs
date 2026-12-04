'use strict';
// 젤리 유리 시안을 공유용 묶음 하나로 모은다(2026-12-04). 쓰기: node 짓기.cjs [나갈 폴더]
// 묶음은 영문 이름 파일만 쓴다: index.html(보기 막대가 켜진 시안), app.css, app.js, data.js, demo.css, demo.js, a/(글꼴과 그림), jelly/, face/, now/, ref/.
// index.html은 문서 뼈대(doctype, html, head, body) 없이 내용만 쓴다. 올리는 곳이 뼈대를 씌우고, body 속성은 앱.js가 시작할 때 다시 붙인다.
// ref/는 다른 사람의 작품 띠라 저장소에 두지 않고 보관함에서 바로 가져온다. 이 묶음은 비공개 공유에만 쓴다.
const fs = require('node:fs');
const path = require('node:path');
const HERE = __dirname;
// 기본 나갈 곳은 저장소 밖 임시 폴더다(참고 띠가 저장소에 섞이지 않게)
const OUT = path.resolve(process.argv[2] || path.join(require('node:os').tmpdir(), '워크스페이스젤리_묶음'));
const FONT = path.resolve(HERE, '../../마케팅/온라인마케팅지도/engagement/company/public/pulse-app/assets');
const REF = 'C:/Users/q1212/Documents/SYNK-보관함/조사/디자인참고_20261106/워크스페이스_젤리글래스_20261204/strip';
const read = f => fs.readFileSync(path.join(HERE, f), 'utf8');
const put = (f, s) => { fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true }); fs.writeFileSync(path.join(OUT, f), s); };
const copy = (src, f) => { fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true }); fs.copyFileSync(src, path.join(OUT, f)); return f; };
function sub(s, pairs, name) {
  for (const [a, b] of pairs) { if (!s.includes(a)) throw new Error(`${name}에서 「${a.slice(0, 60)}」를 못 찾았어요`); s = s.split(a).join(b); }
  return s;
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const files = [];

// 글꼴과 그림
for (const f of ['SUIT.woff2', 'NotoSerifKR-300.woff2', 'NotoSerifDisplay-Light-latin.woff2', 'InterTight.woff2']) files.push(copy(path.join(FONT, f), 'a/' + f));
for (const f of ['cut-03.webp', 'cut-05.webp']) files.push(copy(path.resolve(HERE, '../PULSE고객앱_다시짓기_20261124/assets', f), 'a/' + f));
for (const f of ['cover-lab-deopda.jpg', 'cover-lab-deomeogeo.jpg', 'cover-lab-geojeol.jpg', 'cover-brief-privacy.jpg']) files.push(copy(path.resolve(HERE, '../워크스페이스_다시짓기_20261124/시안/img', f), 'a/' + f));
files.push(copy(path.resolve(HERE, '../워크스페이스_다시짓기_20261124/시안2/로고_먹.svg'), 'a/logo-ink.svg'));
// 방 오브제: 쉬는 그림, 한 번 하는 일(영상과 Safari용 WebP), 마친 그림, 카드 머리에 쓰는 미니만. 밤 바탕용 -n 한 벌도 함께
const J = path.join(HERE, '젤리');
if (fs.existsSync(J)) for (const f of fs.readdirSync(J)) if (/^[a-z]+(-rest|-end|-play|-ic)?(-n)?\.(webp|webm)$/.test(f)) files.push(copy(path.join(J, f), 'jelly/' + f));
// 사원증 사진(우리 AI 모델)
for (const f of fs.readdirSync(path.join(HERE, '얼굴'))) if (/^[a-z]\d+\.webp$/.test(f)) files.push(copy(path.join(HERE, '얼굴', f), 'face/' + f));
// 지금 앱 캡처, 참고 띠
const NOW = path.join(HERE, '캡처/지금');
for (const f of fs.readdirSync(NOW)) if (f.endsWith('.webp')) files.push(copy(path.join(NOW, f), 'now/' + f));
if (fs.existsSync(REF)) for (const f of fs.readdirSync(REF)) if (f.endsWith('.jpg')) files.push(copy(path.join(REF, f), 'ref/' + f));
else console.log('참고 띠가 없어 ref/는 비워 둬요:', REF);

// 글과 코드
put('app.css', sub(read('앱.css'), [["url('../../마케팅/온라인마케팅지도/engagement/company/public/pulse-app/assets/", "url('a/"]], '앱.css')); files.push('app.css');
put('demo.css', read('보기.css')); files.push('demo.css');
put('data.js', sub(read('자료.js'), [
  ["pulse: '../PULSE고객앱_다시짓기_20261124/assets/'", "pulse: 'a/'"],
  ["lab: '../워크스페이스_다시짓기_20261124/시안/img/'", "lab: 'a/'"],
  ["logo: '../워크스페이스_다시짓기_20261124/시안2/'", "logo: 'a/'"],
  ["jelly: './젤리/'", "jelly: 'jelly/'"],
  ["face: './얼굴/'", "face: 'face/'"],
  ["'로고_먹.svg'", "'logo-ink.svg'"],
], '자료.js')); files.push('data.js');
put('app.js', read('앱.js')); files.push('app.js');
put('demo.js', read('보기.js')); files.push('demo.js');

const html = read('앱.html');
const bodyIn = html.slice(html.indexOf('>', html.indexOf('<body')) + 1, html.lastIndexOf('</body>'))
  .replace(/<script src="\.\/[^"]+"><\/script>\s*/g, '');
const page = `<title>워크스페이스 젤리 유리 시안</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="icon" href="data:,">
<link rel="stylesheet" href="app.css">
<link rel="stylesheet" href="demo.css">
${bodyIn.trim()}
<script>window.WS_DEMO = 1; window.WS_DEMO_A = { was: 'now/', ref: 'ref/' };</script>
<script src="data.js"></script>
<script src="app.js"></script>
<script src="demo.js"></script>
`;
put('index.html', page);

// 남은 옛 자리가 있으면 멈춘다
for (const f of ['index.html', 'app.css', 'data.js', 'app.js']) {
  const s = fs.readFileSync(path.join(OUT, f), 'utf8');
  const bad = s.match(/(['"(])\.\.\/[^'")]*/g) || [];
  if (bad.length) throw new Error(`${f}에 옛 자리가 남았어요: ${bad.slice(0, 3).join(', ')}`);
}
let total = 0;
for (const f of files) total += fs.statSync(path.join(OUT, f)).size;
fs.writeFileSync(path.join(OUT, '_files.json'), JSON.stringify(Object.fromEntries(files.map(f => [f, path.join(OUT, f).replace(/\\/g, '/')])), null, 1));
console.log(`묶음: ${OUT}\n파일 ${files.length + 1}개, ${(total / 1048576).toFixed(1)}MB (index.html 빼고)`);
