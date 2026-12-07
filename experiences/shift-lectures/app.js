// SHIFT AI 출강 안내 화면(2026-12-07 확정 시안 A 3차). 글은 글자 그대로 넣고 HTML 조각을 만들지 않는다.
import {
  AUDIENCES, WORRY, PROGRAM_FORMATS, INSTRUCTORS, PROOF, SCHEDULE, FACTS, LINKS,
} from './data.mjs?v=3';
import {
  lectureById, lecturesFor, filterToShow, planInfo, buildDirectMail, directMailContext,
} from './core.mjs?v=3';

document.documentElement.classList.remove('no-js');

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const two = (n) => String(n).padStart(2, '0');
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const smooth = () => (reduced() ? 'auto' : 'smooth');

/** 요소 하나를 만든다. 속성 값은 setAttribute로, 글은 글자 그대로 넣는다. */
function h(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  node.append(...kids.flat(Infinity).filter((k) => k != null && k !== false));
  return node;
}
const pillSpan = () => h('span', { class: 'jl-pill', 'aria-hidden': 'true' });
const arrow = (ch) => h('span', { class: 'arr', 'aria-hidden': 'true', text: ch });
const noLabel = (l) => (l.no ? two(l.no) : '시범');

/* ---------- 젤리 고르는 줄: 앞쪽 끝이 먼저 닿는 0.48초 움직임, 키보드 화살표 ---------- */
function mountJelly(bar, { value, pickFn } = {}) {
  const pill = bar.querySelector('.jl-pill');
  const tabs = () => $$('[role=tab],[role=radio]', bar);
  let at = null;
  const place = (b, move) => {
    if (!b || !pill) return;
    const to = { x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, ht: b.offsetHeight };
    if (move && at && !reduced() && pill.animate && (at.x !== to.x || at.w !== to.w) && at.y === to.y) {
      const right = to.x > at.x;
      const mix = (a, c, t) => a + (c - a) * t;
      const l = right ? mix(at.x, to.x, 0.22) : mix(at.x, to.x, 0.78);
      const r = right ? mix(at.x + at.w, to.x + to.w, 0.78) : mix(at.x + at.w, to.x + to.w, 0.22);
      pill.animate([
        { transform: `translate(${at.x}px,${to.y}px) scaleY(1)`, width: `${at.w}px` },
        { transform: `translate(${l}px,${to.y}px) scaleY(.88)`, width: `${r - l}px`, offset: 0.45 },
        { transform: `translate(${to.x}px,${to.y}px) scaleY(1.05)`, width: `${to.w}px`, offset: 0.78 },
        { transform: `translate(${to.x}px,${to.y}px) scaleY(1)`, width: `${to.w}px` },
      ], { duration: 480, easing: 'cubic-bezier(.3,.7,.25,1)' });
    }
    pill.style.transform = `translate(${to.x}px,${to.y}px)`;
    pill.style.width = `${to.w}px`;
    pill.style.height = `${to.ht}px`;
    at = to;
  };
  const choose = (b, { focus = false, silent = false, move = true } = {}) => {
    if (!b) return;
    for (const t of tabs()) {
      const sel = t === b;
      t.setAttribute(t.getAttribute('role') === 'radio' ? 'aria-checked' : 'aria-selected', String(sel));
      t.tabIndex = sel ? 0 : -1;
    }
    place(b, move);
    if (focus) b.focus();
    if (bar.scrollWidth > bar.clientWidth) {
      bar.scrollTo({ left: b.offsetLeft - (bar.clientWidth - b.offsetWidth) / 2, behavior: smooth() });
    }
    if (!silent && pickFn) pickFn(b.dataset.v, b);
  };
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('[role=tab],[role=radio]');
    if (b && bar.contains(b)) choose(b);
  });
  bar.addEventListener('keydown', (e) => {
    const list = tabs();
    const i = list.indexOf(document.activeElement);
    if (i < 0) return;
    const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (k) { e.preventDefault(); choose(list[(i + k + list.length) % list.length], { focus: true }); }
    if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); choose(list[e.key === 'Home' ? 0 : list.length - 1], { focus: true }); }
  });
  const current = () => tabs().find((t) => t.getAttribute('aria-selected') === 'true' || t.getAttribute('aria-checked') === 'true');
  const first = tabs().find((t) => t.dataset.v === value) || tabs()[0];
  bar.classList.add('on');
  choose(first, { silent: true, move: false });
  const refit = () => { if (bar.isConnected) place(current(), false); };
  requestAnimationFrame(refit);
  addEventListener('resize', refit);
  document.fonts?.ready.then(refit);
  return { pick: (v, o) => choose(tabs().find((t) => t.dataset.v === v), o), refit };
}

