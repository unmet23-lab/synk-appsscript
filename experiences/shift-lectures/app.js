// SHIFT AI 출강 안내 화면(2026-12-07 확정 시안 A). 글은 글자 그대로 넣고 HTML 조각을 만들지 않는다.
import {
  AUDIENCES, MONTHS, WORRY, PREVIEWS, DAY_COURSES, INSTRUCTORS, PROOF, SCHEDULE, FACTS,
} from './data.mjs?v=2';
import {
  lectureById, lecturesFor, calcBoxes, calcMatches, allowedDurations, durationHint, peopleHint,
  contactErrors, summaryRows, buildSummary, mailtoFor, okEmail, evaluateTrapQuiz, stepperState,
} from './core.mjs?v=2';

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

/* ---------- 실습 결과물 견본 ---------- */
const R = {
  compare(p, host) {
    const bar = h('div', { class: 'jl sm', role: 'tablist', 'aria-label': '예시 업무' }, pillSpan(),
      p.jobs.map((j) => h('button', { type: 'button', role: 'tab', 'data-v': j.id, 'data-qa': 'compare-job', text: j.label })));
    const box = h('div', { class: 'cmp-box' });
    const draw = (id) => {
      const j = p.jobs.find((x) => x.id === id) ?? p.jobs[0];
      box.replaceChildren(h('div', { class: 'cmp' },
        h('div', { class: 'card one' },
          h('p', { class: 'lbl', text: '한 줄 요청' }),
          h('p', { class: 'ask1', text: `“${j.one.ask}”` }),
          h('p', { class: 'res', text: j.one.result }),
          h('p', { class: 'why', text: j.one.why })),
        h('div', { class: 'paper' },
          h('p', { class: 'lbl', text: '다섯 칸 요청' }),
          h('ul', { class: 'slots' }, p.slots.map((s, i) => h('li', {}, h('b', { text: s }), h('span', { text: j.five.ask[i] })))),
          h('p', { class: 'res strong', text: j.five.result }),
          h('p', { class: 'why', text: j.five.why }))));
    };
    host.replaceChildren(bar, box);
    draw(p.jobs[0].id);
    mountJelly(bar, { value: p.jobs[0].id, pickFn: draw });
  },
  report(p, host) {
    const total = p.sentences.filter((s) => s.trap).length;
    const cnt = h('b', { 'data-qa': 'trap-count', text: '0' });
    const list = h('ul', { class: 'sents' }, p.sentences.map((s) => h('li', {},
      h('button', { type: 'button', class: s.trap ? 'trap' : 'ok', 'data-s': s.id, 'data-qa': 'trap-sentence', 'aria-expanded': 'false' },
        s.text,
        h('span', { class: 'v', text: s.trap ? `오류. ${s.name}: ${s.why}` : `일치. ${s.why}` })))));
    host.replaceChildren(
      h('div', { class: 'rep' },
        h('div', { class: 'card' },
          h('p', { class: 'lbl', text: '원자료' }),
          h('table', { class: 'src' }, h('tbody', {}, p.source.map(([k, v]) => h('tr', {}, h('td', { text: k }), h('td', { text: v })))))),
        h('div', {},
          h('p', { class: 'lbl', text: '초안 보고서 문장' }),
          list,
          h('p', { class: 'found' }, '찾은 오류 ', cnt, ` / ${total}`))),
      h('ul', { class: 'chk' }, p.checklist.map((c) => h('li', { text: c }))));
    list.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-s]');
      if (!b) return;
      const open = b.classList.toggle('open');
      b.setAttribute('aria-expanded', String(open));
      const picked = $$('button.open', list).map((x) => x.dataset.s);
      cnt.textContent = String(evaluateTrapQuiz({ picked }).score);
    });
  },
  automation(p, host) {
    host.replaceChildren(
      h('div', { class: 'paper auto' },
        h('p', { class: 'lbl', text: '자동화 설계서' }),
        h('dl', {}, p.card.map(([k, v]) => h('div', { class: k === p.stopKey ? 'row stop' : 'row' }, h('dt', { text: k }), h('dd', { text: v }))))),
      h('p', { class: 'test' }, h('b', { text: '시험 결과' }), p.test));
  },
  calculator(p, host) {
    const c = p.calc;
    const a = h('input', { id: 'cPeople', 'data-qa': 'calc-people', type: 'number', inputmode: 'numeric', min: 1, value: c.people });
    const b = h('input', { id: 'cPer', 'data-qa': 'calc-per', type: 'number', inputmode: 'numeric', min: 1, value: c.per });
    const out = h('b', { 'data-qa': 'calc-result', 'aria-live': 'polite' });
    const rows = c.checks.map((k) => h('li', { 'data-qa': 'calc-check' },
      h('span', { text: `${k.people}명, 상자당 ${k.per}개, ${k.boxes}상자` }), h('em', { text: '일치' })));
    host.replaceChildren(h('div', { class: 'calc' },
      h('div', { class: 'paper' },
        h('p', { class: 'lbl m0', text: c.title }),
        h('div', { class: 'fld' }, h('label', { for: 'cPeople', text: c.peopleLabel }), a),
        h('div', { class: 'fld' }, h('label', { for: 'cPer', text: c.perLabel }), b),
        h('div', { class: 'out' }, h('span', { text: c.resultLabel }), out)),
      h('div', {},
        h('p', { class: 'lbl', text: '검증용 정답 3개' }),
        h('ul', { class: 'checks' }, rows),
        h('p', { class: 'hint', text: '정답을 먼저 정해 두고, 만든 도구가 모두 맞히는지 확인합니다.' }))));
    const run = () => {
      const n = calcBoxes(a.value, b.value);
      out.textContent = n == null ? '숫자를 입력해 주십시오' : `${n}상자`;
      out.classList.toggle('bad', n == null);
      calcMatches(a.value, b.value, c.checks).forEach((hit, i) => rows[i].classList.toggle('hit', hit));
    };
    a.addEventListener('input', run);
    b.addEventListener('input', run);
    run();
  },
  storyboard(p, host) {
    const ticks = h('ul', { class: 'tick' }, p.checks.map((c) => h('li', {},
      h('button', { type: 'button', 'aria-pressed': 'false', 'data-qa': 'video-check' }, h('i', { 'aria-hidden': 'true' }), h('span', { text: c })))));
    host.replaceChildren(
      h('div', { class: 'cuts' }, p.cuts.map((c, i) => h('div', { class: 'cut' },
        h('div', { class: 'frame' },
          h('span', { class: 'fsec mono', text: c.sec }),
          c.person && h('span', { class: 'who', text: '가상인물' }),
          h('span', { class: 'cn', 'aria-hidden': 'true', text: String(i + 1) }),
          h('p', { text: c.shot })),
        h('small', { text: c.role })))),
      h('p', { class: 'lbl gap', text: p.checksTitle }),
      ticks);
    ticks.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
    });
  },
  promo(p, host) {
    host.replaceChildren(h('div', { class: 'promo' },
      h('div', { class: 'paper intro' }, h('p', { class: 'lbl', text: '지도와 동네 앱용 가게 소개글' }), p.intro),
      h('div', {}, h('p', { class: 'lbl', text: 'SNS 게시글' }), h('ul', { class: 'sns' }, p.sns.map((s) => h('li', { text: s })))),
      h('div', {}, h('p', { class: 'lbl', text: '리뷰 답글' }), h('div', { class: 'rep2' }, p.replies.map((r) => h('div', {}, h('b', { text: r.kind }), r.text))))));
  },
  literacy(p, host) {
    const bar = h('div', { class: 'jl sm', role: 'tablist', 'aria-label': '결과물 종류' }, pillSpan(),
      p.tabs.map((t) => h('button', { type: 'button', role: 'tab', 'data-v': t.id, 'data-qa': 'literacy-tab', text: t.label })));
    const rows = h('div', { class: 'rows', 'data-qa': 'literacy-rows' });
    const draw = (v) => rows.replaceChildren(...(p[v] ?? p.org).map(([k, d]) => h('div', {}, h('b', { text: k }), h('span', { text: d }))));
    host.replaceChildren(bar, h('div', { class: 'paper mt' }, rows));
    draw(p.tabs[0].id);
    mountJelly(bar, { value: p.tabs[0].id, pickFn: draw });
  },
  pilot(p, host) {
    host.replaceChildren(h('ol', { class: 'rounds' }, p.rounds.map((r) => h('li', {}, h('b', { text: r.label }), h('span', { text: `“${r.ask}”` })))));
  },
};

