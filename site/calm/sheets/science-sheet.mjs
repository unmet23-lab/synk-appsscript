// 작동 원리와 논문 근거. 고른 장면의 것만 보인다.
import { esc } from '../ui/dom.mjs';

export function mountScience(app) {
  const body = app.root.querySelector('#scienceBody');
  return {
    render(p) {
      body.innerHTML = `
        <section class="part is-first">
          <p class="science-scene">${esc(p.cardTitle)}</p>
          <p class="part-say">${esc(p.scienceLine)}</p>
          <p class="science-how">${esc(p.mechanism)}</p>
        </section>
        <section class="part papers">
          ${p.citations.map((c) => `<article class="paper"><p class="paper-ref">${esc(c.authors)} (${c.year}), ${esc(c.journal)}</p><p class="paper-say">${esc(c.summary)}</p></article>`).join('')}
        </section>`;
    },
  };
}