/** 글 복사. 클립보드가 막히면 화면 밖 글 칸으로 한 번 더 시도한다. */
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* 아래로 */ }
  const ta = h('textarea', { class: 'sr-copy', readonly: true, 'aria-hidden': 'true' });
  ta.value = text;
  document.body.append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

/** 화면에 들어올 때 한 번 떠오르는 등장. 움직임 줄이기면 바로 보인다. */
function reveal() {
  const els = $$('[data-reveal]');
  if (reduced() || !('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
  const io = new IntersectionObserver((es) => es.forEach((x) => {
    if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); }
  }), { rootMargin: '0px 0px -8% 0px' });
  els.forEach((e) => io.observe(e));
}

/* ---------- 위 막대 ---------- */
const top = $('#top');
const solid = () => top.classList.toggle('solid', scrollY > 40);
addEventListener('scroll', solid, { passive: true });
solid();

/* ---------- 과정 상세: 왼쪽 과정명과 고민, 오른쪽 스펙과 남는 것, 아래 접힘 상세 ---------- */
const stageIn = $('#stageIn');
const planHost = $('#planHost');
let current = '';

const specOf = (l) => h('dl', { class: 'spec' },
  [['대상', l.audienceText], ['시간', l.durationText], ['인원', l.capacityText]].map(([k, v]) => h('div', {}, h('dt', { text: k }), h('dd', { text: v }))));

function planOf(l) {
  const pre = [
    ['사전 준비', l.accountText],
    ['권장 인원 상세', l.capacityText + (l.capacityNote ? `. ${l.capacityNote}` : '')],
    ['자가 점검', l.selfCheck],
  ];
  return h('details', { class: 'plan', 'data-qa': 'plan' },
    h('summary', {}, '커리큘럼 및 운영 상세', h('span', { text: planInfo(l) })),
    h('div', { class: 'plan-body plan-grid' },
      h('div', { class: 'pre' }, pre.map(([k, v]) => h('div', {}, h('b', { text: k }), h('span', { text: v })))),
      h('div', {},
        h('p', { class: 'plan-sub first', text: '차시별 진행 순서' }),
        h('table', { class: 'steps' }, h('tbody', {}, l.steps.map((s, i) => h('tr', {},
          h('td', { text: two(i + 1) }), h('td', { text: s.text }), h('td', { text: s.minutes != null ? `${s.minutes}분` : '' }))))),
        l.extra && h('p', { class: 'plan-extra', text: l.extra }),
        h('p', { class: 'plan-sub', text: '진행 원칙' }),
        h('ul', { class: 'bounds' }, l.boundaries.map((b) => h('li', { text: b }))))));
}

function drawStage(id) {
  const l = lectureById(id);
  stageIn.dataset.lecture = id;
  stageIn.replaceChildren(
    h('div', {},
      h('p', { class: 'st-kind' }, h('span', { class: 'mono', text: noLabel(l) }), l.kind),
      h('h3', { class: 'st-title', 'data-qa': 'stage-title', text: l.title }),
      h('p', { class: 'st-worry', text: WORRY[id] }),
      h('div', { class: 'st-go' }, h('a', { class: 'txt', href: '#inquiry', 'data-ask': id, 'data-qa': 'lecture-ask' }, '이 과정으로 문의하기 ', arrow('→')))),
    h('div', {},
      specOf(l),
      h('div', { class: 'st-block' }, h('h4', { text: '수업 후 남는 것' }), h('ul', { class: 'tk', 'data-qa': 'takeaways' }, l.takeaways.map((t) => h('li', { text: t }))))));
  planHost.replaceChildren(planOf(l));
}

