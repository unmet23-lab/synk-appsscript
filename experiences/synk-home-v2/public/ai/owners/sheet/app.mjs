/* 우리 가게 한 장을 적는 화면 (synk.im/ai/owners/sheet/)
 * 열여섯 줄 가운데 여섯 줄을 한 화면에 하나씩 묻는다. 오른쪽 종이 셋(답장, 네 장면, 명패)은 가상의 케이크 공방으로 만든 완성본이고,
 * 지금 묻는 줄에서 나온 구절만 진하게 남아 내 글이 어디에 쓰이는지 보인다. 왼쪽 빈 칸의 흐린 보기도 같은 가게가 적은 글이라 둘이 한 쌍이다.
 * 줄과 읽는 법은 shop-sheet.mjs, 이 기기에 두는 일은 store.mjs, 보내는 일은 send.mjs가 한다. 여기는 화면만 다룬다.
 * 들어오는 길: ?from=<보낸 곳>, #sheet=<다른 화면이 넘긴 한 장>. 둘 다 읽은 뒤 주소에서 한 장을 지운다. */
import { LINES, cleanSheet, countLines, packSheet, readSheetText, sheetText, unpackSheet } from './shop-sheet.mjs';
import { KEY, canKeep, forgetSheet, fromDesk, heldSheet, holdSheet, loadSheet, mergeSheet, putSheet, sameSheet, wiped } from './store.mjs';
import { NEED, check, fromKey, send, snsFrom } from './send.mjs';
import { dropSecondPress } from './press.mjs';

const $ = (s, root = document) => root.querySelector(s), $$ = (s, root = document) => [...root.querySelectorAll(s)];
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const LINE = Object.fromEntries(LINES.map(l => [l.id, l]));
/** 받는 세 가지와 그것을 만드는 두 줄씩. 이 차례로 묻는다 */
const LEGS = [['tent', '소개 한 줄', ['name', 'goods']], ['talk', '문의 답장', ['price', 'terms']], ['strip', '광고 대본', ['worry', 'why']]];
/** 먼저 묻는 여섯 줄 */
const FIRST = LEGS.flatMap(l => l[2]);
/** 그 줄을 적을 때 무대에 남는 종이. talk 답장, strip 네 장면, tent 명패. 없으면 셋이 함께 선다 */
const LIT = { name: 'tent', type: 'tent', line: 'tent', goods: 'tent', price: 'talk', who: 'strip', worry: 'strip', why: 'strip', proof: 'strip', act: 'talk', way: 'strip', tone: 'talk', mood: 'strip', avoid: 'strip', terms: 'talk' };
/** 여섯 줄 가운데 지금 몇째인지 */
const NTH = ['첫째 줄', '둘째 줄', '셋째 줄', '넷째 줄', '다섯째 줄', '마지막 줄'];
const HOW = '한 두 세 네 다섯 여섯 일곱 여덟 아홉 열 열한 열두 열세 열네 열다섯 열여섯'.split(' ');

const app = $('.app'), cam = $('.cam'), start = $('.start'), firstName = $('#first-name');
const from = fromKey(location.search), sns = snsFrom(window);
const kept = loadSheet();
/* before: 붙여서 바뀐 줄 { id: { was, now } }, left: 붙인 글에서 어느 줄에도 넣지 않은 글, lost: 다른 화면을 보는 사이에 보내지 못했다, saved: 이 기기에 남았다 */
const S = { view: 'open', at: 0, sheet: kept?.sheet ?? (wiped() ? null : fromDesk()) ?? {}, sent: kept?.sent ?? null, got: null, left: [], picked: {}, before: null, look: 'strip', email: '', typed: false, lost: false, saved: canKeep() };

dropSecondPress(() => `${S.view} ${S.at}`);

/* ---- 무대: 종이 위의 글 ---- */
const tent = $('.ob-tent'), card = [...tent.childNodes];
/** 명패에 우리 가게 이름을 크게 얹는다. 첫 화면에서 이름을 적는 동안과, 여섯 줄을 다 적어 예시가 물러난 뒤(메일 주소, 보낸 뒤)에 쓴다.
 *  돌아온 첫 화면이나 이름 칸이 없는 휴대폰에서는 소개 한 줄의 예시를 그대로 둔다 */
