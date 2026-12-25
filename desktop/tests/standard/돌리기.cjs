'use strict';
/* 상황을 골라 돌린다.  node desktop/tests/standard/돌리기.cjs [묶음] [상황 이름의 한 토막. 앞에 =를 붙이면 이름이 똑같은 것만]
   상황마다 폴더와 세상이 따로라 넷씩 나란히 돌린다 */
const {GROUPS, sweep} = require('./상황.cjs');
let finished = false; process.on('exit', () => { if (!finished) { console.log('실패 시험이 끝나지 않은 채 꺼짐'); process.exitCode = 1; } }); // 기다리는 일이 사라지면 Node는 말없이 0으로 끝난다. 그것을 통과로 보지 않는다
(async () => {
  const [, , only, part] = process.argv, t = Date.now(), groups = GROUPS.filter(g => !only || g[2] === only); let bad = 0, count = 0;
  for (const [title, set] of groups) {
    const list = Object.entries(set).filter(([n]) => !part || (part[0] === '=' ? n === part.slice(1) : n.includes(part))), out = new Array(list.length), took = []; let next = 0;
    if (!list.length) { console.log('실패 그런 상황이 없음: ' + part); bad++; continue; }
    await Promise.all(Array.from({length: 4}, async () => { while (next < list.length) { const i = next++, t0 = Date.now(); try { out[i] = await list[i][1](); } catch (e) { out[i] = ['터짐: ' + String(e.stack || e).slice(0, 700), false]; } took[i] = Date.now() - t0; } }));
    console.log('■ ' + title);
    list.forEach(([name], i) => { count++; if (!out[i][1]) bad++; console.log(`${out[i][1] ? '통과' : '실패'} ${name}: ${out[i][0]}${took[i] > 1500 ? ` (${(took[i] / 1000).toFixed(1)}초)` : ''}`); });
    console.log('');
  }
  sweep(); console.log(`${count}가지 가운데 실패 ${bad}, ${((Date.now() - t) / 1000).toFixed(1)}초`); finished = true; process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); finished = true; process.exit(2); });