/* ---------- 과정 상세 ---------- */
const stageIn = $('#stageIn');
const planHost = $('#planHost');
let current = '';

function metaList(l) {
  const rows = [
    ['교육 대상', l.audienceText],
    ['소요 시간', l.durationText],
    ['권장 인원', l.capacityText, l.capacityNote],
    ['사전 준비', l.accountText],
  ];
  return h('dl', { class: 'st-meta' }, rows.map(([k, v, note]) => [h('dt', { text: k }), h('dd', {}, v, note && h('small', { text: note }))]));
}

function planOf(l) {
  const timed = l.steps.every((s) => s.minutes != null);
  const sum = timed ? l.steps.reduce((a, s) => a + s.minutes, 0) : 0;
  const info = timed ? `수업 ${sum}분${l.breakMinutes ? `, 휴식 ${l.breakMinutes}분 별도` : ''}` : '';
  return h('details', { class: 'plan', 'data-qa': 'plan' },
    h('summary', {}, '커리큘럼 상세', h('span', { text: info ? `${l.planLabel}, ${info}` : l.planLabel })),
    h('div', { class: 'plan-body' },
      h('table', { class: 'steps' }, h('tbody', {}, l.steps.map((s, i) => h('tr', {},
        h('td', { text: two(i + 1) }), h('td', { text: s.text }), h('td', { text: s.minutes != null ? `${s.minutes}분` : '' }))))),
      l.extra && h('p', { class: 'plan-extra', text: l.extra }),
      h('p', { class: 'plan-sub', text: '진행 원칙' }),
      h('ul', { class: 'bounds' }, l.boundaries.map((b) => h('li', { text: b })))));
}

