/* 단추를 두 번 누르는 버릇이 있는 분의 둘째 누름은 첫 누름이 향한 바로 그것에게만 간다. 한 장 화면과 사장님 업무실이 함께 쓴다.
 * 한 번 누르면 창이 열리거나 줄이 올라와, 곧바로 또 누르면 방금 온 다른 것이 눌린다. 그래서 연 창이 바로 닫히고, 다음 물음을 못 보고 건너뛰고,
 * 동의 칸이 저절로 눌리고, 고른 답이 예시로 바뀌고, 아래 줄까지 지워지고, 저장본을 버릴지 묻는 창이 읽기도 전에 넘어갔다.
 * 다른 자리나 옆에 원래 있던 것을 누르거나, 그 사이에 글을 적거나 자판으로 자리를 옮긴 것은 그대로 받는다. */
const SOON = 600; // 밀리초
/** 같은 자리로 칠 거리(픽셀). 손가락은 같은 자리를 두 번 눌러도 조금 벌어진다. 사파리는 손가락 누름도 mouse라고 알려 기기로 가린다 */
const near = e => (e.pointerType === 'mouse' && !matchMedia('(pointer:coarse)').matches ? 8 : 28);
const PUSH = 'button,a,summary,[type=checkbox],[type=radio]';

/** where: 지금 묻고 있는 것을 나타내는 글. 같은 단추(다음, 확인)라도 묻는 것이 바뀌었으면 다른 것이다 */
export function dropSecondPress(where) {
  let last = null, drop = false;
  const hit = node => node?.closest('label')?.control || node?.closest(PUSH + ',input,select,textarea,[role=option]') || node;
  const first = node => hit(node) === last.el && where() === last.view; // 첫 누름이 향한 그것인가
  const stray = e => last && (e.repeat || e.timeStamp - last.at < SOON) && !first(e.target);
  const keep = e => { last = { el: hit(e.target), view: where(), at: e.timeStamp, key: e.key, x: e.clientX, y: e.clientY, near: near(e) }; };
  const stop = e => { e.preventDefault(); e.stopImmediatePropagation(); };
  const on = (type, act) => document.addEventListener(type, act, true);

  on('mousedown', e => { // 누르기 시작할 때 정해 뗄 때까지 지킨다. 여기서 거르면 적던 칸의 초점과 자판도 그대로 남는다
    drop = stray(e) && Math.hypot(e.clientX - last.x, e.clientY - last.y) < last.near && !first(document.elementFromPoint(last.x, last.y));
    if (drop) stop(e);
  });
  on('click', e => {
    if (!e.isTrusted || !e.detail) return; // 자판이나 코드가 누른 것
    if (drop) { drop = false; stop(e); } else keep(e);
  });
  on('keydown', e => {
    if (e.key !== 'Enter' && !(e.key === ' ' && hit(e.target).matches(PUSH))) last = null;
    else if (last?.key === e.key && stray(e)) stop(e);
    else keep(e);
  });
  on('input', e => { if (e.inputType) last = null; });
}