function paint() {
  const done = S.view === 'send' || S.view === 'sent', name = done ? S.sheet.name : S.view === 'open' && S.typed && firstName.offsetWidth ? firstName.value.trim() : '';
  cam.classList.toggle('blank', done);
  tent.replaceChildren(...(name ? [make('strong', 'plate', name.replace(/\n/g, ' '))] : card));
}

/* 카메라: 그 화면이 비워 둔 자리에 종이를 맞춘다. 값은 800x1000 바탕 위의 네모 */
const BOX = { all: [116, 46, 684, 922], talk: [118, 50, 676, 398], strip: [126, 418, 674, 682], tent: [210, 710, 678, 916] };
const phone = matchMedia('(max-width:560px),(max-width:1100px) and (orientation:portrait)');
/** 휴대폰 첫 화면에서 종이를 하나씩 고르는가. 키가 큰 휴대폰은 셋이 함께 보여 고르는 줄이 없다 */
const oneByOne = () => getComputedStyle($('.picks')).display !== 'none';
function aim(still) {
  const W = app.clientWidth, H = app.clientHeight, paperTone = app.dataset.tone === 'paper';
  let box = S.view === 'ask' ? LIT[FIRST[S.at]] : S.view === 'send' ? 'tent' : 'all', r;
  if (!phone.matches) {
    const low = H < 600, top = low ? 46 : box === 'all' ? 52 : 88, side = box === 'all' ? 12 : low ? 20 : 48;
    r = { x: W / 2 + side, y: top, w: W / 2 - side * 2, h: H - top - (low ? 28 : 62) };
  } else if (paperTone) {
    const band = parseFloat(getComputedStyle(app, '::before').top) || 0, head = $('.top').offsetHeight;
    r = { x: 20, y: head + 4, w: W - 40, h: band - head - ($('.stage .made').offsetHeight ? 38 : 24) }; // 한 장, 붙이기, 고르기에서는 띠가 머리줄뿐이라 무대를 접는다
  } else {
    const w = $(`[data-v="${S.view}"] [data-window]`).getBoundingClientRect(), a = app.getBoundingClientRect();
    r = { x: 8, y: w.top - a.top + 14, w: W - 16, h: w.height - 28 };
    if (S.view === 'open' && oneByOne()) box = S.look;
  }
  if (r.h < 40) { cam.style.visibility = 'hidden'; return; }
  cam.style.visibility = '';
  const [x0, y0, x1, y1] = BOX[box] || BOX.all, k = Math.min(r.w / (x1 - x0), r.h / (y1 - y0), Math.max(1.3, H / 760));
  if (still) cam.classList.add('still');
  cam.style.transform = `translate(${(r.x + (r.w - (x1 - x0) * k) / 2 - x0 * k).toFixed(2)}px,${(r.y + (r.h - (y1 - y0) * k) / 2 - y0 * k).toFixed(2)}px) scale(${k.toFixed(4)})`;
  if (still) { cam.getBoundingClientRect(); requestAnimationFrame(() => cam.classList.remove('still')); }
}
/* 그 줄이 쓰이는 종이만 밝히고, 종이 위에서는 그 줄에서 나온 구절만 진하게 남긴다 */
function light(paper, line = '') {
  if (paper) cam.dataset.lit = paper; else delete cam.dataset.lit;
  let any = false;
  for (const e of $$('[data-l]', cam)) { const on = e.dataset.l === line; e.classList.toggle('ink', on); any ||= on; }
  cam.classList.toggle('pick', any);
}
/** 화면이 바뀌었을 때의 빛 */
function lamp() {
  const id = FIRST[S.at];
  if (S.view === 'ask') light(LIT[id], id);
  else light(S.view === 'send' ? 'tent' : S.view === 'open' && phone.matches && oneByOne() ? S.look : '');
}

