/* 못 드시는 것. 고르면 그 재료가 대표 음식에 든 식당은 처음부터 고르지 않는다 */
import { S, make, sound } from '../stage.mjs';
import { HAS } from '../core/words.mjs';
import { say, sync } from '../mind.mjs';
import { ask } from '../scene/ask.mjs';
import { scene } from '../scene/index.mjs';
import { sheet, act } from './sheet.mjs';

function avoid() {
  const before = JSON.stringify(S.t.avoid), said = make('p', '', '대표 음식에 든 재료를 보고 뺍니다. 알레르기가 있으면 가게에 꼭 확인하세요.');
  const it = sheet({
    name: 'avoid', head: '못 드시는 것을', light: '골라 주세요', foot: [act('이렇게 하기', 'main', () => it.close()), said],
    onclose() {
      if (JSON.stringify(S.t.avoid) === before) return;
      if (S.scene === 'day') { scene.fix({ fix: {} }); return; }
      if (S.scene === 'ask') ask.refresh();
    },
  }), list = make('div', 'words');
  for (const [k, text] of Object.entries(HAS)) {
    const b = make('button', '', text);
    b.setAttribute('aria-pressed', !!S.t.avoid[k]);
    b.onclick = () => {
      const on = !S.t.avoid[k];
      say.never(k, on);
      sync();
      b.setAttribute('aria-pressed', on);
      sound.wake();
      sound.tok(on ? .8 : .4);
    };
    list.append(b);
  }
  it.body.append(list);
}
Object.assign(scene, { avoid });
