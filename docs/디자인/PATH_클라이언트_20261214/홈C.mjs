// PATH 홈 C 판(2026-12-15): 첫 화면의 가장 가까운 실제 마감, 다섯 걸음과 실제 앱 화면, 실제 과정 표, 연습 무대.
// 자료는 앱 C와 같은 모듈(자료.mjs, 그 뒤는 공개 앱의 study-data.mjs)에서 바로 그린다. 숫자와 날짜를 손으로 적지 않는다.
import { programs, programRows, practice, mdDay } from './자료.mjs';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hover = () => matchMedia('(hover:hover)').matches;
const dday = (n) => (n === 0 ? '오늘' : `D-${n}`);

// ── 첫 화면: 넓은 화면은 오른쪽에 떠 있는 흰 판(다가오는 접수 세 줄), 휴대폰은 사진 아래쪽 한 줄(가장 가까운 하나) ──
const when = (n) => (n.opens ? `${esc(n.opensMd)} 접수 시작` : `${esc(n.label)}, ${esc(mdDay(n.date))}`);
try {
  const P0 = programs({ cond: { topik: null, school: null, money: null } });
  const near = P0.filter((x) => x.next).slice(0, 3);
  const ck = [...new Set(P0.map((x) => x.src?.checked).filter(Boolean))];
  const box = $('#dues');
  if (near.length) {
    box.innerHTML = `<div class="dh"><b>다가오는 접수</b>${ck.length === 1 ? `<span>${esc(ck[0])} 확인</span>` : ''}</div>
      <ol>${near.map((p) => `<li${p.next.opens ? ' class="op"' : ''}><a href="앱C.html#/programs/${encodeURIComponent(p.id)}"><span class="u"><b>${esc(p.uni)}</b> ${esc(p.name)}</span><span class="w">${when(p.next)}</span><span class="n"><small>${p.next.opens ? '시작까지' : '마감까지'}</small>${dday(p.next.opens ? p.next.toOpen : p.next.days)}</span></a></li>`).join('')}</ol>
      <a class="more" href="앱C.html#/programs">내 조건으로 비교하기 <i>→</i></a>`;
    box.hidden = false;
  }
  const p = near[0];
  const a = $('#due');
  if (p) {
    const n = p.next;
    a.href = `앱C.html#/programs/${encodeURIComponent(p.id)}`;
    a.innerHTML = `<small>${n.opens ? '곧 열리는 접수' : '다음 접수 마감'}</small><b>${esc(p.uni)} ${esc(p.name)}</b>
      <span>${when(n)}<em>${dday(n.opens ? n.toOpen : n.days)}</em></span>`;
    a.setAttribute('aria-label', `${n.opens ? '곧 열리는 접수' : '다음 접수 마감'}, ${p.uni} ${p.name}, 앱에서 보기`);
    a.hidden = false;
  }
} catch (e) { console.error(e); }

// ── 다섯 걸음: 이름과 설명은 카본 확정 문구표(README 「문구」) 그대로. 사진은 앱 내 길과 같은 학생의 연작 ──
// 맹검 세 판(K58)이 「줄인 앱 화면 옆 번호 목록」을 흔한 서비스 소개 틀로 짚었다. 걸음마다 그 순간의 사진 한 장을 두고 설명은 펼치지 않아도 모두 보인다
const STEPS = [
  { nm: '대학 고르기', ds: '한국어 급수와 성적, 준비한 돈에 맞는 과정과 첫해 비용을 봅니다.', cta: '과정 비교하기', go: 'programs', img: 'campus', pos: '14% 50%', alt: '목련이 핀 봄 캠퍼스 길을 걸어가는 학생의 뒷모습' },
  { nm: '원서와 서류', ds: '서류를 한 목록으로 챙기고 몽골어 증명서 번역 초안도 만듭니다.', cta: '서류 목록 보기', go: 'docs', img: 'docs', pos: '38% 50%', alt: '겨울밤 책상에서 서류와 여권을 챙기는 손' },
  { nm: '입학 면접', ds: '면접관 두 사람 앞에서 여섯 질문에 답하며 미리 연습합니다.', cta: '면접 연습하기', go: 'practice', img: 'interview', pos: '22% 50%', alt: '면접실 의자에 앉아 차례를 기다리는 학생의 뒷모습' },
  { nm: '도착 첫 72시간', ds: '공항 유심과 숙소 서류처럼 도착하자마자 할 일과 그 뒤의 기한을 챙깁니다.', cta: '도착 할 일 보기', go: 'settle', img: 'airport', pos: '10% 50%', alt: '아침 햇빛이 드는 공항에서 가방을 끌고 걷는 학생' },
  { nm: '첫 출근', ds: '일터 일곱 곳에서 쓰는 한국어를 미리 말해 보고, 회사가 직접 올린 채용 공고를 봅니다.', cta: '채용 공고 보기', go: 'jobs', img: 'jobs', pos: '22% 50%', alt: '사원증을 달고 회사 로비로 들어가는 학생의 뒷모습' },
];
$('#steps').innerHTML = STEPS.map((s, i) => `<li><a href="앱C.html#/${s.go}"><span class="ph"><img src="그림/내길/${s.img}.webp" alt="${esc(s.alt)}" style="object-position:${s.pos}" loading="lazy"></span>
  <span class="cap"><span class="no">${String(i + 1).padStart(2, '0')}</span><b class="nm">${esc(s.nm)}</b><span class="ds">${esc(s.ds)}</span><span class="cta">${esc(s.cta)}<i aria-hidden="true">→</i></span></span></a></li>`).join('');