/* ---- 이 기기에 두기 ---- */
let timer = 0, edits = {}; // 이 화면에서 고쳤고 아직 저장하지 않은 줄
const tidy = (id, value) => cleanSheet({ [id]: value })[id] || '';
function keep() {
  clearTimeout(timer); timer = 0;
  const now = putSheet({ sheet: S.sheet, edits, sent: S.sent });
  S.saved = now.saved; S.sent = now.sent; told();
  if (now.saved) { edits = {}; follow(now.sheet); }
}
const later = () => { clearTimeout(timer); timer = setTimeout(keep, 350); };
addEventListener('pagehide', () => { if (timer) keep(); });
function edit(id, value) {
  const v = tidy(id, value);
  if (v === (S.sheet[id] || '')) return;
  if (v) S.sheet[id] = v; else delete S.sheet[id];
  edits[id] = v; later();
}
/** 다른 창에서 적거나 지운 줄을 이 화면에도 옮긴다. 이 화면에서 적고 있는 줄은 그대로다 */
function follow(sheet) {
  if (sameSheet(sheet, S.sheet)) { S.sheet = sheet; return; }
  S.sheet = sheet;
  if (S.view === 'open') drawOpen();
  if (S.view === 'ask' && tidy(FIRST[S.at], answer.value) !== (sheet[FIRST[S.at]] || '')) drawAsk();
  if (S.view === 'sheet') fillRows();
  if (S.view === 'clash') drawClash();
  if (S.view === 'sent') drawSent();
  paint();
}
function pull() {
  const now = loadSheet();
  if (!now && !wiped()) return; // 아직 저장한 적이 없거나 저장이 막혔다
  if (now?.sent && !(S.sent?.at >= now.sent.at)) S.sent = now.sent;
  follow(cleanSheet({ ...now?.sheet, ...edits }));
}
addEventListener('storage', e => { if (e.key === KEY || e.key === null) pull(); });
addEventListener('pageshow', e => { if (e.persisted) pull(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) pull(); });

/* ---- 화면 바꾸기 ---- */
let torn = false; // 다른 화면이 넘긴 한 장이 도중에 잘려 읽지 못했다
const TONE = { open: 'night', sent: 'night' };
const LOST = '인터넷이 끊겨 보내지 못했지만 적은 글은 그대로 남아 있습니다.', told_ = $('.told');
/** 저장이 되는지에 따라 달라지는 말과, 다른 화면을 보는 사이에 보내지 못했다는 알림 */
function told() {
  for (const e of $$('[data-if]')) e.hidden = (e.dataset.if === 'saved') !== S.saved;
  const on = S.lost && S.view !== 'send';
  if (told_.hidden === on) { told_.hidden = !on; $('p', told_).textContent = on ? LOST : ''; }
  app.style.setProperty('--told', on ? `${told_.offsetHeight}px` : '0px');
}
function show(view, { at = S.at, push = true, focus = true, still = false } = {}) {
  const was = S.view, moved = was !== view || at !== S.at;
  S.view = view; S.at = Math.min(Math.max(at, 0), FIRST.length - 1);
  if (was !== view) S.typed = false;
  if (view !== 'paste') torn = false;
  holdSheet(view === 'clash' ? S.got : null);
  app.dataset.view = view; app.dataset.tone = TONE[view] || 'paper';
  for (const v of $$('.v')) v.hidden = v.dataset.v !== view;
  for (const b of $$('.top [data-when]')) b.hidden = !b.dataset.when.split(' ').includes(view);
  ({ open: drawOpen, ask: drawAsk, sheet: drawSheet, paste: drawPaste, clash: drawClash, send: drawSend, sent: drawSent })[view]();
  legs(); paint(); lamp(); told();
  if (push && moved) history.pushState({ view, at: S.at }, ''); else history.replaceState({ view, at: S.at }, '');
  aim(still);
  const v = $(`[data-v="${view}"]`);
  if (moved && !matchMedia('(prefers-reduced-motion:reduce)').matches) {
    const box = $('.card,.scroll', v) || v;
    box.animate([{ opacity: 0, transform: `translateY(${view === was && at < S.at ? -14 : 14}px)` }, { opacity: 1, transform: 'none' }], { duration: TONE[was] !== TONE[view] ? 620 : 340, delay: TONE[was] !== TONE[view] ? 160 : 0, fill: 'backwards', easing: 'cubic-bezier(.22,1,.36,1)' });
  }
  if (focus) (view === 'ask' ? $('#answer') : view === 'paste' ? $('#pasted') : view === 'send' ? $('#email') : $('h1,h2', v))?.focus({ preventScroll: true });
}
addEventListener('popstate', e => {
  const st = e.state;
  if (!st) { history.replaceState({ view: S.view, at: S.at }, ''); return; } // 주소의 # 뒤만 바뀌었다
  // 다 고른 뒤에 앞으로 가서 고르기 화면을 만나거나, 새로 고쳐 메일 주소를 잊은 뒤에 보낸 뒤 화면을 만나면 한 장으로 돌린다
  show(st.view === 'clash' && !clashes().length || st.view === 'sent' && !S.email ? 'sheet' : st.view, { at: st.at, push: false });
});
$('.skip').addEventListener('click', e => { e.preventDefault(); $('#main').focus(); });
const back = () => history.back();

