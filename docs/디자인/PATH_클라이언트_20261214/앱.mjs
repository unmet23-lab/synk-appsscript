// PATH 클라이언트 시안 — 틀, 화면, 손(2026-12-14).
// 자료는 자료.mjs가 실제 앱 모듈(experiences/path-app/*-data.mjs)에서 읽어 시안 꼴로 바꿔 준다. 지어낸 숫자는 쓰지 않는다.
import { ico, esc, $, $$, typing, toast, runUndo, openMenu, closeMenu, longPress, setCommands, setCmdAsk, openCmd, closeCmd, openSheet, closeSheet, isPhone } from './손.mjs';
import * as D from './자료.mjs';

// ── 상태: 이 탭에만 둔다(지금 앱의 손님 저장과 같은 자리). ?new 는 처음 들어온 사람의 화면 ──
const KEY = 'path-mock-v1';
const fresh = new URLSearchParams(location.search).has('new');
const seed = () => ({ goal: 'study', cond: { topik: 3, school: 'high', gpa: null, money: null }, prog: D.defaultProgram(), done: D.seedDone(), picks: [], sel: {} });
let S;
try { S = fresh ? null : JSON.parse(sessionStorage.getItem(KEY)); } catch { S = null; }
if (!S) S = fresh ? { goal: 'study', cond: { topik: null, school: null, gpa: null, money: null }, prog: null, done: [], picks: [], sel: {} } : seed();
let saveT = 0, saving = false;
function save() {
  saving = true; drawFoot();
  clearTimeout(saveT);
  saveT = setTimeout(() => { try { sessionStorage.setItem(KEY, JSON.stringify(S)); } catch {} saving = false; drawFoot(); }, 420);
}

// ── 메뉴: 목표에 따라 순서만 바뀐다. 목표 이름과 키는 지금 앱(content.mjs GOALS)과 같다 ──
const GOALS = { study: '한국 유학 준비', student: '한국 유학 생활', job: '한국 취업 준비' };
const VIEWS = {
  today: { label: '내 길', icon: 'road' },
  programs: { label: '대학과 과정', icon: 'univ' },
  docs: { label: '서류', icon: 'docs' },
  practice: { label: '면접과 일터 연습', icon: 'practice' },
  news: { label: '소식', icon: 'news' },
  settle: { label: '도착과 정착', icon: 'settle' },
  jobs: { label: '일자리', icon: 'jobs' },
  ask: { label: '물어보기', icon: 'ask' },
};
const ORDER = {
  study: [['today', 'programs', 'docs', 'practice', 'news'], ['settle', 'jobs', 'ask']],
  student: [['today', 'settle', 'news', 'docs'], ['jobs', 'practice', 'programs', 'ask']],
  job: [['today', 'jobs', 'practice', 'news'], ['docs', 'settle', 'programs', 'ask']],
};
// 휴대폰 아래 탭은 목표의 앞 네 화면과 「더 보기」다. 나머지 화면과 목표, 내 조건은 더 보기 시트에 모인다
const phoneTabs = () => ORDER[S.goal][0].slice(0, 4);
const phoneMore = () => [...ORDER[S.goal][0].slice(4), ...ORDER[S.goal][1]];
if (!GOALS[S.goal]) S.goal = 'study';

// ── 주소: #/<화면>/<고른 것> ──
function route() {
  const [, v = 'today', id = ''] = (location.hash || '#/today').split('/');
  return { v: VIEWS[v] ? v : 'today', id: decodeURIComponent(id) };
}
function go(v, id = '') { const h = `#/${v}${id ? '/' + encodeURIComponent(id) : ''}`; if (location.hash !== h) location.hash = h; else draw(); }

// ── 숫자 ──
const dday = n => n == null ? '' : n < 0 ? `${-n}일 지남` : n === 0 ? '오늘' : `D-${n}`;
const whenCls = n => n == null ? '' : n < 0 ? 'late' : n <= 14 ? 'now' : '';
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;

// ── 그리기 ──
function draw() {
  const { v, id } = route();
  const body = $('#body');
  body.classList.toggle('wide-detail', v === 'today' || v === 'practice' || v === 'ask');
  drawSide(v); drawTabbar(v);
  const f = SCREENS[v];
  const sel = id || S.sel[v] || '';
  const out = f(sel);
  $('#list').innerHTML = out.list || '';
  $('#detail').innerHTML = out.detail || '';
  if (v === 'today' || v === 'practice' || v === 'ask') { $('#list').innerHTML = ''; }
  document.title = `${VIEWS[v].label} | PATH`;
  drawFoot();
  requestAnimationFrame(() => {
    $$('.gauge i[data-p]').forEach(i => { i.style.transform = `scaleX(${i.dataset.p})`; });
    $$('.step.now i').forEach(i => { i.style.setProperty('--p', i.dataset.p || '40%'); });
    const cur = $('.row[aria-selected="true"]'); if (cur && !isPhone()) cur.scrollIntoView({ block: 'nearest' });
  });
}

function navItem(k, v, n) {
  return `<button type="button" data-go="${k}" ${k === v ? 'aria-current="page"' : ''}>${ico(VIEWS[k].icon)}<span>${VIEWS[k].label}</span>${n[k] ? `<span class="n ${n[k].now ? 'now' : ''}">${n[k].v}</span>` : ''}</button>`;
}
function mineHtml() {
  const c = S.cond;
  return `<div class="mine">
      <div class="h"><span>내 조건</span><button type="button" data-go="programs">바꾸기</button></div>
      <dl class="cond">
        <dt>한국어</dt><dd class="${c.topik == null ? 'empty' : ''}">${c.topik == null ? '아직 안 넣음' : c.topik === 0 ? '급수 없음' : `TOPIK ${c.topik}급`}</dd>
        <dt>학력</dt><dd class="${c.school ? '' : 'empty'}">${c.school ? D.schoolLabel(c.school) : '아직 안 넣음'}</dd>
        <dt>준비한 돈</dt><dd class="${c.money ? '' : 'empty'}">${c.money ? D.money(c.money) : '아직 안 넣음'}</dd>
      </dl>
    </div>`;
}
function drawSide(v) {
  const [main, more] = ORDER[S.goal], n = D.counts(S);
  $('#side').innerHTML = `
    <button class="goal" type="button" data-act="goal" aria-haspopup="menu"><span><small>내 목표</small><strong>${GOALS[S.goal]}</strong></span>${ico('chev')}</button>
    <nav class="nav">${main.map(k => navItem(k, v, n)).join('')}</nav>
    <div class="nav-h">더 보기</div>
    <nav class="nav">${more.map(k => navItem(k, v, n)).join('')}</nav>
    ${mineHtml()}`;
}
function moreSheet() {
  const v = route().v, n = D.counts(S), dark = document.documentElement.dataset.theme === 'dark';
  return `<div class="more-sheet">
    <button class="goal" type="button" data-act="goal" aria-haspopup="menu"><span><small>내 목표</small><strong>${GOALS[S.goal]}</strong></span>${ico('chev')}</button>
    <nav class="nav">${phoneMore().map(k => navItem(k, v, n)).join('')}</nav>
    ${mineHtml()}
    <div class="more-foot"><button type="button" class="btn" data-act="theme">${ico(dark ? 'sun' : 'moon')}${dark ? '밝게 보기' : '어둡게 보기'}</button><button type="button" class="btn" data-act="me">SYNK ID로 로그인</button></div>
    <p class="side-note">지금은 이 탭에만 저장돼요. 로그인하면 계정에 저장할 수 있어요.</p></div>`;
}
function drawTabbar(v) {
  const n = D.counts(S), rest = phoneMore();
  $('#tabbar').innerHTML = phoneTabs().map(k => `<button type="button" data-go="${k}" ${k === v ? 'aria-current="page"' : ''}>${ico(VIEWS[k].icon)}<span>${VIEWS[k].label.replace('면접과 일터 연습', '연습').replace('대학과 과정', '대학')}</span>${n[k]?.now ? `<b class="badge num">${n[k].v}</b>` : ''}</button>`).join('')
    + `<button type="button" data-act="more" aria-haspopup="dialog" ${rest.includes(v) ? 'aria-current="page"' : ''}>${ico('more')}<span>더 보기</span>${rest.some(k => n[k]?.now) ? `<b class="badge num">${rest.reduce((a, k) => a + (n[k]?.now ? n[k].v : 0), 0)}</b>` : ''}</button>`;
}
const X_HINT = { today: '준비 표시', docs: '준비 표시', settle: '한 일로 표시', programs: '나란히 보기', jobs: '공고 저장' };
function drawFoot() {
  const next = D.nextDue(S), xl = X_HINT[route().v] || '';
  $('#foot').innerHTML = `
    <span class="st ${saving ? 'saving' : 'saved'}"><i></i>${saving ? '저장하는 중' : '이 탭에 저장됨'}</span>
    ${next ? `<span class="st"><i style="background:var(--now)"></i>다음 마감 <b style="color:var(--t1);font-weight:600">${esc(next.title)}</b> ${dday(next.days)}</span>` : ''}
    <span>자료 확인 ${esc(D.oldestCheck())}</span>
    <span class="sp"></span>
    <span class="keys"><span><kbd>J</kbd><kbd>K</kbd> 이동</span>${xl ? `<span><kbd>X</kbd> ${xl}</span>` : ''}<span><kbd>Ctrl K</kbd> 찾기</span></span>
    <button type="button" data-act="theme">${ico(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon')}${document.documentElement.dataset.theme === 'dark' ? '밝게' : '어둡게'}</button>`;
}

