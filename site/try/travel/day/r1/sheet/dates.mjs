/* 날짜. 달마다 큰 숫자로 펴고, 명절과 날씨, 꼭 갈 곳이 쉬는 날을 그 자리에 적는다 */
import { S, make, sound } from '../stage.mjs';
import { now, plus, weekday, holiday, through } from '../core/calendar.mjs';
import { early } from '../core/when.mjs';
import { rest } from '../core/hours.mjs';
import { PLACE } from '../core/places.mjs';
import * as W from '../core/words.mjs';
import { weather } from '../mind.mjs';
import { notices } from '../notes.mjs';
import { store } from '../draft.mjs';
import * as synk from '../synk.mjs';
import { time } from '../scene/time.mjs';
import { clamp } from '../view/spring.mjs';
import { scene } from '../scene/index.mjs';
import { sheet } from './sheet.mjs';

const DAYS = 120, two = n => String(n).padStart(2, '0');
const JUMP = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, PageUp: -28, PageDown: 28, Home: -DAYS, End: DAYS };

function dates() {
  /* 밤이 깊어 더 시작할 수 없는 오늘은 고르지 못한다 */
  const today = now().date, open = early() ? today : plus(today, 1), end = [plus(today, DAYS), through].sort()[0], cells = new Map();
  const it = sheet({ name: 'dates', head: W.day(S.t.date), light: W.yoil(S.t.date) });
  const pick = date => {
    const same = date === S.t.date;
    sound.tok(.8);
    it.close();
    if (same) return;
    if (S.scene === 'day') { scene.fix({ fix: { date } }); return; }
    S.t = { ...S.t, date };
    S.timed = true;
    synk.going(date);
    S.hushed.clear();
    notices();
    S.goal = Math.max(S.goal, time.low());
    time.word(true);
    store();
  };
  it.wake = () => {
    if (now().date === today) return;
    it.close();
    setTimeout(dates, 200);
  };
  let [y, m] = today.split('-').map(Number);
  for (;;) {
    const head = `${y}-${two(m)}`, count = new Date(Date.UTC(y, m, 0)).getUTCDate();
    if (`${head}-01` > end) break;
    const box = make('section', 'month'), grid = make('div', 'days');
    box.append(make('h3', '', y === Number(today.slice(0, 4)) ? `${m}월` : `${y}년 ${m}월`));
    for (const d of '일월화수목금토') grid.append(make('small', 'head', d));
    /* 이번 달은 이번 주부터 편다. 다 지난 주는 고를 것이 없다 */
    const from = `${head}-01` > today ? 1 : Math.max(1, Number(today.slice(8)) - weekday(today));
    for (let d = from; d <= count; d += 1) {
      const date = `${head}-${two(d)}`, b = make('button', 'date'), feast = holiday(date), w = weekday(date), off = date < open || date > end;
      const shut = S.t.must.filter(id => rest(PLACE[id], date)), said = [feast && feast.name.replace(/^.+ 대체공휴일$/, '대체 휴일'), shut.length && '쉼'];
      const note = make('small', 'feast', off ? '' : date === today ? '오늘' : said.find(Boolean) || ''), names = W.list(shut.map(id => PLACE[id].name));
      b.append(make('b', '', String(d)), note);
      if (d === from) b.style.gridColumnStart = w + 1;
      b.disabled = off;
      b.classList.toggle('red', !!feast || w === 0 || w === 6);
      b.setAttribute('aria-pressed', date === S.t.date);
      b.setAttribute('aria-label', [W.dayFull(date), feast?.name, names && `${W.josa(names, '이')} 쉬는 날`].filter(Boolean).join(', '));
      b.onclick = () => pick(date);
      grid.append(b);
      if (!off) cells.set(date, { b, note });
    }
    box.append(grid);
    it.body.append(box);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  it.foot.append(make('p', '', S.t.must.length ? '「쉼」은 꼭 갈 곳이 쉬는 날입니다. 고르면 그날 여는 곳으로만 짭니다.' : '고르면 그날 여는 곳으로만 짭니다.'));
  /* 글쇠로는 한 날에만 멈추고 화살표로 하루와 한 주씩 옮긴다 */
  const all = [...cells.keys()], stop = date => { for (const [k, { b }] of cells) b.tabIndex = k === date ? 0 : -1; };
  stop(cells.has(S.t.date) ? S.t.date : all[0]);
  it.body.addEventListener('keydown', e => {
    const at = all.findIndex(k => cells.get(k).b === e.target), to = all[clamp(0, all.length - 1, at + JUMP[e.key])];
    if (at < 0 || !to) return;
    e.preventDefault();
    stop(to);
    cells.get(to).b.focus();
  });
  const here = cells.get(S.t.date)?.b, page = it.body.getBoundingClientRect();
  if (here && here.getBoundingClientRect().bottom > page.bottom - 24) here.closest('.month').scrollIntoView({ block: 'start' });
  /* 아흐레 안의 날씨를 뒤에서 채운다 */
  (async () => {
    let any = false;
    for (let i = 0; i < 10; i += 1) {
      const date = plus(today, i), w = await weather.on(date), c = cells.get(date);
      if (!w || !c || !it.n.isConnected) continue;
      const s = make('small', 'sky', `${W.SKY[w.kind]} ${Math.round(w.high)}°`);
      c.b.append(s);
      c.b.setAttribute('aria-label', `${c.b.getAttribute('aria-label')}, ${W.SKY[w.kind]}, 가장 높은 기온 ${Math.round(w.high)}도`);
      any = true;
    }
    if (any) it.foot.append(make('p', 'from', weather.credit));
  })();
}
Object.assign(scene, { dates });
