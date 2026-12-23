// 회복 기록. 최근 이레의 회복 시간이 젤리 한 덩이의 높낮이가 된다. 쉬지 않은 날은 낮다.
import { LAYER_META, PROTOCOLS, RATING_LABELS, UI_COPY, UX_COPY, getProtocol } from '../core/index.mjs';
import { createWeek } from '../stage/small.mjs';
import { esc, lengthOf } from '../ui/dom.mjs';
import { reduceMotion } from '../ui/soft-motion.mjs';

export function mountRecords(app) {
  const { session } = app;
  const body = app.root.querySelector('#recordsDrawerBody');
  let week = null;
  let rise = 0;

  function render() {
    const a = session.getAnalytics();
    const days = a.last7Days;
    const top = Math.max(10, ...days.map((d) => d.minutes));
    const minutes = esc(UI_COPY.minutesUnit);

    let best = `<p class="part-hint">${esc(UX_COPY.bestComboEmpty)}</p>`;
    if (a.bestCombo) {
      const scene = getProtocol(a.bestCombo.protocolId) || PROTOCOLS[0];
      const layer = LAYER_META[a.bestCombo.dominantLayer] || LAYER_META.brown;
      best = `<p class="part-say">${esc(scene.cardTitle)} 장면과 ${esc(layer)} 조합에서 평균 ${a.bestCombo.avgRating}점의 안정감을 기록했습니다.</p>`;
    }
    const recent = a.recent.length ? a.recent.map((r) => {
      const scene = getProtocol(r.protocolId) || PROTOCOLS[0];
      return `<li class="log"><span class="log-name">${esc(scene.cardTitle)}</span><span class="part-hint">${esc(r.date || '')} / ${esc(lengthOf(r.completedSec || 60))}</span><span class="log-rate">${esc(r.rating ? `${r.rating}점 ${RATING_LABELS[r.rating] || ''}` : '체감 미기록')}</span></li>`;
    }).join('') : `<li class="part-hint">아직 마친 회복 세션이 없습니다.</li>`;

    week?.destroy();
    clearTimeout(rise);
    body.innerHTML = `
      <div class="figures">
        <p class="figure"><span class="part-title">${esc(UX_COPY.weeklyMinutesLabel)}</span><span class="figure-num">${a.weeklyMinutes}<small>${minutes}</small></span></p>
        <p class="figure"><span class="part-title">${esc(UX_COPY.avgCalmLabel)}</span><span class="figure-num">${a.avgRating !== null ? `${a.avgRating}<small>/ 5</small>` : '<small class="is-alone">기록 대기</small>'}</span></p>
      </div>
      <h3 class="part-title week-title">${esc(UX_COPY.recent7DaysLabel)}</h3>
      <div class="week" role="img" aria-label="${esc(`${UX_COPY.recent7DaysLabel}: ${days.map((d) => `${d.label} ${d.minutes}${UI_COPY.minutesUnit}`).join(', ')}`)}">
        <canvas aria-hidden="true"></canvas>
        ${days.map((d, i) => `<span class="week-day ${i === days.length - 1 ? 'is-today' : ''}" aria-hidden="true"><span class="week-val">${d.minutes > 0 ? d.minutes : ''}</span><span class="week-name">${esc(d.label)}</span></span>`).join('')}
      </div>
      <section class="part"><h3 class="part-title">${esc(UX_COPY.bestComboLabel)}</h3>${best}</section>
      <section class="part"><h3 class="part-title">${esc(UX_COPY.recentHistoryLabel)}</h3><ul class="logs">${recent}</ul></section>`;

    const marks = Array.from(body.querySelectorAll('.week-day'));
    const vals = marks.map((n) => n.firstElementChild);
    const mine = createWeek(body.querySelector('canvas'), {
      count: days.length, protocol: app.protocol(), art: app.art, inset: parseFloat(getComputedStyle(body).paddingLeft), reduceMotion,
      onFrame: () => marks.forEach((n, i) => { const { x, y } = mine.dayOf(i); n.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`; vals[i].style.transform = `translate3d(-50%, ${(y - 27).toFixed(1)}px, 0)`; }),
    });
    week = mine;
    mine?.loaded.then(() => { if (week === mine) rise = setTimeout(() => days.forEach((d, i) => mine.set(i, d.minutes / top)), reduceMotion() ? 0 : 240); });
  }

  return { render, get week() { return week; } };
}
