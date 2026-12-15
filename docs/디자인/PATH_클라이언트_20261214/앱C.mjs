// PATH 앱 C 겉(2026-12-14 밤). 유호님이 「내 길」 세 겉 가운데 C 사진 전면을 고르셔서(「C가 제일 좋아보이네. 전보다 훨씬 낫다」)
// 나머지 여섯 화면(대학, 서류, 연습, 정착, 일자리, 물어보기)을 같은 겉으로 이어 지었다.
// 사진 무대는 화면을 바꿔도 제자리에 있고 사진만 겹쳐 바뀐다. 할 일은 오른쪽에 떠 있는 흰 판 하나에 모은다(휴대폰은 판이 사진 위로 올라온다).
// 사진 아래쪽 띠는 넓은 화면에서만 보이는 지름길이고, 판 안에 같은 일이 다 있다.
// 자료는 자료.mjs(지금 앱의 자료 모듈을 그대로 읽는다)에서만 꺼낸다. 지어낸 숫자, 공고, 날짜는 없다.
import * as D from './자료.mjs';
import { ico, esc, $, $$, typing, toast, runUndo, openMenu, closeMenu, longPress, setCommands, setCmdAsk, openCmd, openSheet, closeSheet, isPhone } from './손.mjs';

// ── 상태: 이 탭에만 둔다. ?new, ?shot은 처음 들어온 사람의 화면 ──
const KEY = 'path-c-v1';
const fresh = /[?&](new|shot)\b/.test(location.search);
const S = { goal: 'study', cond: { topik: 3, school: 'high', gpa: null, money: null }, prog: D.defaultProgram(), done: D.seedDone(), picks: [], arrive: '', jobSaved: [] };
const KEEP = ['done', 'picks', 'arrive', 'jobSaved', 'prog', 'cond'];
if (!fresh) try { const x = JSON.parse(localStorage.getItem(KEY) || 'null'); if (x) for (const k of KEEP) if (x[k] != null) S[k] = x[k]; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(KEEP.map((k) => [k, S[k]])))); } catch {} };
// 화면 안에서만 쓰는 고름(탭, 거르기, 나란히 보기, 긴급 번호)
const U = { jobTab: 'all', jobQ: '', compare: false, sos: false, cond: false };

// ── 받침에 따른 조사 ──
const lastKo = (w) => [...String(w)].reverse().find((c) => c >= '가' && c <= '힣');
const bat = (w) => { const h = lastKo(w); return h ? (h.charCodeAt(0) - 0xac00) % 28 : 0; };
const obj = (w) => `${w}${bat(w) ? '을' : '를'}`;
const subj = (w) => `${w}${bat(w) ? '이' : '가'}`;
const ro = (w) => { const b = bat(w); return `${w}${b && b !== 8 ? '으로' : '로'}`; };
const ieyo = (w) => `${w}${bat(w) ? '이에요' : '예요'}`;
const eun = (w) => `${w}${bat(w) ? '은' : '는'}`;
const andKo = (arr) => arr.length < 2 ? (arr[0] || '') : `${arr.slice(0, -1).map((w, i, a) => (i === a.length - 1 ? `${w}${bat(w) ? '과' : '와'}` : `${w},`)).join(' ')} ${arr[arr.length - 1]}`;
const lines = (t) => esc(t).replace(/([.?!]) (?=\S)/g, '$1<br>');

// ── 화면 ──
const NAV = [['today', '내 길', 'road'], ['programs', '대학', 'univ'], ['docs', '서류', 'docs'], ['practice', '연습', 'practice'], ['settle', '정착', 'settle'], ['jobs', '일자리', 'jobs'], ['ask', '물어보기', 'ask']];
const TITLE = { today: '내 길', programs: '대학과 과정', docs: '서류', practice: '면접과 일터 연습', settle: '도착과 정착', jobs: '일자리', ask: '물어보기' };
function route() {
  const [, v = 'today', id = ''] = (location.hash || '#/today').split('/');
  return { v: TITLE[v] ? v : 'today', id: decodeURIComponent(id || '') };
}
function go(v, id = '') {
  const h = `#/${v}${id ? `/${encodeURIComponent(id)}` : ''}`;
  if (location.hash !== h) location.hash = h; else draw();
}

// ── 사진: 같은 학생이 나오는 한 연작(12-14 새로 구움). 모두 뒷모습이나 손이고 얼굴은 나오지 않는다 ──
// 학생은 모든 사진에서 왼쪽 절반에 있다(오른쪽은 떠 있는 판 자리)
const PH = {
  campus: { alt: '봄 아침, 대학 건물로 걸어가는 학생의 뒷모습', pos: '15% 55%' },
  docs: { alt: '겨울 저녁 창가 책상에서 성적증명서를 투명 파일에 넣는 학생의 손과 여권, 원서', pos: '20% 50%' },
  interview: { alt: '빈 면접 탁자를 마주 보고 앉아 기다리는 학생의 뒷모습', pos: '20% 50%' },
  airport: { alt: '아침 빛이 드는 공항 도착장을 걸어 나오는 학생의 뒷모습', pos: '15% 55%' },
  cafe: { alt: '문 열기 전 아침 카페에서 앞치마를 매는 뒷모습', pos: '15% 50%' },
  ask: { alt: '겨울 저녁 기숙사 책상에서 휴대폰으로 무언가를 찾아보는 학생의 뒷모습', pos: '22% 60%' },
  // 일자리 화면은 쿠팡과 몰로코의 정식 채용 공고라서 카페 아르바이트(내 길 다섯째 걸음) 대신 첫 출근 로비를 쓴다(맹검 C014 두 판)
  jobs: { alt: '첫 출근 날 아침, 사원증을 달고 회사 로비로 걸어 들어가는 뒷모습', pos: '15% 55%' },
  // 서류 화면은 내 길과 같은 책상을 가까이 당겨 보고(같은 장면이 이어진다), 비자 묶음은 비자 신청 센터 대기석
  docsClose: { src: 'docs', alt: '투명 파일에 넣는 성적증명서와 여권을 가까이 본 책상', pos: '20% 50%', zoom: true },
  visa: { alt: '비자 신청 센터 대기석에서 여권을 올린 서류 파일을 무릎에 두고 차례를 기다리는 학생의 뒷모습', pos: '15% 60%' },
  // 대학 사진은 그 대학의 실제 캠퍼스다. 위키미디어 공용의 자유 이용 사진을 바탕으로 나노바나나 3(제미나이 웹, 카본)에서
  // 같은 학생이 걸어가는 봄 아침으로 다시 뽑았다(12-15 유호님 「이런 학교 사진들은 실제 학교 사진을 쓰는게 더 좋지않을까」, 출처는 README)
  'uni-wku': { file: '그림/대학/wku.webp', alt: '봄 아침, 원광대학교 캠퍼스로 걸어가는 학생의 뒷모습', pos: '18% 55%' },
  'uni-jbnu': { file: '그림/대학/jbnu.webp', alt: '봄 아침, 전북대학교 한옥 정문으로 걸어가는 학생의 뒷모습', pos: '18% 55%' },
  'uni-jj': { file: '그림/대학/jj.webp', alt: '봄 아침, 전주대학교 본관으로 걸어가는 학생의 뒷모습', pos: '18% 55%' },
};
// 과정 id의 앞 낱말(wku, jbnu, jj)이 대학이다. 사진이 없는 대학이면 연작의 캠퍼스 사진
const uniPh = (id) => { const k = `uni-${String(id || '').split('-')[0]}`; return PH[k] ? k : 'campus'; };
// 내 길 첫 걸음(대학 고르기)은 내가 고른 과정의 대학 사진이다
const STEP_PH = ['campus', 'docs', 'interview', 'airport', 'cafe'];
const stepPh = (i) => (i === 0 ? uniPh(S.prog) : STEP_PH[i]);
const DOC_PH = { apply: 'docsClose', admitted: 'docsClose', visa: 'visa' };
function stageInit() {
  $('#stage').insertAdjacentHTML('afterbegin', Object.entries(PH).map(([k, v]) => `<img src="${v.file || `그림/내길/${v.src || k}.webp`}" alt="${esc(v.alt)}" data-ph="${k}"${v.zoom ? ' class="zoom"' : ''} style="object-position:${v.pos}" decoding="async">`).join(''));
}
function showPhoto(k) {
  let im = $(`#stage img[data-ph="${CSS.escape(k)}"]`);
  if (!im && k.startsWith('scene-')) {
    const sc = D.practice().find((x) => `scene-${x.id}` === k);
    if (!sc) return;
    $('#stage').insertAdjacentHTML('afterbegin', `<img src="${esc(sc.img)}" alt="${esc(`${sc.k}에서 기다리는 연습 상대`)}" data-ph="${k}" class="scene" decoding="async">`);
    im = $(`#stage img[data-ph="${CSS.escape(k)}"]`);
  }
  $$('#stage img').forEach((x) => x.classList.toggle('on', x === im));
  $('#stage').dataset.ph = k;
}

// ── 공통 부품 ──
const mark = (s) => `<i class="${s === 'done' ? 'done' : s === 'now' ? '' : 'later'}"></i>`;
const kbdX = '<kbd>X</kbd>';
function head(over, title, thin = '', n = null) {
  return `<div class="over">${over}</div>${title ? `<h1 class="title">${esc(title)}${n != null ? `<span class="n num">${n}</span>` : ''}${thin ? `<span class="thin">${esc(thin)}</span>` : ''}</h1>` : ''}`;
}
const src = (s, text = '') => (s?.url ? `<div class="src">${ico('ext')}<span><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a>${s.checked ? `<br>${esc(s.checked)}에 확인했어요.` : ''}${text}</span></div>` : '');
const dday = (n) => (n == null ? '' : n < 0 ? '지남' : n === 0 ? '오늘' : `D-${n}`);
function item(id, kind, { ck = '', nm, sub = '', rt = '', more = '', cls = '', open = false }) {
  return `<li class="item ${kind}${cls ? ` ${cls}` : ''}${open ? ' open' : ''}" data-row="${esc(id)}" data-kind="${kind}">
    <div class="item-h${ck ? '' : ' noc'}" tabindex="0" role="button" aria-expanded="${open}">${ck}<span class="tx"><span class="nm">${nm}</span>${sub ? `<span class="sub">${sub}</span>` : ''}</span>${rt ? `<span class="rt">${rt}</span>` : ''}</div>
    <div class="item-more"><div><div class="in">${more}</div></div></div>
  </li>`;
}
const ckBtn = (on, label, act = 'done', icon = 'check') => `<button type="button" class="ck" data-act="${act}" aria-pressed="${on}" aria-label="${esc(label)}">${ico(icon)}</button>`;
function stripChapters(list, cur) {
  return `<div class="chap" role="list">${list.map((c, i) => `<div class="stop ${c.state || ''}${i === cur ? ' peek' : ''}" role="listitem" tabindex="0" data-stop="${i}" style="--p:${c.p || '0%'}"><span class="no num">${esc(c.no)}</span><span class="nm">${esc(c.nm)}</span></div>`).join('')}</div>`;
}
function stripStats(list) {
  return `<div class="stats">${list.map((s) => `<div><b class="num">${s.v}</b><span>${esc(s.l)}</span></div>`).join('')}</div>`;
}
const bigMan = (s) => { const m = String(s).match(/^([\d,]+만(?:\s*[\d,]+)?)\s*원$/); return m ? `${esc(m[1])}<em>원</em>` : esc(s); };

