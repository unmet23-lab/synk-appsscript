// 가게 값 넣어 보기와 맡기기의 동작. 넣은 값은 이 화면의 기억에만 있고, 넘길 때만 견적 코드 한 줄에 실린다.
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const still = matchMedia('(prefers-reduced-motion:reduce)'), phone = matchMedia('(max-width:560px),(max-width:1100px) and (orientation:portrait)');
const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','), won = (n) => `${fmt(n)}원`;

// 업종마다 처음 들어 있는 값과 답장의 마지막 물음. 상품과 값은 지금 공개된 견적 계산기와 같다
const KINDS = {
  cake: { product: '딸기 케이크 1호', price: 42000, quantity: 1, option: '토퍼', extra: 1000, unit: '개', ask: '찾으러 오실 날짜와 시간을 알려 주시겠어요?' },
  flower: { product: '장미 다발 중형', price: 35000, quantity: 3, option: '포장', extra: 3000, unit: '개', ask: '픽업이나 배송 여부와 필요하신 날짜를 알려 주시겠어요?' },
  nail: { product: '단색 젤', price: 45000, quantity: 1, option: '아트', extra: 6000, unit: '회', ask: '원하시는 예약 일시와 기존 젤 제거 여부를 알려 주시겠어요?' },
  photo: { product: '증명사진 4장', price: 60000, quantity: 1, option: '추가 인화 1장', extra: 4000, unit: '세트', ask: '촬영을 원하시는 날짜와 방문 인원을 알려 주시겠어요?' },
  cup: { product: '각인 컵', price: 12000, quantity: 2, option: '선물 포장', extra: 1500, unit: '개', ask: '각인하실 문구와 받아 보실 날짜를 알려 주시겠어요?' },
};
const MONEY = 9999999, COUNT = 999, CODE = 'SOLIO-QUOTE-1 ';

const kept = {};   // 업종을 바꿨다가 돌아오면 넣던 값이 그대로 있다
const mine = $('.mine'), care = $('.care'), form = $('.q-vals', mine), box = (n) => form.elements[n];
const S = { kind: 'cake', ...KINDS.cake };
let touched = false, made = false, demo = false, auto = [], shown = 43000, tick = 0, speak = 0, last = '', read = '';
const SEND = $('[data-sent]', mine).textContent;
const total = () => (S.price + (S.option ? S.extra : 0)) * S.quantity;
const code = () => CODE + JSON.stringify({ industry: S.kind, product: S.product, price: S.price, quantity: S.quantity, option: S.option, extra: S.option ? S.extra : 0 });

/* 긴 글은 칸 안에 들어오게 글자만 줄인다 */
const pen = document.createElement('canvas').getContext('2d');
const wide = (text, el, weight) => { const c = getComputedStyle(el); pen.font = `${weight || c.fontWeight} 100px ${c.fontFamily}`; const g = parseFloat(c.letterSpacing) / parseFloat(c.fontSize) || 0; return pen.measureText(text).width + [...text].length * g * 100; };
const fitRow = (input) => {
  const row = input.closest('.q-v'), tag = $('.q-fact', row), c = getComputedStyle(row);
  row.style.setProperty('--s', 1);
  const size = parseFloat(getComputedStyle(input).fontSize), room = row.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight) - (tag ? tag.offsetWidth : 0) - parseFloat(c.columnGap || 0) - 6;
  const need = wide(input.value || input.placeholder, input, input.value ? 800 : 300) * size / 100;
  row.style.setProperty('--s', Math.max(0.34, Math.min(1, room / need)).toFixed(3));
};
const sum = $('[data-sum]', mine);
const fitSum = (text) => {
  sum.style.fontSize = '';
  const cap = parseFloat(getComputedStyle(sum).fontSize) * (phone.matches ? 1.25 : 1.6), c = getComputedStyle(sum);
  const room = sum.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight);
  sum.style.fontSize = `${Math.min(cap, innerHeight * (phone.matches ? 1 : 0.25), room / (wide(text, sum) / 100) * 0.985).toFixed(1)}px`;
};

// 적는 칸의 폭이 글자를 따라간다. 그래야 「원」과 단위가 숫자 바로 뒤에 붙는다
const mirror = (el) => { el.parentNode.dataset.v = el.value || (el.inputMode === 'numeric' ? '0' : '\u200b'); };

