// 흑백의 밤의 겉모양과 글꼴과 그림. 거리와 차는 밤의 서울에서 구운 것을 함께 쓰고, 색은 그릴 때 걷는다(./noir.mjs).
import { hoard, json, look, picture, shrink, solid, type, wear } from '../../view/art.mjs';

const HERE = new URL('../assets/', import.meta.url), TOWN = new URL('../../assets/', import.meta.url);
const SHEET = new URL('../level.css', import.meta.url).href;
export const style = (el) => wear(el, 'press', SHEET), faces = () => Promise.all([type('SUIT Level', '300 800', 'fonts/suit-level.woff2', HERE), type('Inter Level', '300 800', 'fonts/inter-level.woff2', HERE)]);
const sheet = async (n, at = TOWN) => { const [atlas, base, light] = await Promise.all([json(`${n}.json`, at), picture(`${n}-base.webp`, at).then(shrink), picture(`${n}-light.webp`, at).then(shrink)]); return { atlas, base, light }; };
/** 첫 화면에 서는 것만 먼저 받는다. 길 위에 세우는 것(works: 표지판의 문틀, 전차, 차단기, 공사 가림판)과 강변과 시내의 가게는 later()로, 달리는 동안 받는다 */
export async function art() {
  const [hill, car, carFar, carDot, felt, city] = await Promise.all([sheet('hill'), solid('car.bin', TOWN), solid('car-far.bin', TOWN), solid('car-dot.bin', TOWN), picture('felt.webp', TOWN), picture('city.webp', TOWN)]);
  return { hill, car, carFar, carDot, felt, city, later: async () => Promise.all([sheet('works', HERE), sheet('shops')]) };
}
export const warm = () => hoard(() => { art(); faces(); look(SHEET); });