function drawStage(id) {
  const l = lectureById(id);
  const p = PREVIEWS[id];
  const pv = h('div', { class: 'pv' });
  stageIn.dataset.lecture = id;
  stageIn.replaceChildren(
    h('div', {},
      h('p', { class: 'st-kind' }, h('span', { class: 'mono', text: noLabel(l) }), l.kind),
      h('h3', { class: 'st-title', text: l.title }),
      h('p', { class: 'st-worry', text: WORRY[id] }),
      metaList(l),
      h('div', { class: 'st-block' }, h('h4', { text: '실습 결과물' }), h('ul', { class: 'tk' }, l.takeaways.map((t) => h('li', { text: t })))),
      h('div', { class: 'st-block st-check' }, h('h4', { text: '자가 점검' }), h('p', { text: l.selfCheck })),
      h('div', { class: 'st-go' }, h('a', { class: 'txt', href: '#inquiry', 'data-ask': id }, '이 과정으로 문의하기 ', h('span', { class: 'arr', 'aria-hidden': 'true', text: '→' })))),
    h('div', { class: 'screen', 'data-qa': 'preview', 'data-type': p.type },
      h('div', { class: 'scr-head' }, h('span', { text: '실습 결과물 예시' }), h('span', { class: 'sample', text: '가상 예시' })),
      h('h4', { text: p.title }),
      h('p', { class: 'note', text: p.note }),
      pv));
  planHost.replaceChildren(planOf(l));
  R[p.type](p, pv);
}

function showLecture(id) {
  if (id === current && stageIn.childElementCount) return;
  current = id;
  const swap = () => {
    drawStage(id);
    stageIn.classList.remove('out');
    if (!reduced() && stageIn.animate) stageIn.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
  };
  if (reduced() || !stageIn.childElementCount) swap();
  else { stageIn.classList.add('out'); setTimeout(swap, 150); }
  syncInquiryLecture(id);
}
stageIn.addEventListener('click', (e) => {
  const a = e.target.closest('[data-ask]');
  if (a) syncInquiryLecture(a.dataset.ask, true);
});