/* 답장: 금액 앞뒤가 각각 온전한 문장이라, 복사하면 그대로 보낼 수 있는 글이 된다 */
const own = (n) => S[n] !== KINDS[S.kind][n];
// 답장에서 굵은 글은 지금 적는 칸과 손님이 고친 칸이다. 왼쪽의 뒤집힌 줄이 답장의 어디로 들어가는지 보인다
let here = 'product';
const word = (t, n) => { if (!own(n) && here !== n) return t; const e = document.createElement('b'); e.textContent = t; return e; };
const row = (...x) => { const e = document.createElement('span'); e.append(...x); return e; };
const count = () => `${S.quantity}${S.unit}`;
const lines = () => [S.option ? `안녕하세요. ${S.product} ${count()}, ${S.option} 포함 금액입니다.` : `안녕하세요. ${S.product} ${count()} 금액입니다.`, won(total()), S.ask];
const say = $('[data-say]', mine);
// 업종이 저절로 바뀌어 보이는 동안에는 앱으로 넘기는 값을 바꾸지 않는다. 손님이 고른 값만 넘어간다
const link = () => { $('[data-app]', mine).href = `/app/?q=${encodeURIComponent(code())}`; };
const paint = (from) => {
  const to = total();
  $('[data-a]', mine).replaceChildren(row('안녕하세요.'), ' ', ...(S.option ? [row(word(S.product, 'product'), ' ', word(count(), 'quantity'), ','), ' ', row(word(S.option, 'option'), ' 포함 금액입니다.')] : [row(word(S.product, 'product'), ' ', word(count(), 'quantity'), ' 금액입니다.')]));
  $('[data-b]', mine).textContent = S.ask;
  for (const n of ['price', 'quantity', 'extra']) if (from !== n) box(n).value = n === 'extra' && !S.option ? '0' : fmt(S[n]);
  for (const n of ['product', 'option']) if (from !== n) box(n).value = S[n];
  for (const n of ['product', 'price', 'quantity', 'extra']) mirror(box(n));
  $('[data-unit]', mine).textContent = S.unit;
  for (const n of ['product', 'price', 'quantity', 'option', 'extra']) box(n).closest('.q-v').classList.toggle('set', own(n));
  for (const n of ['product', 'option']) fitRow(box(n));
  box('extra').disabled = !S.option; box('extra').closest('.q-v').classList.toggle('off', !S.option);
  $$('.q-kinds .q-w8', mine).forEach((x) => x.setAttribute('aria-pressed', x.dataset.kind === S.kind));
  const [less, more] = $$('.q-step button', mine); less.disabled = S.quantity < 2; more.disabled = S.quantity >= COUNT;
  if (!demo) link();
  clearTimeout(speak); if (touched) speak = setTimeout(() => { say.textContent = lines().join(' '); }, 700);
  if (code() !== last) { last = code(); $('.q-copy', mine).textContent = '답장 복사'; $('[data-sent]', mine).textContent = SEND; }
  // 값을 고쳐 견적을 만든 손님에게만, 맡기는 칸에 그 견적을 함께 보낼지 묻는 줄이 생긴다
  $('[data-with-what]', care).textContent = `${S.product} ${count()}`;
  $('[data-with-won]', care).textContent = `${S.option ? `${S.option} 포함 ` : ''}${won(to)}`;
  $('.q-with', care).hidden = !made;
  fitSum(won(to));
  const at = shown, t0 = performance.now();
  cancelAnimationFrame(tick);
  if (still.matches || at === to) { shown = to; sum.textContent = won(to); return; }
  const step = (t) => { const k = Math.min(1, (t - t0) / 420), e = 1 - (1 - k) ** 3; shown = k < 1 ? Math.round((at + (to - at) * e) / 100) * 100 : to; sum.textContent = won(shown); if (k < 1) tick = requestAnimationFrame(step); };
  tick = requestAnimationFrame(step);
};
const stop = () => { touched = true; auto.forEach(clearTimeout); if (demo) { demo = false; link(); } };
const use = () => { stop(); if (!mine.classList.contains('used')) { mine.classList.add('used'); here = ''; } };
const make = () => { use(); made = true; };
const pick = (kind) => { if (touched) kept[S.kind] = { ...S }; Object.assign(S, KINDS[kind], kept[kind], { kind }); paint(); };
for (const t of ['pointerdown', 'focusin']) form.addEventListener(t, use, { once: true, passive: true });
form.addEventListener('pointermove', stop, { once: true, passive: true });
for (const t of ['pointerdown', 'focusin']) $('.q-acts', mine).addEventListener(t, stop, { once: true, passive: true });

