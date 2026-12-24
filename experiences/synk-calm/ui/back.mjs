// 휴대폰의 뒤로 가기. 열린 것을 하나씩 닫고, 첫 화면에서만 앱을 나간다.
// 안으로 한 단계 들어갈 때마다 방문 기록에 한 칸을 쌓고, 화면의 단추로 닫으면 그만큼 되돌린다. 주소는 바뀌지 않는다.
const WAIT_MS = 700; // 스스로 되돌린 것이 끝나기를 기다리는 시간

export function createBack(app) {
  const { history } = window;
  /** 지금 들어와 있는 깊이. 세션과 끝 화면이 한 단계, 메뉴나 시트가 또 한 단계다 */
  const depth = () => Number(app.view !== 'home') + Number(Boolean(app.menus.open || app.sheets.open));
  const stacked = () => Number(history.state?.calm) || 0;
  let asked = false;
  let mine = 0; // 이때까지 오는 되돌림은 스스로 부른 것이다

  function settle() {
    if (performance.now() < mine) return; // 되돌리는 중에 쌓으면 뒤섞인다. 끝나면 다시 맞춘다
    const want = depth();
    try {
      for (let n = stacked(); n < want; n += 1) history.pushState({ ...history.state, calm: n + 1 }, '');
      if (stacked() > want) { mine = performance.now() + WAIT_MS; history.go(want - stacked()); }
    } catch (_) { /* 방문 기록을 못 쓰는 환경 */ }
  }
  /** 메뉴에서 시트로 넘어가듯 한 번에 닫고 여는 일이 있어, 하던 일이 끝난 뒤에 한 번만 맞춘다 */
  function sync() {
    if (asked) return;
    asked = true;
    queueMicrotask(() => { asked = false; settle(); });
  }

  window.addEventListener('popstate', () => {
    const own = performance.now() < mine;
    mine = 0;
    if (!own && depth() > stacked()) {
      if (app.menus.open) app.menus.hide({ restoreFocus: true }); else if (app.sheets.open) app.sheets.close();
      if (depth() > stacked()) app.goHome();
    }
    sync();
  });
  sync();
  return { sync };
}