/* 받는 세 가지와 두 줄씩. 지나온 줄은 진한 막대로 차오르고, 지금 만드는 것의 이름이 굵다 */
function legs() {
  const nav = $(`[data-v="${S.view}"] .legs`);
  if (!nav) return;
  const here = S.view === 'ask' ? S.at : FIRST.length;
  nav.replaceChildren(...LEGS.map(([, name, ids]) => {
    const leg = make('div', 'leg');
    if (ids.includes(FIRST[here])) leg.classList.add('now');
    leg.append(...ids.map(id => {
      const i = FIRST.indexOf(id), b = make('button', i <= here ? 'on' : '');
      b.type = 'button'; b.setAttribute('aria-label', `${name}: ${LINE[id].label}`);
      if (i === here) b.setAttribute('aria-current', 'step');
      b.addEventListener('click', () => show('ask', { at: i }));
      return b;
    }), make('b', '', name));
    return leg;
  }));
}

/* 첫 화면 */
function drawOpen() {
  const old = countLines(S.sheet) > 0;
  $('[data-start]').textContent = old ? '이어서 적기' : '여섯 줄 적기';
  if (document.activeElement !== firstName) firstName.value = S.sheet.name || '';
  for (const b of $$('[data-look]')) b.setAttribute('aria-pressed', String(b.dataset.look === S.look));
}
for (const b of $$('[data-look]')) b.addEventListener('click', () => { S.look = b.dataset.look; drawOpen(); lamp(); aim(); });
firstName.addEventListener('input', () => { S.typed = true; edit('name', firstName.value); paint(); drawStart(); });
const drawStart = () => { $('[data-start]').textContent = countLines(S.sheet) > (S.sheet.name ? 1 : 0) ? '이어서 적기' : '여섯 줄 적기'; };
start.addEventListener('submit', e => {
  e.preventDefault();
  const next = FIRST.findIndex(id => !S.sheet[id]);
  next < 0 ? show('sheet') : show('ask', { at: next });
});

/* 한 줄씩 묻기 */
const answer = $('#answer'), askErr = $('#ask-err'), next = $('[data-next]'), count = $('[data-count]');
const fit = t => { if (!CSS.supports('field-sizing', 'content')) { t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; } };
function dress() {
  const l = LINE[FIRST[S.at]], n = [...answer.value].length;
  answer.classList.toggle('long', n > (phone.matches ? 44 : 62) || answer.value.includes('\n'));
  count.hidden = n < l.max * .85; count.textContent = `${n.toLocaleString('ko-KR')} / ${l.max.toLocaleString('ko-KR')}`;
  const last = S.at === FIRST.length - 1, blank = !answer.value.trim();
  next.textContent = last ? '소개, 답장, 대본 받기' : blank && !NEED.includes(l.id) ? '건너뛰기' : '다음';
  next.classList.toggle('pale', blank && !last && !NEED.includes(l.id));
  fit(answer);
}
/** 보기 글의 짧은 토막(「그림 추가 5,000원」)이 줄 끝에서 갈라지지 않게 묶고, 긴 것이 둘이면 한 줄에 하나씩 놓는다 */
const together = s => {
  const parts = s.split(', ');
  return parts.map(x => (x.length < 16 ? x.replace(/ /g, '\u00a0') : x)).join(parts.length === 2 && s.length > 26 ? ',\n' : ', ');
};
function drawAsk() {
  const l = LINE[FIRST[S.at]];
  $('[data-nth]').textContent = NTH[S.at];
  $('[data-q-ask]').textContent = l.ask.replace(/ (?=점은)/g, '\u00a0').replace(/(꼭|추가) /g, '$1\u00a0'); // 「꼭 알릴 점은」, 「추가 비용은」이 줄 끝에서 갈라지지 않게
  answer.value = S.sheet[l.id] || ''; answer.placeholder = together(l.eg); answer.maxLength = l.max;
  answer.enterKeyHint = l.id === 'name' ? 'next' : 'enter';
  askErr.textContent = ''; answer.removeAttribute('aria-invalid');
  dress();
}
answer.addEventListener('input', () => { edit(FIRST[S.at], answer.value); askErr.textContent = ''; answer.removeAttribute('aria-invalid'); dress(); });
answer.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.isComposing) return;
  if (FIRST[S.at] === 'name' || e.ctrlKey || e.metaKey) { e.preventDefault(); $('.v-ask .card').requestSubmit(); }
});
function lack() {
  const id = NEED.find(x => !S.sheet[x]);
  if (!id) return false;
  show('ask', { at: FIRST.indexOf(id) });
  askErr.textContent = '가게 이름과 파는 것은 꼭 적어야 합니다.'; answer.setAttribute('aria-invalid', 'true');
  return true;
}
$('.v-ask .card').addEventListener('submit', e => {
  e.preventDefault();
  const id = FIRST[S.at];
  if (NEED.includes(id) && !S.sheet[id]) { askErr.textContent = '가게 이름과 파는 것은 꼭 적어야 합니다.'; answer.setAttribute('aria-invalid', 'true'); answer.focus(); return; }
  if (S.at < FIRST.length - 1) show('ask', { at: S.at + 1 });
  else if (!lack()) show('send');
});