$('.q-rows', mine).addEventListener('focusin', (e) => { const f = $('input', e.target.closest('.q-v')); here = f.name; paint(e.target === f ? f.name : undefined); });
$('.q-rows', mine).addEventListener('focusout', (e) => { if (!e.currentTarget.contains(e.relatedTarget)) { here = ''; paint(); } });
$$('.q-kinds .q-w8', mine).forEach((x) => x.addEventListener('click', () => { make(); pick(x.dataset.kind); }));
$$('.q-step button', mine).forEach((x) => x.addEventListener('click', () => { make(); S.quantity = Math.min(COUNT, Math.max(1, S.quantity + Number(x.dataset.d))); paint(); }));
for (const n of ['product', 'option']) {
  box(n).addEventListener('input', () => { make(); const v = box(n).value.replace(/\s+/g, ' ').trim(); if (v || n === 'option') { S[n] = v; paint(n); } else { mirror(box(n)); fitRow(box(n)); } });
  box(n).addEventListener('blur', () => paint());
}
for (const n of ['price', 'quantity', 'extra']) {
  const el = box(n), max = n === 'quantity' ? COUNT : MONEY;
  // 숫자 칸은 들어서는 순간 통째로 골라 둔다. 바로 적으면 바뀌고, 끌어서 일부만 고른 것은 그대로 둔다
  let fresh = false;
  el.addEventListener('focus', () => { fresh = true; el.select(); });
  el.addEventListener('click', () => { if (fresh && el.selectionStart === el.selectionEnd) el.select(); fresh = false; });
  el.addEventListener('input', () => {
    make();
    const right = el.value.length - el.selectionStart, digits = el.value.replace(/\D/g, '');
    const v = Math.min(max, Number(digits || 0));
    el.value = digits ? fmt(v) : '';
    const at = Math.max(0, el.value.length - right); el.setSelectionRange(at, at);
    if (digits && (n !== 'quantity' || v > 0)) { S[n] = v; paint(n); } else mirror(el);
  });
  el.addEventListener('blur', () => paint());
}
form.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); e.target.blur(); } });
form.addEventListener('submit', (e) => e.preventDefault());

$('.q-copy', mine).addEventListener('click', async (e) => {
  const x = e.currentTarget;
  let ok = false;
  try { await navigator.clipboard.writeText(lines().join('\n')); ok = true; } catch { /* 권한이 없으면 글을 골라 준다 */ }
  if (!ok) { const r = document.createRange(); r.selectNodeContents($('.q-body', mine)); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return; }
  x.textContent = '복사 완료';
});

