/* 자료와 사진이 어디서 왔는지. 이용 조건이 이름을 적으라고 한 것은 모두 여기에 적는다 */
import { make } from '../stage.mjs';
import { PLACE, checkedAt } from '../core/places.mjs';
import { credit } from '../core/ways.mjs';
import * as W from '../core/words.mjs';
import { PHOTO } from '../view/photos.mjs';
import { weather } from '../mind.mjs';
import { scene } from '../scene/index.mjs';
import { sheet, link } from './sheet.mjs';

/* 장소가 아니라 묻는 낱말에 거는 사진의 이름 */
const named = name => {
  const [, id] = /^r-(?:do-|area-)?(.+)$/.exec(name);
  return PLACE[id]?.name || W.nameOf[id] || id;
};
const part = (title, ...rows) => {
  const s = make('section'), ul = make('ul');
  ul.append(...rows.filter(Boolean).map(row => {
    const li = make('li');
    li.append(...[row].flat());
    return li;
  }));
  s.append(make('h3', '', title), ul);
  return s;
};

function source() {
  const it = sheet({ name: 'source', head: '자료와 사진', light: '어디서 왔는지' }), shots = Object.entries(PHOTO);
  it.body.append(
    part('여는 시각과 값', `공식 안내, 서울시 안내, 카카오맵, 언론 보도에서 ${W.day(checkedAt)}까지 확인했습니다. 곳마다 본 날은 「자세히」에 적었습니다.`),
    part('날씨', link(weather.credit, 'https://www.met.no/en')),
    part(
      '모형과 지도', link('건물, 길, 물길 © OpenStreetMap 기여자(ODbL)', 'https://www.openstreetmap.org/copyright'),
      link('땅의 높낮이 AWS Terrain Tiles', 'https://registry.opendata.aws/terrain-tiles/'),
    ),
  );
  if (credit) it.body.append(part('길', credit));
  it.body.append(part(
    '사진', ...shots.map(([name, p]) => [make('b', '', named(name)), link(p.by, p.page), link(p.license, p.terms)]),
    shots.length && '사진은 크기와 색을 맞추고 일부를 잘라 썼습니다. CC BY-SA 사진은 고친 사진도 같은 조건으로 나눕니다.',
    '사진이 없는 곳에는 분위기를 보이려고 그린 그림을 썼습니다. 실제 모습과 다를 수 있습니다.',
  ));
}
Object.assign(scene, { source });