/* 한 장 전체 */
const lines = $('.lines'), undo = $('[data-undo]'), wipe = $('.wipe');
const rows = LINES.map(l => {
  const row = make('label', 'ln'), name = make('span', '', l.label), t = make('textarea');
  t.rows = 1; t.maxLength = l.max; t.placeholder = l.ask;
  t.addEventListener('input', () => { edit(l.id, t.value); row.classList.toggle('on', !!S.sheet[l.id]); undo.hidden = !undoable().length; fit(t); });
  t.addEventListener('focus', () => light(LIT[l.id] || '', l.id));
  row.append(name, t);
  return { id: l.id, row, t };
});
lines.append(...rows.map(r => r.row));
lines.addEventListener('focusout', e => { if (!lines.contains(e.relatedTarget)) light(''); });
/** 화면에 적힌 글이 한 장과 다른 칸만 다시 채운다. 적고 있는 칸의 커서와 끝의 빈칸을 건드리지 않는다 */
function fillRows() {
  for (const r of rows) { if (tidy(r.id, r.t.value) !== (S.sheet[r.id] || '')) r.t.value = S.sheet[r.id] || ''; r.row.classList.toggle('on', !!S.sheet[r.id]); fit(r.t); }
  undo.hidden = !undoable().length;
}
/** 붙여서 바뀐 줄 가운데 그 뒤에 손대지 않은 줄. 붙인 뒤에 직접 적은 글은 되돌리지 않는다 */
const undoable = () => Object.keys(S.before || {}).filter(id => (S.sheet[id] || '') === S.before[id].now);
function drawSheet() {
  $('.left').hidden = !S.left.length; $('.left p').textContent = some(S.left, 6, 80, '\n');
  fillRows(); wipe.hidden = true; $('[data-wipe-desk]').hidden = !fromDesk(); $('[data-sheet-note]').textContent = '';
}
$('[data-send]').addEventListener('click', () => { if (!lack()) show('send'); });
$('[data-wipe]').addEventListener('click', () => { wipe.hidden = false; $('[data-wipe-no]').focus(); wipe.scrollIntoView({ block: 'nearest' }); });
$('[data-wipe-no]').addEventListener('click', () => { wipe.hidden = true; $('[data-wipe]').focus(); });
$('[data-wipe-yes]').addEventListener('click', () => {
  S.sheet = {}; edits = {}; S.sent = null; S.before = null; S.got = null; S.left = []; S.lost = false; clearTimeout(timer); timer = 0; forgetSheet();
  firstName.value = ''; pasted.value = ''; S.look = 'strip'; show('open');
});
undo.addEventListener('click', () => { const was = S.before; for (const id of undoable()) edit(id, was[id].was); S.before = null; S.left = []; keep(); drawSheet(); });

/* 글로 복사하기 */
const day = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  const t = make('textarea', 'vh'); t.value = text; document.body.append(t); t.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch {}
  t.remove(); return ok;
}
for (const b of $$('[data-copy]')) b.addEventListener('click', async () => {
  const label = $('b', b) || b, was = b.dataset.was || (b.dataset.was = label.textContent);
  label.textContent = await copy(sheetText(S.sheet, { date: day() })) ? '복사했습니다' : '복사하지 못했습니다';
  clearTimeout(b.timer); b.timer = setTimeout(() => { label.textContent = was; }, 2600);
});