// 과정을 빠르게 연달아 바꾸면 앞서 예약한 교체를 지우고, 교체할 때도 지금 고른 과정일 때만 그린다.
let swapTimer = 0;
function showLecture(id) {
  clearTimeout(swapTimer);
  swapTimer = 0;
  if (id === current && stageIn.dataset.lecture === id) { stageIn.classList.remove('out'); return; }
  current = id;
  const swap = () => {
    swapTimer = 0;
    if (id !== current) return;
    drawStage(id);
    stageIn.classList.remove('out');
    if (!reduced() && stageIn.animate) stageIn.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
  };
  if (reduced() || !stageIn.childElementCount) swap();
  else { stageIn.classList.add('out'); swapTimer = setTimeout(swap, 150); }
}
// 문의에는 무대에 남은 글이 아니라 지금 고른 과정을 넣는다.
stageIn.addEventListener('click', (e) => {
  const a = e.target.closest('[data-ask]');
  if (a) setInquiryContext(directMailContext('과정', current || a.dataset.ask));
});

/** 페이지 안에서 옮긴 곳으로 키보드 초점도 함께 옮긴다. 초점을 받지 못하는 구역은 tabindex -1을 준다. */
function focusInto(el) {
  if (!el) return;
  if (!el.matches('a[href],button,input,select,textarea,[tabindex]')) el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
}

/* ---------- 대상과 과정 고르기 ---------- */
const audBar = $('#audBar');
audBar.append(...[{ id: '', label: '전체' }, ...AUDIENCES].map((a) => h('button', { type: 'button', role: 'tab', 'data-v': a.id, 'data-qa': 'audience-pick', text: a.label })));
let lecJelly = null;
function buildLecBar(aud, want) {
  const list = lecturesFor(aud || null);
  const bar = h('div', { class: 'jl jl-lec', id: 'lecBar', role: 'tablist', 'aria-label': '과정' }, pillSpan(),
    list.map((l) => h('button', { type: 'button', role: 'tab', id: `lec-tab-${l.id}`, 'aria-controls': 'lecPanel', 'data-qa': 'lecture-pick', 'data-v': l.id },
      h('span', { class: 'n', text: noLabel(l) }), l.title)));
  $('#lecBar').replaceWith(bar);
  const ids = list.map((l) => l.id);
  const pick = want && ids.includes(want) ? want : ids.includes(current) ? current : ids[0];
  lecJelly = mountJelly(bar, { value: pick, pickFn: (v) => { labelPanel(v); showLecture(v); } });
  labelPanel(pick);
  if (pick !== current) showLecture(pick);
}
/** 과정 상세 칸(탭 패널)의 이름을 고른 과정 탭에 잇는다. */
function labelPanel(id) {
  $('#lecPanel').setAttribute('aria-labelledby', `lec-tab-${id}`);
}
const audJelly = mountJelly(audBar, { value: '', pickFn: (v) => buildLecBar(v) });

/** 다른 구역에서 과정 하나를 열고 그 무대로 옮긴다. 시범 수업처럼 전체 목록에 없는 과정은 그 대상 목록으로 바꿔 연다. */
function openLecture(id) {
  if (!lectureById(id)) return;
  if ($$('#lecBar [data-v]').some((x) => x.dataset.v === id)) lecJelly.pick(id);
  else {
    const aud = filterToShow(id);
    audJelly.pick(aud, { silent: true });
    buildLecBar(aud, id);
  }
  const panel = $('#lecPanel');
  panel.scrollIntoView({ behavior: smooth(), block: 'start' });
  // 다음 Tab이 연 과정의 「이 과정으로 문의하기」로 이어지게 상세 칸으로 초점을 옮긴다.
  focusInto(panel);
}

