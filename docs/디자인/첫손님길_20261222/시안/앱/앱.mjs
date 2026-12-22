// 앱 첫 화면: 웹에서 넘어온 견적 코드가 있으면 아는 칸만 채운다. 손님 칸은 웹이 모르는 값이라 비워 둔다. 새 기능은 없다
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const JOB = { cake: '케이크 공방', flower: '꽃집', nail: '네일샵', photo: '사진관', cup: '주문 제작 공방' };
const won = (n) => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}원`;
const q = new URLSearchParams(location.search), form = $('.d-form'), keys = ['oneLiner', 'targetCustomers', 'products', 'pricing'];

let sent = null;
try { const d = JSON.parse((q.get('q') || '').replace('SOLIO-QUOTE-1 ', '')); if (Object.hasOwn(JOB, d.industry)) sent = d; } catch { /* 코드가 없으면 지금 앱의 첫 화면 그대로다 */ }
if (sent) {
  form.elements.oneLiner.value = JOB[sent.industry];
  form.elements.products.value = [sent.product, sent.option].filter(Boolean).join(', ');
  form.elements.pricing.value = `${won(sent.price)}${sent.option && sent.extra ? `, ${sent.option} ${won(sent.extra)}` : ''}`;
  $('[data-first]').textContent = '웹에서 입력한 내용을 확인하고 저장합니다.';
  $('[data-lead]').textContent = '웹에서 입력한 내용이 채워져 있습니다. 손님 이름과 연락처는 담기지 않습니다.';
}
const now = new Date();
$('[data-date]').textContent = `${now.getMonth() + 1}월 ${now.getDate()}일 ${'일월화수목금토'[now.getDay()]}요일`;

const paint = () => {
  for (const s of $$('[data-s]')) {
    const el = form.elements[s.dataset.s], v = el.value.trim(), tag = document.createElement(v ? 'b' : 'i');
    tag.dataset.s = s.dataset.s; tag.textContent = v || el.placeholder.replace(/^예: /, '');
    s.replaceWith(tag);
  }
  $('[data-save]').disabled = !keys.some((k) => form.elements[k].value.trim());
};
form.addEventListener('input', paint);
form.addEventListener('submit', (e) => e.preventDefault());

const items = $$('.t-item'), wraps = $$('.d-wrap');
const open = (i) => {
  items.forEach((x) => x.classList.toggle('sel', Number(x.dataset.i) === i));
  wraps.forEach((w) => { const on = Number(w.dataset.d) === i; w.hidden = !on; w.classList.toggle('enter', on); });
};
items.forEach((x) => $('.t-row', x).addEventListener('click', () => open(Number(x.dataset.i))));

let gone = 0;
const toast = (word) => { const t = $('[data-toast]'); t.textContent = word; t.hidden = false; clearTimeout(gone); gone = setTimeout(() => { t.hidden = true; }, 3600); };

const N = ['', '한 가지', '두 가지', '세 가지'];
const leave = (i, word) => {
  const it = items[i];
  it.classList.add('leave');
  setTimeout(() => {
    it.remove();
    const left = $$('.t-item');
    $('[data-band]').textContent = `처음 할 일 ${left.length}`;
    $('[data-left]').textContent = `${N[left.length]}만 해 두세요.`;
    left.forEach((x, k) => { $('.t-n', x).textContent = `0${k + 1}`; $(`.d-wrap[data-d="${x.dataset.i}"] [data-k]`).textContent = `${k + 1} / ${left.length}`; });
    open(Number(left[0].dataset.i));
  }, 240);
  toast(word);
};
$('[data-save]').addEventListener('click', () => leave(0, '저장했습니다. 이 정보로 손님 답장 초안을 만듭니다.'));
$('[data-later]').addEventListener('click', () => leave(0, '미뤄 두었습니다.'));
// 이 시안에서 움직이는 것은 첫 할 일까지다. 나머지 단추는 눌렀을 때 그렇다고 알린다
document.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && !b.matches('.t-row,[data-save],[data-later]')) toast('시안에서는 첫 할 일까지만 움직입니다.'); });
paint();
