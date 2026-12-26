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
  if (next) next.addEventListener("click", function (e) {
    goingNext = !!e.target.closest("a") && !e.defaultPrevented;
  });
  window.addEventListener("pageshow", function () { goingNext = false; });

  var mailLinks = document.querySelectorAll("a[href^='mailto:']");
  for (var i = 0; i < mailLinks.length; i++) {
    mailLinks[i].target = "_blank";
    mailLinks[i].rel = "noopener noreferrer";
  }
})();