/* ---------- 진행 형태: 헤어라인 인덱스와 아틀리에 무대 ---------- */
const fmtIndex = $('#fmtIndex');
const fmtStage = $('#fmtStage');
fmtIndex.append(...PROGRAM_FORMATS.map((f, i) => h('button', {
  type: 'button', class: 'fmt-row', role: 'tab', id: `fmt-tab-${f.id}`, 'aria-controls': `fmt-panel-${f.id}`,
  'aria-selected': String(i === 0), tabindex: i === 0 ? 0 : -1, 'data-fmt': f.id, 'data-qa': 'format-pick',
},
h('span', { class: 'fr-no', text: f.no }),
h('span', { class: 'fr-main' }, h('span', { class: 'fr-title', text: f.title }), h('span', { class: 'fr-tag', text: f.tag })),
h('span', { class: 'fr-dur' }, f.duration, arrow('→')))));
fmtStage.append(...PROGRAM_FORMATS.map((f, i) => h('div', {
  class: i === 0 ? 'fp on' : 'fp', role: 'tabpanel', id: `fmt-panel-${f.id}`, 'aria-labelledby': `fmt-tab-${f.id}`, inert: i !== 0, 'data-qa': 'format-panel',
},
h('p', { class: 'fp-meta' }, h('span', { class: 'mono', text: f.no }), h('span', { text: f.duration }), h('span', { class: 'fp-tag', text: f.tag })),
h('h3', { class: 'fp-title', text: f.title }),
h('p', { class: 'fp-sum', text: f.summary }),
h('dl', { class: 'fp-spec' }, h('div', {}, h('dt', { text: '대상' }), h('dd', { text: f.audience })), h('div', {}, h('dt', { text: '규모' }), h('dd', { text: f.capacity }))),
h('div', { class: 'fp-hl' }, h('p', { class: 'fp-k', text: f.highlightLabel }), h('p', { text: f.highlight })),
h('div', { class: 'fp-links' },
  h('p', { class: 'fp-k', text: '연계 과정 바로 보기' }),
  h('ul', {}, f.links.map((k) => h('li', {}, h('button', { type: 'button', 'data-go-lec': k.from, 'data-qa': 'format-lecture' }, h('span', { text: k.label }), arrow('↑')))))),
h('div', { class: 'fp-cta' },
  h('a', { class: 'txt', href: '#inquiry', 'data-fmt-ask': f.id, 'data-qa': 'format-ask' }, '이 포맷으로 문의하기 ', arrow('→')),
  h('small', { text: '선택한 포맷을 메일 문의에 바로 연결합니다.' })))));

function showFormat(id, focus = false) {
  for (const b of $$('.fmt-row', fmtIndex)) {
    const on = b.dataset.fmt === id;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
    if (on && focus) b.focus();
  }
  for (const p of $$('.fp', fmtStage)) {
    const on = p.id === `fmt-panel-${id}`;
    p.classList.toggle('on', on);
    p.inert = !on;
  }
}
fmtIndex.addEventListener('click', (e) => {
  const b = e.target.closest('[data-fmt]');
  if (b) showFormat(b.dataset.fmt);
});
fmtIndex.addEventListener('keydown', (e) => {
  const rows = $$('.fmt-row', fmtIndex);
  const i = rows.indexOf(document.activeElement);
  if (i < 0) return;
  const k = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  const to = k ? rows[(i + k + rows.length) % rows.length] : e.key === 'Home' ? rows[0] : e.key === 'End' ? rows[rows.length - 1] : null;
  if (!to) return;
  e.preventDefault();
  showFormat(to.dataset.fmt, true);
});
fmtStage.addEventListener('click', (e) => {
  const lec = e.target.closest('[data-go-lec]');
  if (lec) { openLecture(lec.dataset.goLec); return; }
  const ask = e.target.closest('[data-fmt-ask]');
  if (ask) setInquiryContext(directMailContext('포맷', ask.dataset.fmtAsk));
});
// 빛 결: 포인터를 따라 아주 옅은 샴페인 빛이 흐른다. CSS 변수 둘만 CSSOM으로 적는다(움직임 줄이기에서는 CSS가 끈다).
const glow = (el) => el.addEventListener('pointermove', (e) => {
  const r = el.getBoundingClientRect();
  el.style.setProperty('--mx', `${Math.round(e.clientX - r.left)}px`);
  el.style.setProperty('--my', `${Math.round(e.clientY - r.top)}px`);
});
if (!reduced()) [fmtStage, $('#mailStage')].forEach(glow);

