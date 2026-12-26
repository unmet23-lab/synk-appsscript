/* 솔리오 쪽의 두 구역: 내 상품으로 바꿔 보기(.mine)와 맡기기(.care).
 * 원본: SYNK-appsscript/experiences/synk-home-v2/public/shift/solio/my-shop.mjs (공개 주소 https://synk.im/shift/solio/)
 * 넣은 값은 이 화면의 기억에만 있고, 넘길 때만 견적 코드 한 줄에 실린다. 접수는 ask.mjs가 보낸다. */
import { ask, check, fromKey, snsFrom } from './ask.mjs?v=14dc8defa62c';

const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const still = matchMedia('(prefers-reduced-motion:reduce)'), touch = matchMedia('(hover:none)'), phone = matchMedia('(max-width:560px),(max-width:1100px) and (orientation:portrait)');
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
const edited = {}, byHand = (n, kind = S.kind) => (edited[kind] ||= new Set()).add(n);   // 손님이 이 구역에서 손댄 칸. 업종마다 따로 적는다
let touched = false, chose = false, demo = false, quiet = false, first = null, auto = [], shown = 43000, tick = 0, speak = 0, last = '', read = '';
const SEND = $('[data-sent]', mine).textContent;
const total = () => (S.price + (S.option ? S.extra : 0)) * S.quantity;
// 보이지 않는 글자와 짝을 잃은 글자는 받는 쪽이 거절한다. 싣기 전에 뺀다
const plain = (t) => t.replace(/[\p{Cc}\p{Cf}\p{Cs}\u2028\u2029]/gu, '').replace(/\s+/g, ' ').trim();
const lineOf = (product, option) => CODE + JSON.stringify({ industry: S.kind, product, price: product ? S.price : 0, quantity: product ? S.quantity : 1, option, extra: option ? S.extra : 0 });
const code = () => lineOf(plain(S.product), plain(S.option));

/* 긴 글은 칸 안에 들어오게 글자를 줄이되 읽히는 크기에서 멈춘다. 16px보다 작은 칸을 누르면 아이폰이 화면을 키운다.
   여러 줄을 적는 칸은 거기서부터 줄을 바꾸고, 한 줄 칸은 칸 안에서 밀린다 */
const pen = document.createElement('canvas').getContext('2d');
const wide = (text, el, weight) => { const c = getComputedStyle(el); pen.font = `${weight || c.fontWeight} 100px ${c.fontFamily}`; const g = parseFloat(c.letterSpacing) / parseFloat(c.fontSize) || 0; return pen.measureText(text).width + [...text].length * g * 100; };
const fitRow = (input) => {
  if (!input.closest('.q-v').clientWidth) return;   // 숨어 있는 동안에는 폭이 0이라 잴 수 없다
  const row = input.closest('.q-v'), tag = $('.q-fact', row), c = getComputedStyle(row), lines = input.tagName === 'TEXTAREA';
  row.style.setProperty('--s', 1);
  const size = parseFloat(getComputedStyle(input).fontSize), room = row.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight) - (tag ? tag.offsetWidth : 0) - parseFloat(c.columnGap || 0) - 6;
  const need = wide(input.value || input.placeholder, input, input.value ? 800 : 300) * size / 100;
  const least = Math.max(lines ? 18 : 16, size * (lines ? 0.36 : 0.34)) / size;
  row.style.setProperty('--s', Math.max(least, Math.min(1, room / need)).toFixed(3));
  if (!lines) return;
  input.style.height = ''; row.classList.remove('long');
  if (input.scrollHeight > input.clientHeight * 1.5) { row.classList.add('long'); input.style.height = `${input.scrollHeight}px`; }
};
const sum = $('[data-sum]', mine);
const fitSum = (text, rolls) => {
  // 새 금액을 잠깐 넣어 재고 보이던 글로 되돌린다. 숫자가 오르내리는 동안 무엇이 지나가도 넘치지 않게 가장 넓은 숫자로 바꿔 잰다
  const was = sum.textContent, seenAt = () => parseFloat(getComputedStyle(sum).fontSize), now = seenAt();
  const fat = [...'0123456789'].reduce((a, d) => (wide(d, sum) > wide(a, sum) ? d : a));
  text = text.replace(/\d/g, fat);
  sum.style.transition = 'none'; sum.textContent = text; sum.style.fontSize = '';
  const cap = parseFloat(getComputedStyle(sum).fontSize) * (phone.matches ? 1.25 : 1.6), c = getComputedStyle(sum);
  const room = sum.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight);
  sum.style.fontSize = `${Math.min(cap, innerHeight * (phone.matches ? 1 : 0.25), room / (wide(text, sum) / 100) * 0.985).toFixed(1)}px`;
  // 기기에서 글자를 키워 두면 위의 셈보다 넓게 그려진다. 실제로 그려진 폭을 재서 넘친 만큼 줄인다
  const seen = document.createRange(); seen.selectNodeContents(sum); const drawn = seen.getBoundingClientRect().width;
  if (drawn > room) sum.style.fontSize = `${(parseFloat(sum.style.fontSize) * room / drawn * 0.985).toFixed(1)}px`;
  const size = sum.style.fontSize, next = seenAt();
  sum.textContent = was;
  // 작아질 때는 바로 줄인다. 천천히 줄이면 자릿수가 늘어난 숫자가 앞 크기로 지나가며 넘친다. 커질 때는 숫자가 다 바뀐 뒤에 키운다
  if (!rolls || next <= now) return;
  sum.style.fontSize = `${(parseFloat(size) * now / next).toFixed(1)}px`; void sum.offsetWidth;   // 글자를 키워 둔 기기는 준 크기보다 크게 그리니 비율로 되돌린다
  sum.style.transition = 'font-size .3s .43s'; sum.style.fontSize = size;
};

