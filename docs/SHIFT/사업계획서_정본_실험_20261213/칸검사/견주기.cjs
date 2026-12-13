'use strict';
// 칸 검사 시범의 셈: 규칙 검사와 AI 검사를 정답과 견준다.
// 정답은 정본 A(브랜드 이름만 통과), 정본 C와 한줌곡간 정본(모두 통과)은 만든 뜻대로, 시험칸은 Fable 판정(판정/정답.json)으로 둔다.
// 사용: node 견주기.cjs   → 결과/견주기.json을 쓰고 표를 찍는다.
const fs = require('fs');
const path = require('path');

const 바탕 = __dirname;
const 읽기 = f => JSON.parse(fs.readFileSync(path.join(바탕, f), 'utf8'));
const 정답 = {
  A: Object.fromEntries(읽기('결과/규칙_A.json').map(x => [String(x.id), x.칸 === '브랜드 이름' ? '통과' : '얕음'])),
  C: Object.fromEntries(읽기('결과/규칙_C.json').map(x => [String(x.id), '통과'])),
  한줌곡간: Object.fromEntries(읽기('결과/규칙_한줌곡간.json').map(x => [String(x.id), '통과'])),
  시험칸: Object.fromEntries(읽기('판정/정답.json').map(x => [String(x.id), x.판정]))
};

function 세기(묶음, 도구) {
  const 답 = 읽기(`결과/${도구}_${묶음}.json`);
  const 셈 = { 수: 0, 맞음: 0, 얕은데통과: [], 구체적인데얕음: [] };
  for (const x of 답) {
    const id = String(x.id);
    const 참 = 정답[묶음][id];
    if (!참) continue;
    셈.수 += 1;
    if (x.판정 === 참) 셈.맞음 += 1;
    else if (참 === '얕음') 셈.얕은데통과.push(id);
    else 셈.구체적인데얕음.push(id);
  }
  return 셈;
}

const 결과 = {};
for (const 묶음 of Object.keys(정답)) {
  결과[묶음] = { 정답통과: Object.values(정답[묶음]).filter(v => v === '통과').length, 규칙: 세기(묶음, '규칙'), AI: 세기(묶음, 'AI') };
}
fs.writeFileSync(path.join(바탕, '결과', '견주기.json'), JSON.stringify(결과, null, 2) + '\n');
for (const [묶음, r] of Object.entries(결과)) {
  for (const 도구 of ['규칙', 'AI']) {
    const s = r[도구];
    console.log(`${묶음}\t${도구}\t맞음 ${s.맞음}/${s.수}\t얕은데 통과 ${s.얕은데통과.length}(${s.얕은데통과.join(',')})\t구체적인데 얕음 ${s.구체적인데얕음.length}(${s.구체적인데얕음.join(',')})`);
  }
}