/* 적어 둔 글 붙이기와, 다른 화면이 넘긴 한 장 */
const pasted = $('#pasted'), read = $('#paste-read'), take = $('[data-take]');
const listed = ids => LINES.filter(l => ids.includes(l.id)).map(l => l.label).join(', ');
/** 남은 글을 앞에서부터 몇 줄만, 긴 줄은 줄여서 */
const some = (left, most, long, gap = ', ') => left.slice(0, most).map(t => ([...t].length > long ? `${[...t].slice(0, long).join('').trim()}…` : t)).join(gap) + (left.length > most ? `${gap === '\n' ? gap : ' '}외 ${left.length - most}줄` : '');
/** 수업 활동지를 옮긴 글이다: 활동지에 인쇄된 묻는 말이 들어 있다. 사진에서 뽑은 글은 묻는 말 가운데서도 줄이 바뀐다 */
const fromPaper = text => { const tight = s => s.replace(/[^\p{L}\p{N}]/gu, ''), all = tight(text); return LINES.some(l => all.includes(tight(l.ask))); };
function look(left = []) {
  const got = readSheetText(pasted.value, left), ids = Object.keys(got), row = (head, text) => { const r = make('span'); r.append(`${head} `, make('span', '', text)); return r; };
  take.disabled = !ids.length;
  read.replaceChildren(...(ids.length ? [row(`${HOW[ids.length - 1]} 줄을 읽었습니다.`, listed(ids)), ...(left.length ? [row('남은 글', some(left, 3, 30))] : [])] : left.length > 1 && fromPaper(pasted.value) ? ['답이 뒤로 몰려 어느 번호의 답인지 알 수 없습니다. 늘 쓰던 AI에 사진을 올려 「번호대로 옮겨 줘」라고 적고 받은 글을 붙이면 됩니다.'] : pasted.value.trim() ? ['채울 내용을 찾지 못했습니다. 한 줄씩 직접 적을 수 있습니다.'] : torn ? ['도중에 글이 잘려 읽지 못했으니 적어 둔 글을 복사해 이 칸에 붙이면 됩니다.'] : []));
  return got;
}
pasted.addEventListener('input', () => look());
const drawPaste = () => look();
$('.v-paste .card').addEventListener('submit', e => { e.preventDefault(); const left = [], got = look(left); if (countLines(got)) receive(got, undefined, left); });
/** 새로 들어온 한 장: 빈 줄은 채우고, 이미 다른 글이 있는 줄은 고르게 한다. 고르는 동안에는 적힌 글을 건드리지 않아, 이전으로 나가면 받기 전 그대로다 */
function receive(got, opt, left = []) {
  S.got = cleanSheet(got); S.left = left; S.picked = {};
  clashes().length ? show('clash', opt) : settle(opt);
}
const clashes = () => (S.got ? mergeSheet(S.sheet, S.got).clash : []);
function settle(opt) {
  const old = { ...S.sheet }, m = mergeSheet(old, S.got), put = m.filled.map(id => [id, m.sheet[id]]);
  for (const { id, theirs } of m.clash) if (S.picked[id] === 'theirs') put.push([id, theirs]);
  S.before = countLines(old) ? Object.fromEntries(put.map(([id, now]) => [id, { was: old[id] || '', now }])) : null; S.got = null;
  for (const [id, v] of put) edit(id, v);
  pasted.value = '';
  keep(); show('sheet', opt);
  if (!m.clash.length && m.filled.length) $('[data-sheet-note]').textContent = `${HOW[m.filled.length - 1]} 줄을 채웠습니다.`;
}
const pairs = $('.pairs');
function drawClash() {
  pairs.replaceChildren(...clashes().map(({ id, mine, theirs }) => {
    const f = make('fieldset', 'pair');
    f.append(make('legend', '', LINE[id].label), ...[['mine', '지금 적힌 글', mine], ['theirs', '새로 넣은 글', theirs]].map(([k, name, text]) => {
      const row = make('label'), r = make('input'), cell = make('p', '', text);
      r.type = 'radio'; r.name = `pick-${id}`; r.value = k; r.checked = (S.picked[id] || 'mine') === k;
      r.addEventListener('change', () => { S.picked[id] = k; });
      const tag = make('span'); tag.append(r, name);
      row.append(tag, cell);
      return row;
    }));
    return f;
  }));
}
$('[data-settle]').addEventListener('click', () => settle({ push: false }));

