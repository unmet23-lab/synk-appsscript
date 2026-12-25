// 아이폰의 무음 스위치가 켜져 있어도 소리가 나게 한다(숨을 소리로 이끄는 화면이라서)
try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* 지원하지 않는 기기 */ }
// 첫 쪽에서 들어왔을 때만 왼쪽 위 로고 앞에 돌아가는 화살표를 붙인다
if (parent !== self) {
  const bar = document.querySelector('.top'), b = document.createElement('button'); b.type = 'button'; b.className = 'back'; b.setAttribute('aria-label', '처음 화면으로 돌아가기');
  b.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>'; bar.prepend(b); bar.classList.add('has-back');
  const go = () => parent.postMessage('calm-home', '*'); bar.addEventListener('click', go); addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.dataset.view === 'home') go(); });
}
