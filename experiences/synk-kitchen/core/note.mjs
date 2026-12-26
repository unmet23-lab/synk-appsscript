// 벽의 편지. 앱이 이미 아는 이름 하나(me.name)를 그 밤에 다녀간 손님이 글로 적어 준다. 이름은 글로만 적고 소리로 부르지 않으며, 기록(keep)과 결과(onEnd)에도 담지 않는다.
import { LINES } from './orders.mjs';
import { common, penned } from './pen.mjs';

/** 편지를 쓰는 차례와 손님의 이름. 밤마다 한 사람씩 돌아간다 */
const SIGN = { mongle: '몽글', moru: '모루', yuzu: '유주', bito: '비토', solio: '솔리오', noya: '노야', harin: '하린', minjae: '민재', assist: '박 조교' };
/** 전화로 시킨 어른 손님은 헤어지는 말이 따로 없어 여기 적는다 */
const THANKS = { harin: ['잘 먹었습니다.', '친구하고 또 전화할게요.'], minjae: ['잘 먹었습니다.', '다음에는 셋이 먹을게요.'], assist: ['잘 먹었습니다.', '다음 회의 때도 부탁드려요.'] };

/** 하루 공부 가운데 앉혔을 때 앱이 끝 화면에 건네는 말(onward). 앱이 가진 말이라 코드에는 없다. 글꼴에서 이 글자가 빠지지 않게 여기 적어 둔다 */
export const GIVEN = ['계속', 'Keep going', 'Үргэлжлүүлэх'];

/** 앱이 건넨 이름을 종이에 적을 꼴로 다듬는다. 보이지 않는 군더더기는 빼고, 글자의 모양을 정하는 이음표(U+200C, U+200D)는 남긴다. 글이 아니거나, 비었거나, 글자가 하나도 없거나, 종이에 다 못 적을 만큼 길면 빈 글이다 */
export function nameOf(me) {
  const s = typeof me?.name !== 'string' ? '' : me.name.normalize('NFC').replace(/\s/g, ' ').replace(/(?![\u200C\u200D])[\p{C}\u115F\u1160\u3164\uFFA0]/gu, '').replace(/ +/g, ' ').trim(); return s.length <= 40 && /\p{L}/u.test(s) ? s : '';
}
/** 이름을 통째로 손글씨로 적을 수 있는가. 한 글자라도 없으면 이름 전체를 기기의 글꼴로 적는다. 한 이름 안에서 글씨를 섞지 않는다 */
export const byHand = (name) => [...name].every(penned);
/** 손글씨로 적으려면 이름 글꼴(name)까지 받아야 하는가. 손님의 말에 나오는 한글과 로마자, 몽골 글자는 늘 받는 글꼴(pen)에 있다 */
export const rare = (text) => byHand(text) && ![...text].every(common);
/** 흰 부엌에서 이름을 적을 화면 글꼴 둘(한글이 아닌 글자, 한글). box(글자, 글꼴)은 그 글꼴로 그렸을 때의 너비와 자리이고, 글꼴을 비워 그린 것과 같으면 그 글꼴에 없어 기기가 대신 그린 글자다. 한 글꼴에 다 있지 않으면 기기의 글꼴(plain)로 적는다 */
export function printOf(name, fonts, box) {
  const all = [...name].filter((c) => /[\p{L}\p{M}]/u.test(c)), [a, b] = [all.filter((c) => !/[가-힣]/.test(c)), all.filter((c) => /[가-힣]/.test(c))].map((some) => fonts.find((f) => some.every((c) => box(c, f) !== box(c, '')))); return a && b ? `"${a}","${b}"` : 'plain';
}

/** 그 밤의 편지. 처음부터 맞게 받은 손님이 먼저 쓰고, 아무도 없으면 다녀간 손님이 쓴다. key는 누르면 다시 들려줄 말이다 */
export function letterOf(name, { bowls = [], night = 1 } = {}, level = false) {
  const good = bowls.filter((b) => b.ok), here = new Set((good.length ? good : bowls).map((b) => b.who)), ring = Object.keys(SIGN).filter((w) => w in THANKS === level), who = ring.map((_, i) => ring[(night - 1 + i) % ring.length]).find((w) => here.has(w)); if (!name || !who) return null;
  const text = THANKS[who] ?? LINES[who].bye.match(/[^.!?…]+[.!?…]*/g).map((s) => s.trim()), tail = level ? ' 씨께' : '에게'; return { who, name, tail, text, from: SIGN[who], key: level ? null : 'bye', label: `${name}${tail} ${text.join(' ')} ${SIGN[who]}` };
}
