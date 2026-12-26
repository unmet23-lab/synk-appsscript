/* 매 순간. 시계를 돌리고, 모형 위에 길을 얹고, 이름표와 손잡이를 제자리에 둔다 */
import { S, city, wall, app, tall, stand, frame, form, $ } from './stage.mjs';
import { mix, soft, even } from './view/spring.mjs';
import { ruler } from './view/ruler.mjs';
import { towns, signs, tint, resize } from './view/labels.mjs';
import { known } from './view/known.mjs';
import { time } from './scene/time.mjs';
import { place as placeGrip } from './scene/ask.mjs';
import { day } from './scene/day.mjs';
import { versus } from './scene/versus.mjs';
import { road } from './scene/now.mjs';
import { follow, wire, drawDay, drawThread } from './scene/flow.mjs';

const flowing = () => S.scene === 'time' || S.scene === 'day' || S.scene === 'now';
/* 돌려주는 값이 참이면 다음 장면을 더 그린다 */
city.tick = dt => {
  city.browTo = tall() && (S.scene === 'day' || S.scene === 'now' || S.scene === 'ask' && S.q !== 'area') ? 92 : 0;
  if (S.scene === 'ask' && S.draft?.f < 1) { S.draft.f = Math.min(1, S.draft.f + dt / .8); return true; }
  if (!flowing()) return false;
  let more = false;
  if (S.play && !S.play.wait) {
    const p = S.play;
    p.p = Math.min(1, p.p + dt / p.dur);
    S.m = S.goal = mix(p.a, p.b, (p.even ? even : soft)(p.p));
    more = true;
    if (p.p === 1) S.play = p.then || null;
  } else if (Math.abs(S.goal - S.m) > .15) {
    S.m += (S.goal - S.m) * (1 - Math.exp(-dt * S.pace));
    more = true;
  } else S.m = S.goal;
  if (S.scene !== 'time' && S.draw < S.drawTo) {
    S.draw = Math.min(S.drawTo, S.draw + dt / (S.versus ? .9 : Math.max(.5, S.stops.length * .2)));
    more = true;
  }
  if (known.move(dt)) more = true;
  city.minute = city.minuteTo = S.m;
  if (S.scene === 'time') time.put(); else follow(S.now ? road.turned : day.turned);
  return more;
};
city.over = (ctx, c) => {
  if (S.open && !app.dataset.ready) app.dataset.ready = 'true';
  const night = tint(c.paper);
  if (S.scene === 'ask') {
    towns.place(c);
    if (S.q !== 'area' && S.draft) drawThread(ctx, S.draft, soft);
  }
  if ((S.scene === 'day' || S.scene === 'now') && S.pts.length) {
    signs.place(c);
    known.draw(ctx, night);
    drawDay(ctx, night);
    wire();
  }
};
wall.onframe = () => {
  placeGrip();
  versus.place();
  const b = $('.plus');
  if (b) {
    b.style.cssText = `width:${wall.right}px;height:${wall.tall.x}px;transform:translate3d(${wall.sw - wall.right}px,${wall.floor - wall.tall.x}px,0)`;
    b.classList.toggle('on', S.scene === 'day' && !S.versus && wall.right > 0);
    b.inert = S.scene !== 'day' || S.versus;
  }
  wire();
};

city.onsize = () => {
  ruler.set(ruler.a, ruler.b);
  resize();
  if (S.scene === 'time' && S.step === 'to') ruler.span(S.t.from, S.m);
  ruler.put(S.m);
  frame(true);
  if (S.pts.length) signs.arrange();
};
let shape = '';
export const shapeUp = () => {
  const f = form();
  if (f === shape) return false;
  shape = app.dataset.form = f;
  return true;
};
wall.onsize = () => {
  const turned = shapeUp();
  if (S.tall) stand(S.tall, true);
  if (!turned) return;
  if (S.scene === 'day' && !S.versus) { day.card(); day.lay(); day.word(true); }
  if (S.scene === 'now') { road.card(); road.lay(); }
};
