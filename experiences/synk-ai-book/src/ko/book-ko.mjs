// 1호 책 판매 쪽 한국어 판의 움직임. 결제 시트와 영수증은 book.mjs가 맡고, 여기서는 책 속 넘기기, 주간 글, 목차, 작업 폴더만 다룬다.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const narrow = matchMedia('(max-width:900px)');

/** 줄지어 있는 고르기 단추 하나: 누르기, 좌우와 위아래 키, 처음과 끝 키. */
function tabs(list, pick) {
  list.forEach((b, i) => {
    b.addEventListener('click', () => pick(i));
    b.addEventListener('keydown', (e) => {
      const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: list.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault(); e.stopPropagation();
      const n = (to + list.length) % list.length;
      pick(n); list[n].focus();
    });
  });
}
const mark = (list, i) => list.forEach((b, k) => { b.setAttribute('aria-selected', String(k === i)); b.tabIndex = k === i ? 0 : -1; });

/* ---------- 머리줄과 아래 띠 ---------- */
const top = $('[data-top]');
const bar = $('[data-bar]');
const heroBuy = $('[data-hero-buy]');
const buySec = $('#buy');
const links = $$('.top nav a').map((a) => [a, $(a.getAttribute('href'))]).filter(([, s]) => s);
function onScroll() {
  top.dataset.solid = scrollY > 12 ? '1' : '0';
  const past = heroBuy.getBoundingClientRect().bottom < 0;
  const r = buySec.getBoundingClientRect();
  bar.hidden = !(past && !(r.top < innerHeight - 120));
  let now = null;
  for (const [a, s] of links) if (s.getBoundingClientRect().top < innerHeight * .4) now = a;
  if (r.top < innerHeight * .4) now = null;
  for (const [a] of links) a.setAttribute('aria-current', String(a === now));
}
addEventListener('scroll', onScroll, { passive: true });
// 바깥에서 #buy 같은 주소로 바로 열면 글꼴이 들어오며 쪽 높이가 바뀐다. 손대기 전이면 그 자리를 다시 맞춘다
let touched = false;
['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((e) => addEventListener(e, () => { touched = true; }, { once: true, passive: true }));
document.fonts?.ready.then(() => { const to = location.hash.length > 1 && document.getElementById(location.hash.slice(1)); if (to && !touched) to.scrollIntoView(); });
addEventListener('resize', onScroll);
onScroll();

/* ---------- 책 속 ---------- */
const stage = $('[data-stage]');
const spreads = $$('.spread', stage);
const qTabs = $$('.peek-q button');
const answers = JSON.parse($('#peek-answers').textContent);
const answer = $('[data-answer]');
const nows = $$('[data-now]');
const toggle = $('[data-view-toggle]');
const at = { s: 0, side: 0 };
function paintPeek() {
  spreads.forEach((el, i) => { el.hidden = i !== at.s; el.dataset.side = String(at.side); });
  mark(qTabs, at.s);
  if (answer.textContent !== answers[at.s]) answer.textContent = answers[at.s];
  const k = at.s * 2 + 1;
  nows.forEach((n) => { n.textContent = narrow.matches ? String(k + at.side) : `${k}, ${k + 1}`; });
  const text = (stage.dataset.view || (narrow.matches ? 'text' : 'img')) === 'text';
  toggle.setAttribute('aria-pressed', String(text));
  // 다음에 볼 쪽을 미리 받아 넘길 때 비지 않게 한다
  const next = spreads[(at.s + 1) % spreads.length];
  if (next) $$('.pg-img', next).forEach((im) => { if (seen) im.loading = 'eager'; });
}
let seen = false;
function goSpread(s, side = 0) { at.s = (s + spreads.length) % spreads.length; at.side = side; seen = true; paintPeek(); }
function step(d) {
  if (!narrow.matches) return goSpread(at.s + d);
  const n = at.s * 2 + at.side + d;
  const all = spreads.length * 2;
  const k = (n + all) % all;
  goSpread(Math.floor(k / 2), k % 2);
}
tabs(qTabs, (i) => goSpread(i));
$$('[data-step]').forEach((b) => b.addEventListener('click', () => {
  step(Number(b.dataset.step));
  // 휴대폰 아래쪽 단추로 넘기면 새 쪽의 처음부터 읽게 올려 준다
  if (b.closest('.peek-more')) stage.scrollIntoView({ block: 'start', behavior: 'auto' });
}));
$('#peek').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight') { e.preventDefault(); step(1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
});
toggle.addEventListener('click', () => {
  const text = (stage.dataset.view || (narrow.matches ? 'text' : 'img')) === 'text';
  stage.dataset.view = text ? 'img' : 'text';
  paintPeek();
});
let touch = null;
stage.addEventListener('touchstart', (e) => { touch = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
stage.addEventListener('touchend', (e) => {
  if (!touch || (window.visualViewport && visualViewport.scale > 1.05)) return;
  const dx = e.changedTouches[0].clientX - touch[0], dy = e.changedTouches[0].clientY - touch[1];
  if (Math.abs(dx) > 56 && Math.abs(dy) < 44) step(dx < 0 ? 1 : -1);
}, { passive: true });
narrow.addEventListener('change', paintPeek);
paintPeek();
// 목차의 「미리보기」: 그 장에서 볼 수 있는 첫 쪽으로 간다
$$('[data-goto]').forEach((b) => b.addEventListener('click', () => {
  const s = spreads.findIndex((el) => $(`.pg[data-p="${b.dataset.goto}"]`, el));
  goSpread(s, Number($(`.pg[data-p="${b.dataset.goto}"]`, spreads[s]).dataset.side));
  $('#peek').scrollIntoView();
  qTabs[at.s].focus({ preventScroll: true });
}));

/* ---------- 이번 주 업데이트 ---------- */
const wTabs = $$('.issues button');
const issues = $$('.issue');
tabs(wTabs, (i) => {
  mark(wTabs, i);
  issues.forEach((el, k) => { el.hidden = k !== i; });
  const r = $('.weekly .body').getBoundingClientRect();
  if (narrow.matches || r.top < 0) $('.weekly .body').scrollIntoView();
});
// 매주 새 글 1년: 오늘 시작하면 언제까지 새 글이 오는지 적는다. 웹북이 알리는 날짜와 같은 셈이다(연 때부터 52 × 7일, 한국 날짜)
const today = $('[data-today]');
if (today) {
  const end = Object.fromEntries(new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(Date.now() + Number(today.dataset.days) * 864e5).map((x) => [x.type, x.value]));
  today.textContent = today.dataset.today.replace('{날짜}', `${end.year}년\u00a0${end.month}월\u00a0${end.day}일`);
  today.hidden = false;
}
$$('[data-copy]').forEach((b) => {
  const label = b.textContent;
  let t = 0;
  b.addEventListener('click', async () => {
    const pre = $('[data-prompt]', b.parentElement);
    let ok = true;
    try { await navigator.clipboard.writeText(pre.textContent); } catch {
      // 클립보드를 못 쓰는 창에서는 글을 골라 두어 바로 복사할 수 있게 한다
      const sel = getSelection(); sel.removeAllRanges(); const range = document.createRange(); range.selectNodeContents(pre); sel.addRange(range);
      try { ok = document.execCommand('copy'); } catch { ok = false; }
    }
    b.textContent = ok ? b.dataset.done : b.dataset.fail;
    b.toggleAttribute('data-on', ok);
    clearTimeout(t); t = setTimeout(() => { b.textContent = label; b.removeAttribute('data-on'); }, 2200);
  });
});

/* ---------- 때가 지나면 걷는 안내 ---------- */
$$('[data-until]').forEach((el) => { if (Date.now() >= Date.parse(el.dataset.until)) el.remove(); });

/* ---------- 작업 폴더 ---------- */
const files = $$('[data-kit] .kf>button');
const panel = (b) => $(`#${b.getAttribute('aria-controls')}`);
function openFile(b, toggleable) {
  const close = toggleable && b.getAttribute('aria-expanded') === 'true';
  for (const x of files) { const on = x === b && !close; x.setAttribute('aria-expanded', String(on)); panel(x).hidden = !on; }
  if (!close) panel(b).scrollTop = 0;
}
files.forEach((b, i) => {
  b.addEventListener('click', () => {
    openFile(b, narrow.matches);
    if (narrow.matches && b.getBoundingClientRect().top < 70) b.scrollIntoView();
  });
  b.addEventListener('keydown', (e) => {
    const to = { ArrowDown: i + 1, ArrowUp: i - 1 }[e.key];
    if (to === undefined || !files[to]) return;
    e.preventDefault(); files[to].focus(); if (!narrow.matches) openFile(files[to]);
  });
});
narrow.addEventListener('change', () => { if (!narrow.matches && !files.some((b) => b.getAttribute('aria-expanded') === 'true')) openFile(files[0]); });

/* ---------- 홈페이지 결제가 열렸을 때: 고른 구성으로 시트를 연다 ---------- */
$$('[data-plan]').forEach((b) => b.addEventListener('click', () => { $(`#checkout [data-qa=opt][data-v="${b.dataset.plan}"]`)?.click(); }, true));
