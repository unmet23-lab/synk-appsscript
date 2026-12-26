(function () {
  "use strict";

  var fields = [document.getElementById("trial-first"), document.getElementById("trial-again")];
  var next = document.querySelector(".trial-links");
  var goingNext = false;

  // 적은 글은 어디에도 저장하지 않으므로, 적다가 창을 닫으면 브라우저가 한 번 묻는다. 체험 끝의 다음 단추로 갈 때는 묻지 않는다
  window.addEventListener("beforeunload", function (e) {
    var written = fields.some(function (field) { return field && field.value.trim(); });
    if (goingNext || !written) return;
    e.preventDefault();
    e.returnValue = "";
  });
  // 새 탭으로 열면 이 화면은 그대로 남으므로 계속 지킨다. 같은 탭에서 떠나려다 멈춘 뒤에도 다시 지킨다
  if (next) next.addEventListener("click", function (e) {
    if (!e.target.closest("a") || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    goingNext = true;
    window.setTimeout(function () { goingNext = false; }, 1000);
  });
  window.addEventListener("pageshow", function () { goingNext = false; });

  var mailLinks = document.querySelectorAll("a[href^='mailto:']");
  for (var i = 0; i < mailLinks.length; i++) {
    mailLinks[i].target = "_blank";
    mailLinks[i].rel = "noopener noreferrer";
  }
})();
