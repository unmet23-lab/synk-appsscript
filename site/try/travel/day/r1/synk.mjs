/* SYNK 앱들이 함께 쓰는 상자와 잇는 자리. synk.im에서는 /assets/me/me.js가 이 앱보다 먼저 와서 상자를 만들어 둔다.
   이 PC에서 열었거나 그 파일을 못 받았으면 상자가 없고, 그때도 앱은 똑같이 열린다.
   여기서는 하신 일을 이 앱의 낱말로 적기만 한다. 모두의 낱말로 바꾸는 표와, 다른 앱이 보아도 되는지는 상자가 쥐고 있다 */
import { SHORT } from './core/words.mjs';

const box = globalThis.SynkMe?.start('travel') ?? null;
/* 상자가 취향을 나누어 담는 칸. 걷기는 분위기이면서 관심이기도 하다 */
const PARTS = ['food', 'taste', 'topics'];
let was = null;

/* 소리와 움직임은 어느 앱에서든 마지막에 정하신 대로다. 상자가 없으면 이 앱에 적어 둔 것(own)을 따른다 */
export const loud = own => box ? !box.quiet() : own;
export const hear = on => box?.pick('sound', on);
export const still = () => box?.calm() === true;

/* 서울에서 보내실 날. 직접 고르셨을 때만 부른다 */
export const going = date => box?.pick('trip', date);

/* 하루를 다 짜셨다. words는 오늘 처음 고르신 낱말이라 한 번 본 것으로, 가고 싶다고 하신 동네는 한 번이어도 말씀으로 적는다 */
export function made(words, areas) {
  if (!box) return;
  if (words.length) for (const what of PARTS) box.did({ act: 'pick', what, pick: words });
  for (const a of areas) box.did({ act: 'save', spot: SHORT[a] });
}

/* 「늘 그래요」와 「늘 피해요」. now는 지금의 말씀 모두이고, 앞서 적은 것과 달라진 칸만 목록째 갈음한다.
   지우신 낱말(gone)이 든 칸도 다시 적는다. 그래야 전에 한 번 본 것이 다른 앱에서 되살아나지 않는다 */
export function told(now, gone = []) {
  if (box && was) {
    for (const what of PARTS) if (gone.includes(what) || String(now[what]) !== String(was[what])) box.pick(what, now[what]);
    for (const id of now.never) if (!was.never.includes(id)) box.did({ act: 'hide', pick: id });
    for (const id of was.never) if (!now.never.includes(id)) box.did({ act: 'show', pick: id });
  }
  was = now;
}
export function wipe(now) {
  box?.forget();
  was = now;
}

/* 다른 앱에서 알려 주신 것도 함께 쓰실지. 아직 여쭌 적이 없으면 null이라 켜고 끄는 줄도 보이지 않는다 */
export function sharing() {
  const on = box?.sharing() ?? null;
  if (on === null) return null;
  const w = box.words('ko');
  return { text: on ? w.on : w.off, label: on ? w.stop : w.join, turn: () => box.share(!on) };
}
