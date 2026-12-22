// node experiences/synk-level/qa/course.mjs [장면 이름 앞글자,…] [--그림]
// 진짜 원고(content/u13, u14)로 48개 공부를 처음부터 끝까지 눌러 본다. 화면마다 넘침과 가림을 재고, 빈칸 표시나 빠진 값이 글에 그대로 보이지 않는지 본다.
// 원고를 고친 뒤에 돌린다. 소리는 확인용 소리로 바꾸므로 녹음이 없어도 된다. 걸린 화면만 .tmp/synk-level-course-qa/에 남기고, --그림을 붙이면 모든 화면을 남긴다. --폴더=<이름>을 주면 거기에 남긴다(한꺼번에 둘을 돌릴 때).
import { packUnit } from '../tools/pack-units.mjs';
import { look, run, shot } from './kit.mjs';
import { giveSound, walker } from './walk.mjs';

const NAMES = ['u13', 'u14'], units = giveSound(NAMES.map((name) => packUnit(name).data)), { start, through } = walker(units);
const SIZES = { ko: [[320, 568], [390, 844], [1440, 900]], en: [[390, 844], [1440, 900]], mn: [[320, 568], [390, 844], [1440, 900]] };
const ALL = process.argv.includes('--그림');
const raw = (page) => page.evaluate(() => /\[\[|\]\]|undefined|NaN|\bnull\b|\[object|\{[a-z_]+\}/.exec(document.getElementById('app').innerText)?.[0] ?? null);

const scenes = {};
for (const [lang, sizes] of Object.entries(SIZES)) for (const size of sizes) for (const [n, unit] of units.entries()) for (let day = 1; day <= 6; day += 1) scenes[`${lang}-${size[0]}-${unit.unit}-${day}일`] = async () => {
  const first = n * 24 + (day - 1) * 4, s = await start({ lang, size, done: first }), { page } = s, bad = [];
  let steps = 0;
  const see = async (name) => {
    steps += 1;
    const odd = await look(page), left = await raw(page);
    if (left) odd.push(`빈칸 표시나 빠진 값이 보임 ${left}`);
    if (odd.length || ALL) await shot(s, name, lang);
    bad.push(...odd.map((x) => `${name}: ${x}`));
  };
  for (let b = 0; b < 4; b += 1) {
    const id = `${unit.unit}-${String((day - 1) * 4 + b + 1).padStart(2, '0')}`;
    await see(`${id}-오늘`);
    await through(page, id, { wrong: (i) => i % 3 === 1, missed: Object.values(await page.evaluate(() => JSON.parse(localStorage.getItem('synk.level.v1')).missed)).flat(), each: (step, i, when) => see(`${id}-${String(i + 1).padStart(2, '0')}${step.kind}-${when}`) });
  }
  return { s, bad, 화면수: steps };
};

await run(scenes, { out: process.argv.find((x) => x.startsWith('--폴더='))?.slice(5) ?? '.tmp/synk-level-course-qa', make: { fake: units }, minutes: ALL ? 60 : 30, only: process.argv.slice(2).find((x) => !x.startsWith('--'))?.split(',') ?? null });
