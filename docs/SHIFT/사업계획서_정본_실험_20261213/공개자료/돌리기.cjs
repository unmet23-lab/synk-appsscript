'use strict';
// 공개 자료 실험: 가게 둘의 공개 자료 묶음(흔적_<가게>.txt)에서 네온이 정본 초안을 뽑는다(뽑기지시.txt).
// 결과/<가게>.json에 답의 JSON만 남긴다. 정본_한줌곡간.txt와 ../정본_C.txt는 판정 때 쓰는 참값이라 네온에게 주지 않는다.
// 사용(공용 작업본에서): node docs/SHIFT/사업계획서_정본_실험_20261213/공개자료/돌리기.cjs <저장소 경로>
// 이미 있는 결과는 건너뛴다. 다시 돌리려면 결과 파일을 지운다.
const fs = require('fs');
const path = require('path');
const { 묻기, JSON뽑기, 차례로 } = require('../네온.cjs');

const 바탕 = __dirname;
const 저장소 = process.argv[2];
if (!저장소) throw new Error('저장소 경로가 필요하다');
const 읽기 = f => fs.readFileSync(path.join(바탕, f), 'utf8').replace(/\r\n/g, '\n').trim();
fs.mkdirSync(path.join(바탕, '결과'), { recursive: true });

(async () => {
  const 일 = ['월목', '한줌곡간'].map(g => async () => {
    const out = path.join(바탕, '결과', `${g}.json`);
    if (fs.existsSync(out)) return { g, 건너뜀: true };
    const r = await 묻기(저장소, `${읽기('뽑기지시.txt')}\n\n${읽기(`흔적_${g}.txt`)}\n`, `뽑기_${g}`);
    if (!r.글) return { g, code: r.code, err: r.err };
    let 값;
    try { 값 = JSON뽑기(r.글); } catch { fs.writeFileSync(out.replace(/\.json$/, '.txt'), r.글 + '\n'); return { g, 초: r.초, 오류: 'JSON 아님, txt로 남김' }; }
    fs.writeFileSync(out, JSON.stringify(값, null, 2) + '\n');
    return { g, 초: r.초, 칸: (값.칸 || []).length };
  });
  for (const r of await 차례로(일, 2)) console.log(JSON.stringify(r));
  console.log('끝');
})();
