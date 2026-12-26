// 휴대폰의 뒤로 가기. 열린 것을 하나씩 닫고, 첫 화면에서만 앱을 나간다.
// 안으로 한 단계 들어갈 때마다 방문 기록에 한 칸을 쌓고, 화면의 단추로 닫으면 그만큼 되돌린다. 주소는 바뀌지 않는다.
const LOST_MS = 3000; // 스스로 되돌린 것이 이 안에 오지 않으면 기다리지 않는다

export function createBack(app) {
  const { history } = window;
  /** 지금 들어와 있는 깊이. 방이 한 단계, 이끄는 숨과 끝 화면이 또 한 단계, 메뉴나 시트가 또 한 단계다 */
  const depth = () => Number(app.view !== 'home') + Number(app.view === 'session' || app.view === 'done') + Number(Boolean(app.menus.open || app.sheets.open));
  const stacked = () => Number(history.state?.calm) || 0;
  let asked = false;
  let aim = null; // 스스로 되돌아가는 중인 깊이
  let lost = 0;

  function settle() {
    if (aim !== null && performance.now() < lost) return; // 되돌리는 중에 쌓으면 뒤섞인다. 끝나면 다시 맞춘다
    const want = depth();
    try {
      for (let n = stacked(); n < want; n += 1) history.pushState({ ...history.state, calm: n + 1 }, '');
      if (stacked() > want) { aim = want; lost = performance.now() + LOST_MS; history.go(want - stacked()); }
    } catch (_) { /* 방문 기록을 못 쓰는 환경 */ }
  }
  /** 메뉴에서 시트로 넘어가듯 한 번에 닫고 여는 일이 있어, 하던 일이 끝난 뒤에 한 번만 맞춘다 */
  function sync() {
    if (asked) return;
    asked = true;
    queueMicrotask(() => { asked = false; settle(); });
  }

  window.addEventListener('popstate', () => {
    const own = stacked() === aim; // 그사이 손님도 뒤로 갔으면 더 깊이 되돌아와 있다
    aim = null;
    if (!own && depth() > stacked()) {
      if (app.menus.open) app.menus.hide({ restoreFocus: true }); else if (app.sheets.open) app.sheets.close();
      // 사파리는 손님이 누르지 않고 쌓인 칸을 뒤로 가기에서 건너뛴다. 쉬다 보니 저절로 이끌기 시작한 숨에서 밀면 고르는 화면을 지나 첫 화면 칸에 닿는다.
      // 그 자리에 칸을 다시 쌓으면 그것도 건너뛰어 다음번에는 앱을 나가 버리므로, 데려간 깊이까지 물러난다
      if (depth() > stacked()) app.goBack(stacked());
    }
    sync();
  });
  sync();
  return { sync };
}
