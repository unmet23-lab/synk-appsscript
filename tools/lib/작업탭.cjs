'use strict';

// 가려진 탭의 그리기만 한 번 요청한다. 창을 복원하거나 다른 탭을 선택하지 않는다.
// 카본조사에서 함수 본문만 ego로 넘기므로 바깥 변수에 의존하지 않는다.
async function 작업탭그리기(page) {
  try {
    await page.cdp('Page.captureScreenshot', {
      format: 'jpeg', quality: 10,
      clip: { x: 0, y: 0, width: 8, height: 8, scale: 1 },
    }, { timeout: 1500 });
  } catch {
    // 이동 중이거나 캡처가 지원되지 않아도 실제 성공 여부는 기존 화면 확인 절차가 판정한다.
  }
}

module.exports = { 작업탭그리기 };