/* ---------- 대상과 과정 고르기 ---------- */
const audBar = $('#audBar');
audBar.append(...[{ id: '', label: '전체' }, ...AUDIENCES].map((a) => h('button', { type: 'button', role: 'tab', 'data-v': a.id, 'data-qa': 'audience-pick', text: a.label })));
let lecJelly = null;
function buildLecBar(aud) {
  const list = lecturesFor(aud || null);
  const bar = h('div', { class: 'jl jl-lec', id: 'lecBar', role: 'tablist', 'aria-label': '과정' }, pillSpan(),
    list.map((l) => h('button', { type: 'button', role: 'tab', 'data-qa': 'lecture-pick', 'data-v': l.id },
      h('span', { class: 'n', text: noLabel(l) }), l.title)));
  $('#lecBar').replaceWith(bar);
  const ids = list.map((l) => l.id);
  const pick = ids.includes(current) ? current : ids[0];
  lecJelly = mountJelly(bar, { value: pick, pickFn: (v) => showLecture(v) });
  if (pick !== current) showLecture(pick);
}
const audJelly = mountJelly(audBar, { value: '', pickFn: (v) => buildLecBar(v) });

/* ---------- 하루 과정 ---------- */
$('#dayList').append(...DAY_COURSES.map((d) => h('article', { class: 'day', 'data-reveal': true },
  h('p', { class: 'h' }, h('span', { text: `하루 ${d.hours}시간` }), h('span', { text: d.capacityText })),
  h('h3', { text: d.title }),
  h('p', { class: 'aud', text: d.audienceText }),
  h('div', { class: 'parts' }, d.parts.map((p) => h('button', { type: 'button', class: 'part', 'data-go-lec': p.from, 'data-qa': 'day-part' },
    h('b', { text: p.when }), h('span', { text: p.text }), h('span', { class: 'arr', 'aria-hidden': 'true', text: '↑' })))))));
$('#dayList').addEventListener('click', (e) => {
  const b = e.target.closest('[data-go-lec]');
  if (!b) return;
  const id = b.dataset.goLec;
  if (!$$('#lecBar [data-v]').some((x) => x.dataset.v === id)) {
    audJelly.pick('', { silent: true });
    buildLecBar('');
  }
  lecJelly.pick(id);
  $('#lectures .stage').scrollIntoView({ behavior: smooth(), block: 'start' });
});

/* ---------- 강사 ---------- */
$('#stats').append(...PROOF.map((n) => h('div', { class: 'stat' }, h('b', { text: n.n }), h('span', { text: n.label }))));
$('#people').append(...INSTRUCTORS.map((p) => h('article', { class: 'person', 'data-reveal': true },
  h('div', { class: 'ph' }, h('img', { src: p.img, alt: p.alt, loading: 'lazy', width: p.imgSize, height: p.imgSize })),
  h('div', {},
    h('h3', { text: p.name }),
    h('p', { class: 'role', text: p.role }),
    h('p', { class: 'lead', text: p.lead }),
    p.facts.length > 0 && h('div', { class: 'facts' }, p.facts.map(([k, v]) => h('div', {}, h('b', { text: k }), h('span', { text: v })))),
    p.awards.length > 0 && h('div', { class: 'awards' },
      h('p', { class: 'aw-h', text: p.awardsTitle }),
      p.awards.map((a) => h('div', {}, h('span', { class: 'aw-m', text: a.month }), h('b', { text: a.result }), h('span', { text: a.text })))),
    h('div', { class: 'chans' }, p.channels.map((c) => h('a', { class: 'txt', href: c.href, target: '_blank', rel: 'noopener noreferrer' },
      `${c.label} `, h('span', { class: 'arr', 'aria-hidden': 'true', text: '↗' }))))))));
$('#ops').append(...SCHEDULE.map((s) => h('li', {}, h('span', { class: 'mono', text: s.time }), h('span', { text: s.what }), h('small', { text: s.when }))));

/* ---------- 출강 문의 ---------- */
const inq = $('#inq');
const F = { audience: 'company', lecture: 'talk', duration: '2h', people: '', month: '', org: '', name: '', email: '', memo: '' };
let touched = false;
let inqReady = false;

