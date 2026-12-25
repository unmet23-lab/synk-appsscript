// 게임이 앱에서 받는 말 묶음의 꼴과, 판이 끝나고 돌려줄 결과의 꼴. 두 앱과 모든 게임이 이 파일 하나를 쓴다.
const LANGS = ['mn', 'en'], KINDS = ['letter', 'word', 'form', 'line'], HOW = ['hear', 'read', 'make'];
const filled = (x) => typeof x === 'string' && x.trim() !== '';

/** 묶음이 약속한 꼴인지 본다. 어긋난 곳을 글로 돌려주고, 맞으면 빈 배열이다. */
export function check(deck) {
  const wrong = [], say = (id, text) => wrong.push(`${id}: ${text}`), seen = new Set();
  if (!filled(deck?.id)) wrong.push('묶음에 id가 없다');
  if (!['hangul', 'level'].includes(deck?.app)) wrong.push('app은 hangul이나 level이다');
  if (!Array.isArray(deck?.items) || !deck.items.length) return [...wrong, '말이 하나도 없다'];
  for (const it of deck.items) {
    const id = it.id ?? it.ko ?? '?';
    if (!filled(it.id)) say(id, 'id가 없다'); else if (seen.has(it.id)) say(id, 'id가 겹친다'); seen.add(it.id);
    if (!KINDS.includes(it.kind)) say(id, `kind가 ${it.kind}다`);
    if (!filled(it.ko)) say(id, 'ko가 비었다');
    if (it.kind !== 'letter') for (const l of LANGS) if (!filled(it.mean?.[l])) say(id, `뜻이 ${l}로 없다`);
    if (it.line && !/\[\[.+?\]\]/.test(it.line.ko)) say(id, '보기 문장에 배울 말의 자리 [[ ]]가 없다');
    if (it.sound && !filled(it.sound.url)) say(id, '소리의 주소가 없다');
    if (it.sound?.cues?.some(([a, b]) => !(a >= 0 && b > a))) say(id, '소리의 시작과 끝이 어긋난다');
  }
  for (const id of deck.weak ?? []) if (!seen.has(id)) say(id, 'weak에 있는데 묶음에 없다');
  for (const id of deck.known ?? []) if (!seen.has(id)) say(id, 'known에 있는데 묶음에 없다');
  return wrong;
}

/** 판의 결과가 약속한 꼴인지 본다. */
export function checkResult(result, deck) {
  const wrong = [], ids = new Set(deck.items.map((x) => x.id));
  if (!filled(result?.game)) wrong.push('game이 없다');
  if (result?.deck !== deck.id) wrong.push('어느 묶음이었는지가 다르다');
  if (!(result?.seconds > 0)) wrong.push('seconds가 없다');
  for (const x of result?.items ?? []) {
    if (!ids.has(x.id)) wrong.push(`${x.id}: 묶음에 없는 말이다`);
    if (typeof x.right !== 'boolean' || typeof x.first !== 'boolean') wrong.push(`${x.id}: right와 first는 참이나 거짓이다`);
    if (!HOW.includes(x.how)) wrong.push(`${x.id}: how가 ${x.how}다`);
  }
  return wrong;
}

/** 약한 말을 앞에 두고, 나머지는 씨앗이 같으면 늘 같은 차례로 섞는다. */
export function order(deck, seed = 1) {
  let s = seed >>> 0 || 1; const next = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  const weak = new Set(deck.weak ?? []), mix = (a) => a.map((x) => [next(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
  return [...mix(deck.items.filter((x) => weak.has(x.id))), ...mix(deck.items.filter((x) => !weak.has(x.id)))];
}

/** 음절을 낱자로 푼다. 물 → ㅁ ㅜ ㄹ */
export const letters = (ko) => [...ko].flatMap((ch) => {
  const n = ch.codePointAt(0) - 0xac00; if (n < 0 || n > 11171) return [ch];
  return ['ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'[Math.floor(n / 588)], 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'[Math.floor((n % 588) / 28)], ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'][n % 28]].filter(Boolean);
});
