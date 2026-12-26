/* 단추를 두 번 누르는 버릇이 있는 분의 둘째 누름을 거른다. 한 장 화면과 사장님 업무실이 함께 쓴다.
 * 한 번 누르면 창이 열리거나 화면이 움직여, 곧바로 또 누른 손끝에 방금 온 다른 것이 닿는다. 그래서 연 창이 바로 닫히고, 다음 물음을 못 보고 건너뛰고,
 * 동의 칸이 저절로 눌리고, 고른 답이 예시로 바뀌고, 저장본을 버릴지 묻는 창이 읽기도 전에 넘어갔다.
 * 같은 단추를 거듭 누르는 것, 다른 자리나 옆에 원래 있던 것을 이어 누르는 것, 그 사이에 글을 적은 것은 그대로 받는다. */
const SOON = 600; // 밀리초
/** 같은 자리로 칠 거리(픽셀). 손가락은 같은 자리를 두 번 눌러도 조금 벌어진다. 사파리는 손가락 누름도 mouse라고 알려 기기로 가린다 */
const near = e => (e.pointerType === 'mouse' && !matchMedia('(pointer:coarse)').matches ? 8 : 28);

/** where: 지금 어느 화면인지 나타내는 글. 이름이 같은 단추(다음)라도 화면이 바뀌었으면 다른 것이다 */
export function dropSecondPress(where = () => location.hash) {
  let last = null;
  const what = at => {
    const el = at?.closest('label')?.control || at?.closest('button,a,input,select,textarea,summary,[role=option]') || at;
    return [where(), el?.tagName, el?.id, el?.textContent.trim().slice(0, 60)].join(' ');
  };
  const press = e => {
    if (!e.isTrusted || !e.detail) return; // 키보드나 코드가 누른 것
    const now = what(e.target);
    if (last && now !== last.what && e.timeStamp - last.at < SOON && Math.hypot(e.clientX - last.x, e.clientY - last.y) < last.near
      && what(document.elementFromPoint(last.x, last.y)) !== last.what) { // 앞서 누른 것이 그 자리에 그대로 있으면 옆의 것을 이어 누르신 것이다
      e.preventDefault(); e.stopImmediatePropagation();
    } else if (e.type === 'click') {
      last = { what: now, at: e.timeStamp, x: e.clientX, y: e.clientY, near: near(e) };
    }
  };
  for (const type of ['mousedown', 'click']) document.addEventListener(type, press, true); // mousedown까지 거르면 적던 칸의 초점과 자판이 그대로 남는다
  document.addEventListener('input', e => { if (e.inputType) last = null; }, true);
}
