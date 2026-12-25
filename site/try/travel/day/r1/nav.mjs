/* 뒤로 가기. 장면과 종이를 하나 펼 때마다 이름을 하나 쌓고, 뒤로 가면 하나씩 되돌린다.
   화면 안의 「이전」과 닫기도 같은 길을 지나므로 휴대폰의 뒤로 가기와 늘 똑같이 움직인다.
   쌓인 이름(trail)이 언제나 맞는 쪽이고, 브라우저의 방문 기록은 sync가 뒤따라 맞춘다 */
const undo = {};
export const trail = [];
let at = history.state?.step ?? 0, moving = false, timer = 0;

/* 되돌리는 법을 이름마다 하나씩 적어 둔다. 새로 고친 뒤에는 이름만 보고 되돌릴 수 있어야 한다.
   여럿을 한꺼번에 되돌릴 때는 마지막 것만 more가 거짓이라 그때만 움직임을 보인다 */
export const teach = (name, fn) => { undo[name] = fn; };
export const has = name => trail.includes(name);

function sync() {
  if (moving) return;
  while (at < trail.length) { at += 1; history.pushState({ step: at }, ''); }
  if (at === trail.length) return;
  moving = true;
  history.go(trail.length - at);
  /* 되돌아갈 기록이 없는 창에서는 아무 소식이 오지 않는다. 지금 자리의 번호만 고친다 */
  clearTimeout(timer);
  timer = setTimeout(() => { moving = false; at = trail.length; history.replaceState({ step: at }, ''); }, 900);
}
function fall(to) {
  while (trail.length > to) {
    const name = trail.pop();
    undo[name]?.(trail.length > to);
  }
}
export function push(name) { trail.push(name); sync(); }
export function back() {
  if (!trail.length) return;
  fall(trail.length - 1);
  sync();
}
/* 되돌리는 움직임 없이 이름만 걷어 낸다. 이미 다른 화면으로 넘어갔을 때 쓴다 */
export function forget(name) {
  const i = trail.lastIndexOf(name);
  if (i < 0) return;
  trail.splice(i, 1);
  sync();
}
export function restore(names) {
  at = history.state?.step ?? 0;
  trail.splice(0, trail.length, ...names);
  sync();
}
/* 처음부터 다시 할 때 */
export function clear() { trail.length = 0; sync(); }

addEventListener('popstate', e => {
  if (location.hash.startsWith('#day=')) return;
  at = e.state?.step ?? 0;
  if (moving) { moving = false; clearTimeout(timer); sync(); return; }
  /* 앞으로 가기로는 지운 장면을 되살리지 않는다. 있던 자리로 돌아온다 */
  if (at < trail.length) fall(at);
  sync();
});
/* 받은 하루처럼 새 주소로 들어왔을 때. 펴 둔 종이는 닫고, 주소에 담긴 것을 걷어 내고, 그 자리를 맨 처음으로 삼는다 */
export function land() {
  for (const name of trail.splice(0).reverse()) if (name === 'sheet') undo.sheet(true);
  at = 0;
  history.replaceState({ step: 0 }, '', location.pathname + location.search);
}