// 적는 칸의 폭이 글자를 따라간다. 그래야 「원」과 단위가 숫자 바로 뒤에 붙는다
const mirror = (el) => { el.parentNode.dataset.v = el.value || (el.inputMode === 'numeric' ? '0' : '\u200b'); };

/* 답장: 금액 앞뒤가 각각 온전한 문장이라, 복사하면 그대로 보낼 수 있는 글이 된다 */
const own = (n) => S[n] !== KINDS[S.kind][n];
// 손님이 고친 값이 있나. 예시로 넣어 둔 상품과 값, 위 체험에서 이어진 수량만으로는 앱에도 상담에도 싣지 않는다
const theirs = () => own('product') || own('price') || [...(edited[S.kind] || [])].some(own);
// 답장에서 굵은 글은 지금 적는 칸과 손님이 고친 칸이다. 왼쪽의 뒤집힌 줄이 답장의 어디로 들어가는지 보인다
let here = 'product';
const word = (t, n) => { if (!own(n) && here !== n) return t; const e = document.createElement('b'); e.textContent = t; return e; };
const row = (...x) => { const e = document.createElement('span'); e.append(...x); return e; };
const count = () => `${S.quantity}${S.unit}`;
const lines = () => [S.option ? `안녕하세요. ${S.product} ${count()}, ${S.option} 포함 금액입니다.` : `안녕하세요. ${S.product} ${count()} 금액입니다.`, won(total()), S.ask];
const say = $('[data-say]', mine);
/* 웹에서 넣은 값을 받는 앱은 Windows판뿐이다(desktop/src/main.cjs가 synk-solio: 주소를 Windows에서만 맡는다). Mac에서는 앱을 받는 자리로 잇는다.
   iPad도 Mac이라고 답하지만 여러 손가락을 받는다. 그 화면에는 주소를 복사하는 단추가 보인다 */
const mac = /^Mac/.test(navigator.platform) && !(navigator.maxTouchPoints > 1);
if (mac) { const go = $('[data-app]', mine); go.href = '#platform'; go.textContent = 'Mac 앱 받기'; $('p.q-app', mine).textContent = '고친 값은 Windows 앱으로만 넘어가고 Mac에선 직접 적습니다.'; }
/* PC 앱으로 넘기는 주소. 값을 하나라도 고친 손님은 견적 한 건을, 업종만 고른 손님은 업종만 싣는다.
   읽는 쪽은 desktop/src/solio-launch.cjs의 solioQuote다. 칸의 차례와 꼴이 어긋나면 앱은 창만 연다 */