/* ---------- 강사 ---------- */
$('#stats').append(...PROOF.map((n) => h('div', { class: 'stat' }, h('b', { text: n.n }), h('span', { text: n.label }))));
$('#people').append(...INSTRUCTORS.map((p) => h('article', { class: 'person', 'data-reveal': true },
  h('div', { class: 'ph' }, h('img', { src: p.img, alt: p.alt, loading: 'lazy', width: p.imgSize, height: p.imgSize })),
  h('div', {},
    h('h3', { text: p.name }),
    h('p', { class: 'role', text: p.role }),
    h('p', { class: 'lead', text: p.lead }),
    p.facts.length > 0 && h('div', { class: 'facts' }, p.facts.map(([k, v]) => h('div', {}, h('b', { text: k }), h('span', { text: v })))),
    h('div', { class: 'chans' }, p.channels.map((c) => h('a', { class: 'txt', href: c.href, target: '_blank', rel: 'noopener noreferrer' },
      `${c.label} `, arrow('↗'))))))));
// 수상 명판: 위 두 개는 큰 명판, 나머지는 아래 한 줄 타일.
const lead = INSTRUCTORS.find((p) => p.awards.length);
if (lead) {
  const meta = (a) => h('p', { class: 'hon-meta' }, h('span', { class: 'mono', text: a.month }), h('span', { text: a.org }));
  $('#honors').append(
    h('div', { class: 'honors-h' }, h('p', { text: lead.awardsTitle }), h('span', { text: lead.awardsAsOf })),
    h('div', { class: 'hon-top' }, lead.awards.slice(0, 2).map((a) => h('article', { class: 'plaque', 'data-qa': 'plaque' }, meta(a), h('h3', { text: a.title }), h('p', { text: a.sub })))),
    h('div', { class: 'hon-sub' }, lead.awards.slice(2).map((a) => h('article', { class: 'tile', 'data-qa': 'honor-tile' }, meta(a), h('h4', { text: a.title }), h('p', { text: a.sub })))));
}
$('#ops').append(...SCHEDULE.map((s) => h('li', {}, h('span', { class: 'big', text: s.time }), h('span', { text: s.what }), h('small', { text: s.when }))));

/* ---------- 출강 문의: 메일 직통 ---------- */
// 과정이나 포맷의 「문의하기」를 눌렀을 때만 선택을 보이고 메일 제목과 본문에 넣는다. 탭만 넘길 때는 건드리지 않는다.
let inqCtx = null;
function drawMail() {
  const m = buildDirectMail(inqCtx, FACTS.email);
  $('#mailHero').href = m.hero;
  $('#mailBtn').href = m.href;
  $('#mailCtx').hidden = !inqCtx;
  $('#mailCtxText').replaceChildren(...(inqCtx ? [`선택한 ${inqCtx.kind}: `, h('b', { text: inqCtx.label })] : []));
}
function setInquiryContext(ctx) {
  if (!ctx) return;
  inqCtx = ctx;
  drawMail();
}
$('#ctxClear').addEventListener('click', () => { inqCtx = null; drawMail(); $('#mailHero').focus(); });
$('#privacy').textContent = FACTS.privacy;
$('#pdfBtn').href = LINKS.pdf;
$('#pdfBtn').setAttribute('download', LINKS.pdfName);
let copyTimer = 0;
$('#copyBtn').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  const ok = await copyText(FACTS.email);
  btn.textContent = ok ? '복사했습니다' : '복사할 수 없습니다';
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => { btn.textContent = '메일 주소 복사'; }, 2200);
});

/* ---------- 시작 ---------- */
buildLecBar('');
showLecture('talk');
drawMail();

// 페이지 안 이동은 부드럽게(움직임 줄이기면 바로)
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  const t = document.getElementById(a.getAttribute('href').slice(1));
  if (!t) return;
  e.preventDefault();
  t.scrollIntoView({ behavior: smooth(), block: 'start' });
  // 키보드로 눌러도 초점이 옮긴 구역으로 따라가 다음 Tab이 그 구역에서 이어진다.
  focusInto(t);
});
reveal();
