// 회복 기록. 최근 이레가 끝 화면과 같은 언덕으로 이어진다. 오래 쉰 날은 높고 쉬지 않은 날은 반듯하다.
import { PROTOCOLS, RATING_LABELS, UI_COPY, UX_COPY, getProtocol, getRoom } from '../core/index.mjs';
import { ease } from '../room/math.mjs';
import { esc, lengthOf } from '../ui/dom.mjs';

const [W, H] = [700, 100]; // 언덕을 그리는 자리. 화면 너비에 맞춰 늘어난다
const POINTS = 24;

/** 하루에 언덕 하나. 가장 오래 쉰 날이 가장 높다 */
function range(days, top) {
  const cell = W / days.length;
  let d = `M0 ${H}`;
  days.forEach(({ minutes }, i) => {
    for (let n = 1; n <= POINTS * 2; n += 1) {
      const u = n / POINTS;
      const v = u < 1 ? ease(u) : 1 - ease(u - 1);
      d += `L${((i + n / (POINTS * 2)) * cell).toFixed(1)} ${(H - v * (minutes / top) * (H - 2)).toFixed(1)}`;
    }
  });
  return d;
}
const seconds = (v) => `<span class="num">${v.toFixed(1)}</span>초`;

export function mountRecords(app) {
  const { session } = app;
  const body = app.root.querySelector('#recordsDrawerBody');
  const nameOf = (r) => {
    const scene = (getProtocol(r.protocolId) || PROTOCOLS[0]).cardTitle;
    const room = getRoom(r.room);
    return room ? `${scene}, ${room.name}` : scene;
  };

  function render() {
    const a = session.getAnalytics();
    const days = a.last7Days;
    const top = Math.max(10, ...days.map((d) => d.minutes));
    const unit = esc(UI_COPY.minutesUnit);
    const best = a.bestCombo
      ? `<p class="part-say"><b>${esc(nameOf(a.bestCombo))}</b>에서 쉰 뒤의 답이 평균 <span class="num">${a.bestCombo.avgRating}</span>점으로 가장 높았습니다</p>`
      : `<p class="part-hint">${esc(UX_COPY.bestComboEmpty)}</p>`;
    const recent = a.recent.length ? a.recent.map((r) => `
      <li class="log">
        <span class="log-name">${esc(nameOf(r))}</span>
        <span class="part-hint">${esc(r.date || '')}, ${esc(lengthOf(r.completedSec || 60))}${r.first && r.last ? (r.last - r.first > 0.25 ? `, ${seconds(r.first)}에서 ${seconds(r.last)}로` : `, ${seconds(r.last)} 숨`) : ''}</span>
        <span class="log-rate">${esc(r.rating ? RATING_LABELS[r.rating] : '')}</span>
      </li>`).join('') : '<li class="part-hint">아직 남은 기록이 없습니다. 30초 넘게 숨을 이어 가면 여기에 쌓입니다.</li>';

    body.innerHTML = `
      <div class="figures">
        <p class="figure"><span class="part-title">${esc(UX_COPY.weeklyMinutesLabel)}</span><span class="figure-num num">${a.weeklyMinutes}<small>${unit}</small></span></p>
        <p class="figure"><span class="part-title">${esc(UX_COPY.avgCalmLabel)}</span><span class="figure-num num">${a.avgRating !== null ? `${a.avgRating}<small>/ 5</small>` : '<small class="is-alone">기록 대기</small>'}</span></p>
      </div>
      <h3 class="part-title">${esc(UX_COPY.recent7DaysLabel)}</h3>
      <div class="week" role="img" aria-label="${esc(`${UX_COPY.recent7DaysLabel}: ${days.map((d) => `${d.label} ${d.minutes}${UI_COPY.minutesUnit}`).join(', ')}`)}">
        <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="${range(days, top)}"/></svg>
        ${days.map((d, i) => `<span class="week-day${i === days.length - 1 ? ' is-today' : ''}" style="--up:${(d.minutes / top).toFixed(3)}" aria-hidden="true"><b class="num">${d.minutes > 0 ? d.minutes : ''}</b><i>${esc(d.label)}</i></span>`).join('')}
      </div>
      <section class="part"><h3 class="part-title">${esc(UX_COPY.bestComboLabel)}</h3>${best}</section>
      <section class="part"><h3 class="part-title">${esc(UX_COPY.recentHistoryLabel)}</h3><ul class="logs">${recent}</ul></section>`;
  }

  return { render };
}