// ── 실제 과정 표: 앱 C와 같은 금액 꼴(「140만 원」), 가까운 마감은 굵게(노랑을 쓰지 않는다) ──
const dueTd = (p, r) => {
  if (!p) return `<td class="d ${r.dueCls}">${esc(r.due)}</td>`;
  const n = p.next;
  if (!n) return '<td class="d gone">이번 접수 끝</td>';
  return `<td class="d${!n.opens && n.days <= 14 ? ' now' : ''}"><b>${esc(mdDay(n.date))} 마감</b><small>${n.opens ? `${esc(n.opensMd)} 접수 시작` : dday(n.days)}</small></td>`;
};
try {
  const P = programs({ cond: { topik: null, school: null, money: null } });
  const { rows, checked } = programRows();
  $('#ptbody').innerHTML = rows.map((r, i) => `<tr>
    <td>${P[i]?.uni === r.uni ? `<b>${esc(r.uni)} <span class="lt">${esc(P[i].name)}</span></b><small>${esc(P[i].term)}</small>` : `<b>${esc(r.uni)}</b><small>${esc(r.prog)}</small>`}</td>
    <td class="hide-m">${esc(r.korean)}</td>
    <td class="r">${esc(P[i]?.uni === r.uni ? P[i].feeShort : r.fee)}</td>
    ${dueTd(P[i]?.uni === r.uni ? P[i] : null, r)}</tr>`).join('');
  const ck = [...new Set(P.map((p) => p.src?.checked).filter(Boolean))];
  $('#proof-date').textContent = ck.length === 1 ? `(${ck[0]} 확인)` : '';
  $('#honest-date').textContent = checked ? `대학 요강과 비자 재정 기준은 ${checked} 이후 공식 원문에서 확인했습니다.` : '';
} catch (e) { console.error(e); }

// ── 연습 무대: 장면 여덟. 사진은 무대에 겹쳐 두고 고른 것만 보인다(바꿀 때 자리 이동 없이 옅게 바뀐다) ──
const PR = practice();
const stage = $('#stage'), strip = $('#strip');
stage.insertAdjacentHTML('afterbegin', PR.map((p, i) => `<img src="${p.img}" alt="${esc(p.k)}" class="${p.photo ? 'photo' : 'scene'}${i ? '' : ' on'}" ${i ? 'loading="lazy"' : ''}>`).join(''));
strip.innerHTML = PR.map((p, i) => `<button type="button" data-i="${i}" aria-pressed="${i === 0}" aria-label="${esc(p.t)}"><span class="th"><img src="${p.img}" alt="" loading="lazy" data-sc="${esc(p.id)}"></span><span class="nm">${esc(p.short)}</span></button>`).join('');
let scene = -1;
function show(i) {
  if (i === scene) return;
  scene = i;
  const p = PR[i];
  stage.querySelectorAll(':scope > img').forEach((im, j) => im.classList.toggle('on', j === i));
  $('#stage-k').textContent = p.k;
  $('#stage-t').textContent = p.short;
  $('#stage-t').title = p.t;
  $('#stage-d').textContent = p.d;
  $('#stage-m').innerHTML = p.m.map((x) => `<span>${esc(x)}</span>`).join('');
  const go = $('#stage-go');
  go.href = p.href; go.innerHTML = `${esc(p.go)} <i>↗</i>`;
  strip.querySelectorAll('button').forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
}
show(0);
strip.addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (b) show(+b.dataset.i); });
strip.addEventListener('mouseover', (e) => { const b = e.target.closest('button[data-i]'); if (b && hover()) show(+b.dataset.i); });
