// 고객 견적 수락 화면(/quote/#<64자리 소문자 16진수>, 2026-12-15).
// 전용 링크를 가진 사람이 승인된 견적의 항목과 합계를 보고 직접 동의해 수락한다. 결제, 송금 요청, 주문은 만들지 않는다.
// 링크 조각은 주소의 # 뒤에만 두고 쿼리, 문서, 저장소, 로그 어디에도 옮기지 않는다. 화면 글은 모두 textContent로 넣는다.
// 문구는 메인이 공급하는 확정표(customerCopy)만 쓰고 여기서 새 문구를 만들지 않는다.
import {customerCopy} from '/quote/copy.mjs';

const LANGS = ['ko', 'en', 'mn', 'ru'];
const LOCALES = {ko: 'ko-KR', en: 'en-US', mn: 'mn-MN', ru: 'ru-RU'};
const TOKEN_RE = /^[0-9a-f]{64}$/;
const TIMEOUT_MS = 15000;
const MAX_LINES = 100;
const MAX_TEXT = 4000;
const LINE_KEYS = ['title', 'scope', 'price', 'body', 'limit'];

const one = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const views = all('[data-qr-view]');
const pendingOnly = all('[data-qr-pending-only]');
const acceptedOnly = all('[data-qr-accepted-only]');
const el = {
  heading: one('#qr-heading'),
  number: one('[data-qr-field="number"]'),
  date: one('[data-qr-field="date"]'),
  total: one('[data-qr-field="total"]'),
  acceptedAt: one('[data-qr-field="acceptedAt"]'),
  lines: one('[data-qr-lines]'),
  agree: one('#qr-agree'),
  accept: one('[data-qr-accept]'),
  progress: one('[data-qr-progress]'),
  retry: one('[data-qr-retry]'),
};

let lang = pickLang(navigator.language);
let view = 'loading';
let seq = 0;
let busy = false;
// 지금 화면에 보인 수락 전 견적의 확인값과 정규화한 견적. 수락 뒤나 오류에서는 비운다.
let viewed = null;

function pickLang(value) {
  const two = String(value || '').slice(0, 2).toLowerCase();
  return LANGS.includes(two) ? two : 'en';
}
function copySet() {
  const table = customerCopy && typeof customerCopy === 'object' ? customerCopy : {};
  return table[lang] || table.en || {};
}
function text(key) {
  const value = copySet()[key];
  return typeof value === 'string' ? value : '';
}
function applyCopy() {
  document.documentElement.lang = lang;
  for (const node of all('[data-qr-text]')) node.textContent = text(node.dataset.qrText);
}
function setTitle(key) {
  document.title = text(key) || 'SYNK';
}

function currentToken() {
  const hash = String(location.hash || '');
  if (hash.length !== 65 || hash.charAt(0) !== '#') return null;
  const token = hash.slice(1);
  return TOKEN_RE.test(token) ? token : null;
}

function showView(name) {
  view = name;
  for (const node of views) node.hidden = node.dataset.qrView !== name;
}
function resetConsent() {
  el.agree.checked = false;
  el.agree.disabled = false;
  el.accept.disabled = true;
  el.accept.removeAttribute('aria-busy');
  el.progress.textContent = '';
  el.progress.hidden = true;
}
// 오류나 링크 바뀜에서는 이전 견적의 금액과 항목을 화면과 메모리에서 지운다
function clearQuote() {
  viewed = null;
  el.lines.replaceChildren();
  for (const node of [el.heading, el.number, el.date, el.total, el.acceptedAt]) node.textContent = '';
  el.acceptedAt.removeAttribute('datetime');
  for (const node of acceptedOnly) node.hidden = true;
  for (const node of pendingOnly) node.hidden = false;
  resetConsent();
}
function focusView() {
  const target = view === 'quote' ? el.heading : one(`[data-qr-view="${view}"] .qr-message`);
  target?.focus?.({preventScroll: false});
}
function fail(kind, {focus = false} = {}) {
  clearQuote();
  setTitle('heading');
  showView(kind);
  if (focus) focusView();
}

async function post(path, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(body),
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'same-origin',
      mode: 'same-origin',
      signal: controller.signal,
    });
    if (response.status !== 200) return {status: response.status, data: null};
    let data = null;
    try { data = await response.json(); } catch { data = null; }
    return {status: 200, data};
  } catch {
    // 네트워크 끊김, 시간 초과, 되돌림 거부는 모두 결과를 모르는 상태다
    return {status: 0, data: null};
  } finally {
    clearTimeout(timer);
  }
}