// ================= 내 길 =================
const GO_LABEL = { programs: '대학과 과정 보기', docs: '서류 챙기러 가기', practice: '면접 연습하러 가기', settle: '도착 준비 보기', jobs: '일자리 보기' };
const addDays = (n) => D.mdDay(new Date(Date.parse(D.todayIso() + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10));
function applyDocs() {
  const g = D.docGroups(S);
  return g ? (g.groups.find((x) => x.key === 'apply')?.items || []).filter((d) => !d.optional) : [];
}
function todayModel() {
  const r = D.road(S);
  const todos = D.todos(S);
  const docs = applyDocs();
  const doneN = docs.filter((d) => S.done.includes(d.id)).length;
  const after = todos.filter((t) => t.after);
  const iv = after.find((t) => t.title === '입학 면접'), rs = after.find((t) => t.title === '합격 발표'), pay = after.find((t) => t.title === '등록금 내기');
  const arrive = D.settle(S)?.[0]?.items || [];
  const month = (r.prog?.term || '').match(/(\d+)월/)?.[1];
  const nowI = Math.max(0, r.steps.findIndex((s) => s.state === 'now'));
  const pct = Math.max(6, Math.round((doneN / Math.max(docs.length, 1)) * 100));
  // 서류 걸음의 날짜: 「12월 28일부터 12월 31일까지 내요.」는 「12월 28일부터 31일까지」로, 마감 하나면 그대로 「12월 17일까지」
  const dtDocs = nowI === 1 && r.now.due ? r.now.due.replace(/ 내요\.$/, '').replace(/^(\d+)월(\s\d+일부터\s)\1월\s/, '$1월$2') : '';
  const stops = [
    { dt: '골랐어요', text: `${obj(`${r.prog.uni} ${r.prog.name}`)} 골랐어요. ${ieyo(r.prog.term)}.` },
    { dt: dtDocs, text: dtDocs ? `원서 접수는 ${dtDocs}예요. 그 전에 서류를 다 챙겨 두면 첫날 바로 낼 수 있어요.` : '원서와 함께 낼 서류를 챙기는 걸음이에요.' },
    { dt: iv ? iv.date : '', text: [iv && `${iv.date}에 면접을 봐요.`, rs && pay ? `${rs.date}에 합격을 알려 주고, ${pay.date}까지 등록금을 내요.` : ''].filter(Boolean).join(' ') },
    { dt: month ? `${month}월 수업 전` : '수업 전', text: arrive.length ? `도착하고 사흘 안에 할 일이 ${arrive.length}가지예요. 유심과 교통카드, 숙소 확인서와 긴급번호부터 챙겨요.` : '' },
    { dt: '입학 뒤', text: '아르바이트를 시작하기 전에 시간제 취업 허가를 받아야 해요.' },
  ].map((x, i) => ({ ...x, label: r.steps[i].label, short: r.steps[i].short, go: r.steps[i].go, state: r.steps[i].state, p: i === nowI ? `${pct}%` : '' }));
  return {
    r, docs, doneN, left: docs.length - doneN, pct, nowI, stops,
    deadline: r.next ? { days: r.next.days, label: r.next.label, date: addDays(r.next.days), id: r.next.id } : null,
    after: [iv, rs, pay].filter(Boolean),
    news: D.sideCards(S).news.slice(0, 3),
    src: docs[0]?.src || null,
  };
}
function todayCap(m, i) {
  const s = m.stops[i];
  return `<div class="k">${mark(s.state)}<span>${i === m.nowI ? '지금 단계' : s.state === 'done' ? '지난 단계' : '다음 단계'}</span><b class="of only-ph num">${i + 1}/${m.stops.length}</b></div>
    <h2>${esc(s.label)}</h2><p>${lines(s.text)}</p>
    <button type="button" class="cap-go only-pc" data-go="${s.go}">${esc(GO_LABEL[s.go])}${ico('fwd')}</button>`;
}
// 큰 숫자와 「남았어요」는 한 기준선에 두고 날짜는 그 아래 한 줄로(맹검 C018: 숫자는 아래, 서술어는 위로 떠서 한 문장이 조각난다)
function countBlock(n, unit, what, sub = '') {
  return `<div class="count"><div class="cn"><span class="n num" data-count>${n}<em>${esc(unit)}</em></span><b class="what" data-count-what>${esc(what)}</b></div>${sub ? `<p class="cs">${esc(sub)}</p>` : ''}</div>`;
}
// 원본과 사본은 줄 오른쪽 작은 글로 두고, 줄 아래 설명은 구하는 곳처럼 그 서류에만 있는 말일 때만 둔다(맹검: 회색 줄이 반복되는 업무 양식)
function docRow(d, { tuck = false, kicker = '' } = {}) {
  const on = S.done.includes(d.id);
  const first = d.optional && d.onlyCond ? d.onlyCond : D.firstSent(d.line);
  const sub = d.tag ? '' : esc(first);
  const seen = [d.tag ? `${ro(d.tag)} 내요.` : first, d.tag ? `${d.tag}이에요.` : ''].filter(Boolean);
  const rest = [d.line, d.note].filter(Boolean).flatMap((x) => x.split(/(?<=[.?!])\s+/)).filter((x) => {
    if (!x || seen.some((y) => y === x || y.slice(0, 10) === x.slice(0, 10))) return false;
    seen.push(x); return true;
  });
  const dl = [];
  // 줄 오른쪽의 원본, 사본은 펼치면 문장으로 한 번 더 말한다
  if (d.tag) dl.push(['제출', `${ro(d.tag)} 내요.`]);
  if (d.where && !rest.some((x) => x.includes(d.where))) dl.push(['구하는 곳', d.where]);
  if (d.due) dl.push(['날짜 조건', d.due]);
  if (d.when) dl.push(['언제', d.when]);
  if (rest.length) dl.push(['알아 둘 것', rest.join(' ')]);
  if (d.ask) dl.push([d.groupLabel === '비자' ? '한국비자신청센터에 물어볼 것' : '대학에 물어볼 것', d.ask]);
  const more = `<dl class="dl">${dl.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>${src(d.src)}
    <div class="acts"><button type="button" class="btn sm ${on ? 'line' : 'main'}" data-act="done">${on ? '챙긴 표시 풀기' : '챙겼어요'}${kbdX}</button></div>`;
  return item(d.id, 'doc', { ck: ckBtn(on, `${d.name} 챙김 표시`), nm: `${kicker}${esc(d.name)}`, sub, rt: d.tag ? `<span class="tag">${esc(d.tag)}</span>` : '', more, cls: `${on ? 'done' : ''}${tuck ? ' tuck' : ''}` });
}
// 챙긴 서류는 「챙긴 서류 N개」 한 줄 아래로 접는다(남은 것이 먼저 보인다). 묶음이 여럿인 서류 화면도 같은 꼴
function docList(list, attr = '') {
  const rest = list.filter((d) => !S.done.includes(d.id)), got = list.filter((d) => S.done.includes(d.id));
  const sum = got.length ? `<li class="done-sum"><button type="button" data-act="tuck" aria-expanded="false">${ico('chev')}<span data-tuckn>챙긴 서류 ${got.length}개</span><small>보기</small></button></li>` : '';
  return `<ul class="items"${attr}>${rest.map((d) => docRow(d)).join('')}${sum}${got.map((d) => docRow(d, { tuck: true })).join('')}</ul>`;
}
function retuck() {
  $$('.doc.tuck:not(.done)').forEach((li) => li.classList.remove('tuck'));
  $$('#pane .items').forEach((ul) => {
    const sum = ul.querySelector('.done-sum'); if (!sum) return;
    const n = ul.querySelectorAll('.doc.tuck').length;
    sum.hidden = !n; const s = sum.querySelector('[data-tuckn]'); if (s) s.textContent = `챙긴 서류 ${n}개`;
  });
}
function docsSecToday(m) {
  return `<section class="sec" aria-label="원서와 함께 낼 서류">
    <div class="sec-h has-bar"><h3>원서와 함께 낼 서류</h3><small data-left>${m.left ? `${m.docs.length}개 가운데 ${m.left}개 남았어요` : '다 챙겼어요'}</small></div>
    <div class="bar-p" aria-hidden="true"><i data-bar style="width:${(m.doneN / Math.max(m.docs.length, 1)) * 100}%"></i></div>
    ${docList(m.docs, ' data-list')}
  </section>`;
}
function afterSec(m) {
  if (!m.after.length) return '';
  return `<section class="sec s-after" aria-label="원서를 낸 뒤"><div class="sec-h"><h3>원서를 낸 뒤</h3><small>${esc(m.r.prog.uni)} 모집요강의 날짜</small></div>
    <div class="after">${m.after.map((t) => `<div><div class="d num">${esc(t.date)}</div><div class="l">${esc(t.title)}</div><div class="s">${t.days}일 남았어요</div></div>`).join('')}</div></section>`;
}
function newsItem(id) {
  const p = D.posts('all').find((x) => x.id === id);
  if (!p) return '';
  const more = `${p.points.length ? `<ol class="pts">${p.points.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
    ${p.note ? `<p class="note">${esc(p.note)}</p>` : ''}
    ${p.dates.length ? `<dl class="dl">${p.dates.map((x) => `<div><dt>${esc(x.label)}</dt><dd class="num">${esc(x.date)}${x.days != null && x.days >= 0 ? ` <b>${dday(x.days)}</b>` : x.days != null ? ' <span class="past">지남</span>' : ''}</dd></div>`).join('')}</dl>` : ''}
    ${src({ url: p.src.url, label: p.src.label, checked: p.checked })}`;
  return item(p.id, 'news', { nm: `${p.fresh ? '<span class="new">새 글</span>' : ''}${esc(p.title)}`, sub: `${esc(p.ch)}, ${esc(p.checked)} 확인`, more });
}
function newsSec(m) {
  return `<section class="sec s-news" aria-label="새 소식"><div class="sec-h"><h3>새 소식</h3><small>공식 공지에서 읽었어요</small></div>
    <ul class="items">${m.news.map((p) => newsItem(p.id)).join('')}</ul></section>`;
}
const calBtn = (dl, cls = 'line') => (dl ? `<button type="button" class="btn ${cls}" data-act="ics" data-id="${esc(dl.id)}">${ico('cal')}마감을 달력에 넣기</button>` : '');
const srcBtn = (s, cls = 'line', label = '모집요강 원문') => (s?.url ? `<a class="btn ${cls}" href="${esc(s.url)}" target="_blank" rel="noopener">${ico('ext')}${esc(label)}</a>` : '');

const T = { m: null, pinned: 0, peeked: 0 };
const today = {
  ph: () => stepPh(T.peeked),
  render() {
    const m = (T.m = todayModel());
    T.pinned = T.peeked = m.nowI;
    return {
      ph: stepPh(m.nowI),
      cap: todayCap(m, m.nowI),
      segs: `<div class="segs" aria-hidden="true">${m.stops.map((s, i) => `<i class="${s.state}${i === m.nowI ? ' peek' : ''}" data-seg="${i}" style="--p:${s.p || '0%'}"></i>`).join('')}</div>`,
      strip: `<div class="chap" role="list" aria-label="한국 유학 다섯 걸음">${m.stops.map((s, i) => `<div class="stop ${s.state}${i === m.nowI ? ' peek' : ''}" role="listitem" tabindex="0" data-stop="${i}" style="--p:${s.p || '0%'}"><span class="no num">0${i + 1}</span><span class="nm">${esc(s.label)}</span></div>`).join('')}</div>`,
      pane: `${head(`<span>내가 고른 과정</span><b>${esc(m.r.prog.term)}</b>`, m.r.prog.uni, m.r.prog.name)}
        ${m.deadline ? countBlock(m.deadline.days, '일', `${m.deadline.label}까지`, `${m.deadline.date}까지 내요.`) : ''}
        ${docsSecToday(m)}${afterSec(m)}${newsSec(m)}`,
      dock: `${calBtn(m.deadline, 'main')}${srcBtn(m.src)}`,
    };
  },
  peek(i) {
    const m = T.m; if (!m || i == null) return;
    T.peeked = i;
    showPhoto(stepPh(i));
    $$('[data-stop]').forEach((el) => el.classList.toggle('peek', +el.dataset.stop === i));
    $$('[data-seg]').forEach((el) => el.classList.toggle('peek', +el.dataset.seg === i));
    $('#cap').innerHTML = todayCap(m, i);
  },
  count: () => 5,
  refresh() {
    const m = (T.m = todayModel());
    const left = $('[data-left]'); if (left) left.textContent = m.left ? `${m.docs.length}개 가운데 ${m.left}개 남았어요` : '다 챙겼어요';
    const bar = $('[data-bar]'); if (bar) bar.style.width = `${(m.doneN / Math.max(m.docs.length, 1)) * 100}%`;
    retuck();
    $$('[data-stop], [data-seg]').forEach((el) => el.style.setProperty('--p', m.stops[+(el.dataset.stop ?? el.dataset.seg)].p || '0%'));
    this.peek(T.peeked);
  },
};

// ================= 대학과 과정 =================
// sel: 사진 글이 말하는 과정, open: 판에서 펼친 줄(처음에는 모두 접어 목록이 먼저 보인다. 맹검: 판에 모집 요강을 줄여 붙인 듯 빽빽하다)
const P = { sel: '', peek: '', open: '' };
const fitText = (p) => (p.fit.full ? '조건 맞음' : p.fit.ok ? '급수와 학력 맞음' : p.fit.unknown ? '조건을 넣으면 맞춰 봐요' : `${p.fit.missLabel} 모자람`);
// 급수를 묻지 않는 과정에 「한국어 급수와 학력이 맞아요」라고 하면 사진 아래 「한국어 급수 필요 없음」과 엇갈린다(맹검 11차)
const fitLine = (p) => (p.fit.full ? '내 조건이 모두 맞아요.' : p.fit.ok ? (p.needKorean.startsWith('TOPIK') ? '한국어 급수와 학력이 맞아요.' : '한국어 급수는 묻지 않고, 학력이 맞아요.') : p.fit.unknown ? '조건을 넣으면 바로 맞춰 봐요.' : `${subj(p.fit.missLabel)} 모자라요.`);
// 묶음 탭(전체, 지금 맞는 과정, 어학, 학부)은 뺐다. 과정이 다섯이라 거를 일이 없고, 맞는지는 위 한 문장과 줄의 표시가 말한다
// (맹검 C017 7차: 판 하나에 출처, 급수 바꾸기, 시험 설명, 거르기 넷, 과정, 등록금, 마감, 비교 단추가 한꺼번에 들어가 고르는 차례가 안 보인다)
function progAll() {
  const all = D.programs(S);
  return { all, shown: all };
}
function progCap(p) {
  const mine = p.id === S.prog;
  return `<div class="k"><span>${mine ? '내가 고른 과정' : `${esc(p.kind)} 과정`}, ${esc(p.city)}</span></div>
    <h2>${esc(p.uni)}<span class="thin">${esc(p.name)}</span></h2><p>${esc(fitLine(p))}<br>${esc(ieyo(p.term))}.</p>`;
}
function progStats(p) {
  return stripStats([
    p.next ? { v: `${p.next.days}<em>일</em>`, l: `${p.next.label}까지` } : { v: '끝', l: '이번 접수' },
    { v: bigMan(p.feeShort), l: '한 학기 등록금' },
    // 급수가 필요 없으면 앞 두 칸과 같은 큰 글로 「필요 없음」(맹검 9차: 셋째 칸만 문장이라 크기와 굵기가 다르다. 10차: 「없음」만으로는 빠진 값처럼 보인다)
    { v: p.needKorean.startsWith('TOPIK') ? `${p.needKorean.match(/\d+/)[0]}<em>급 이상</em>` : '<i class="kv">필요 없음</i>', l: '한국어 급수' },
  ]);
}
function progMore(p) {
  const mine = p.id === S.prog;
  const mineSch = p.scholar.some((s) => s.mine);
  return `<div class="blk"><h4>내 조건과 맞춰 보기<small>${p.fit.unknown ? '조건을 넣으면 바로 맞춰 봐요' : `${p.fit.okCount} / ${p.fit.items.length} 맞음`}</small></h4>
      <dl class="fit">${p.fit.items.map((f) => `<div class="${f.state}"><dt>${esc(f.label)}</dt><dd><b>${esc(f.me)}</b><span>${esc(f.need)}</span></dd></div>`).join('')}</dl>
      ${p.requiresNote ? `<p class="note">${esc(p.requiresNote)}</p>` : ''}</div>
    <div class="blk"><h4>한 해 비용<small>대학이 안내한 것만 더했어요</small></h4>
      <dl class="kv">${p.costs.map((x) => `<div><dt>${esc(x.label)}</dt><dd class="num">${esc(x.v)}</dd></div>`).join('')}${p.costTotal ? `<div class="sum"><dt>첫해 합계</dt><dd class="num">${esc(p.costTotal)}</dd></div>` : ''}</dl>
      ${p.costNote ? `<p class="note">${esc(p.costNote)}</p>` : ''}</div>
    <div class="blk"><h4>접수 일정<small>${esc(p.term)}</small></h4>
      <dl class="kv">${p.rounds.map((r) => `<div class="${r.days != null && r.days < 0 ? 'past' : ''}"><dt>${esc(r.name)}</dt><dd class="num">${esc(r.range)}<b>${r.days == null ? '' : r.days < 0 ? '끝남' : dday(r.days)}</b></dd></div>`).join('')}</dl>
      ${p.applyNote ? `<p class="note">${esc(p.applyNote)}</p>` : ''}</div>
    ${p.scholar.length ? `<div class="blk"><h4>신입생 장학금<small>${S.cond.topik == null ? '급수를 넣으면 내 몫을 짚어 드려요' : mineSch ? '내 급수로 받는 줄을 굵게 보여요' : '내 급수로는 아직 해당 없음'}</small></h4>
      <dl class="kv">${p.scholar.map((s) => `<div class="${s.mine ? 'mine' : ''}"><dt>${esc(s.k)}</dt><dd>${esc(wonIn(s.v))}</dd></div>`).join('')}</dl>${p.scholarNote ? `<p class="note">${esc(p.scholarNote)}</p>` : ''}</div>` : ''}
    ${p.accr ? `<div class="blk"><h4>교육국제화역량 인증</h4><dl class="kv"><div><dt>${esc(p.accr.k)}</dt><dd>${esc(p.accr.v)}</dd></div></dl></div>` : ''}
    ${src(p.src)}
    <div class="acts">${mine ? `<span class="btn sm line is">${ico('check')}내가 고른 과정</span>` : '<button type="button" class="btn sm main" data-act="choose">이 과정으로 준비하기</button>'}
      ${p.next ? `<button type="button" class="btn sm line" data-act="ics" data-id="${esc(p.next.id)}">${ico('cal')}${esc(p.next.short)} 달력에 넣기</button>` : ''}
      <button type="button" class="btn sm line" data-act="pick">${S.picks.includes(p.id) ? '비교에서 빼기' : '비교에 넣기'}</button></div>`;
}
// 대학 줄은 세 칸(대학과 과정 이름, 한 학기 등록금, 원서 마감)이고 칸 이름은 맨 위에 한 번만 쓴다
// (맹검 C129 · C016 7차: 줄마다 「급수와 학력 맞음」이 되풀이되어 달라지는 등록금과 과정명을 훑기 어렵고, 오른쪽 끝의 D-숫자와 「+ 비교」 단추가 가격 비교 사이트 같다).
// 조건은 맞지 않을 때만 줄에 적는다(급수를 아직 안 넣었으면 필요한 급수를 적는다). 비교에 넣기는 펼친 자세히, X 키, 오른쪽 클릭으로 하고 넣은 줄에만 작은 표시를 둔다.
// 줄 오른쪽 끝의 펼침 표시가 누르면 자세히가 열린다는 단서다(맹검 8차 K56: 인쇄된 표처럼 보여 누를 곳인지 모른다)
const rowNote = (p) => {
  if (S.cond.topik == null) return { t: p.needKorean, cls: 'need' };  // 클래스 이름 miss는 다른 화면의 빈 결과 글과 겹쳐 lack을 쓴다
  const it = p.fit.items.find((x) => x.state === 'miss');
  return it ? { t: it.label === '한국어' ? `${p.needKorean} 필요` : `${it.label} 모자람`, cls: 'lack' } : null;
};
function dueCell(p) {
  const n = p.next;
  if (!n) return '<span class="du end">접수 끝</span>';
  // 접수 전이면 아래 줄을 「28일부터 접수」 꼴로 써서 위의 마감 날짜와 다르게 읽힌다(맹검 8차: 날짜 둘이 연달아 놓여 다시 읽게 된다)
  const from = n.opens ? `${n.opens.slice(0, 7) === String(n.date).slice(0, 7) ? `${+n.opens.slice(8, 10)}일` : n.opensMd}부터 접수` : '';
  return `<span class="du${!n.opens && n.days <= 14 ? ' soon' : ''}"><b class="num">${esc(D.mdDay(n.date))}</b><small>${n.opens ? esc(from) : n.days === 0 ? '오늘까지' : `${n.days}일 남음`}</small></span>`;
}
function progRow(p, open) {
  const picked = S.picks.includes(p.id), mine = p.id === S.prog, m = rowNote(p);
  return item(p.id, 'prog', {
    nm: esc(p.uni),
    sub: `${esc(p.name)}${m ? `<b class="rn ${m.cls}">${esc(m.t)}</b>` : ''}${picked ? '<span class="pkd">비교에 넣음</span>' : ''}`,
    rt: `<span class="fee num">${esc(p.feeShort)}</span>${dueCell(p)}<span class="chev" aria-hidden="true">${ico('chev')}</span>`,
    more: progMore(p), cls: `${picked ? 'picked' : ''}${mine ? ' mine' : ''}${m?.cls === 'lack' ? ' lack' : ''}`, open,
  });
}
// 내가 고른 과정은 「내가 고른 과정」 아래 맨 위에 따로 두고 나머지는 「다른 과정」으로 묶는다
// (맹검 C018 · K56 세 판: 사진은 원광대를 말하는데 목록은 다른 대학으로 시작하고, 고른 과정이 작은 글로만 구별된다)
function progList(shown) {
  if (!shown.length) return '<li class="empty">보여 드릴 과정이 없어요.</li>';
  const mine = shown.find((p) => p.id === S.prog), rest = shown.filter((p) => p.id !== S.prog);
  const rows = (ps) => ps.map((p) => progRow(p, p.id === P.open)).join('');
  const cols = '<span class="ch">한 학기 등록금</span><span class="ch">원서 마감</span><i aria-hidden="true"></i>';
  if (!mine) return `<li class="sub-h prog-h first"><span>과정</span>${cols}</li>${rows(rest)}`;
  return `<li class="sub-h prog-h first"><span>내가 고른 과정</span>${cols}</li>${rows([mine])}${rest.length ? `<li class="sub-h prog-h"><span>다른 과정 <span class="num">${rest.length}</span></span></li>${rows(rest)}` : ''}`;
}
const manKo = (n) => { const m = Math.floor(n / 10000), r = n % 10000; return m ? `${m.toLocaleString('ko-KR')}만${r ? ` ${r.toLocaleString('ko-KR')}원` : ' 원'}` : `${r.toLocaleString('ko-KR')}원`; };
// 글 안의 「1,624,000원」도 「162만 4,000원」 꼴로 맞춘다(한 화면 안 금액 꼴은 하나)
const wonIn = (s) => String(s || '').replace(/\d{1,3}(?:,\d{3})+원/g, (x) => manKo(+x.replace(/[^\d]/g, '')));
const won = (s) => { const t = String(s || '').replace(/,/g, ''); const m = t.match(/(\d+)\s*만(?:\s*(\d+))?/); if (m) return +m[1] * 10000 + (+m[2] || 0); const w = t.match(/(\d+)\s*원/); return w ? +w[1] : 0; };
// 첫해 합계를 맨 위 큰 숫자로 두고 나머지는 작은 줄로(맹검: 모든 줄이 같은 무게라 가장 중요한 차이가 묻힌다). 금액은 「567만 원」 꼴
const COMPARE_GROUPS = [
  ['비용', [['첫해 합계', (p) => p.costTotal], ['한 학기 등록금', (p) => p.fee], ['내 급수 장학금', (p) => wonIn(p.scholar.find((s) => s.mine)?.v) || (p.scholar.length ? '내 급수는 해당 없음' : '요강에 장학금 안내 없음')]]],
  ['조건', [['필요한 한국어', (p) => p.needKorean], ['내 조건', (p) => fitText(p)], ['교육국제화역량 인증', (p) => (p.accr ? `${p.accr.k} 대학` : '명단에 없음')]]],
  ['일정', [['다음 마감', (p) => (p.next ? `${p.next.short}, ${dday(p.next.days)}` : '이번 접수 끝')], ['과정', (p) => `${p.kind}, ${p.term}`]]],
];
function compareHtml(ps) {
  return `${head(`<span>고른 과정</span><b>${ps.length}개</b>`, '과정 비교')}
    <div class="cmp-w"><table class="cmp"><thead><tr><th></th>${ps.map((p) => `<th scope="col"><b>${esc(p.uni)}</b><span>${esc(p.name)}</span></th>`).join('')}</tr></thead>
    <tbody>${COMPARE_GROUPS.map(([g, keys], gi) => `<tr class="grp"><th colspan="${ps.length + 1}" scope="colgroup">${g}</th></tr>${keys.map(([k, f], r) => {
      const money = k === '한 학기 등록금' || k === '첫해 합계';
      const vals = ps.map((p) => won(f(p)));
      const low = money && vals.every((v) => v > 0) ? Math.min(...vals) : null;
      const kk = k === '내 급수 장학금' && S.cond.topik ? `TOPIK ${S.cond.topik}급 장학금<small class="gl">한국어능력시험</small>` : esc(k);
      return `<tr${gi === 0 && r === 0 ? ' class="key"' : ''}><th scope="row">${kk}</th>${ps.map((p, i) => `<td class="${low != null && vals[i] === low ? 'best' : ''}${money ? ' num' : ''}">${esc(money && vals[i] > 0 ? manKo(vals[i]) : f(p))}</td>`).join('')}</tr>`;
    }).join('')}`).join('')}</tbody></table></div>
    <p class="note">첫해 합계는 대학이 안내한 금액만 더했어요. 금액 두 줄에서 가장 적은 값은 굵게 보여요. 입학과 비자 결과는 대학과 공식 창구가 정해요.</p>`;
}
// 비교할 때 사진 글은 표 제목을 되풀이하지 않고 표에서 읽히는 한 가지(돈이 가장 적게 드는 곳)를 짚는다. 사진도 그 대학이다
function cmpLow(ps) {
  const vals = (f) => { const v = ps.map((p) => won(f(p))); return v.every((x) => x > 0) ? v : null; };
  const t = vals((p) => p.costTotal), f = t ? null : vals((p) => p.fee);
  const v = t || f;
  if (!v) return null;
  const order = v.map((x, i) => i).sort((a, b) => v[a] - v[b]);
  return { t, k: t ? '첫해 합계' : '한 학기 등록금', lo: ps[order[0]], nx: ps[order[1]], diff: v[order[1]] - v[order[0]] };
}
function cmpCap(ps) {
  const c = cmpLow(ps);
  if (!c) return `<div class="k"><span>대학과 과정</span></div><h2>고른 과정 ${ps.length}개</h2><p>${esc(obj(andKo(ps.map((p) => `${p.uni} ${p.name}`))))} 한 표에 놓았어요.</p>`;
  const { t, k, lo, nx, diff } = c;
  const than = `${ps.length > 2 ? '다음으로 적은 ' : ''}${nx.uni} ${nx.name}보다`;
  const say = diff > 0 ? `${esc(than)} ${t ? '첫해에' : '한 학기에'} <b>${esc(manKo(diff))}</b> 덜 들어요.` : esc(`${eun(k)} ${nx.uni} ${nx.name}${bat(nx.name) ? '과' : '와'} 같아요.`);
  return `<div class="k"><span>${esc(subj(k))} 가장 적은 곳</span></div><h2>${esc(lo.uni)}<span class="thin">${esc(lo.name)}</span></h2><p>${say}</p>`;
}
function progDock() {
  const n = S.picks.length;
  if (!n) return '';
  return `<span class="dock-t">${n < 2 ? '하나 더 고르면 비교할 수 있어요' : `비교할 과정 <b class="num">${n}</b>개`}</span>
    <button type="button" class="btn line" data-act="pickclear">비우기</button>
    <button type="button" class="btn main" data-act="${U.compare ? 'compare-off' : 'compare'}"${n < 2 ? ' disabled' : ''}>${U.compare ? '목록으로<kbd>Esc</kbd>' : '비교하기'}</button>`;
}
// 내 한국어는 몇 과정의 급수 조건이 맞는지 말하는 한 문장으로 쓰고, 급수 바꾸기는 그 끝의 글 단추로 그 자리에서 연다
// (맹검 C017 · C018 7차: 내 한국어 칸, 테두리 단추, 시험 설명 줄이 목록 위에 따로 쌓인다).
// TOPIK이 한국어능력시험이고 내 급수라는 것은 문장 위 작은 머리가 말하고, 문장은 급수와 맞는 과정 수만 짧게 말한다
// (맹검 8차 이해 아니오: TOPIK의 뜻이 없고 사진의 「급수 없어도 돼요」와 기준이 섞인다. 9차 C129: 한 문장에 다 넣으니 급수가 되풀이되고 3급이 둘째 줄로 밀린다)
const KO_N = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
const koN = (n) => KO_N[n] || String(n);
function condSay(c, all) {
  const open = U.cond || c.topik == null;
  const N = all.length, n = all.filter((p) => p.fit.items[0].state === 'ok').length;
  const lv = c.topik ? `<b>TOPIK ${c.topik}급</b>` : '';
  // 「조건이 맞아요」는 학력까지 맞는다고 읽혀(맹검 10차) 급수만 말한다. 맞는 과정이 없을 때는 지원할 수 없다고 바로 쓴다
  // (11차의 「급수가 되풀이된다」로 「다섯 과정의 한국어 조건을 모두 채워요」까지 늘린 판은 휴대폰 줄을 꽉 채워 12차 짝에서 앞 판에 졌다)
  const say = c.topik == null ? '아래에서 급수를 고르면 맞는 과정을 짚어 드려요.'
    : n === N ? (c.topik ? `${lv}이면 ${koN(N)} 과정 모두 급수가 맞아요.` : `${koN(N)} 과정 모두 <b>급수를 묻지 않아요</b>.`)
    : n ? (c.topik ? `${lv}이면 ${koN(N)} 과정 가운데 ${koN(n)} 곳만 급수가 맞아요.` : `<b>급수가 없어도</b> ${koN(N)} 과정 가운데 ${koN(n)} 곳은 급수를 묻지 않아요.`)
    : c.topik ? `${lv}으로는 지원할 수 있는 과정이 아직 없어요.` : '<b>급수가 없으면</b> 지원할 수 있는 과정이 아직 없어요.';
  return `<div class="cond-say"><div class="cs-h"><span>내 한국어능력시험 급수</span>${c.topik == null ? '' : `<button type="button" class="lk" data-act="cond" aria-expanded="${open}">${open ? '접기' : '바꾸기'}${ico('chev')}</button>`}</div><p>${say}</p></div>
    ${open ? `<div class="cond" role="group" aria-label="내 한국어 급수"><div class="seg">${[null, 0, 1, 2, 3, 4, 5, 6].map((l) => `<button type="button" data-topik="${l == null ? '' : l}" aria-pressed="${c.topik === l}">${l == null ? '모름' : l === 0 ? '없음' : `${l}급`}</button>`).join('')}</div><p class="cond-n">급수는 1급부터 6급까지 있고 6급이 가장 높아요.</p></div>` : ''}`;
}
const programs = {
  render(id) {
    const { all, shown } = progAll();
    if (id && all.some((p) => p.id === id)) P.sel = P.open = id;
    if (!P.sel) P.sel = all.some((p) => p.id === S.prog) ? S.prog : all[0]?.id || '';
    const sel = all.find((p) => p.id === P.sel) || all[0];
    P.peek = sel?.id || '';
    const picks = all.filter((p) => S.picks.includes(p.id));
    if (U.compare && picks.length >= 2) {
      return { ph: uniPh((cmpLow(picks)?.lo || picks[0]).id), wide: true,
        cap: cmpCap(picks),
        strip: '', pane: compareHtml(picks), dock: progDock() };
    }
    U.compare = false;
    const c = S.cond;
    return {
      ph: uniPh(sel?.id),
      cap: sel ? progCap(sel) : '',
      strip: sel ? progStats(sel) : '',
      // 목록 위에는 제목과 내 한국어 한 문장만 둔다. 출처와 확인 날짜는 밑글로 내린다(각 줄의 자세히에 원문 링크가 있다)
      pane: `${head('', '대학과 과정')}
        ${condSay(c, all)}
        <ul class="items prog-list" data-list>${progList(shown)}</ul>
        <ul class="notes prog-notes"><li>대학이 공개한 모집 요강을 ${esc(D.oldestCheck())}에 확인해 옮겼어요.</li><li>맞춰 본 결과는 참고용이에요. 입학은 대학이 정하고, 비자는 한국 대사관과 출입국 당국이 정해요.</li></ul>`,
      dock: progDock(),
    };
  },
  peek(id) {
    const p = D.programs(S).find((x) => x.id === id); if (!p || U.compare) return;
    P.peek = id;
    showPhoto(uniPh(id));
    $('#cap').innerHTML = progCap(p);
    $('#strip').innerHTML = progStats(p);
  },
};

// ================= 서류 =================
const GLABEL = { apply: '원서와 함께 낼 서류', admitted: '합격 뒤에 낼 서류', visa: '비자 서류' };
// 사진 글은 판의 묶음 머리를 되풀이하지 않고 언제 내는지 말한다(맹검: 휴대폰 첫 화면에서 사진 제목과 목록 제목이 같다)
const GWHEN = { apply: '접수할 때 함께 내요', admitted: '합격하면 더 내요', visa: '비자 신청 때 내요' };
const G = { cur: 0 };
function docsData() {
  const g = D.docGroups(S);
  if (!g) return null;
  return { ...g, gs: g.groups.map((gr, i) => { const req = gr.items.filter((d) => !d.optional), opt = gr.items.filter((d) => d.optional); const dn = req.filter((d) => S.done.includes(d.id)).length; return { ...gr, i, req, opt, dn, left: req.length - dn }; }) };
}
// 묶음 머리: 하나도 안 챙겼으면 「12개」, 챙긴 것이 있으면 「7개 가운데 2개 챙겼어요」(남은 수는 판의 큰 숫자가 말한다)
const docLeft = (g) => (!g.left ? '다 챙겼어요' : g.dn ? `${g.req.length}개 가운데 ${g.dn}개 챙겼어요` : `${g.req.length}개`);
// 사진 글은 판의 큰 숫자와 날짜를 되풀이하지 않고 이 묶음이 어떤 서류인지 말한다(맹검: 같은 말이 세 번, 1/3이 무엇을 세는지 모른다)
function docsCap(d, i) {
  const g = d.gs[i];
  return `<div class="k"><span>서류 묶음 ${i + 1}/${d.gs.length}</span></div><h2>${esc(GWHEN[g.key])}</h2>
    ${!g.left ? '<p>다 챙겼어요.</p>' : g.opt.length ? `<p>해당하는 사람만 내는 서류가 ${g.opt.length}개 더 있어요.</p>` : ''}`;
}
const docsChap = (d, cur) => stripChapters(d.gs.map((g) => ({ no: `${g.dn}/${g.req.length}`, nm: GLABEL[g.key], state: g.left ? '' : 'done', p: `${Math.round((g.dn / Math.max(g.req.length, 1)) * 100)}%` })), cur);
const docs = {
  render(id) {
    const d = docsData();
    if (!d) return { ph: 'docs', cap: '<div class="k"><span>서류</span></div><h2>과정을 먼저 골라 주세요</h2>', strip: '',
      pane: `${head('<span>아직 고른 과정이 없어요</span>', '서류')}<p class="lead">대학에서 「이 과정으로 준비하기」를 누르면 원서, 합격 뒤, 비자 서류가 세 묶음으로 모여요.</p><div class="acts-row"><button type="button" class="btn main" data-go="programs">대학과 과정 보기</button></div>`, dock: '' };
    const items = d.gs.flatMap((g) => g.items);
    const open = id && items.some((x) => x.id === id) ? id : '';
    if (open) G.cur = d.gs.findIndex((g) => g.items.some((x) => x.id === open));
    G.cur = Math.min(G.cur, d.gs.length - 1);
    const ap = d.gs.find((g) => g.key === 'apply');
    const r = D.road(S);
    return {
      ph: DOC_PH[d.gs[G.cur].key],
      cap: docsCap(d, G.cur),
      strip: docsChap(d, G.cur),
      pane: `${head(`<span>고른 과정</span><b>${esc(d.prog.term)}</b>`, d.prog.uni, d.prog.name)}
        ${ap ? countBlock(ap.left, '개', ap.left ? '남았어요' : '다 챙겼어요', ap.left ? r.now?.due || '' : '') : ''}
        ${d.gs.map((g) => `<section class="sec" data-grp="${g.i}" aria-label="${esc(GLABEL[g.key])}">
          <div class="sec-h has-bar"><h3>${esc(GLABEL[g.key])}</h3><small data-gleft="${g.i}">${docLeft(g)}</small></div>
          <div class="bar-p" aria-hidden="true"><i data-gbar="${g.i}" style="width:${(g.dn / Math.max(g.req.length, 1)) * 100}%"></i></div>
          ${docList(g.req)}${g.opt.length ? `<ul class="items opt"><li class="sub-h">해당하는 사람만 <span class="num">${g.opt.length}</span></li>${g.opt.map((x) => docRow(x)).join('')}</ul>` : ''}
        </section>`).join('')}
        ${d.ask ? `<p class="ask-note">서류가 헷갈리면 ${esc(d.ask)}에 물어보세요.</p>` : ''}
        <p class="note">「챙겼어요」는 학생 자신의 표시예요. 대학이나 한국비자신청센터의 확인이 아니에요.</p>`,
      dock: `${calBtn(r.next ? { id: r.next.id } : null, 'main')}${srcBtn(ap?.items[0]?.src)}`,
      after() { if (open) { const li = $(`.item[data-row="${CSS.escape(open)}"]`); if (li) { toggleOpen(li, true); li.scrollIntoView({ block: 'center' }); } } },
    };
  },
  peek(i) {
    const d = docsData(); if (!d || i == null) return;
    G.cur = i;
    showPhoto(DOC_PH[d.gs[i].key]);
    $('#cap').innerHTML = docsCap(d, i);
    $$('[data-stop]').forEach((el) => el.classList.toggle('peek', +el.dataset.stop === i));
  },
  count: () => docsData()?.gs.length || 0,
  jump(i) { const sec = $(`[data-grp="${i}"]`); if (sec) sec.scrollIntoView({ block: 'start', behavior: calm() }); },
  refresh() {
    const d = docsData(); if (!d) return;
    for (const g of d.gs) {
      const l = $(`[data-gleft="${g.i}"]`); if (l) l.textContent = docLeft(g);
      const b = $(`[data-gbar="${g.i}"]`); if (b) b.style.width = `${(g.dn / Math.max(g.req.length, 1)) * 100}%`;
    }
    const ap = d.gs.find((g) => g.key === 'apply');
    const n = $('[data-count]'); if (n && ap) { n.innerHTML = `${ap.left}<em>개</em>`; $('[data-count-what]').textContent = ap.left ? '남았어요' : '다 챙겼어요'; const cs = $('.count .cs'); if (cs) cs.hidden = !ap.left; }
    retuck();
    $('#strip').innerHTML = docsChap(d, G.cur);
    $('#cap').innerHTML = docsCap(d, G.cur);
  },
};

// ================= 면접과 일터 연습 =================
const PR = { sel: 'interview' };
function sceneCap(sc) {
  return `<div class="k"><span>${esc(sc.k)}</span></div><h2>${esc(sc.short)}</h2><p>${lines(sc.d)}</p>`;
}
// 장면의 두 사실(「질문 6개」「약 5분」「실사 16편」「음성 발화」)을 큰 숫자와 이름으로
// 「약 5분」은 「약」을 숫자 앞에 작게 떼어 놓으면 세 조각으로 읽혀(맹검) 이름 쪽으로 옮긴다
const FACT = [[/^질문 (\d+)개$/, '', '개', '면접 질문'], [/^약 (\d+)분$/, '', '분', '대략 걸리는 시간'], [/^실사 (\d+)편$/, '', '편', '실사 장면']];
const sceneStats = (sc) => stripStats(sc.m.map((x) => {
  for (const [re, pre, u, l] of FACT) { const m = x.match(re); if (m) return { v: `${pre ? `<em class="pre">${pre}</em>` : ''}${m[1]}<em>${u}</em>`, l }; }
  return { v: `<em class="t">${esc(x)}</em>`, l: '연습 방법' };
}));
// 장면 설명은 넓은 화면에서 사진 글이 말하므로 휴대폰에서만 판에 둔다
function scenePick(sc) {
  const d = `<p class="lead-s only-phone">${esc(sc.d)}</p>`;
  if (!sc.qs) return d;
  return `<section class="sec" aria-label="면접 질문"><div class="sec-h"><h3>${esc(sc.short)} 질문</h3><small>${esc(sc.m[0] || '')}</small></div>${d}
    <ol class="qs">${sc.qs.map((x) => `<li><small>${esc(x.k)}</small><span>${esc(x.q)}</span></li>`).join('')}</ol><p class="note">답에 따라 꼬리 질문이 이어져요.</p></section>`;
}
const practice = {
  render(id) {
    const all = D.practice();
    if (id && all.some((x) => x.id === id)) PR.sel = id;
    const sc = all.find((x) => x.id === PR.sel) || all[0];
    return {
      ph: `scene-${sc.id}`,
      cap: sceneCap(sc),
      strip: sceneStats(sc),
      pane: `${head('<span>장면 속 상대에게 한국어로 소리 내어 말해 봐요</span>', '연습 장면', '', all.length)}
        <section aria-label="연습 장면">
          <ul class="scenes s-first">${all.map((x) => `<li><button type="button" class="scene-row" data-scene="${esc(x.id)}" aria-pressed="${x.id === sc.id}"><span class="th"><img src="${esc(x.img)}" alt="" loading="lazy" data-sc="${esc(x.id)}"></span><b>${esc(x.short)}</b><small>${esc(x.k)}</small>${x.id === sc.id ? `<i>${ico('check')}</i>` : ''}</button></li>`).join('')}</ul></section>
        <div data-pick>${scenePick(sc)}</div>`,
      dock: `<a class="btn main" href="${esc(sc.href)}" target="_blank" rel="noopener" data-start>${esc(sc.go)}${ico('ext')}</a>`,
    };
  },
  peek(id) {
    const sc = D.practice().find((x) => x.id === id); if (!sc) return;
    showPhoto(`scene-${sc.id}`);
    $('#cap').innerHTML = sceneCap(sc);
    $('#strip').innerHTML = sceneStats(sc);
  },
};

// ================= 도착과 정착 =================
const ST = { cur: 0 };
const settleData = () => D.settle(S).map((g, i) => ({ ...g, i, dn: g.items.filter((x) => S.done.includes(x.id)).length }));
const setLeft = (g) => (g.dn === g.items.length ? '다 했어요' : g.dn ? `${g.items.length}가지 가운데 ${g.items.length - g.dn}가지 남았어요` : `${g.items.length}가지`);
function settleCap(gs, i) {
  const g = gs[i], left = g.items.length - g.dn;
  return `<div class="k"><span>도착과 정착</span></div><h2>${esc(g.label)}</h2>
    <p>${!left ? '다 했어요.' : g.dn ? `이때 할 일 ${g.items.length}가지 가운데 ${left}가지가 남았어요.` : `이때 할 일이 ${g.items.length}가지예요.`}<br>${S.arrive ? `${esc(D.mdDay(S.arrive))} 도착으로 날을 셌어요.` : '도착 날짜를 넣으면 기한을 내 날짜로 세어 드려요.'}</p>`;
}
const settleChap = (gs, cur) => stripChapters(gs.map((g) => ({ no: `${g.dn}/${g.items.length}`, nm: g.label, state: g.dn === g.items.length ? 'done' : '', p: `${Math.round((g.dn / Math.max(g.items.length, 1)) * 100)}%` })), cur);
function settleRow(x) {
  const on = S.done.includes(x.id);
  const more = `<p class="lead-s">${esc(x.d)}</p><dl class="dl"><div><dt>${x.must ? '기한' : '하면 좋은 때'}</dt><dd>${esc(x.rule || '정해진 날이 없어요')}</dd></div>
      <div><dt>내 날짜</dt><dd>${x.date ? `${esc(x.date)}${x.days != null ? ` <b>${dday(x.days)}</b>` : ''}` : S.arrive ? '날짜로 정해지지 않아요' : '도착 날짜를 넣으면 보여요'}</dd></div>
      ${x.prep ? `<div><dt>챙길 것</dt><dd>${esc(x.prep)}</dd></div>` : ''}</dl>
    ${src(x.src ? { ...x.src, checked: x.checked } : null)}
    <div class="acts"><button type="button" class="btn sm ${on ? 'line' : 'main'}" data-act="done">${on ? '한 일 표시 풀기' : '했어요'}${kbdX}</button></div>`;
  // 줄에는 할 일 이름과 때만 둔다(설명은 펼치면). 휴대폰은 때를 이름 아래로 내려 이름이 두 줄로 꺾이지 않게 한다(맹검: 말줄임표가 이어진다)
  const when = esc(x.when || '');
  return item(x.id, 'doc', { ck: ckBtn(on, `${x.t} 한 일 표시`), nm: esc(x.t), sub: when ? `<span class="${!on && x.must ? 'must' : ''}">${when}</span>` : '', rt: `<span class="${!on && x.must ? 'must' : ''}">${when}</span>`, more, cls: on ? 'done st' : 'st' });
}
const longDay = (iso) => { const d = new Date(`${iso}T00:00:00Z`); return Number.isNaN(+d) ? '' : `${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${'일월화수목금토'[d.getUTCDay()]}요일`; };
// 할 일 자료 가운데 가장 늦게 확인한 날(「12월 9일」 꼴)
function lastChecked(gs) {
  const n = (s) => { const m = String(s || '').match(/(\d+)월\s*(\d+)일/); return m ? +m[1] * 100 + +m[2] : 0; };
  return gs.flatMap((g) => g.items.map((x) => x.checked)).filter(Boolean).sort((a, b) => n(b) - n(a))[0] || '';
}
// 도착 날짜: 기본 입력 칸 대신 큰 글로 보이고, 누르면 달력이 열린다(맹검: 브라우저 기본 양식 같다)
function arriveField() {
  return `<div class="date-pick${S.arrive ? ' on' : ''}"><span class="lbl">도착 날짜</span>
    <label class="dp"><b>${S.arrive ? esc(longDay(S.arrive)) : '날짜를 넣어 주세요'}</b>${ico('cal')}<input id="arrive" type="date" data-arrive value="${esc(S.arrive || '')}" aria-label="도착 날짜"></label>
    ${S.arrive ? '<button type="button" class="x" data-act="arrive-clear">지우기</button>' : ''}</div>`;
}
function settleNext() {
  const all = D.settle(S).flatMap((g) => g.items).filter((x) => x.must && x.days != null && x.days >= 0 && !S.done.includes(x.id));
  return all.sort((a, b) => a.days - b.days)[0] || null;
}
const settle = {
  render(id) {
    const gs = settleData();
    const open = id && gs.some((g) => g.items.some((x) => x.id === id)) ? id : '';
    if (open) ST.cur = gs.findIndex((g) => g.items.some((x) => x.id === open));
    const nx = settleNext();
    return {
      ph: 'airport',
      cap: settleCap(gs, ST.cur),
      strip: settleChap(gs, ST.cur),
      // 머리 줄은 도착 날짜를 되풀이하지 않고(바로 아래 큰 글이 날짜다) 어디서 옮긴 기한인지 말한다
      pane: `${head(`<span>법무부 하이코리아 등 공식 안내에서 옮겼어요</span>${lastChecked(gs) ? `<b>${esc(lastChecked(gs))} 확인</b>` : ''}`, '도착 뒤 할 일')}
        ${arriveField()}
        ${nx ? countBlock(nx.days, '일', `${nx.t.replace(/\s*\(.*\)$/, '')}까지`, `${nx.date}까지 해야 해요.`) : ''}
        ${gs.map((g) => `<section class="sec" data-grp="${g.i}" aria-label="${esc(g.label)}">
          <div class="sec-h has-bar"><h3>${esc(g.label)}</h3><small data-gleft="${g.i}">${setLeft(g)}</small></div>
          <div class="bar-p" aria-hidden="true"><i data-gbar="${g.i}" style="width:${(g.dn / Math.max(g.items.length, 1)) * 100}%"></i></div>
          <ul class="items">${g.items.map(settleRow).join('')}</ul></section>`).join('')}`,
      dock: '',
      after() { if (open) { const li = $(`.item[data-row="${CSS.escape(open)}"]`); if (li) { toggleOpen(li, true); li.scrollIntoView({ block: 'center' }); } } },
    };
  },
  peek(i) {
    const gs = settleData(); if (i == null) return;
    ST.cur = i;
    $('#cap').innerHTML = settleCap(gs, i);
    $$('[data-stop]').forEach((el) => el.classList.toggle('peek', +el.dataset.stop === i));
  },
  count: () => settleData().length,
  jump(i) { const sec = $(`[data-grp="${i}"]`); if (sec) sec.scrollIntoView({ block: 'start', behavior: calm() }); },
  refresh() {
    const gs = settleData();
    for (const g of gs) {
      const l = $(`[data-gleft="${g.i}"]`); if (l) l.textContent = setLeft(g);
      const b = $(`[data-gbar="${g.i}"]`); if (b) b.style.width = `${(g.dn / Math.max(g.items.length, 1)) * 100}%`;
    }
    $('#strip').innerHTML = settleChap(gs, ST.cur);
    $('#cap').innerHTML = settleCap(gs, ST.cur);
    $$('.item[data-kind="doc"]').forEach((li) => { const rt = li.querySelector('.rt span'); if (rt) rt.classList.toggle('must', !S.done.includes(li.dataset.row) && rt.classList.contains('must')); });
  },
};

// ================= 일자리 =================
// 공고 이름 앞 대괄호(계열사와 그 약자)는 처음 보는 사람이 모르니 회사 줄로 풀어 쓰고, 영문 직무명 끝 괄호에 한국어가 있으면 그것을 앞에 낸다.
// 원래 공고 이름은 펼치면 그대로 보이고, 누르면 회사가 올린 원문이 열린다(맹검 [이해] 두 판: 「[쿠팡CFS]」 「[CPLB]」를 모른다)
const CO_KO = { CFS: '쿠팡풀필먼트서비스', 쿠팡CFS: '쿠팡풀필먼트서비스', 'Coupang Fulfillment Service': '쿠팡풀필먼트서비스', CLS: '쿠팡로지스틱스서비스', CES: '쿠팡이츠서비스',
  'Coupang Eats': '쿠팡이츠', CPLB: '씨피엘비(쿠팡 자체 브랜드)', Coupang: '쿠팡', 'Coupang Pay': '쿠팡페이', 'Coupang Pay Tech': '쿠팡페이', Ddnayo: '떠나요' };
// 앞 대괄호가 둘 이상이면(「[쿠팡] [대규모채용] …」) 회사로 읽히는 것은 회사 줄에, 나머지(대규모채용)는 회사 줄 끝에 붙인다
function jobName(j) {
  let t = String(j.title).trim(), co = '';
  const tags = [];
  for (let m; (m = t.match(/^\[([^\]]+)\]\s*/));) { const k = m[1].trim(); t = t.slice(m[0].length); if (CO_KO[k] || !co && tags.length === 0) co = CO_KO[k] || k; else tags.push(k); }
  co = [co || j.company, ...tags].join(', ');
  const ko = t.match(/^(.*?)\s*\(([^()]*[가-힣][^()]*)\)\s*$/);
  return ko && ko[1] && !/[가-힣]/.test(ko[1]) ? { co, t: ko[2].trim() } : { co, t };
}
function jobsShown(J) {
  const q = U.jobQ.trim().toLowerCase();
  const t = U.jobTab === 'saved' && !S.jobSaved.length ? 'all' : U.jobTab;
  return J.jobs.filter((j) => (t === 'all' || (t === 'saved' ? S.jobSaved.includes(j.id) : j.company === t)) && (!q || `${j.title} ${jobName(j).co}`.toLowerCase().includes(q)));
}
function jobRow(j) {
  const saved = S.jobSaved.includes(j.id);
  const n = jobName(j);
  const more = `<dl class="dl"><div><dt>원래 공고 이름</dt><dd>${esc(j.title)}</dd></div><div><dt>근무지</dt><dd>${esc(j.placeAll || '적혀 있지 않아요')}</dd></div><div><dt>공고 수정</dt><dd>${esc(j.updated || '적혀 있지 않아요')}</dd></div><div><dt>지원 전에 확인할 것</dt><dd>외국인이 지원할 수 있는지, 비자를 도와주는지, 언제 마감하는지는 원문에서 확인하세요.</dd></div></dl>
    <div class="acts"><a class="btn sm main" href="${esc(j.url)}" target="_blank" rel="noopener noreferrer">원문 공고 열기${ico('ext')}</a><button type="button" class="btn sm line" data-act="save" aria-pressed="${saved}">${saved ? `${ico('check')}저장했어요` : '저장'}${kbdX}</button></div>`;
  // 줄 오른쪽 「원문」은 누르면 바로 회사 원문이 열린다(맹검 K56: 눌러서 원문으로 간다는 단서가 목록에 없다). 줄을 누르면 그 자리에서 자세히
  return item(j.id, 'job', { nm: `<small class="co">${esc(n.co)}</small><span class="jt">${esc(n.t)}</span>`, sub: `${saved ? '<b>저장함</b>, ' : ''}${esc(j.place)}${j.updated ? `, ${esc(j.updated)} 수정` : ''}`,
    rt: `<a class="jo" href="${esc(j.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(n.t)} 원문 공고 열기">원문${ico('ext')}</a>`, more, cls: saved ? 'saved' : '' });
}
function jobsList(J) {
  if (J.status === 'error') return '<li class="empty">공고를 받지 못했어요. 잠시 뒤에 다시 받아 보세요.<br><button type="button" class="btn sm line" data-act="jobsretry">다시 받기</button></li>';
  if (J.status !== 'ready') return '<li class="empty">공식 공고를 받는 중이에요.</li>';
  const shown = jobsShown(J);
  return shown.map((j) => jobRow(j)).join('') || '<li class="empty">맞는 공고가 없어요. 다른 낱말로 걸러 보세요.</li>';
}
const companies = (J) => [...new Set(J.jobs.map((j) => j.company))].map((c) => [c, J.jobs.filter((j) => j.company === c).length]).sort((a, b) => b[1] - a[1]);
function jobsCap(J) {
  const cs = companies(J).map(([c]) => c);
  return `<div class="k"><span>첫 출근</span></div><h2>회사가 직접 올린<br>공고만 모았어요</h2><p>${J.status === 'ready' && cs.length ? `지원은 ${esc(andKo(cs))}의 채용 페이지 원문에서 바로 해요.` : J.status === 'error' ? '공고를 받지 못했어요.' : '공식 공고를 받는 중이에요.'}</p>`;
}
// 회사별 수는 판의 탭 하나에만 둔다(사진 아래 큰 숫자와 겹쳐 같은 일을 두 번 하던 것을 뺐다. 맹검 C016)
function jobTabs(J) {
  if (U.jobTab === 'saved' && !S.jobSaved.length) U.jobTab = 'all';
  const tabs = [['all', '전체', null], ...companies(J).map(([c, n]) => [c, c, n]), ...(S.jobSaved.length ? [['saved', '저장', S.jobSaved.length]] : [])];
  return tabs.map(([k, l, n]) => `<button type="button" role="tab" aria-selected="${U.jobTab === k}" data-jtab="${esc(k)}">${esc(l)}${n != null ? `<span class="num">${n}</span>` : ''}</button>`).join('');
}
const jobs = {
  render() {
    const J = D.jobsState();
    if (J.status === 'idle') D.loadJobs(() => { if (route().v === 'jobs') draw(); });
    return {
      ph: 'jobs',
      cap: jobsCap(J),
      strip: '',
      pane: `${head(J.at ? `<span>PATH가 공고를 가져온 때</span><b>${esc(J.at)}</b>` : '<span>공고 회사의 채용 쪽에서 받아요</span>', '일자리', '', J.status === 'ready' ? J.jobs.length : null)}
        <p class="lead-s one">비자 지원 여부는 공고마다 달라요. 원문에서 꼭 확인하세요.</p>
        ${J.status === 'ready' ? `<label class="q">${ico('search')}<input type="search" data-jobq placeholder="회사나 공고 이름으로 거르기" value="${esc(U.jobQ)}" aria-label="회사나 공고 이름으로 거르기"></label>
        <div class="tabs" role="tablist" data-jtabs>${jobTabs(J)}</div>` : ''}
        <ul class="items" data-jobs>${jobsList(J)}</ul>`,
      dock: '',
    };
  },
  relist() {
    const J = D.jobsState();
    const ul = $('[data-jobs]'); if (ul) ul.innerHTML = jobsList(J);
    $$('[data-jtab]').forEach((b) => b.setAttribute(b.getAttribute('role') === 'tab' ? 'aria-selected' : 'aria-pressed', String(b.dataset.jtab === U.jobTab)));
  },
};

// ================= 물어보기 =================
const ASKED = [];
let askCur = -1;
// 예시의 「이 과정」은 처음 보는 사람이 무엇인지 몰라(맹검) 고른 과정 이름으로 바꿔 보인다
function askSamples() {
  const p = D.programs(S).find((x) => x.id === S.prog);
  return D.askSamples().map((q) => (p ? q.replace(/^이 과정은/, eun(`${p.uni} ${p.name}`)) : q));
}
// 질문 칸은 글이 길면 아래로 늘어나 물은 말이 다 보인다. 그래서 답 위에 같은 질문을 큰 제목으로 다시 쓰지 않는다(맹검 C129)
function askForm() {
  const r = ASKED[askCur];
  return `<form class="askbox" data-askform><textarea id="askq" rows="1" autocomplete="off" enterkeyhint="send" placeholder="궁금한 것을 써 보세요" aria-label="질문">${esc(r?.q || '')}</textarea><button type="submit" aria-label="물어보기">${ico('fwd')}</button></form>
    ${r ? '' : `<ul class="samples">${askSamples().map((q) => `<li><button type="button" data-askq="${esc(q)}">${esc(q)}</button></li>`).join('')}</ul>`}`;
}
function sosHtml() {
  const e = D.emergency(S.goal);
  return `<section class="sos" aria-label="긴급 번호"><div class="sos-h"><h3>${ico('alert')}긴급 번호</h3><button type="button" class="btn sm line" data-act="sos">닫기</button></div><p>${esc(e.text)}</p>
    ${e.groups.map((g) => `<h4>${esc(g.name)}</h4><ul>${g.items.map((c) => `<li><a href="tel:${esc(c.number)}"><b class="num">${esc(c.number)}</b><span><strong>${esc(c.label)}</strong><small>${esc(c.what)}${c.h24 ? ', 24시간' : ''}</small></span>${ico('phone')}</a></li>`).join('')}</ul>`).join('')}
    <p class="note">번호를 확인한 날 ${esc(e.checked)}. 누르면 바로 전화를 걸어요.</p></section>`;
}
// 근거 아래는 두 줄로 나눈다: 어디서 언제 확인한 자료인지(작은 회색) 한 줄, 누를 곳(공식 원문, 앱에서 보기) 한 줄. 다른 근거에는 공식 원문만 단다(맹검 K56)
// 답: 맨 위 한 문장과 그 근거만 펼쳐 두고, 다른 근거는 접은 한 줄로, AI 안내는 조용한 한 줄로(맹검 C017 세 판: 질문, 범위, 문장, 근거 둘, 풀이, AI 상자가 한꺼번에)
function answerHtml(r) {
  const scope = r.focus ? `${r.focus} 자료를 먼저 봤어요` : `PATH가 가진 과정 ${r.count}곳의 자료에서 찾았어요`;
  const hm = (h, full) => {
    const app = full && h.go && TITLE[h.go[0]] && h.go[0] !== 'news' ? `<button type="button" data-go="${h.go[0]}" data-id="${esc(h.go[1] || '')}">앱에서 보기${ico('fwd')}</button>` : '';
    return `<div class="hm"><span class="who">${esc(h.title)}${h.checked ? `, ${esc(h.checked)} 확인` : ''}</span>${h.src || app ? `<span class="go">${h.src ? `<a href="${esc(h.src)}" target="_blank" rel="noopener">공식 원문${ico('ext')}</a>` : ''}${app}</span>` : ''}</div>`;
  };
  const [first, ...rest] = r.hits;
  const gloss = (s) => (/TOPIK/.test(s) ? '<p class="note gloss">TOPIK은 한국어능력시험이에요. 6급이 가장 높아요.</p>' : '');
  // 「가장 가까운 문장」은 검색 기계의 말이라(맹검) 어디에 적힌 문장인지로 부른다
  const said = first?.program ? '모집 요강에 이렇게 적혀 있어요' : '공식 안내에 이렇게 적혀 있어요';
  const lead = first ? `<div class="lead-hit"><small>${said}</small><p>${esc(first.line)}</p>${gloss(first.line)}${hm(first, true)}</div>`
    : '<p class="miss">공식 자료에서 이 질문에 닿는 문장을 찾지 못했어요. 대학 이름이나 서류 이름을 넣어 다시 물어보세요.</p>';
  const more = rest.length ? `<details class="more-hits"><summary>${ico('chev')}<span>다른 근거 <b class="num">${rest.length}</b>개 더 보기</span></summary><ol class="hits">${rest.map((h) => `<li><p>${esc(h.line)}</p>${hm(h, false)}</li>`).join('')}</ol>${first && !/TOPIK/.test(first.line) ? gloss(rest.map((h) => h.line).join(' ')) : ''}</details>` : '';
  return `<article class="ans" aria-label="찾은 답${r.focus ? `, ${esc(scope)}` : ''}">
    ${lead}${more}
    <p class="ans-note">입학과 비자는 대학과 공식 창구가 정해요.</p>
    <p class="ai-line">로그인하면 AI가 근거 ${r.hits.length > 1 ? `${r.hits.length}개를 함께` : '를'} 읽고 내 질문에 맞춰 답해요.<button type="button" data-act="me">로그인</button></p></article>`;
}
function askHistory() {
  if (ASKED.length < 2) return '';
  return `<section class="sec" aria-label="물어본 것"><div class="sec-h"><h3>이 탭에서 물어본 것</h3></div>
    ${ASKED.length ? `<ul class="asked">${ASKED.map((x, i) => `<li><button type="button" data-askpick="${i}" aria-current="${i === askCur}"><span>${esc(x.q)}</span><small>근거 <b class="num">${x.hits.length}</b>개</small></button></li>`).join('')}</ul>` : '<p class="note">아직 없어요. 탭을 닫으면 사라져요.</p>'}</section>`;
}
// 입력 칸은 다른 화면처럼 떠 있는 판 맨 위에 둔다(사진 왼쪽 위는 선반과 화분이라 글을 얹지 않는다)
const ask = {
  render() {
    const r = ASKED[askCur];
    return {
      ph: 'ask',
      // 사진 글은 「물어보세요」 대신 이 기능의 이득을 말한다(맹검 C112). 판 머리가 어디서 찾는지 말하므로 사진 글은 그것을 되풀이하지 않는다
      cap: '<div class="k"><span>물어보기</span></div><h2>요강에서 근거를<br>찾아 답해요</h2><p>찾은 문장마다 공식 원문을 달아요.</p>',
      // 긴급 번호는 늘 닿는 자리에 두되 질문과 겨루지 않게 테두리와 경고 표시 없이 조용한 글로 둔다(맹검 C018 두 판)
      strip: `<button type="button" class="sos-go" data-act="sos" aria-expanded="${U.sos}">${ico('phone')}위험하거나 급할 때 긴급 번호</button>`,
      // 휴대폰의 긴급 번호는 질문 칸 위가 아니라 판 맨 아래 한 줄로 둔다(맹검 C018: 자료 안내와 한 줄을 나눠 쓴다)
      pane: `${askForm()}
        ${U.sos && !isPhone() ? sosHtml() : ''}
        ${r ? answerHtml(r) : `<section class="sec" aria-label="답하는 방법"><div class="sec-h"><h3>이렇게 답해요</h3></div><ul class="rules"><li><b>근거 문장은 고치지 않아요.</b>대학 요강과 공식 공지의 문장을 그대로 보여요.</li><li><b>번호는 가려요.</b>여권번호, 등록번호, 비밀번호는 쓰지 마세요. 써도 찾기 전에 가려요.</li><li><b>결과는 약속하지 않아요.</b>입학과 비자는 대학과 공식 창구가 정해요.</li></ul></section>`}
        ${askHistory()}
        <div class="sos-row only-phone"><button type="button" class="sos-go in-pane" data-act="sos" aria-expanded="${U.sos}">${ico('phone')}위험하거나 급할 때 긴급 번호</button></div>${U.sos && isPhone() ? sosHtml() : ''}`,
      dock: '',
    };
  },
};
function askNow(q) {
  q = String(q || '').trim(); if (!q) { $('#askq')?.focus(); return; }
  // 고른 과정 이름으로 시작하는 질문(예시가 그렇다)은 「이 과정」으로 찾는다. 이름 낱말이 근거 줄의 순서를 흔들지 않게 하고, 보이는 질문은 쓴 그대로 둔다
  const p = D.programs(S).find((x) => x.id === S.prog), full = p ? `${p.uni} ${p.name}` : '';
  const r = full && q.startsWith(full) ? { ...D.askFind(`이 과정${q.slice(full.length).replace(/^\s*(은|는)/, '은')}`, S), q: D.askMask(q) } : D.askFind(q, S);
  ASKED.unshift(r); if (ASKED.length > 20) ASKED.pop();
  askCur = 0;
  if (route().v !== 'ask') go('ask'); else draw();
  requestAnimationFrame(() => { const i = $('#askq'); if (!i) return; growAsk(i); if (isPhone()) i.blur(); else { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } $('#pane .scroll').scrollTop = 0; });
}
const growAsk = (i) => { i.style.height = 'auto'; i.style.height = `${i.scrollHeight}px`; };

// ================= 그리기 =================
const SCREENS = { today, programs, docs, practice, settle, jobs, ask };
let cur = '';
const calm = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
function draw() {
  const { v, id } = route();
  const out = SCREENS[v].render(id);
  const same = cur === v;
  cur = v;
  document.body.dataset.view = v;
  document.title = `${TITLE[v]} | PATH`;
  showPhoto(out.ph);
  $('#cap').innerHTML = out.cap || '';
  $('#segs').innerHTML = out.segs || '';
  $('#strip').innerHTML = out.strip || '';
  const pane = $('#pane');
  const sc = $('#pane .scroll');
  const keep = same ? sc.scrollTop : 0;
  pane.classList.toggle('wide', !!out.wide);
  document.body.classList.toggle('cmp', !!out.wide);
  sc.innerHTML = out.pane;
  $('#dock').innerHTML = out.dock || '';
  $('#dock').hidden = !out.dock;
  sc.scrollTop = keep;
  const aq = $('#askq'); if (aq) growAsk(aq);
  if (!same && isPhone()) $('#main').scrollTop = 0;
  $$('#nav [data-go], #tabbar [data-go]').forEach((b) => b.toggleAttribute('aria-current', b.dataset.go === v));
  $$('#nav [data-go], #tabbar [data-go]').forEach((b) => { if (b.dataset.go === v) b.setAttribute('aria-current', 'page'); });
  const more = $('#tabbar [data-act="more"]'); if (more) more.toggleAttribute('aria-current', !['today', 'programs', 'docs', 'practice'].includes(v));
  if (more && !['today', 'programs', 'docs', 'practice'].includes(v)) more.setAttribute('aria-current', 'page');
  out.after?.();
}
function drawChrome() {
  $('#nav').innerHTML = NAV.map(([v, l]) => `<button type="button" data-go="${v}">${l}</button>`).join('');
  $('#tabbar').innerHTML = NAV.slice(0, 4).map(([v, l]) => `<button type="button" data-go="${v}"><span>${l}</span></button>`).join('') + '<button type="button" data-act="more" aria-haspopup="dialog"><span>더 보기</span></button>';
}
function moreSheet() {
  return `<div class="more-sheet"><h4>더 보기</h4><nav>${NAV.slice(4).map(([v, l, i]) => `<button type="button" data-go="${v}">${ico(i)}<span>${l}</span>${ico('fwd')}</button>`).join('')}</nav>
    <h4>내 조건</h4><dl class="dl"><div><dt>한국어</dt><dd>${S.cond.topik == null ? '아직 안 넣음' : S.cond.topik === 0 ? '급수 없음' : `TOPIK ${S.cond.topik}급`}</dd></div><div><dt>학력</dt><dd>${esc(D.schoolLabel(S.cond.school) || '아직 안 넣음')}</dd></div></dl>
    <button type="button" class="btn line" data-go="programs">내 조건 바꾸기</button>
    <p class="note">지금은 이 탭에만 저장돼요. 로그인하면 다른 기기에서도 이어서 봐요.</p></div>`;
}

// ── 일 ──
function toggleDone(id, quiet = false) {
  const was = S.done.includes(id);
  const name = D.docName(id) || id;
  S.done = was ? S.done.filter((x) => x !== id) : [...S.done, id];
  save();
  const li = $(`.item[data-row="${CSS.escape(id)}"]`);
  if (li) {
    li.classList.toggle('done', !was);
    li.querySelector('.ck')?.setAttribute('aria-pressed', String(!was));
    const b = li.querySelector('.acts [data-act="done"]');
    if (b) { b.className = `btn sm ${was ? 'main' : 'line'}`; b.innerHTML = `${cur === 'settle' ? (was ? '했어요' : '한 일 표시 풀기') : was ? '챙겼어요' : '챙긴 표시 풀기'}${kbdX}`; }
  }
  SCREENS[cur].refresh?.();
  if (quiet) return;
  if (cur === 'settle') { toast(was ? `${obj(name)} 남은 일로 돌렸어요` : `${obj(name)} 했어요`, () => toggleDone(id, true)); return; }
  const left = applyDocs().filter((d) => !S.done.includes(d.id)).length;
  const inApply = applyDocs().some((d) => d.id === id);
  toast(was ? `${obj(name)} 남은 서류로 돌렸어요` : inApply ? (left ? `${obj(name)} 챙겼어요. ${left}개 남았어요` : '원서와 함께 낼 서류를 다 챙겼어요') : `${obj(name)} 챙겼어요`, () => toggleDone(id, true));
}
function togglePick(id, quiet = false) {
  const was = S.picks.includes(id);
  if (!was && S.picks.length >= 3) { toast('비교는 세 과정까지예요. 하나를 빼고 넣어 주세요'); return; }
  S.picks = was ? S.picks.filter((x) => x !== id) : [...S.picks, id];
  save();
  if (S.picks.length < 2) U.compare = false;
  draw();
  if (quiet) return;
  const p = D.programs(S).find((x) => x.id === id);
  toast(was ? `${p.uni} ${p.name}, 비교에서 뺐어요` : `${p.uni} ${p.name}, 비교에 넣었어요`, () => togglePick(id, true));
}
function choose(id) {
  const prev = S.prog;
  const p = D.programs(S).find((x) => x.id === id); if (!p) return;
  S.prog = id; save(); draw();
  toast(`${ro(`${p.uni} ${p.name}`)} 내 길을 바꿨어요`, () => { S.prog = prev; save(); draw(); });
}
function toggleSave(id, quiet = false) {
  const was = S.jobSaved.includes(id);
  S.jobSaved = was ? S.jobSaved.filter((x) => x !== id) : [...S.jobSaved, id];
  save();
  const J = D.jobsState();
  const open = $('.item.open')?.dataset.row;
  const tb = $('[data-jtabs]'); if (tb) tb.innerHTML = jobTabs(J);
  jobs.relist();
  if (open) { const li = $(`.item[data-row="${CSS.escape(open)}"]`); if (li) toggleOpen(li, true); }
  if (quiet) return;
  toast(was ? '저장한 공고에서 뺐어요' : '공고를 저장했어요', () => toggleSave(id, true));
}
function showTucked(ul, on) {
  const b = ul?.querySelector('[data-act="tuck"]'); if (!b) return;
  ul.classList.toggle('show', on); b.setAttribute('aria-expanded', String(on));
  b.querySelector('small').textContent = on ? '접기' : '보기';
}
function toggleOpen(li, force) {
  const open = force ?? !li.classList.contains('open');
  $$('.item.open').forEach((x) => { if (x !== li) { x.classList.remove('open'); x.querySelector('.item-h').setAttribute('aria-expanded', 'false'); } });
  li.classList.toggle('open', open);
  li.querySelector('.item-h').setAttribute('aria-expanded', String(open));
  if (cur === 'programs') { P.open = open ? li.dataset.row : ''; if (open) { P.sel = li.dataset.row; programs.peek(P.sel); } }
}
function ics(id) {
  const f = id && D.icsFor(id);
  if (!f) return toast('달력에 넣을 날짜가 없어요');
  const url = URL.createObjectURL(new Blob([f.text], { type: 'text/calendar;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: f.file });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(`${f.title} 날짜를 달력 파일로 받았어요`);
}
function setTopik(v) {
  const prev = S.cond.topik;
  S.cond = { ...S.cond, topik: v }; save(); draw();
  toast(`내 한국어를 ${v == null ? '급수 모름' : v === 0 ? '급수 없음' : `TOPIK ${v}급`}으로 바꿨어요`, () => { S.cond = { ...S.cond, topik: prev }; save(); draw(); });
}

// ── 손: 누르기 ──
const main = $('#main');
// 휴대폰: 판이 머리줄 밑으로 올라오면 머리줄을 흰 바탕으로 바꾼다(사진 위에서는 투명). CSS의 .solid .top은 있었는데 켜는 곳이 없어 흰 판 위에 흰 로고가 남았다
main.addEventListener('scroll', () => { const ph = $('.photo'); document.body.classList.toggle('solid', isPhone() && !!ph && main.scrollTop > ph.offsetHeight - 80); }, { passive: true });
let pinned = null;
main.addEventListener('click', (e) => {
  const t = e.target;
  if (t.closest('a[href]')) return;
  const g = t.closest('[data-go]'); if (g) { go(g.dataset.go, g.dataset.id || ''); return; }
  const tk = t.closest('[data-act="tuck"]'); if (tk) { const ul = tk.closest('.items'); showTucked(ul, !ul.classList.contains('show')); return; }
  // 도착 날짜: 큰 글 어디를 눌러도 달력이 열린다
  const dp = t.closest('.dp'); if (dp) { try { dp.querySelector('input').showPicker(); } catch {} return; }
  const li = t.closest('.item');
  const act = t.closest('[data-act]')?.dataset.act;
  if (li && act === 'done') { toggleDone(li.dataset.row); return; }
  if (li && act === 'pick') { togglePick(li.dataset.row); return; }
  if (li && act === 'save') { toggleSave(li.dataset.row); return; }
  if (li && act === 'choose') { choose(li.dataset.row); return; }
  if (act === 'ics') { ics(t.closest('[data-act]').dataset.id); return; }
  if (li && t.closest('.item-h')) { toggleOpen(li); return; }
  const tp = t.closest('[data-topik]'); if (tp) { setTopik(tp.dataset.topik === '' ? null : +tp.dataset.topik); return; }
  const jt = t.closest('[data-jtab]'); if (jt) { U.jobTab = U.jobTab === jt.dataset.jtab && jt.closest('.stats') ? 'all' : jt.dataset.jtab; jobs.relist(); return; }
  const sr = t.closest('[data-scene]'); if (sr) { go('practice', sr.dataset.scene); return; }
  const aq = t.closest('[data-askq]'); if (aq) { askNow(aq.dataset.askq); return; }
  const ap = t.closest('[data-askpick]'); if (ap) { askCur = +ap.dataset.askpick; draw(); return; }
  const st = t.closest('[data-stop]');
  if (st) { pinned = +st.dataset.stop; SCREENS[cur].peek?.(pinned); SCREENS[cur].jump?.(pinned); if (cur === 'today') T.pinned = pinned; return; }
  // 휴대폰 내 길: 사진 왼쪽을 누르면 앞 걸음, 오른쪽을 누르면 다음 걸음
  const ph0 = t.closest('#stage');
  if (ph0 && cur === 'today' && isPhone() && !t.closest('button')) {
    const r = ph0.getBoundingClientRect();
    T.pinned = Math.min(4, Math.max(0, T.peeked + ((e.clientX - r.left) / r.width < 0.4 ? -1 : 1)));
    today.peek(T.pinned); return;
  }
  if (act === 'cond') { U.cond = !(U.cond || S.cond.topik == null); draw(); return; }
  if (act === 'pickclear') { const prev = S.picks; S.picks = []; U.compare = false; save(); draw(); toast('비교할 과정을 비웠어요', () => { S.picks = prev; save(); draw(); }); return; }
  // 휴대폰에서는 목록 아래쪽에서 누르므로 맨 위로 올려 사진 글(가장 적게 드는 곳과 차이)부터 보이고 표가 이어진다(맹검: 표만 보여 어느 서비스인지 모른다)
  if (act === 'compare') { U.compare = true; draw(); if (isPhone()) $('#main').scrollTop = 0; return; }
  if (act === 'compare-off') { U.compare = false; draw(); return; }
  if (act === 'arrive-clear') { const prev = S.arrive; S.arrive = ''; save(); draw(); toast('도착 날짜를 지웠어요', () => { S.arrive = prev; save(); draw(); }); return; }
  if (act === 'jobsretry') { D.resetJobs(); draw(); return; }
  if (act === 'sos') { U.sos = !U.sos; draw(); if (U.sos) { if (isPhone()) $('.sos')?.scrollIntoView({ block: 'start', behavior: calm() }); else $('#pane .scroll').scrollTop = 0; } return; }
  if (act === 'me') { meMenu(t.closest('[data-act]')); }
});
main.addEventListener('change', (e) => {
  const a = e.target.closest('[data-arrive]');
  if (a) { const prev = S.arrive; S.arrive = a.value; save(); draw(); toast(a.value ? `${D.mdDay(a.value)} 도착으로 기한을 셌어요` : '도착 날짜를 지웠어요', () => { S.arrive = prev; save(); draw(); }); }
});
main.addEventListener('input', (e) => {
  const q = e.target.closest('[data-jobq]');
  if (q) { U.jobQ = q.value; jobs.relist(); }
  if (e.target.id === 'askq') growAsk(e.target);
});
// 질문 칸(여러 줄로 늘어나는 칸)은 Enter로 묻고 Shift Enter로 줄을 바꾼다. 한글을 쓰는 동안의 Enter는 글자를 마치는 데만 쓴다
main.addEventListener('keydown', (e) => {
  if (e.target.id !== 'askq' || e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229) return;
  e.preventDefault(); askNow(e.target.value);
});
document.addEventListener('submit', (e) => { if (!e.target.matches('[data-askform]')) return; e.preventDefault(); askNow($('#askq')?.value); });
// 손을 올리면 미리 보고, 떠나면 고른 것으로 돌아온다(PC만)
const canHover = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
const peekKey = (el) => (el.dataset.stop != null ? +el.dataset.stop : el.dataset.scene || el.closest('.item.prog')?.dataset.row);
const HOVER = '[data-stop], [data-scene], .item.prog > .item-h';
// 누른 뒤 판이 다시 그려져 손 아래 줄이 바뀌어도, 손을 움직이기 전에는 그 줄을 미리 보지 않는다(누른 것이 그대로 보이게)
let still = null;
main.addEventListener('pointerdown', (e) => { still = { x: e.clientX, y: e.clientY }; });
main.addEventListener('pointermove', (e) => { if (still && Math.hypot(e.clientX - still.x, e.clientY - still.y) > 3) still = null; });
main.addEventListener('pointerover', (e) => {
  if (e.pointerType !== 'mouse' || !canHover()) return;
  if (still && Math.hypot(e.clientX - still.x, e.clientY - still.y) <= 3) return;
  still = null;
  const el = e.target.closest(HOVER); if (!el) return;
  SCREENS[cur].peek?.(peekKey(el));
});
main.addEventListener('pointerout', (e) => {
  if (e.pointerType !== 'mouse' || !canHover()) return;
  const el = e.target.closest(HOVER);
  if (!el || el.contains(e.relatedTarget) || e.relatedTarget?.closest?.(HOVER)) return;
  back();
});
function back() {
  if (cur === 'today') today.peek(T.pinned);
  else if (cur === 'programs') programs.peek(P.sel);
  else if (cur === 'practice') practice.peek(PR.sel);
  else if (cur === 'docs') docs.peek(G.cur);
  else if (cur === 'settle') settle.peek(ST.cur);
}
main.addEventListener('focusin', (e) => { const st = e.target.closest('[data-stop]'); if (st) SCREENS[cur].peek?.(+st.dataset.stop); });

// ── 손: 오른쪽 클릭(휴대폰은 길게 누르기) ──
function rowMenu(li, x, y) {
  const id = li.dataset.row, k = li.dataset.kind;
  const items = [];
  if (k === 'doc') {
    const on = S.done.includes(id);
    items.push({ label: cur === 'settle' ? (on ? '한 일 표시 풀기' : '했어요') : on ? '챙긴 표시 풀기' : '챙겼어요', icon: 'check', key: 'X', run: () => toggleDone(id) });
  }
  if (k === 'prog') {
    items.push({ label: S.prog === id ? '내가 고른 과정' : '이 과정으로 준비하기', icon: 'road', run: () => S.prog !== id && choose(id) });
    items.push({ label: S.picks.includes(id) ? '비교에서 빼기' : '비교에 넣기', icon: 'compare', key: 'X', run: () => togglePick(id) });
  }
  if (k === 'job') items.push({ label: S.jobSaved.includes(id) ? '저장한 공고에서 빼기' : '공고 저장', icon: 'check', key: 'X', run: () => toggleSave(id) });
  items.push({ label: li.classList.contains('open') ? '자세히 닫기' : '자세히 보기', icon: 'docs', key: 'Enter', run: () => toggleOpen(li) });
  const url = li.querySelector('.item-more a[href^="http"]')?.href;
  if (url) items.push('-', { label: k === 'job' ? '원문 공고 열기' : '공식 원문 열기', icon: 'ext', run: () => open(url, '_blank', 'noopener') });
  const nm = li.querySelector('.nm')?.textContent.replace(/^새 글/, '').trim();
  items.push({ label: '이름 복사', icon: 'copy', run: () => { try { navigator.clipboard.writeText(nm); } catch {} toast('이름을 복사했어요'); } });
  openMenu(x, y, items);
}
function stopMenu(el, x, y) {
  const i = +el.dataset.stop;
  const its = [{ label: '크게 보기', icon: 'road', run: () => { pinned = i; SCREENS[cur].peek?.(i); SCREENS[cur].jump?.(i); if (cur === 'today') T.pinned = i; } }];
  if (cur === 'today') its.push({ label: '지금 단계로 돌아가기', icon: 'undo', key: 'Esc', run: () => { T.pinned = T.m.nowI; today.peek(T.m.nowI); } }, '-', { label: `${T.m.stops[i].label} 화면 열기`, icon: 'fwd', run: () => go(T.m.stops[i].go) });
  openMenu(x, y, its);
}
main.addEventListener('contextmenu', (e) => {
  const li = e.target.closest('.item'); const st = e.target.closest('[data-stop]');
  if (!li && !st) return;
  e.preventDefault();
  li ? rowMenu(li, e.clientX, e.clientY) : stopMenu(st, e.clientX, e.clientY);
});
longPress(main, '.item, [data-stop]', (el, x, y) => (el.matches('.item') ? rowMenu(el, x, y) : stopMenu(el, x, y)));

// ── 머리줄, 아래 탭, 더 보기 ──
function meMenu(btn) {
  const r = btn.getBoundingClientRect();
  openMenu(r.right - 260, r.bottom + 6, [
    { label: `내 조건: ${S.cond.topik == null ? '급수 모름' : S.cond.topik === 0 ? '급수 없음' : `TOPIK ${S.cond.topik}급`}, ${D.schoolLabel(S.cond.school) || '학력 모름'}`, icon: 'pen', run: () => go('programs') },
    { label: '로그인하면 다른 기기에서도 이어서 봐요', icon: 'link', run: () => toast('로그인은 지금 앱(synk.im/path/app)에서 해요') },
  ]);
}
document.addEventListener('click', (e) => {
  if (e.target.closest('#main')) return;
  const g = e.target.closest('[data-go]');
  if (g) { closeSheet(); go(g.dataset.go, g.dataset.id || ''); return; }
  const a = e.target.closest('[data-act]');
  if (!a) return;
  if (a.dataset.act === 'cmd') openCmd();
  if (a.dataset.act === 'me') meMenu(a);
  if (a.dataset.act === 'more') openSheet(moreSheet());
});

// ── 손: 단축키(한글을 쓰는 동안과 입력 칸 안에서는 먹지 않는다) ──
const keys = $('#keys');
const toggleKeys = (on) => { keys.classList.toggle('on', on); $('#scrim').classList.toggle('on', on); };
$('#scrim').addEventListener('click', () => toggleKeys(false));
function moveRow(step) {
  const rows = $$('#pane .item-h').filter((r) => r.getClientRects().length);
  if (!rows.length) return;
  const i = rows.indexOf(document.activeElement);
  const next = rows[i < 0 ? 0 : Math.min(rows.length - 1, Math.max(0, i + step))];
  next.focus(); next.scrollIntoView({ block: 'nearest' });
  $$('.item').forEach((li) => li.classList.toggle('cur', li.contains(next)));
  if (cur === 'programs') programs.peek(next.closest('.item').dataset.row);
}
function stepChapter(dir) {
  if (cur === 'today') { T.pinned = Math.min(4, Math.max(0, T.peeked + dir)); today.peek(T.pinned); return; }
  if (cur === 'docs' || cur === 'settle') { const n = SCREENS[cur].count(); const i = Math.min(n - 1, Math.max(0, (cur === 'docs' ? G.cur : ST.cur) + dir)); SCREENS[cur].peek(i); SCREENS[cur].jump(i); return; }
  if (cur === 'practice') { const all = D.practice(); const i = all.findIndex((x) => x.id === PR.sel); go('practice', all[Math.min(all.length - 1, Math.max(0, i + dir))].id); return; }
  if (cur === 'programs' && !U.compare) { const { shown } = progAll(); const i = shown.findIndex((x) => x.id === P.sel); const p = shown[Math.min(shown.length - 1, Math.max(0, i + dir))]; if (p) { P.sel = p.id; draw(); } }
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
    if ($('#sheet').classList.contains('on')) return closeSheet();
    if (U.compare) { U.compare = false; draw(); return; }
    if (U.sos) { U.sos = false; draw(); return; }
    const o = $('.item.open'); if (o && cur !== 'programs') return toggleOpen(o, false);
    if (cur === 'today') { T.pinned = T.m.nowI; today.peek(T.m.nowI); }
    return;
  }
  if (/^[1-7]$/.test(e.key)) { go(NAV[+e.key - 1][0]); return; }
  if (k === 'j' || (k === 'arrowdown' && document.activeElement?.closest('#pane .items'))) { e.preventDefault(); moveRow(1); return; }
  if (k === 'k' || (k === 'arrowup' && document.activeElement?.closest('#pane .items'))) { e.preventDefault(); moveRow(-1); return; }
  const li = document.activeElement?.closest?.('.item');
  if (k === 'x' && li) {
    e.preventDefault();
    if (li.dataset.kind === 'doc') toggleDone(li.dataset.row);
    else if (li.dataset.kind === 'prog') togglePick(li.dataset.row);
    else if (li.dataset.kind === 'job') toggleSave(li.dataset.row);
    return;
  }
  if (e.key === 'Enter' && li && document.activeElement.classList.contains('item-h')) { e.preventDefault(); toggleOpen(li); return; }
  if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !li) { e.preventDefault(); stepChapter(e.key === 'ArrowRight' ? 1 : -1); }
});

// ── 명령창 내용: 지금 화면의 것이 먼저, 그다음 다른 화면 ──
setCommands(() => {
  const out = [];
  const g = D.docGroups(S);
  if (g) for (const gr of g.groups) for (const d of gr.items) out.push({ group: '서류', label: d.name, hint: S.done.includes(d.id) ? '챙겼어요' : GLABEL[gr.key], icon: 'docs', run: () => go('docs', d.id) });
  for (const p of D.programs(S)) out.push({ group: '대학과 과정', label: `${p.uni} ${p.name}`, hint: p.next ? dday(p.next.days) : '접수 끝', icon: 'univ', run: () => { P.sel = p.id; go('programs', p.id); } });
  for (const sc of D.practice()) out.push({ group: '연습', label: sc.t, hint: sc.k, icon: 'practice', run: () => go('practice', sc.id) });
  for (const gr of D.settle(S)) for (const x of gr.items) out.push({ group: '도착과 정착', label: x.t, hint: x.when, icon: 'settle', run: () => go('settle', x.id) });
  const dl = T.m?.deadline;
  if (dl) out.push({ group: '할 일', label: '마감을 달력에 넣기', hint: dl.date, icon: 'cal', run: () => ics(dl.id) });
  out.push(...NAV.map(([v, l, i], n) => ({ group: '화면', label: TITLE[v], hint: `${n + 1}`, icon: i, words: l, run: () => go(v) })));
  const order = { today: '할 일', programs: '대학과 과정', docs: '서류', practice: '연습', settle: '도착과 정착' }[cur];
  return order ? [...out.filter((x) => x.group === order), ...out.filter((x) => x.group !== order)] : out;
});
setCmdAsk((raw) => ({ group: '물어보기', label: `「${raw}」 물어보기`, icon: 'ask', hint: '', run: () => askNow(raw) }));

// 휴대폰과 넓은 화면을 오가면(물어보기는 입력 칸 자리가 다르다) 다시 그린다
matchMedia('(max-width:760px)').addEventListener('change', () => { cur = ''; draw(); });
addEventListener('hashchange', () => { U.compare = false; draw(); });
stageInit();
drawChrome();
draw();
