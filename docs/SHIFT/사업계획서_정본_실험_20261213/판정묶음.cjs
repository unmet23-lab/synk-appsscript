'use strict';
// 결과 열두 개에서 가게 이름을 가리고 과제마다 세 결과의 순서를 섞어 판정 묶음(판정/묶음.txt)을 만든다.
// 열쇠(어느 라벨이 어느 정본인지)는 판정/열쇠.json에만 남기고 묶음에는 넣지 않는다.
// 판정자에게는 판정지시.txt와 묶음만 준다.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const 바탕 = __dirname;
const 읽기 = f => fs.readFileSync(path.join(바탕, f), 'utf8').trim();
const 가리기 = s => s.replace(/월목\s?로스터리|월목/g, '○○');
const 라벨 = ['가', '나', '다'];
const 열쇠 = {};
const 조각 = [];

const 사실1 = 가리기(읽기('정본_C.txt')).replace('## 사업계획서 정본', '## 가게 1 사실표(가상, 이름은 ○○로 가림)');
조각.push(사실1, 읽기('가게2_사실표.txt'));

for (const t of [1, 2, 3, 4]) {
  // 섞는 순서는 과제 번호로 정해지는 해시로 고른다(다시 돌려도 같은 열쇠)
  const 순서 = ['A', 'B', 'C'].map(c => ({ c, k: crypto.createHash('sha256').update(`정본실험-${t}-${c}`).digest('hex') }))
    .sort((x, y) => x.k.localeCompare(y.k)).map(x => x.c);
  열쇠[t] = {};
  조각.push(`# 과제 ${t}\n\n${읽기(`과제_${t}.txt`).replace('## 할 일', '## 이 과제에서 AI에게 시킨 일')}`);
  순서.forEach((c, i) => {
    열쇠[t][라벨[i]] = c;
    const 글 = 읽기(path.join('결과', `${c}_${t}.txt`));
    if (!글) throw new Error(`빈 결과: ${c}_${t}`);
    조각.push(`## 과제 ${t}의 결과 ${라벨[i]}\n\n${가리기(글)}`);
  });
}

fs.mkdirSync(path.join(바탕, '판정'), { recursive: true });
fs.writeFileSync(path.join(바탕, '판정', '묶음.txt'), 조각.join('\n\n') + '\n');
fs.writeFileSync(path.join(바탕, '판정', '열쇠.json'), JSON.stringify(열쇠, null, 1) + '\n');
console.log('묶음', Buffer.byteLength(조각.join('\n\n')), '바이트');
