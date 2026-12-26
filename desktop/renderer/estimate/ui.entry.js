(function () {
  'use strict';

  // @include ui/format-and-forms.js

  function mountApp() {
    var root = document.getElementById('estimate-root');
    if (!root) return;

    var hasLiveApi = Boolean(window.solioEstimate);
    var hasPortableDemo = !hasLiveApi && Boolean(window.solioEstimateDemo);
    var api = hasLiveApi ? window.solioEstimate : (hasPortableDemo ? window.solioEstimateDemo : null);
    if (!api) {
      clearNode(root);
      var unavailableWrap = el('div', 'app-fail');
      unavailableWrap.appendChild(el('p', '', '견적 비서를 열지 못했습니다. 솔리오에서 다시 열어 주세요.'));
      root.appendChild(unavailableWrap);
      return;
    }

    // @include ui/shell.js
    // @include ui/original-mail.js
    // @include ui/data.js
    // @include ui/actions-and-tabs.js
    // @include ui/inbox.js
    // @include ui/connections.js
    // @include ui/quote-jobs.js
    // @include ui/quote-editor.js
    // @include ui/quote-history.js
    // @include ui/handoff.js
    // @include ui/view-helpers.js
    // @include ui/commands-and-keys.js
    // @include ui/own-copies.js

    renderBoxConnectHeaderAndButtons();
    renderBoxConnectBody();
    renderJobForm();
    renderDataRegions();
    document.addEventListener('keydown', onGlobalKey);
    if (hasLiveApi) noteOwnCopies();
    // 단추에 초점을 둔 채 Enter를 길게 누르면 다시 그려진 같은 자리 단추가 거듭 눌리므로, 단추에서는 자동 반복 Enter를 받지 않는다
    document.addEventListener('keydown', function (e) {
      if (e.repeat && e.key === 'Enter' && e.target && e.target.closest && e.target.closest('button')) e.preventDefault();
    }, true);
    if (narrowMq) {
      var onNarrowChange = function () { updateSheetNav(); };
      if (typeof narrowMq.addEventListener === 'function') narrowMq.addEventListener('change', onNarrowChange);
      else if (typeof narrowMq.addListener === 'function') narrowMq.addListener(onNarrowChange);
    }

    if (typeof api.onChanged === 'function') {
      api.onChanged(function (incoming) {
        if (incoming && typeof incoming === 'object') {
          if (incoming.ok === true && incoming.data) {
            applyIncomingData(incoming.data);
            return;
          }
          if (
            Array.isArray(incoming.threads) ||
            Array.isArray(incoming.boxes) ||
            Array.isArray(incoming.quotes) ||
            Array.isArray(incoming.handoffs)
          ) {
            applyIncomingData(incoming);
            return;
          }
        }
        loadSnapshotQuietly();
      });
    }

    loadSnapshotQuietly();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountApp);
  } else {
    mountApp();
  }
})();