function updateSummary() {
  $('#sumList').replaceChildren(...summaryRows(F).map(([k, v, empty]) => h('div', {}, h('dt', { text: k }), h('dd', { class: empty ? 'empty' : null, text: v }))));
}

const fAud = $('#fAud');
fAud.append(...AUDIENCES.map((a) => h('button', { type: 'button', role: 'radio', 'data-v': a.id, 'data-qa': 'inq-audience', text: a.label })));
const audJ = mountJelly(fAud, {
  value: F.audience,
  pickFn: (v) => {
    touched = true;
    F.audience = v;
    if (F.lecture && !lecturesFor(v).some((l) => l.id === F.lecture)) F.lecture = '';
    drawLecs(); drawDur(); drawOrg(); drawPeopleHint(); updateSummary();
  },
});

function drawLecs() {
  const list = lecturesFor(F.audience);
  $('#fLecs').replaceChildren(
    ...list.map((l) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(F.lecture === l.id), 'data-lec': l.id, 'data-qa': 'inq-lecture' },
      h('span', { class: 'n', text: noLabel(l) }), h('b', { text: l.title }), h('small', { text: `${l.durationText}, ${l.capacityText}` }))),
    h('button', { type: 'button', role: 'radio', class: 'wide', 'aria-checked': String(F.lecture === ''), 'data-lec': '', 'data-qa': 'inq-lecture' },
      h('span', { class: 'n', text: '?' }), h('b', { text: '과정 추천 요청' }), h('small', { text: '대상과 목적에 맞는 과정을 제안합니다.' })));
}
$('#fLecs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-lec]');
  if (!b) return;
  touched = true;
  F.lecture = b.dataset.lec;
  drawLecs(); drawDur(); drawPeopleHint(); updateSummary();
});

const fMonth = $('#fMonth');
fMonth.append(...MONTHS.map((m) => h('button', { type: 'button', role: 'radio', 'data-v': m.id, text: m.label })));
const monthJ = mountJelly(fMonth, { value: '', pickFn: (v) => { F.month = v; updateSummary(); } });

let durJ = null;
function drawDur() {
  const list = allowedDurations(F.lecture);
  if (!list.some((d) => d.id === F.duration)) F.duration = list[0].id;
  const bar = h('div', { class: 'jl sm', id: 'fDur', role: 'radiogroup', 'aria-label': '소요 시간' }, pillSpan(),
    list.map((d) => h('button', { type: 'button', role: 'radio', 'data-v': d.id, text: d.label })));
  $('#fDurWrap').replaceChildren(bar);
  durJ = mountJelly(bar, { value: F.duration, pickFn: (v) => { F.duration = v; drawDurHint(); updateSummary(); } });
  drawDurHint();
}
const drawDurHint = () => { $('#durHint').textContent = durationHint(F); };
const drawPeopleHint = () => { $('#pplHint').textContent = peopleHint(F); };
function drawOrg() {
  const a = AUDIENCES.find((x) => x.id === F.audience);
  $('#orgLabel').textContent = a ? a.nameLabel : '기관 이름';
  $('#fOrg').placeholder = a ? a.nameExample : '';
}

for (const [sel, key] of [['#fPeople', 'people'], ['#fOrg', 'org'], ['#fName', 'name'], ['#fEmail', 'email'], ['#fMemo', 'memo']]) {
  $(sel).addEventListener('input', (e) => {
    F[key] = e.target.value;
    if (key === 'people') drawPeopleHint();
    if (key === 'org' && F.org.trim()) $('#qOrg').classList.remove('bad');
    if (key === 'email' && okEmail(F.email)) $('#qEmail').classList.remove('bad');
    updateSummary();
  });
}

function syncInquiryLecture(id, force = false) {
  if (!inqReady || (touched && !force)) return;
  const l = lectureById(id);
  if (!l) return;
  F.lecture = id;
  if (!l.audiences.includes(F.audience)) { F.audience = l.audiences[0]; audJ.pick(F.audience, { silent: true }); }
  drawLecs(); drawDur(); drawOrg(); drawPeopleHint(); updateSummary();
}

