/* 시안을 보는 사람용 작은 막대(공개 꼴에는 넣지 않는다): 판 바꾸기, 처음 들어온 것처럼 다시, 움직임 줄이기로 보기.
   주소에 ?bare를 붙이면 숨는다(캡처용). */
(() => {
  const q = new URLSearchParams(location.search);
  if (q.has('bare')) return;
  const parts = location.pathname.split('/'), file = parts.pop(), v = decodeURIComponent(parts.pop() || '');
  const NAME = { A: '걷는 한 사람', B: '다섯 모습', C: '다섯 장면' };
  const st = document.createElement('style');
  st.textContent = `.sian-bar{position:fixed;z-index:90;left:50%;bottom:14px;transform:translateX(-50%);display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:4px;max-width:calc(100vw - 20px);padding:5px;border-radius:999px;background:rgba(20,20,22,.86);color:#fff;font:600 12px/1 'SYNK Sans','SUIT','Malgun Gothic',sans-serif;box-shadow:0 10px 30px -12px rgba(0,0,0,.6);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px)}
.sian-bar span{padding:0 8px;opacity:.6}.sian-bar a,.sian-bar button{color:#fff;font:inherit;background:none;border:0;padding:8px 11px;border-radius:999px;cursor:pointer;text-decoration:none}
.sian-bar a[aria-current="true"]{background:#fff;color:#111}.sian-bar a:hover,.sian-bar button:hover{background:rgba(255,255,255,.14)}.sian-bar a[aria-current="true"]:hover{background:#fff}`;
  document.head.appendChild(st);
  const bar = document.createElement('div');
  bar.className = 'sian-bar';
  bar.setAttribute('role', 'navigation');
  bar.setAttribute('aria-label', '시안 고르기');
  bar.innerHTML = '<span>시안</span>' + Object.keys(NAME).map(x => `<a href="../${x}/${file}"${x === v ? ' aria-current="true"' : ''}>${x} ${NAME[x]}</a>`).join('') +
    '<button type="button" data-re>처음 들어온 것처럼 다시</button>' + (q.has('still') ? `<a href="${file}">움직임 켜기</a>` : `<a href="${file}?still">움직임 줄이기</a>`);
  bar.querySelector('[data-re]').addEventListener('click', () => {
    try { ['synk-loop-a', 'synk-loop-b', 'synk-loop-c'].forEach(k => sessionStorage.removeItem(k)); } catch (e) { /* 저장소가 막혔으면 그냥 다시 연다 */ }
    location.href = `${file}?lap=1`;
  });
  document.body.appendChild(bar);
})();