/* 휴대폰에서는 PC 앱을 열 수 없다. 값이 실린 주소를 자기에게 보내 두고 PC에서 이어 연다. 값은 주소의 # 뒤에만 실려 서버로 가지 않는다 */
$('[data-send]', mine).addEventListener('click', async () => {
  const url = `${location.origin}/shift/solio/#q=${encodeURIComponent(code())}`;
  try { await navigator.clipboard.writeText(url); $('[data-sent]', mine).textContent = '주소를 복사했습니다. PC에서 열면 지금 넣은 값이 그대로 나옵니다.'; } catch { /* 시안에서는 공유 창을 띄우지 않는다 */ }
});
// 같은 주소는 한 번만 읽는다. 뒤로 가기로 그 주소에 돌아와도 그사이 고친 값이 남는다
const num = (v, min, max, or) => { const x = Math.round(Number(v)); return x >= min ? Math.min(max, x) : or; };
const back = () => {
  const m = /[#&]q=([^&]+)/.exec(location.hash);
  if (!m || m[1] === read) return false;
  read = m[1];
  try {
    const d = JSON.parse(decodeURIComponent(m[1]).replace(CODE, '')), k = Object.hasOwn(KINDS, d.industry) && KINDS[d.industry];
    if (!k) return false;
    make();
    const option = String(d.option || '').slice(0, 60);
    Object.assign(S, { kind: d.industry }, k, { product: String(d.product || k.product).slice(0, 60), option, price: num(d.price, 0, MONEY, k.price), extra: option ? num(d.extra, 0, MONEY, k.extra) : k.extra, quantity: num(d.quantity, 1, COUNT, 1) });
    paint();
    mine.scrollIntoView();
    return true;
  } catch { return false; }
};

/* 앞 칸에서 고른 케이크 수량과 토퍼가 그대로 이어진다. 여기서 값을 만진 뒤에는 건드리지 않는다 */
const order = $('.order');
new MutationObserver(() => {
  if (touched) return;
  auto.forEach(clearTimeout); demo = false;
  Object.assign(S, { kind: 'cake' }, KINDS.cake, { quantity: Number(order.dataset.n) || 1 }, order.classList.contains('top1') ? {} : { option: '' });
  paint();
}).observe(order, { attributes: true, attributeFilter: ['data-n', 'class'] });

// 처음 보일 때 한 번, 업종 셋이 차례로 바뀌어 눌러 볼 수 있는 화면임을 보인다
new IntersectionObserver(([e], io) => {
  if (!e.isIntersecting) return;
  io.disconnect();
  if (still.matches || touched) return;
  const first = { ...S };
  [['flower', 1500], ['photo', 3000], [null, 4500]].forEach(([k, t]) => auto.push(setTimeout(() => { if (touched) return; demo = !!k; if (k) pick(k); else { Object.assign(S, first); paint(); } }, t)));
}, { threshold: 0.6 }).observe(mine);

/* ── 맡기기 ── */
const send = $('.q-ask-in', care), got = $('.q-got', care), withQ = $('.q-with', care), err = $('#care-err', care);
withQ.addEventListener('click', () => withQ.setAttribute('aria-checked', withQ.getAttribute('aria-checked') !== 'true'));
for (const t of ['pointerdown', 'focusin']) send.addEventListener(t, () => care.classList.add('used'), { once: true, passive: true });
// 고칠 것은 그 칸 옆에 적는다. 화면이 밀리지 않는다
const tell = (el, text) => { const tag = $('.q-fact', el.closest('.q-v')); tag.dataset.name ||= tag.textContent; tag.textContent = text || tag.dataset.name; el.closest('.q-v').classList.toggle('bad', !!text); err.textContent = text; fitRow(el); };
const from = new URLSearchParams(location.search).get('from');
if (from) send.elements.from.value = from;
for (const n of ['email', 'memo']) {
  const el = send.elements[n];
  const mark = () => { el.closest('.q-v').classList.toggle('set', !!el.value.trim()); fitRow(el); };
  el.addEventListener('input', () => { if (el.closest('.q-v').classList.contains('bad')) { tell(el, ''); el.removeAttribute('aria-invalid'); } mark(); });
}
send.addEventListener('submit', (e) => {
  e.preventDefault();
  const mail = send.elements.email;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail.value.trim())) { tell(mail, mail.value.trim() ? '이메일 형식을 확인해야 합니다.' : '이메일을 입력해야 합니다.'); mail.setAttribute('aria-invalid', 'true'); mail.focus(); return; }
  const put = { email: mail.value.trim(), memo: send.elements.memo.value.trim(), quote: made && withQ.getAttribute('aria-checked') === 'true' ? `${$('[data-with-what]', care).textContent}, ${$('[data-with-won]', care).textContent}` : '' };
  for (const [k, v] of Object.entries(put)) { const dd = $(`[data-g="${k}"]`, got); dd.textContent = v; dd.parentNode.hidden = !v; }
  // 시안이라 실제로 보내지 않는다. 옮길 때 사전예약 접수와 같은 길(폼 저장)로 보낸다
  send.style.display = 'none'; got.hidden = false; got.focus({ preventScroll: true });
  care.dispatchEvent(new CustomEvent('asked', { bubbles: true }));
});
$('.q-again', got).addEventListener('click', () => { got.hidden = true; send.style.display = ''; send.elements.email.focus({ preventScroll: true }); });

const settle = () => { paint(); for (const n of ['email', 'memo']) fitRow(send.elements[n]); };
settle();
document.fonts?.ready.then(settle);
let wait = 0; addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(settle, 80); });
addEventListener('hashchange', back);
back();