/* 보내기 */
const email = $('#email'), agree = $('#agree'), sendErr = $('#send-err'), fire = $('[data-fire]');
let busy = false;
function drawSend() { email.value = S.email; sendErr.textContent = S.lost ? LOST : ''; S.lost = false; for (const e of [email, agree]) e.removeAttribute('aria-invalid'); }
email.addEventListener('input', () => { S.email = email.value; sendErr.textContent = ''; email.removeAttribute('aria-invalid'); });
agree.addEventListener('change', () => { sendErr.textContent = ''; agree.removeAttribute('aria-invalid'); });
$('.v-send .card').addEventListener('submit', async e => {
  e.preventDefault();
  if (busy) return;
  const put = { sheet: { ...S.sheet }, email: email.value.trim(), agree: agree.checked, from, sns, again: !!S.sent }, wrong = check(put);
  if (wrong === 'need') { lack(); return; }
  if (wrong) {
    const at = wrong === 'email' ? email : agree;
    sendErr.textContent = wrong === 'email' ? '메일 주소를 바르게 적어야 합니다.' : '동의 항목을 눌러야 보낼 수 있습니다.';
    at.setAttribute('aria-invalid', 'true'); at.focus(); return;
  }
  busy = true; fire.setAttribute('aria-disabled', 'true'); fire.textContent = '보내고 있습니다'; sendErr.textContent = '';
  const ok = await send(put);
  busy = false; fire.removeAttribute('aria-disabled'); fire.textContent = '보내기';
  if (!ok) { if (S.view === 'send') sendErr.textContent = LOST; else if (countLines(S.sheet)) { S.lost = true; told(); aim(true); } return; }
  S.sent = { at: Date.now(), sheet: put.sheet }; S.left = []; S.email = put.email; agree.checked = false; keep();
  show('sent', { push: false });
});
/** 광고를 맡기실 분은 같은 한 장을 들고 PULSE 의뢰서로 간다. 새 의뢰를 받기 시작하는 때부터 보인다 */
const toPulse = $('[data-pulse]'), PULSE = toPulse.href, PULSE_OPENS = Date.parse('2027-01-04T00:00:00+09:00');
function drawSent() {
  $('[data-sent-to]').textContent = S.email;
  const sheet = S.sheet; toPulse.hidden = Date.now() < PULSE_OPENS;
  packSheet(sheet).then(code => { if (sheet === S.sheet) toPulse.href = `${PULSE}#sheet=${code}`; });
}
$('[data-again]').addEventListener('click', () => show('sheet'));

/* 이전, 머리줄 */
for (const b of $$('[data-back]')) b.addEventListener('click', back);
for (const b of $$('[data-go]')) b.addEventListener('click', () => { if (S.view !== b.dataset.go) show(b.dataset.go); });

/* 자판이 올라오면 남은 높이에 맞춘다 */
const vv = window.visualViewport;
const size = () => {
  // 두 손가락으로 키운 동안에는 그대로 둔다. 자판 때문에 줄어든 때만 맞춘다
  if (vv && vv.scale < 1.01) for (const [k, v] of [['--vh', vv.height], ['--vt', vv.offsetTop]]) document.documentElement.style.setProperty(k, `${Math.round(v)}px`);
  app.toggleAttribute('data-low', phone.matches && app.clientHeight < 520);
  aim(true);
};
vv?.addEventListener('resize', size); vv?.addEventListener('scroll', size); addEventListener('resize', size); phone.addEventListener('change', () => { paint(); lamp(); aim(true); });

/* 시작 */
/** 주소에 실려 온 한 장. 실린 것이 없으면 undefined, 도중에 잘려 읽지 못했으면 null */
async function carried() {
  const code = /^#sheet=([\w-]*)/.exec(location.hash)?.[1]; // 옮기다 뒤에 붙은 마침표나 빈칸은 지나친다
  if (code === undefined) return undefined;
  history.replaceState({ view: S.view, at: S.at }, '', location.pathname + location.search);
  return unpackSheet(code);
}
function welcome(sheet, opt) {
  if (sheet === null) { torn = true; show('paste', opt); }
  else if (sheet && !sameSheet(sheet, S.sheet)) receive(sheet, opt);
}
const come = await carried(), held = heldSheet();
size();
show('open', { push: false, focus: false, still: true });
welcome(come === undefined ? held ?? undefined : come, { focus: false });
addEventListener('hashchange', async () => welcome(await carried()));
document.fonts?.ready.then(() => { aim(true); cam.classList.add('set'); });
