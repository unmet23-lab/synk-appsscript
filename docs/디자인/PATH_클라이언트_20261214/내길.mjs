// PATH 「내 길」 세 겉 시안(2026-12-14 저녁).
// 오전 클라이언트 시안(앱.html)의 틀이 DESIGN 6원칙 「손님 화면의 겉」(회색 왼쪽 메뉴, 표 같은 줄, 검색창 머리 금지)에 걸려,
// 같은 자료와 같은 손을 두고 겉만 바탕이 서로 다른 셋으로 다시 지었다. 자료는 자료.mjs(지금 앱의 자료 모듈을 그대로 읽는다)에서만 꺼낸다.
import * as D from './자료.mjs';
import { ico, esc, $, $$, typing, toast, runUndo, openMenu, closeMenu, longPress, setCommands, openCmd, closeCmd, isPhone } from './손.mjs';

const KEY = 'path-naegil-v1';
const fresh = /[?&](new|shot)\b/.test(location.search);
const S = { goal: 'study', cond: { topik: 3, school: 'high', gpa: null, money: null }, prog: D.defaultProgram(), done: D.seedDone() };
if (!fresh) try { const x = JSON.parse(localStorage.getItem(KEY) || 'null'); if (x && Array.isArray(x.done)) S.done = x.done; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ done: S.done })); } catch {} };
const skin = () => (location.hash.match(/^#([abc])/) || [, 'a'])[1];

// 다섯 걸음의 장소 사진(12-14 새로 구움). 다섯 장 모두 같은 학생의 뒷모습이나 손이고 얼굴은 나오지 않는다. 색은 한 연작으로 맞췄다.
const IMG = ['campus', 'docs', 'interview', 'airport', 'cafe'];
const ALT = ['봄 아침, 대학 건물로 걸어가는 학생의 뒷모습', '겨울 저녁 창가 책상에서 성적증명서를 투명 파일에 넣는 학생의 손과 여권, 원서', '빈 면접 탁자를 마주 보고 앉아 기다리는 학생의 뒷모습', '아침 빛이 드는 공항 도착장을 걸어 나오는 학생의 뒷모습', '문 열기 전 아침 카페에서 앞치마를 매는 뒷모습'];
// 학생은 모든 사진에서 왼쪽 절반에 있다(C 판은 오른쪽이 떠 있는 판에 가려서 면접과 카페 사진은 좌우를 뒤집어 구웠다)
const POS = { a: ['30% 60%', '22% 40%', '30% 50%', '30% 55%', '30% 50%'], b: ['32% 60%', '25% 50%', '22% 50%', '30% 55%', '28% 50%'], c: ['15% 55%', '20% 50%', '20% 50%', '15% 55%', '15% 50%'] };
const img = (n) => `그림/내길/${n}.webp`;

// ── 자료를 화면의 말로 ──
const NAV = [['today', '내 길', 'road'], ['programs', '대학', 'univ'], ['docs', '서류', 'docs'], ['practice', '연습', 'practice'], ['settle', '정착', 'settle'], ['jobs', '일자리', 'jobs'], ['ask', '물어보기', 'ask']];
// 받침에 따라 을/를(괄호나 숫자로 끝나면 그 앞 한글로 본다)
const obj = (w) => { const h = [...String(w)].reverse().find((c) => c >= '가' && c <= '힣'); return `${w}${h && (h.charCodeAt(0) - 0xac00) % 28 ? '을' : '를'}`; };
const addDays = (n) => D.mdDay(new Date(Date.parse(D.todayIso() + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10));
function applyDocs() {
  const g = D.docGroups(S);
  return g ? (g.groups.find((x) => x.key === 'apply')?.items || []).filter((d) => !d.optional) : [];
}
function model() {
  const r = D.road(S);
  const todos = D.todos(S);
  const docs = applyDocs();
  const doneN = docs.filter((d) => S.done.includes(d.id)).length;
  const after = todos.filter((t) => t.after);
  const open = todos.find((t) => t.kind === 'due' && !t.after && /시작$/.test(t.title));
  const iv = after.find((t) => t.title === '입학 면접'), rs = after.find((t) => t.title === '합격 발표'), pay = after.find((t) => t.title === '등록금 내기');
  const arrive = D.settle(S)?.[0]?.items || [];
  const month = (r.prog?.term || '').match(/(\d+)월/)?.[1];
  const nowI = Math.max(0, r.steps.findIndex((s) => s.state === 'now'));
  const pct = Math.max(6, Math.round((doneN / Math.max(docs.length, 1)) * 100));
  // 서류 걸음의 날짜: 「12월 28일부터 12월 31일까지 내요.」 → 「12월 28일부터 31일까지」
  const dtDocs = nowI === 1 && r.now.due ? r.now.due.replace(/ 내요\.$/, '').replace(/(\d+)월\s(\d+)일까지$/, (m, mo, d) => (r.now.due.startsWith(`${mo}월`) ? `${d}일까지` : m)) : '';
  const stops = [
    { dt: '골랐어요', text: `${obj(`${r.prog.uni} ${r.prog.name}`)} 골랐어요. ${r.prog.term}이에요.` },
    { dt: dtDocs, text: dtDocs ? `원서 접수는 ${dtDocs}예요. 그 전에 서류를 다 챙겨 두면 첫날 바로 낼 수 있어요.` : '원서와 함께 낼 서류를 챙기는 걸음이에요.' },
    { dt: iv ? iv.date : '', text: [iv && `${iv.date}에 면접을 봐요.`, rs && pay ? `${rs.date}에 합격을 알려 주고, ${pay.date}까지 등록금을 내요.` : ''].filter(Boolean).join(' ') },
    { dt: month ? `${month}월 수업 전` : '수업 전', text: arrive.length ? `도착하고 사흘 안에 할 일이 ${arrive.length}가지예요. 유심과 교통카드, 숙소 확인서와 긴급번호부터 챙겨요.` : '' },
    { dt: '입학 뒤', text: '아르바이트를 시작하기 전에 시간제 취업 허가를 받아야 해요.' },
  ].map((x, i) => ({ ...x, label: r.steps[i].label, short: r.steps[i].short, state: r.steps[i].state, p: i === nowI ? `${pct}%` : '' }));
  return {
    r, docs, doneN, left: docs.length - doneN, pct, nowI, stops,
    deadline: r.next ? { days: r.next.days, label: r.next.label, date: addDays(r.next.days), opens: open ? { date: open.date, days: open.days } : null, id: r.next.id } : null,
    after: [iv, rs, pay].filter(Boolean),
    news: D.sideCards(S).news.slice(0, 3),
    src: docs[0]?.src || null,
  };
}

// ── 부품 ──
const stateWord = (s) => (s === 'done' ? '끝' : s === 'now' ? '지금' : '');
const mark = (s) => `<i class="${s === 'done' ? 'done' : s === 'now' ? '' : 'later'}"></i>`;
function photos(m, k) {
  return IMG.map((n, i) => `<img src="${img(n)}" alt="${esc(ALT[i])}" data-ph="${i}" style="object-position:${POS[k][i]}" class="${i === m.nowI ? 'on' : ''}" ${i === m.nowI ? '' : 'loading="lazy"'}>`).join('');
}
// 사진 글은 문장마다 줄을 바꾼다
const lines = (t) => esc(t).replace(/([.?!]) (?=\S)/g, '$1<br>');
// B 사진 아래 글: 날짜가 든 첫 문장은 진하게, 덧붙인 말은 옅게
const lines2 = (t) => esc(t).split(/(?<=[.?!]) (?=\S)/).map((x, k) => (k ? x : `<b>${x}</b>`)).join('<br>');
function capInner(m, i) {
  const s = m.stops[i];
  return `<div class="k">${mark(s.state)}<span>${i === m.nowI ? '지금 단계' : s.state === 'done' ? '지난 단계' : '다음 단계'}</span><b class="of only-ph num">${i + 1}/${m.stops.length}</b></div><h2>${esc(s.label)}</h2><p>${lines(s.text)}</p>`;
}
function head(m) {
  return `<div class="over"><span>내가 고른 과정</span><b>${esc(m.r.prog.term)}</b></div>
    <h1 class="title" style="margin-top:12px">${esc(m.r.prog.uni)}<span class="thin">${esc(m.r.prog.name)}</span></h1>`;
}
function count(m) {
  const d = m.deadline;
  if (!d) return '';
  return `<div class="count"><div class="n num" data-days>${d.days}<em>일</em></div>
    <div class="what"><b>${esc(d.label)}까지</b><span>${esc(d.date)}까지 내요.</span></div></div>`;
}
// 받침에 따라 으로/로(ㄹ 받침은 로)
const ro = (w) => { const h = [...String(w)].reverse().find((c) => c >= '가' && c <= '힣'); const b = h ? (h.charCodeAt(0) - 0xac00) % 28 : 0; return `${w}${b && b !== 8 ? '으로' : '로'}`; };
function docRow(d, tuck = false) {
  const on = S.done.includes(d.id);
  const tagSent = d.tag ? `${d.tag}이에요.` : '';
  const first = D.firstSent(d.line);
  const sub = d.tag ? `${ro(d.tag)} 내요.` : first;
  const more = [];
  // 자세히: 줄에 이미 보인 문장과 앞 열 글자가 같은 문장은 빼고 남은 문장만
  const seen = [sub, tagSent].filter(Boolean);
  const rest = [d.line, d.note].filter(Boolean).flatMap((x) => x.split(/(?<=[.?!])\s+/)).filter((x) => {
    if (!x || seen.some((y) => y === x || y.slice(0, 10) === x.slice(0, 10))) return false;
    seen.push(x); return true;
  });
  if (rest.length) more.push(`<div><dt>알아 둘 것</dt><dd>${esc(rest.join(' '))}</dd></div>`);
  if (d.ask) more.push(`<div><dt>대학에 물어볼 것</dt><dd>${esc(d.ask)}</dd></div>`);
  if (d.src?.url) more.push(`<div class="src">${ico('ext')}<span><a href="${esc(d.src.url)}" target="_blank" rel="noopener">${esc(d.src.label)}</a><br>${esc(d.src.checked)}에 확인했어요.</span></div>`);
  more.push(`<div class="acts"><button type="button" class="btn sm ${on ? 'line' : 'main'}" data-act="done">${on ? '챙긴 표시 풀기' : '챙겼어요'}<kbd>X</kbd></button></div>`);
  return `<li class="doc${on ? ' done' : ''}${tuck ? ' tuck' : ''}" data-doc="${esc(d.id)}">
    <div class="doc-row" tabindex="0" role="button" aria-expanded="false">
      <button type="button" class="ck" data-act="done" aria-pressed="${on}" aria-label="${esc(d.name)} 챙김 표시">${ico('check')}</button>
      <span><span class="nm">${esc(d.name)}</span>${d.tag ? `<span class="sub"><b>${esc(d.tag)}</b>${esc(ro(d.tag).slice(d.tag.length))} 내요.</span>` : sub ? `<span class="sub">${esc(sub)}</span>` : ''}</span>
    </div>
    <div class="doc-more"><div><dl class="in">${more.join('')}</dl></div></div>
  </li>`;
}
function docsSec(m, two = false) {
  const rest = m.docs.filter((d) => !S.done.includes(d.id));
  const got = m.docs.filter((d) => S.done.includes(d.id));
  const sum = got.length ? `<li class="done-sum"><button type="button" data-act="tuck" aria-expanded="false">${ico('chev')}<span data-tuckn>챙긴 서류 ${got.length}개</span><small>보기</small></button></li>` : '';
  return `<section class="sec s-docs" aria-label="원서와 함께 낼 서류">
    <div class="sec-h has-bar"><h3>원서와 함께 낼 서류</h3><small data-left>${m.left ? `${m.docs.length}개 가운데 ${m.left}개 남았어요` : '다 챙겼어요'}</small></div>
    <div class="bar-p" aria-hidden="true"><i data-bar style="width:${(m.doneN / Math.max(m.docs.length, 1)) * 100}%"></i></div>
    <ul class="docs${two ? ' two' : ''}" data-list>${rest.map((d) => docRow(d)).join('')}${sum}${got.map((d) => docRow(d, true)).join('')}</ul>
  </section>`;
}
function afterSec(m) {
  if (!m.after.length) return '';
  return `<section class="sec s-after" aria-label="원서를 낸 뒤"><div class="sec-h"><h3>원서를 낸 뒤</h3><small>${esc(m.r.prog.uni)} 모집요강의 날짜</small></div>
    <div class="after">${m.after.map((t) => `<div><div class="d num">${esc(t.date)}</div><div class="l">${esc(t.title)}</div><div class="s">${t.days}일 남았어요</div></div>`).join('')}</div></section>`;
}
function newsSec(m) {
  return `<section class="sec s-news" aria-label="새 소식"><div class="sec-h"><h3>새 소식</h3><small>공식 공지에서 읽었어요</small></div>
    <ul class="news">${m.news.map((p) => `<li><button type="button" data-act="news" data-id="${esc(p.id)}">${p.fresh ? '<span class="new">새 글</span>' : ''}<b>${esc(p.title)}</b><span>${esc(p.ch)}, ${esc(p.checked)} 확인</span></button></li>`).join('')}</ul></section>`;
}
const calBtn = (m, cls = 'line') => (m.deadline ? `<button type="button" class="btn ${cls}" data-act="ics">${ico('cal')}마감을 달력에 넣기</button>` : '');
const srcBtn = (m, cls = 'line') => (m.src ? `<a class="btn ${cls}" href="${esc(m.src.url)}" target="_blank" rel="noopener">${ico('ext')}모집요강 원문</a>` : '');

const segs = (m) => `<div class="segs" aria-hidden="true">${m.stops.map((s, i) => `<i class="${s.state}${i === m.nowI ? ' peek' : ''}" data-seg="${i}" style="--p:${s.p || '0%'}"></i>`).join('')}</div>`;

// ── 세 겉 ──
const SKINS = {
  // A 시네마: 왼쪽은 지금 걸음의 사진과 그 아래 다섯 걸음 노선, 오른쪽은 검은 지면의 남은 날과 서류
  a: (m) => `
    <div class="left">
      <div class="photo" data-photo>${photos(m, 'a')}<div class="scrim-top"></div>${segs(m)}<div class="cap" data-cap>${capInner(m, m.nowI)}</div></div>
      <div class="route" role="list" aria-label="다섯 걸음">${m.stops.map((s, i) => `<div class="stop ${s.state}${i === m.nowI ? ' peek' : ''}" role="listitem" tabindex="0" data-stop="${i}" style="--p:${s.p || '0%'}">
        <span class="no">0${i + 1}${stateWord(s.state) ? `  ${stateWord(s.state)}` : ''}</span><div class="nm"><span class="full">${esc(s.label)}</span><span class="short">${esc(s.short)}</span></div><div class="dt">${esc(s.dt)}</div></div>`).join('')}</div>
    </div>
    <div class="right scroll">
      ${head(m)}
      ${count(m)}
      ${docsSec(m)}
      ${afterSec(m)}
      ${newsSec(m)}
    </div>
    <div class="dock"><div class="dbtns">${srcBtn(m)}${calBtn(m, 'main')}</div></div>`,

  // B 룩북: 왼쪽에 고른 걸음의 큰 사진, 오른쪽은 큰 이름과 남은 날, 검은 선 아래 지금 걸음 설명, 그 아래 서류(넓은 단)와 다섯 걸음 목차(좁은 단)
  b: (m) => `
    <div class="left">
      <div class="photo" data-photo>${photos(m, 'b')}</div>
    </div>
    <div class="right scroll">
      <div class="rhead">${head(m)}${count(m)}</div>
      <div class="cap2" data-cap2>${cap2Inner(m, m.nowI)}</div>
      <div class="rbody">
        <div class="rmain">
          ${docsSec(m)}
          <div class="acts-row">${calBtn(m, 'main')}${srcBtn(m)}</div>
        </div>
        <div class="rside">
          <section class="sec s-steps" aria-label="한국 유학 다섯 걸음"><div class="sec-h"><h3>한국 유학 다섯 걸음</h3></div>
            <ol class="toc">${m.stops.map((s, i) => `<li class="stop ${s.state}${i === m.nowI ? ' peek' : ''}" tabindex="0" data-stop="${i}"><span class="no num">0${i + 1}</span><span class="nm">${esc(s.label)}</span><span class="dt">${esc(s.dt)}</span></li>`).join('')}</ol>
          </section>
          ${afterSec(m)}
        </div>
        ${newsSec(m)}
      </div>
    </div>`,

  // C 사진 전면: 지금 걸음의 사진이 창을 채우고, 오른쪽에 떠 있는 판 하나에 남은 날과 걸음과 서류
  c: (m) => `
    <div class="photo" data-photo>${photos(m, 'c')}<div class="scrim-top"></div><div class="scrim-bot"></div>${segs(m)}<div class="cap" data-cap>${capInner(m, m.nowI)}</div>
      <div class="chap" role="list" aria-label="한국 유학 다섯 걸음">${m.stops.map((s, i) => `<div class="stop ${s.state}${i === m.nowI ? ' peek' : ''}" role="listitem" tabindex="0" data-stop="${i}" style="--p:${s.p || '0%'}"><span class="no num">0${i + 1}</span><span class="nm">${esc(s.label)}</span></div>`).join('')}</div>
    </div>
    <aside class="sheet-c" aria-label="내 길">
      <div class="scroll">
        ${head(m)}
        ${count(m)}
        ${docsSec(m)}
        ${afterSec(m)}
        ${newsSec(m)}
      </div>
      <div class="dock">${calBtn(m, 'main')}${srcBtn(m)}</div>
    </aside>`,
};
function cap2Inner(m, i) {
  const s = m.stops[i];
  return `<div><div class="k">${mark(s.state)}<span>${i === m.nowI ? '지금 단계' : s.state === 'done' ? '지난 단계' : '다음 단계'}</span><b class="of only-ph num">${i + 1}/${m.stops.length}</b></div><h2>${esc(s.label)}</h2><p>${lines2(s.text)}</p></div>`;
}

// ── 그리기: 겉을 바꿀 때만 통째로 그리고, 그 뒤는 바뀐 곳만 고친다 ──
let M = model(), pinned = M.nowI, peeked = M.nowI, openDoc = '';
function draw() {
  const k = skin();
  document.body.className = `skin-${k}`;
  M = model(); pinned = peeked = M.nowI; openDoc = '';
  $('#main').innerHTML = SKINS[k](M);
  $('#nav').innerHTML = NAV.map(([v, l]) => `<button type="button" data-nav="${v}"${v === 'today' ? ' aria-current="page"' : ''}>${l}</button>`).join('');
  $('#tabbar').innerHTML = [...NAV.slice(0, 4), ['more', '더 보기', 'more']].map(([v, l]) => `<button type="button" data-nav="${v}"${v === 'today' ? ' aria-current="page"' : ''}><span>${l}</span></button>`).join('');
  $$('.skins a').forEach((a) => a.setAttribute('aria-current', String(a.getAttribute('href') === `#${k}`)));
}
function refresh() {
  M = model();
  const left = $('[data-left]'); if (left) left.textContent = M.left ? `${M.docs.length}개 가운데 ${M.left}개 남았어요` : '다 챙겼어요';
  const bar = $('[data-bar]'); if (bar) bar.style.width = `${(M.doneN / Math.max(M.docs.length, 1)) * 100}%`;
  for (const li of $$('.doc')) {
    const on = S.done.includes(li.dataset.doc);
    li.classList.toggle('done', on);
    li.querySelector('.ck').setAttribute('aria-pressed', String(on));
    const b = li.querySelector('.acts [data-act="done"]');
    if (b) { b.className = `btn sm ${on ? 'line' : 'main'}`; b.innerHTML = `${on ? '챙긴 표시 풀기' : '챙겼어요'}<kbd>X</kbd>`; }
  }
  // 접어 둔 줄을 다시 남은 서류로 돌리면 접힌 묶음에서 꺼낸다
  $$('.doc.tuck:not(.done)').forEach((li) => li.classList.remove('tuck'));
  const sum = $('.done-sum'); const tn = $$('.doc.tuck').length;
  if (sum) { sum.hidden = !tn; $('[data-tuckn]').textContent = `챙긴 서류 ${tn}개`; }
  $$('[data-stop], [data-seg]').forEach((el) => el.style.setProperty('--p', M.stops[+(el.dataset.stop ?? el.dataset.seg)].p || '0%'));
  showStop(peeked, true);
}

// 다섯 걸음 미리 보기: 사진과 글만 바꾼다(움직임은 겹쳐 사라지기 하나)
function showStop(i, force = false) {
  if (i === peeked && !force) return;
  peeked = i;
  $$('[data-ph]').forEach((im) => im.classList.toggle('on', +im.dataset.ph === i));
  $$('[data-stop]').forEach((el) => el.classList.toggle('peek', +el.dataset.stop === i));
  $$('[data-seg]').forEach((el) => el.classList.toggle('peek', +el.dataset.seg === i));
  const cap = $('[data-cap]'); if (cap) cap.innerHTML = capInner(M, i);
  const cap2 = $('[data-cap2]'); if (cap2) cap2.innerHTML = cap2Inner(M, i);
}

// ── 일 ──
function toggleDone(id, quiet = false) {
  const d = M.docs.find((x) => x.id === id); if (!d) return;
  const was = S.done.includes(id);
  S.done = was ? S.done.filter((x) => x !== id) : [...S.done, id];
  save(); refresh();
  if (quiet) return;
  const left = M.left;
  toast(was ? `${obj(d.name)} 남은 서류로 돌렸어요` : left ? `${obj(d.name)} 챙겼어요. ${left}개 남았어요` : '원서와 함께 낼 서류를 다 챙겼어요', () => toggleDone(id, true));
}
function showTucked(on) {
  const ul = $('[data-list]'); const b = $('[data-act="tuck"]'); if (!ul || !b) return;
  ul.classList.toggle('show', on); b.setAttribute('aria-expanded', String(on));
  b.querySelector('small').textContent = on ? '접기' : '보기';
}
function toggleOpen(li, force) {
  const open = force ?? !li.classList.contains('open');
  $$('.doc.open').forEach((x) => { if (x !== li) { x.classList.remove('open'); x.querySelector('.doc-row').setAttribute('aria-expanded', 'false'); } });
  li.classList.toggle('open', open);
  li.querySelector('.doc-row').setAttribute('aria-expanded', String(open));
  openDoc = open ? li.dataset.doc : '';
}
function ics() {
  const f = M.deadline && D.icsFor(M.deadline.id);
  if (!f) return toast('달력에 넣을 날짜가 없어요');
  const url = URL.createObjectURL(new Blob([f.text], { type: 'text/calendar;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: f.file });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(`${M.deadline.label} 날짜를 달력 파일로 받았어요`);
}
const elsewhere = () => toast('다른 화면은 고르신 겉으로 이어서 지어요');

// ── 손: 누르기, 오른쪽 클릭, 단축키 ──
const main = $('#main');
main.addEventListener('click', (e) => {
  const t = e.target;
  if (t.closest('a[href]')) return;
  if (t.closest('[data-act="tuck"]')) { showTucked(!$('[data-list]').classList.contains('show')); return; }
  const li = t.closest('.doc');
  if (li && t.closest('[data-act="done"]')) { toggleDone(li.dataset.doc); return; }
  if (li && t.closest('.doc-row')) { toggleOpen(li); return; }
  const st = t.closest('[data-stop]');
  const ph0 = t.closest('[data-photo]');
  if (!st && ph0 && isPhone() && skin() !== 'b') {
    const r = ph0.getBoundingClientRect();
    pinned = Math.min(4, Math.max(0, peeked + ((e.clientX - r.left) / r.width < 0.4 ? -1 : 1)));
    showStop(pinned); return;
  }
  if (st) {
    pinned = +st.dataset.stop; showStop(pinned);
    const ph = isPhone() && skin() === 'b' ? $('.left .photo') : null;
    if (ph && ph.getBoundingClientRect().bottom < 140) ph.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    return;
  }
  const a = t.closest('[data-act]');
  if (a?.dataset.act === 'ics') ics();
  if (a?.dataset.act === 'news') elsewhere();
});
// 손을 올리면 미리 보고, 걸음 줄을 떠나면 고른 걸음으로 돌아온다(PC만)
const canHover = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
main.addEventListener('pointerover', (e) => { if (e.pointerType !== 'mouse' || !canHover()) return; const st = e.target.closest('[data-stop]'); if (st) showStop(+st.dataset.stop); });
main.addEventListener('pointerout', (e) => { if (e.pointerType !== 'mouse' || !canHover()) return; const st = e.target.closest('[data-stop]'); if (st && !st.contains(e.relatedTarget) && !e.relatedTarget?.closest?.('[data-stop]')) showStop(pinned); });
main.addEventListener('focusin', (e) => { const st = e.target.closest('[data-stop]'); if (st) showStop(+st.dataset.stop); });
function docMenu(li, x, y) {
  const d = M.docs.find((z) => z.id === li.dataset.doc); if (!d) return;
  const on = S.done.includes(d.id);
  openMenu(x, y, [
    { label: on ? '챙긴 표시 풀기' : '챙겼어요', icon: 'check', key: 'X', run: () => toggleDone(d.id) },
    { label: li.classList.contains('open') ? '자세히 닫기' : '자세히 보기', icon: 'docs', key: 'Enter', run: () => toggleOpen(li) },
    '-',
    ...(d.src?.url ? [{ label: '모집요강 원문 열기', icon: 'ext', run: () => open(d.src.url, '_blank', 'noopener') }] : []),
    { label: '서류 이름 복사', icon: 'copy', run: () => { try { navigator.clipboard.writeText(d.name); } catch {} toast('서류 이름을 복사했어요'); } },
  ]);
}
function stopMenu(el, x, y) {
  const i = +el.dataset.stop;
  openMenu(x, y, [
    { label: '이 걸음 크게 보기', icon: 'road', run: () => { pinned = i; showStop(i); } },
    { label: '지금 단계로 돌아가기', icon: 'undo', key: 'Esc', run: () => { pinned = M.nowI; showStop(M.nowI); } },
    '-',
    { label: `${M.stops[i].label} 화면 열기`, icon: 'fwd', run: elsewhere },
  ]);
}
main.addEventListener('contextmenu', (e) => {
  const li = e.target.closest('.doc'); const st = e.target.closest('[data-stop]');
  if (!li && !st) return;
  e.preventDefault();
  li ? docMenu(li, e.clientX, e.clientY) : stopMenu(st, e.clientX, e.clientY);
});
longPress(main, '.doc, [data-stop]', (el, x, y) => (el.matches('.doc') ? docMenu(el, x, y) : stopMenu(el, x, y)));

document.addEventListener('click', (e) => {
  const n = e.target.closest('[data-nav]');
  if (n) { if (n.dataset.nav !== 'today') elsewhere(); return; }
  const a = e.target.closest('.top [data-act]');
  if (a?.dataset.act === 'cmd') openCmd();
  if (a?.dataset.act === 'me') { const r = a.getBoundingClientRect(); openMenu(r.right - 240, r.bottom + 6, [
    { label: `내 조건: TOPIK ${S.cond.topik}급, ${D.schoolLabel(S.cond.school)}`, icon: 'pen', run: elsewhere },
    { label: '로그인하면 다른 기기에서도 이어서 봐요', icon: 'link', run: elsewhere },
  ]); }
});

const keys = $('#keys');
const toggleKeys = (on) => { keys.classList.toggle('on', on); $('#scrim').classList.toggle('on', on); };
$('#scrim').addEventListener('click', () => toggleKeys(false));
function moveDoc(step) {
  const rows = $$('.doc-row').filter((r) => r.getClientRects().length);
  if (!rows.length) return;
  const i = rows.indexOf(document.activeElement);
  const next = rows[i < 0 ? 0 : Math.min(rows.length - 1, Math.max(0, i + step))];
  next.focus(); next.scrollIntoView({ block: 'nearest' });
  $$('.doc').forEach((li) => li.classList.toggle('cur', li.contains(next)));
}
document.addEventListener('keydown', (e) => {
  if (typing(e) || $('#cmd').classList.contains('on') || $('#menu').classList.contains('on')) return;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 'k') { e.preventDefault(); openCmd(); return; }
  if ((e.ctrlKey || e.metaKey) && k === 'z') { if (runUndo()) e.preventDefault(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === '?') { toggleKeys(!keys.classList.contains('on')); return; }
  if (e.key === 'Escape') {
    if (keys.classList.contains('on')) return toggleKeys(false);
    const o = $('.doc.open'); if (o) return toggleOpen(o, false);
    pinned = M.nowI; showStop(M.nowI); return;
  }
  if (k === 'j' || k === 'arrowdown' && document.activeElement?.closest('.docs')) { e.preventDefault(); moveDoc(1); return; }
  if (k === 'k' || k === 'arrowup' && document.activeElement?.closest('.docs')) { e.preventDefault(); moveDoc(-1); return; }
  const li = document.activeElement?.closest?.('.doc');
  if (k === 'x' && li) { e.preventDefault(); toggleDone(li.dataset.doc); return; }
  if (e.key === 'Enter' && li && document.activeElement.classList.contains('doc-row')) { e.preventDefault(); toggleOpen(li); return; }
  if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !li) {
    e.preventDefault();
    pinned = Math.min(4, Math.max(0, peeked + (e.key === 'ArrowRight' ? 1 : -1)));
    showStop(pinned);
  }
});

setCommands(() => [
  ...M.docs.map((d) => ({ group: '원서와 함께 낼 서류', label: d.name, hint: S.done.includes(d.id) ? '챙겼어요' : '남았어요', icon: 'docs', run: () => { const li = $(`.doc[data-doc="${CSS.escape(d.id)}"]`); if (li) { if (li.classList.contains('tuck')) showTucked(true); toggleOpen(li, true); li.querySelector('.doc-row').focus(); li.scrollIntoView({ block: 'center', behavior: 'smooth' }); } } })),
  ...M.stops.map((s, i) => ({ group: '한국 유학 다섯 걸음', label: s.label, hint: s.dt, icon: 'road', run: () => { pinned = i; showStop(i); } })),
  ...(M.deadline ? [{ group: '할 일', label: '마감을 달력에 넣기', hint: `${M.deadline.date}`, icon: 'cal', run: ics }] : []),
  ...(M.src ? [{ group: '할 일', label: '모집요강 원문 열기', hint: M.r.prog.uni, icon: 'ext', run: () => open(M.src.url, '_blank', 'noopener') }] : []),
  ...NAV.slice(1).map(([v, l, i]) => ({ group: '다른 화면', label: l, icon: i, run: elsewhere })),
]);

addEventListener('hashchange', draw);
draw();
