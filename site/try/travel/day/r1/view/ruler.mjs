/* 시각을 고르는 자. 모형을 밀면 노란 점이 따라 움직이고, 자를 직접 밀거나 글쇠로도 고른다 */
import { $, make, tall } from '../stage.mjs';
import { clamp } from './spring.mjs';
import { hour } from '../core/words.mjs';

const n = $('#ruler'), me = $('.me', n), spans = $('.spans', n), hours = $('.hours', n), nudges = [$('#sooner'), $('#later')];
export const ruler = {
  n, a: 360, b: 1560, w: 1,
  /* 자의 처음과 끝. 칸이 좁으면 숫자를 두 시간, 세 시간마다 적는다 */
  set(a, b) {
    Object.assign(this, { a, b, w: n.clientWidth || 1 });
    const per = this.w / ((b - a) / 60), every = per > 46 ? 1 : per > 23 ? 2 : 3, first = Math.ceil(a / 60 / every) * every, list = [];
    for (let h = first; h * 60 <= b; h += every) {
      const x = make('span', '', String(h === 24 ? 24 : h % 24));
      x.style.left = `${this.x(h * 60) * 100}%`;
      list.push(x);
    }
    hours.replaceChildren(...list);
  },
  x(m) { return clamp(0, 1, (m - this.a) / (this.b - this.a)); },
  span(from, to) {
    const bar = spans.firstChild || spans.appendChild(make('i'));
    bar.style.left = `${this.x(from) * 100}%`;
    bar.style.width = `${Math.max(0, this.x(to) - this.x(from)) * 100}%`;
  },
  put(m) { me.style.transform = `translateX(${this.x(m) * this.w}px)`; },
  /* 읽어 주는 값은 고를 수 있는 범위와 지금 고른 시각이다 */
  tell(lo, hi, m, label) {
    n.setAttribute('aria-valuemin', lo);
    n.setAttribute('aria-valuemax', hi);
    n.setAttribute('aria-valuenow', m);
    n.setAttribute('aria-valuetext', hour(m));
    n.setAttribute('aria-label', label);
  },
  show(on) {
    n.classList.toggle('off', !on);
    n.tabIndex = on ? 0 : -1;
    n.inert = !on;
    for (const b of nudges) b.hidden = !on;
  },
  /* 1픽셀을 밀 때 흐르는 분. 휴대폰에서는 너무 빨리 흐르지 않게 한다 */
  rate() { return tall() ? Math.min((this.b - this.a) / this.w, 1.6) : (this.b - this.a) / this.w; },
};
