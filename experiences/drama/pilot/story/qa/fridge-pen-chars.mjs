// 3화 냉장고 판(문 글과 포스트잇)과 4화 방문 앞 쪽지의 글자를 모은다. 그 앞에서 고르는 답장도 포스트잇이라 그 이름(한국어와 영어)까지 센다.
// 손글씨 서체(story/fridge-pen.woff2)를 굽는 qa/서체굽기.mjs와 그 서체에 글자가 다 들었는지 보는 story/fridge-pen.test.mjs가 함께 쓴다.
// 쪽지 화면(view: fridge)이 있는 강의. 쪽지가 있는 화가 늘면 여기에 더하고 서체를 다시 굽는다.
export const PEN_LESSONS = Object.freeze(['world-lesson-s1e03.json', 'world-lesson-s1e04.json']);
export function fridgeChars(lesson) {
  const texts = [];
  const walk = (o) => {
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (!o || typeof o !== 'object') return;
    if (o.view === 'fridge') {
      if (o.door?.text) texts.push(o.door.text);
      for (const note of o.notes ?? []) texts.push(note.text);
    }
    if (o.type === 'choice' && o.options.some((x) => x.items.some((y) => y.view === 'fridge'))) for (const x of o.options) texts.push(x.label.ko, x.label.en);
    for (const v of Object.values(o)) walk(v);
  };
  walk(lesson);
  return texts.join('').replaceAll('\u00a0', ' ').replaceAll('\u2060', '');   // 붙인 빈칸도 모양은 빈칸이고(서체에 함께 넣어 둔다), 줄이 꺾이지 않게 하는 표시는 모양이 없다
}