const link = () => {
  if (mac) return;
  const real = theirs();
  $('[data-app]', mine).href = real && plain(S.product) ? `synk-solio:quote?q=${encodeURIComponent(code())}` : real || chose ? `synk-solio:quote?q=${encodeURIComponent(lineOf('', ''))}` : 'synk-solio:open';
};
const paint = (from) => {
  const to = total();
  $('[data-a]', mine).replaceChildren(row('안녕하세요.'), ' ', ...(S.option ? [row(word(S.product, 'product'), ' ', word(count(), 'quantity'), ','), ' ', row(word(S.option, 'option'), ' 포함 금액입니다.')] : [row(word(S.product, 'product'), ' ', word(count(), 'quantity'), ' 금액입니다.')]));
  $('[data-b]', mine).textContent = S.ask;
  $('[data-won]', mine).textContent = won(to);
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
  if (code() !== last) { last = code(); $('.q-copy', mine).textContent = '답장 복사'; $('[data-sent]', mine).textContent = SEND; const u = $('[data-url]', mine); u.hidden = true; u.value = ''; }
  // 제 상품으로 견적을 만든 손님에게만, 맡기는 칸에 그 견적을 함께 보낼지 묻는 줄이 생긴다
  $('[data-with-what]', care).textContent = `${S.product} ${count()}`;
  $('[data-with-won]', care).textContent = `${S.option ? `${S.option} 포함 ` : ''}${won(to)}`;
  $('.q-with', care).hidden = !theirs();
  fitSum(won(to), !still.matches && shown !== to);
  const at = shown, t0 = performance.now();
  cancelAnimationFrame(tick);
  if (still.matches || at === to) { shown = to; sum.textContent = won(to); return; }
  const step = (t) => { const k = Math.min(1, (t - t0) / 420), e = 1 - (1 - k) ** 3; shown = k < 1 ? Math.round((at + (to - at) * e) / 100) * 100 : to; sum.textContent = won(shown); if (k < 1) tick = requestAnimationFrame(step); };
  tick = requestAnimationFrame(step);
};
const stop = () => { touched = true; auto.forEach(clearTimeout); if (demo) { demo = false; link(); } };
const use = () => { stop(); if (!mine.classList.contains('used')) { mine.classList.add('used'); here = ''; } };
const pick = (kind) => { if (touched) kept[S.kind] = { ...S }; Object.assign(S, KINDS[kind], kept[kind], { kind }); paint(); };
for (const t of ['pointerdown', 'focusin']) form.addEventListener(t, use, { once: true, passive: true });
// 마우스가 들어오기만 했을 때는 보이던 시연을 거두고 처음 값으로 되돌린다. 아직 손댄 것은 아니다
form.addEventListener('pointermove', () => { quiet = true; auto.forEach(clearTimeout); if (!demo) return; demo = false; Object.assign(S, first); paint(); }, { once: true, passive: true });
for (const t of ['pointerdown', 'focusin']) $('.q-acts', mine).addEventListener(t, stop, { once: true, passive: true });

$('.q-rows', mine).addEventListener('focusin', (e) => { const f = $('input', e.target.closest('.q-v')); here = f.name; paint(e.target === f ? f.name : undefined); });
$('.q-rows', mine).addEventListener('focusout', (e) => { if (!e.currentTarget.contains(e.relatedTarget)) { here = ''; paint(); } });
$$('.q-kinds .q-w8', mine).forEach((x) => x.addEventListener('click', () => { use(); chose = true; pick(x.dataset.kind); }));
$$('.q-step button', mine).forEach((x) => x.addEventListener('click', () => { use(); byHand('quantity'); S.quantity = Math.min(COUNT, Math.max(1, S.quantity + Number(x.dataset.d))); paint(); }));
for (const n of ['product', 'option']) {
  box(n).addEventListener('input', () => { use(); byHand(n); const v = box(n).value.replace(/\s+/g, ' ').trim(); if (v || n === 'option') { S[n] = v; paint(n); } else { mirror(box(n)); fitRow(box(n)); } });
  box(n).addEventListener('blur', () => paint());
}
for (const n of ['price', 'quantity', 'extra']) {
  const el = box(n), max = n === 'quantity' ? COUNT : MONEY;
  // 숫자 칸은 들어서는 순간 통째로 골라 둔다. 바로 적으면 바뀌고, 끌어서 일부만 고른 것은 그대로 둔다
  let fresh = false;
  el.addEventListener('focus', () => { fresh = true; el.select(); });
  el.addEventListener('click', () => { if (fresh && el.selectionStart === el.selectionEnd) el.select(); fresh = false; });
  el.addEventListener('input', () => {
    use(); byHand(n);
    const right = el.value.length - el.selectionStart, digits = el.value.replace(/\D/g, '');
    const v = Math.min(max, Number(digits || 0));
    el.value = digits ? fmt(v) : '';
    const at = Math.max(0, el.value.length - right); el.setSelectionRange(at, at);
    if (digits && (n !== 'quantity' || v > 0)) { S[n] = v; paint(n); } else mirror(el);
  });
  el.addEventListener('blur', () => paint());
}
form.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); if (touch.matches) e.target.blur(); else paint(); } });   // 휴대폰은 자판을 내리고, 키보드 손님은 그 칸에 머문다
form.addEventListener('submit', (e) => e.preventDefault());