// ── 화면들 ──
const SCREENS = {};

// 내 길: 검정 카드 한 장(지금 단계, 다음 날짜) + 할 일 + 고른 할 일의 자세히
SCREENS.today = sel => {
  const road = D.road(S);
  const todos = D.todos(S);
  const pick = todos.find(t => t.id === sel) || todos[0];
  const steps = road.steps.map(s => `<button type="button" class="step ${s.state}" data-go="${s.go}" title="${esc(s.label)}"><i data-p="${s.p || ''}"></i><span class="full">${esc(s.label)}</span><span class="short" aria-hidden="true">${esc(s.short || s.label)}</span></button>`).join('');
  const card = road.empty && road.mode === 'topik' ? `
    <section class="road" aria-label="내 길">
      <div class="top-l"><div><div class="prog"><span>처음 오셨네요</span></div><h2>내 한국어 급수부터 알려 주세요 <span class="thin">갈 수 있는 과정을 바로 맞춰 드려요</span></h2></div></div>
      <div class="steps">${steps}</div>
      <div class="next"><p>TOPIK은 한국어능력시험이에요. 급수가 없어도 들어갈 수 있는 어학 과정이 있어요.</p>
        <div class="btns" style="margin:0">${[0, 1, 2, 3, 4, 5, 6].map(l => `<button type="button" class="btn" data-topik="${l}">${l === 0 ? '급수 없음' : l + '급'}</button>`).join('')}</div></div>
    </section>` : road.empty ? `
    <section class="road" aria-label="내 길">
      <div class="top-l"><div><div class="prog"><span>내 한국어</span><b>${S.cond.topik ? `TOPIK ${S.cond.topik}급` : '급수 없음'}</b></div><h2>지금 지원할 수 있는 과정 ${road.fits}개 <span class="thin">하나를 고르면 서류와 날짜가 모여요</span></h2></div>
        <div class="big"><strong class="num">${road.fits}<em>개</em></strong><small>접수가 남은 과정</small></div></div>
      <div class="steps">${steps}</div>
      <div class="next"><p>과정마다 내 조건과 한 해 비용, 접수 일정을 나란히 볼 수 있어요.</p>
        <div class="btns" style="margin:0"><button type="button" class="btn main" data-go="programs">대학과 과정 보기</button></div></div>
    </section>` : `
    <section class="road" aria-label="내 길">
      <div class="top-l">
        <div><div class="prog"><span>내가 고른 과정</span><b>${esc(road.prog.term)}</b></div><h2>${esc(road.prog.uni)} <span class="thin">${esc(road.prog.name)}</span></h2></div>
        ${road.next ? `<div class="big"><strong class="num">${road.next.days}<em>일</em></strong><small>${esc(road.next.label)}까지</small></div>` : ''}
      </div>
      <div class="steps">${steps}</div>
      <div class="next"><p><span class="lbl">지금 단계</span><b>${esc(road.now.label)}</b><span>${esc(road.now.hint)}${road.now.due ? ` <b class="due">${esc(road.now.due)}</b>` : ''}</span></p>
        <div class="btns" style="margin:0"><button type="button" class="btn main" data-go="${road.now.go}">${esc(road.now.cta)}</button>${road.next ? `<button type="button" class="btn" data-act="ics" data-id="${esc(road.next.id)}">${ico('cal')}마감을 달력에</button>` : ''}</div></div>
    </section>`;
  const rows = todos.map(t => todoRow(t, pick && t.id === pick.id)).join('');
  const groups = D.group(todos, t => t.bucket);
  const list = groups.map(g => `<div class="grp"><span>${esc(g.key)}</span><span>${g.items.length}</span></div>` + g.items.map(t => todoRow(t, pick && t.id === pick.id)).join('')).join('');
  const side = D.sideCards(S);
  const detail = `<div class="today">
    ${card}
    <div class="today-grid">
      <div style="display:flex;flex-direction:column;gap:16px;min-width:0">
      <section class="panel" aria-label="할 일">
        <h3>할 일 <small>내 과정 먼저, 날짜가 가까운 순서</small></h3>
        <div class="todo-list" data-list="today">${list || '<p class="dlead" style="padding:16px">과정을 고르면 원서 마감과 서류가 여기에 모여요.</p>'}</div>
      </section>
      ${road.empty ? progPeek() : ''}
      </div>
      <div style="display:flex;flex-direction:column;gap:16px">
        ${pick ? `<section class="panel" aria-label="고른 할 일">${todoDetail(pick)}</section>` : ''}
        <section class="panel" aria-label="새 소식"><h3>새 소식 <button type="button" class="btn" style="height:26px;padding:0 8px;font-size:12px" data-go="news">모두 보기</button></h3>
          ${side.news.map(p => `<button type="button" class="mini" style="grid-template-columns:1fr;width:100%;text-align:left" data-go="news" data-id="${esc(p.id)}"><span><b>${esc(p.title)}</b><span>${esc(p.ch)}, ${esc(p.checked)} 확인</span></span></button>`).join('')}
        </section>
        <section class="panel" aria-label="연습"><h3>연습 <small>새 창에서 열려요</small></h3>
          ${side.practice.map(p => `<a class="mini" href="${esc(p.href)}" target="_blank" rel="noopener"><img src="${esc(p.img)}" alt=""><span><b>${esc(p.t)}</b><span>${esc(p.m)}</span></span></a>`).join('')}
        </section>
      </div>
    </div>
  </div>`;
  return { list: '', detail };
};
function todoRow(t, on) {
  const isDoc = t.kind === 'doc';
  const done = isDoc && S.done.includes(t.docId);
  const mk = isDoc ? `<button type="button" class="mk chk-btn" data-act="done" data-doc="${esc(t.docId)}" aria-label="${esc(t.title)} 준비 표시"><span class="chk ${done ? 'on' : ''}">${ico('check')}</span></button>`
    : `<span class="mk"><span class="dot ${whenCls(t.days) === 'late' ? 'late' : whenCls(t.days) === 'now' ? 'now' : ''}"></span></span>`;
  return `<div class="row ${done ? 'done' : ''}" role="option" tabindex="-1" aria-selected="${!!on}" data-row="${esc(t.id)}" data-view="today">
    ${mk}<span class="tt">${esc(t.title)}</span><span class="when ${whenCls(t.days)}">${t.days == null ? '' : dday(t.days)}</span>
    <span class="ds">${t.sub ? esc(t.sub) : ''}</span></div>`;
}
function todoDetail(t) {
  return `<div style="padding:16px 18px 18px">
    <div class="kicker"><span>${esc(t.kindLabel)}</span>${t.date ? `<span class="num" style="color:var(--t2)">${esc(t.date)}</span>` : ''}${t.days != null ? `<span class="when ${whenCls(t.days)}" style="font-weight:700">${dday(t.days)}</span>` : ''}</div>
    <h3 style="font-size:20px;font-weight:700;letter-spacing:-.035em;line-height:1.3;margin-top:6px">${esc(t.title)}</h3>
    ${t.facts?.length ? `<dl class="kv" style="grid-template-columns:76px 1fr;margin-top:10px">${t.facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''}
    ${t.body ? `<p class="dlead" style="font-size:14px;margin-top:8px">${esc(t.body)}</p>` : ''}
    ${t.points?.length ? `<ul style="margin:10px 0 0 18px;font-size:14px;line-height:1.6;color:var(--t2)">${t.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
    ${t.src ? `<div class="src">${ico('link')}<a href="${esc(t.src.url)}" target="_blank" rel="noopener">${esc(t.src.label)}</a><span>확인 ${esc(t.src.checked)}</span></div>` : ''}
    <div class="btns" style="margin-top:14px">${t.go ? `<button type="button" class="btn main" data-go="${esc(t.go[0])}" data-id="${esc(t.go[1] || '')}">${esc(t.goLabel || '열기')}</button>` : ''}${t.ics ? `<button type="button" class="btn" data-act="ics" data-id="${esc(t.ics)}">${ico('cal')}달력에 넣기</button>` : ''}${t.kind === 'doc' ? `<button type="button" class="btn" data-act="done" data-doc="${esc(t.docId)}">${S.done.includes(t.docId) ? `${ico('check')}준비했어요` : '준비했어요 표시'}<kbd>X</kbd></button>` : ''}</div>
  </div>`;
}

// 대학과 과정: 목록(내 조건 머리 + 과정 줄) + 자세히(조건 대조, 비용, 날짜, 출처) · 고른 셋 나란히 보기
SCREENS.programs = sel => {
  const all = D.programs(S);
  const tab = S.progTab || 'all';
  const shown = all.filter(p => tab === 'all' || (tab === 'fit' && p.fit.ok) || (tab === 'lang' && p.kind === '어학') || (tab === 'deg' && p.kind === '학부'));
  const pick = all.find(p => p.id === sel) || shown[0];
  const c = S.cond;
  const lh = `<div class="lh"><div class="t"><h1>대학과 과정<span>${all.length}</span></h1></div>
    <div class="sub">대학이 공개한 모집 요강에서 옮겼어요. ${esc(D.oldestCheck())} 확인</div>
    <div class="cond-bar">
      ${[null, 0, 1, 2, 3, 4, 5, 6].map(l => `<button type="button" class="btn" style="height:28px;padding:0 9px;font-size:12px;${c.topik === l ? 'background:var(--t1);color:var(--paper);border-color:var(--t1)' : ''}" data-topik="${l == null ? '' : l}">${l == null ? '급수 모름' : l === 0 ? '없음' : l + '급'}</button>`).join('')}
    </div>
    <div class="tabs" role="tablist">${[['all', '전체', all.length], ['fit', '지금 맞는 과정', all.filter(p => p.fit.ok).length], ['lang', '어학', all.filter(p => p.kind === '어학').length], ['deg', '학부', all.filter(p => p.kind === '학부').length]].map(([k, l, n]) => `<button type="button" role="tab" aria-selected="${tab === k}" data-ptab="${k}">${l}<span class="n">${n}</span></button>`).join('')}</div></div>`;
  const rows = shown.map(p => {
    const picked = S.picks.includes(p.id);
    return `<div class="row prow" role="option" tabindex="-1" aria-selected="${pick && p.id === pick.id}" data-row="${esc(p.id)}" data-view="programs">
      <button type="button" class="mk chk-btn" data-act="pickc" data-id="${esc(p.id)}" aria-label="${esc(p.uni)} ${esc(p.name)} 나란히 보기에 넣기"><span class="chk ${picked ? 'on' : ''}">${ico('check')}</span></button>
      <span class="tt">${esc(p.uni)} <span style="font-weight:400;color:var(--t3)">${esc(p.name)}</span></span>
      <span class="when ${whenCls(p.next?.days)}">${p.next ? dday(p.next.days) : '접수 끝'}</span>
      <span class="l2"><span class="pfit${p.fit.ok || p.fit.unknown ? '' : ' miss'}">${p.fit.full ? '조건 맞음' : p.fit.ok ? '급수와 학력 맞음' : p.fit.unknown ? '조건 넣으면 맞춰 봐요' : `${esc(p.fit.missLabel)} 모자람`}</span>
<span class="fee">한 학기 ${esc(p.feeShort)}</span></span>
      <span class="meta">${esc(p.term)}${p.next?.opens ? `, ${esc(p.next.opensMd)} 접수 시작` : ''}</span></div>`;
  }).join('');
  const bar = pickBar();
  if (S.compare && S.picks.length >= 2) return { list: lh + rows + bar, detail: compareView(all.filter(p => S.picks.includes(p.id))) };
  return { list: lh + rows + bar, detail: pick ? programDetail(pick) : '' };
};
function programDetail(p) {
  const chosen = S.prog === p.id;
  return `<div class="dh"><span class="crumb">대학과 과정 ${ico('fwd')}<b>${esc(p.uni)}</b></span><span class="acts">
      <button class="icon-btn" type="button" data-act="copylink" aria-label="링크 복사">${ico('link')}</button>
      <button class="icon-btn" type="button" data-act="rowmenu" data-id="${esc(p.id)}" data-view="programs" aria-label="더 보기">${ico('more')}</button></span></div>
    <div class="dbody">
      <div class="kicker">${esc(p.kind)} 과정, ${esc(p.city)}, ${esc(p.term)}</div>
      <h1 class="dtitle">${esc(p.uni)}<br><span class="thin">${esc(p.name)}</span></h1>
      <div class="btns">
        <button type="button" class="btn main" data-act="choose" data-id="${esc(p.id)}">${chosen ? `${ico('check')}내 길에 있는 과정` : '이 과정으로 준비하기'}</button>
        <button type="button" class="btn" data-act="pickc" data-id="${esc(p.id)}">${ico('compare')}${S.picks.includes(p.id) ? '나란히 보기에서 빼기' : '나란히 보기에 넣기'}</button>
        ${p.next ? `<button type="button" class="btn" data-act="ics" data-id="${esc(p.next.id)}">${ico('cal')}${esc(p.next.short)} 달력에 넣기</button>` : ''}
      </div>
      <section class="sec"><h2>내 조건과 맞춰 보기 <small>${p.fit.unknown ? '조건을 넣으면 바로 맞춰 봐요' : `${p.fit.okCount} / ${p.fit.items.length} 맞음`}</small></h2>
        ${p.fit.items.map(f => `<div class="fit ${f.state === 'miss' ? 'miss' : f.state === 'unk' ? 'unk' : ''}"><span class="dot ${f.state === 'ok' ? 'fine' : f.state === 'miss' ? 'late' : ''}"></span><span style="color:var(--t3)">${esc(f.label)}</span><span class="me-v">${esc(f.me)}</span><span class="need">${esc(f.need)}</span></div>`).join('')}
        ${p.requiresNote ? `<p class="dlead" style="font-size:14px;margin-top:12px">${esc(p.requiresNote)}</p>` : ''}
        <ul class="notes"><li>TOPIK은 한국어능력시험이에요. 1급부터 6급까지 있고 숫자가 클수록 높아요.</li><li>맞춰 본 결과는 판정이 아니에요. 입학과 비자는 대학과 공식 창구가 정해요.</li></ul>
      </section>
      <section class="sec"><h2>한 해 비용 <small>대학이 안내한 것만 더했어요</small></h2>
        <table class="tbl"><tbody>${p.costs.map(x => `<tr><td>${esc(x.label)}</td><td class="r num">${esc(x.v)}</td></tr>`).join('')}</tbody>
        ${p.costTotal ? `<tfoot><tr><td>첫해 합계</td><td class="r num">${esc(p.costTotal)}</td></tr></tfoot>` : ''}</table>
        ${p.costNote ? `<p class="note">${esc(p.costNote)}</p>` : ''}
      </section>
      <section class="sec"><h2>접수 일정 <small>${esc(p.term)}</small></h2>
        <table class="tbl"><thead><tr><th>차수</th><th>접수</th><th class="r">남은 날</th></tr></thead><tbody>
        ${p.rounds.map(r => `<tr><td>${esc(r.name)}</td><td class="num">${esc(r.range)}</td><td class="r num" style="${r.days != null && r.days < 0 ? 'color:var(--t4)' : r.days != null && r.days <= 14 ? 'font-weight:700' : ''}">${r.days == null ? '' : r.days < 0 ? '끝남' : dday(r.days)}</td></tr>`).join('')}
        </tbody></table>
        ${p.applyNote ? `<p class="note">${esc(p.applyNote)}</p>` : ''}
      </section>
      ${p.scholar?.length ? `<section class="sec"><h2>신입생 장학금 <small>${S.cond.topik == null ? '급수를 넣으면 내 몫을 짚어 드려요' : p.scholar.some(s => s.mine) ? '내 급수로 받는 줄을 굵게 보여요' : '내 급수로는 아직 해당 없음'}</small></h2><dl class="kv">${p.scholar.map(s => `<dt style="${s.mine ? 'color:var(--t1);font-weight:700' : ''}">${esc(s.k)}</dt><dd style="${s.mine ? 'font-weight:700' : ''}">${esc(s.v)}</dd>`).join('')}</dl>${p.scholarNote ? `<p class="src">${esc(p.scholarNote)}</p>` : ''}</section>` : ''}
      ${p.accr ? `<section class="sec"><h2>교육국제화역량 인증</h2><dl class="kv"><dt>${esc(p.accr.k)}</dt><dd>${esc(p.accr.v)}</dd></dl></section>` : ''}
      <div class="src" style="margin-top:28px">${ico('link')}<a href="${esc(p.src.url)}" target="_blank" rel="noopener">${esc(p.src.label)}</a><span>확인 ${esc(p.src.checked)}</span></div>
    </div>`;
}
function compareView(ps) {
  const keys = [['한국어', p => p.needKorean], ['한 학기 등록금', p => p.fee], ['첫해 합계', p => p.costTotal], ['내 급수 장학금', p => p.scholar.find(s => s.mine)?.v || '없음'], ['다음 마감', p => p.next ? `${p.next.short} ${dday(p.next.days)}` : '이번 접수 끝'], ['내 조건', p => p.fit.unknown ? '조건 넣기 전' : p.fit.full ? '맞음' : p.fit.ok ? '급수와 학력 맞음' : `${p.fit.missLabel} 모자람`], ['교육국제화역량 인증', p => p.accr ? `${p.accr.k} 대학` : '명단에 없음'], ['과정', p => `${p.kind}, ${p.term}`]];
  return `<div class="dh"><span class="crumb">대학과 과정 ${ico('fwd')}<b>나란히 보기 ${ps.length}</b></span><span class="acts"><button type="button" class="btn" style="height:28px;padding:0 10px;font-size:12px" data-act="compare-off">닫기 <kbd>Esc</kbd></button></span></div>
    <div class="dbody" style="max-width:none">
      <h1 class="dtitle" style="font-size:26px">고른 과정 ${ps.length}개를 나란히</h1>
      <table class="tbl" style="margin-top:20px;font-size:14px"><thead><tr><th></th>${ps.map(p => `<th style="color:var(--t1);font-size:14px">${esc(p.uni)}<br><span style="font-weight:400;color:var(--t3)">${esc(p.name)}</span></th>`).join('')}</tr></thead>
      <tbody>${keys.map(([k, f]) => { const money = k === '한 학기 등록금' || k === '첫해 합계'; const vals = ps.map(p => +String(f(p)).replace(/[^\d]/g, '') || 0); const low = money && vals.every(v => v > 0) ? Math.min(...vals) : null; return `<tr><td style="color:var(--t3);width:140px">${k}</td>${ps.map((p, i) => `<td class="${low != null && vals[i] === low ? 'best' : ''}">${esc(f(p))}</td>`).join('')}</tr>`; }).join('')}</tbody></table>
      <p class="note">금액 두 줄에서 가장 적은 값은 굵게 보여요.</p>
      <div class="btns">${ps.map(p => `<button type="button" class="btn" data-go="programs" data-id="${esc(p.id)}">${esc(p.uni)} 자세히</button>`).join('')}</div>
    </div>`;
}

// 처음 온 사람에게 보이는 과정 줄: 대학, 과정, 한 학기 등록금, 다음 마감
function progPeek() {
  const ps = D.programs(S);
  return `<section class="panel" aria-label="공개 모집 요강이 있는 과정"><h3>공개 모집 요강이 있는 과정 <button type="button" class="btn" style="height:26px;padding:0 8px;font-size:12px" data-go="programs">모두 보기</button></h3>
    ${ps.map(p => `<button type="button" class="mini" style="grid-template-columns:1fr auto;width:100%;text-align:left" data-go="programs" data-id="${esc(p.id)}"><span><b>${esc(p.uni)} <em class="nm">${esc(p.name)}</em></b><span>${esc(p.term)}, 한 학기 ${esc(p.feeShort)}</span></span><span class="when ${whenCls(p.next?.days)}">${p.next ? dday(p.next.days) : '접수 끝'}</span></button>`).join('')}</section>`;
}

// 나란히 보기에 고른 과정이 있으면 목록 아래에 고른 수와 단추를 붙여 둔다. 체크 칸과 「나란히 보기」가 한자리에 모인다(12-14 맹검)
function pickBar() {
  const n = S.picks.length;
  if (!n) return '';
  return `<div class="pickbar" role="status"><span>${n < 2 ? '하나 더 고르면 나란히 볼 수 있어요' : `나란히 볼 과정 <b class="num">${n}</b>개`}</span><span class="acts"><button type="button" class="btn" data-act="pickclear">비우기</button><button type="button" class="btn${n >= 2 ? ' main' : ''}" data-act="${S.compare ? 'compare-off' : 'compare'}" ${n < 2 ? 'disabled' : ''}>${S.compare ? '나란히 보기 닫기' : '나란히 보기'}</button></span></div>`;
}

// 서류: 고른 과정의 세 묶음을 하나씩 챙긴다
SCREENS.docs = sel => {
  const g = D.docGroups(S);
  if (!g) return {
    list: `<div class="lh"><div class="t"><h1>서류</h1></div><div class="sub">과정을 고르면 그 과정에 낼 서류가 여기에 모여요</div><div style="height:12px"></div></div>`,
    detail: `<div class="dbody"><div class="kicker">아직 고른 과정이 없어요</div><h1 class="dtitle">과정을 먼저 골라 주세요</h1><p class="dlead">대학과 과정에서 「이 과정으로 준비하기」를 누르면 원서, 합격 뒤, 비자 서류가 세 묶음으로 모여요.</p><div class="btns"><button type="button" class="btn main" data-go="programs">대학과 과정 보기</button></div></div>` };
  const items = g.groups.flatMap(x => x.items);
  const pick = items.find(d => d.id === sel) || items.find(d => !S.done.includes(d.id)) || items[0];
  const total = items.filter(d => !d.optional).length, done = items.filter(d => !d.optional && S.done.includes(d.id)).length;
  const first = g.groups.find(x => x.key === 'apply') || g.groups[0], fReq = first.items.filter(d => !d.optional), fDone = fReq.filter(d => S.done.includes(d.id)).length, fLeft = fReq.length - fDone;
  const list = `<div class="lh"><div class="t"><h1>서류<span>${fLeft ? `${fLeft}개 남음` : '다 챙김'}</span></h1></div>
      <div class="sub"><b>${esc(g.prog.uni)} ${esc(g.prog.name)}</b>. ${esc(first.label)} 낼 서류 ${fReq.length}개 가운데 ${fDone}개를 준비했어요</div>
      <div class="gauge" style="margin-top:12px"><i data-p="${fDone / Math.max(fReq.length, 1)}" style="transform:scaleX(0)"></i></div><div style="height:12px"></div></div>` +
    g.groups.map(gr => {
      const req = gr.items.filter(d => !d.optional), opt = gr.items.filter(d => d.optional);
      const dn = req.filter(d => S.done.includes(d.id)).length;
      return `<div class="grp"><span>${esc(gr.label)}</span><span class="num">${dn} / ${req.length}</span></div>` +
        req.map(d => docRow(d, pick && d.id === pick.id)).join('') +
        (opt.length ? `<div class="grp" style="padding-top:8px"><span>해당하는 사람만</span><span class="num">${opt.length}개</span></div>` + opt.map(d => docRow(d, pick && d.id === pick.id)).join('') : '');
    }).join('');
  return { list, detail: pick ? docDetail(pick, g) : '' };
};
function docRow(d, on) {
  const done = S.done.includes(d.id);
  const one = d.optional && d.onlyCond ? d.onlyCond : D.firstSent(d.line || '');
  const dup = !!d.tag && /^(원본|사본)(이에요|예요)\.?$/.test(one.trim());
  return `<div class="row ${done ? 'done' : ''}" role="option" tabindex="-1" aria-selected="${!!on}" data-row="${esc(d.id)}" data-view="docs">
    <button type="button" class="mk chk-btn" data-act="done" data-doc="${esc(d.id)}" aria-label="${esc(d.name)} 준비 표시"><span class="chk ${done ? 'on' : ''}">${ico('check')}</span></button>
    <span class="tt">${esc(d.name)}</span><span class="when">${d.tag ? esc(d.tag) : ''}</span>
    <span class="ds">${dup ? '' : esc(one)}</span></div>`;
}
function docDetail(d, g) {
  const done = S.done.includes(d.id);
  return `<div class="dh"><span class="crumb">서류 ${ico('fwd')}${esc(d.groupLabel)} ${ico('fwd')}<b>${esc(d.name)}</b></span><span class="acts"><button class="icon-btn" type="button" data-act="rowmenu" data-id="${esc(d.id)}" data-view="docs" aria-label="더 보기">${ico('more')}</button></span></div>
    <div class="dbody">
      <div class="kicker">${esc(d.groupLabel)}${d.optional ? `, ${esc(d.onlyCond || '해당하는 사람만')}` : ''}</div>
      <h1 class="dtitle">${esc(d.name)}</h1>
      <div class="btns"><button type="button" class="btn main" data-act="done" data-doc="${esc(d.id)}">${done ? `${ico('check')}준비했어요` : '준비했어요 표시'}<kbd>X</kbd></button>
        ${d.translate ? `<button type="button" class="btn" data-act="todo-note" data-note="번역 초안은 지금 앱의 「내 길」 졸업증명서 줄에서 만들 수 있어요">${ico('pen')}몽골어 서류 번역 초안</button>` : ''}</div>
      <section class="sec"><h2>챙길 것</h2><dl class="kv">
        ${d.where ? `<dt>구하는 곳</dt><dd>${esc(d.where)}</dd>` : ''}
        ${d.form && !(d.note || "").includes(d.form) ? `<dt>내는 형태</dt><dd>${esc(d.form)}</dd>` : ''}
        ${d.due ? `<dt>날짜 조건</dt><dd>${esc(d.due)}</dd>` : ''}
        ${d.when ? `<dt>언제</dt><dd>${esc(d.when)}</dd>` : ''}
        ${d.note ? `<dt>알아 둘 것</dt><dd>${esc(d.note)}</dd>` : ''}
        ${d.ask ? `<dt>${d.groupLabel === '비자' ? 'KVAC에 물어볼 것' : '대학에 물어볼 것'}</dt><dd>${esc(d.ask)}</dd>` : ''}
      </dl></section>
      ${d.src ? `<div class="src" style="margin-top:20px">${ico('link')}<a href="${esc(d.src.url)}" target="_blank" rel="noopener">${esc(d.src.label)}</a><span>확인 ${esc(d.src.checked)}</span></div>` : ''}
      <p class="note">「준비했어요」는 학생 자신의 표시예요. 대학이나 KVAC의 확인이 아니에요.</p>
    </div>`;
}

// 소식: 채널 글 목록 + 글
const sents = t => String(t).split(/(?<=[.?!])\s+(?=\S)/);
SCREENS.news = sel => {
  const chs = D.channels();
  const tab = S.newsTab || 'all';
  const posts = D.posts(tab);
  const pick = posts.find(p => p.id === sel) || posts[0];
  const list = `<div class="lh"><div class="t"><h1>소식<span>${D.posts('all').length}</span></h1></div><div class="sub">${(n => n ? `새 소식 ${n}개. ` : '')(D.posts('all').filter(p => p.fresh).length)}공식 쪽에서 직접 읽은 것만 옮겨요</div>
    <div class="tabs" role="tablist" style="overflow-x:auto">${[['all', '전체', D.posts('all').length], ...chs.map(c => [c.id, c.name, c.count])].map(([k, l, n]) => `<button type="button" role="tab" aria-selected="${tab === k}" data-ntab="${esc(k)}" style="white-space:nowrap">${esc(l)}<span class="n">${n}</span></button>`).join('')}</div></div>` +
    posts.map(p => `<div class="row" role="option" tabindex="-1" aria-selected="${pick && p.id === pick.id}" data-row="${esc(p.id)}" data-view="news">
      <span class="mk"><span class="dot ${p.days != null && p.days >= 0 && p.days <= 14 ? 'now' : ''}"></span></span><span class="tt">${esc(p.title)}</span><span class="when ${whenCls(p.days)}">${p.days != null && p.days >= 0 ? dday(p.days) : esc(p.checkedShort)}</span>
      <span class="ds">${p.fresh ? '<b class="newt">새 소식</b>' : ''}<span class="ch">${esc(p.ch)}</span>${esc(p.lead)}</span></div>`).join('');
  const detail = pick ? `<div class="dh"><span class="crumb">소식 ${ico('fwd')}${esc(pick.ch)} ${ico('fwd')}<b>${esc(pick.title)}</b></span><span class="acts"><button class="icon-btn" type="button" data-act="copylink" aria-label="링크 복사">${ico('link')}</button></span></div>
    <div class="dbody"><div class="kicker">${esc(pick.ch)}, ${esc(pick.checked)} 확인</div><h1 class="dtitle" style="font-size:28px">${esc(pick.title)}</h1>
      ${pick.points.length ? `<section class="sec"><h2>요점</h2><ol class="pts">${pick.points.map(x => `<li>${sents(x).map(s => `<span class="s">${esc(s)}</span>`).join('')}</li>`).join('')}</ol></section>` : ''}
      ${pick.note ? `<p class="note" style="margin-top:14px">${esc(pick.note)}</p>` : ''}
      ${pick.who ? `<section class="sec"><h2>내게 해당되나요?</h2><p class="dlead" style="font-size:14px">${esc(pick.who)}</p></section>` : ''}
      ${pick.dates.length ? `<section class="sec"><h2>날짜</h2><table class="tbl"><tbody>${pick.dates.map(x => `<tr><td>${esc(x.label)}</td><td class="num">${esc(x.date)}</td><td class="r num">${x.days == null ? '' : x.days < 0 ? '지남' : dday(x.days)}</td><td class="r" style="width:120px">${x.days != null && x.days >= 0 ? `<button type="button" class="btn" style="height:26px;padding:0 8px;font-size:12px" data-act="ics" data-id="${esc(x.id)}">${ico('cal')}달력</button>` : ''}</td></tr>`).join('')}</tbody></table></section>` : ''}
      <div class="src" style="margin-top:24px">${ico('link')}<a href="${esc(pick.src.url)}" target="_blank" rel="noopener">${esc(pick.src.label)}</a><span>확인 ${esc(pick.checked)}</span></div></div>` : '';
  return { list, detail };
};

// 면접과 일터 연습: 고른 하나는 큰 무대, 나머지는 작은 줄
SCREENS.practice = sel => {
  const all = D.practice();
  const p = all.find(x => x.id === sel) || all[0];
  return { detail: `<div class="today">
    <div class="lh" style="position:static;border:0;padding:0 0 16px"><div class="t"><h1>면접과 일터 연습</h1></div><div class="sub">장면 속 상대에게 한국어로 소리 내어 말해 봐요</div></div>
    <section class="road pstage" aria-label="고른 연습">
      <div class="ph"><img src="${esc(p.img)}" alt=""></div>
      <div class="pt">
        <div class="prog">${esc(p.k)}</div><h2>${esc(p.t)}</h2>
        <p>${esc(p.d)}</p>
        <div class="pm">${p.m.map(x => `<span>${esc(x)}</span>`).join('')}</div>
        ${p.qs ? `<ol class="pq" aria-label="첫 질문">${p.qs.map(x => `<li><small>${esc(x.k)}</small><span>${esc(x.q)}</span></li>`).join('')}</ol><p class="pqn">답에 따라 꼬리 질문이 이어져요.</p>` : ''}
        <div class="go"><a class="btn main" href="${esc(p.href)}" target="_blank" rel="noopener">${esc(p.go)} ${ico('ext')}</a></div>
      </div>
    </section>
    <h3 class="psec">장면 고르기 <small>${all.length}곳</small></h3>
    <div class="pgrid" role="listbox" aria-label="연습 장면">${all.map(x => `<button type="button" class="pcard" role="option" aria-selected="${x.id === p.id}" data-go="practice" data-id="${esc(x.id)}"><img src="${esc(x.img)}" alt="" loading="lazy"><b>${esc(x.short || x.t)}</b><span>${esc(x.k)}</span></button>`).join('')}</div>
  </div>` };
};

// 도착과 정착: 첫 72시간 넷 + 첫 90일
SCREENS.settle = sel => {
  const g = D.settle(S);
  const items = g.flatMap(x => x.items);
  const pick = items.find(x => x.id === sel) || items[0];
  const list = `<div class="lh"><div class="t"><h1>도착과 정착</h1></div><div class="sub">${S.arrive ? `${esc(D.mdDay(S.arrive))} 도착으로 날을 셌어요` : '도착 날짜를 넣으면 기한이 내 날짜로 바뀌어요'}</div>
    <label class="jq arrive"><span>도착 날짜</span><input type="date" data-arrive value="${esc(S.arrive || '')}" aria-label="도착 날짜"></label><div style="height:12px"></div></div>` +
    g.map(gr => `<div class="grp"><span>${esc(gr.label)}</span><span>${gr.items.length}</span></div>` + gr.items.map(x => `<div class="row ${S.done.includes(x.id) ? 'done' : ''}" role="option" tabindex="-1" aria-selected="${pick && x.id === pick.id}" data-row="${esc(x.id)}" data-view="settle">
      <button type="button" class="mk chk-btn" data-act="done" data-doc="${esc(x.id)}" aria-label="${esc(x.t)} 한 일 표시"><span class="chk ${S.done.includes(x.id) ? 'on' : ''}">${ico('check')}</span></button><span class="tt">${esc(x.t)}</span><span class="when ${S.done.includes(x.id) ? '' : `${whenCls(x.days)}${x.must ? ' must' : ''}`}">${esc(x.when || '')}</span><span class="ds">${esc(x.d)}</span></div>`).join('')).join('');
  return { list, detail: pick ? `<div class="dh"><span class="crumb">도착과 정착 ${ico('fwd')}<b>${esc(pick.t)}</b></span><span class="acts"><button class="icon-btn" type="button" data-act="rowmenu" data-id="${esc(pick.id)}" data-view="settle" aria-label="더 보기">${ico('more')}</button></span></div><div class="dbody"><div class="kicker">${esc(pick.group)}</div><h1 class="dtitle">${esc(pick.t)}</h1><p class="dlead">${esc(pick.d)}</p>
    <dl class="kv" style="margin-top:18px"><dt>${pick.must ? '기한' : '하면 좋은 때'}</dt><dd>${esc(pick.rule || '정해진 날이 없어요')}</dd><dt>내 날짜</dt><dd>${pick.date ? `${esc(pick.date)}${pick.days != null ? ` <b class="${whenCls(pick.days)}" style="margin-left:6px">${dday(pick.days)}</b>` : ''}` : S.arrive ? '날짜로 정해지지 않아요' : '<button type="button" class="btn" style="height:28px;padding:0 10px;font-size:12px" data-act="arrive">도착 날짜 넣기</button>'}</dd></dl>
    <div class="btns"><button type="button" class="btn main" data-act="done" data-doc="${esc(pick.id)}">${S.done.includes(pick.id) ? `${ico('check')}했어요` : '한 일로 표시'}<kbd>X</kbd></button></div>
    ${pick.prep ? `<section class="sec"><h2>챙길 것</h2><p class="dlead" style="font-size:15px">${esc(pick.prep)}</p></section>` : ''}
    ${pick.src ? `<div class="src" style="margin-top:24px">${ico('link')}<a href="${esc(pick.src.url)}" target="_blank" rel="noopener">${esc(pick.src.label)}</a><span>${esc(pick.checked)} 확인</span></div>` : ''}</div>` : '' };
};

// 일자리: 공개 앱과 같은 길(공개 설정 파일 → 회사 서버)로 공식 공고를 받아 목록과 자세히로 보인다. 공고를 지어 넣지 않는다
SCREENS.jobs = sel => {
  const J = D.jobsState();
  if (J.status === 'idle') D.loadJobs(() => { if (route().v === 'jobs') draw(); });
  const saved = S.jobSaved || [];
  const tab = S.jobTab === 'saved' && !saved.length ? 'all' : S.jobTab || 'all', q = String(S.jobQ || '').trim().toLowerCase();
  const comps = [...new Set(J.jobs.map(j => j.company))].map(c => [c, c, J.jobs.filter(j => j.company === c).length]).sort((a, b) => b[2] - a[2]);
  const shown = J.jobs.filter(j => (tab === 'all' || (tab === 'saved' ? saved.includes(j.id) : j.company === tab)) && (!q || j.title.toLowerCase().includes(q)));
  const pick = shown.find(j => j.id === sel) || shown[0];
  const head = `<div class="lh"><div class="t"><h1>일자리${J.jobs.length ? `<span>${J.jobs.length}</span>` : ''}</h1></div><div class="sub">몰로코와 쿠팡의 한국 근무 공식 공고${J.at ? `. ${esc(J.at)}에 받았어요` : ''}</div>
    ${J.status === 'ready' ? `<label class="jq">${ico('search')}<input type="search" data-jobq placeholder="공고 이름으로 거르기" value="${esc(S.jobQ || '')}" aria-label="공고 이름으로 거르기"></label>
    <div class="tabs" role="tablist">${[['all', '전체', J.jobs.length], ...comps, ...(saved.length ? [['saved', '저장', saved.length]] : [])].map(([k, l, n]) => `<button type="button" role="tab" aria-selected="${tab === k}" data-jtab="${esc(k)}">${esc(l)}<span class="n">${n}</span></button>`).join('')}</div>` : '<div style="height:12px"></div>'}</div>`;
  if (J.status !== 'ready') {
    const err = J.status === 'error';
    return { list: head + `<p class="dlead" style="padding:16px">${err ? '공고를 받지 못했어요. 잠시 뒤에 다시 받아 보세요.' : '공식 공고를 받는 중이에요.'}</p>`,
      detail: `<div class="dbody"><div class="kicker">일자리</div><h1 class="dtitle">공식 공고만 보여요</h1><p class="dlead">공고 제목, 회사, 근무지와 공식 원문 링크를 보여 줘요. 외국인도 지원할 수 있는지, 비자를 지원하는지, 언제 마감하는지는 공고마다 달라서 PATH가 짐작해 적지 않아요.</p>
      <div class="btns">${err ? '<button type="button" class="btn main" data-act="jobsretry">다시 받기</button>' : ''}<a class="btn" href="https://synk.im/path/app/" target="_blank" rel="noopener">지금 앱에서 공고 보기 ${ico('ext')}</a></div></div>` };
  }
  const rows = shown.length ? shown.map(j => `<div class="row jrow" role="option" tabindex="-1" aria-selected="${pick && j.id === pick.id}" data-row="${esc(j.id)}" data-view="jobs"><span class="tt">${esc(j.title.replace(/^\[(쿠팡|Coupang|몰로코|Moloco)\]\s*/i, ''))}</span><span class="ds">${saved.includes(j.id) ? '<b class="newt">저장함</b>' : ''}${tab === 'all' || tab === 'saved' ? `${esc(j.company)}, ` : ''}${esc(j.place)}${j.updated ? `, ${esc(j.updated)} 수정` : ''}</span></div>`).join('')
    : '<p class="dlead" style="padding:16px">맞는 공고가 없어요. 다른 낱말로 걸러 보세요.</p>';
  const detail = pick ? `<div class="dh"><span class="crumb">일자리 ${ico('fwd')}<b>${esc(pick.company)}</b></span><span class="acts"><button class="icon-btn" type="button" data-act="copylink" aria-label="링크 복사">${ico('link')}</button></span></div>
    <div class="dbody"><div class="kicker">${esc(pick.company)} 공식 공고</div><h1 class="dtitle" style="font-size:26px">${esc(pick.title)}</h1>
      <dl class="kv" style="margin-top:18px"><dt>회사</dt><dd>${esc(pick.company)}</dd><dt>근무지</dt><dd>${esc(pick.placeAll)}</dd><dt>공고 수정</dt><dd>${esc(pick.updated || '적혀 있지 않아요')}</dd></dl>
      <div class="btns"><a class="btn main" href="${esc(pick.url)}" target="_blank" rel="noopener noreferrer">원문 공고 열기 ${ico('ext')}</a><button type="button" class="btn" data-act="jobsave" data-id="${esc(pick.id)}" aria-pressed="${saved.includes(pick.id)}">${saved.includes(pick.id) ? `${ico('check')}저장했어요` : '저장'}</button></div>
      <section class="sec"><h2>원문에서 꼭 볼 것</h2><ul class="notes look"><li>외국인도 지원할 수 있는지</li><li>비자를 지원하는지</li><li>언제 마감하는지</li></ul><p class="note">이 세 가지는 공고마다 달라서 PATH가 짐작해 적지 않아요.</p></section></div>` : '';
  return { list: head + rows, detail };
};
// 물어보기: 공개 앱이 AI에게 주는 근거 묶음에서 질문에 닿는 문장을 바로 찾아 그대로 보인다.
// AI의 짧은 답은 공개 앱에서 SYNK ID로 로그인한 뒤 받는다. 물어본 것은 이 탭에만 남는다(공개 앱과 같다).
const ASKED = [];
let askCur = -1, sosOpen = false;
function askNow(q) {
  q = String(q || '').trim(); if (!q) { $('#askq')?.focus(); return; }
  ASKED.unshift(D.askFind(q, S)); if (ASKED.length > 20) ASKED.pop();
  askCur = 0;
  if (location.hash !== '#/ask') go('ask'); else draw();
  requestAnimationFrame(() => { const i = $('#askq'); if (!i) return; if (isPhone()) i.blur(); else { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } });
}
function sosHtml() {
  const e = D.emergency(S.goal);
  return `<section class="sos" aria-label="긴급 번호"><p class="sos-lead">${esc(e.text)}</p>
    <div class="sos-cols">${e.groups.map(g => `<div><h4>${esc(g.name)}</h4>${g.items.map(c => `<a class="sos-row" href="tel:${esc(c.number)}"><b class="num">${esc(c.number)}</b><span><strong>${esc(c.label)}</strong><small>${esc(c.what)}${c.h24 ? ', 24시간' : ''}</small></span>${ico('phone')}</a>`).join('')}</div>`).join('')}</div>
    <p class="sos-foot">번호를 확인한 날 ${esc(e.checked)}. 누르면 바로 전화를 걸어요.</p></section>`;
}
function answerHtml(r) {
  const scope = r.focus ? `${esc(r.focus)} 자료를 먼저 봤어요` : `PATH가 가진 과정 ${r.count}곳의 자료에서 찾았어요`;
  const hits = r.hits.length ? r.hits.map((h, i) => `<div class="hit"><span class="n num">${i + 1}</span><div class="hb"><p>${esc(h.line)}</p>
      <div class="hm"><b>${esc(h.title)}</b>${h.checked ? `<span>${esc(h.checked)} 확인</span>` : ''}
      ${h.src ? `<a href="${esc(h.src)}" target="_blank" rel="noopener">공식 원문 ${ico('ext')}</a>` : ''}
      ${h.go ? `<button type="button" data-go="${h.go[0]}" data-id="${esc(h.go[1] || '')}">앱에서 보기 ${ico('chev')}</button>` : ''}</div></div></div>`).join('')
    : `<div class="miss">공식 자료에서 이 질문에 닿는 문장을 찾지 못했어요. 대학 이름이나 서류 이름을 넣어 다시 물어보세요.</div>`;
  return `<article class="ans"><div class="aq">${esc(r.q)}</div><div class="ascope">${scope}</div>
    <div class="grp"><span>근거에서 찾은 문장</span><span class="num">${r.hits.length}</span></div>${hits}
    <div class="ai"><div><b>AI의 짧은 답</b><p>SYNK ID로 로그인하면 이 근거로 AI가 짧게 답해요. AI의 안내는 대학이나 KVAC의 확인이 아니에요.</p></div>
      <button type="button" class="btn" data-act="me">SYNK ID로 로그인</button></div></article>`;
}
SCREENS.ask = () => {
  const r = ASKED[askCur];
  return { detail: `<div class="askv">
  <div class="ask-main">
    <div class="ask-head"><div><h1>물어보기</h1><p>대학이 공개한 요강과 PATH가 확인한 자료로 답해요. 답마다 근거를 달아요.</p></div>
      <button type="button" class="btn sos-btn" data-act="sos" aria-expanded="${sosOpen}">${ico('alert')}위험해요</button></div>
    ${sosOpen ? sosHtml() : ''}
    <form class="askbox" data-askform>${ico('ask')}<input id="askq" type="text" autocomplete="off" enterkeyhint="send" placeholder="궁금한 것을 써 보세요" aria-label="질문" value="${esc(r?.q || '')}"><kbd>Enter</kbd></form>
    <div class="samples">${D.askSamples().map(q => `<button type="button" class="chip" data-askq="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    ${r ? answerHtml(r) : `<div class="ask-empty">위 예시를 누르거나 직접 써 보세요. 근거가 된 문장과 공식 원문이 바로 보여요.</div>`}
  </div>
  <aside class="ask-side">
    <section class="panel"><h3>이 탭에서 물어본 것 <small class="num">${ASKED.length}</small></h3>
      ${ASKED.length ? ASKED.map((x, i) => `<button type="button" class="asked" data-askpick="${i}" aria-current="${i === askCur}"><span>${esc(x.q)}</span><small class="num">${x.hits.length}</small></button>`).join('') : '<p class="side-note">아직 없어요. 탭을 닫으면 사라져요.</p>'}</section>
    <section class="panel"><h3>이렇게 답해요</h3><ul class="rules">
      <li>근거 문장은 고치지 않고 그대로 보여요.</li><li>여권번호, 등록번호, 비밀번호는 쓰지 마세요. 써도 보내기 전에 가려요.</li><li>입학과 비자 결과를 약속하지 않아요.</li></ul></section>
  </aside></div>` };
};
document.addEventListener('submit', e => { if (!e.target.matches('[data-askform]')) return; e.preventDefault(); askNow($('#askq')?.value); });
document.addEventListener('click', e => {
  const q = e.target.closest('[data-askq]'); if (q) { askNow(q.dataset.askq); return; }
  const p = e.target.closest('[data-askpick]'); if (p) { askCur = +p.dataset.askpick; draw(); }
});
setCmdAsk(raw => ({ group: '물어보기', label: `「${raw}」 물어보기`, icon: 'ask', hint: '', run: () => askNow(raw) }));

// ── 손: 누르기 ──
document.addEventListener('click', e => {
  const t = e.target;
  const g = t.closest('[data-go]');
  const act = t.closest('[data-act]');
  if (act) { e.preventDefault(); e.stopPropagation(); doAct(act.dataset.act, act); return; }
  const topik = t.closest('[data-topik]');
  if (topik) { setCond('topik', topik.dataset.topik === '' ? null : +topik.dataset.topik); return; }
  const pt = t.closest('[data-ptab]'); if (pt) { S.progTab = pt.dataset.ptab; save(); draw(); return; }
  const nt = t.closest('[data-ntab]'); if (nt) { S.newsTab = nt.dataset.ntab; save(); draw(); return; }
  const jt = t.closest('[data-jtab]'); if (jt) { S.jobTab = jt.dataset.jtab; save(); draw(); return; }
  if (g) { e.preventDefault(); closeSheet(); go(g.dataset.go, g.dataset.id || ''); return; }
  const row = t.closest('[data-row]');
  if (row) selectRow(row.dataset.view, row.dataset.row, true);
});
let sheetFor = null;
function selectRow(view, id, user) {
  S.sel[view] = id;
  if (view === 'today') { go('today', id); }
  else go(view, id);
  if (user && isPhone() && view !== 'today') {
    const out = SCREENS[view](id);
    openSheet(out.detail); sheetFor = location.hash;
  }
}
function setCond(k, v) {
  const before = S.cond[k];
  S.cond[k] = v; save(); draw();
  toast(`한국어 급수를 ${v == null ? '모름' : v === 0 ? '없음' : v + '급'}으로 바꿨어요. 과정을 다시 맞춰 봤어요`, () => { S.cond[k] = before; save(); draw(); });
}
function toggleDone(id) {
  const had = S.done.includes(id);
  S.done = had ? S.done.filter(x => x !== id) : [...S.done, id];
  save(); draw();
  const name = D.docName(id) || '항목';
  toast(had ? `「${name}」 표시를 지웠어요` : `「${name}」 준비했어요`, () => { S.done = had ? [...S.done, id] : S.done.filter(x => x !== id); save(); draw(); });
}
function doAct(a, el) {
  if (a === 'cmd') return openCmd();
  if (a === 'back') return history.back();
  if (a === 'fwd') return history.forward();
  if (a === 'done') return toggleDone(el.dataset.doc);
  if (a === 'theme') {
    const d = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = d; try { localStorage.setItem('path-mock-theme', d); } catch {}
    if ($('#sheet')?.classList.contains('on') && $('.more-sheet')) openSheet(moreSheet());
    return drawFoot();
  }
  if (a === 'goal') {
    const r = el.getBoundingClientRect();
    return openMenu(r.left + 8, r.bottom + 4, Object.entries(GOALS).map(([k, l]) => ({ label: (S.goal === k ? '✓ ' : '') + l, icon: 'flag', run: () => { const b = S.goal; S.goal = k; save(); draw(); toast(`목표를 ${l}로 바꿨어요. 메뉴 순서가 바뀌었어요`, () => { S.goal = b; save(); draw(); }); } })));
  }
  if (a === 'choose') {
    const b = S.prog; S.prog = el.dataset.id; save(); draw();
    return toast('이 과정을 내 길에 넣었어요. 서류가 세 묶음으로 모였어요', () => { S.prog = b; save(); draw(); });
  }
  if (a === 'pickc') {
    const id = el.dataset.id, had = S.picks.includes(id);
    if (!had && S.picks.length >= 3) return toast('나란히 보기는 셋까지예요');
    S.picks = had ? S.picks.filter(x => x !== id) : [...S.picks, id]; save(); draw(); return;
  }
  if (a === 'jobsretry') { D.resetJobs(); draw(); return; }
  if (a === 'arrive') { closeSheet(); const i = $('[data-arrive]'); if (i) { i.scrollIntoView({ block: 'nearest' }); i.focus(); try { i.showPicker(); } catch {} } return; }
  if (a === 'jobsave') {
    const id = el.dataset.id, before = [...(S.jobSaved || [])];
    const on = before.includes(id);
    S.jobSaved = on ? before.filter(x => x !== id) : [...before, id]; save(); draw();
    if (isPhone() && $('#sheet')?.classList.contains('on')) openSheet(SCREENS.jobs(id).detail);
    toast(on ? '저장한 공고에서 뺐어요' : '공고를 저장했어요. 일자리의 「저장」 칸에 모여요', () => { S.jobSaved = before; save(); draw(); });
    return;
  }
  if (a === 'pickclear') { const old = [...S.picks], was = S.compare; S.picks = []; S.compare = false; save(); draw(); return toast('나란히 볼 과정을 비웠어요', () => { S.picks = old; S.compare = was; save(); draw(); }); }
  if (a === 'compare') { if (S.picks.length >= 2) { S.compare = true; save(); draw(); } return; }
  if (a === 'compare-off') { S.compare = false; save(); draw(); return; }
  if (a === 'ics') {
    const f = D.icsFor(el.dataset.id || '');
    if (!f) return toast('달력에 넣을 날짜가 없어요');
    const url = URL.createObjectURL(new Blob([f.text], { type: 'text/calendar;charset=utf-8' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: f.file });
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    return toast(`「${f.title}」 날짜를 달력 파일로 받았어요`);
  }
  if (a === 'copylink') { try { navigator.clipboard.writeText(location.href); } catch {} return toast('링크를 복사했어요'); }
  if (a === 'todo-note') return toast(el.dataset.note);
  if (a === 'me') return toast('로그인은 SYNK ID로 해요. 시안에서는 열지 않아요');
  if (a === 'sos') { sosOpen = !sosOpen; draw(); return; }
  if (a === 'more') { sheetFor = null; return openSheet(moreSheet()); }
  if (a === 'rowmenu') { const r = el.getBoundingClientRect(); return openMenu(r.right - 220, r.bottom + 4, rowMenu(el.dataset.view, el.dataset.id)); }
}

// 오른쪽 클릭 메뉴
function rowMenu(view, id) {
  const items = [];
  if (view === 'programs') {
    items.push({ label: '이 과정으로 준비하기', icon: 'flag', run: () => doAct('choose', { dataset: { id } }) });
    items.push({ label: S.picks.includes(id) ? '나란히 보기에서 빼기' : '나란히 보기에 넣기', icon: 'compare', key: 'X', run: () => doAct('pickc', { dataset: { id } }) });
    const nx = D.programs(S).find(p => p.id === id)?.next;
    if (nx) items.push({ label: `${nx.short} 달력에 넣기`, icon: 'cal', run: () => doAct('ics', { dataset: { id: nx.id } }) });
  } else if (view === 'docs' || view === 'settle' || (view === 'today' && D.isDoc(id))) {
    const docId = view === 'today' ? D.todoDoc(id) : id;
    items.push({ label: S.done.includes(docId) ? '준비 표시 지우기' : view === 'settle' ? '한 일로 표시' : '준비했어요', icon: 'check', key: 'X', run: () => toggleDone(docId) });
  } else if (view === 'jobs') {
    const on = (S.jobSaved || []).includes(id);
    items.push({ label: on ? '저장한 공고에서 빼기' : '공고 저장', icon: 'check', key: 'X', run: () => doAct('jobsave', { dataset: { id } }) });
  } else if (view === 'today') {
    const t = D.todos(S).find(x => x.id === id);
    if (t?.ics) items.push({ label: '달력에 넣기', icon: 'cal', run: () => doAct('ics', { dataset: { id: t.ics } }) });
  }
  items.push('-');
  items.push({ label: '이 화면 링크 복사', icon: 'link', run: () => doAct('copylink', {}) });
  const src = view === 'today' ? D.todos(S).find(x => x.id === id)?.src?.url : D.srcOf(view, id);
  if (src) items.push({ label: '공식 원문 열기', icon: 'ext', run: () => window.open(src, '_blank', 'noopener') });
  return items;
}
document.addEventListener('contextmenu', e => {
  const row = e.target.closest('[data-row]'); if (!row) return;
  e.preventDefault();
  selectRow(row.dataset.view, row.dataset.row, false);
  openMenu(e.clientX, e.clientY, rowMenu(row.dataset.view, row.dataset.row));
});
longPress(document, '[data-row]', (row, x, y) => openMenu(x, y, rowMenu(row.dataset.view, row.dataset.row)));

// ── 손: 단축키(한글을 쓰는 동안에는 먹지 않는다) ──
let gPending = 0;
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); return $('#cmd').classList.contains('on') ? closeCmd() : openCmd(); }
  if ($('#cmd').classList.contains('on') || $('#menu').classList.contains('on')) return;
  if (typing(e)) return;
  if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) { if (runUndo()) e.preventDefault(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (e.key === 'Escape') { closeSheet(); if (S.compare) { S.compare = false; save(); draw(); } return; }
  if (gPending) {
    const map = { t: 'today', p: 'programs', d: 'docs', n: 'news', s: 'settle', j: 'jobs', r: 'practice', a: 'ask' };
    gPending = 0; if (map[k]) { go(map[k]); e.preventDefault(); } return;
  }
  if (k === 'g') { gPending = 1; setTimeout(() => { gPending = 0; }, 900); return; }
  if (k === 'j' || k === 'k' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const rows = $$('[data-row]'); if (!rows.length) return;
    let i = rows.findIndex(r => r.getAttribute('aria-selected') === 'true');
    i = Math.max(0, Math.min(rows.length - 1, i + (k === 'j' || e.key === 'ArrowDown' ? 1 : -1)));
    e.preventDefault(); selectRow(rows[i].dataset.view, rows[i].dataset.row, false); return;
  }
  if (k === 'x') {
    const cur = $('[data-row][aria-selected="true"]'); if (!cur) return;
    const v = cur.dataset.view, id = cur.dataset.row;
    const docId = v === 'today' ? D.todoDoc(id) : (v === 'docs' || v === 'settle') ? id : null;
    if (docId) { e.preventDefault(); toggleDone(docId); }
    else if (v === 'programs') { e.preventDefault(); doAct('pickc', { dataset: { id } }); }
    else if (v === 'jobs') { e.preventDefault(); doAct('jobsave', { dataset: { id } }); }
    return;
  }
  if (e.key === 'Enter') {
    const cur = $('[data-row][aria-selected="true"]'); if (cur && isPhone()) selectRow(cur.dataset.view, cur.dataset.row, true);
  }
});

// ── 명령창 내용 ──
setCommands(() => [
  ...Object.entries(VIEWS).map(([k, v]) => ({ group: '화면', label: v.label, icon: v.icon, hint: { today: 'G T', programs: 'G P', docs: 'G D', news: 'G N', settle: 'G S', jobs: 'G J', practice: 'G R', ask: 'G A' }[k] || '', run: () => go(k) })),
  ...D.programs(S).map(p => ({ group: '대학과 과정', label: `${p.uni} ${p.name}`, icon: 'univ', hint: p.next ? dday(p.next.days) : '', words: p.kind + p.city, run: () => go('programs', p.id) })),
  ...(D.docGroups(S)?.groups.flatMap(g => g.items.map(d => ({ group: '서류', label: d.name, icon: 'docs', hint: S.done.includes(d.id) ? '준비함' : g.label, run: () => go('docs', d.id) }))) || []),
  ...D.posts('all').map(p => ({ group: '소식', label: p.title, icon: 'news', hint: p.ch, run: () => go('news', p.id) })),
  { group: '할 일', label: '내 한국어 급수 바꾸기', icon: 'pen', run: () => go('programs') },
  { group: '할 일', label: document.documentElement.dataset.theme === 'dark' ? '밝게 보기' : '어둡게 보기', icon: 'moon', run: () => doAct('theme', {}) },
  { group: '할 일', label: '목표 바꾸기', icon: 'flag', run: () => doAct('goal', $('.goal')) },
]);

let jobqTimer = 0;
document.addEventListener('input', e => {
  const i = e.target.closest('[data-jobq]'); if (!i) return;
  clearTimeout(jobqTimer);
  jobqTimer = setTimeout(() => { S.jobQ = i.value; draw(); const n = $('[data-jobq]'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 160);
});
document.addEventListener('change', e => {
  const i = e.target.closest('[data-arrive]'); if (!i) return;
  const before = S.arrive || null, v = /^\d{4}-\d{2}-\d{2}$/.test(i.value) ? i.value : null;
  S.arrive = v; save(); draw();
  toast(v ? `${D.mdDay(v)} 도착으로 기한을 다시 셌어요` : '도착 날짜를 지웠어요', () => { S.arrive = before; save(); draw(); });
});
addEventListener('hashchange', () => { if ($('#sheet')?.classList.contains('on') && location.hash !== sheetFor) closeSheet(); draw(); });
addEventListener('resize', () => { if (!isPhone()) closeSheet(); });
draw();
