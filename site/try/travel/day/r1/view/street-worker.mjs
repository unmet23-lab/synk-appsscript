/* 골목 지도의 바탕을 화면과 따로 찍는 일꾼 */
import { Land } from './street-land.mjs';

const land = new Land((m, move) => postMessage(m, move));
onmessage = e => land.hear(e.data);