$('.q-copy', mine).addEventListener('click', async (e) => {
  const x = e.currentTarget;
  let ok = false;
  try { await navigator.clipboard.writeText(lines().join('\n')); ok = true; } catch { /* 권한이 없으면 글을 골라 준다 */ }
  if (!ok) { const r = document.createRange(); r.selectNodeContents($('.q-body', mine)); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return; }
  x.textContent = '복사 완료';
});

/* 휴대폰에서는 PC 앱을 열 수 없다. 값이 실린 주소를 자기에게 보내 두고 PC에서 이어 연다. 값은 주소의 # 뒤에만 실려 서버로 가지 않는다.
   복사가 막힌 브라우저(앱 안의 창)에서는 주소를 보이고 골라 둔다. 길게 눌러 손으로 복사한다 */
const url = $('[data-url]', mine);
$('[data-send]', mine).addEventListener('click', async () => {
  const to = `${location.origin}/shift/solio/#q=${encodeURIComponent(code())}`;
  let ok = false;
  try { await navigator.clipboard.writeText(to); ok = true; } catch { /* 아래에서 주소를 보인다 */ }
  url.hidden = ok; url.value = ok ? '' : to;
  $('[data-sent]', mine).textContent = ok ? '주소를 복사했습니다. PC에서 열면 지금 넣은 값이 그대로 나옵니다.' : '복사하지 못했습니다. 아래 주소를 길게 눌러 직접 복사하면 됩니다.';
  if (!ok) { url.focus({ preventScroll: true }); url.select(); }
});
// 같은 주소는 한 번만 읽는다. 뒤로 가기로 그 주소에 돌아와도 그사이 고친 값이 남는다
const num = (v, min, max, or) => { const x = Math.round(Number(v)); return x >= min ? Math.min(max, x) : or; };
const back = () => {
  // 옛 견적 계산기의 주소(#quote-nail)는 그 업종으로 바꿔 놓는다. 업종이 없는 주소(#own-quote, #solio-quote)는 이 구역의 자리표가 받는다
  const old = /^#quote-(\w+)$/.exec(location.hash)?.[1];
  if (old && Object.hasOwn(KINDS, old)) { if (old === read) return false; read = old; use(); chose = true; pick(old); mine.scrollIntoView(); return true; }
  const m = /[#&]q=([^&]+)/.exec(location.hash);
  if (!m || m[1] === read) return false;
  read = m[1];
  try {
    const d = JSON.parse(decodeURIComponent(m[1]).replace(CODE, '')), k = Object.hasOwn(KINDS, d.industry) && KINDS[d.industry];
    if (!k) return false;
    use(); chose = true; for (const n of ['quantity', 'option', 'extra']) byHand(n, d.industry);
    const option = String(d.option || '').slice(0, 60);
    Object.assign(S, { kind: d.industry }, k, { product: String(d.product || k.product).slice(0, 60), option, price: num(d.price, 0, MONEY, k.price), extra: option ? num(d.extra, 0, MONEY, k.extra) : k.extra, quantity: num(d.quantity, 1, COUNT, 1) });
    paint();
    mine.scrollIntoView();
    return true;
  } catch { return false; }
};

/* 앞 칸에서 고른 케이크 수량과 토퍼가 그대로 이어진다. 여기서 값을 만진 뒤에는 건드리지 않는다 */
const order = $('.order');
if (order) new MutationObserver(() => {
  if (touched) return;
  auto.forEach(clearTimeout); demo = false;
  Object.assign(S, { kind: 'cake' }, KINDS.cake, { quantity: Number(order.dataset.n) || 1 }, order.classList.contains('top1') ? {} : { option: '' });
  paint();
}).observe(order, { attributes: true, attributeFilter: ['data-n', 'class'] });

// 처음 보일 때 한 번, 업종 셋이 차례로 바뀌어 눌러 볼 수 있는 화면임을 보인다
new IntersectionObserver((es, io) => {
  if (!es.pop().isIntersecting) return;
  io.disconnect();
  if (still.matches || touched || quiet) return;
  first = { ...S };
  [['flower', 1500], ['photo', 3000], [null, 4500]].forEach(([k, t]) => auto.push(setTimeout(() => { if (touched) return; demo = !!k; if (k) pick(k); else { Object.assign(S, first); paint(); } }, t)));
}, { threshold: 0.6 }).observe(mine);

/* ── 맡기기 ── */
const send = $('.q-ask-in', care), got = $('.q-got', care), withQ = $('.q-with', care), err = $('#care-err', care);
const mail = $('#ask-email', send), memo = $('#ask-memo', send), agree = $('#ask-agree', send), fire = $('.q-fire', send), note = $('[data-after]', send);
const NOTE = note.textContent, FIRE = fire.textContent, FAIL = ['보내지 못했고 내용은 그대로입니다. 다시 눌러도 안 되면 ', 'hello@synk.im', '으로 메일을 보내면 됩니다.'];
const from = fromKey(location.search), opened = Date.now();
let busy = false, again = false, before = '';
send.noValidate = true; // 스크립트가 안 뜬 때는 브라우저가 이메일과 동의를 확인하고, 뜬 뒤에는 칸 옆에 우리 글로 알린다
withQ.addEventListener('click', () => withQ.setAttribute('aria-checked', withQ.getAttribute('aria-checked') !== 'true'));
for (const t of ['pointerdown', 'focusin']) send.addEventListener(t, () => care.classList.add('used'), { once: true, passive: true });
// 고칠 것은 그 칸 옆에 적는다. 화면이 밀리지 않는다
const tell = (el, text) => { const tag = $('.q-fact', el.closest('.q-v')); tag.dataset.name ||= tag.textContent; tag.textContent = text || tag.dataset.name; el.closest('.q-v').classList.toggle('bad', !!text); el.toggleAttribute('aria-invalid', !!text); if (text) el.setAttribute('aria-invalid', 'true'); err.textContent = text; fitRow(el); };
// 동의와 보내기의 일은 단추 바로 위 한 줄에 적는다
const warn = (...x) => { note.replaceChildren(...(x.length ? x : [NOTE])); note.classList.toggle('bad', x.length > 0); err.textContent = note.classList.contains('bad') ? note.textContent : ''; };
const calm = () => { if (mail.closest('.q-v').classList.contains('bad')) tell(mail, ''); agree.closest('.q-yes').classList.remove('bad'); agree.removeAttribute('aria-invalid'); if (note.classList.contains('bad')) warn(); };
for (const el of [mail, memo]) {
  const mark = () => { el.closest('.q-v').classList.toggle('set', !!el.value.trim()); fitRow(el); };
  el.addEventListener('input', () => { if (el === mail) calm(); mark(); });
}
agree.addEventListener('change', calm);
send.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (busy) return;
  calm();
  const put = { email: mail.value.trim(), memo: memo.value.trim(), quote: theirs() && withQ.getAttribute('aria-checked') === 'true' ? `${$('[data-with-what]', care).textContent}, ${$('[data-with-won]', care).textContent}` : '', agree: agree.checked, from, sns: snsFrom(), again, before };
  const wrong = check({ ...put, openedAt: opened, now: Date.now() });
  if (wrong === 'empty' || wrong === 'email') { tell(mail, wrong === 'empty' ? '이메일을 입력해야 합니다.' : '이메일 형식을 확인해야 합니다.'); mail.focus(); return; }
  if (wrong === 'agree') { warn('개인정보 이용에 동의해야 합니다.'); agree.closest('.q-yes').classList.add('bad'); agree.setAttribute('aria-invalid', 'true'); agree.focus(); return; }
  if (wrong) { warn('잠시 뒤에 다시 눌러 주세요.'); return; }
  busy = true; fire.setAttribute('aria-disabled', 'true'); fire.textContent = '보내는 중';
  const ok = await ask(put);
  busy = false; fire.removeAttribute('aria-disabled'); fire.textContent = FIRE;
  if (!ok) {
    const x = document.createElement('a'), text = [put.memo && `맡길 주문 업무: ${put.memo}`, put.quote && `견적: ${put.quote}`].filter(Boolean).join('\n');
    x.href = `mailto:${FAIL[1]}?subject=${encodeURIComponent('솔리오 맞춤 설정 상담')}&body=${encodeURIComponent(text)}`; x.textContent = FAIL[1];
    warn(FAIL[0], x, FAIL[2]);
    return;
  }
  before = put.email;
  for (const k of ['email', 'memo', 'quote']) { const dd = $(`[data-g="${k}"]`, got); dd.textContent = put[k]; dd.parentNode.hidden = !put[k]; }
  send.style.display = 'none'; got.hidden = false; got.focus({ preventScroll: true });
  if (got.getBoundingClientRect().top < 0) got.scrollIntoView({ block: 'start' });
  care.dispatchEvent(new CustomEvent('solio:asked', { bubbles: true }));
});
// 고쳐서 다시 보낸다. 동의는 그때 다시 받는다
$('.q-again', got).addEventListener('click', () => { again = true; agree.checked = false; got.hidden = true; send.style.display = ''; for (const el of [mail, memo]) fitRow(el); mail.focus({ preventScroll: true }); });

const settle = () => { paint(); for (const el of [mail, memo]) fitRow(el); };
settle();
document.fonts?.ready.then(settle);
let wait = 0; addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(settle, 80); });
addEventListener('hashchange', back);
back();
