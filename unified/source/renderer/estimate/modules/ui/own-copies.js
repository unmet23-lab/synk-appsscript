// 이 창에서 복사하거나 붙여 넣은 글은 새로 받은 문의가 아니다. 「오늘」의 「복사 받기」가 손님 글로 되읽지 않게 본체에 알린다.
// 본창에서는 solio-copy-ask.mjs의 noteOwnCopies가 같은 일을 한다. 2,000자가 넘는 글은 본체가 문의로 보지 않으므로 알리지 않는다.
function noteOwnCopies() {
  var clip = navigator.clipboard, write = clip && clip.writeText;
  function note(text) {
    if (typeof text !== 'string' || !text.trim() || text.length > 2000) return;
    Promise.resolve(api.action('ownCopy', { text: text })).catch(function () {});
  }
  document.addEventListener('copy', function () {
    var a = document.activeElement;
    var picked = a && typeof a.value === 'string' && typeof a.selectionStart === 'number' ? a.value.slice(a.selectionStart, a.selectionEnd) : '';
    note(picked || String(window.getSelection() || ''));
  }, true);
  document.addEventListener('paste', function (e) { note(e.clipboardData ? e.clipboardData.getData('text/plain') : ''); }, true);
  if (typeof write === 'function') clip.writeText = function (text) { note(String(text)); return write.call(clip, text); };
}