function go(step) {
  inq.dataset.step = step;
  for (const p of $$('.pane', inq)) p.hidden = p.dataset.pane !== step;
  const state = stepperState(step);
  $$('#stepper button').forEach((b, i) => {
    b.classList.toggle('now', state[i].now);
    b.classList.toggle('done', state[i].done);
    b.disabled = state[i].disabled;
    if (state[i].now) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
  });
  [audJ, monthJ, durJ].forEach((j) => j && j.refit());
  const pane = $(`.pane[data-pane="${step}"]`, inq);
  if (!reduced() && pane.animate) pane.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: 'ease-out' });
  if (inqReady && $('#stepper').getBoundingClientRect().top < 60) inq.scrollIntoView({ behavior: smooth(), block: 'start' });
}
$$('[data-qa=inq-next]', inq).forEach((b) => b.addEventListener('click', () => { touched = true; go(String(Number(inq.dataset.step) + 1)); }));
$$('[data-back]', inq).forEach((b) => b.addEventListener('click', () => go(String(Number(inq.dataset.step) - 1))));
$('#stepper').addEventListener('click', (e) => {
  const b = e.target.closest('[data-go]');
  if (b && !b.disabled) go(b.dataset.go);
});
$('[data-qa=inq-submit]', inq).addEventListener('click', () => {
  const bad = contactErrors(F);
  $('#qOrg').classList.toggle('bad', bad.org);
  $('#qEmail').classList.toggle('bad', bad.email);
  if (bad.org) { $('#fOrg').focus(); return; }
  if (bad.email) { $('#fEmail').focus(); return; }
  $('#doneSum').textContent = buildSummary(F);
  $('#doneTitle').textContent = FACTS.doneTitle;
  $('#doneLine').textContent = FACTS.done;
  $('#mailBtn').href = mailtoFor(F);
  setCopied(null);
  go('done');
  $('#doneTitle').focus({ preventScroll: true });
});
/**
 * 완료 화면의 주 단추는 하나다. 복사 전에는 「요약서 복사」, 복사를 마쳤거나 복사할 수 없으면 다음 행동인 「이메일로 보내기」가 주 단추가 된다.
 * state: null(복사 전) | true(복사 완료) | false(복사 실패)
 */
function setCopied(state) {
  const copyBtn = $('#copyBtn');
  const mailBtn = $('#mailBtn');
  const next = state !== null;
  copyBtn.classList.toggle('btn-ivory', !next);
  copyBtn.classList.toggle('btn-line', next);
  mailBtn.classList.toggle('btn-ivory', next);
  mailBtn.classList.toggle('btn-line', !next);
  copyBtn.textContent = state === true ? '복사 완료' : state === false ? '복사 실패' : '요약서 복사';
  inq.dataset.copied = state === true ? 'yes' : state === false ? 'no' : '';
  $('#copyState').textContent = state === true
    ? `요약서를 복사했습니다. 「이메일로 보내기」를 누르거나 메일에 붙여 ${FACTS.email}으로 보내 주십시오.`
    : state === false
      ? '이 브라우저에서는 복사할 수 없습니다. 요약서를 직접 선택해 복사하거나 「이메일로 보내기」를 눌러 주십시오.'
      : '';
}
$('#copyBtn').addEventListener('click', async () => {
  setCopied(await copyText(buildSummary(F)));
});
$('#againBtn').addEventListener('click', () => {
  Object.assign(F, { people: '', month: '', org: '', name: '', email: '', memo: '' });
  for (const s of ['#fPeople', '#fOrg', '#fName', '#fEmail', '#fMemo']) $(s).value = '';
  $('#qOrg').classList.remove('bad');
  $('#qEmail').classList.remove('bad');
  monthJ.pick('', { silent: true });
  setCopied(null);
  touched = false;
  drawPeopleHint(); updateSummary(); go('1');
});

/* ---------- 시작 ---------- */
buildLecBar('');
showLecture('talk');
drawLecs(); drawDur(); drawOrg(); drawPeopleHint(); updateSummary(); go('1');
inqReady = true;

// 페이지 안 이동은 부드럽게(움직임 줄이기면 바로)
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  const t = document.getElementById(a.getAttribute('href').slice(1));
  if (!t) return;
  e.preventDefault();
  t.scrollIntoView({ behavior: smooth(), block: 'start' });
});
reveal();