const isText = (value, max = MAX_TEXT) => typeof value === 'string' && value.length <= max;
const filled = (value, max) => isText(value, max) && value.trim() !== '';
// 서버가 준 모양 그대로일 때만 쓴다. 금액과 날짜는 고치지 않고 받은 글 그대로 보인다.
function readQuote(data) {
  if (!data || typeof data !== 'object' || data.ok !== true) return null;
  const quote = data.quote;
  if (!quote || typeof quote !== 'object' || Array.isArray(quote)) return null;
  if (!LANGS.includes(quote.lang)) return null;
  if (!filled(quote.number, 64) || !filled(quote.date, 40) || !filled(quote.total, 64)) return null;
  if (!Array.isArray(quote.lines) || quote.lines.length < 1 || quote.lines.length > MAX_LINES) return null;
  const lines = [];
  for (const line of quote.lines) {
    if (!line || typeof line !== 'object' || Array.isArray(line)) return null;
    if (!LINE_KEYS.every(key => isText(line[key]))) return null;
    if (!line.title.trim() || !line.price.trim()) return null;
    lines.push({title: line.title, scope: line.scope, price: line.price, body: line.body, limit: line.limit});
  }
  let acceptedAt = null;
  if (quote.acceptedAt !== null) {
    if (!filled(quote.acceptedAt, 64) || !Number.isFinite(Date.parse(quote.acceptedAt))) return null;
    acceptedAt = quote.acceptedAt;
  }
  if (acceptedAt === null && !filled(data.proof, 1024)) return null;
  return {
    quote: {lang: quote.lang, number: quote.number, date: quote.date, total: quote.total, lines, acceptedAt},
    proof: acceptedAt === null ? data.proof : null,
  };
}

function formatWhen(iso) {
  const date = new Date(iso);
  try {
    // 크롬에는 몽골어 달 이름이 없어 「M12」로 나온다. 몽골어는 견적을 낸 날짜처럼 숫자로 적는다.
    return new Intl.DateTimeFormat(LOCALES[lang] || 'en-US', {
      year: 'numeric', month: lang === 'mn' ? 'numeric' : 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
    }).format(date);
  } catch {
    return date.toString();
  }
}

function lineNode(line) {
  const item = document.createElement('li');
  item.className = 'qr-line';
  const head = document.createElement('div');
  head.className = 'qr-line-head';
  const title = document.createElement('h2');
  title.className = 'qr-line-title';
  title.textContent = line.title;
  const price = document.createElement('p');
  price.className = 'qr-line-price';
  price.textContent = line.price;
  head.append(title, price);
  item.append(head);
  for (const [key, className] of [['scope', 'qr-line-scope'], ['body', 'qr-line-body'], ['limit', 'qr-line-limit']]) {
    if (!line[key].trim()) continue;
    const node = document.createElement('p');
    node.className = className;
    node.textContent = line[key];
    item.append(node);
  }
  return item;
}

function renderQuote(result, token) {
  const {quote, proof} = result;
  const accepted = quote.acceptedAt !== null;
  lang = quote.lang;
  applyCopy();
  viewed = accepted ? null : {token, proof, quote};
  el.heading.textContent = text(accepted ? 'accepted' : 'heading');
  setTitle(accepted ? 'accepted' : 'heading');
  el.number.textContent = quote.number;
  el.date.textContent = quote.date;
  el.total.textContent = quote.total;
  if (accepted) {
    el.acceptedAt.textContent = formatWhen(quote.acceptedAt);
    el.acceptedAt.dateTime = quote.acceptedAt;
  } else {
    el.acceptedAt.textContent = '';
    el.acceptedAt.removeAttribute('datetime');
  }
  el.lines.replaceChildren(...quote.lines.map(lineNode));
  for (const node of pendingOnly) node.hidden = accepted;
  for (const node of acceptedOnly) node.hidden = !accepted;
  resetConsent();
  showView('quote');
}

