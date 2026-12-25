/* 한 곳 자세히. 이레의 여는 시각, 값, 예약, 주소와 그 정보를 언제 어디서 보았는지 */
import { S, make } from '../stage.mjs';
import { PLACE } from '../core/places.mjs';
import { openings, rest, unsure } from '../core/hours.mjs';
import { plus, weekday, holiday } from '../core/calendar.mjs';
import { AREA } from '../core/engine.mjs';
import * as W from '../core/words.mjs';
import { kakao, naver } from '../core/link.mjs';
import { src } from '../view/pictures.mjs';
import { pictureOf, taken } from '../view/album.mjs';
import { scene } from '../scene/index.mjs';
import { sheet, link } from './sheet.mjs';

const FROM = { official: '공식 안내', city: '서울시 안내', kakao: '카카오맵', press: '언론 보도' };

function photo(p) {
  const n = make('figure'), img = make('img'), shot = taken(p), said = make('figcaption');
  Object.assign(img, { src: src(pictureOf(p)), alt: shot ? p.name : '', decoding: 'async' });
  if (shot) img.style.objectPosition = shot.focus.map(v => `${v * 100}%`).join(' ');
  said.append(shot ? link(`사진 ${shot.by}, ${shot.license}`, shot.page) : '분위기를 보이려고 그린 그림입니다. 실제 모습과 다를 수 있습니다.');
  n.append(img, said);
  /* 가기 전에 그 앞 거리를 미리 볼 수 있게 한다 */
  n.append(link('실제 거리 보기', `https://map.kakao.com/link/roadview/${p.lat},${p.lon}`, 'look'));
  return n;
}
/* 고르신 날에 갈 수 없거나 확인이 필요하면 맨 위에 적는다 */
function warning(p, date) {
  const off = rest(p, date);
  if (off?.why === 'over') return `지금 전시가 ${W.dayFull(p.until)}에 끝나 ${W.dayFull(date)}에는 볼 수 없습니다.`;
  if (off) return `${W.dayFull(date)}에는 쉽니다.${off.next ? ` ${W.dayFull(off.next)}에 다시 엽니다.` : ''}`;
  return unsure(p, date) ? `${holiday(date)?.name || '이날'}에 여는지 확인하지 못했습니다. 가시기 전에 꼭 확인해 주세요.` : '';
}
/* 일요일부터 이레. 고르신 날은 굵게 하고 마지막 주문이나 입장까지 적는다. 전시가 끝나는 날은 위에 따로 적으니 여기에는 늘 여는 시각을 적는다 */
function week(p, date, food) {
  const ul = make('ul', 'week'), today = weekday(date), usual = { ...p, until: '' };
  for (let i = 0; i < 7; i += 1) {
    const d = plus(date, i - today), li = make('li'), hours = openings(usual, d), last = hours.at(-1);
    li.append(make('small', '', '일월화수목금토'[i]), make('b', '', W.hoursText(hours)));
    if (d === date) {
      li.className = 'now';
      li.setAttribute('aria-current', 'date');
      if (last && last[2] < last[1]) li.append(make('em', '', `마지막 ${food ? '주문' : '입장'} ${W.clock(last[2])}`));
    }
    ul.append(li);
  }
  return ul;
}
function facts(p, food) {
  const ul = make('ul', 'facts'), booked = W.BOOK[p.booking];
  const add = (name, value) => {
    if (!value) return;
    const li = make('li'), b = make('b');
    b.append(value);
    li.append(make('small', '', name), b);
    ul.append(li);
  };
  if (p.always) add('여는 시각', '하루 종일');
  if (p.until) add('전시', `${W.dayFull(p.until)}까지`);
  if (food) add('값', p.price && `한 사람 ${W.won(p.price)}쯤`);
  else add('입장료', [W.won(p.price), p.priceNote].filter(Boolean).join('. '));
  add('예약', booked && p.bookingUrl ? link(`${booked}, 예약하러 가기`, p.bookingUrl) : booked);
  add('주소', p.address);
  add('들어가는 재료', W.list(p.has.map(k => W.HAS[k]).filter(Boolean)));
  const from = FROM[p.from] || '', read = p.read ? `${W.day(p.read)}에 확인` : '아직 확인하지 못함';
  add('정보', `${from ? `${from}, ` : ''}${read}${p.sure === 'low' ? '. 가시기 전에 다시 확인해 주세요' : ''}`);
  return ul;
}

function place(id) {
  const p = PLACE[id];
  if (!p) return;
  const { date } = S.t, food = p.kind === 'eat' || p.kind === 'cafe', warn = warning(p, date), kind = W.nameOf[p.sub] || W.nameOf[p.kind];
  const it = sheet({ name: 'place', head: W.safe(p.name), light: [AREA[p.area], kind].filter(Boolean).join(', ') });
  it.n.append(photo(p));
  it.body.append(make('p', 'lead', `${p.note}.`));
  if (warn) it.body.append(make('p', 'warn', warn));
  if (!p.always) it.body.append(make('h3', '', '여는 시각'), week(p, date, food));
  it.body.append(facts(p, food));
  it.foot.append(link('카카오맵에서 보기', kakao(p), 'main'), link('네이버 지도', naver(p), 'side'));
}
Object.assign(scene, { place });
