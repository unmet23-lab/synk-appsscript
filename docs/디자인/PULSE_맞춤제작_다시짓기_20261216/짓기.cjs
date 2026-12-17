// 맞춤 제작 다시짓기 시안(12-16): 캐스팅북 빌드본(site/index.html)의 03 구역과 01·02 끝 안내 칸을 새 시안으로 갈아 끼운
// 미리 보기 site/bespoke-draft.html을 만든다. 쓰는 법: node 짓기.cjs <캐스팅북 site 폴더>
const fs = require('node:fs'), path = require('node:path');
const site = path.resolve(process.argv[2] || path.join(__dirname, '../../마케팅/PULSE_AI모델_캐스팅_20260930/site'));
const here = __dirname, read = (n) => fs.readFileSync(path.join(here, n), 'utf8');
let h = fs.readFileSync(path.join(site, 'index.html'), 'utf8');

// 03 구역: 머리 주석부터 </section>까지
const a = h.indexOf('<!-- 03 브랜드 맞춤');
const g = h.indexOf('<section class="sec" id="guide"');
const end = h.lastIndexOf('</section>', g) + '</section>'.length;
if (a < 0 || g < 0 || end <= a) throw new Error('03 구역 경계를 찾지 못했다');
h = h.slice(0, a) + read('bz.html').trim() + h.slice(end);

// 01·02 끝의 큰 안내 칸(bes-bridge)을 조용한 한 줄로
const bridges = [
  '<a class="bz-bridge" href="#bespoke"><span>제품을 든 모델, 입체 캐릭터, 여러 언어로 말하는 대표님 영상을 맞춰 드립니다.</span><b>브랜드 맞춤 제작<i aria-hidden="true">→</i></b></a>',
  '<a class="bz-bridge" href="#bespoke"><span>포장과 굿즈, 스티커에 쓰는 입체 캐릭터를 받습니다.</span><b>마스코트 맞춤 제작<i aria-hidden="true">→</i></b></a>',
];
for (const line of bridges) {
  const s = h.indexOf('<div class="bes-bridge"');
  if (s < 0) throw new Error('안내 칸을 찾지 못했다');
  let i = s, depth = 0;
  const re = /<\/?div\b[^>]*>/g; re.lastIndex = s;
  for (let m; (m = re.exec(h));) { depth += m[0][1] === '/' ? -1 : 1; if (!depth) { i = re.lastIndex; break; } }
  h = h.slice(0, s) + line + h.slice(i);
}

// 옛 맞춤 제작 탭이 없어도 나머지 초기화가 이어지게(옮겨 심을 때는 옛 코드를 걷어 낸다)
h = h.replace('function jelly(bar, onPick) {', 'function jelly(bar, onPick) {\n    if (!bar) return { set() {}, by() { return null; } };');
// 문의 글: 옛 전문어 목록 대신 카본이 쓴 빈칸 틀(고른 제작이 첫 줄에 들어간다)
const oldInq = h.indexOf("'[브랜드 맞춤 전속 프로덕션 문의]',");
if (oldInq < 0) throw new Error('맞춤 제작 문의 글을 찾지 못했다');
const oldInqEnd = h.indexOf("].join('\\n')].join('\\n\\n');", oldInq);
if (oldInqEnd < 0) throw new Error('맞춤 제작 문의 글 끝을 찾지 못했다');
h = h.slice(0, oldInq) + [
  "'[브랜드 맞춤 제작 문의]',",
  "      `- 원하는 제작: ${window.__bzPick || ''}`,",
  "      '- 브랜드나 가게 이름과 제품: ',",
  "      '- 사용할 곳: ',",
  "      '- 원하는 시기: ',",
  "      '- 참고할 링크: ',",
  '    ',
].join('\n') + h.slice(oldInqEnd);
h = h.replace("if (state.inqMode === 'bespoke') return '[SYNK PULSE] 브랜드 맞춤 전속 프로덕션 문의';", "if (state.inqMode === 'bespoke') return '[SYNK PULSE] 브랜드 맞춤 제작 문의';");
h = h.replace('</head>', `<style>\n${read('bz.css')}\n</style>\n</head>`);
h = h.replace(/<\/body>(?![\s\S]*<\/body>)/, `<script>\n${read('bz.js')}\n</script>\n</body>`);
fs.writeFileSync(path.join(site, 'bespoke-draft.html'), h);
console.log('지음:', path.join(site, 'bespoke-draft.html'), Math.round(h.length / 1024) + 'KB');