// 조회만 한다(POST view). 수락은 사람이 다시 동의하고 단추를 눌러야만 보낸다.
async function load({focus = false} = {}) {
  const run = ++seq;
  clearQuote();
  const token = currentToken();
  if (!token) {
    busy = false;
    fail('invalid', {focus});
    return;
  }
  busy = true;
  setTitle('heading');
  showView('loading');
  const {status, data} = await post('/api/quote/view', {token});
  if (run !== seq) return;
  busy = false;
  if (currentToken() !== token) return;
  if (status === 200) {
    const result = readQuote(data);
    if (result) {
      renderQuote(result, token);
      if (focus) focusView();
      return;
    }
    fail('uncertain', {focus});
    return;
  }
  if (status >= 400 && status < 500 && status !== 408 && status !== 429) fail('invalid', {focus});
  else fail('uncertain', {focus});
}

// 화면에 보인 견적과 새로 조회한 견적이 모든 칸(언어, 번호, 발행일, 합계, 항목의 순서와 글)에서 같은지 본다
function sameQuote(a, b) {
  if (!a || !b) return false;
  if (a.lang !== b.lang || a.number !== b.number || a.date !== b.date || a.total !== b.total) return false;
  if (a.acceptedAt !== b.acceptedAt || a.lines.length !== b.lines.length) return false;
  return a.lines.every((line, i) => LINE_KEYS.every(key => line[key] === b.lines[i][key]));
}

async function accept() {
  if (busy || view !== 'quote' || !viewed || !el.agree.checked || el.accept.disabled) return;
  const token = currentToken();
  if (!token || token !== viewed.token) return;
  const shown = viewed.quote;
  const run = ++seq;
  busy = true;
  el.accept.disabled = true;
  el.agree.disabled = true;
  el.accept.setAttribute('aria-busy', 'true');
  el.progress.textContent = text('accepting');
  el.progress.hidden = false;
  // 확인값은 15분만 유효하므로 수락 직전에 한 번 다시 조회해 새 확인값을 받는다
  const fresh = await post('/api/quote/view', {token});
  if (run !== seq) return;
  if (currentToken() !== token) { busy = false; return; }
  const latest = fresh.status === 200 ? readQuote(fresh.data) : null;
  if (!latest) {
    // 갱신에 실패하면 수락을 보내지 않고 조회 다시 하기만 남긴다
    busy = false;
    if (fresh.status >= 400 && fresh.status < 500 && fresh.status !== 408 && fresh.status !== 429) fail('invalid', {focus: true});
    else fail('uncertain', {focus: true});
    return;
  }
  if (latest.quote.acceptedAt !== null || !sameQuote(shown, latest.quote)) {
    // 이미 수락됐으면 그대로 보이고, 내용이 바뀌었으면 새 견적을 보이고 동의를 처음부터 다시 받는다
    busy = false;
    renderQuote(latest, token);
    focusView();
    return;
  }
  const proof = latest.proof;
  viewed = {token, proof, quote: latest.quote};
  const {status, data} = await post('/api/quote/accept', {token, proof, agree: true});
  if (run !== seq) return;
  busy = false;
  if (currentToken() !== token) return;
  const result = status === 200 ? readQuote(data) : null;
  if (result && result.quote.acceptedAt !== null) {
    renderQuote(result, token);
    focusView();
    return;
  }
  // 실패, 응답 유실, 확인값 만료는 결과를 모르는 상태로 두고 조회만 다시 하게 한다
  fail('uncertain', {focus: true});
}

// 동의 칸은 수락 전 견적이 보일 때만 바뀐다(보조 기술의 누름도 받는다)
el.agree.addEventListener('click', event => {
  if (busy || view !== 'quote' || !viewed) event.preventDefault();
});
el.agree.addEventListener('change', () => {
  el.accept.disabled = !(el.agree.checked && viewed && !busy && view === 'quote');
});
el.accept.addEventListener('click', () => { void accept(); });
// 다시 하기는 조회만 한다
el.retry.addEventListener('click', () => {
  if (busy) return;
  void load({focus: true});
});
// 링크가 바뀌면 이전 견적과 금액을 남기지 않고 새로 연다
window.addEventListener('hashchange', () => {
  seq += 1;
  busy = true;
  clearQuote();
  showView('loading');
  location.reload();
});
// 뒤로 가기 캐시에서 되살아난 화면은 지난 상태일 수 있어 다시 연다
window.addEventListener('pageshow', event => {
  if (!event.persisted) return;
  seq += 1;
  clearQuote();
  showView('loading');
  location.reload();
});

applyCopy();
setTitle('heading');
showView('loading');
void load();
