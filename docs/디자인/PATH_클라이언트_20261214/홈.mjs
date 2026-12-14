// PATH 홈 시안 — 단계 줄, 실제 과정 표, 연습 무대(2026-12-14).
// 과정 표는 앱과 같은 자료 모듈(experiences/path-app/study-data.mjs)에서 바로 그린다. 문구 중 새로 쓴 자리는 카본 확정 문구표(README)를 따른다.
import { programRows, practice } from './자료.mjs';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 단계 다섯: 이름은 앱의 「내 길」 눈금과 같다. 설명은 카본 확정 문구표(README 「문구」, C)
export const STEPS = [
  { nm: '대학 고르기', ds: '한국어 급수와 성적, 준비한 돈에 맞는 과정과 첫해 비용을 봅니다.', go: '앱.html#/programs' },
  { nm: '원서와 서류', ds: '서류를 한 목록으로 챙기고 몽골어 증명서 번역 초안도 만듭니다.', go: '앱.html#/docs' },
  { nm: '입학 면접', ds: '실사 면접관 앞에서 여섯 질문에 답하며 미리 연습합니다.', go: '앱.html#/practice' },
  { nm: '도착 첫 72시간', ds: '유심과 거주지 서류부터 첫 90일 정착까지 차례로 챙깁니다.', go: '앱.html#/settle' },
  { nm: '첫 출근', ds: '일터 일곱 곳의 실사 장면에서 말해 보고 공식 채용 공고를 봅니다.', go: '앱.html#/jobs' },
];

// 연습 여덟: 앱과 같은 자료(지금 앱의 실사 장면, 공개 문구, 공개 주소)
const PRACTICE = practice();

document.getElementById('steps').innerHTML = STEPS.map((s, i) =>
  `<a class="st" href="${s.go}"><span class="no">${String(i + 1).padStart(2, '0')}</span><span class="nm">${esc(s.nm)}</span><span class="ds">${esc(s.ds)}</span><span class="ar">→</span></a>`).join('');

const strip = document.getElementById('strip');
strip.innerHTML = PRACTICE.map((p, i) =>
  `<button type="button" data-i="${i}" aria-pressed="${i === 0}"><img src="${p.img}" alt="" loading="lazy"><span>${esc(p.short)}</span></button>`).join('');
let shown = 0;
function stage(i) {
  if (i === shown) return;
  shown = i;
  const p = PRACTICE[i];
  const im = document.getElementById('stage-img');
  im.style.opacity = '0';
  setTimeout(() => { im.onload = () => { im.style.opacity = '1'; }; im.src = p.img; im.alt = p.t; }, 160);
  document.getElementById('stage-k').textContent = p.k;
  document.getElementById('stage-t').textContent = p.t;
  document.getElementById('stage-d').textContent = p.d;
  document.getElementById('stage-m').innerHTML = p.m.map(x => `<span><b>${esc(x)}</b></span>`).join('');
  const go = document.getElementById('stage-go');
  go.href = p.href; go.target = '_blank'; go.rel = 'noopener'; go.innerHTML = `${esc(p.go)} <i>↗</i>`;
  strip.querySelectorAll('button').forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
}
strip.addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b) stage(+b.dataset.i); });
strip.addEventListener('mouseover', e => { const b = e.target.closest('button[data-i]'); if (b && matchMedia('(hover:hover)').matches) stage(+b.dataset.i); });

// 실제 과정 표
try {
  const { rows, checked } = programRows();
  document.getElementById('ptbody').innerHTML = rows.map(r => `<tr>
    <td><b>${esc(r.uni)}</b><small>${esc(r.prog)}</small></td>
    <td class="hide-m">${esc(r.korean)}</td>
    <td class="r">${esc(r.fee)}</td>
    <td class="d ${r.dueCls}">${esc(r.due)}</td></tr>`).join('');
  document.getElementById('proof-date').textContent = checked ? `${checked} 공식 원문 대조` : '';
  document.getElementById('honest-date').textContent = checked ? `가장 오래전에 확인한 자료 ${checked}` : '';
} catch (e) { console.error(e); }
