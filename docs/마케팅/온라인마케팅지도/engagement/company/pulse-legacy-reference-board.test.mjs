// 옛 체험 취향 보드(12-06): 세로 그림이 하나도 없는 참고 보드는 칸도 16:9다. 체험 예시가 도담중공업(16:9 기업 영상)으로 바뀌며
// 9:16 칸 가운데에 가로 그림이 작게 떠 위가 비었다. 세로 그림 판정은 app.mjs FIT_BOXES의 .is-portrait(pulse-client-review-fixes가 지킨다)를 그대로 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const css=readFileSync(new URL('./public/pulse-app/film-legacy.css',import.meta.url),'utf8');
const demo=readFileSync(new URL('./public/pulse-app/demo.mjs',import.meta.url),'utf8');

test('옛 체험 취향 보드: 세로 그림이 없는 참고 보드는 16:9 칸, 세로 그림이 든 보드는 9:16 칸 그대로',()=>{
  const tall='.sx-shell[data-tab=direction] .reference-media{aspect-ratio:9/16;',wide='.sx-shell[data-tab=direction] .reference-grid:not(:has(.is-portrait)) .reference-media{aspect-ratio:16/9}';
  assert.ok(css.includes(tall),'세로 그림 보드의 칸은 9:16');
  assert.ok(css.includes(wide),'세로 그림이 하나도 없으면 16:9');
  assert.ok(css.indexOf(wide)>css.indexOf(tall),'9:16 규칙 뒤에 선다');
  assert.match(demo,/asset\(11,'w-dodam'\),asset\(12,'sheet-dodam-04'\),asset\(13,'sheet-dodam-06'\)/,'체험 보드의 참고 그림 셋은 도담중공업의 가로 장면');
});
