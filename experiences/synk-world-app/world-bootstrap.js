// Run before the module shell without requiring inline-script CSP permission.
window.__SYNK_WORLD_CONNECTED__ = true;
window.__SYNK_WORLD_CONFIG__ = JSON.parse(document.getElementById('synk-world-config').textContent);
window.__synkOpeningSafetyTimer = setTimeout(function () {
  document.getElementById('synk-opening-cover')?.remove();
}, 5000);

// 첫 화면을 여는 동안 파일 하나를 못 받으면 브라우저는 모듈 전체를 버리고 다시 받지 않는다. 그때도 도는 자리는 모듈 밖의 이 파일뿐이라 여기서 지킨다.
// 처음 한 번은 스스로 다시 열고, 또 놓치면 「불러오고 있어요」 자리에 안내와 단추를 보인다. 실패 신호가 왔을 때만 움직이고 시간은 재지 않는다(느린 연결은 실패가 아니다).
// PC 앱 창의 보안 정책이 문서 안에 적은 스크립트를 막아서 home.html에 바로 적지 않고, 늘 받는 이 파일에 둔다(요청 수도 그대로다).
// 이 파일을 놓친 판은 app-shell.mjs가 설정을 문서에서 직접 읽어 잇는다.
(function () {
  var KEY = 'synk.world.reopened.v1';
  // 글은 brand-opening/world-strings.mjs의 home.entryError · account.reconnect와 같다(qa/world-reopen.test.mjs가 대조한다).
  var TEXT = {
    ko: ['SYNK LEVEL을 열지 못했어요. 「다시 불러오기」를 눌러 주세요.', '다시 불러오기'],
    en: ['Couldn’t open SYNK LEVEL. Tap “Load again” to try once more.', 'Load again'],
    mn: ['SYNK LEVEL-ийг нээж чадсангүй. «Дахин ачаалах» дээр дарна уу.', 'Дахин ачаалах']
  };
  var failed = false, timer = 0;
  // 주소 → 이 기기에서 고른 언어 → 기기 언어 → 한국어(world-lang.mjs와 같은 규칙).
  function language() {
    var picked = null;
    try { picked = new URLSearchParams(location.search).get('lang'); } catch (error) { /* 다음 자리를 본다 */ }
    if (picked === 'ko' || picked === 'en' || picked === 'mn') return picked;
    try { picked = localStorage.getItem('synk.world.lang'); } catch (error) { /* 다음 자리를 본다 */ }
    if (picked === 'ko' || picked === 'en' || picked === 'mn') return picked;
    var tags = navigator.languages || [navigator.language];
    for (var i = 0; i < tags.length; i++) {
      var parts = String(tags[i] || '').toLowerCase().split(/[-_]/);
      if (parts[0] === 'ko' || parts[0] === 'en') return parts[0];
      if ((parts[0] === 'mn' || parts[0] === 'khk') && parts.indexOf('mong') < 0 && parts.indexOf('cn') < 0) return 'mn';
    }
    return 'ko';
  }
  function notice() {
    var box = document.querySelector('.home-entry-status');
    if (!box || box.querySelector('button')) return;
    var lang = language(), line = box.querySelector('p'), button = document.createElement('button');
    box.classList.add('is-missed');
    line.lang = lang; line.textContent = TEXT[lang][0];
    button.type = 'button'; button.lang = lang; button.textContent = TEXT[lang][1];
    button.addEventListener('click', function () { location.reload(); });
    box.append(button);
  }
  // 스스로 다시 연 적이 없을 때만 참. 표시를 남기지 못하면 고리에 빠질 수 있으니 스스로 열지 않는다.
  function firstMiss() {
    try {
      if (sessionStorage.getItem(KEY)) return false;
      sessionStorage.setItem(KEY, '1');
      return sessionStorage.getItem(KEY) === '1';
    } catch (error) { return false; }
  }
  function miss() {
    if (failed) return;
    failed = true;
    document.getElementById('synk-opening-cover')?.remove();
    // 인터넷이 끊긴 채 다시 열면 이 화면마저 브라우저 오류 쪽으로 바뀐다. 그때는 바로 단추를 보인다.
    if (navigator.onLine === false || !firstMiss()) { notice(); return; }
    timer = setTimeout(function () { location.reload(); }, 1200);
  }
  // 학생이 그 사이 다른 쪽으로 떠났으면 붙잡지 않고, 돌아온 문서에는 단추를 보인다.
  window.addEventListener('pagehide', function () { clearTimeout(timer); });
  window.addEventListener('pageshow', function (event) { if (event.persisted && failed) notice(); });
  // 껍데기 모듈이나 그 아래 파일을 놓치면 그 <script>에 error가 온다(올라오지 않는 신호라 잡는 단계에서 듣는다).
  document.addEventListener('error', function (event) {
    var node = event.target;
    if (node && node.tagName === 'SCRIPT' && node.type === 'module' && /\/app-shell\.mjs(?:\?|$)/.test(node.src)) miss();
  }, true);
  // 껍데기가 뒤이어 부르는 첫 화면 모듈(home.mjs)은 app-shell.mjs가 알린다. 표시는 첫 화면이 모두 선 뒤에만 지운다.
  window.__synkWorldOpen = {
    miss: miss,
    done: function () { try { sessionStorage.removeItem(KEY); } catch (error) { /* 다음에도 단추는 보인다 */ } }
  };
})();
